import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  IDEMPOTENCY_HEADER,
  ORDER_STATUSES,
  cartSchema,
  checkoutSchema,
  orderSchema,
  type AdminCategory,
  type AdminWarehouse,
  type Checkout,
  type Order,
} from '@app/contracts';
import { StockSweeper } from '../src/modules/inventory/index.js';
import { OrderSweeper, OrdersService } from '../src/modules/orders/index.js';
import { ORDER_NUMBER_PATTERN } from '../src/modules/orders/order-number.js';
import { hideTestCategories, makeCategory, ok } from './setup/catalogue.js';
import {
  addAddress,
  addToCart,
  attemptKey,
  cartOf,
  changeSize,
  checkoutOf,
  countStock,
  makeArea,
  makeMethod,
  makeSellable,
  placeOrder,
  retireCheckoutFixtures,
  sendOrder,
  testPincode,
  type DeliveryArea,
  type Sellable,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Checkout and orders.
//
// What these tests are about: the server works every amount out and an order is placed only
// if it is the order the buyer was shown; an order copies what it was placed with and is
// placed together with its stock hold or not at all; sending an order twice places one; an
// order that is not paid for lapses and gives its stock back once; and nobody reaches
// another account's checkout or order.

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' });

describe('checkout and orders', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;

  const sellable = (quantity: number, terms: Record<string, unknown> = {}): Promise<Sellable> =>
    makeSellable(admin, category.id, warehouse.id, quantity, terms);

  /** A signed-in buyer with one address in the test's delivery area. */
  const buyer = async (
    pinCode: string = area.pincode,
  ): Promise<{ browser: TestBrowser; user: TestUser; addressId: string }> => {
    const made = await signedIn(testApp);
    const address = await addAddress(made.browser, pinCode);
    return { ...made, addressId: address.id };
  };

  /** A buyer whose checkout is ready: `quantity` packs of a new size in their cart. */
  const ready = async (quantity = 2, stock = 20) => {
    const item = await sellable(stock);
    const made = await buyer();
    await addToCart(made.browser, item.sku, quantity);
    return { ...made, item };
  };

  const stockOf = (item: Sellable): Promise<{ onHand: number; reserved: number }> =>
    testApp.prisma.inventory.findUniqueOrThrow({
      where: { id: item.record.id },
      select: { onHand: true, reserved: true },
    });
  const ordersOf = (userId: string): Promise<number> =>
    testApp.prisma.order.count({ where: { buyerId: userId } });
  const choose = async (
    browser: TestBrowser,
    choices: Record<string, unknown>,
  ): Promise<Checkout> =>
    checkoutSchema.parse(
      await ok(
        await browser.put('/checkout', {
          shipToAddressId: null,
          billToAddressId: null,
          deliveryMethodCode: null,
          ...choices,
        }),
      ),
    );

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(admin);
    area = await makeArea(admin, 4_900);
  });

  afterAll(async () => {
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('the order as it would be placed', () => {
    it('works out the lines, the delivery charge and the total, and names the order with a hash', async () => {
      const { browser, item, addressId } = await ready(3);

      const response = await browser.get('/checkout');
      expect(response.headers.get('cache-control')).toBe('no-store');
      const checkout = checkoutSchema.parse(await ok(response));

      expect(checkout).toMatchObject({
        // The buyer's only address and the area's only method need no choosing.
        shipToAddressId: addressId,
        billToAddressId: null,
        deliveryMethodCode: area.method.code,
        shipTo: { pinCode: area.pincode, fullName: 'Test Buyer', country: 'IN' },
        delivery: { serviceable: true, pincode: area.pincode },
        totals: {
          subtotal: inr(item.priceMinor * 3),
          delivery: inr(4_900),
          // No tax treatment is approved, so none is worked out.
          tax: { status: 'not_configured', amount: inr(0) },
          total: inr(item.priceMinor * 3 + 4_900),
        },
        issues: [],
        paymentWindowMinutes: 15,
        openOrder: null,
      });
      expect(checkout.billTo).toEqual(checkout.shipTo);
      expect(checkout.pricingHash).toMatch(/^[0-9a-f]{64}$/);
      expect(checkout.lines).toHaveLength(1);
      // Reading it again changes nothing and names the same order.
      expect((await checkoutOf(browser)).pricingHash).toBe(checkout.pricingHash);
    });

    it('keeps the choices with the cart, so a checkout that was left can be picked up again', async () => {
      // An area of this test's own, because it adds a second method to it.
      const own = await makeArea(admin);
      const item = await sellable(10);
      const { browser, user, addressId } = await buyer(own.pincode);
      await addToCart(browser, item.sku, 1);
      const second = await addAddress(browser, own.pincode, {
        label: 'Office',
        line1: '9 Other Road',
      });
      const costly = await makeMethod(admin, own.zone, 9_900);

      const chosen = await choose(browser, {
        shipToAddressId: second.id,
        billToAddressId: addressId,
        deliveryMethodCode: costly.code,
      });
      expect(chosen).toMatchObject({
        shipToAddressId: second.id,
        billToAddressId: addressId,
        deliveryMethodCode: costly.code,
        shipTo: { line1: '9 Other Road' },
        billTo: { line1: '12 Test Road' },
        totals: { delivery: inr(9_900) },
        issues: [],
      });

      // Another browser of the same account, later.
      const later = new TestBrowser(testApp.url);
      await later.signIn(user.email, user.password);
      expect(await checkoutOf(later)).toMatchObject({
        shipToAddressId: second.id,
        billToAddressId: addressId,
        deliveryMethodCode: costly.code,
        pricingHash: chosen.pricingHash,
      });
    });

    it('asks for a choice where there is one to make', async () => {
      const item = await sellable(10);
      const { browser, user } = await signedIn(testApp);
      await addToCart(browser, item.sku, 1);
      const noAddress = {
        shipTo: null,
        delivery: null,
        totals: { delivery: null, total: null },
        issues: [{ code: 'NO_ADDRESS' }],
        pricingHash: null,
      };

      expect(await checkoutOf(browser)).toMatchObject(noAddress);

      // Two addresses, neither the default: the store does not pick one.
      await addAddress(browser, area.pincode);
      const second = await addAddress(browser, area.pincode, { label: 'Office' });
      await testApp.prisma.address.updateMany({
        where: { userId: user.id },
        data: { isDefaultShipping: false },
      });
      expect(await checkoutOf(browser)).toMatchObject(noAddress);

      expect(await choose(browser, { shipToAddressId: second.id })).toMatchObject({
        shipToAddressId: second.id,
        issues: [],
      });
    });

    it('says what stands in the way of an empty cart and of a line that cannot be ordered', async () => {
      const { browser } = await buyer();
      expect(await checkoutOf(browser)).toMatchObject({
        lines: [],
        issues: [{ code: 'CART_EMPTY' }],
        pricingHash: null,
      });

      const item = await sellable(5);
      await addToCart(browser, item.sku, 5);
      await countStock(admin, item.record.id, 2);
      const blocked = await checkoutOf(browser);
      expect(blocked.issues.map((issue) => issue.code)).toEqual(['CART_LINE']);
      expect(blocked.lines[0]?.issue).toBe('NOT_ENOUGH_STOCK');
      expect(blocked.pricingHash).toBeNull();
    });
  });

  describe('where the store does not deliver', () => {
    it('does not let an order be placed to a PIN code that is not served', async () => {
      const item = await sellable(10);
      const unlisted = testPincode();
      const { browser, user } = await buyer(unlisted);
      await addToCart(browser, item.sku, 1);

      const checkout = await checkoutOf(browser);
      expect(checkout).toMatchObject({
        shipTo: { pinCode: unlisted },
        delivery: { serviceable: false, methods: [] },
        totals: { delivery: null, total: null },
        pricingHash: null,
      });
      expect(checkout.issues).toEqual([
        {
          code: 'NOT_DELIVERED_TO',
          message: `The store does not deliver to PIN code ${unlisted}. Choose another address.`,
        },
      ]);

      // Whatever hash is sent, even one that named a real order somewhere else.
      const { browser: other } = await ready();
      const borrowed = (await checkoutOf(other)).pricingHash;
      const problem = await expectProblem(
        await sendOrder(browser, borrowed),
        409,
        'CHECKOUT_NOT_READY',
      );
      expect(problem.errors).toEqual([
        { path: 'checkout', code: 'NOT_DELIVERED_TO', message: checkout.issues[0]?.message },
      ]);
      expect(await ordersOf(user.id)).toBe(0);
      expect((await stockOf(item)).reserved).toBe(0);
    });

    it('stops delivering when staff switch a PIN code off, and says so before the order is placed', async () => {
      const own = await makeArea(admin);
      const item = await sellable(10);
      const { browser, user } = await buyer(own.pincode);
      await addToCart(browser, item.sku, 1);
      const shown = await checkoutOf(browser);
      expect(shown.issues).toEqual([]);

      await testApp.prisma.serviceablePincode.update({
        where: { pincode: own.pincode },
        data: { isActive: false },
      });

      await expectProblem(await sendOrder(browser, shown.pricingHash), 409, 'CHECKOUT_NOT_READY');
      expect(await ordersOf(user.id)).toBe(0);
    });

    it('does not take an order on a method it does not fit, or cannot be shown to fit', async () => {
      const own = await makeArea(admin);
      const light = await makeMethod(admin, own.zone, 1_500, { maxWeightG: 1_000 });
      const heavy = await sellable(20, { shippingWeightG: 600, shippingLengthMm: 100 });
      const { browser, user } = await buyer(own.pincode);
      await addToCart(browser, heavy.sku, 2);

      const tooHeavy = await choose(browser, { deliveryMethodCode: light.code });
      expect(tooHeavy.issues.map((issue) => issue.code)).toEqual(['METHOD_NOT_AVAILABLE']);
      expect(tooHeavy.delivery?.methods.find((method) => method.code === light.code)).toMatchObject(
        { fits: 'too_heavy', selectable: false },
      );
      expect(tooHeavy.pricingHash).toBeNull();
      await expectProblem(await sendOrder(browser, 'a'.repeat(64)), 409, 'CHECKOUT_NOT_READY');

      // With nothing chosen and two methods that could be: the buyer must choose.
      await choose(browser, {});
      const line = (await cartOf(browser)).lines[0];
      await ok(await browser.patch(`/cart/items/${line?.id}`, { quantity: 1 }));
      const undecided = await checkoutOf(browser);
      expect(undecided.issues.map((issue) => issue.code)).toEqual(['METHOD_NOT_CHOSEN']);
      expect(undecided.totals).toMatchObject({ delivery: null, total: null });

      const decided = await choose(browser, { deliveryMethodCode: light.code });
      expect(decided).toMatchObject({ issues: [], totals: { delivery: inr(1_500) } });
      expect(await ordersOf(user.id)).toBe(0);
    });

    it('cannot be placed where no charge is set for an order of its value: that is not "free"', async () => {
      const own = await makeArea(admin);
      // The only method of this area charges from 5,000 rupees upwards.
      await testApp.prisma.deliveryRate.deleteMany({ where: { zone: own.zone } });
      await makeMethod(admin, own.zone, 1_000, {}, 500_000);
      const item = await sellable(10);
      const { browser } = await buyer(own.pincode);
      await addToCart(browser, item.sku, 1);

      const checkout = await checkoutOf(browser);

      expect(checkout.issues.map((issue) => issue.code)).toEqual(['NO_DELIVERY_METHOD']);
      expect(checkout.totals).toMatchObject({ delivery: null, total: null });
      expect(checkout.delivery?.methods).toHaveLength(1);
      expect(checkout.delivery?.methods[0]).toMatchObject({ charge: null, selectable: false });
    });
  });

  describe('placing an order', () => {
    it('places the order with a copy of what it was shown, holds its stock and answers with one reference', async () => {
      const { browser, user, item } = await ready(3);
      const checkout = await checkoutOf(browser);

      const response = await sendOrder(browser, checkout.pricingHash);
      expect(response.status).toBe(201);
      const order = orderSchema.parse(await response.json());

      expect(order.orderNumber).toMatch(ORDER_NUMBER_PATTERN);
      expect(order).toMatchObject({
        status: 'pending_payment',
        closedAt: null,
        lines: [
          {
            sku: item.sku,
            quantity: 3,
            unitPrice: inr(item.priceMinor),
            lineTotal: inr(item.priceMinor * 3),
            demo: false,
          },
        ],
        shipTo: checkout.shipTo,
        billTo: checkout.billTo,
        delivery: { code: area.method.code, demo: false },
        totals: checkout.totals,
      });
      // It waits for payment for the configured time, and its stock is held meanwhile.
      const waits = Date.parse(order.expiresAt) - Date.parse(order.placedAt);
      expect(waits).toBe(testApp.config.orders.paymentWindowSeconds * 1000);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 3 });

      const stored = await testApp.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true, history: true },
      });
      expect(stored).toMatchObject({
        buyerId: user.id,
        pricingHash: checkout.pricingHash,
        subtotalMinor: BigInt(item.priceMinor * 3),
        deliveryMinor: 4_900n,
        taxMinor: 0n,
        totalMinor: BigInt(item.priceMinor * 3 + 4_900),
      });
      expect(stored.items[0]).toMatchObject({ lineNo: 1, sku: item.sku, quantity: 3 });
      expect(stored.items[0]?.sellerId).toBeTruthy();
      expect(stored.history).toMatchObject([
        { fromStatus: null, toStatus: 'pending_payment', actorId: user.id },
      ]);

      // The buyer can read it back, and the cart and the checkout point at it.
      expect(orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`)))).toEqual(
        order,
      );
      const open = { id: order.id, orderNumber: order.orderNumber, expiresAt: order.expiresAt };
      expect((await cartOf(browser)).openOrder).toEqual(open);
      expect(await checkoutOf(browser)).toMatchObject({
        openOrder: open,
        issues: [{ code: 'ORDER_OPEN' }],
        pricingHash: null,
      });
    });

    it('needs the terms accepted, a hash this server made and a key for the attempt', async () => {
      const { browser, user } = await ready();
      const { pricingHash } = await checkoutOf(browser);

      for (const body of [
        { termsAccepted: false },
        { termsAccepted: 'yes' },
        { pricingHash: 'not-a-hash' },
        { pricingHash: null },
      ]) {
        await expectProblem(
          await sendOrder(browser, pricingHash, attemptKey(), body),
          422,
          'VALIDATION_FAILED',
        );
      }
      const badHeaders: Record<string, string>[] = [
        {},
        { [IDEMPOTENCY_HEADER]: 'short' },
        { [IDEMPOTENCY_HEADER]: 'a b'.repeat(8) },
      ];
      for (const headers of badHeaders) {
        const problem = await expectProblem(
          await browser.post('/orders', { pricingHash, termsAccepted: true }, { headers }),
          422,
          'VALIDATION_FAILED',
        );
        expect(problem.errors?.[0]?.path).toBe(IDEMPOTENCY_HEADER);
      }
      expect(await ordersOf(user.id)).toBe(0);
    });

    it('takes no amount from the request: an order is charged what the server worked out', async () => {
      const { browser, item } = await ready(2);
      const { pricingHash } = await checkoutOf(browser);

      const response = await sendOrder(browser, pricingHash, attemptKey(), {
        totalMinor: 1,
        totals: { total: { amountMinor: 1, currency: 'INR' } },
        deliveryMinor: 0,
        status: 'paid',
        lines: [{ sku: item.sku, quantity: 2, unitPriceMinor: 1 }],
      });
      expect(response.status).toBe(201);
      const order = orderSchema.parse(await response.json());

      expect(order.status).toBe('pending_payment');
      expect(order.totals.total).toEqual(inr(item.priceMinor * 2 + 4_900));
    });

    it('does not place a second order while one is waiting for payment', async () => {
      const { browser, user, item } = await ready(2);
      const first = await placeOrder(browser);

      const problem = await expectProblem(
        await sendOrder(browser, first.id.replaceAll('-', '').padEnd(64, '0')),
        409,
        'ORDER_OPEN',
      );
      expect(problem.detail).toContain(first.orderNumber);
      expect(await ordersOf(user.id)).toBe(1);
      expect((await stockOf(item)).reserved).toBe(2);
    });
  });

  describe('sending an order twice', () => {
    it('places one order when the same attempt is sent again, and answers with that order', async () => {
      const { browser, user, item } = await ready(2);
      const { pricingHash } = await checkoutOf(browser);
      const key = attemptKey();

      const first = await sendOrder(browser, pricingHash, key);
      const second = await sendOrder(browser, pricingHash, key);
      const third = await sendOrder(browser, pricingHash, key);

      expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
      expect(first.headers.get('idempotent-replayed')).toBeNull();
      expect(second.headers.get('idempotent-replayed')).toBe('true');
      const orders = [first, second, third].map(async (response) =>
        orderSchema.parse(await response.json()),
      );
      const [one, two, three] = await Promise.all(orders);
      expect(two).toEqual(one);
      expect(three).toEqual(one);
      expect(await ordersOf(user.id)).toBe(1);
      expect((await stockOf(item)).reserved).toBe(2);
    });

    it('places one order when the same attempt arrives several times at the same moment', async () => {
      const { browser, user, item } = await ready(3);
      const { pricingHash } = await checkoutOf(browser);
      const key = attemptKey();
      // The form token is fetched once, so that the five requests really leave together.
      const csrf = await browser.csrfToken();

      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          browser.post(
            '/orders',
            { pricingHash, termsAccepted: true },
            { headers: { [IDEMPOTENCY_HEADER]: key }, csrf },
          ),
        ),
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201, 201, 201]);
      const ids = await Promise.all(
        responses.map(async (response) => orderSchema.parse(await response.json()).id),
      );
      expect(new Set(ids).size).toBe(1);
      expect(await ordersOf(user.id)).toBe(1);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 3 });
    });

    it('places one order when two different attempts arrive at the same moment', async () => {
      const { browser, user, item } = await ready(3);
      const { pricingHash } = await checkoutOf(browser);
      const csrf = await browser.csrfToken();

      const responses = await Promise.all(
        Array.from({ length: 4 }, () =>
          browser.post(
            '/orders',
            { pricingHash, termsAccepted: true },
            { headers: { [IDEMPOTENCY_HEADER]: attemptKey() }, csrf },
          ),
        ),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 409, 409, 409]);
      for (const response of responses) {
        if (response.status === 409) await expectProblem(response, 409, 'ORDER_OPEN');
      }
      expect(await ordersOf(user.id)).toBe(1);
      expect((await stockOf(item)).reserved).toBe(3);
    });

    it('refuses a key that was used for a different order', async () => {
      const { browser, user } = await ready(2);
      const { pricingHash } = await checkoutOf(browser);
      const key = attemptKey();
      expect((await sendOrder(browser, pricingHash, key)).status).toBe(201);

      await expectProblem(await sendOrder(browser, 'b'.repeat(64), key), 409, 'CONFLICT');
      expect(await ordersOf(user.id)).toBe(1);
    });

    it("keeps one account's keys apart from another's", async () => {
      const first = await ready(1);
      const second = await ready(1);
      const key = attemptKey();

      const one = await sendOrder(
        first.browser,
        (await checkoutOf(first.browser)).pricingHash,
        key,
      );
      const two = await sendOrder(
        second.browser,
        (await checkoutOf(second.browser)).pricingHash,
        key,
      );

      expect([one.status, two.status]).toEqual([201, 201]);
      const ids = [orderSchema.parse(await one.json()).id, orderSchema.parse(await two.json()).id];
      expect(ids[0]).not.toBe(ids[1]);
    });

    it('lets an attempt that failed be sent again with the same key once the cause is gone', async () => {
      const { browser, item } = await ready(2);
      const shown = await checkoutOf(browser);
      const key = attemptKey();
      await countStock(admin, item.record.id, 1);
      await expectProblem(
        await sendOrder(browser, shown.pricingHash, key),
        409,
        'CHECKOUT_NOT_READY',
      );

      await countStock(admin, item.record.id, 20);
      expect((await sendOrder(browser, shown.pricingHash, key)).status).toBe(201);
    });
  });

  describe('when something changed after the buyer was shown the order', () => {
    it('does not place an order at a price the buyer was not shown, and places it once they confirm the new one', async () => {
      const { browser, user, item } = await ready(2);
      const shown = await checkoutOf(browser);

      await changeSize(admin, item.product, { priceMinor: item.priceMinor + 3_000 });
      const problem = await expectProblem(
        await sendOrder(browser, shown.pricingHash),
        409,
        'CHECKOUT_CHANGED',
      );
      expect(problem.detail).toMatch(/changed/i);
      expect(await ordersOf(user.id)).toBe(0);
      expect((await stockOf(item)).reserved).toBe(0);

      // The checkout now explains: the line says what the price was, and the hash is new.
      const now = await checkoutOf(browser);
      expect(now.lines[0]).toMatchObject({
        unitPrice: inr(item.priceMinor + 3_000),
        priceWas: inr(item.priceMinor),
      });
      expect(now.pricingHash).not.toBe(shown.pricingHash);
      expect(now.totals.total).toEqual(inr((item.priceMinor + 3_000) * 2 + 4_900));

      const response = await sendOrder(browser, now.pricingHash);
      expect(response.status).toBe(201);
      const order = orderSchema.parse(await response.json());
      expect(order.lines[0]?.unitPrice).toEqual(inr(item.priceMinor + 3_000));
      expect(order.totals.total).toEqual(now.totals.total);
      // Having confirmed it, the buyer is not told about the old price again.
      expect((await cartOf(browser)).lines[0]?.priceWas).toBeNull();
    });

    it('does not place an order at a lower price either: the buyer is shown that too', async () => {
      const { browser, user, item } = await ready(2);
      const shown = await checkoutOf(browser);

      await changeSize(admin, item.product, { priceMinor: item.priceMinor - 1_000 });

      await expectProblem(await sendOrder(browser, shown.pricingHash), 409, 'CHECKOUT_CHANGED');
      expect(await ordersOf(user.id)).toBe(0);
    });

    it('notices a changed delivery charge, a changed address and a changed quantity', async () => {
      const own = await makeArea(admin, 3_000);
      const item = await sellable(30);
      const { browser, user, addressId } = await buyer(own.pincode);
      await addToCart(browser, item.sku, 2);
      const hash = async (): Promise<string | null> => (await checkoutOf(browser)).pricingHash;

      let shown = await hash();
      await ok(
        await admin.put(`/admin/delivery/methods/${own.method.id}/rates`, {
          zone: own.zone,
          chargeMinor: 3_500,
          minOrderMinor: 0,
        }),
      );
      await expectProblem(await sendOrder(browser, shown), 409, 'CHECKOUT_CHANGED');

      shown = await hash();
      await ok(
        await browser.put(`/me/addresses/${addressId}`, {
          fullName: 'Test Buyer',
          phone: '9876543210',
          line1: '77 Moved Road',
          city: 'Cartpur',
          state: 'KA',
          pinCode: own.pincode,
        }),
      );
      await expectProblem(await sendOrder(browser, shown), 409, 'CHECKOUT_CHANGED');

      shown = await hash();
      await addToCart(browser, item.sku, 1);
      await expectProblem(await sendOrder(browser, shown), 409, 'CHECKOUT_CHANGED');

      expect(await ordersOf(user.id)).toBe(0);
      expect((await sendOrder(browser, await hash())).status).toBe(201);
    });

    it('does not place an order the stock no longer covers, and says which line', async () => {
      const { browser, user, item } = await ready(4, 10);
      const shown = await checkoutOf(browser);

      await countStock(admin, item.record.id, 3);
      const problem = await expectProblem(
        await sendOrder(browser, shown.pricingHash),
        409,
        'CHECKOUT_NOT_READY',
      );
      expect(problem.errors?.map((error) => error.code)).toEqual(['CART_LINE']);
      expect(JSON.stringify(problem)).not.toMatch(/\b3\b/);
      expect(await ordersOf(user.id)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 3, reserved: 0 });

      const now = await checkoutOf(browser);
      expect(now.lines[0]?.issue).toBe('NOT_ENOUGH_STOCK');

      // The buyer lowers the quantity, is shown the order again, and confirms.
      await ok(await browser.patch(`/cart/items/${now.lines[0]?.id}`, { quantity: 3 }));
      const order = await placeOrder(browser);
      expect(order.lines[0]?.quantity).toBe(3);
      expect(await stockOf(item)).toEqual({ onHand: 3, reserved: 3 });
    });

    it('gives the last packs to one of two buyers who order them at the same moment', async () => {
      const item = await sellable(3);
      const buyers = await Promise.all([buyer(), buyer(), buyer()]);
      const attempts = [];
      for (const { browser } of buyers) {
        await addToCart(browser, item.sku, 2);
        attempts.push({
          browser,
          pricingHash: (await checkoutOf(browser)).pricingHash,
          csrf: await browser.csrfToken(),
        });
      }

      const responses = await Promise.all(
        attempts.map(({ browser, pricingHash, csrf }) =>
          browser.post(
            '/orders',
            { pricingHash, termsAccepted: true },
            { headers: { [IDEMPOTENCY_HEADER]: attemptKey() }, csrf },
          ),
        ),
      );

      expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409]);
      for (const response of responses) {
        if (response.status !== 409) continue;
        const problem = (await response.json()) as { code: string };
        expect(['INSUFFICIENT_STOCK', 'CHECKOUT_NOT_READY']).toContain(problem.code);
      }
      // One order, one hold: three packs on hand never cover two orders of two.
      expect(await stockOf(item)).toEqual({ onHand: 3, reserved: 2 });
      expect(await testApp.prisma.orderItem.count({ where: { sku: item.sku } })).toBe(1);
    });
  });

  describe('what an order was placed with does not change', () => {
    it('keeps its prices, names and addresses when the catalogue and the address book change', async () => {
      const { browser, item, addressId } = await ready(2);
      const order = await placeOrder(browser);

      await changeSize(admin, item.product, {
        priceMinor: item.priceMinor * 2,
        name: 'Renamed pack',
        packQuantity: 9,
      });
      await ok(await browser.delete(`/me/addresses/${addressId}`));

      expect(orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`)))).toEqual(
        order,
      );
    });

    it('is kept by the database itself: an order and its lines cannot be rewritten or removed', async () => {
      const { browser } = await ready(2);
      const order = await placeOrder(browser);
      const refused = async (statement: Promise<unknown>): Promise<void> => {
        await expect(statement).rejects.toThrow(/orders keep|orders are kept|append-only/);
      };

      await refused(
        testApp.prisma
          .$executeRaw`UPDATE orders SET total_minor = 1, subtotal_minor = 1, delivery_minor = 0 WHERE id = ${order.id}::uuid`,
      );
      await refused(
        testApp.prisma
          .$executeRaw`UPDATE orders SET ship_to = '{"city":"Elsewhere"}'::jsonb WHERE id = ${order.id}::uuid`,
      );
      await refused(
        testApp.prisma
          .$executeRaw`UPDATE orders SET expires_at = expires_at + interval '1 day' WHERE id = ${order.id}::uuid`,
      );
      await refused(
        testApp.prisma
          .$executeRaw`UPDATE order_items SET unit_price_minor = 1, line_total_minor = quantity WHERE order_id = ${order.id}::uuid`,
      );
      await refused(
        testApp.prisma.$executeRaw`DELETE FROM order_items WHERE order_id = ${order.id}::uuid`,
      );
      await refused(
        testApp.prisma
          .$executeRaw`DELETE FROM order_status_history WHERE order_id = ${order.id}::uuid`,
      );
      await refused(testApp.prisma.$executeRaw`DELETE FROM orders WHERE id = ${order.id}::uuid`);

      // Amounts that do not add up are refused when written, too.
      await expect(
        testApp.prisma.$executeRaw`
          INSERT INTO orders (id, order_number, buyer_id, subtotal_minor, delivery_minor, total_minor,
                              ship_to, bill_to, delivery_method_code, delivery_method_name,
                              pricing_hash, terms_accepted_at, expires_at, updated_at)
          SELECT uuidv7(), 'SO-00000-00001', buyer_id, 100, 50, 149, ship_to, bill_to, 'X', 'X',
                 pricing_hash, now(), now() + interval '1 hour', now()
          FROM orders WHERE id = ${order.id}::uuid`,
      ).rejects.toThrow(/orders_amounts_check/);

      expect(orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`)))).toEqual(
        order,
      );
    });
  });

  describe('nothing a buyer sends says an order was paid', () => {
    it('has the same order states in the contract and in the database', async () => {
      const states = await testApp.prisma.$queryRaw<{ state: string }[]>`
        SELECT unnest(enum_range(NULL::order_status))::text AS state`;
      expect(states.map((row) => row.state).sort()).toEqual([...ORDER_STATUSES].sort());
    });

    it('places an order unpaid, whatever the request says', async () => {
      const { browser } = await ready(1);
      const checkout = await checkoutOf(browser);

      const response = await sendOrder(browser, checkout.pricingHash, attemptKey(), {
        status: 'confirmed',
        paid: true,
        payment: { state: 'paid' },
        confirmedAt: new Date().toISOString(),
      });

      expect(response.status).toBe(201);
      const order = orderSchema.parse(await response.json());
      expect(order).toMatchObject({
        status: 'pending_payment',
        confirmedAt: null,
        summaryNumber: null,
        payment: { state: 'unpaid', paid: null, paidAt: null },
      });
    });

    it('has no route a browser could use to move an order on', async () => {
      const { browser } = await ready(1);
      const order = await placeOrder(browser);

      for (const [method, path] of [
        ['PATCH', `/me/orders/${order.id}`],
        ['PUT', `/me/orders/${order.id}`],
        ['POST', `/me/orders/${order.id}/pay`],
        ['POST', `/me/orders/${order.id}/paid`],
        ['POST', `/me/orders/${order.id}/confirm`],
        ['POST', `/orders/${order.id}/payment`],
        ['PATCH', `/orders/${order.id}`],
        ['POST', `/me/orders/${order.id}/start-packing`],
        ['POST', `/me/orders/${order.id}/ship`],
        ['POST', `/me/orders/${order.id}/deliver`],
        ['PUT', `/me/orders/${order.id}/payment`],
      ] as const) {
        const response = await browser.request(method, path, {
          body: { status: 'paid', paid: true, paymentStatus: 'success' },
        });
        expect([404, 405], `${method} ${path}`).toContain(response.status);
      }
      expect(orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`))).status).toBe(
        'pending_payment',
      );
    });
  });

  describe('cancelling', () => {
    it('cancels an order that is waiting and gives its stock back once, however often it is asked', async () => {
      const { browser, user, item } = await ready(4);
      const order = await placeOrder(browser);
      expect((await stockOf(item)).reserved).toBe(4);

      const csrf = await browser.csrfToken();
      const responses = await Promise.all(
        Array.from({ length: 4 }, () =>
          browser.post(`/me/orders/${order.id}/cancel`, undefined, { csrf }),
        ),
      );
      const cancelled = await Promise.all(
        responses.map(async (response) => orderSchema.parse(await ok(response))),
      );

      for (const answer of cancelled) {
        expect(answer).toMatchObject({ id: order.id, status: 'cancelled' });
        expect(answer.closedAt).not.toBeNull();
      }
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      const history = await testApp.prisma.orderStatusHistory.findMany({
        where: { orderId: order.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(history.map((row) => [row.fromStatus, row.toStatus, row.actorId])).toEqual([
        [null, 'pending_payment', user.id],
        ['pending_payment', 'cancelled', user.id],
      ]);
      const released = await testApp.prisma.stockMovement.count({
        where: { inventoryId: item.record.id, reason: 'reservation_released' },
      });
      expect(released).toBe(1);

      // The cart is still there, and the buyer can order again.
      const cart = await cartOf(browser);
      expect(cart).toMatchObject({ openOrder: null, canCheckOut: true });
      const again = await placeOrder(browser);
      expect(again.id).not.toBe(order.id);
      expect(await ordersOf(user.id)).toBe(2);
    });
  });

  describe('an order that is not paid for in time', () => {
    it('lapses, gives its stock back once, and leaves the cart ready to be ordered again', async () => {
      const { browser, user, item } = await ready(5);
      const order = await placeOrder(browser);
      const sweeper = testApp.app.get(OrderSweeper);
      const stockSweeper = testApp.app.get(StockSweeper);

      // Not yet due: nothing happens.
      await sweeper.runOnce(new Date(Date.parse(order.expiresAt) - 1_000));
      expect((await stockOf(item)).reserved).toBe(5);

      const due = new Date(Date.parse(order.expiresAt) + 1_000);
      await sweeper.runOnce(due);
      // A second worker, and the stock sweep long after: neither gives anything back again.
      await sweeper.runOnce(due);
      await stockSweeper.runOnce(new Date(due.getTime() + 3_600_000));

      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      const lapsed = orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`)));
      expect(lapsed).toMatchObject({ status: 'expired', closedAt: due.toISOString() });
      const history = await testApp.prisma.orderStatusHistory.findMany({
        where: { orderId: order.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(history.map((row) => [row.fromStatus, row.toStatus, row.actorId])).toEqual([
        [null, 'pending_payment', user.id],
        ['pending_payment', 'expired', null],
      ]);
      const givenBack = await testApp.prisma.stockMovement.count({
        where: {
          inventoryId: item.record.id,
          reason: { in: ['reservation_released', 'reservation_expired'] },
        },
      });
      expect(givenBack).toBe(1);

      // It cannot be cancelled now, and it cannot come back.
      await expectProblem(await browser.post(`/me/orders/${order.id}/cancel`), 409, 'CONFLICT');
      await expect(
        testApp.prisma
          .$executeRaw`UPDATE orders SET status = 'pending_payment', closed_at = NULL WHERE id = ${order.id}::uuid`,
      ).rejects.toThrow();

      // The buyer's cart was kept, and they can place the order again.
      const cart = await cartOf(browser);
      expect(cart).toMatchObject({ openOrder: null, canCheckOut: true });
      expect(cart.lines[0]).toMatchObject({ sku: item.sku, quantity: 5, issue: null });
      const again = await placeOrder(browser);
      expect(again.id).not.toBe(order.id);
      expect((await stockOf(item)).reserved).toBe(5);
    });

    it('keeps its stock held for the whole wait, with time to spare before the stock sweep', async () => {
      const { browser, item } = await ready(2);
      const order = await placeOrder(browser);

      // The stock sweep at the moment the wait ends: the hold is still there.
      await testApp.app.get(StockSweeper).runOnce(new Date(Date.parse(order.expiresAt) + 1_000));

      expect((await stockOf(item)).reserved).toBe(2);
      const hold = await testApp.prisma.stockReservation.findFirstOrThrow({
        where: { referenceType: 'order', referenceId: order.id },
      });
      expect(hold.status).toBe('active');
      expect(hold.expiresAt?.getTime()).toBeGreaterThan(Date.parse(order.expiresAt) + 60_000);
    });

    describe('before the worker has reached it', () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      it('reads as lapsed and does not stand in the way of a new order', async () => {
        const { browser, user, item } = await ready(2);
        const order = await placeOrder(browser);

        // Only the clock the application reads is moved; nothing was swept.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(Date.parse(order.expiresAt) + 5_000));

        expect((await cartOf(browser)).openOrder).toBeNull();
        const checkout = await checkoutOf(browser);
        expect(checkout.issues).toEqual([]);

        const response = await sendOrder(browser, checkout.pricingHash);
        expect(response.status).toBe(201);
        const next = orderSchema.parse(await response.json());

        expect(next.id).not.toBe(order.id);
        expect(
          orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`))).status,
        ).toBe('expired');
        // The first order's hold went back as the second was placed: two packs held, not four.
        expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 2 });
        expect(await ordersOf(user.id)).toBe(2);
      });

      it('lapses when its buyer looks at it', async () => {
        const { browser, item } = await ready(3);
        const order = await placeOrder(browser);

        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(Date.parse(order.expiresAt) + 5_000));

        const seen = orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`)));
        expect(seen.status).toBe('expired');
        expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      });
    });

    it('lapses the orders it can when one cannot be closed', async () => {
      const first = await ready(2);
      const second = await ready(2);
      const stuck = await placeOrder(first.browser);
      const fine = await placeOrder(second.browser);
      // The first order's stock record is damaged so that its hold cannot be given back.
      await testApp.prisma.$executeRaw`
        UPDATE inventory SET reserved = 0 WHERE id = ${first.item.record.id}::uuid`;

      const due = new Date(Math.max(Date.parse(stuck.expiresAt), Date.parse(fine.expiresAt)) + 1);
      await testApp.app.get(OrdersService).expireDue(due);

      const statusOf = async (id: string): Promise<string> =>
        (await testApp.prisma.order.findUniqueOrThrow({ where: { id } })).status;
      expect(await statusOf(fine.id)).toBe('expired');
      expect(await statusOf(stuck.id)).toBe('pending_payment');
      expect((await stockOf(second.item)).reserved).toBe(0);

      // Put right, the stuck order lapses on the next sweep.
      await testApp.prisma.$executeRaw`
        UPDATE inventory SET reserved = 2 WHERE id = ${first.item.record.id}::uuid`;
      await testApp.app.get(OrdersService).expireDue(due);
      expect(await statusOf(stuck.id)).toBe('expired');
    });
  });

  describe("nobody reaches another's checkout or order", () => {
    it('needs a signed-in account for the checkout and for every order route', async () => {
      const visitor = new TestBrowser(testApp.url);
      const { browser } = await ready(1);
      const order = await placeOrder(browser);

      await expectProblem(await visitor.get('/checkout'), 401, 'UNAUTHENTICATED');
      await expectProblem(
        await visitor.put('/checkout', {
          shipToAddressId: null,
          billToAddressId: null,
          deliveryMethodCode: null,
        }),
        401,
        'UNAUTHENTICATED',
      );
      await expectProblem(await sendOrder(visitor, 'a'.repeat(64)), 401, 'UNAUTHENTICATED');
      await expectProblem(await visitor.get(`/me/orders/${order.id}`), 401, 'UNAUTHENTICATED');
      await expectProblem(
        await visitor.post(`/me/orders/${order.id}/cancel`),
        401,
        'UNAUTHENTICATED',
      );
    });

    it("answers 'not found' for another account's order, to read or to cancel, and leaves it alone", async () => {
      const { browser, item } = await ready(2);
      const order = await placeOrder(browser);
      const { browser: stranger } = await buyer();
      const { browser: staff } = await signedIn(testApp, { roles: ['staff_sales'] });

      for (const intruder of [stranger, staff]) {
        await expectProblem(await intruder.get(`/me/orders/${order.id}`), 404, 'NOT_FOUND');
        await expectProblem(await intruder.post(`/me/orders/${order.id}/cancel`), 404, 'NOT_FOUND');
      }
      // The same answer as for an order that does not exist.
      await expectProblem(
        await stranger.get('/me/orders/0193a5b0-0000-7000-8000-000000000000'),
        404,
        'NOT_FOUND',
      );
      expect(orderSchema.parse(await ok(await browser.get(`/me/orders/${order.id}`))).status).toBe(
        'pending_payment',
      );
      expect((await stockOf(item)).reserved).toBe(2);
    });

    it("does not let a checkout use another account's address", async () => {
      const { browser, addressId } = await ready(1);
      const other = await buyer();

      await expectProblem(
        await browser.put('/checkout', {
          shipToAddressId: other.addressId,
          billToAddressId: null,
          deliveryMethodCode: null,
        }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await browser.put('/checkout', {
          shipToAddressId: addressId,
          billToAddressId: other.addressId,
          deliveryMethodCode: null,
        }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await browser.put('/checkout', {
          shipToAddressId: addressId,
          billToAddressId: null,
          deliveryMethodCode: 'TNOSUCHMETHOD',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect((await checkoutOf(browser)).shipToAddressId).toBe(addressId);
    });

    it("places an order from the caller's own cart only: a visitor's cart in the browser is not ordered", async () => {
      const mine = await sellable(10);
      const left = await sellable(10);
      const { user } = await buyer();
      const browser = new TestBrowser(testApp.url);
      await addToCart(browser, left.sku, 4);
      await browser.signIn(user.email, user.password);
      // Not merged: the buyer adds one size to their own cart and orders.
      await addToCart(browser, mine.sku, 1);

      const order = await placeOrder(browser);

      expect(order.lines.map((line) => line.sku)).toEqual([mine.sku]);
      expect((await stockOf(left)).reserved).toBe(0);
      expect(cartSchema.parse(await ok(await browser.get('/cart'))).guestCartWaiting).toBe(true);
    });
  });

  describe('money', () => {
    it('is whole paise from the cart to the stored order, with quantity prices and several lines', async () => {
      const first = await sellable(100, { priceMinor: 33_333 });
      const second = await sellable(100, { priceMinor: 1 });
      await ok(
        await admin.post(`/admin/catalogue/variants/${first.variantId}/price-tiers`, {
          audience: 'all',
          minQuantity: 7,
          priceMinor: 29_999,
        }),
      );
      const { browser } = await buyer();
      await addToCart(browser, first.sku, 7);
      await addToCart(browser, second.sku, 3);

      const order: Order = await placeOrder(browser);

      const subtotal = 29_999 * 7 + 3;
      expect(order.lines.map((line) => line.lineTotal.amountMinor)).toEqual([29_999 * 7, 3]);
      expect(order.totals).toEqual({
        subtotal: inr(subtotal),
        delivery: inr(4_900),
        tax: { status: 'not_configured', amount: inr(0) },
        total: inr(subtotal + 4_900),
      });
      for (const amount of JSON.stringify(order).matchAll(/"amountMinor":([^,}]+)/g)) {
        expect(amount[1]).toMatch(/^\d+$/);
      }
    });
  });
});
