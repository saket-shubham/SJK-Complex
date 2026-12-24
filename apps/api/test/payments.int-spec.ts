import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  adminOrderPageSchema,
  adminOrderSchema,
  orderPageSchema,
  orderSummaryDocumentSchema,
  simulatorSessionSchema,
  type AdminCategory,
  type AdminWarehouse,
  type Order,
} from '@app/contracts';
import { StockService, StockSweeper } from '../src/modules/inventory/index.js';
import { DOCUMENT_NUMBER_PATTERN } from '../src/modules/orders/order-number.js';
import { PaymentsService, SimulatorProvider } from '../src/modules/payments/index.js';
import { OrdersService } from '../src/modules/orders/index.js';
import { hideTestCategories, makeCategory, ok } from './setup/catalogue.js';
import {
  addAddress,
  addToCart,
  cartOf,
  changeSize,
  makeArea,
  makeSellable,
  placeOrder,
  retireCheckoutFixtures,
  type DeliveryArea,
  type Sellable,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import {
  deliver,
  orderOf,
  payFor,
  postWebhook,
  providerEvent,
  staffOrderOf,
  staffStep,
  startPayment,
} from './setup/payments.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Payments, the order's life after payment, and the order summary.
//
// What these tests are about: an order is paid for only by a message that the provider
// signed; a message is processed once however often and however late it arrives; a payment
// that does not match its order confirms nothing and is kept for staff to send back; what is
// refunded never exceeds what was received; the goods of an order are held from the moment it
// is placed until it is sent, and given back exactly once if it is not; the summary of a paid
// order never changes; and nobody reaches another account's order, payment or summary.

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' });

describe('payments and the order after payment', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let staff: TestBrowser;
  let support: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;

  interface Placed {
    browser: TestBrowser;
    user: TestUser;
    item: Sellable;
    order: Order;
  }

  /** A buyer with an order of their own that waits for payment: `quantity` packs of a new size. */
  const placed = async (quantity = 2, stock = 20): Promise<Placed> => {
    const item = await makeSellable(admin, category.id, warehouse.id, stock);
    const made = await signedIn(testApp);
    await addAddress(made.browser, area.pincode);
    await addToCart(made.browser, item.sku, quantity);
    return { ...made, item, order: await placeOrder(made.browser) };
  };

  /** The same, paid for. */
  const paid = async (quantity = 2, stock = 20): Promise<Placed & { ref: string }> => {
    const made = await placed(quantity, stock);
    const { order, ref } = await payFor(testApp, made.browser, made.order);
    return { ...made, order, ref };
  };

  const totalOf = (order: Order): number => order.totals.total.amountMinor;
  const stockOf = (item: Sellable): Promise<{ onHand: number; reserved: number }> =>
    testApp.prisma.inventory.findUniqueOrThrow({
      where: { id: item.record.id },
      select: { onHand: true, reserved: true },
    });
  const attemptsOf = (orderId: string) =>
    testApp.prisma.paymentAttempt.findMany({
      where: { orderId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  const mailTo = (user: TestUser): string[] =>
    testApp.mailbox.filter((mail) => mail.to === user.email).map((mail) => mail.subject);
  const eventsOfType = async (type: string, orderId: string): Promise<number> =>
    (await testApp.prisma.outboxEvent.findMany({ where: { type } })).filter(
      (event) => (event.payload as { orderId?: string }).orderId === orderId,
    ).length;
  const auditOf = (action: string, targetId: string) =>
    testApp.prisma.auditEvent.findMany({ where: { action, targetId } });
  /** Lapses the orders whose wait is over a second after this order's. */
  const lapse = (order: Order): Promise<number> =>
    testApp.app.get(OrdersService).expireDue(new Date(Date.parse(order.expiresAt) + 1_000));

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    ({ browser: staff } = await signedIn(testApp, {
      roles: ['staff_orders'],
      fullName: 'Order Clerk',
    }));
    ({ browser: support } = await signedIn(testApp, { roles: ['staff_support'] }));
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

  describe('beginning to pay', () => {
    it('sends the buyer to the provider’s page for the order’s own total', async () => {
      const { browser, order } = await placed(3);
      expect(order.payment).toMatchObject({
        state: 'unpaid',
        canPay: true,
        provider: { name: 'simulator', sandbox: true },
        paid: null,
        paidAt: null,
        refunded: inr(0),
        refundPending: inr(0),
      });

      const ref = await startPayment(browser, order.id);

      const [attempt, ...others] = await attemptsOf(order.id);
      expect(others).toEqual([]);
      expect(attempt).toMatchObject({
        provider: 'simulator',
        providerRef: ref,
        status: 'initiated',
        amountMinor: BigInt(totalOf(order)),
        currency: 'INR',
        capturedMinor: null,
        refundedMinor: 0n,
        review: null,
      });
      expect(attempt?.expiresAt.toISOString()).toBe(order.expiresAt);

      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('pending_payment');
      expect(seen.payment).toMatchObject({ state: 'in_progress', canPay: true, paid: null });
    });

    it('answers with the same page when asked again, and opens one payment', async () => {
      const { browser, order } = await placed();
      const first = await startPayment(browser, order.id);

      const again = await Promise.all([
        startPayment(browser, order.id),
        startPayment(browser, order.id),
        startPayment(browser, order.id),
      ]);

      expect(new Set([first, ...again]).size).toBe(1);
      expect(await attemptsOf(order.id)).toHaveLength(1);
    });

    it('takes no amount and no state from the request', async () => {
      const { browser, order } = await placed();

      const response = await browser.post(`/me/orders/${order.id}/payment`, {
        amountMinor: 1,
        status: 'paid',
        paid: true,
      });

      expect(response.status).toBe(200);
      const [attempt] = await attemptsOf(order.id);
      expect(attempt).toMatchObject({ amountMinor: BigInt(totalOf(order)), status: 'initiated' });
      expect((await orderOf(browser, order.id)).status).toBe('pending_payment');
    });

    it('is refused for an order that no longer waits for payment', async () => {
      const { browser, order } = await placed();
      await ok(await browser.post(`/me/orders/${order.id}/cancel`));

      await expectProblem(await browser.post(`/me/orders/${order.id}/payment`), 409, 'CONFLICT');
      expect(await attemptsOf(order.id)).toEqual([]);
    });

    it('needs the order’s own buyer', async () => {
      const { order } = await placed();
      const { browser: stranger } = await signedIn(testApp);

      await expectProblem(await stranger.post(`/me/orders/${order.id}/payment`), 404, 'NOT_FOUND');
      await expectProblem(
        await new TestBrowser(testApp.url).post(`/me/orders/${order.id}/payment`),
        401,
        'UNAUTHENTICATED',
      );
      expect(await attemptsOf(order.id)).toEqual([]);
    });
  });

  describe('a payment that succeeds', () => {
    it('confirms the order, keeps its goods for it and writes its summary', async () => {
      const { browser, user, item, order } = await placed(3);
      const ref = await startPayment(browser, order.id);

      const ack = await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));

      expect(ack).toEqual({ received: true, duplicate: false });
      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('confirmed');
      expect(seen.confirmedAt).not.toBeNull();
      expect(seen.closedAt).toBeNull();
      expect(seen.payment).toMatchObject({
        state: 'paid',
        canPay: false,
        paid: inr(totalOf(order)),
        refunded: inr(0),
      });
      expect(seen.payment.paidAt).not.toBeNull();
      expect(seen.summaryNumber).toMatch(DOCUMENT_NUMBER_PATTERN);
      expect(seen.timeline.map((step) => [step.status, step.by])).toEqual([
        ['pending_payment', 'buyer'],
        ['confirmed', 'system'],
      ]);
      expect(seen.canCancel).toBe(true);
      // Everything the order was placed with is as it was.
      expect(seen.lines).toEqual(order.lines);
      expect(seen.totals).toEqual(order.totals);
      expect(seen.shipTo).toEqual(order.shipTo);

      // The goods are still held, not yet sold, and the hold no longer runs out.
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 3 });
      const hold = await testApp.prisma.stockReservation.findFirstOrThrow({
        where: { referenceType: 'order', referenceId: order.id },
      });
      expect(hold).toMatchObject({ status: 'active', expiresAt: null });
      const farAhead = new Date(Date.parse(order.expiresAt) + 30 * 86_400_000);
      await testApp.app.get(StockSweeper).runOnce(farAhead);
      await testApp.app.get(OrdersService).expireDue(farAhead);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 3 });
      expect((await orderOf(browser, order.id)).status).toBe('confirmed');

      // What was ordered has left the cart, and the buyer may order again.
      const cart = await cartOf(browser);
      expect(cart.lines).toEqual([]);
      expect(cart.openOrder).toBeNull();

      await testApp.deliverOutbox();
      expect(mailTo(user)).toEqual([`Order ${order.orderNumber} is confirmed`]);
      const mail = testApp.mailbox.find((one) => one.to === user.email);
      expect(mail?.text).toContain('simulated payment: no money moved');
      expect(mail?.text).toContain(`/account/orders/${order.id}`);
    });

    it('keeps a line the buyer raised after ordering, and what they added since', async () => {
      const { browser, item, order } = await placed(2);
      const other = await makeSellable(admin, category.id, warehouse.id, 10);
      // While the order waits the cart cannot be changed through the API, so the change a
      // buyer could have made at another moment is written directly.
      await testApp.prisma.cartItem.updateMany({
        where: { cart: { userId: (await browser.session()).user?.id ?? '' } },
        data: { quantity: 5 },
      });

      await payFor(testApp, browser, order);
      await addToCart(browser, other.sku, 1);

      const cart = await cartOf(browser);
      expect(cart.lines.map((line) => [line.sku, line.quantity]).sort()).toEqual(
        [
          [item.sku, 5],
          [other.sku, 1],
        ].sort(),
      );
    });

    it('is reported by the simulator’s page only through the provider’s message', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);
      const visitor = new TestBrowser(testApp.url);

      const session = simulatorSessionSchema.parse(
        await ok(await visitor.get(`/payments/simulator/sessions/${ref}`)),
      );
      expect(session).toMatchObject({
        ref,
        orderNumber: order.orderNumber,
        amount: inr(totalOf(order)),
        state: 'open',
        returnTo: `/checkout/payment-result?order=${order.id}`,
      });

      const chosen = await visitor.post(`/payments/simulator/sessions/${ref}/outcome`, {
        outcome: 'success',
      });
      expect(await ok(chosen)).toEqual({
        accepted: true,
        returnTo: `/checkout/payment-result?order=${order.id}`,
      });

      // Choosing an outcome has paid for nothing: the provider's message has not arrived.
      expect((await orderOf(browser, order.id)).status).toBe('pending_payment');
      const closed = simulatorSessionSchema.parse(
        await ok(await visitor.get(`/payments/simulator/sessions/${ref}`)),
      );
      expect(closed.state).toBe('closed');
      // A page is used once.
      await expectProblem(
        await visitor.post(`/payments/simulator/sessions/${ref}/outcome`, { outcome: 'failure' }),
        409,
        'CONFLICT',
      );

      await testApp.deliverOutbox();
      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
      expect(await attemptsOf(order.id)).toMatchObject([{ status: 'captured', review: null }]);
    });

    it('does not open the simulator’s page for a reference it did not make', async () => {
      const visitor = new TestBrowser(testApp.url);
      const unknown = 'A'.repeat(32);

      await expectProblem(
        await visitor.get(`/payments/simulator/sessions/${unknown}`),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await visitor.post(`/payments/simulator/sessions/${unknown}/outcome`, {
          outcome: 'success',
        }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await visitor.get('/payments/simulator/sessions/short'),
        422,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('a message that is not the provider’s', () => {
    it('is refused, kept nowhere, and pays for nothing', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);
      const event = providerEvent('payment.captured', ref, totalOf(order));
      const body = JSON.stringify(event);
      const good = testApp.app.get(SimulatorProvider).sign(body);
      const tolerance = testApp.config.payments.webhookToleranceSeconds;
      const old = new Date(Date.now() - (tolerance + 30) * 1000);
      const ahead = new Date(Date.now() + (tolerance + 30) * 1000);

      const attempts: [string, Parameters<typeof postWebhook>[2]][] = [
        ['no signature', { signature: null }],
        ['an empty signature', { signature: '' }],
        ['not a signature', { signature: 'paid=yes' }],
        ['a signature made with another key', { signature: `${good.slice(0, -4)}0000` }],
        ['the signature of another body', { body: body.replace(String(totalOf(order)), '1') }],
        ['a signature older than the tolerance', { signedAt: old }],
        ['a signature from the future', { signedAt: ahead }],
        // The time is part of what is signed: a fresh time on an old signature does not pass.
        [
          'an old signature with a new time',
          {
            signature: `t=${Math.floor(Date.now() / 1000)},${
              testApp.app.get(SimulatorProvider).sign(body, old).split(',')[1] ?? ''
            }`,
          },
        ],
      ];
      for (const [what, options] of attempts) {
        // The body of "another body" is signed for the original, so the two do not match.
        const sent = options?.body === undefined ? options : { ...options, signature: good };
        const response = await postWebhook(testApp, event, sent);
        expect(response.status, what).toBe(401);
        await expectProblem(response, 401, 'WEBHOOK_SIGNATURE_INVALID');
      }

      expect(await testApp.prisma.providerEvent.count({ where: { eventId: event.id } })).toBe(0);
      expect((await orderOf(browser, order.id)).status).toBe('pending_payment');
      expect(await attemptsOf(order.id)).toMatchObject([{ status: 'initiated' }]);

      // The same message with its real signature is accepted.
      expect((await deliver(testApp, event)).duplicate).toBe(false);
      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
    });

    it('is refused when it is signed but says nothing the store understands', async () => {
      const event = providerEvent('payment.captured', 'whatever-reference-0001', 100);

      const response = await postWebhook(testApp, event, { body: '{"hello":"world"}' });

      await expectProblem(response, 422, 'VALIDATION_FAILED');
      expect(await testApp.prisma.providerEvent.count({ where: { eventId: event.id } })).toBe(0);
    });

    it('is answered "not found" for a provider that is not in use', async () => {
      const response = await fetch(`${testApp.url}/api/v1/webhooks/payments/other_provider`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      await expectProblem(response, 404, 'NOT_FOUND');
    });

    it('is filed as unmatched when it names a payment the store does not know', async () => {
      const event = providerEvent('payment.captured', `unknown_${Date.now()}_reference`, 5_000);

      expect(await deliver(testApp, event)).toEqual({ received: true, duplicate: false });

      expect(
        await testApp.prisma.providerEvent.findFirstOrThrow({ where: { eventId: event.id } }),
      ).toMatchObject({ outcome: 'unmatched', attemptId: null });
    });

    it('keeps of a message only references and amounts', async () => {
      const { order, ref } = await paid();

      const events = await testApp.prisma.providerEvent.findMany({
        where: { attempt: { orderId: order.id } },
      });
      expect(events).toHaveLength(1);
      expect(Object.keys(events[0]?.payload as object).sort()).toEqual(
        [
          'amountMinor',
          'currency',
          'failureCode',
          'id',
          'occurredAt',
          'paymentRef',
          'refundRef',
          'type',
        ].sort(),
      );
      expect(events[0]?.payload).toMatchObject({ paymentRef: ref });
    });
  });

  describe('a message that arrives more than once', () => {
    it('is processed once: one confirmation, one summary, one email', async () => {
      const { browser, user, item, order } = await placed(2);
      const ref = await startPayment(browser, order.id);
      const event = providerEvent('payment.captured', ref, totalOf(order));

      expect((await deliver(testApp, event)).duplicate).toBe(false);
      expect((await deliver(testApp, event)).duplicate).toBe(true);
      await testApp.deliverOutbox();
      // A day later, as far as the provider is concerned, and after the email went out.
      expect((await deliver(testApp, event)).duplicate).toBe(true);
      await testApp.deliverOutbox();

      expect(await testApp.prisma.providerEvent.count({ where: { eventId: event.id } })).toBe(1);
      expect(await attemptsOf(order.id)).toHaveLength(1);
      const history = await testApp.prisma.orderStatusHistory.findMany({
        where: { orderId: order.id },
      });
      expect(history.map((row) => row.toStatus).sort()).toEqual(['confirmed', 'pending_payment']);
      expect(await testApp.prisma.orderDocument.count({ where: { orderId: order.id } })).toBe(1);
      expect(await testApp.prisma.order.count({ where: { buyerId: user.id } })).toBe(1);
      expect(await eventsOfType('order.confirmed', order.id)).toBe(1);
      expect(mailTo(user)).toEqual([`Order ${order.orderNumber} is confirmed`]);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 2 });
    });

    it('is processed once when the copies arrive at the same moment', async () => {
      const { browser, user, order } = await placed();
      const ref = await startPayment(browser, order.id);
      const event = providerEvent('payment.captured', ref, totalOf(order));

      const acks = await Promise.all(Array.from({ length: 6 }, () => deliver(testApp, event)));
      await testApp.deliverOutbox();

      expect(acks.filter((ack) => !ack.duplicate)).toHaveLength(1);
      expect(await testApp.prisma.providerEvent.count({ where: { eventId: event.id } })).toBe(1);
      expect(await testApp.prisma.orderDocument.count({ where: { orderId: order.id } })).toBe(1);
      expect(await eventsOfType('order.confirmed', order.id)).toBe(1);
      expect(mailTo(user)).toHaveLength(1);
    });

    it('is processed once when the simulator reports a payment twice', async () => {
      const { browser, user, order } = await placed();
      const ref = await startPayment(browser, order.id);

      await ok(
        await browser.post(`/payments/simulator/sessions/${ref}/outcome`, {
          outcome: 'success_twice',
        }),
      );
      await testApp.deliverOutbox();

      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
      expect(
        await testApp.prisma.providerEvent.count({ where: { attempt: { orderId: order.id } } }),
      ).toBe(1);
      expect(await eventsOfType('order.confirmed', order.id)).toBe(1);
      expect(mailTo(user)).toEqual([`Order ${order.orderNumber} is confirmed`]);
    });

    it('changes nothing when a second message, with another id, reports the same payment', async () => {
      const { browser, user, order, ref } = await paid();
      const before = await orderOf(browser, order.id);

      const ack = await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));
      await testApp.deliverOutbox();

      expect(ack.duplicate).toBe(false);
      expect(
        await testApp.prisma.providerEvent.findMany({
          where: { attempt: { orderId: order.id } },
          orderBy: { receivedAt: 'asc' },
          select: { outcome: true },
        }),
      ).toEqual([{ outcome: 'applied' }, { outcome: 'ignored' }]);
      expect(await orderOf(browser, order.id)).toEqual(before);
      expect(mailTo(user)).toHaveLength(1);
    });

    it('sends one email when the worker delivers an order’s event a second time', async () => {
      const { user, order } = await paid();
      await testApp.deliverOutbox();
      expect(mailTo(user)).toHaveLength(1);

      // As after a crash between sending and saying so: the event is waiting again.
      const events = await testApp.prisma.outboxEvent.findMany({
        where: { type: 'order.confirmed' },
      });
      const event = events.find(
        (one) => (one.payload as { orderId?: string }).orderId === order.id,
      );
      await testApp.prisma.outboxEvent.update({
        where: { id: event?.id ?? '' },
        data: { state: 'pending', processedAt: null, nextAttemptAt: new Date(0) },
      });
      await testApp.deliverOutbox();

      expect(mailTo(user)).toHaveLength(1);
      expect(await testApp.prisma.notification.count({ where: { orderId: order.id } })).toBe(1);
    });
  });

  describe('a payment that fails or is not finished', () => {
    it('leaves the order waiting, and the buyer may try again', async () => {
      const { browser, user, item, order } = await placed(2);
      const first = await startPayment(browser, order.id);

      await deliver(testApp, providerEvent('payment.failed', first, 0));

      const failed = await orderOf(browser, order.id);
      expect(failed.status).toBe('pending_payment');
      expect(failed.payment).toMatchObject({ state: 'failed', canPay: true, paid: null });
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 2 });

      const second = await startPayment(browser, order.id);
      expect(second).not.toBe(first);
      await deliver(testApp, providerEvent('payment.captured', second, totalOf(order)));

      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
      expect(await attemptsOf(order.id)).toMatchObject([
        { providerRef: first, status: 'failed', failureCode: 'declined', capturedMinor: null },
        { providerRef: second, status: 'captured', review: null },
      ]);
      await testApp.deliverOutbox();
      expect(mailTo(user)).toEqual([`Order ${order.orderNumber} is confirmed`]);
    });

    it('reads as not finished when the provider closes the attempt', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);

      await deliver(testApp, providerEvent('payment.expired', ref, 0));

      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('pending_payment');
      expect(seen.payment).toMatchObject({ state: 'expired', canPay: true });
      expect(await startPayment(browser, order.id)).not.toBe(ref);
    });

    it('does not undo a payment that was received', async () => {
      const { browser, order, ref } = await paid();

      await deliver(testApp, providerEvent('payment.failed', ref, 0));
      await deliver(testApp, providerEvent('payment.expired', ref, 0));

      expect((await orderOf(browser, order.id)).payment.state).toBe('paid');
      expect(await attemptsOf(order.id)).toMatchObject([{ status: 'captured', review: null }]);
    });

    it('lapses with its order when nobody pays, and gives the goods back', async () => {
      const { browser, item, order } = await placed(4);
      await startPayment(browser, order.id);

      expect(await lapse(order)).toBeGreaterThanOrEqual(1);

      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('expired');
      expect(seen.payment).toMatchObject({ state: 'expired', canPay: false, paid: null });
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      await expectProblem(await browser.post(`/me/orders/${order.id}/payment`), 409, 'CONFLICT');
    });
  });

  describe('a payment whose amount is not the order’s', () => {
    it('confirms nothing and waits for staff, who send back what was received', async () => {
      const { browser, user, item, order } = await placed(2);
      const ref = await startPayment(browser, order.id);
      const received = totalOf(order) - 100;

      const ack = await deliver(testApp, providerEvent('payment.captured', ref, received));

      expect(ack).toEqual({ received: true, duplicate: false });
      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('pending_payment');
      expect(seen.confirmedAt).toBeNull();
      expect(seen.summaryNumber).toBeNull();
      expect(seen.payment).toMatchObject({
        state: 'under_review',
        canPay: false,
        paid: inr(received),
      });
      const [attempt] = await attemptsOf(order.id);
      expect(attempt).toMatchObject({
        status: 'captured',
        review: 'amount_mismatch',
        amountMinor: BigInt(totalOf(order)),
        capturedMinor: BigInt(received),
      });
      expect(
        await testApp.prisma.providerEvent.findFirstOrThrow({ where: { attemptId: attempt?.id } }),
      ).toMatchObject({ outcome: 'flagged' });
      const [audit] = await auditOf('payment.held_for_review', attempt?.id ?? '');
      expect(audit).toMatchObject({
        actorId: null,
        data: {
          orderId: order.id,
          review: 'amount_mismatch',
          expectedMinor: totalOf(order),
          receivedMinor: received,
        },
      });
      // Nothing more can be paid for it, and nobody was told that it was confirmed.
      await expectProblem(await browser.post(`/me/orders/${order.id}/payment`), 409, 'CONFLICT');
      await testApp.deliverOutbox();
      expect(mailTo(user)).toEqual([]);

      // The order lapses like any other that was not paid for, and its goods go back.
      await lapse(order);
      expect((await orderOf(browser, order.id)).status).toBe('expired');
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });

      // Staff find it and send back what was received: not the order's total.
      const list = adminOrderPageSchema.parse(
        await ok(await staff.get(`/admin/orders?attention=1&q=${order.orderNumber}`)),
      );
      expect(list.items).toMatchObject([{ id: order.id, attention: true }]);
      const before = await staffOrderOf(staff, order.id);
      expect(before.payments).toMatchObject([
        { review: 'amount_mismatch', captured: inr(received), refundable: inr(received) },
      ]);
      const after = adminOrderSchema.parse(
        await ok(
          await staff.post(`/admin/payments/${attempt?.id}/refund`, {
            reason: 'The amount received was not the amount of the order',
            amountMinor: 1,
          }),
        ),
      );
      expect(after.refunds).toMatchObject([
        {
          amount: inr(received),
          status: 'pending',
          reason: 'payment_not_matched',
          requestedBy: 'Order Clerk',
        },
      ]);
      expect(after.payments).toMatchObject([{ refunded: inr(received), refundable: inr(0) }]);

      await testApp.deliverOutbox();
      const settled = await orderOf(browser, order.id);
      expect(settled.payment).toMatchObject({ refunded: inr(received), refundPending: inr(0) });
      expect(settled.refunds).toMatchObject([{ status: 'processed', amount: inr(received) }]);
      expect(mailTo(user)).toEqual([`Refund for order ${order.orderNumber}`]);
      const gone = adminOrderPageSchema.parse(
        await ok(await staff.get(`/admin/orders?attention=1&q=${order.orderNumber}`)),
      );
      expect(gone.items).toEqual([]);
    });

    it('confirms nothing when the currency is another', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);

      await deliver(
        testApp,
        providerEvent('payment.captured', ref, totalOf(order), { currency: 'USD' }),
      );

      expect((await orderOf(browser, order.id)).status).toBe('pending_payment');
      expect(await attemptsOf(order.id)).toMatchObject([{ review: 'amount_mismatch' }]);
    });

    it('is what the simulator’s "a different amount" produces', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);

      await ok(
        await browser.post(`/payments/simulator/sessions/${ref}/outcome`, {
          outcome: 'amount_mismatch',
        }),
      );
      await testApp.deliverOutbox();

      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('pending_payment');
      expect(seen.payment.state).toBe('under_review');
    });
  });

  describe('a payment that arrives late', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('does not revive an order that has lapsed, and is kept for staff to send back', async () => {
      const { browser, user, item, order } = await placed(3);
      const ref = await startPayment(browser, order.id);
      await lapse(order);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });

      await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));

      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('expired');
      expect(seen.summaryNumber).toBeNull();
      expect(seen.payment).toMatchObject({ state: 'under_review', paid: inr(totalOf(order)) });
      expect(await attemptsOf(order.id)).toMatchObject([
        { status: 'captured', review: 'late_capture' },
      ]);
      // The goods it had held stay free for others.
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      await testApp.deliverOutbox();
      expect(mailTo(user)).toEqual([]);
    });

    it('does not revive an order its buyer cancelled', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);
      await ok(await browser.post(`/me/orders/${order.id}/cancel`));

      await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));

      expect((await orderOf(browser, order.id)).status).toBe('cancelled');
      expect(await attemptsOf(order.id)).toMatchObject([{ review: 'late_capture' }]);
    });

    it('is what the simulator’s "reports it late" produces, once its wait is over', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);

      await ok(
        await browser.post(`/payments/simulator/sessions/${ref}/outcome`, {
          outcome: 'success_late',
        }),
      );
      await testApp.deliverOutbox();
      // The message is not due yet.
      expect((await orderOf(browser, order.id)).status).toBe('pending_payment');

      const waiting = await testApp.prisma.outboxEvent.findMany({
        where: { type: 'payment_simulator.message', state: 'pending' },
      });
      const message = waiting.find(
        (event) => (event.payload as { paymentRef?: string }).paymentRef === ref,
      );
      const late = testApp.config.payments.simulatorLateSeconds * 1000;
      expect(message?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + late - 5_000);

      await testApp.prisma.outboxEvent.update({
        where: { id: message?.id ?? '' },
        data: { nextAttemptAt: new Date() },
      });
      await testApp.deliverOutbox();
      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
    });

    it('still confirms an order whose time is just up, while its goods are held', async () => {
      const { browser, item, order } = await placed(2);
      const ref = await startPayment(browser, order.id);

      // Only the clock the application reads is moved; nothing was swept.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(Date.parse(order.expiresAt) + 5_000));
      await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));

      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 2 });
    });

    it('lapses the order instead when its goods are no longer held', async () => {
      const { browser, item, order } = await placed(2);
      const ref = await startPayment(browser, order.id);
      // The stock sweep ran after the hold's own time; the order sweep has not run.
      await testApp.app.get(StockSweeper).runOnce(new Date(Date.parse(order.expiresAt) + 600_000));
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      expect(
        (await testApp.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status,
      ).toBe('pending_payment');

      await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));

      expect(
        (await testApp.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status,
      ).toBe('expired');
      expect(await attemptsOf(order.id)).toMatchObject([{ review: 'late_capture' }]);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      expect((await testApp.app.get(StockService).reconcile()).differences).toEqual([]);
      expect((await orderOf(browser, order.id)).payment.state).toBe('under_review');
    });

    it('is a second payment when the order was already paid for by another attempt', async () => {
      const { browser, order } = await placed();
      const first = await startPayment(browser, order.id);
      await deliver(testApp, providerEvent('payment.failed', first, 0));
      const second = await startPayment(browser, order.id);
      await deliver(testApp, providerEvent('payment.captured', second, totalOf(order)));

      // The provider now says that the first attempt took the money after all.
      await deliver(testApp, providerEvent('payment.captured', first, totalOf(order)));

      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('confirmed');
      expect(seen.payment).toMatchObject({ state: 'paid', paid: inr(totalOf(order) * 2) });
      const attempts = await attemptsOf(order.id);
      expect(attempts).toMatchObject([
        { providerRef: first, status: 'captured', review: 'duplicate_capture' },
        { providerRef: second, status: 'captured', review: null },
      ]);
      expect(await testApp.prisma.orderDocument.count({ where: { orderId: order.id } })).toBe(1);

      // Staff send the second payment back. The one that paid for the order cannot be
      // refunded this way.
      const [extra, used] = attempts;
      await expectProblem(
        await staff.post(`/admin/payments/${used?.id}/refund`, { reason: 'Trying the wrong one' }),
        409,
        'CONFLICT',
      );
      await ok(
        await staff.post(`/admin/payments/${extra?.id}/refund`, { reason: 'Paid for twice' }),
      );
      await testApp.deliverOutbox();
      const after = await orderOf(browser, order.id);
      expect(after.status).toBe('confirmed');
      expect(after.payment).toMatchObject({ state: 'paid', refunded: inr(totalOf(order)) });
    });
  });

  describe('cancelling an order that was paid for', () => {
    it('gives the goods back and refunds the payment in full, once', async () => {
      const { browser, user, item, order } = await paid(3);
      await testApp.deliverOutbox();

      const cancelled = await ok<Order>(await browser.post(`/me/orders/${order.id}/cancel`));
      // Asked again, it answers the same and refunds nothing more.
      await ok(await browser.post(`/me/orders/${order.id}/cancel`));

      expect(cancelled).toMatchObject({ status: 'cancelled', canCancel: false });
      expect(cancelled.closedAt).not.toBeNull();
      expect(cancelled.payment).toMatchObject({
        state: 'paid',
        refunded: inr(0),
        refundPending: inr(totalOf(order)),
      });
      expect(cancelled.refunds).toMatchObject([
        { amount: inr(totalOf(order)), status: 'pending', reason: 'order_cancelled' },
      ]);
      expect(cancelled.timeline.at(-1)).toMatchObject({ status: 'cancelled', by: 'buyer' });
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      expect((await testApp.app.get(StockService).reconcile()).differences).toEqual([]);

      await testApp.deliverOutbox();
      const settled = await orderOf(browser, order.id);
      expect(settled.payment).toMatchObject({
        refunded: inr(totalOf(order)),
        refundPending: inr(0),
      });
      expect(settled.refunds).toHaveLength(1);
      expect(settled.refunds[0]?.processedAt).not.toBeNull();
      expect(mailTo(user)).toEqual([
        `Order ${order.orderNumber} is confirmed`,
        `Order ${order.orderNumber} was cancelled`,
        `Refund for order ${order.orderNumber}`,
      ]);
      // The summary of the order as it was paid for stays.
      expect((await browser.get(`/me/orders/${order.id}/summary`)).status).toBe(200);
    });

    it('is the buyer’s to do until packing begins, and then only staff’s, with a reason', async () => {
      const { browser, item, order } = await paid(2);
      await staffStep(staff, order.id, 'start-packing');

      expect((await orderOf(browser, order.id)).canCancel).toBe(false);
      await expectProblem(await browser.post(`/me/orders/${order.id}/cancel`), 409, 'CONFLICT');
      await expectProblem(
        await staff.post(`/admin/orders/${order.id}/cancel`, { reason: '' }),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        await support.post(`/admin/orders/${order.id}/cancel`, { reason: 'Asked by the buyer' }),
        403,
        'FORBIDDEN',
      );
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 2 });

      const cancelled = await staffStep(staff, order.id, 'cancel', {
        reason: 'The buyer asked by telephone',
      });

      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.shipment).toBeNull();
      expect(cancelled.history.at(-1)).toMatchObject({
        from: 'processing',
        status: 'cancelled',
        by: 'store',
        actorName: 'Order Clerk',
        reason: 'The buyer asked by telephone',
      });
      expect(cancelled.refunds).toMatchObject([
        { amount: inr(totalOf(order)), reason: 'order_cancelled', requestedBy: 'Order Clerk' },
      ]);
      expect(cancelled.actions).toEqual({
        startPacking: false,
        ship: false,
        deliver: false,
        cancel: false,
        // Since Phase 10: nothing to record about a shipment, and none to decide about.
        tracking: [],
        resolveShipment: false,
      });
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      const [audit] = await auditOf('order.cancelled_by_staff', order.id);
      expect(audit?.data).toMatchObject({
        orderNumber: order.orderNumber,
        from: 'processing',
        reason: 'The buyer asked by telephone',
        refundMinor: totalOf(order),
      });
      // Staff cannot cancel twice, and an order that was never paid for is not theirs to cancel.
      await expectProblem(
        await staff.post(`/admin/orders/${order.id}/cancel`, { reason: 'Once more' }),
        409,
        'CONFLICT',
      );
      const unpaid = await placed();
      await expectProblem(
        await staff.post(`/admin/orders/${unpaid.order.id}/cancel`, { reason: 'Not paid for' }),
        409,
        'CONFLICT',
      );
    });

    it('refunds once when the buyer and staff cancel at the same moment', async () => {
      const { browser, item, order } = await paid(2);

      const answers = await Promise.all([
        browser.post(`/me/orders/${order.id}/cancel`),
        staff.post(`/admin/orders/${order.id}/cancel`, { reason: 'Cancelled at the same time' }),
      ]);

      // The buyer's request answers 200 either way: cancelling a cancelled order is no error.
      expect(answers[0].status).toBe(200);
      expect([200, 409]).toContain(answers[1].status);
      expect(await testApp.prisma.refund.count({ where: { orderId: order.id } })).toBe(1);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      const [attempt] = await attemptsOf(order.id);
      expect(attempt?.refundedMinor).toBe(BigInt(totalOf(order)));
    });
  });

  describe('what can be refunded', () => {
    it('is never more than was received', async () => {
      const { order } = await paid();
      const [attempt] = await attemptsOf(order.id);
      await staffStep(staff, order.id, 'cancel', { reason: 'Cancelled to test refunds' });

      // Everything was refunded by the cancellation: nothing is left.
      await expectProblem(
        await staff.post(`/admin/payments/${attempt?.id}/refund`, { reason: 'A second refund' }),
        409,
        'CONFLICT',
      );
      // The database refuses the figure itself, whoever writes it.
      await expect(
        testApp.prisma.$executeRaw`
          UPDATE payment_attempts SET refunded_minor = captured_minor + 1
          WHERE id = ${attempt?.id ?? ''}::uuid`,
      ).rejects.toThrow();
      await expect(
        testApp.prisma.$executeRaw`
          UPDATE payment_attempts SET refunded_minor = -1 WHERE id = ${attempt?.id ?? ''}::uuid`,
      ).rejects.toThrow();
      expect((await attemptsOf(order.id))[0]?.refundedMinor).toBe(BigInt(totalOf(order)));
      expect(await testApp.prisma.refund.count({ where: { orderId: order.id } })).toBe(1);
    });

    it('is refused by the statement that counts it, before the database has to refuse', async () => {
      const { user, order } = await paid();
      const payments = testApp.app.get(PaymentsService);
      // The service is asked directly: no route lets a caller name an amount.
      const ask = (amountMinor: bigint) =>
        testApp.prisma.$transaction((transaction) =>
          payments.refundReturn(transaction, {
            orderId: order.id,
            returnId: randomUUID(),
            amountMinor,
            requestedBy: user.id,
          }),
        );

      await expect(ask(BigInt(totalOf(order)) + 1n)).rejects.toMatchObject({
        code: 'REFUND_EXCEEDS_PAYMENT',
      });
      await expect(ask(0n)).rejects.toMatchObject({ code: 'REFUND_EXCEEDS_PAYMENT' });

      expect((await attemptsOf(order.id))[0]?.refundedMinor).toBe(0n);
      expect(await testApp.prisma.refund.count({ where: { orderId: order.id } })).toBe(0);
    });

    it('is refunded once when two members of staff ask at the same moment', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);
      await lapse(order);
      await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));
      const [attempt] = await attemptsOf(order.id);

      const answers = await Promise.all(
        [staff, admin, staff, admin].map((who) =>
          who.post(`/admin/payments/${attempt?.id}/refund`, { reason: 'Arrived too late' }),
        ),
      );

      expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409, 409, 409]);
      const refunds = await testApp.prisma.refund.findMany({ where: { orderId: order.id } });
      expect(refunds).toMatchObject([{ amountMinor: BigInt(totalOf(order)) }]);
      const audits = await auditOf('payment.refund_requested', attempt?.id ?? '');
      expect(audits).toHaveLength(1);
      expect(audits[0]?.data).toMatchObject({
        orderId: order.id,
        amountMinor: totalOf(order),
        refundReason: 'payment_not_matched',
        reason: 'Arrived too late',
      });
    });

    it('needs order staff, a reason, and a payment that exists', async () => {
      const { browser, order } = await placed();
      const ref = await startPayment(browser, order.id);
      await lapse(order);
      await deliver(testApp, providerEvent('payment.captured', ref, totalOf(order)));
      const [attempt] = await attemptsOf(order.id);
      const path = `/admin/payments/${attempt?.id}/refund`;

      await expectProblem(await support.post(path, { reason: 'Too late' }), 403, 'FORBIDDEN');
      await expectProblem(await browser.post(path, { reason: 'Too late' }), 403, 'FORBIDDEN');
      await expectProblem(await staff.post(path, { reason: 'x' }), 422, 'VALIDATION_FAILED');
      await expectProblem(
        await staff.post(`/admin/payments/${order.id}/refund`, { reason: 'No such payment' }),
        404,
        'NOT_FOUND',
      );
      expect(await testApp.prisma.refund.count({ where: { orderId: order.id } })).toBe(0);
    });

    it('counts as not refunded again when the provider refuses the refund', async () => {
      const { browser, order } = await paid();
      const [attempt] = await attemptsOf(order.id);
      await ok(await browser.post(`/me/orders/${order.id}/cancel`));
      const refund = await testApp.prisma.refund.findFirstOrThrow({
        where: { orderId: order.id },
      });
      // The provider's reference for the refund, as the worker would have stored it.
      await testApp.prisma.refund.update({
        where: { id: refund.id },
        data: { providerRef: `refused_${refund.id}` },
      });
      await testApp.prisma.outboxEvent.updateMany({
        where: { type: 'payment.refund_requested', state: 'pending' },
        data: { nextAttemptAt: new Date(Date.now() + 3_600_000) },
      });

      // A message for another amount is no word about this refund.
      await deliver(
        testApp,
        providerEvent('refund.processed', attempt?.providerRef ?? '', 1, {
          refundRef: `refused_${refund.id}`,
        }),
      );
      expect(
        (await testApp.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } })).status,
      ).toBe('pending');

      await deliver(
        testApp,
        providerEvent('refund.failed', attempt?.providerRef ?? '', totalOf(order), {
          refundRef: `refused_${refund.id}`,
        }),
      );

      const seen = await orderOf(browser, order.id);
      expect(seen.refunds).toMatchObject([{ status: 'failed' }]);
      expect(seen.payment).toMatchObject({ refunded: inr(0), refundPending: inr(0) });
      expect((await attemptsOf(order.id))[0]?.refundedMinor).toBe(0n);
      // Staff see that money is owed, and can ask again.
      const list = adminOrderPageSchema.parse(
        await ok(await staff.get(`/admin/orders?attention=1&q=${order.orderNumber}`)),
      );
      expect(list.items).toMatchObject([{ id: order.id }]);
      const again = adminOrderSchema.parse(
        await ok(
          await staff.post(`/admin/payments/${attempt?.id}/refund`, {
            reason: 'The first refund was refused',
          }),
        ),
      );
      expect(again.refunds.map((one) => [one.status, one.reason])).toEqual([
        ['failed', 'order_cancelled'],
        ['pending', 'order_cancelled'],
      ]);
      // A second word about the refused refund changes nothing.
      await deliver(
        testApp,
        providerEvent('refund.processed', attempt?.providerRef ?? '', totalOf(order), {
          refundRef: `refused_${refund.id}`,
        }),
      );
      expect(
        (await testApp.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } })).status,
      ).toBe('failed');
    });
  });

  describe('packing, sending and delivering', () => {
    it('takes the goods out of stock when the order is sent, and tells the buyer', async () => {
      const { browser, user, item, order } = await paid(3);
      await testApp.deliverOutbox();

      const packing = await staffStep(staff, order.id, 'start-packing');
      expect(packing).toMatchObject({
        status: 'processing',
        shipment: { state: 'preparing', carrier: null, shippedAt: null },
        actions: { startPacking: false, ship: true, deliver: false, cancel: true },
      });
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 3 });

      const sent = await staffStep(staff, order.id, 'ship', {
        carrier: '  Test Carrier ',
        trackingRef: 'TC-2002',
      });
      expect(sent).toMatchObject({
        status: 'shipped',
        closedAt: null,
        shipment: { state: 'shipped', carrier: 'Test Carrier', trackingRef: 'TC-2002' },
        actions: { startPacking: false, ship: false, deliver: true, cancel: false },
      });
      // The hold became a sale: the packs have left the warehouse.
      expect(await stockOf(item)).toEqual({ onHand: 17, reserved: 0 });
      const movements = await testApp.prisma.stockMovement.findMany({
        where: { inventoryId: item.record.id, referenceId: order.id },
        orderBy: { createdAt: 'asc' },
        select: { reason: true, deltaOnHand: true, deltaReserved: true },
      });
      expect(movements).toEqual([
        { reason: 'reservation_made', deltaOnHand: 0, deltaReserved: 3 },
        { reason: 'sale', deltaOnHand: -3, deltaReserved: -3 },
      ]);
      expect((await testApp.app.get(StockService).reconcile()).differences).toEqual([]);

      const delivered = await staffStep(staff, order.id, 'deliver');
      expect(delivered).toMatchObject({
        status: 'delivered',
        shipment: { state: 'delivered' },
        actions: { startPacking: false, ship: false, deliver: false, cancel: false },
      });
      expect(delivered.closedAt).not.toBeNull();
      expect(delivered.history.map((step) => [step.from, step.status, step.by])).toEqual([
        [null, 'pending_payment', 'buyer'],
        ['pending_payment', 'confirmed', 'system'],
        ['confirmed', 'processing', 'store'],
        ['processing', 'shipped', 'store'],
        ['shipped', 'delivered', 'store'],
      ]);

      const seen = await orderOf(browser, order.id);
      expect(seen).toMatchObject({
        status: 'delivered',
        canCancel: false,
        shipment: { state: 'delivered', carrier: 'Test Carrier', trackingRef: 'TC-2002' },
      });
      expect(seen.timeline.map((step) => step.status)).toEqual([
        'pending_payment',
        'confirmed',
        'processing',
        'shipped',
        'delivered',
      ]);
      expect(seen.returnWindowEndsAt).not.toBeNull();
      await expectProblem(await browser.post(`/me/orders/${order.id}/cancel`), 409, 'CONFLICT');

      await testApp.deliverOutbox();
      expect(mailTo(user)).toEqual([
        `Order ${order.orderNumber} is confirmed`,
        `Order ${order.orderNumber} has been sent`,
        `Order ${order.orderNumber} was delivered`,
      ]);
      for (const action of ['order.packing_started', 'order.shipped', 'order.delivered']) {
        expect(await auditOf(action, order.id), action).toHaveLength(1);
      }
      // No message promises when anything arrives.
      const texts = testApp.mailbox.filter((mail) => mail.to === user.email).map((m) => m.text);
      expect(texts.join('\n')).not.toMatch(/within \d+ (hours|business days)|arrive by|tomorrow/i);
    });

    it('takes each step once and only in order', async () => {
      const { item, order } = await paid(2);
      const step = (name: string, body?: Record<string, unknown>) =>
        staff.post(`/admin/orders/${order.id}/${name}`, body);
      const carrier = { carrier: 'Test Carrier' };

      await expectProblem(await step('ship', carrier), 409, 'CONFLICT');
      await expectProblem(await step('deliver'), 409, 'CONFLICT');

      const packing = await Promise.all([step('start-packing'), step('start-packing')]);
      expect(packing.map((answer) => answer.status).sort()).toEqual([200, 409]);
      expect(await testApp.prisma.shipment.count({ where: { orderId: order.id } })).toBe(1);
      await expectProblem(await step('deliver'), 409, 'CONFLICT');
      await expectProblem(await step('ship', { carrier: '' }), 422, 'VALIDATION_FAILED');
      await expectProblem(
        await step('ship', { carrier: 'Test Carrier', trackingRef: '<script>' }),
        422,
        'VALIDATION_FAILED',
      );

      const sending = await Promise.all([step('ship', carrier), step('ship', carrier)]);
      expect(sending.map((answer) => answer.status).sort()).toEqual([200, 409]);
      // Sold once.
      expect(await stockOf(item)).toEqual({ onHand: 18, reserved: 0 });
      await expectProblem(await step('start-packing'), 409, 'CONFLICT');
      await expectProblem(await step('cancel', { reason: 'Too late to cancel' }), 409, 'CONFLICT');

      const delivering = await Promise.all([step('deliver'), step('deliver')]);
      expect(delivering.map((answer) => answer.status).sort()).toEqual([200, 409]);
      const history = await testApp.prisma.orderStatusHistory.findMany({
        where: { orderId: order.id },
      });
      expect(history).toHaveLength(5);
    });

    it('does not pack, send or deliver an order that was not paid for', async () => {
      const { item, order } = await placed(2);

      for (const name of ['start-packing', 'deliver']) {
        await expectProblem(await staff.post(`/admin/orders/${order.id}/${name}`), 409, 'CONFLICT');
      }
      await expectProblem(
        await staff.post(`/admin/orders/${order.id}/ship`, { carrier: 'Test Carrier' }),
        409,
        'CONFLICT',
      );
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 2 });
      expect(await staffOrderOf(staff, order.id)).toMatchObject({
        status: 'pending_payment',
        shipment: null,
        actions: { startPacking: false, ship: false, deliver: false, cancel: false },
      });
    });

    it('is refused by the database for a step an order cannot take', async () => {
      const { order } = await paid();
      const set = (status: string) =>
        testApp.prisma.$executeRawUnsafe(
          `UPDATE orders SET status = '${status}' WHERE id = '${order.id}'`,
        );

      await expect(set('shipped')).rejects.toThrow(/cannot become/);
      await expect(set('pending_payment')).rejects.toThrow(/cannot become/);
      await expect(
        testApp.prisma.$executeRawUnsafe(
          `UPDATE orders SET confirmed_at = now() - interval '1 day' WHERE id = '${order.id}'`,
        ),
      ).rejects.toThrow();
      await expect(
        testApp.prisma.$executeRawUnsafe(
          `DELETE FROM payment_attempts WHERE order_id = '${order.id}'`,
        ),
      ).rejects.toThrow();
      // An order cannot be made "confirmed" without the time of its payment.
      const unpaid = await placed();
      await expect(
        testApp.prisma.$executeRawUnsafe(
          `UPDATE orders SET status = 'confirmed' WHERE id = '${unpaid.order.id}'`,
        ),
      ).rejects.toThrow();
    });
  });

  describe('the back office', () => {
    it('is read by order staff and support, and changed by order staff only', async () => {
      const { browser, order } = await paid();
      const { browser: catalogue } = await signedIn(testApp, { roles: ['staff_catalogue'] });
      const visitor = new TestBrowser(testApp.url);
      const reads = [
        '/admin/orders',
        `/admin/orders/${order.id}`,
        '/admin/shipments',
        '/admin/returns',
      ];

      for (const path of reads) {
        expect((await staff.get(path)).status, path).toBe(200);
        expect((await support.get(path)).status, path).toBe(200);
        expect((await admin.get(path)).status, path).toBe(200);
        await expectProblem(await catalogue.get(path), 403, 'FORBIDDEN');
        await expectProblem(await browser.get(path), 403, 'FORBIDDEN');
        await expectProblem(await visitor.get(path), 401, 'UNAUTHENTICATED');
      }
      for (const who of [support, catalogue, browser]) {
        await expectProblem(
          await who.post(`/admin/orders/${order.id}/start-packing`),
          403,
          'FORBIDDEN',
        );
      }
      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
    });

    it('lists orders by state and reference, and counts what there is to do', async () => {
      const first = await paid();
      const second = await paid();
      await staffStep(staff, second.order.id, 'start-packing');

      const byNumber = adminOrderPageSchema.parse(
        await ok(await staff.get(`/admin/orders?q=${first.order.orderNumber.toLowerCase()}`)),
      );
      expect(byNumber.items).toMatchObject([
        {
          id: first.order.id,
          status: 'confirmed',
          total: first.order.totals.total,
          lineCount: 1,
          recipient: 'Test Buyer',
          pinCode: area.pincode,
          attention: false,
          demo: false,
        },
      ]);
      expect(byNumber.counts.toPack).toBeGreaterThanOrEqual(1);
      expect(byNumber.counts.packing).toBeGreaterThanOrEqual(1);

      const packing = adminOrderPageSchema.parse(
        await ok(await staff.get('/admin/orders?status=processing&pageSize=100')),
      );
      expect(packing.items.map((item) => item.id)).toContain(second.order.id);
      expect(packing.items.every((item) => item.status === 'processing')).toBe(true);
      await expectProblem(await staff.get('/admin/orders?status=paid'), 422, 'VALIDATION_FAILED');

      const detail = await staffOrderOf(staff, first.order.id);
      expect(detail.buyer).toEqual({ id: first.user.id, fullName: 'Test Person' });
      // The buyer's email address is not part of what staff are shown here.
      expect(JSON.stringify(detail)).not.toContain(first.user.email);
      expect(detail.payments).toMatchObject([
        { provider: 'simulator', providerRef: first.ref, status: 'captured', review: null },
      ]);
      await expectProblem(await staff.get(`/admin/orders/${first.user.id}`), 404, 'NOT_FOUND');
    });
  });

  describe('the order summary', () => {
    it('is written when the order is paid for and never changes', async () => {
      const { browser, item, order } = await placed(2);
      await expectProblem(await browser.get(`/me/orders/${order.id}/summary`), 404, 'NOT_FOUND');

      await payFor(testApp, browser, order);

      const response = await browser.get(`/me/orders/${order.id}/summary`);
      expect(response.headers.get('cache-control')).toBe('no-store');
      const summary = orderSummaryDocumentSchema.parse(await ok(response));
      expect(summary).toMatchObject({
        kind: 'order_summary',
        orderNumber: order.orderNumber,
        placedAt: order.placedAt,
        sellerName: testApp.config.site.name,
        sandbox: true,
        shipTo: order.shipTo,
        billTo: order.billTo,
        totals: order.totals,
        delivery: { name: order.delivery.name },
        demo: false,
      });
      expect(summary.number).toMatch(DOCUMENT_NUMBER_PATTERN);
      expect(summary.paidWith).toMatch(/simulator/i);
      expect(summary.lines).toMatchObject([
        { lineNo: 1, sku: item.sku, quantity: 2, unitPrice: inr(item.priceMinor) },
      ]);
      // It claims no tax and names no tax number.
      expect(summary.totals.tax).toEqual({ status: 'not_configured', amount: inr(0) });
      expect(JSON.stringify(summary)).not.toMatch(/gstin|invoice/i);

      // The catalogue and the address book move on; the summary does not.
      await changeSize(admin, item.product, { priceMinor: item.priceMinor + 5_000 });
      await testApp.prisma.address.deleteMany({
        where: { userId: (await browser.session()).user?.id ?? '' },
      });
      await staffStep(staff, order.id, 'start-packing');
      const later = orderSummaryDocumentSchema.parse(
        await ok(await browser.get(`/me/orders/${order.id}/summary`)),
      );
      expect(later).toEqual(summary);

      await expect(
        testApp.prisma.orderDocument.updateMany({
          where: { orderId: order.id },
          data: { sellerName: 'Somebody else' },
        }),
      ).rejects.toThrow();
      await expect(
        testApp.prisma.orderDocument.deleteMany({ where: { orderId: order.id } }),
      ).rejects.toThrow();
    });
  });

  describe('one buyer and another', () => {
    it('cannot see, pay for, cancel or summarise each other’s orders', async () => {
      const { browser, order } = await paid();
      const { browser: stranger } = await signedIn(testApp);

      await expectProblem(await stranger.get(`/me/orders/${order.id}`), 404, 'NOT_FOUND');
      await expectProblem(await stranger.get(`/me/orders/${order.id}/summary`), 404, 'NOT_FOUND');
      await expectProblem(await stranger.post(`/me/orders/${order.id}/payment`), 404, 'NOT_FOUND');
      await expectProblem(await stranger.post(`/me/orders/${order.id}/cancel`), 404, 'NOT_FOUND');
      await expectProblem(
        await stranger.post(`/me/orders/${order.id}/returns`, {
          lines: [{ lineNo: 1, quantity: 1 }],
          reason: 'other',
        }),
        404,
        'NOT_FOUND',
      );
      expect(orderPageSchema.parse(await ok(await stranger.get('/me/orders'))).items).toEqual([]);

      const own = orderPageSchema.parse(await ok(await browser.get('/me/orders')));
      expect(own).toMatchObject({
        total: 1,
        items: [{ id: order.id, status: 'confirmed', lineCount: 1, demo: false }],
      });
      expect((await orderOf(browser, order.id)).status).toBe('confirmed');
      await expectProblem(
        await new TestBrowser(testApp.url).get('/me/orders'),
        401,
        'UNAUTHENTICATED',
      );
    });
  });

  describe('where no payment provider is set up', () => {
    let closed: TestApp;

    beforeAll(async () => {
      closed = await createTestApp({ env: { PAYMENT_PROVIDER: 'none' } });
    });
    afterAll(async () => {
      await closed.close();
    });

    it('nothing can be paid for, and the simulator is not there', async () => {
      const { user, order } = await placed();
      const browser = new TestBrowser(closed.url);
      await browser.signIn(user.email, user.password);

      const seen = await orderOf(browser, order.id);
      expect(seen.payment).toMatchObject({ state: 'unpaid', canPay: false, provider: null });
      await expectProblem(
        await browser.post(`/me/orders/${order.id}/payment`),
        503,
        'PAYMENT_UNAVAILABLE',
      );
      await expectProblem(
        await browser.get(`/payments/simulator/sessions/${'A'.repeat(32)}`),
        404,
        'NOT_FOUND',
      );
      const response = await postWebhook(
        closed,
        providerEvent('payment.captured', 'reference-of-no-payment', 100),
      );
      await expectProblem(response, 404, 'NOT_FOUND');
      expect(await attemptsOf(order.id)).toEqual([]);
    });
  });
});
