import { randomInt } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminDeliveryMethodDetailSchema,
  adminDeliveryMethodListSchema,
  adminPincodePageSchema,
  adminPincodeSchema,
  deliveryCheckResponseSchema,
  pincodesAddedSchema,
  type AdminCategory,
  type AdminDeliveryMethodDetail,
  type AdminProduct,
  type DeliveryCheckResponse,
} from '@app/contracts';
import {
  hideTestCategories,
  makeCategory,
  makeComplete,
  makePublished,
  ok,
  tag,
  variantBody,
} from './setup/catalogue.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Delivery: where the store delivers, by which methods and at what charge, as staff
// configure it and as a visitor is told.
//
// Every test makes PIN codes, an area and methods of its own. The PIN codes start with 9
// and are drawn at random, so they are neither the sample ones nor another test's.

const used = new Set<string>();
/** A PIN code no other test of this run has used. */
function pincode(): string {
  for (;;) {
    const candidate = String(randomInt(900_000, 1_000_000));
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}
const zone = (): string => `test-${tag().toLowerCase()}`;

describe('delivery', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let staff: TestBrowser;
  let staffId: string;
  let category: AdminCategory;

  const check = async (query: string): Promise<DeliveryCheckResponse> =>
    deliveryCheckResponseSchema.parse(
      await ok(await fetch(`${testApp.url}/api/v1/delivery/check?${query}`)),
    );
  /** Adds PIN codes of one made-up place to an area. A PIN code may already be listed. */
  const addPincodes = async (pincodes: string[], area: string) =>
    pincodesAddedSchema.parse(
      await ok(
        await staff.post('/admin/delivery/pincodes', {
          pincodes,
          city: 'Testpur',
          state: 'Test State',
          zone: area,
        }),
      ),
    );
  /** An area of the test's own with one PIN code in it. */
  const area = async (): Promise<{ zone: string; pincode: string }> => {
    const made = { zone: zone(), pincode: pincode() };
    await addPincodes([made.pincode], made.zone);
    return made;
  };
  const makeMethod = async (
    more: Record<string, unknown> = {},
  ): Promise<AdminDeliveryMethodDetail> =>
    adminDeliveryMethodDetailSchema.parse(
      await ok(
        await staff.post('/admin/delivery/methods', {
          code: `T${tag()}`,
          name: 'Test carrier',
          ...more,
        }),
      ),
    );
  const setRate = async (
    methodId: string,
    body: { zone: string; chargeMinor: number; minOrderMinor?: number },
  ): Promise<AdminDeliveryMethodDetail> =>
    adminDeliveryMethodDetailSchema.parse(
      await ok(await staff.put(`/admin/delivery/methods/${methodId}/rates`, body)),
    );
  /** A published product whose one size weighs and measures what is given. */
  const packed = async (size: {
    shippingWeightG?: number;
    shippingLengthMm?: number;
  }): Promise<{ product: AdminProduct; sku: string }> => {
    const product = await makePublished(admin, category.id);
    const [variant] = product.variants;
    if (variant === undefined) throw new Error('The test product has no size');
    await ok(
      await admin.patch(`/admin/catalogue/variants/${variant.id}`, {
        ...variantBody(variant),
        ...size,
      }),
    );
    return { product, sku: variant.sku };
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    const inventoryStaff = await signedIn(testApp, { roles: ['staff_inventory'] });
    staff = inventoryStaff.browser;
    staffId = inventoryStaff.user.id;
    category = await makeCategory(admin);
  });

  afterAll(async () => {
    // What the tests configured is switched off, so that it is never offered to anyone.
    await testApp.prisma.deliveryMethod.updateMany({
      where: { name: 'Test carrier', isDemo: false },
      data: { status: 'inactive' },
    });
    await testApp.prisma.serviceablePincode.updateMany({
      where: { city: 'Testpur' },
      data: { isActive: false },
    });
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('where the store delivers', () => {
    it('refuses an area nobody has configured', async () => {
      const unlisted = pincode();

      expect(await check(`pincode=${unlisted}`)).toEqual({
        pincode: unlisted,
        serviceable: false,
        area: null,
        demo: false,
        methods: [],
      });
    });

    it('serves a PIN code from the moment staff add it, and no longer once they switch it off', async () => {
      const made = await area();

      expect(await check(`pincode=${made.pincode}`)).toMatchObject({
        serviceable: true,
        area: { city: 'Testpur', state: 'Test State' },
        demo: false,
      });

      const off = adminPincodeSchema.parse(
        await ok(
          await staff.patch(`/admin/delivery/pincodes/${made.pincode}`, {
            city: 'Testpur',
            state: 'Test State',
            zone: made.zone,
            active: false,
          }),
        ),
      );
      expect(off.active).toBe(false);
      expect(await check(`pincode=${made.pincode}`)).toEqual({
        pincode: made.pincode,
        serviceable: false,
        area: null,
        demo: false,
        methods: [],
      });
    });

    it('offers no method to a PIN code that is switched off, even where its area has charges', async () => {
      const made = await area();
      const method = await makeMethod();
      await setRate(method.id, { zone: made.zone, chargeMinor: 5_000 });
      expect((await check(`pincode=${made.pincode}`)).methods).toHaveLength(1);

      await ok(
        await staff.patch(`/admin/delivery/pincodes/${made.pincode}`, {
          city: 'Testpur',
          state: 'Test State',
          zone: made.zone,
          active: false,
        }),
      );

      expect(await check(`pincode=${made.pincode}`)).toMatchObject({
        serviceable: false,
        methods: [],
      });
    });

    it('answers a malformed PIN code with an error, not with "no"', async () => {
      for (const bad of ['56001', '5600011', '060001', 'abcdef', '']) {
        await expectProblem(
          await fetch(`${testApp.url}/api/v1/delivery/check?pincode=${bad}`),
          422,
          'VALIDATION_FAILED',
        );
      }
    });

    it('adds many PIN codes at once, leaves alone one already listed, and records what it added', async () => {
      const first = await area();
      const fresh = [pincode(), pincode(), pincode()];
      const other = zone();

      const result = await addPincodes([first.pincode, ...fresh], other);

      expect(result).toEqual({ added: fresh, alreadyListed: [first.pincode] });
      // The one already listed keeps its area.
      const kept = await testApp.prisma.serviceablePincode.findUniqueOrThrow({
        where: { pincode: first.pincode },
      });
      expect(kept.zone).toBe(first.zone);
      const event = await testApp.prisma.auditEvent.findFirstOrThrow({
        where: { action: 'delivery.pincodes_added', actorId: staffId },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      });
      expect(event.data).toEqual({ zone: other, count: 3, pincodes: fresh });
      // Adding only what is listed already changes nothing and records nothing.
      const before = await testApp.prisma.auditEvent.count({
        where: { action: 'delivery.pincodes_added' },
      });
      expect(await addPincodes(fresh, other)).toEqual({ added: [], alreadyListed: fresh });
      expect(
        await testApp.prisma.auditEvent.count({ where: { action: 'delivery.pincodes_added' } }),
      ).toBe(before);
    });

    it('refuses a list with a PIN code twice, one that is not a PIN code, or an area that is not a slug', async () => {
      const place = { city: 'Testpur', state: 'Test State', zone: zone() };
      const add = (body: Record<string, unknown>) =>
        staff.post('/admin/delivery/pincodes', { ...place, ...body });
      const one = pincode();

      await expectProblem(await add({ pincodes: [one, one] }), 422, 'VALIDATION_FAILED');
      await expectProblem(await add({ pincodes: [one, '12345'] }), 422, 'VALIDATION_FAILED');
      await expectProblem(await add({ pincodes: [] }), 422, 'VALIDATION_FAILED');
      await expectProblem(
        await add({ pincodes: [one], zone: 'Test Zone' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(await testApp.prisma.serviceablePincode.count({ where: { pincode: one } })).toBe(0);
    });

    it('lists PIN codes by their first digits, by city and by area, with every area counted', async () => {
      const made = { zone: zone(), pincodes: [pincode(), pincode()] };
      await addPincodes(made.pincodes, made.zone);
      const list = async (query: string) =>
        adminPincodePageSchema.parse(
          await ok(await staff.get(`/admin/delivery/pincodes?${query}`)),
        );

      const byZone = await list(`zone=${made.zone}`);
      expect(byZone.items.map((item) => item.pincode)).toEqual([...made.pincodes].sort());
      expect(byZone.zones).toContainEqual({ zone: made.zone, pincodes: 2 });
      const [first = ''] = made.pincodes;
      expect((await list(`q=${first}`)).items.map((item) => item.pincode)).toEqual([first]);
      expect((await list(`q=testp&zone=${made.zone}`)).total).toBe(2);
      expect((await list(`q=nowhere&zone=${made.zone}`)).total).toBe(0);
    });

    it('moves a PIN code to another area and records the change', async () => {
      const made = await area();
      const other = zone();

      const moved = adminPincodeSchema.parse(
        await ok(
          await staff.patch(`/admin/delivery/pincodes/${made.pincode}`, {
            city: 'Testpur',
            state: 'Test State',
            zone: other,
            active: true,
          }),
        ),
      );

      expect(moved).toMatchObject({ zone: other, active: true, demo: false });
      const event = await testApp.prisma.auditEvent.findFirstOrThrow({
        where: { action: 'delivery.pincode_updated', targetId: made.pincode },
      });
      expect(event.data).toEqual({
        zoneFrom: made.zone,
        zoneTo: other,
        activeFrom: true,
        activeTo: true,
      });
      await expectProblem(
        await staff.patch(`/admin/delivery/pincodes/${pincode()}`, {
          city: 'Testpur',
          state: 'Test State',
          zone: other,
          active: true,
        }),
        404,
        'NOT_FOUND',
      );
    });

    it('the database refuses a PIN code or an area that is not well formed', async () => {
      const place = { city: 'Testpur', state: 'Test State' };

      await expect(
        testApp.prisma.serviceablePincode.create({
          data: { ...place, pincode: pincode(), zone: 'Not A Slug' },
        }),
      ).rejects.toThrow(/serviceable_pincodes_zone_check/);
      await expect(
        testApp.prisma.serviceablePincode.create({ data: { ...place, pincode: '012345' } }),
      ).rejects.toThrow();
    });
  });

  describe('methods and charges', () => {
    it('offers a method only where a charge is set for the area, with its charges in order', async () => {
      const here = await area();
      const elsewhere = await area();
      const method = await makeMethod({ name: 'Test carrier', sortOrder: 3 });
      await setRate(method.id, { zone: here.zone, chargeMinor: 2_500, minOrderMinor: 100_000 });
      await setRate(method.id, { zone: here.zone, chargeMinor: 6_000 });
      await setRate(method.id, { zone: here.zone, chargeMinor: 0, minOrderMinor: 500_000 });

      expect((await check(`pincode=${here.pincode}`)).methods).toEqual([
        {
          code: method.code,
          name: 'Test carrier',
          demo: false,
          fits: null,
          charges: [
            {
              fromOrderValue: { amountMinor: 0, currency: 'INR' },
              charge: { amountMinor: 6_000, currency: 'INR' },
            },
            {
              fromOrderValue: { amountMinor: 100_000, currency: 'INR' },
              charge: { amountMinor: 2_500, currency: 'INR' },
            },
            {
              fromOrderValue: { amountMinor: 500_000, currency: 'INR' },
              charge: { amountMinor: 0, currency: 'INR' },
            },
          ],
        },
      ]);
      // Served, but no charge is set there: no method is named, and nothing is called free.
      expect(await check(`pincode=${elsewhere.pincode}`)).toMatchObject({
        serviceable: true,
        methods: [],
      });
    });

    it('stops offering a method that staff take out of use', async () => {
      const here = await area();
      const method = await makeMethod();
      await setRate(method.id, { zone: here.zone, chargeMinor: 6_000 });

      const off = adminDeliveryMethodDetailSchema.parse(
        await ok(
          await staff.patch(`/admin/delivery/methods/${method.id}`, {
            name: method.name,
            sortOrder: method.sortOrder,
            status: 'inactive',
          }),
        ),
      );

      expect(off.status).toBe('inactive');
      expect(off.rates).toHaveLength(1);
      expect((await check(`pincode=${here.pincode}`)).methods).toEqual([]);
    });

    it('lists methods in the order staff gave them', async () => {
      const here = await area();
      const second = await makeMethod({ sortOrder: 20 });
      const first = await makeMethod({ sortOrder: 10 });
      await setRate(second.id, { zone: here.zone, chargeMinor: 1_000 });
      await setRate(first.id, { zone: here.zone, chargeMinor: 2_000 });

      expect((await check(`pincode=${here.pincode}`)).methods.map((method) => method.code)).toEqual(
        [first.code, second.code],
      );
      const all = adminDeliveryMethodListSchema.parse(
        await ok(await staff.get('/admin/delivery/methods')),
      );
      const codes = all.items.map((item) => item.code);
      expect(codes.indexOf(first.code)).toBeLessThan(codes.indexOf(second.code));
      expect(all.items.find((item) => item.id === first.id)?.rates).toBe(1);
    });

    it('replaces a charge sent again for the same area and order value, and removes one', async () => {
      const here = await area();
      const method = await makeMethod();
      await setRate(method.id, { zone: here.zone, chargeMinor: 6_000 });

      const replaced = await setRate(method.id, { zone: here.zone, chargeMinor: 7_500 });

      expect(replaced.rates).toMatchObject([
        { zone: here.zone, minOrderMinor: 0, chargeMinor: 7_500 },
      ]);
      expect(replaced.zones).toContainEqual({ zone: here.zone, pincodes: 1 });
      const rateId = replaced.rates[0]?.id ?? '';
      const removed = adminDeliveryMethodDetailSchema.parse(
        await ok(await staff.delete(`/admin/delivery/rates/${rateId}`)),
      );
      expect(removed.rates).toEqual([]);
      await expectProblem(await staff.delete(`/admin/delivery/rates/${rateId}`), 404, 'NOT_FOUND');

      const events = await testApp.prisma.auditEvent.findMany({
        where: { targetType: 'delivery_method', targetId: method.id },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      });
      expect(events.map((event) => event.action)).toEqual([
        'delivery.method_created',
        'delivery.rate_set',
        'delivery.rate_set',
        'delivery.rate_removed',
      ]);
      expect(events[2]?.data).toEqual({
        code: method.code,
        zone: here.zone,
        minOrderMinor: 0,
        chargeFrom: 6_000,
        chargeTo: 7_500,
      });
      expect(events.every((event) => event.actorId === staffId)).toBe(true);
    });

    it('refuses a method code twice, limits of zero, a negative charge and a charge in fractions of a paisa', async () => {
      const method = await makeMethod();
      const here = zone();

      const twice = await expectProblem(
        await staff.post('/admin/delivery/methods', { code: method.code, name: 'Test carrier' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(twice.errors).toMatchObject([{ path: 'code', code: 'ALREADY_USED' }]);
      await expectProblem(
        await staff.post('/admin/delivery/methods', {
          code: `T${tag()}`,
          name: 'Test carrier',
          maxWeightG: 0,
        }),
        422,
        'VALIDATION_FAILED',
      );
      const rates = `/admin/delivery/methods/${method.id}/rates`;
      await expectProblem(
        await staff.put(rates, { zone: here, chargeMinor: -1 }),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        await staff.put(rates, { zone: here, chargeMinor: 10.5 }),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(await staff.put(rates, { zone: here }), 422, 'VALIDATION_FAILED');
      await expect(
        testApp.prisma.deliveryRate.create({
          data: { methodId: method.id, zone: here, chargeMinor: -1n },
        }),
      ).rejects.toThrow(/delivery_rates_amounts_check/);
      await expectProblem(
        await staff.get('/admin/delivery/methods/0193a5b0-0000-7000-8000-000000000000'),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('parcel limits', () => {
    it('says whether so many packs of a size fit each method', async () => {
      const here = await area();
      const small = await makeMethod({ maxWeightG: 2_000, maxLengthMm: 600, sortOrder: 1 });
      const any = await makeMethod({ sortOrder: 2 });
      await setRate(small.id, { zone: here.zone, chargeMinor: 5_000 });
      await setRate(any.id, { zone: here.zone, chargeMinor: 20_000 });
      const { sku } = await packed({ shippingWeightG: 500, shippingLengthMm: 300 });
      const fits = async (query: string) =>
        (await check(`pincode=${here.pincode}&${query}`)).methods.map((method) => method.fits);

      expect(await fits(`sku=${sku}`)).toEqual(['yes', 'yes']);
      expect(await fits(`sku=${sku}&quantity=4`)).toEqual(['yes', 'yes']);
      // Five packs of half a kilogram are over the two-kilogram limit.
      expect(await fits(`sku=${sku}&quantity=5`)).toEqual(['too_heavy', 'yes']);
      // No size named: nothing is said about fitting.
      expect(await fits('quantity=5')).toEqual([null, null]);
    });

    it('says too long for a size longer than the limit, and unknown where a size was never measured', async () => {
      const here = await area();
      const small = await makeMethod({ maxWeightG: 2_000, maxLengthMm: 600, sortOrder: 1 });
      const any = await makeMethod({ sortOrder: 2 });
      await setRate(small.id, { zone: here.zone, chargeMinor: 5_000 });
      await setRate(any.id, { zone: here.zone, chargeMinor: 20_000 });
      const long = await packed({ shippingWeightG: 500, shippingLengthMm: 601 });
      const unweighed = await packed({ shippingLengthMm: 300 });
      const unmeasured = await packed({});
      const fits = async (sku: string) =>
        (await check(`pincode=${here.pincode}&sku=${sku}`)).methods.map((method) => method.fits);

      expect(await fits(long.sku)).toEqual(['too_long', 'yes']);
      expect(await fits(unweighed.sku)).toEqual(['unknown', 'yes']);
      expect(await fits(unmeasured.sku)).toEqual(['unknown', 'yes']);
    });

    it('answers for a size the public cannot see as if no size had been named', async () => {
      const here = await area();
      const small = await makeMethod({ maxWeightG: 2_000 });
      await setRate(small.id, { zone: here.zone, chargeMinor: 5_000 });
      const draft = await makeComplete(admin, category.id);
      const [variant] = draft.variants;
      if (variant === undefined) throw new Error('The draft has no size');
      await ok(
        await admin.patch(`/admin/catalogue/variants/${variant.id}`, {
          ...variantBody(variant),
          shippingWeightG: 90_000,
        }),
      );

      const answer = await check(`pincode=${here.pincode}&sku=${variant.sku}`);
      const unknown = await check(`pincode=${here.pincode}&sku=NO-SUCH-CODE`);

      expect(answer.methods.map((method) => method.fits)).toEqual([null]);
      expect(unknown.methods.map((method) => method.fits)).toEqual([null]);
    });

    it('keeps a size’s packed weight and length with its other details, and refuses nonsense', async () => {
      const { product } = await packed({ shippingWeightG: 750, shippingLengthMm: 420 });
      const [variant] = product.variants;
      if (variant === undefined) throw new Error('The test product has no size');
      const stored = await ok<AdminProduct>(
        await admin.get(`/admin/catalogue/products/${product.id}`),
      );

      expect(stored.variants[0]).toMatchObject({ shippingWeightG: 750, shippingLengthMm: 420 });
      for (const bad of [
        { shippingWeightG: 0 },
        { shippingWeightG: 1.5 },
        { shippingLengthMm: -3 },
      ]) {
        await expectProblem(
          await admin.patch(`/admin/catalogue/variants/${variant.id}`, {
            ...variantBody(variant),
            ...bad,
          }),
          422,
          'VALIDATION_FAILED',
        );
      }
      await expect(
        testApp.prisma.variant.update({ where: { id: variant.id }, data: { shippingWeightG: 0 } }),
      ).rejects.toThrow(/variants_shipping_check/);
    });
  });

  describe('what is never said', () => {
    it('gives no delivery time, whatever is configured', async () => {
      const here = await area();
      const method = await makeMethod();
      await setRate(method.id, { zone: here.zone, chargeMinor: 5_000 });

      const answer = (await (
        await fetch(`${testApp.url}/api/v1/delivery/check?pincode=${here.pincode}`)
      ).json()) as { methods: object[] };

      expect(Object.keys(answer).sort()).toEqual([
        'area',
        'demo',
        'methods',
        'pincode',
        'serviceable',
      ]);
      expect(Object.keys(answer.methods[0] ?? {}).sort()).toEqual([
        'charges',
        'code',
        'demo',
        'fits',
        'name',
      ]);
      expect(JSON.stringify(answer)).not.toMatch(
        /day|hour|eta|estimate|arriv|dispatch|by tomorrow/i,
      );
    });
  });

  describe('who may configure delivery', () => {
    it('lets inventory staff and administrators, and nobody else', async () => {
      const { browser: customer } = await signedIn(testApp);
      const { browser: catalogue } = await signedIn(testApp, { roles: ['staff_catalogue'] });
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });
      const body = { pincodes: [pincode()], city: 'Testpur', state: 'Test State', zone: zone() };

      await expectProblem(
        await new TestBrowser(testApp.url).post('/admin/delivery/pincodes', body),
        401,
        'UNAUTHENTICATED',
      );
      for (const refused of [customer, catalogue, sales]) {
        await expectProblem(await refused.post('/admin/delivery/pincodes', body), 403, 'FORBIDDEN');
        await expectProblem(await refused.get('/admin/delivery/pincodes'), 403, 'FORBIDDEN');
        await expectProblem(await refused.get('/admin/delivery/methods'), 403, 'FORBIDDEN');
      }
      expect(
        await testApp.prisma.serviceablePincode.count({ where: { pincode: body.pincodes[0] } }),
      ).toBe(0);

      expect((await admin.post('/admin/delivery/pincodes', body)).status).toBe(200);
      expect((await staff.get('/admin/delivery/methods')).status).toBe(200);
    });
  });
});
