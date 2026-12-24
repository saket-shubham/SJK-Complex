import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminBrandListSchema,
  adminCategoryListSchema,
  auditPageSchema,
  type AdminBrand,
  type AdminCategory,
} from '@app/contracts';
import { hideTestCategories, makeCategory, ok, tag } from './setup/catalogue.js';
import {
  addAddress,
  addToCart,
  makeArea,
  makeSellable,
  placeOrder,
  retireCheckoutFixtures,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { payFor, staffStep } from './setup/payments.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Searching and narrowing the staff lists that had neither before Phase 10.
//
// What these tests are about: each list finds its records by the words a member of staff
// has in hand (a name, a number, a reference), in any case; a filter narrows and never
// widens; a list that was sent whole before is still sent whole to whoever asks as before;
// and a filter that makes no sense is refused.

interface Page<Item> {
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
}

describe('searching the staff lists', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let adminUser: TestUser;

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin, user: adminUser } = await signedIn(testApp, { roles: ['admin'] }));
  });

  afterAll(async () => {
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  it('finds brands by part of a name, by status, and a page at a time when asked', async () => {
    const mark = tag();
    const made: AdminBrand[] = [];
    for (const name of ['Alder', 'Birch', 'Cedar']) {
      const response = await admin.post('/admin/brands', { name: `${name} ${mark} Works` });
      made.push(await ok<AdminBrand>(response));
    }
    const listOf = async (query: string) =>
      adminBrandListSchema.parse(await ok(await admin.get(`/admin/brands?${query}`)));

    // By name, in any case, in order of name.
    const found = await listOf(`q=${mark.toLowerCase()}`);
    expect(found.items.map((brand) => brand.name)).toEqual([
      `Alder ${mark} Works`,
      `Birch ${mark} Works`,
      `Cedar ${mark} Works`,
    ]);
    // Nobody asked for a page, so none is described: the list is whole, as it always was.
    expect(Object.keys(found)).toEqual(['items']);
    const everything = await listOf('');
    expect(Object.keys(everything)).toEqual(['items']);
    expect(everything.items.length).toBe(await testApp.prisma.brand.count());

    const first = await listOf(`q=${mark}&page=1&pageSize=2`);
    expect(first).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(first.items.map((brand) => brand.id)).toEqual([made[0]?.id, made[1]?.id]);
    const second = await listOf(`q=${mark}&page=2&pageSize=2`);
    expect(second.items.map((brand) => brand.id)).toEqual([made[2]?.id]);

    await ok(
      await admin.patch(`/admin/brands/${made[1]?.id ?? ''}`, {
        name: `Birch ${mark} Works`,
        status: 'inactive',
      }),
    );
    expect((await listOf(`q=${mark}&status=inactive`)).items.map((brand) => brand.id)).toEqual([
      made[1]?.id,
    ]);
    expect((await listOf(`q=${mark}&status=active`)).items).toHaveLength(2);
    expect((await listOf(`q=nothing-${mark}`)).items).toEqual([]);

    for (const query of ['status=retired', 'page=0', 'pageSize=500', 'q=']) {
      await expectProblem(await admin.get(`/admin/brands?${query}`), 422, 'VALIDATION_FAILED');
    }
    // Taken out of use again, so that no form offers them.
    for (const brand of made) {
      await ok(
        await admin.patch(`/admin/brands/${brand.id}`, { name: brand.name, status: 'inactive' }),
      );
    }
  });

  it('finds categories by part of a name or an address, and by status', async () => {
    const category: AdminCategory = await makeCategory(admin);
    const listOf = async (query: string) =>
      adminCategoryListSchema.parse(await ok(await admin.get(`/admin/categories?${query}`))).items;

    expect((await listOf(`q=${category.slug}`)).map((one) => one.id)).toEqual([category.id]);
    expect((await listOf(`q=${category.name.toUpperCase()}`)).map((one) => one.id)).toContain(
      category.id,
    );
    // The status narrows the same search: the category is under its own and not the other.
    const stored = await testApp.prisma.category.findUniqueOrThrow({ where: { id: category.id } });
    const other = stored.status === 'active' ? 'hidden' : 'active';
    expect(
      (await listOf(`q=${category.slug}&status=${stored.status}`)).map((one) => one.id),
    ).toEqual([category.id]);
    expect(await listOf(`q=${category.slug}&status=${other}`)).toEqual([]);
    expect(new Set((await listOf('status=active')).map((one) => one.status))).toEqual(
      new Set(['active']),
    );
    // Without a filter it is every category, as before.
    expect((await listOf('')).length).toBe(await testApp.prisma.category.count());
    await expectProblem(await admin.get('/admin/categories?status=gone'), 422, 'VALIDATION_FAILED');
  });

  it('finds members of staff by name, by email address and by role', async () => {
    const mark = tag();
    const first = await signedIn(testApp, { roles: ['staff_orders'], fullName: `Asha ${mark}` });
    await signedIn(testApp, { roles: ['staff_orders', 'staff_support'], fullName: `Bala ${mark}` });
    await signedIn(testApp, { roles: ['staff_sales'], fullName: `Chitra ${mark}` });
    // A customer of the same name is not staff, and is not in the list.
    await signedIn(testApp, { fullName: `Dev ${mark}` });
    const listOf = async (query: string) =>
      ok<Page<{ fullName: string; email: string }>>(await admin.get(`/admin/users?${query}`));

    expect((await listOf(`q=${mark.toLowerCase()}`)).items.map((one) => one.fullName)).toEqual([
      `Asha ${mark}`,
      `Bala ${mark}`,
      `Chitra ${mark}`,
    ]);
    expect((await listOf(`q=${mark}&role=staff_orders`)).items.map((one) => one.fullName)).toEqual([
      `Asha ${mark}`,
      `Bala ${mark}`,
    ]);
    expect((await listOf(`q=${mark}&role=staff_support`)).total).toBe(1);
    expect((await listOf(`q=${mark}&role=staff_inventory`)).total).toBe(0);
    expect(
      (await listOf(`q=${first.user.email.toUpperCase()}`)).items.map((one) => one.email),
    ).toEqual([first.user.email]);
    expect((await listOf(`q=${mark}&pageSize=2&page=2`)).items.map((one) => one.fullName)).toEqual([
      `Chitra ${mark}`,
    ]);
    // The reserved role is not a role of staff.
    await expectProblem(await admin.get('/admin/users?role=seller'), 422, 'VALIDATION_FAILED');
    await expectProblem(await admin.get('/admin/users?role=customer'), 422, 'VALIDATION_FAILED');
  });

  it('finds business accounts by part of a name', async () => {
    const mark = tag();
    const { browser } = await signedIn(testApp);
    const applied = await browser.post('/business-applications', {
      legalName: `Listed ${mark} Hardware LLP`,
      tradeName: `Corner ${mark} Store`,
      businessType: 'llp',
      contactPhone: '9876543210',
    });
    expect(applied.status).toBe(201);
    const business = (await applied.json()) as { id: string };
    const idsOf = async (query: string) =>
      (await ok<Page<{ id: string }>>(await admin.get(`/admin/businesses?${query}`))).items.map(
        (one) => one.id,
      );

    expect(await idsOf(`q=listed ${mark.toLowerCase()}`)).toEqual([business.id]);
    expect(await idsOf(`q=CORNER ${mark}`)).toEqual([business.id]);
    expect(await idsOf(`q=${mark}&status=submitted`)).toEqual([business.id]);
    expect(await idsOf(`q=${mark}&status=approved`)).toEqual([]);
    // A tax number is matched whole, never in part.
    expect(await idsOf('q=29ABCDE1234F1Z5')).not.toContain(business.id);
    expect(await idsOf(`q=nothing-${mark}`)).toEqual([]);
  });

  it('finds shipments by order number or tracking reference', async () => {
    const category = await makeCategory(admin);
    const warehouse = await makeWarehouse(admin);
    const area = await makeArea(admin, 4_900);
    const { browser } = await signedIn(testApp);
    await addAddress(browser, area.pincode);
    const item = await makeSellable(admin, category.id, warehouse.id, 10);
    await addToCart(browser, item.sku, 1);
    const { order } = await payFor(testApp, browser, await placeOrder(browser));
    const trackingRef = `TRK-${tag()}`;
    await staffStep(admin, order.id, 'start-packing');
    await staffStep(admin, order.id, 'ship', { carrier: 'Test Carrier', trackingRef });
    const ordersOf = async (query: string) =>
      (await ok<Page<{ orderId: string }>>(await admin.get(`/admin/shipments?${query}`))).items.map(
        (one) => one.orderId,
      );

    expect(await ordersOf(`q=${order.orderNumber.toLowerCase()}`)).toEqual([order.id]);
    expect(await ordersOf(`q=${trackingRef.toLowerCase()}`)).toEqual([order.id]);
    expect(await ordersOf(`q=${trackingRef}&state=shipped`)).toEqual([order.id]);
    expect(await ordersOf(`q=${trackingRef}&state=delivered`)).toEqual([]);
    expect(await ordersOf(`q=${trackingRef}-not`)).toEqual([]);
    // The order stays as sent: an order that was sent is not taken back.
  });

  it('narrows the audit log to one record and to a range of days', async () => {
    const { user } = await signedIn(testApp);
    await ok(
      await admin.post(`/admin/customers/${user.id}/suspend`, { reason: 'For the audit filter' }),
    );
    await ok(
      await admin.post(`/admin/customers/${user.id}/reinstate`, { reason: 'And back again' }),
    );
    const pageOf = async (query: string) =>
      auditPageSchema.parse(await ok(await admin.get(`/admin/audit?${query}`)));
    const today = new Date().toISOString().slice(0, 10);
    const before = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);

    const about = await pageOf(`targetType=user&targetId=${user.id}`);
    // The newest first: everything that was done to the account, and nothing else.
    expect(about.items.map((entry) => entry.action)).toEqual([
      'account.reinstated',
      'account.suspended',
    ]);
    expect(about.total).toBe(2);
    expect(
      (await pageOf(`targetType=user&targetId=${user.id}&action=account.suspended`)).total,
    ).toBe(1);
    expect((await pageOf(`targetType=order&targetId=${user.id}`)).total).toBe(0);
    expect(
      new Set((await pageOf('targetType=user&pageSize=50')).items.map((entry) => entry.targetType)),
    ).toEqual(new Set(['user']));

    expect((await pageOf(`targetId=${user.id}&from=${today}&to=${today}`)).total).toBe(2);
    expect((await pageOf(`targetId=${user.id}&from=${before}`)).total).toBe(2);
    expect((await pageOf(`targetId=${user.id}&to=${before}`)).total).toBe(0);
    expect((await pageOf(`targetId=${user.id}&from=${before}&to=${before}`)).total).toBe(0);
    expect(about.items[0]?.actor?.id).toBe(adminUser.id);

    for (const query of ['from=2027-02-30', 'to=tomorrow', 'from=1-1-2027']) {
      await expectProblem(await admin.get(`/admin/audit?${query}`), 422, 'VALIDATION_FAILED');
    }
  });
});
