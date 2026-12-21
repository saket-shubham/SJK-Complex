import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  adminReturnPageSchema,
  adminReturnSchema,
  returnPageSchema,
  returnSchema,
  type AdminCategory,
  type AdminReturn,
  type AdminWarehouse,
  type Order,
  type Return,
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
import { deliverOrder, orderOf, payFor, staffOrderOf } from './setup/payments.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Returns.
//
// What these tests are about: a return can be asked for only by the buyer of a delivered
// order, within the time for returns, and never for more packs than were ordered; staff
// decide once; receiving the goods refunds what they cost, from the order's payment and
// within what was received; and nobody reaches another account's return.

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' });

describe('returns', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let staff: TestBrowser;
  let support: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;

  interface Bought {
    browser: TestBrowser;
    user: TestUser;
    items: Sellable[];
    order: Order;
  }

  /** A buyer with a paid order of `quantities` packs of as many new sizes. */
  const bought = async (quantities: readonly number[] = [3]): Promise<Bought> => {
    const made = await signedIn(testApp);
    await addAddress(made.browser, area.pincode);
    const items: Sellable[] = [];
    for (const quantity of quantities) {
      const item = await makeSellable(admin, category.id, warehouse.id, 20);
      await addToCart(made.browser, item.sku, quantity);
      items.push(item);
    }
    const order = await placeOrder(made.browser);
    const paid = await payFor(testApp, made.browser, order);
    return { ...made, items, order: paid.order };
  };

  /** The same, delivered. */
  const delivered = async (quantities: readonly number[] = [3]): Promise<Bought> => {
    const made = await bought(quantities);
    await deliverOrder(staff, made.order.id);
    return { ...made, order: await orderOf(made.browser, made.order.id) };
  };

  const ask = (browser: TestBrowser, orderId: string, lines: [number, number][], more = {}) =>
    browser.post(`/me/orders/${orderId}/returns`, {
      lines: lines.map(([lineNo, quantity]) => ({ lineNo, quantity })),
      reason: 'damaged',
      ...more,
    });
  const asked = async (
    browser: TestBrowser,
    orderId: string,
    lines: [number, number][],
  ): Promise<Return> => {
    const response = await ask(browser, orderId, lines);
    const text = await response.text();
    expect(response.status, text).toBe(201);
    return returnSchema.parse(JSON.parse(text));
  };
  const decide = async (
    who: TestBrowser,
    returnId: string,
    step: 'accept' | 'reject' | 'receive',
    body: Record<string, unknown> = {},
  ): Promise<AdminReturn> => {
    const response = await who.post(`/admin/returns/${returnId}/${step}`, body);
    const text = await response.text();
    expect(response.status, `${step}: ${text}`).toBe(200);
    return adminReturnSchema.parse(JSON.parse(text));
  };
  const mailTo = (user: TestUser): string[] =>
    testApp.mailbox.filter((mail) => mail.to === user.email).map((mail) => mail.subject);
  const auditOf = (action: string, targetId: string) =>
    testApp.prisma.auditEvent.findMany({ where: { action, targetId } });

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    ({ browser: staff } = await signedIn(testApp, {
      roles: ['staff_orders'],
      fullName: 'Order Clerk',
    }));
    ({ browser: support } = await signedIn(testApp, {
      roles: ['staff_support'],
      fullName: 'Support Agent',
    }));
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

  describe('asking for a return', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('is for a delivered order only', async () => {
      const { browser, order } = await bought([2]);
      expect(order.returnWindowEndsAt).toBeNull();
      expect(order.lines[0]?.returnableQuantity).toBe(0);

      await expectProblem(await ask(browser, order.id, [[1, 1]]), 409, 'CONFLICT');

      await deliverOrder(staff, order.id);
      const seen = await orderOf(browser, order.id);
      expect(seen.lines[0]?.returnableQuantity).toBe(2);
      const window = testApp.config.orders.returnWindowDays * 86_400_000;
      expect(Date.parse(seen.returnWindowEndsAt ?? '')).toBe(
        Date.parse(seen.closedAt ?? '') + window,
      );
      expect((await ask(browser, order.id, [[1, 1]])).status).toBe(201);
    });

    it('names lines and packs, and is priced by the order, not by the request', async () => {
      const { browser, user, items, order } = await delivered([3, 2]);
      const [first, second] = items;

      const response = await ask(
        browser,
        order.id,
        [
          [2, 1],
          [1, 2],
        ],
        {
          reason: 'not_as_described',
          note: '  The thread does not match  ',
          // None of this is part of a return request.
          amountMinor: 999_999,
          goodsValue: inr(999_999),
          state: 'refunded',
        },
      );

      expect(response.status).toBe(201);
      const made = returnSchema.parse(await response.json());
      expect(made).toMatchObject({
        orderId: order.id,
        orderNumber: order.orderNumber,
        state: 'requested',
        reason: 'not_as_described',
        note: 'The thread does not match',
        decisionNote: null,
        decidedAt: null,
        receivedAt: null,
        refund: null,
        goodsValue: inr((first?.priceMinor ?? 0) * 2 + (second?.priceMinor ?? 0)),
      });
      expect(made.lines).toMatchObject([
        {
          lineNo: 1,
          sku: first?.sku,
          quantity: 2,
          unitPrice: inr(first?.priceMinor ?? 0),
          amount: inr((first?.priceMinor ?? 0) * 2),
        },
        { lineNo: 2, sku: second?.sku, quantity: 1, amount: inr(second?.priceMinor ?? 0) },
      ]);

      const seen = await orderOf(browser, order.id);
      expect(seen.lines.map((line) => line.returnableQuantity)).toEqual([1, 1]);
      expect(seen.returns).toMatchObject([{ id: made.id, state: 'requested' }]);
      const list = returnPageSchema.parse(await ok(await browser.get('/me/returns')));
      expect(list).toMatchObject({ total: 1, items: [{ id: made.id }] });
      expect(returnSchema.parse(await ok(await browser.get(`/me/returns/${made.id}`)))).toEqual(
        made,
      );
      // Asking changes no money and tells nobody by email.
      expect(seen.refunds).toEqual([]);
      await testApp.deliverOutbox();
      expect(mailTo(user).filter((subject) => subject.includes('return'))).toEqual([]);
    });

    it('is refused for more than was ordered, counting what was asked for before', async () => {
      const { browser, order } = await delivered([3]);

      await expectProblem(await ask(browser, order.id, [[1, 4]]), 422, 'VALIDATION_FAILED');
      await asked(browser, order.id, [[1, 2]]);
      const refused = await ask(browser, order.id, [[1, 2]]);
      const problem = (await refused.json()) as { code: string; errors: { path: string }[] };
      expect(refused.status).toBe(422);
      expect(problem.errors).toMatchObject([{ path: 'lines.0.quantity' }]);
      await asked(browser, order.id, [[1, 1]]);
      await expectProblem(await ask(browser, order.id, [[1, 1]]), 422, 'VALIDATION_FAILED');

      expect((await orderOf(browser, order.id)).lines[0]?.returnableQuantity).toBe(0);
      expect(await testApp.prisma.return.count({ where: { orderId: order.id } })).toBe(2);
    });

    it('is refused for a line the order does not have, or a request that makes no sense', async () => {
      const { browser, order } = await delivered([2]);
      const send = (body: unknown) => browser.post(`/me/orders/${order.id}/returns`, body);

      const missing = await ask(browser, order.id, [[7, 1]]);
      expect(missing.status).toBe(422);
      expect(((await missing.json()) as { errors: { path: string }[] }).errors).toMatchObject([
        { path: 'lines.0.lineNo' },
      ]);
      for (const body of [
        { lines: [], reason: 'damaged' },
        { lines: [{ lineNo: 1, quantity: 0 }], reason: 'damaged' },
        { lines: [{ lineNo: 1, quantity: -1 }], reason: 'damaged' },
        { lines: [{ lineNo: 1, quantity: 1.5 }], reason: 'damaged' },
        {
          lines: [
            { lineNo: 1, quantity: 1 },
            { lineNo: 1, quantity: 1 },
          ],
          reason: 'damaged',
        },
        { lines: [{ lineNo: 1, quantity: 1 }], reason: 'changed_my_mind' },
        { lines: [{ lineNo: 1, quantity: 1 }], reason: 'damaged', note: 'x'.repeat(501) },
        { reason: 'damaged' },
      ]) {
        await expectProblem(await send(body), 422, 'VALIDATION_FAILED');
      }
      expect(await testApp.prisma.return.count({ where: { orderId: order.id } })).toBe(0);
    });

    it('counts two requests sent at the same moment one after the other', async () => {
      const { browser, order } = await delivered([2]);

      const answers = await Promise.all(
        Array.from({ length: 4 }, () => ask(browser, order.id, [[1, 2]])),
      );

      expect(answers.map((answer) => answer.status).sort()).toEqual([201, 422, 422, 422]);
      expect(await testApp.prisma.return.count({ where: { orderId: order.id } })).toBe(1);
    });

    it('is refused by the database for more packs than a line has, and is never rewritten', async () => {
      const { browser, user, order } = await delivered([2]);
      const made = await asked(browser, order.id, [[1, 2]]);
      const line = await testApp.prisma.orderItem.findFirstOrThrow({
        where: { orderId: order.id },
      });

      // A second request written around the service, for packs the line no longer has.
      // The return and its line are written together, so nothing of it stays.
      await expect(
        testApp.prisma.return.create({
          data: {
            orderId: order.id,
            requestedBy: user.id,
            reason: 'other',
            items: { create: [{ orderItemId: line.id, quantity: 1 }] },
          },
        }),
      ).rejects.toThrow();
      expect(await testApp.prisma.return.count({ where: { orderId: order.id } })).toBe(1);

      // The lines of a return are written once.
      await expect(
        testApp.prisma.$executeRaw`
          UPDATE return_items SET quantity = 1 WHERE return_id = ${made.id}::uuid`,
      ).rejects.toThrow(/append-only/);
      await expect(
        testApp.prisma.$executeRaw`DELETE FROM return_items WHERE return_id = ${made.id}::uuid`,
      ).rejects.toThrow(/append-only/);

      // A return moves forwards only, keeps what it was asked with, and is never deleted.
      const set = (sql: string) =>
        testApp.prisma.$executeRawUnsafe(`UPDATE returns SET ${sql} WHERE id = '${made.id}'`);
      await expect(
        set(`state = 'received', received_at = now(), decided_at = now()`),
      ).rejects.toThrow(/cannot become/);
      await expect(set(`note = 'Rewritten'`)).rejects.toThrow(/cannot be changed/);
      await decide(staff, made.id, 'reject', { reason: 'Refused for the test' });
      await expect(set(`state = 'requested', decided_at = NULL`)).rejects.toThrow(/cannot become/);
      await expect(set(`state = 'accepted'`)).rejects.toThrow(/cannot become/);
      await expect(
        testApp.prisma.$executeRawUnsafe(`DELETE FROM returns WHERE id = '${made.id}'`),
      ).rejects.toThrow(/never deleted/);
    });

    it('is over when the time for returns is', async () => {
      const { user, order } = await delivered([2]);
      const days = testApp.config.orders.returnWindowDays;

      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(Date.parse(order.closedAt ?? '') + days * 86_400_000 + 60_000));
      // A new sign-in, at the new time: the old session has run out.
      const browser = new TestBrowser(testApp.url);
      await browser.signIn(user.email, user.password);

      const seen = await orderOf(browser, order.id);
      expect(seen.lines[0]?.returnableQuantity).toBe(0);
      expect(seen.returnWindowEndsAt).toBe(order.returnWindowEndsAt);
      await expectProblem(await ask(browser, order.id, [[1, 1]]), 409, 'CONFLICT');
    });
  });

  describe('deciding a return', () => {
    it('is accepted, received and refunded for what the goods cost, and the buyer is told', async () => {
      const { browser, user, items, order } = await delivered([3]);
      const price = items[0]?.priceMinor ?? 0;
      const made = await asked(browser, order.id, [[1, 2]]);
      await testApp.deliverOutbox();
      const mailBefore = mailTo(user).length;

      const waiting = adminReturnSchema.parse(
        await ok(await support.get(`/admin/returns/${made.id}`)),
      );
      expect(waiting).toMatchObject({
        id: made.id,
        state: 'requested',
        buyer: { id: user.id, fullName: 'Test Person' },
        decidedBy: null,
        actions: { decide: true, receive: false },
        demo: false,
      });
      const listed = adminReturnPageSchema.parse(
        await ok(await support.get('/admin/returns?state=requested&pageSize=100')),
      );
      expect(listed.items.map((item) => item.id)).toContain(made.id);

      // The goods cannot be received before the return is accepted.
      await expectProblem(
        await staff.post(`/admin/returns/${made.id}/receive`, {}),
        409,
        'CONFLICT',
      );

      const accepted = await decide(support, made.id, 'accept', { note: 'Use the original box' });
      expect(accepted).toMatchObject({
        state: 'accepted',
        decisionNote: 'Use the original box',
        decidedBy: 'Support Agent',
        refund: null,
        actions: { decide: false, receive: true },
      });
      expect(accepted.decidedAt).not.toBeNull();
      // Decided once.
      await expectProblem(
        await staff.post(`/admin/returns/${made.id}/reject`, { reason: 'Changed our mind' }),
        409,
        'CONFLICT',
      );
      await expectProblem(
        await support.post(`/admin/returns/${made.id}/accept`, {}),
        409,
        'CONFLICT',
      );

      const received = await decide(staff, made.id, 'receive');
      expect(received).toMatchObject({
        state: 'received',
        refund: { status: 'pending', amount: inr(price * 2) },
        actions: { decide: false, receive: false },
      });
      expect(received.receivedAt).not.toBeNull();
      // The delivery charge is not part of what goods are worth.
      expect(price * 2).toBeLessThan(order.totals.total.amountMinor);

      await testApp.deliverOutbox();
      const own = returnSchema.parse(await ok(await browser.get(`/me/returns/${made.id}`)));
      expect(own).toMatchObject({
        state: 'refunded',
        decisionNote: 'Use the original box',
        refund: { status: 'processed', amount: inr(price * 2) },
      });
      const seen = await orderOf(browser, order.id);
      expect(seen.status).toBe('delivered');
      expect(seen.payment).toMatchObject({ state: 'paid', refunded: inr(price * 2) });
      expect(seen.refunds).toMatchObject([{ reason: 'return', status: 'processed' }]);
      expect(seen.returns).toMatchObject([{ id: made.id, state: 'refunded' }]);
      expect(mailTo(user).slice(mailBefore)).toEqual([
        `Your return for order ${order.orderNumber}`,
        `Refund for order ${order.orderNumber}`,
      ]);
      const staffView = await staffOrderOf(staff, order.id);
      expect(staffView.refunds).toMatchObject([
        { returnId: made.id, requestedBy: 'Order Clerk', reason: 'return' },
      ]);

      expect(await auditOf('return.accepted', made.id)).toHaveLength(1);
      const [audit] = await auditOf('return.received', made.id);
      expect(audit?.data).toMatchObject({
        orderId: order.id,
        orderNumber: order.orderNumber,
        refundMinor: price * 2,
      });
      // The buyer's own words are in no audit entry.
      const audits = await testApp.prisma.auditEvent.findMany({ where: { targetId: made.id } });
      expect(JSON.stringify(audits)).not.toContain(user.email);
    });

    it('is refunded once when the goods are received twice at the same moment', async () => {
      const { browser, items, order } = await delivered([2]);
      const made = await asked(browser, order.id, [[1, 2]]);
      await decide(staff, made.id, 'accept');

      const answers = await Promise.all([
        staff.post(`/admin/returns/${made.id}/receive`, {}),
        admin.post(`/admin/returns/${made.id}/receive`, {}),
        staff.post(`/admin/returns/${made.id}/receive`, {}),
      ]);

      expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409, 409]);
      const refunds = await testApp.prisma.refund.findMany({ where: { orderId: order.id } });
      expect(refunds).toMatchObject([
        { returnId: made.id, amountMinor: BigInt((items[0]?.priceMinor ?? 0) * 2) },
      ]);
      expect(await auditOf('return.received', made.id)).toHaveLength(1);
    });

    it('is refused with a reason the buyer is shown, and the packs can be asked for again', async () => {
      const { browser, user, order } = await delivered([2]);
      const made = await asked(browser, order.id, [[1, 2]]);
      expect((await orderOf(browser, order.id)).lines[0]?.returnableQuantity).toBe(0);
      await testApp.deliverOutbox();
      const mailBefore = mailTo(user).length;

      await expectProblem(
        await support.post(`/admin/returns/${made.id}/reject`, { reason: '' }),
        422,
        'VALIDATION_FAILED',
      );
      const rejected = await decide(support, made.id, 'reject', {
        reason: 'The goods were used and cannot be taken back',
      });

      expect(rejected).toMatchObject({
        state: 'rejected',
        decisionNote: 'The goods were used and cannot be taken back',
        actions: { decide: false, receive: false },
      });
      await expectProblem(
        await staff.post(`/admin/returns/${made.id}/receive`, {}),
        409,
        'CONFLICT',
      );
      const seen = await orderOf(browser, order.id);
      expect(seen.lines[0]?.returnableQuantity).toBe(2);
      expect(seen.refunds).toEqual([]);
      await testApp.deliverOutbox();
      expect(mailTo(user).slice(mailBefore)).toEqual([
        `Your return for order ${order.orderNumber}`,
      ]);
      const mail = testApp.mailbox.findLast((one) => one.to === user.email);
      expect(mail?.text).toContain('The goods were used and cannot be taken back');
      const [audit] = await auditOf('return.rejected', made.id);
      expect(audit?.data).toMatchObject({ orderId: order.id });
    });

    it('never refunds more than was paid, over every return of an order', async () => {
      const { browser, items, order } = await delivered([2, 1]);
      const first = await asked(browser, order.id, [[1, 2]]);
      const second = await asked(browser, order.id, [[2, 1]]);
      for (const made of [first, second]) {
        await decide(staff, made.id, 'accept');
        await decide(staff, made.id, 'receive');
      }
      await testApp.deliverOutbox();

      const seen = await orderOf(browser, order.id);
      const goods = (items[0]?.priceMinor ?? 0) * 2 + (items[1]?.priceMinor ?? 0);
      expect(seen.totals.subtotal).toEqual(inr(goods));
      expect(seen.payment.refunded).toEqual(inr(goods));
      expect(seen.lines.map((line) => line.returnableQuantity)).toEqual([0, 0]);
      const attempt = await testApp.prisma.paymentAttempt.findFirstOrThrow({
        where: { orderId: order.id },
      });
      expect(attempt.refundedMinor).toBe(BigInt(goods));
      expect(attempt.refundedMinor).toBeLessThanOrEqual(attempt.capturedMinor ?? 0n);
      // Nothing is left to return, and the payment that paid for a standing order cannot be
      // refunded by hand.
      await expectProblem(await ask(browser, order.id, [[1, 1]]), 422, 'VALIDATION_FAILED');
      await expectProblem(
        await staff.post(`/admin/payments/${attempt.id}/refund`, { reason: 'The delivery charge' }),
        409,
        'CONFLICT',
      );
    });

    it('is decided by order staff and support, received by order staff, and by nobody else', async () => {
      const { browser, order } = await delivered([2]);
      const made = await asked(browser, order.id, [[1, 1]]);
      const { browser: catalogue } = await signedIn(testApp, { roles: ['staff_catalogue'] });
      const visitor = new TestBrowser(testApp.url);

      for (const who of [catalogue, browser]) {
        await expectProblem(await who.get(`/admin/returns/${made.id}`), 403, 'FORBIDDEN');
        await expectProblem(
          await who.post(`/admin/returns/${made.id}/accept`, {}),
          403,
          'FORBIDDEN',
        );
        await expectProblem(
          await who.post(`/admin/returns/${made.id}/reject`, { reason: 'Not allowed' }),
          403,
          'FORBIDDEN',
        );
        await expectProblem(
          await who.post(`/admin/returns/${made.id}/receive`, {}),
          403,
          'FORBIDDEN',
        );
      }
      await expectProblem(await visitor.get('/admin/returns'), 401, 'UNAUTHENTICATED');
      await decide(support, made.id, 'accept');
      // Receiving refunds, so support may not.
      await expectProblem(
        await support.post(`/admin/returns/${made.id}/receive`, {}),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        await staff.post(`/admin/returns/${order.id}/receive`, {}),
        404,
        'NOT_FOUND',
      );
      expect(await testApp.prisma.refund.count({ where: { orderId: order.id } })).toBe(0);
    });
  });

  describe('one buyer and another', () => {
    it('cannot ask for, list or read each other’s returns', async () => {
      const { browser, order } = await delivered([2]);
      const made = await asked(browser, order.id, [[1, 1]]);
      const { browser: stranger } = await signedIn(testApp);

      await expectProblem(await ask(stranger, order.id, [[1, 1]]), 404, 'NOT_FOUND');
      await expectProblem(await stranger.get(`/me/returns/${made.id}`), 404, 'NOT_FOUND');
      expect(returnPageSchema.parse(await ok(await stranger.get('/me/returns'))).items).toEqual([]);
      await expectProblem(
        await new TestBrowser(testApp.url).get('/me/returns'),
        401,
        'UNAUTHENTICATED',
      );
      expect((await orderOf(browser, order.id)).lines[0]?.returnableQuantity).toBe(1);
    });
  });
});
