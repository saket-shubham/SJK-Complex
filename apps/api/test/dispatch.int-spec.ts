import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminOrderSchema,
  adminShipmentPageSchema,
  type AdminCategory,
  type AdminOrder,
  type AdminWarehouse,
  type Order,
} from '@app/contracts';
import { hideTestCategories, makeCategory, ok } from './setup/catalogue.js';
import {
  addAddress,
  addToCart,
  makeArea,
  makeSellable,
  placeOrder,
  retireCheckoutFixtures,
  type DeliveryArea,
  type Sellable,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { orderOf, payFor, staffOrderOf, staffStep } from './setup/payments.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Dispatch and tracking.
//
// What these tests are about: a consignment is booked by the carrier adapter in use, by
// hand or by the simulator, which contacts nobody and marks what it makes up as demo; a
// shipment collects tracking events that only move forwards and that nothing can change;
// a problem puts the shipment under review, where staff send it again or give it up,
// which cancels the order and refunds it in full without touching the stock; and a buyer
// is told what happened and when, and nothing else.

const SIMULATED_CARRIER = 'Carrier simulator (demo)';

describe('dispatch and tracking', () => {
  let testApp: TestApp;
  /** The same store with the carrier simulator in use. */
  let simApp: TestApp;
  let admin: TestBrowser;
  let staff: TestBrowser;
  let support: TestBrowser;
  let simStaff: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;

  interface Bought {
    browser: TestBrowser;
    user: TestUser;
    item: Sellable;
    order: Order;
  }

  /** A buyer with a paid order of two packs of a new size, of which twenty are on hand. */
  const bought = async (): Promise<Bought> => {
    const made = await signedIn(testApp);
    await addAddress(made.browser, area.pincode);
    const item = await makeSellable(admin, category.id, warehouse.id, 20);
    await addToCart(made.browser, item.sku, 2);
    const order = await placeOrder(made.browser);
    const paid = await payFor(testApp, made.browser, order);
    return { ...made, item, order: paid.order };
  };

  /** The same, handed to a carrier by hand. */
  const sent = async (): Promise<Bought & { staffOrder: AdminOrder }> => {
    const made = await bought();
    await staffStep(staff, made.order.id, 'start-packing');
    const staffOrder = await staffStep(staff, made.order.id, 'ship', {
      carrier: 'Northline Carriers',
      trackingRef: 'NL-4471/22',
    });
    return { ...made, staffOrder };
  };

  const record = (who: TestBrowser, orderId: string, body: Record<string, unknown>) =>
    who.post(`/admin/orders/${orderId}/tracking`, body);
  const recorded = async (
    who: TestBrowser,
    orderId: string,
    body: Record<string, unknown>,
  ): Promise<AdminOrder> => {
    const response = await record(who, orderId, body);
    const text = await response.text();
    expect(response.status, `tracking: ${text}`).toBe(200);
    return adminOrderSchema.parse(JSON.parse(text));
  };
  const resolve = (who: TestBrowser, orderId: string, body: Record<string, unknown>) =>
    who.post(`/admin/orders/${orderId}/tracking/resolve`, body);
  const resolved = async (
    who: TestBrowser,
    orderId: string,
    body: Record<string, unknown>,
  ): Promise<AdminOrder> => {
    const response = await resolve(who, orderId, body);
    const text = await response.text();
    expect(response.status, `resolve: ${text}`).toBe(200);
    return adminOrderSchema.parse(JSON.parse(text));
  };
  const kindsOf = (order: { shipment: { events: { kind: string }[] } | null }): string[] =>
    order.shipment?.events.map((event) => event.kind) ?? [];
  const auditOf = (action: string, targetId: string) =>
    testApp.prisma.auditEvent.findMany({ where: { action, targetId } });
  const mailTo = (user: TestUser): string[] =>
    testApp.mailbox.filter((mail) => mail.to === user.email).map((mail) => mail.subject);
  const onHand = async (item: Sellable): Promise<{ onHand: number; reserved: number }> => {
    const row = await testApp.prisma.inventory.findUniqueOrThrow({
      where: { id: item.record.id },
      select: { onHand: true, reserved: true },
    });
    return row;
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    simApp = await createTestApp({ env: { CARRIER_PROVIDER: 'simulator' } });
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    const clerk = await signedIn(testApp, { roles: ['staff_orders'], fullName: 'Order Clerk' });
    staff = clerk.browser;
    ({ browser: support } = await signedIn(testApp, {
      roles: ['staff_support'],
      fullName: 'Support Agent',
    }));
    // The same member of staff, at the store that uses the simulator.
    simStaff = new TestBrowser(simApp.url);
    await simStaff.signIn(clerk.user.email, clerk.user.password);
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(admin);
    area = await makeArea(admin, 4_900);
  });

  afterAll(async () => {
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await simApp.close();
    await testApp.close();
  });

  describe('handing an order over by hand', () => {
    it('says which adapter books, before anything is sent', async () => {
      const { order } = await bought();
      const packing = await staffStep(staff, order.id, 'start-packing');

      expect(packing.dispatch).toEqual({
        provider: 'manual',
        label: 'Entered by staff',
        sandbox: false,
      });
      expect(packing.shipment).toMatchObject({
        state: 'preparing',
        provider: 'manual',
        simulated: false,
        events: [],
        problem: null,
      });
      expect(packing.actions).toMatchObject({ ship: true, tracking: [], resolveShipment: false });
    });

    it('needs the carrier to be named, and changes nothing without it', async () => {
      const { order, item } = await bought();
      await staffStep(staff, order.id, 'start-packing');

      const refused = await expectProblem(
        await staff.post(`/admin/orders/${order.id}/ship`, { trackingRef: 'NL-1' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(refused.errors).toEqual([
        { path: 'carrier', code: 'REQUIRED', message: 'Name the carrier' },
      ]);
      await expectProblem(
        await staff.post(`/admin/orders/${order.id}/ship`),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        await staff.post(`/admin/orders/${order.id}/ship`, { carrier: 'N' }),
        422,
        'VALIDATION_FAILED',
      );

      const still = await staffOrderOf(staff, order.id);
      expect(still.status).toBe('processing');
      expect(still.shipment).toMatchObject({ state: 'preparing', carrier: null, events: [] });
      // The goods are still held, not sold.
      expect(await onHand(item)).toEqual({ onHand: 20, reserved: 2 });
    });

    it('books what staff typed and writes the first event', async () => {
      const { browser, order, staffOrder } = await sent();

      expect(staffOrder.status).toBe('shipped');
      expect(staffOrder.shipment).toMatchObject({
        state: 'shipped',
        carrier: 'Northline Carriers',
        trackingRef: 'NL-4471/22',
        provider: 'manual',
        simulated: false,
        problem: null,
      });
      expect(staffOrder.shipment?.events).toHaveLength(1);
      expect(staffOrder.shipment?.events[0]).toMatchObject({
        kind: 'booked',
        source: 'staff',
        demo: false,
        exceptionReason: null,
        note: null,
        recordedBy: 'Order Clerk',
      });
      expect(staffOrder.shipment?.events[0]?.at).toBe(staffOrder.shipment?.shippedAt);
      expect(staffOrder.actions).toMatchObject({
        deliver: true,
        cancel: false,
        tracking: ['in_transit', 'out_for_delivery', 'delivered', 'exception'],
        resolveShipment: false,
      });

      // The buyer is told what happened and when, and nothing else about the event.
      const seen = await orderOf(browser, order.id);
      expect(seen.shipment).toMatchObject({
        state: 'shipped',
        carrier: 'Northline Carriers',
        trackingRef: 'NL-4471/22',
        simulated: false,
      });
      expect(seen.shipment?.events).toEqual([
        { kind: 'booked', at: staffOrder.shipment?.shippedAt, demo: false },
      ]);
    });
  });

  describe('recording what the carrier reported', () => {
    it('moves forwards only, and shows the buyer each event without the staff note', async () => {
      const { browser, order } = await sent();

      const onWay = await recorded(staff, order.id, {
        kind: 'in_transit',
        note: 'Left the depot, says the carrier on the phone',
      });
      expect(kindsOf(onWay)).toEqual(['booked', 'in_transit']);
      expect(onWay.shipment?.events[1]).toMatchObject({
        source: 'staff',
        demo: false,
        note: 'Left the depot, says the carrier on the phone',
        recordedBy: 'Order Clerk',
      });
      expect(onWay.actions.tracking).toEqual(['out_for_delivery', 'delivered', 'exception']);

      // The same step again, or a step back, is refused and writes nothing.
      await expectProblem(await record(staff, order.id, { kind: 'in_transit' }), 409, 'CONFLICT');
      const out = await recorded(staff, order.id, { kind: 'out_for_delivery' });
      expect(out.actions.tracking).toEqual(['delivered', 'exception']);
      await expectProblem(await record(staff, order.id, { kind: 'in_transit' }), 409, 'CONFLICT');
      await expectProblem(
        await record(staff, order.id, { kind: 'out_for_delivery' }),
        409,
        'CONFLICT',
      );
      expect(kindsOf(await staffOrderOf(staff, order.id))).toEqual([
        'booked',
        'in_transit',
        'out_for_delivery',
      ]);

      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('shipped');
      expect(kindsOf(seen)).toEqual(['booked', 'in_transit', 'out_for_delivery']);
      for (const event of seen.shipment?.events ?? []) {
        expect(Object.keys(event).sort()).toEqual(['at', 'demo', 'kind']);
      }
      expect(JSON.stringify(seen)).not.toContain('Left the depot');
      expect(JSON.stringify(seen)).not.toContain('Order Clerk');
    });

    it('takes "delivered" as the order’s own step', async () => {
      const { browser, user, order } = await sent();

      const done = await recorded(staff, order.id, { kind: 'delivered', note: 'Signed for' });
      expect(done.status).toBe('delivered');
      expect(done.closedAt).not.toBeNull();
      expect(done.shipment).toMatchObject({ state: 'delivered' });
      expect(done.shipment?.deliveredAt).toBe(done.closedAt);
      expect(kindsOf(done)).toEqual(['booked', 'delivered']);
      expect(done.shipment?.events[1]).toMatchObject({ source: 'staff', note: 'Signed for' });
      expect(done.actions).toMatchObject({ deliver: false, tracking: [], resolveShipment: false });
      expect(done.history.at(-1)).toMatchObject({ from: 'shipped', status: 'delivered' });
      expect(await auditOf('order.delivered', order.id)).toHaveLength(1);

      await testApp.deliverOutbox();
      expect(mailTo(user).some((subject) => subject.includes('delivered'))).toBe(true);

      // From now a return may be asked for, as after "Mark as delivered".
      const seen = await orderOf(browser, order.id);
      expect(seen.returnWindowEndsAt).not.toBeNull();
      // Nothing more can be recorded.
      await expectProblem(
        await record(staff, order.id, { kind: 'exception', exceptionReason: 'damaged' }),
        409,
        'CONFLICT',
      );
    });

    it('writes the last event when the order is marked as delivered the old way', async () => {
      const { order } = await sent();

      const done = await staffStep(staff, order.id, 'deliver');
      expect(kindsOf(done)).toEqual(['booked', 'delivered']);
      expect(done.shipment?.events[1]).toMatchObject({ source: 'staff', demo: false, note: null });
    });

    it('is for an order that is on its way, and for nothing else', async () => {
      const { order } = await bought();
      await expectProblem(await record(staff, order.id, { kind: 'in_transit' }), 409, 'CONFLICT');
      await staffStep(staff, order.id, 'start-packing');
      await expectProblem(await record(staff, order.id, { kind: 'delivered' }), 409, 'CONFLICT');
      expect((await staffOrderOf(staff, order.id)).status).toBe('processing');

      await expectProblem(
        await record(staff, '0193a5b0-0000-7000-8000-000000000000', { kind: 'in_transit' }),
        404,
        'NOT_FOUND',
      );
    });

    it('names an event, with a reason for a problem and for nothing else', async () => {
      const { order } = await sent();

      const noReason = await expectProblem(
        await record(staff, order.id, { kind: 'exception' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(noReason.errors?.map((error) => [error.path, error.message])).toEqual([
        ['exceptionReason', 'Say what the problem is'],
      ]);
      await expectProblem(
        await record(staff, order.id, { kind: 'in_transit', exceptionReason: 'damaged' }),
        422,
        'VALIDATION_FAILED',
      );
      // `booked` is written by handing over, never by this route; a state is not an event.
      for (const kind of ['booked', 'shipped', 'undelivered', '']) {
        await expectProblem(await record(staff, order.id, { kind }), 422, 'VALIDATION_FAILED');
      }
      await expectProblem(
        await record(staff, order.id, { kind: 'in_transit', note: 'n'.repeat(501) }),
        422,
        'VALIDATION_FAILED',
      );
      expect(kindsOf(await staffOrderOf(staff, order.id))).toEqual(['booked']);
    });

    it('is for order staff: support staff read, and a buyer is refused', async () => {
      const { browser, order } = await sent();

      await expectProblem(
        await record(support, order.id, { kind: 'in_transit' }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        await resolve(support, order.id, { resolution: 'send_again', note: 'Trying again' }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(await record(browser, order.id, { kind: 'delivered' }), 403, 'FORBIDDEN');
      await expectProblem(
        await record(new TestBrowser(testApp.url), order.id, { kind: 'delivered' }),
        401,
        'UNAUTHENTICATED',
      );

      // Support staff see the events, as they see the order.
      const read = await staffOrderOf(support, order.id);
      expect(kindsOf(read)).toEqual(['booked']);
      expect(read.status).toBe('shipped');
    });
  });

  describe('a shipment the carrier reported a problem with', () => {
    /** A sent order whose shipment is under review. */
    const troubled = async (): Promise<Bought & { staffOrder: AdminOrder }> => {
      const made = await sent();
      await recorded(staff, made.order.id, { kind: 'in_transit' });
      const staffOrder = await recorded(staff, made.order.id, {
        kind: 'exception',
        exceptionReason: 'delivery_failed',
        note: 'Nobody at the address, the carrier says',
      });
      return { ...made, staffOrder };
    };

    it('waits for a decision: nothing else can be done to it', async () => {
      const { browser, order, staffOrder } = await troubled();

      expect(staffOrder.status).toBe('shipped');
      expect(staffOrder.shipment).toMatchObject({ state: 'exception', problem: 'delivery_failed' });
      expect(staffOrder.shipment?.deliveredAt).toBeNull();
      expect(staffOrder.shipment?.events.at(-1)).toMatchObject({
        kind: 'exception',
        exceptionReason: 'delivery_failed',
        note: 'Nobody at the address, the carrier says',
        source: 'staff',
      });
      expect(staffOrder.actions).toEqual({
        startPacking: false,
        ship: false,
        deliver: false,
        cancel: false,
        tracking: [],
        resolveShipment: true,
      });

      await expectProblem(await staff.post(`/admin/orders/${order.id}/deliver`), 409, 'CONFLICT');
      await expectProblem(await record(staff, order.id, { kind: 'delivered' }), 409, 'CONFLICT');
      await expectProblem(
        await record(staff, order.id, { kind: 'out_for_delivery' }),
        409,
        'CONFLICT',
      );
      // The cancel form is for an order that was not sent; this one is resolved instead.
      await expectProblem(
        await staff.post(`/admin/orders/${order.id}/cancel`, { reason: 'It did not arrive' }),
        409,
        'CONFLICT',
      );
      const still = await staffOrderOf(staff, order.id);
      expect(still.status).toBe('shipped');
      expect(still.shipment?.state).toBe('exception');

      // The audit entry names the problem, not what staff wrote.
      const [entry] = await auditOf('shipment.problem_recorded', order.id);
      expect(entry?.targetType).toBe('order');
      expect(entry?.data).toEqual({
        orderNumber: order.orderNumber,
        shipmentId: expect.any(String) as string,
        problem: 'delivery_failed',
        source: 'staff',
      });

      // The buyer is told that there is a problem, not which, and not what staff wrote.
      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('shipped');
      expect(seen.shipment?.state).toBe('exception');
      expect(kindsOf(seen)).toEqual(['booked', 'in_transit', 'exception']);
      expect(JSON.stringify(seen)).not.toContain('delivery_failed');
      expect(JSON.stringify(seen)).not.toContain('Nobody at the address');
    });

    it('is found under the "needs review" filter and by its references', async () => {
      const { order, staffOrder } = await troubled();
      const list = async (query: string) =>
        adminShipmentPageSchema.parse(await ok(await support.get(`/admin/shipments?${query}`)));

      const review = await list('state=exception&pageSize=100');
      const row = review.items.find((one) => one.orderId === order.id);
      expect(row).toMatchObject({
        state: 'exception',
        problem: 'delivery_failed',
        orderNumber: order.orderNumber,
        simulated: false,
      });
      expect(review.items.every((one) => one.state === 'exception')).toBe(true);
      expect(review.total).toBe(
        await testApp.prisma.shipment.count({ where: { state: 'exception' } }),
      );
      expect(
        (await list('state=shipped&pageSize=100')).items.some((one) => one.orderId === order.id),
      ).toBe(false);

      // Search: part of the order number in any case, or of the carrier's reference.
      const byOrder = await list(`q=${order.orderNumber.toLowerCase()}`);
      expect(byOrder.items.map((one) => one.orderId)).toEqual([order.id]);
      const unique = `ZQ${order.orderNumber.slice(-6)}`;
      await resolved(staff, order.id, {
        resolution: 'send_again',
        note: 'Sent again with another carrier',
        carrier: 'Second Carrier',
        trackingRef: unique,
      });
      const byRef = await list(`q=${unique.toLowerCase()}`);
      expect(byRef.items.map((one) => one.orderId)).toEqual([order.id]);
      expect(byRef.items[0]).toMatchObject({ state: 'shipped', problem: null });
      expect((await list('q=NO-SUCH-REFERENCE-ANYWHERE')).total).toBe(0);
      expect(staffOrder.id).toBe(order.id);
    });

    it('can be sent again, which starts the journey anew', async () => {
      const { browser, order } = await troubled();

      const noNote = await expectProblem(
        await resolve(staff, order.id, { resolution: 'send_again' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(noNote.errors?.map((error) => error.path)).toEqual(['note']);
      await expectProblem(
        await resolve(staff, order.id, { resolution: 'refund_half', note: 'Half of it back' }),
        422,
        'VALIDATION_FAILED',
      );

      const again = await resolved(staff, order.id, {
        resolution: 'send_again',
        note: 'The buyer will be in on Friday',
      });
      expect(again.status).toBe('shipped');
      // Nothing was typed, so the shipment keeps its carrier and reference.
      expect(again.shipment).toMatchObject({
        state: 'shipped',
        carrier: 'Northline Carriers',
        trackingRef: 'NL-4471/22',
        problem: null,
      });
      expect(kindsOf(again)).toEqual(['booked', 'in_transit', 'exception', 'booked']);
      expect(again.shipment?.events.at(-1)).toMatchObject({
        source: 'staff',
        note: 'The buyer will be in on Friday',
        recordedBy: 'Order Clerk',
      });
      expect(again.actions).toMatchObject({
        deliver: true,
        tracking: ['in_transit', 'out_for_delivery', 'delivered', 'exception'],
        resolveShipment: false,
      });
      const [entry] = await auditOf('shipment.sent_again', order.id);
      expect(entry?.data).toMatchObject({
        orderNumber: order.orderNumber,
        carrier: 'Northline Carriers',
        trackingRef: 'NL-4471/22',
        reason: 'The buyer will be in on Friday',
      });

      // It is no longer under review, so there is nothing to resolve.
      await expectProblem(
        await resolve(staff, order.id, { resolution: 'send_again', note: 'Once more' }),
        409,
        'CONFLICT',
      );
      await expectProblem(
        await resolve(staff, order.id, { resolution: 'cancel_and_refund', note: 'Give it up' }),
        409,
        'CONFLICT',
      );

      const done = await staffStep(staff, order.id, 'deliver');
      expect(done.status).toBe('delivered');
      expect(kindsOf(await orderOf(browser, order.id))).toEqual([
        'booked',
        'in_transit',
        'exception',
        'booked',
        'delivered',
      ]);
    });

    it('gives the shipment no reference of the old carrier when another carrier is named', async () => {
      const { order } = await troubled();

      const again = await resolved(staff, order.id, {
        resolution: 'send_again',
        note: 'Sent with another carrier',
        carrier: 'Eastway Freight',
      });
      // The reference NL-4471/22 was Northline's: it says nothing about this consignment.
      expect(again.shipment).toMatchObject({
        state: 'shipped',
        carrier: 'Eastway Freight',
        trackingRef: null,
      });
      const [entry] = await auditOf('shipment.sent_again', order.id);
      expect(entry?.data).toMatchObject({ carrier: 'Eastway Freight', trackingRef: null });
    });

    it('keeps the reference when the same carrier is named again', async () => {
      const { order } = await troubled();
      const again = await resolved(staff, order.id, {
        resolution: 'send_again',
        note: 'The same carrier tries again',
        carrier: 'Northline Carriers',
      });
      expect(again.shipment).toMatchObject({
        carrier: 'Northline Carriers',
        trackingRef: 'NL-4471/22',
      });
    });

    it('is decided once when two members of staff decide at the same moment', async () => {
      const { order } = await troubled();
      const givenUp = { resolution: 'cancel_and_refund', note: 'Lost by the carrier' };

      const answers = await Promise.all([
        resolve(staff, order.id, givenUp),
        resolve(staff, order.id, givenUp),
        resolve(staff, order.id, { resolution: 'send_again', note: 'Try once more' }),
      ]);
      expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409, 409]);

      // Whichever won, the order holds one decision: a refund of everything, or none at all.
      const refunds = await testApp.prisma.refund.findMany({ where: { orderId: order.id } });
      const now = await testApp.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { status: true },
      });
      if (now.status === 'cancelled') {
        expect(refunds).toHaveLength(1);
        expect(Number(refunds[0]?.amountMinor)).toBe(order.totals.total.amountMinor);
        expect(await auditOf('shipment.sent_again', order.id)).toHaveLength(0);
      } else {
        expect(now.status).toBe('shipped');
        expect(refunds).toHaveLength(0);
        expect(await auditOf('shipment.sent_again', order.id)).toHaveLength(1);
      }
    });

    it('can be given up: the order is cancelled and refunded in full, and the stock is left alone', async () => {
      const { browser, user, order, item } = await troubled();
      // The goods left the stock when the order was sent.
      expect(await onHand(item)).toEqual({ onHand: 18, reserved: 0 });

      // No request names an amount: one that is sent all the same is not read.
      const closed = await resolved(staff, order.id, {
        resolution: 'cancel_and_refund',
        note: 'Lost by the carrier',
        amountMinor: 1,
        status: 'delivered',
      });
      expect(closed.status).toBe('cancelled');
      expect(closed.closedAt).not.toBeNull();
      expect(closed.shipment).toMatchObject({ state: 'undelivered', problem: null });
      expect(closed.shipment?.deliveredAt).toBeNull();
      expect(closed.history.at(-1)).toMatchObject({
        from: 'shipped',
        status: 'cancelled',
        by: 'store',
        actorName: 'Order Clerk',
        reason: 'Lost by the carrier',
      });
      expect(closed.actions).toEqual({
        startPacking: false,
        ship: false,
        deliver: false,
        cancel: false,
        tracking: [],
        resolveShipment: false,
      });
      // Everything that was paid, and nothing else.
      expect(closed.refunds).toHaveLength(1);
      expect(closed.refunds[0]).toMatchObject({
        amount: order.totals.total,
        status: 'pending',
        reason: 'order_cancelled',
        requestedBy: 'Order Clerk',
        note: 'Lost by the carrier',
      });
      expect(closed.payments[0]?.refundable.amountMinor).toBe(0);

      // Known issue 65 stays: nothing is put back into stock by this step.
      expect(await onHand(item)).toEqual({ onHand: 18, reserved: 0 });

      const [entry] = await auditOf('order.cancelled_undelivered', order.id);
      expect(entry?.data).toEqual({
        orderNumber: order.orderNumber,
        from: 'shipped',
        shipmentId: expect.any(String) as string,
        reason: 'Lost by the carrier',
        refundId: closed.refunds[0]?.id,
        refundMinor: order.totals.total.amountMinor,
      });

      await testApp.deliverOutbox();
      expect(mailTo(user)).toContain(`Order ${order.orderNumber} was cancelled`);
      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('cancelled');
      expect(seen.shipment?.state).toBe('undelivered');
      expect(seen.canCancel).toBe(false);
      expect(seen.returnWindowEndsAt).toBeNull();

      // Once, and for good.
      await expectProblem(
        await resolve(staff, order.id, { resolution: 'cancel_and_refund', note: 'And again' }),
        409,
        'CONFLICT',
      );
      await expectProblem(
        await resolve(staff, order.id, { resolution: 'send_again', note: 'After all' }),
        409,
        'CONFLICT',
      );
      await expectProblem(await staff.post(`/admin/orders/${order.id}/deliver`), 409, 'CONFLICT');
      expect((await staffOrderOf(staff, order.id)).refunds).toHaveLength(1);
    });
  });

  describe('what the database refuses', () => {
    it('keeps a tracking event as it was written', async () => {
      const { order } = await sent();
      const shipment = await testApp.prisma.shipment.findUniqueOrThrow({
        where: { orderId: order.id },
        include: { events: true },
      });
      const [event] = shipment.events;
      expect(event).toBeDefined();

      await expect(
        testApp.prisma.shipmentEvent.update({
          where: { id: event?.id ?? '' },
          data: { kind: 'delivered' },
        }),
      ).rejects.toThrow(/append-only/);
      await expect(
        testApp.prisma.shipmentEvent.delete({ where: { id: event?.id ?? '' } }),
      ).rejects.toThrow(/append-only/);
      await expect(testApp.prisma.$executeRawUnsafe('TRUNCATE shipment_events')).rejects.toThrow(
        /append-only/,
      );
      expect(await testApp.prisma.shipmentEvent.count({ where: { shipmentId: shipment.id } })).toBe(
        1,
      );
    });

    it('takes no event for a shipment that was not handed over, and none without its reason', async () => {
      const { order } = await bought();
      await staffStep(staff, order.id, 'start-packing');
      const packing = await testApp.prisma.shipment.findUniqueOrThrow({
        where: { orderId: order.id },
      });
      const write = (shipmentId: string, more: Record<string, unknown>) =>
        testApp.prisma.shipmentEvent.create({
          data: { shipmentId, kind: 'in_transit', source: 'staff', ...more },
        });

      await expect(write(packing.id, {})).rejects.toThrow();

      const { order: other } = await sent();
      const onWay = await testApp.prisma.shipment.findUniqueOrThrow({
        where: { orderId: other.id },
      });
      await expect(write(onWay.id, { kind: 'exception' })).rejects.toThrow();
      await expect(write(onWay.id, { exceptionReason: 'damaged' })).rejects.toThrow();
      await expect(write(onWay.id, { source: '  ' })).rejects.toThrow();
      // An event of the simulator is sample data, and says so.
      await expect(write(onWay.id, { source: 'simulator', isDemo: false })).rejects.toThrow();
      expect(await testApp.prisma.shipmentEvent.count({ where: { shipmentId: onWay.id } })).toBe(1);
    });

    it('lets a shipment take only the steps in the list', async () => {
      const { order } = await sent();
      const shipment = await testApp.prisma.shipment.findUniqueOrThrow({
        where: { orderId: order.id },
      });
      const move = (state: 'preparing' | 'shipped' | 'delivered' | 'exception' | 'undelivered') =>
        testApp.prisma.shipment.update({ where: { id: shipment.id }, data: { state } });

      await expect(move('preparing')).rejects.toThrow(/cannot become/);
      // Given up only from under review, and only for an order that was cancelled.
      await expect(move('undelivered')).rejects.toThrow(/cannot become/);
      await move('exception');
      await expect(move('delivered')).rejects.toThrow(/cannot become/);
      await expect(move('undelivered')).rejects.toThrow();
      await expect(
        testApp.prisma.shipment.delete({ where: { id: shipment.id } }),
      ).rejects.toThrow();
      await move('shipped');
      await expect(
        testApp.prisma.shipment.update({
          where: { id: shipment.id },
          data: { provider: 'simulator', isDemo: false },
        }),
      ).rejects.toThrow();
    });

    it('lets a sent order be cancelled only while its shipment is under review', async () => {
      const { order } = await sent();
      const cancel = () =>
        testApp.prisma.order.update({
          where: { id: order.id },
          data: { status: 'cancelled', closedAt: new Date() },
        });

      await expect(cancel()).rejects.toThrow(/cannot become/);
      expect((await staffOrderOf(staff, order.id)).status).toBe('shipped');

      await recorded(staff, order.id, { kind: 'exception', exceptionReason: 'returned_to_store' });
      await resolved(staff, order.id, {
        resolution: 'cancel_and_refund',
        note: 'Came back to the store',
      });
      // And a cancelled order stays cancelled.
      await expect(
        testApp.prisma.order.update({ where: { id: order.id }, data: { status: 'shipped' } }),
      ).rejects.toThrow();
    });
  });

  describe('with the carrier simulator', () => {
    it('books a consignment that says it is a demonstration, and asks for no carrier', async () => {
      const { browser, order } = await bought();
      const packing = adminOrderSchema.parse(
        await ok(await simStaff.post(`/admin/orders/${order.id}/start-packing`)),
      );
      expect(packing.dispatch).toEqual({
        provider: 'simulator',
        label: 'Carrier simulator (contacts nobody)',
        sandbox: true,
      });

      // An empty body; what a form might still send is ignored.
      const handed = adminOrderSchema.parse(
        await ok(
          await simStaff.post(`/admin/orders/${order.id}/ship`, {
            carrier: 'A real carrier',
            trackingRef: 'REAL-1',
          }),
        ),
      );
      expect(handed.status).toBe('shipped');
      expect(handed.shipment).toMatchObject({
        state: 'shipped',
        carrier: SIMULATED_CARRIER,
        provider: 'simulator',
        simulated: true,
      });
      expect(handed.shipment?.trackingRef).toMatch(/^DEMO-[0-9A-F]{12}-1$/);
      expect(handed.shipment?.events).toHaveLength(1);
      expect(handed.shipment?.events[0]).toMatchObject({
        kind: 'booked',
        source: 'simulator',
        demo: true,
        recordedBy: 'Order Clerk',
      });

      // The buyer sees the same marks.
      const seen = await orderOf(browser, order.id);
      expect(seen.shipment).toMatchObject({ carrier: SIMULATED_CARRIER, simulated: true });
      expect(seen.shipment?.events).toEqual([
        { kind: 'booked', at: handed.shipment?.shippedAt, demo: true },
      ]);
    });

    it('is advanced by staff, step by step, to delivered', async () => {
      const { browser, user, order } = await bought();
      await ok(await simStaff.post(`/admin/orders/${order.id}/start-packing`));
      await ok(await simStaff.post(`/admin/orders/${order.id}/ship`, {}));

      let current = await staffOrderOf(simStaff, order.id);
      const taken: string[] = [];
      // "Advance the simulated consignment": the first step that is not a problem.
      for (let presses = 0; presses < 5 && current.actions.tracking.length > 0; presses += 1) {
        const next = current.actions.tracking.find((kind) => kind !== 'exception');
        if (next === undefined) break;
        taken.push(next);
        current = await recorded(simStaff, order.id, { kind: next });
      }
      expect(taken).toEqual(['in_transit', 'out_for_delivery', 'delivered']);
      expect(current.status).toBe('delivered');
      expect(current.shipment?.state).toBe('delivered');
      expect(kindsOf(current)).toEqual(['booked', 'in_transit', 'out_for_delivery', 'delivered']);
      expect(
        current.shipment?.events.every((event) => event.demo && event.source === 'simulator'),
      ).toBe(true);

      await simApp.deliverOutbox();
      expect(
        simApp.mailbox.some((mail) => mail.to === user.email && mail.subject.includes('delivered')),
      ).toBe(true);
      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('delivered');
      expect(seen.shipment?.events.every((event) => event.demo)).toBe(true);
    });

    it('simulates a problem, its review and a second consignment', async () => {
      const { order } = await bought();
      await ok(await simStaff.post(`/admin/orders/${order.id}/start-packing`));
      const handed = adminOrderSchema.parse(
        await ok(await simStaff.post(`/admin/orders/${order.id}/ship`, {})),
      );
      const first = handed.shipment?.trackingRef ?? '';

      const problem = await recorded(simStaff, order.id, {
        kind: 'exception',
        exceptionReason: 'damaged',
      });
      expect(problem.shipment).toMatchObject({ state: 'exception', problem: 'damaged' });
      expect(problem.shipment?.events.at(-1)).toMatchObject({ demo: true, source: 'simulator' });
      expect(problem.actions.resolveShipment).toBe(true);

      const again = await resolved(simStaff, order.id, {
        resolution: 'send_again',
        note: 'Packed again and sent',
        // The simulator takes no notice of what is typed.
        carrier: 'A real carrier',
      });
      expect(again.shipment).toMatchObject({
        state: 'shipped',
        carrier: SIMULATED_CARRIER,
        simulated: true,
        problem: null,
      });
      expect(again.shipment?.trackingRef).toBe(first.replace(/-1$/, '-2'));
      expect(kindsOf(again)).toEqual(['booked', 'exception', 'booked']);
      expect(again.shipment?.events.every((event) => event.demo)).toBe(true);

      // A made-up carrier is not carried over when a person books the next one by hand.
      await recorded(simStaff, order.id, { kind: 'exception', exceptionReason: 'delivery_failed' });
      const refused = await expectProblem(
        await resolve(staff, order.id, { resolution: 'send_again', note: 'By a real carrier now' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(refused.errors?.map((error) => error.path)).toEqual(['carrier']);
      const real = await resolved(staff, order.id, {
        resolution: 'send_again',
        note: 'By a real carrier now',
        carrier: 'Northline Carriers',
      });
      expect(real.shipment).toMatchObject({
        carrier: 'Northline Carriers',
        trackingRef: null,
        provider: 'manual',
        simulated: false,
      });
      expect(real.shipment?.events.at(-1)).toMatchObject({
        kind: 'booked',
        source: 'staff',
        demo: false,
      });
      await staffStep(staff, order.id, 'deliver');
    });
  });
});
