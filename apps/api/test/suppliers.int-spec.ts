import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminSupplierDetailSchema,
  supplierPageSchema,
  type AdminCategory,
  type AdminSupplierDetail,
} from '@app/contracts';
import {
  hideTestCategories,
  makeCategory,
  makeComplete,
  makePublished,
  ok,
  seedCatalogue,
  tag,
} from './setup/catalogue.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';
import { DEMO_SUPPLIERS, demoSuppliersSeeder } from '../src/modules/suppliers/index.js';
import { runSeeders } from '../src/platform/database/seed.js';

// Suppliers: records for buying, kept by inventory staff, approved by an administrator.
// Every supplier here has a name no other test has.

describe('suppliers', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let adminId: string;
  let staff: TestBrowser;
  let staffId: string;
  let category: AdminCategory;

  const name = (): string => `Test Supplier ${tag()}`;
  const make = async (more: Record<string, unknown> = {}): Promise<AdminSupplierDetail> =>
    adminSupplierDetailSchema.parse(
      await ok(await staff.post('/admin/suppliers', { name: name(), ...more })),
    );
  const decide = (id: string, decision: 'approve' | 'suspend', by: TestBrowser = admin) =>
    by.post(`/admin/suppliers/${id}/decision`, { decision, reason: 'Integration test decision' });
  const approved = async (): Promise<AdminSupplierDetail> => {
    const supplier = await make();
    return adminSupplierDetailSchema.parse(await ok(await decide(supplier.id, 'approve')));
  };
  const aSku = async (): Promise<string> =>
    (await makeComplete(admin, category.id)).variants[0]?.sku ?? '';
  const eventsOf = (id: string) =>
    testApp.prisma.auditEvent.findMany({
      where: { targetType: 'supplier', targetId: id },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    });

  beforeAll(async () => {
    testApp = await createTestApp();
    const administrator = await signedIn(testApp, { roles: ['admin'] });
    admin = administrator.browser;
    adminId = administrator.user.id;
    const inventoryStaff = await signedIn(testApp, { roles: ['staff_inventory'] });
    staff = inventoryStaff.browser;
    staffId = inventoryStaff.user.id;
    category = await makeCategory(admin);
  });

  afterAll(async () => {
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('records', () => {
    it('adds a supplier that waits for approval, with its contact details in stored form', async () => {
      const supplier = await make({
        contactName: 'A Contact',
        contactEmail: ' Buyer@Supplier.Example ',
        contactPhone: '98765 43210',
        notes: 'Delivers on Tuesdays',
      });

      expect(supplier).toMatchObject({
        status: 'pending',
        decision: null,
        contactEmail: 'buyer@supplier.example',
        contactPhone: '+919876543210',
        notes: 'Delivers on Tuesdays',
        items: 0,
        supplies: [],
      });
    });

    it('takes no status from the person adding it', async () => {
      const supplier = await make({ status: 'approved', decidedBy: staffId });
      expect(supplier.status).toBe('pending');
      expect(supplier.decision).toBeNull();
    });

    it('refuses a name that is taken, whatever its capitals', async () => {
      const supplier = await make();

      const twice = await expectProblem(
        await staff.post('/admin/suppliers', { name: supplier.name.toUpperCase() }),
        422,
        'VALIDATION_FAILED',
      );
      expect(twice.errors).toMatchObject([{ path: 'name', code: 'ALREADY_USED' }]);
      const other = await make();
      await expectProblem(
        await staff.patch(`/admin/suppliers/${other.id}`, { name: supplier.name }),
        422,
        'VALIDATION_FAILED',
      );
      // Keeping its own name is not a clash.
      expect((await staff.patch(`/admin/suppliers/${other.id}`, { name: other.name })).status).toBe(
        200,
      );
    });

    it('the database refuses the same name twice on its own', async () => {
      const supplier = await make();
      await expect(
        testApp.prisma.supplier.create({ data: { name: supplier.name.toLowerCase() } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('changes the details and records which fields changed, never what they hold', async () => {
      const supplier = await make({ contactName: 'First Contact' });

      const changed = adminSupplierDetailSchema.parse(
        await ok(
          await staff.patch(`/admin/suppliers/${supplier.id}`, {
            name: supplier.name,
            contactName: 'Second Contact',
            contactEmail: 'second@supplier.example',
          }),
        ),
      );

      expect(changed).toMatchObject({
        contactName: 'Second Contact',
        contactEmail: 'second@supplier.example',
        status: 'pending',
      });
      const events = await eventsOf(supplier.id);
      expect(events.map((event) => event.action)).toEqual(['supplier.created', 'supplier.updated']);
      expect(events[1]?.data).toEqual({ changed: ['contactName', 'contactEmail'] });
      const written = JSON.stringify(events.map((event) => event.data));
      expect(written).not.toMatch(/Contact|supplier\.example|Test Supplier/);
    });

    it('lists suppliers by name, and finds one by part of its name or by where it stands', async () => {
      const supplier = await approved();
      const unique = supplier.name.slice(-8);
      const list = async (query: string) =>
        supplierPageSchema.parse(await ok(await staff.get(`/admin/suppliers?${query}`)));

      expect((await list(`q=${unique.toLowerCase()}`)).items.map((item) => item.id)).toEqual([
        supplier.id,
      ]);
      expect((await list(`q=${unique}&status=approved`)).total).toBe(1);
      expect((await list(`q=${unique}&status=pending`)).total).toBe(0);
      const names = (await list('q=Test%20Supplier&pageSize=100')).items.map((item) => item.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });

    it('answers 404 for a supplier that does not exist', async () => {
      const none = '0193a5b0-0000-7000-8000-000000000000';
      await expectProblem(await staff.get(`/admin/suppliers/${none}`), 404, 'NOT_FOUND');
      await expectProblem(
        await staff.patch(`/admin/suppliers/${none}`, { name: name() }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(await decide(none, 'approve'), 404, 'NOT_FOUND');
    });
  });

  describe('approval', () => {
    it('is for administrators: inventory staff keep the record and cannot approve it', async () => {
      const supplier = await make();

      await expectProblem(await decide(supplier.id, 'approve', staff), 403, 'FORBIDDEN');
      expect(
        (await testApp.prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).status,
      ).toBe('pending');

      const decided = adminSupplierDetailSchema.parse(
        await ok(await decide(supplier.id, 'approve')),
      );
      expect(decided.status).toBe('approved');
      expect(decided.decision?.by?.id).toBe(adminId);
    });

    it('needs a reason, and keeps it in the audit log', async () => {
      const supplier = await make();

      await expectProblem(
        await admin.post(`/admin/suppliers/${supplier.id}/decision`, { decision: 'approve' }),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        await admin.post(`/admin/suppliers/${supplier.id}/decision`, {
          decision: 'approve',
          reason: 'ok',
        }),
        422,
        'VALIDATION_FAILED',
      );
      await ok(await decide(supplier.id, 'approve'));
      await ok(await decide(supplier.id, 'suspend'));

      const events = (await eventsOf(supplier.id)).slice(1);
      expect(events.map((event) => [event.action, event.actorId, event.data])).toEqual([
        [
          'supplier.approved',
          adminId,
          { from: 'pending', to: 'approved', reason: 'Integration test decision' },
        ],
        [
          'supplier.suspended',
          adminId,
          { from: 'approved', to: 'suspended', reason: 'Integration test decision' },
        ],
      ]);
    });

    it('follows the steps: only an approved supplier is suspended, and none is approved twice', async () => {
      const supplier = await make();

      await expectProblem(await decide(supplier.id, 'suspend'), 409, 'CONFLICT');
      await ok(await decide(supplier.id, 'approve'));
      await expectProblem(await decide(supplier.id, 'approve'), 409, 'CONFLICT');
      await ok(await decide(supplier.id, 'suspend'));
      await expectProblem(await decide(supplier.id, 'suspend'), 409, 'CONFLICT');
      const back = adminSupplierDetailSchema.parse(await ok(await decide(supplier.id, 'approve')));

      expect(back.status).toBe('approved');
    });

    it('approves once when two administrators decide at the same moment', async () => {
      const supplier = await make();
      const { browser: second } = await signedIn(testApp, { roles: ['admin'] });

      const responses = await Promise.all([
        decide(supplier.id, 'approve'),
        decide(supplier.id, 'approve', second),
        decide(supplier.id, 'approve'),
        decide(supplier.id, 'approve', second),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409, 409, 409]);
      const approvals = (await eventsOf(supplier.id)).filter(
        (event) => event.action === 'supplier.approved',
      );
      expect(approvals).toHaveLength(1);
    });
  });

  describe('what a supplier supplies', () => {
    it('puts a size on an approved supplier with its terms, and changes them', async () => {
      const supplier = await approved();
      const sku = await aSku();
      const set = (body: Record<string, unknown>) =>
        staff.put(`/admin/suppliers/${supplier.id}/items`, { sku, ...body });

      const first = adminSupplierDetailSchema.parse(
        await ok(await set({ supplierSku: 'HB-8-40', leadTimeDays: 7, costMinor: 12_050 })),
      );
      const second = adminSupplierDetailSchema.parse(await ok(await set({ costMinor: 11_000 })));

      expect(first.supplies).toMatchObject([
        { item: { sku }, supplierSku: 'HB-8-40', leadTimeDays: 7, costMinor: 12_050 },
      ]);
      expect(second.supplies).toMatchObject([
        { item: { sku }, supplierSku: null, leadTimeDays: null, costMinor: 11_000 },
      ]);
      expect(second.items).toBe(1);
      const events = (await eventsOf(supplier.id)).filter(
        (event) => event.action === 'supplier.item_set',
      );
      expect(events.map((event) => event.data)).toEqual([
        { sku, added: true, leadTimeDays: 7, costMinor: 12_050 },
        { sku, added: false, leadTimeDays: null, costMinor: 11_000 },
      ]);
    });

    it('takes no new size for a supplier that is waiting or suspended', async () => {
      const waiting = await make();
      const suspended = await approved();
      const sku = await aSku();
      const kept = await aSku();
      await ok(await staff.put(`/admin/suppliers/${suspended.id}/items`, { sku: kept }));
      await ok(await decide(suspended.id, 'suspend'));

      await expectProblem(
        await staff.put(`/admin/suppliers/${waiting.id}/items`, { sku }),
        409,
        'CONFLICT',
      );
      await expectProblem(
        await staff.put(`/admin/suppliers/${suspended.id}/items`, { sku }),
        409,
        'CONFLICT',
      );
      // What a suspended supplier already supplied stays on record, and its terms can be kept up.
      const still = adminSupplierDetailSchema.parse(
        await ok(
          await staff.put(`/admin/suppliers/${suspended.id}/items`, { sku: kept, costMinor: 500 }),
        ),
      );
      expect(still.supplies).toMatchObject([{ item: { sku: kept }, costMinor: 500 }]);
    });

    it('refuses a product code that does not exist, a negative cost and a lead time over a year', async () => {
      const supplier = await approved();
      const sku = await aSku();
      const set = (body: Record<string, unknown>) =>
        staff.put(`/admin/suppliers/${supplier.id}/items`, body);

      const unknown = await expectProblem(
        await set({ sku: `X${tag()}` }),
        422,
        'VALIDATION_FAILED',
      );
      expect(unknown.errors).toMatchObject([{ path: 'sku', code: 'UNKNOWN' }]);
      await expectProblem(await set({ sku, costMinor: -1 }), 422, 'VALIDATION_FAILED');
      await expectProblem(await set({ sku, costMinor: 10.5 }), 422, 'VALIDATION_FAILED');
      await expectProblem(await set({ sku, leadTimeDays: 366 }), 422, 'VALIDATION_FAILED');
    });

    it('takes a size off a supplier and records it', async () => {
      const supplier = await approved();
      const sku = await aSku();
      const withItem = adminSupplierDetailSchema.parse(
        await ok(await staff.put(`/admin/suppliers/${supplier.id}/items`, { sku })),
      );
      const itemId = withItem.supplies[0]?.id ?? '';

      const without = adminSupplierDetailSchema.parse(
        await ok(await staff.delete(`/admin/supplier-items/${itemId}`)),
      );

      expect(without.supplies).toEqual([]);
      await expectProblem(await staff.delete(`/admin/supplier-items/${itemId}`), 404, 'NOT_FOUND');
      const last = (await eventsOf(supplier.id)).at(-1);
      expect([last?.action, last?.data]).toEqual(['supplier.item_removed', { sku }]);
    });

    it('keeps a draft product that a supplier supplies: it cannot be deleted', async () => {
      const supplier = await approved();
      const draft = await makeComplete(admin, category.id);
      const sku = draft.variants[0]?.sku ?? '';
      await ok(await staff.put(`/admin/suppliers/${supplier.id}/items`, { sku }));

      await expectProblem(
        await admin.delete(`/admin/catalogue/products/${draft.id}`),
        409,
        'CONFLICT',
      );
    });
  });

  describe('a supplier is not a seller', () => {
    it('makes no seller, no account and no offer when a supplier is added and approved', async () => {
      const before = {
        sellers: await testApp.prisma.seller.count(),
        offers: await testApp.prisma.offer.count(),
        sellerRoles: await testApp.prisma.userRole.count({ where: { role: 'seller' } }),
      };
      const supplier = await approved();
      await ok(await staff.put(`/admin/suppliers/${supplier.id}/items`, { sku: await aSku() }));

      const after = {
        sellers: await testApp.prisma.seller.count(),
        // The size made for this test brought its own offer, the store's.
        offers: (await testApp.prisma.offer.count()) - 1,
        sellerRoles: await testApp.prisma.userRole.count({ where: { role: 'seller' } }),
      };

      expect(after).toEqual(before);
      expect(await testApp.prisma.seller.count({ where: { type: { not: 'platform' } } })).toBe(0);
      expect(
        await testApp.prisma.user.count({ where: { email: { contains: 'supplier.example' } } }),
      ).toBe(0);
    });

    it('shows a supplier to no customer and to no member of staff outside inventory', async () => {
      const supplier = await approved();
      const { browser: customer } = await signedIn(testApp);
      const { browser: catalogue } = await signedIn(testApp, { roles: ['staff_catalogue'] });
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });

      await expectProblem(
        await new TestBrowser(testApp.url).get(`/admin/suppliers/${supplier.id}`),
        401,
        'UNAUTHENTICATED',
      );
      for (const refused of [customer, catalogue, sales]) {
        await expectProblem(await refused.get('/admin/suppliers'), 403, 'FORBIDDEN');
        await expectProblem(await refused.get(`/admin/suppliers/${supplier.id}`), 403, 'FORBIDDEN');
        await expectProblem(
          await refused.post('/admin/suppliers', { name: name() }),
          403,
          'FORBIDDEN',
        );
      }
    });

    it('puts nothing about a supplier or a cost into what the public reads', async () => {
      const supplier = await approved();
      const product = await makePublished(admin, category.id);
      await ok(
        await staff.put(`/admin/suppliers/${supplier.id}/items`, {
          sku: product.variants[0]?.sku ?? '',
          supplierSku: 'SECRET-CODE-77',
          leadTimeDays: 9,
          costMinor: 7_777,
        }),
      );

      const response = await fetch(`${testApp.url}/api/v1/products/${product.slug}`);
      const text = await response.text();

      expect(response.status).toBe(200);
      expect(text).not.toMatch(/supplier|cost|SECRET-CODE-77|leadTime|lead_time/i);
    });
  });

  describe('the sample suppliers', () => {
    const seed = () =>
      runSeeders([demoSuppliersSeeder], {
        prisma: testApp.prisma,
        config: testApp.config,
        log: () => undefined,
      });
    const samples = () =>
      testApp.prisma.supplier.findMany({
        where: { name: { startsWith: 'Demo supplier: ' } },
        orderBy: { name: 'asc' },
        include: { items: { include: { offer: { include: { variant: true } } } } },
      });

    beforeAll(async () => {
      await seedCatalogue(testApp);
      await seed();
    });

    it('say "Demo supplier" in their names and hold nobody\'s contact details', async () => {
      const found = await samples();

      expect(found.map((supplier) => supplier.name).sort()).toEqual(
        DEMO_SUPPLIERS.map((supplier) => supplier.name).sort(),
      );
      for (const supplier of found) {
        expect(supplier.contactName).toBeNull();
        expect(supplier.contactEmail).toBeNull();
        expect(supplier.contactPhone).toBeNull();
        expect(supplier.decidedBy).toBeNull();
      }
    });

    it('have one approved supplier with sample sizes and one that waits with none', async () => {
      const found = await samples();
      const byName = new Map(found.map((supplier) => [supplier.name, supplier]));

      for (const sample of DEMO_SUPPLIERS) {
        const stored = byName.get(sample.name);
        expect(stored?.status, sample.name).toBe(sample.status);
        expect(
          stored?.items.map((item) => item.offer.variant.canonicalSku).sort(),
          sample.name,
        ).toEqual(sample.items.map((item) => item.sku).sort());
        for (const item of stored?.items ?? []) {
          expect(item.offer.variant.canonicalSku).toMatch(/^DEMO-/);
        }
      }
    });

    it('are left as they are when the seed runs again', async () => {
      const [first] = await samples();
      if (first === undefined) throw new Error('no sample supplier');
      await testApp.prisma.supplier.update({
        where: { id: first.id },
        data: { notes: 'Changed while trying the screens' },
      });

      await seed();

      const again = await samples();
      expect(again).toHaveLength(DEMO_SUPPLIERS.length);
      expect(again.find((supplier) => supplier.id === first.id)?.notes).toBe(
        'Changed while trying the screens',
      );
    });

    it('an audit entry that names the code of a sample product says that it is one', async () => {
      // A supplier of the test's own; the sample product is only named, never changed.
      const supplier = await approved();
      const sku = 'DEMO-DW-1002';

      const withItem = adminSupplierDetailSchema.parse(
        await ok(await staff.put(`/admin/suppliers/${supplier.id}/items`, { sku })),
      );
      const itemId = withItem.supplies[0]?.id ?? '';
      await ok(await staff.delete(`/admin/supplier-items/${itemId}`));

      const events = (await eventsOf(supplier.id)).filter((event) =>
        event.action.startsWith('supplier.item_'),
      );
      expect(events.map((event) => [event.action, event.data])).toEqual([
        [
          'supplier.item_set',
          { sku, demoProduct: true, added: true, leadTimeDays: null, costMinor: null },
        ],
        ['supplier.item_removed', { sku, demoProduct: true }],
      ]);
    });

    it('are read by inventory staff like any other supplier', async () => {
      const page = supplierPageSchema.parse(
        await ok(await staff.get('/admin/suppliers?q=Demo%20supplier')),
      );

      expect(page.total).toBe(DEMO_SUPPLIERS.length);
      const approvedSample = page.items.find((supplier) => supplier.status === 'approved');
      expect(approvedSample?.items).toBe(3);
      // Decided by the seed: there is a time, and nobody's name.
      expect(approvedSample?.decision).toMatchObject({ by: null });
    });
  });
});
