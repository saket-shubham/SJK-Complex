import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  IDEMPOTENCY_HEADER,
  adminOrderSchema,
  adminQuotePageSchema,
  quotePageSchema,
  quoteRevisionDocumentSchema,
  quoteRulesSchema,
  quoteSchema,
  type Address,
  type AdminCategory,
  type AdminWarehouse,
  type Quote,
} from '@app/contracts';
import { QuoteSweeper } from '../src/modules/quotes/index.js';
import { hideTestCategories, makeCategory, ok, transition } from './setup/catalogue.js';
import {
  addAddress,
  attemptKey,
  cartOf,
  changeSize,
  countStock,
  makeArea,
  makeSellable,
  retireCheckoutFixtures,
  testPincode,
  type DeliveryArea,
  type Sellable,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { orderOf, payFor, staffOrderOf, staffStep } from './setup/payments.js';
import {
  acceptQuote,
  approvedBusiness,
  closeOpenQuotes,
  draftBody,
  indiaDay,
  publishRevision,
  quoteOf,
  requestQuote,
  reviewBusiness,
  saveDraft,
  sendAcceptance,
  sendPublish,
  staffQuoteOf,
} from './setup/quotes.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Quotations: asking, the staff's drafts and published revisions, and accepting.
//
// What these tests are about: a buyer sees only what was published, and only their own; a
// revision that was published never changes, and only the one in force, within its date and
// with its figures intact, can be accepted; accepting happens once, at the prices that were
// quoted, with the stock checked again at that moment, and leads to an order that is paid
// for like any other or to a hand-over to staff; and nothing a request says names a price.

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' });
const NO_ID = '0193a5b0-0000-7000-8000-000000000000';

describe('quotations', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let sales: TestBrowser;
  let salesUser: TestUser;
  let support: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;
  const buyers: string[] = [];

  interface Quoted {
    browser: TestBrowser;
    user: TestUser;
    item: Sellable;
    address: Address;
    quote: Quote;
  }

  const buyer = async (): Promise<{ browser: TestBrowser; user: TestUser }> => {
    const made = await signedIn(testApp);
    buyers.push(made.user.id);
    return made;
  };

  /**
   * A buyer with a quotation that is quoted and would become an order: `quantity` packs of
   * a new size with `stock` packs on hand, at `priceMinor` a pack, with delivery quoted.
   */
  const quoted = async (
    options: {
      quantity?: number;
      stock?: number;
      priceMinor?: number;
      validUntil?: string;
      as?: { browser: TestBrowser; user: TestUser };
    } = {},
  ): Promise<Quoted> => {
    const { quantity = 4, stock = 20, priceMinor = 9_000 } = options;
    const item = await makeSellable(admin, category.id, warehouse.id, stock);
    const made = options.as ?? (await buyer());
    const address = await addAddress(made.browser, area.pincode);
    const asked = await requestQuote(made.browser, area.pincode, [{ sku: item.sku, quantity }]);
    await publishRevision(sales, asked.id, {
      ...(options.validUntil === undefined ? {} : { validUntil: options.validUntil }),
      delivery: { methodCode: area.method.code, chargeMinor: 4_900 },
      items: [{ requestLineNo: 1, sku: item.sku, quantity, unitPriceMinor: priceMinor }],
    });
    return { ...made, item, address, quote: await quoteOf(made.browser, asked.id) };
  };

  const stockOf = (item: Sellable): Promise<{ onHand: number; reserved: number }> =>
    testApp.prisma.inventory.findUniqueOrThrow({
      where: { id: item.record.id },
      select: { onHand: true, reserved: true },
    });
  const ordersOf = (quote: Quote): Promise<number> =>
    testApp.prisma.order.count({ where: { quoteId: quote.id } });
  const mailTo = (user: TestUser): string[] =>
    testApp.mailbox.filter((mail) => mail.to === user.email).map((mail) => mail.subject);
  const auditOf = (action: string, targetId: string) =>
    testApp.prisma.auditEvent.findMany({ where: { action, targetId } });
  const cancelOrder = async (browser: TestBrowser, orderId: string): Promise<void> => {
    expect((await browser.post(`/me/orders/${orderId}/cancel`)).status, 'cancel').toBe(200);
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    ({ browser: sales, user: salesUser } = await signedIn(testApp, {
      roles: ['staff_sales'],
      fullName: 'Sales Clerk',
    }));
    ({ browser: support } = await signedIn(testApp, { roles: ['staff_support'] }));
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(admin);
    area = await makeArea(admin, 4_900);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await closeOpenQuotes(testApp, buyers);
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('from a verified business to a paid order', () => {
    it('goes from the request through two revisions to an order at the quoted prices', async () => {
      const item = await makeSellable(admin, category.id, warehouse.id, 30);
      const company = await approvedBusiness(testApp, sales, 'Gate Path Builders LLP');
      buyers.push(company.user.id);
      const { browser, user } = company;
      const address = await addAddress(browser, area.pincode);
      testApp.mailbox.length = 0;

      // The request: for the business, waiting, with nothing quoted.
      const asked = await requestQuote(
        browser,
        area.pincode,
        [{ sku: item.sku, quantity: 12, note: 'For the Hosur site' }],
        'Needed for a fit-out',
      );
      expect(asked.quoteNumber).toMatch(/^QR-[0-9A-Z]{5}-[0-9A-Z]{5}$/);
      expect(asked).toMatchObject({
        status: 'submitted',
        deliveryPincode: area.pincode,
        note: 'Needed for a fit-out',
        business: { id: company.business.id, name: 'Gate Path Builders LLP' },
        currentRevision: null,
        revisions: [],
        accepted: null,
        actions: { accept: false, decline: false, requestChanges: false, withdraw: true },
      });
      expect(asked.items).toHaveLength(1);
      expect(asked.items[0]).toMatchObject({
        lineNo: 1,
        kind: 'catalogue',
        sku: item.sku,
        quantity: 12,
        note: 'For the Hosur site',
        now: { saleMode: 'buy', availability: 'in_stock' },
      });
      expect(asked.history.map((entry) => [entry.kind, entry.by])).toEqual([
        ['requested', 'buyer'],
      ]);

      // Staff see it in the queue, oldest first, and write a draft.
      const waiting = adminQuotePageSchema.parse(
        await ok(await sales.get('/admin/quotes?status=submitted&pageSize=100')),
      );
      expect(waiting.counts.submitted).toBeGreaterThanOrEqual(1);
      expect(waiting.items.find((one) => one.id === asked.id)).toMatchObject({
        quoteNumber: asked.quoteNumber,
        businessName: 'Gate Path Builders LLP',
        lineCount: 1,
        revisionNo: null,
        total: null,
        hasDraft: false,
      });
      const drafted = await saveDraft(sales, asked.id, {
        noteToBuyer: 'Price for twelve packs',
        delivery: { methodCode: area.method.code, chargeMinor: 4_900 },
        items: [{ requestLineNo: 1, sku: item.sku, quantity: 12, unitPriceMinor: 9_500 }],
      });
      expect(drafted.status).toBe('submitted');
      expect(drafted.revisions.map((one) => [one.revisionNo, one.state])).toEqual([[1, 'draft']]);
      expect(drafted.actions).toMatchObject({ saveDraft: true, publish: true, close: true });

      // A draft is the staff's own: the buyer sees no trace of it.
      const beforePublishing = await quoteOf(browser, asked.id);
      expect(beforePublishing.status).toBe('submitted');
      expect(beforePublishing.currentRevision).toBeNull();
      expect(beforePublishing.revisions).toEqual([]);
      expect(beforePublishing.acceptance).toMatchObject({ canAccept: false, revisionNo: null });
      expect(JSON.stringify(beforePublishing)).not.toContain('Price for twelve packs');
      await expectProblem(
        await browser.get(`/me/quotes/${asked.id}/revisions/1`),
        404,
        'NOT_FOUND',
      );

      // Revision 1 is published.
      const first = await publishRevision(sales, asked.id, {
        noteToBuyer: 'Price for twelve packs',
        delivery: { methodCode: area.method.code, chargeMinor: 4_900 },
        items: [{ requestLineNo: 1, sku: item.sku, quantity: 12, unitPriceMinor: 9_500 }],
      });
      expect(first.status).toBe('quoted');
      const quotedOnce = await quoteOf(browser, asked.id);
      expect(quotedOnce.status).toBe('quoted');
      expect(quotedOnce.currentRevision).toMatchObject({
        revisionNo: 1,
        state: 'published',
        validUntilDate: indiaDay(5),
        expired: false,
        noteToBuyer: 'Price for twelve packs',
        totals: {
          subtotal: inr(114_000),
          delivery: inr(4_900),
          total: inr(118_900),
        },
        delivery: { code: area.method.code },
        terms: { version: 'draft-1', approved: false },
      });
      expect(quotedOnce.currentRevision?.lines).toHaveLength(1);
      expect(quotedOnce.currentRevision?.lines[0]).toMatchObject({
        sku: item.sku,
        quantity: 12,
        unitPrice: inr(9_500),
        lineTotal: inr(114_000),
      });
      expect(quotedOnce.acceptance).toMatchObject({
        canAccept: true,
        revisionNo: 1,
        expectedOutcome: 'order',
        assistedReasons: [],
        blocked: null,
      });
      expect(quotedOnce.actions).toEqual({
        accept: true,
        decline: true,
        requestChanges: true,
        withdraw: true,
      });

      // The buyer asks for a change; staff answer with revision 2.
      const changes = await browser.post(`/me/quotes/${asked.id}/request-changes`, {
        revisionNo: 1,
        note: 'Can you do better for twelve packs?',
      });
      expect(quoteSchema.parse(await ok(changes)).status).toBe('changes_requested');
      const second = await publishRevision(sales, asked.id, {
        delivery: { methodCode: area.method.code, chargeMinor: 4_900 },
        items: [{ requestLineNo: 1, sku: item.sku, quantity: 12, unitPriceMinor: 9_000 }],
      });
      expect(second.revisions.map((one) => [one.revisionNo, one.state])).toEqual([
        [2, 'published'],
        [1, 'superseded'],
      ]);
      const quotedTwice = await quoteOf(browser, asked.id);
      expect(quotedTwice.revisions.map((one) => [one.revisionNo, one.state])).toEqual([
        [2, 'published'],
        [1, 'superseded'],
      ]);
      expect(quotedTwice.currentRevision?.totals.total).toEqual(inr(112_900));
      // The earlier revision can still be read, as it was.
      const earlier = quoteRevisionDocumentSchema.parse(
        await ok(await browser.get(`/me/quotes/${asked.id}/revisions/1`)),
      );
      expect(earlier.current).toBe(false);
      expect(earlier.revision).toMatchObject({ revisionNo: 1, state: 'superseded' });
      expect(earlier.revision.totals.total).toEqual(inr(118_900));

      // Accepting revision 2: an order at the quoted prices, stock held, waiting for payment.
      expect(await stockOf(item)).toEqual({ onHand: 30, reserved: 0 });
      const accepted = await acceptQuote(browser, quotedTwice, {
        shipToAddressId: address.id,
        poReference: 'PO-2026-0412',
      });
      expect(accepted.status).toBe('accepted');
      expect(accepted.accepted).toMatchObject({
        revisionNo: 2,
        outcome: 'order',
        poReference: 'PO-2026-0412',
        order: { status: 'pending_payment' },
        shipTo: null,
        reviewHandled: false,
      });
      expect(accepted.actions).toEqual({
        accept: false,
        decline: false,
        requestChanges: false,
        withdraw: false,
      });
      const orderId = accepted.accepted?.order?.id ?? '';
      const order = await orderOf(browser, orderId);
      expect(order).toMatchObject({
        status: 'pending_payment',
        poReference: 'PO-2026-0412',
        quote: { id: asked.id, quoteNumber: asked.quoteNumber, revisionNo: 2 },
        business: { id: company.business.id, name: 'Gate Path Builders LLP' },
        delivery: { code: area.method.code },
        totals: { subtotal: inr(108_000), delivery: inr(4_900), total: inr(112_900) },
        shipTo: { pinCode: area.pincode },
      });
      expect(order.lines).toHaveLength(1);
      expect(order.lines[0]).toMatchObject({
        sku: item.sku,
        quantity: 12,
        // The quoted price, not the price on the product page.
        unitPrice: inr(9_000),
        lineTotal: inr(108_000),
      });
      expect(item.priceMinor).not.toBe(9_000);
      expect(await stockOf(item)).toEqual({ onHand: 30, reserved: 12 });
      // It is not the cart's open order: buying from the cart goes on as before.
      expect((await cartOf(browser)).openOrder).toBeNull();

      // Paid for through the store's own payment, like any order.
      const { order: paid } = await payFor(testApp, browser, order);
      expect(paid.status).toBe('confirmed');
      expect(paid.quote).toEqual({ id: asked.id, quoteNumber: asked.quoteNumber, revisionNo: 2 });
      const staffOrder = await staffOrderOf(admin, orderId);
      expect(staffOrder).toMatchObject({
        poReference: 'PO-2026-0412',
        quote: { id: asked.id, revisionNo: 2 },
        business: { id: company.business.id },
      });
      const withOrder = adminQuotePageSchema.parse(
        await ok(await sales.get('/admin/quotes?accepted=with_order&pageSize=100')),
      );
      expect(withOrder.items.find((one) => one.id === asked.id)).toMatchObject({
        status: 'accepted',
        outcome: 'order',
        toFollowUp: false,
      });

      // What the buyer and the audit log were told.
      await testApp.deliverOutbox();
      const subjects = mailTo(user);
      expect(subjects.filter((one) => one.includes(asked.quoteNumber))).toEqual([
        `We have your request ${asked.quoteNumber}`,
        `Your quotation ${asked.quoteNumber} is ready`,
        `Your quotation ${asked.quoteNumber} is ready`,
        `You accepted quotation ${asked.quoteNumber}`,
      ]);
      const acceptedMail = testApp.mailbox.find(
        (mail) => mail.to === user.email && mail.subject.startsWith('You accepted'),
      );
      expect(acceptedMail?.text).toContain(order.orderNumber);
      expect(acceptedMail?.text).toContain(`/checkout/order/${orderId}`);
      expect(await auditOf('quote.draft_saved', asked.id)).toHaveLength(3);
      const published = await auditOf('quote.revision_published', asked.id);
      expect(published.map((entry) => entry.actorId)).toEqual([salesUser.id, salesUser.id]);
      expect(JSON.stringify(published.map((entry) => entry.data))).not.toContain(user.email);
      const history = (await quoteOf(browser, asked.id)).history.map((entry) => entry.kind);
      expect(history).toEqual([
        'requested',
        'revision_published',
        'changes_requested',
        'revision_published',
        'accepted',
      ]);

      // Cancelled after payment: the money goes back by the order's own rules, and the
      // quotation stays accepted. It is not open for a second acceptance.
      await staffStep(admin, orderId, 'cancel', { reason: 'Cancelled by an integration test' });
      expect(await stockOf(item)).toEqual({ onHand: 30, reserved: 0 });
      const afterCancel = await quoteOf(browser, asked.id);
      expect(afterCancel.status).toBe('accepted');
      expect(afterCancel.accepted?.order?.status).toBe('cancelled');
    });
  });

  describe('an acceptance that staff arrange', () => {
    it('places no order and holds no stock when an item is not in the catalogue', async () => {
      const item = await makeSellable(admin, category.id, warehouse.id, 20);
      const { browser, user } = await buyer();
      const address = await addAddress(browser, area.pincode);
      const asked = await requestQuote(browser, area.pincode, [
        { sku: item.sku, quantity: 3 },
        { description: 'Stainless steel anchor bolts, M12 × 150, grade 316', quantity: 40 },
      ]);
      expect(asked.items[1]).toMatchObject({ kind: 'described', sku: null, now: null });
      expect(asked.business).toBeNull();

      await publishRevision(sales, asked.id, {
        delivery: null,
        items: [
          { requestLineNo: 1, sku: item.sku, quantity: 3, unitPriceMinor: 8_000 },
          {
            requestLineNo: 2,
            description: 'Anchor bolt M12 × 150, grade 316',
            quantity: 40,
            unitPriceMinor: 15_050,
          },
        ],
      });
      const quote = await quoteOf(browser, asked.id);
      expect(quote.currentRevision?.totals).toMatchObject({
        subtotal: inr(626_000),
        delivery: null,
        total: inr(626_000),
      });
      expect(quote.acceptance.expectedOutcome).toBe('assisted_review');
      expect(quote.acceptance.assistedReasons).toEqual([
        'An item on this quotation is not in the store’s catalogue.',
        'Delivery is to be arranged.',
      ]);
      const preview = (await staffQuoteOf(sales, asked.id)).acceptancePreview;
      expect(preview).toMatchObject({ expectedOutcome: 'assisted_review', blocked: null });

      // The buyer was told "to be arranged"; saying "order" instead is refused.
      await expectProblem(
        await sendAcceptance(browser, quote, {
          shipToAddressId: address.id,
          expectedOutcome: 'order',
        }),
        409,
        'QUOTE_CHANGED',
      );

      const accepted = await acceptQuote(browser, quote, {
        shipToAddressId: address.id,
        poReference: 'PO-77',
      });
      expect(accepted.status).toBe('accepted');
      expect(accepted.accepted).toMatchObject({
        revisionNo: 1,
        outcome: 'assisted_review',
        poReference: 'PO-77',
        order: null,
        shipTo: { pinCode: area.pincode, line1: '12 Test Road' },
        reviewHandled: false,
      });
      expect(await ordersOf(quote)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });

      // It waits for staff, who record that they followed it up; support staff cannot.
      const toFollowUp = adminQuotePageSchema.parse(
        await ok(await sales.get('/admin/quotes?accepted=to_follow_up&pageSize=100')),
      );
      expect(toFollowUp.counts.toFollowUp).toBeGreaterThanOrEqual(1);
      expect(toFollowUp.items.find((one) => one.id === asked.id)).toMatchObject({
        outcome: 'assisted_review',
        toFollowUp: true,
      });
      const note = 'Phoned the buyer and agreed a delivery by lorry';
      await expectProblem(
        await support.post(`/admin/quotes/${asked.id}/review-handled`, { note }),
        403,
        'FORBIDDEN',
      );
      const handled = await ok<{ accepted: { reviewHandledAt: string | null } }>(
        await sales.post(`/admin/quotes/${asked.id}/review-handled`, { note }),
      );
      expect(handled.accepted.reviewHandledAt).not.toBeNull();
      await expectProblem(
        await sales.post(`/admin/quotes/${asked.id}/review-handled`, { note }),
        409,
        'QUOTE_NOT_OPEN',
      );
      expect(await auditOf('quote.review_handled', asked.id)).toHaveLength(1);

      // The buyer learns that it was taken up, and never reads the staff's note.
      const after = await quoteOf(browser, asked.id);
      expect(after.accepted?.reviewHandled).toBe(true);
      expect(JSON.stringify(after)).not.toContain('Phoned the buyer');
      await testApp.deliverOutbox();
      const mail = testApp.mailbox.find(
        (one) => one.to === user.email && one.subject.startsWith('You accepted'),
      );
      expect(mail?.text).toContain('No order has been placed and nothing has been charged');
    });

    it('needs a delivery address of the buyer’s own, in the PIN code that was quoted for', async () => {
      const { browser, quote } = await quoted();
      const stranger = await buyer();
      const theirs = await addAddress(stranger.browser, area.pincode);
      const elsewhere = await addAddress(browser, testPincode());

      await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: theirs.id }),
        404,
        'NOT_FOUND',
      );
      const mismatch = await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: elsewhere.id }),
        422,
        'VALIDATION_FAILED',
      );
      expect(mismatch.errors).toMatchObject([{ path: 'shipToAddressId', code: 'PIN_MISMATCH' }]);
      await expectProblem(
        await sendAcceptance(browser, quote, {
          shipToAddressId: elsewhere.id,
          acceptTerms: false,
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect((await quoteOf(browser, quote.id)).status).toBe('quoted');
      expect(await ordersOf(quote)).toBe(0);
    });
  });

  describe('what cannot be accepted', () => {
    it('refuses a revision whose date has passed, and the quotation expires', async () => {
      const { browser, user, item, address, quote } = await quoted({ validUntil: indiaDay(0) });
      expect(quote.acceptance.canAccept).toBe(true);

      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(Date.parse(quote.currentRevision?.validUntil ?? '') + 5_000));
      const later = new TestBrowser(testApp.url);
      await later.signIn(user.email, user.password);

      await expectProblem(
        await sendAcceptance(later, quote, { shipToAddressId: address.id }),
        409,
        'QUOTE_EXPIRED',
      );
      const expired = await quoteOf(later, quote.id);
      expect(expired.status).toBe('expired');
      expect(expired.acceptance).toMatchObject({ canAccept: false, expectedOutcome: null });
      expect(expired.history.at(-1)).toMatchObject({ kind: 'expired', by: 'system' });
      expect(await ordersOf(quote)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      // Expired stays expired: no step of the buyer opens it again.
      await expectProblem(
        await later.post(`/me/quotes/${quote.id}/decline`, { revisionNo: 1 }),
        409,
        'QUOTE_EXPIRED',
      );
      void browser;
    });

    it('expires a quotation that nobody opens, by the worker’s sweep', async () => {
      const { browser, quote } = await quoted({ validUntil: indiaDay(0) });
      const sweeper = testApp.app.get(QuoteSweeper);

      expect((await sweeper.runOnce(new Date())).expired).toBe(0);
      const due = new Date(Date.parse(quote.currentRevision?.validUntil ?? '') + 1_000);
      expect((await sweeper.runOnce(due)).expired).toBeGreaterThanOrEqual(1);
      expect((await sweeper.runOnce(due)).expired).toBe(0);

      const row = await testApp.prisma.quote.findUniqueOrThrow({
        where: { id: quote.id },
        select: { status: true, events: { select: { kind: true } } },
      });
      expect(row.status).toBe('expired');
      expect(row.events.filter((event) => event.kind === 'expired')).toHaveLength(1);
      expect((await quoteOf(browser, quote.id)).status).toBe('expired');
    });

    it('refuses revision 1 once revision 2 is in force, and a hash that is not the revision’s', async () => {
      const { browser, item, address, quote: first } = await quoted({ priceMinor: 9_000 });
      await publishRevision(sales, first.id, {
        delivery: { methodCode: area.method.code, chargeMinor: 4_900 },
        items: [{ requestLineNo: 1, sku: item.sku, quantity: 4, unitPriceMinor: 9_900 }],
      });

      // The page the buyer still has open shows revision 1 and its lower price.
      await expectProblem(
        await sendAcceptance(browser, first, { shipToAddressId: address.id }),
        409,
        'QUOTE_REVISION_STALE',
      );
      const now = await quoteOf(browser, first.id);
      expect(now.acceptance.revisionNo).toBe(2);
      await expectProblem(
        await sendAcceptance(browser, now, {
          shipToAddressId: address.id,
          contentHash: first.acceptance.contentHash,
        }),
        409,
        'QUOTE_REVISION_STALE',
      );
      await expectProblem(
        await sendAcceptance(browser, now, {
          shipToAddressId: address.id,
          contentHash: 'f'.repeat(64),
        }),
        409,
        'QUOTE_REVISION_STALE',
      );
      // Declining or asking for changes about the old revision is refused the same way.
      await expectProblem(
        await browser.post(`/me/quotes/${first.id}/decline`, { revisionNo: 1 }),
        409,
        'QUOTE_REVISION_STALE',
      );
      expect((await quoteOf(browser, first.id)).status).toBe('quoted');
      expect(await ordersOf(first)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
    });

    it('answers a second acceptance with the same key with the first answer, and makes one order', async () => {
      const { browser, item, address, quote } = await quoted({ quantity: 5 });
      const key = attemptKey();

      const first = await sendAcceptance(browser, quote, { shipToAddressId: address.id }, key);
      expect(first.status).toBe(200);
      expect(first.headers.get('idempotent-replayed')).toBeNull();
      const firstAnswer = quoteSchema.parse(await first.json());
      const second = await sendAcceptance(browser, quote, { shipToAddressId: address.id }, key);
      expect(second.status).toBe(200);
      expect(second.headers.get('idempotent-replayed')).toBe('true');
      const secondAnswer = quoteSchema.parse(await second.json());

      expect(secondAnswer.accepted?.order?.id).toBe(firstAnswer.accepted?.order?.id);
      expect(await ordersOf(quote)).toBe(1);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 5 });
      // The same key for something else is a mistake of the caller's.
      await expectProblem(
        await sendAcceptance(
          browser,
          quote,
          { shipToAddressId: address.id, poReference: 'PO-OTHER' },
          key,
        ),
        409,
        'CONFLICT',
      );

      // A second acceptance with a key of its own finds the quotation accepted.
      await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: address.id }),
        409,
        'QUOTE_NOT_OPEN',
      );
      expect(await ordersOf(quote)).toBe(1);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 5 });
      await cancelOrder(browser, firstAnswer.accepted?.order?.id ?? '');
    });

    it('lets one of two acceptances at the same moment through', async () => {
      const { browser, item, address, quote } = await quoted({ quantity: 6 });
      // Tokens first, so that the two requests really do overlap.
      const tokens = [await browser.csrfToken(), await browser.csrfToken()];

      const responses = await Promise.all(
        tokens.map((csrf) =>
          sendAcceptance(browser, quote, { shipToAddressId: address.id }, attemptKey(), csrf),
        ),
      );

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      const refused = responses.find((response) => response.status === 409);
      if (refused !== undefined) await expectProblem(refused, 409, 'QUOTE_NOT_OPEN');
      expect(await ordersOf(quote)).toBe(1);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 6 });
      const accepted = await quoteOf(browser, quote.id);
      await cancelOrder(browser, accepted.accepted?.order?.id ?? '');
    });

    it('answers 404 to another account, whatever it tries', async () => {
      const { browser, address, quote } = await quoted();
      const stranger = await buyer();
      const own = await addAddress(stranger.browser, area.pincode);
      void address;

      for (const path of [`/me/quotes/${quote.id}`, `/me/quotes/${quote.id}/revisions/1`]) {
        await expectProblem(await stranger.browser.get(path), 404, 'NOT_FOUND');
      }
      await expectProblem(
        await sendAcceptance(stranger.browser, quote, { shipToAddressId: own.id }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await stranger.browser.post(`/me/quotes/${quote.id}/decline`, { revisionNo: 1 }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await stranger.browser.post(`/me/quotes/${quote.id}/request-changes`, {
          revisionNo: 1,
          note: 'Make it cheaper for me',
        }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await stranger.browser.post(`/me/quotes/${quote.id}/withdraw`),
        404,
        'NOT_FOUND',
      );
      const theirs = quotePageSchema.parse(await ok(await stranger.browser.get('/me/quotes')));
      expect(theirs.items).toEqual([]);
      const mine = quotePageSchema.parse(await ok(await browser.get('/me/quotes')));
      expect(mine.items.map((one) => one.id)).toEqual([quote.id]);
      // Nothing was done to it.
      expect((await quoteOf(browser, quote.id)).status).toBe('quoted');
      expect(await ordersOf(quote)).toBe(0);
    });

    it('refuses a member of a business that has since been suspended', async () => {
      const company = await approvedBusiness(testApp, sales, 'Suspended Later LLP');
      buyers.push(company.user.id);
      const { browser, item, address, quote } = await quoted({ as: company });
      expect(quote.business?.id).toBe(company.business.id);

      await reviewBusiness(sales, company.business.id, 'suspend', 'Payment dispute');
      const blocked = await quoteOf(browser, quote.id);
      expect(blocked.acceptance).toMatchObject({
        canAccept: false,
        blocked: { code: 'QUOTE_COMPANY_ACCESS' },
      });
      expect(blocked.actions.accept).toBe(false);
      expect((await staffQuoteOf(sales, quote.id)).business).toMatchObject({
        status: 'suspended',
        requesterMayAct: false,
      });
      await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: address.id }),
        403,
        'QUOTE_COMPANY_ACCESS',
      );
      expect(await ordersOf(quote)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });

      // Verified again, the same quotation can be accepted.
      await reviewBusiness(sales, company.business.id, 'reinstate', 'Dispute settled');
      const accepted = await acceptQuote(browser, await quoteOf(browser, quote.id), {
        shipToAddressId: address.id,
      });
      expect(accepted.accepted?.outcome).toBe('order');
      await cancelOrder(browser, accepted.accepted?.order?.id ?? '');
    });

    it('refuses a revision whose stored figures were changed behind the service', async () => {
      const { browser, item, address, quote } = await quoted({ quantity: 4, priceMinor: 9_000 });
      const revision = await testApp.prisma.quoteRevision.findFirstOrThrow({
        where: { quoteId: quote.id, revisionNo: 1 },
        select: { id: true },
      });

      // The database refuses the change to a published revision and to its lines.
      await expect(
        testApp.prisma.quoteRevisionItem.updateMany({
          where: { revisionId: revision.id },
          data: { unitPriceMinor: 100n, lineTotalMinor: 400n },
        }),
      ).rejects.toThrow();
      await expect(
        testApp.prisma.quoteRevision.update({
          where: { id: revision.id },
          data: { subtotalMinor: 400n, totalMinor: 5_300n },
        }),
      ).rejects.toThrow();
      await expect(
        testApp.prisma.quoteRevisionItem.deleteMany({ where: { revisionId: revision.id } }),
      ).rejects.toThrow();

      // Somebody with the database's own rights gets past those rules. The figures still
      // add up, but they are not the ones whose hash was published.
      await testApp.prisma.$transaction(async (transaction) => {
        await transaction.$executeRaw`SET LOCAL session_replication_role = replica`;
        await transaction.$executeRaw`
          UPDATE quote_revision_items SET unit_price_minor = 100, line_total_minor = 400
          WHERE revision_id = ${revision.id}::uuid`;
        await transaction.$executeRaw`
          UPDATE quote_revisions SET subtotal_minor = 400, total_minor = 5300
          WHERE id = ${revision.id}::uuid`;
      });

      const tampered = await quoteOf(browser, quote.id);
      expect(tampered.acceptance).toMatchObject({
        canAccept: false,
        blocked: { code: 'QUOTE_INVALID' },
      });
      expect((await staffQuoteOf(sales, quote.id)).needsNewRevision).toBe(true);
      await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: address.id }),
        409,
        'QUOTE_INVALID',
      );
      await expectProblem(
        await sendAcceptance(browser, tampered, { shipToAddressId: address.id }),
        409,
        'QUOTE_INVALID',
      );
      expect(await ordersOf(quote)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });

      // A new revision puts it right.
      await publishRevision(sales, quote.id, {
        delivery: { methodCode: area.method.code, chargeMinor: 4_900 },
        items: [{ requestLineNo: 1, sku: item.sku, quantity: 4, unitPriceMinor: 9_000 }],
      });
      const repaired = await quoteOf(browser, quote.id);
      expect(repaired.acceptance).toMatchObject({ canAccept: true, revisionNo: 2 });
      expect((await staffQuoteOf(sales, quote.id)).needsNewRevision).toBe(false);
    });

    it('refuses when the store cannot supply a line in full, and leaves nothing behind', async () => {
      const { browser, item, address, quote } = await quoted({ quantity: 8, stock: 20 });
      await countStock(admin, item.record.id, 3);

      const short = await quoteOf(browser, quote.id);
      expect(short.acceptance).toMatchObject({
        canAccept: false,
        expectedOutcome: 'order',
        blocked: { code: 'INSUFFICIENT_STOCK' },
      });
      // It says that there is not enough, and never how many packs there are.
      expect(short.acceptance.blocked?.message).not.toMatch(/\b3\b/);
      const key = attemptKey();
      const problem = await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: address.id }, key),
        409,
        'INSUFFICIENT_STOCK',
      );
      expect(problem.detail).not.toMatch(/\b3\b/);

      expect((await quoteOf(browser, quote.id)).status).toBe('quoted');
      expect(await ordersOf(quote)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 3, reserved: 0 });
      expect(await testApp.prisma.idempotencyKey.count({ where: { key } })).toBe(0);

      // With the stock back, the same quotation and the same key go through.
      await countStock(admin, item.record.id, 20);
      const response = await sendAcceptance(browser, quote, { shipToAddressId: address.id }, key);
      expect(response.status).toBe(200);
      const accepted = quoteSchema.parse(await response.json());
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 8 });
      await cancelOrder(browser, accepted.accepted?.order?.id ?? '');
    });

    it('refuses a size that was taken off sale since it was quoted', async () => {
      const { browser, item, address, quote } = await quoted();
      await ok(await transition(admin, item.product.id, 'unpublish', 'Taken out by a test'));

      const now = await quoteOf(browser, quote.id);
      expect(now.acceptance.blocked?.code).toBe('QUOTE_LINE_UNAVAILABLE');
      const problem = await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: address.id }),
        409,
        'QUOTE_LINE_UNAVAILABLE',
      );
      expect(problem.errors).toMatchObject([{ path: 'lines.1' }]);
      expect(await ordersOf(quote)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
    });
  });

  describe('a size that was changed since it was quoted', () => {
    it('refuses a quotation whose pack no longer is the pack of the size', async () => {
      const { browser, item, address, quote } = await quoted();
      const [size] = item.product.variants;
      // Staff make one pack ten times as large. The order would say what was quoted and the
      // store would hold and send the new pack.
      await changeSize(admin, item.product, { packQuantity: (size?.pack.quantity ?? 1) * 10 });

      const now = await quoteOf(browser, quote.id);
      expect(now.acceptance.blocked?.code).toBe('QUOTE_LINE_UNAVAILABLE');
      expect(now.acceptance.blocked?.message).toContain('another pack');
      const problem = await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: address.id }),
        409,
        'QUOTE_LINE_UNAVAILABLE',
      );
      expect(problem.errors).toMatchObject([{ path: 'lines.1' }]);
      expect((await quoteOf(browser, quote.id)).status).toBe('quoted');
      expect(await ordersOf(quote)).toBe(0);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });

      // With the pack as it was quoted, the same quotation is accepted.
      await changeSize(admin, item.product, { packQuantity: size?.pack.quantity ?? 1 });
      const accepted = await acceptQuote(browser, quote, { shipToAddressId: address.id });
      expect(accepted.accepted?.order).not.toBeNull();
      await cancelOrder(browser, accepted.accepted?.order?.id ?? '');
    });
  });

  describe('an order from a quotation that is not paid for', () => {
    it('lapses, and the quotation can be accepted again while its date has not passed', async () => {
      const { browser, item, address, quote } = await quoted({ quantity: 4 });
      const accepted = await acceptQuote(browser, quote, { shipToAddressId: address.id });
      const firstOrder = await orderOf(browser, accepted.accepted?.order?.id ?? '');
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 4 });

      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(Date.parse(firstOrder.expiresAt) + 5_000));

      // Reading the quotation is enough: the order lapses and the quotation is open again.
      const reopened = await quoteOf(browser, quote.id);
      expect(reopened.status).toBe('quoted');
      expect(reopened.accepted).toBeNull();
      expect(reopened.acceptance).toMatchObject({ canAccept: true, revisionNo: 1 });
      expect(reopened.history.at(-1)).toMatchObject({ kind: 'order_closed_unpaid', by: 'system' });
      expect((await orderOf(browser, firstOrder.id)).status).toBe('expired');
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });

      // Accepted again: a second order, with a number of its own.
      const again = await acceptQuote(browser, reopened, { shipToAddressId: address.id });
      const secondId = again.accepted?.order?.id ?? '';
      expect(secondId).not.toBe(firstOrder.id);
      expect(await ordersOf(quote)).toBe(2);
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 4 });

      // Cancelled by the buyer before paying: open once more, and then declined.
      await cancelOrder(browser, secondId);
      const open = await quoteOf(browser, quote.id);
      expect(open.status).toBe('quoted');
      expect(await stockOf(item)).toEqual({ onHand: 20, reserved: 0 });
      const declined = await browser.post(`/me/quotes/${quote.id}/decline`, {
        revisionNo: 1,
        reason: 'We bought elsewhere',
      });
      expect(quoteSchema.parse(await ok(declined)).status).toBe('declined');
      await expectProblem(
        await sendAcceptance(browser, open, { shipToAddressId: address.id }),
        409,
        'QUOTE_NOT_OPEN',
      );
    });
  });

  describe('asking', () => {
    it('takes only sizes the store shows, each once, and no more lines than the store allows', async () => {
      const item = await makeSellable(admin, category.id, warehouse.id, 5);
      const { browser } = await buyer();
      const send = (items: unknown[], more: Record<string, unknown> = {}): Promise<Response> =>
        browser.post('/quotes', { deliveryPincode: area.pincode, items, ...more });

      const unknown = await expectProblem(
        await send([
          { sku: item.sku, quantity: 1 },
          { sku: 'NO-SUCH-CODE-1', quantity: 1 },
        ]),
        422,
        'VALIDATION_FAILED',
      );
      expect(unknown.errors).toMatchObject([{ path: 'items.1.sku', code: 'UNKNOWN' }]);
      const twice = await expectProblem(
        await send([
          { sku: item.sku, quantity: 1 },
          { sku: item.sku, quantity: 2 },
        ]),
        422,
        'VALIDATION_FAILED',
      );
      expect(twice.errors).toMatchObject([{ path: 'items.1.sku', code: 'DUPLICATE' }]);

      const { maxLines } = quoteRulesSchema.parse(
        await ok(await new TestBrowser(testApp.url).get('/quotes/rules')),
      );
      const many = Array.from({ length: maxLines + 1 }, (_, index) => ({
        description: `Described item number ${index + 1}`,
        quantity: 1,
      }));
      const tooMany = await expectProblem(await send(many), 422, 'VALIDATION_FAILED');
      expect(tooMany.errors).toMatchObject([{ path: 'items', code: 'TOO_MANY' }]);

      for (const items of [
        [],
        [{ quantity: 1 }],
        [{ sku: item.sku, description: 'And a description as well', quantity: 1 }],
        [{ sku: item.sku, quantity: 0 }],
        [{ sku: item.sku, quantity: 1.5 }],
        [{ description: 'ab', quantity: 1 }],
      ]) {
        await expectProblem(await send(items), 422, 'VALIDATION_FAILED');
      }
      await expectProblem(
        await send([{ sku: item.sku, quantity: 1 }], { deliveryPincode: '12' }),
        422,
        'VALIDATION_FAILED',
      );

      // A request names no price, no status and no business: such fields change nothing.
      const response = await send(
        [{ sku: item.sku, quantity: 2, unitPriceMinor: 1, lineTotalMinor: 2 }],
        { status: 'quoted', businessId: NO_ID, totalMinor: 2 },
      );
      expect(response.status).toBe(201);
      const asked = quoteSchema.parse(await response.json());
      expect(asked).toMatchObject({ status: 'submitted', business: null, currentRevision: null });

      // Withdrawn by the buyer: closed for good.
      const withdrawn = quoteSchema.parse(
        await ok(await browser.post(`/me/quotes/${asked.id}/withdraw`)),
      );
      expect(withdrawn.status).toBe('withdrawn');
      expect(withdrawn.history.at(-1)).toMatchObject({ kind: 'withdrawn', by: 'buyer' });
      await expectProblem(
        await browser.post(`/me/quotes/${asked.id}/withdraw`),
        409,
        'QUOTE_NOT_OPEN',
      );
      await expectProblem(
        await sales.put(
          `/admin/quotes/${asked.id}/draft`,
          draftBody({ items: [{ sku: item.sku, quantity: 2, unitPriceMinor: 500 }] }),
        ),
        409,
        'QUOTE_NOT_OPEN',
      );
    });

    it('is for signed-in accounts only', async () => {
      const visitor = new TestBrowser(testApp.url);
      for (const [method, path] of [
        ['POST', '/quotes'],
        ['GET', '/me/quotes'],
        ['GET', `/me/quotes/${NO_ID}`],
        ['GET', `/me/quotes/${NO_ID}/revisions/1`],
        ['POST', `/me/quotes/${NO_ID}/accept`],
        ['POST', `/me/quotes/${NO_ID}/decline`],
        ['POST', `/me/quotes/${NO_ID}/request-changes`],
        ['POST', `/me/quotes/${NO_ID}/withdraw`],
        ['GET', '/admin/quotes'],
        ['GET', `/admin/quotes/${NO_ID}`],
        ['PUT', `/admin/quotes/${NO_ID}/draft`],
        ['POST', `/admin/quotes/${NO_ID}/publish`],
        ['POST', `/admin/quotes/${NO_ID}/close`],
        ['POST', `/admin/quotes/${NO_ID}/review-handled`],
      ] as const) {
        const response = await visitor.request(method, path, method === 'GET' ? {} : { body: {} });
        expect(response.status, `${method} ${path}`).toBe(401);
      }
      // An acceptance without a key for the attempt is not taken.
      const { browser, address, quote } = await quoted();
      const noKey = await browser.post(`/me/quotes/${quote.id}/accept`, {
        revisionNo: 1,
        contentHash: quote.acceptance.contentHash,
        expectedOutcome: 'order',
        shipToAddressId: address.id,
        acceptTerms: true,
      });
      expect(noKey.status).toBe(422);
      const badKey = await browser.post(
        `/me/quotes/${quote.id}/accept`,
        {
          revisionNo: 1,
          contentHash: quote.acceptance.contentHash,
          expectedOutcome: 'order',
          shipToAddressId: address.id,
          acceptTerms: true,
        },
        { headers: { [IDEMPOTENCY_HEADER]: 'short' } },
      );
      expect(badKey.status).toBe(422);
      expect(await ordersOf(quote)).toBe(0);
    });
  });

  describe('the staff’s side', () => {
    it('lets support staff read and not write, and refuses a customer everything', async () => {
      const { browser, item, quote } = await quoted();
      const draft = draftBody({
        items: [{ sku: item.sku, quantity: 4, unitPriceMinor: 1 }],
      });
      const writes: ReadonlyArray<[method: string, path: string, body: unknown]> = [
        ['PUT', `/admin/quotes/${quote.id}/draft`, draft],
        [
          'POST',
          `/admin/quotes/${quote.id}/publish`,
          { revisionNo: 2, draftUpdatedAt: new Date().toISOString() },
        ],
        ['POST', `/admin/quotes/${quote.id}/close`, { reason: 'Closed by somebody else' }],
        ['POST', `/admin/quotes/${quote.id}/review-handled`, { note: 'Handled by somebody' }],
      ];

      expect((await support.get('/admin/quotes')).status).toBe(200);
      expect((await support.get(`/admin/quotes/${quote.id}`)).status).toBe(200);
      for (const [method, path, body] of writes) {
        await expectProblem(await support.request(method, path, { body }), 403, 'FORBIDDEN');
      }
      for (const path of ['/admin/quotes', `/admin/quotes/${quote.id}`]) {
        await expectProblem(await browser.get(path), 403, 'FORBIDDEN');
      }
      for (const [method, path, body] of writes) {
        await expectProblem(await browser.request(method, path, { body }), 403, 'FORBIDDEN');
      }
      // Nothing was written.
      const after = await staffQuoteOf(sales, quote.id);
      expect(after.status).toBe('quoted');
      expect(after.revisions.map((one) => one.state)).toEqual(['published']);
      await expectProblem(await sales.get(`/admin/quotes/${NO_ID}`), 404, 'NOT_FOUND');
    });

    it('refuses a draft with a price of nothing, below nothing or a fraction of a paisa', async () => {
      const item = await makeSellable(admin, category.id, warehouse.id, 5);
      const { browser } = await buyer();
      const asked = await requestQuote(browser, area.pincode, [{ sku: item.sku, quantity: 2 }]);
      const send = (draft: Parameters<typeof draftBody>[0]): Promise<Response> =>
        sales.put(`/admin/quotes/${asked.id}/draft`, draftBody(draft));

      for (const unitPriceMinor of [0, -500, 99.5, Number.MAX_SAFE_INTEGER]) {
        const problem = await expectProblem(
          await send({ items: [{ sku: item.sku, quantity: 2, unitPriceMinor }] }),
          422,
          'VALIDATION_FAILED',
        );
        expect(problem.errors?.[0]?.path, String(unitPriceMinor)).toBe('items.0.unitPriceMinor');
      }
      for (const chargeMinor of [-1, 10.5]) {
        await expectProblem(
          await send({
            delivery: { methodCode: area.method.code, chargeMinor },
            items: [{ sku: item.sku, quantity: 2, unitPriceMinor: 500 }],
          }),
          422,
          'VALIDATION_FAILED',
        );
      }
      const wrong = await expectProblem(
        await send({
          validUntil: indiaDay(-1),
          delivery: { methodCode: 'NO-SUCH-METHOD', chargeMinor: 0 },
          items: [
            { requestLineNo: 9, sku: item.sku, quantity: 2, unitPriceMinor: 500 },
            { sku: item.sku, quantity: 1, unitPriceMinor: 500 },
            { sku: 'NO-SUCH-CODE-2', quantity: 1, unitPriceMinor: 500 },
          ],
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(
        (wrong.errors ?? []).map((error) => `${error.path}:${error.code ?? ''}`).sort(),
      ).toEqual([
        'delivery.methodCode:UNKNOWN',
        'items.0.requestLineNo:UNKNOWN',
        'items.1.sku:DUPLICATE',
        'items.2.sku:UNKNOWN',
        'validUntil:TOO_EARLY',
      ]);
      const late = await expectProblem(
        await send({
          validUntil: indiaDay(400),
          items: [{ sku: item.sku, quantity: 2, unitPriceMinor: 500 }],
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(late.errors).toMatchObject([{ path: 'validUntil', code: 'TOO_LATE' }]);

      // Nothing of all that was stored, and the buyer was sent nothing.
      const stored = await staffQuoteOf(sales, asked.id);
      expect(stored.revisions).toEqual([]);
      expect(stored.status).toBe('submitted');
      // The database has the same rule, whoever writes.
      await saveDraft(sales, asked.id, { items: [] });
      const draft = await testApp.prisma.quoteRevision.findFirstOrThrow({
        where: { quoteId: asked.id, state: 'draft' },
        select: { id: true },
      });
      const line = {
        revisionId: draft.id,
        lineNo: 1,
        description: 'Written past the service',
        quantity: 2,
      };
      await expect(
        testApp.prisma.quoteRevisionItem.create({
          data: { ...line, unitPriceMinor: 0n, lineTotalMinor: 0n },
        }),
      ).rejects.toThrow(/quote_revision_items_amounts_check/);
      await expect(
        testApp.prisma.quoteRevisionItem.create({
          data: { ...line, unitPriceMinor: -5n, lineTotalMinor: -10n },
        }),
      ).rejects.toThrow(/quote_revision_items_amounts_check/);
      // A line total that is not the quantity times the price is refused as well.
      await expect(
        testApp.prisma.quoteRevisionItem.create({
          data: { ...line, unitPriceMinor: 500n, lineTotalMinor: 999n },
        }),
      ).rejects.toThrow(/quote_revision_items_amounts_check/);
    });

    it('publishes only the draft it was shown, with a line and within its date', async () => {
      const item = await makeSellable(admin, category.id, warehouse.id, 5);
      const { browser } = await buyer();
      const asked = await requestQuote(browser, area.pincode, [{ sku: item.sku, quantity: 2 }]);

      // No draft yet, then a draft with no line.
      await expectProblem(
        await sales.post(`/admin/quotes/${asked.id}/publish`, {
          revisionNo: 1,
          draftUpdatedAt: new Date().toISOString(),
        }),
        409,
        'CONFLICT',
      );
      const empty = await saveDraft(sales, asked.id, { items: [] });
      const noLine = await expectProblem(
        await sendPublish(sales, asked.id),
        422,
        'VALIDATION_FAILED',
      );
      expect(noLine.errors).toMatchObject([{ path: 'items' }]);

      // The draft was changed after the page that publishes was shown.
      const shown = empty.revisions[0];
      await new Promise((resolve) => setTimeout(resolve, 5));
      await saveDraft(sales, asked.id, {
        items: [{ requestLineNo: 1, sku: item.sku, quantity: 2, unitPriceMinor: 7_000 }],
      });
      await expectProblem(
        await sales.post(`/admin/quotes/${asked.id}/publish`, {
          revisionNo: shown?.revisionNo,
          draftUpdatedAt: shown?.updatedAt,
        }),
        409,
        'CONFLICT',
      );
      expect((await quoteOf(browser, asked.id)).status).toBe('submitted');

      const published = await sendPublish(sales, asked.id);
      expect(published.status).toBe(200);
      // Published twice is published once.
      await expectProblem(
        await sales.post(`/admin/quotes/${asked.id}/publish`, {
          revisionNo: 1,
          draftUpdatedAt: new Date().toISOString(),
        }),
        409,
        'CONFLICT',
      );
      const quote = await quoteOf(browser, asked.id);
      expect(quote.revisions).toHaveLength(1);
      // Delivery to be arranged: the buyer is told that it goes to staff.
      expect(quote.acceptance).toMatchObject({
        canAccept: true,
        expectedOutcome: 'assisted_review',
        assistedReasons: ['Delivery is to be arranged.'],
      });
    });

    it('closes a request with a reason that the buyer is sent', async () => {
      const { browser, user, address, quote } = await quoted();
      testApp.mailbox.length = 0;

      await expectProblem(
        await sales.post(`/admin/quotes/${quote.id}/close`, { reason: 'no' }),
        422,
        'VALIDATION_FAILED',
      );
      const reason = 'We no longer stock this range';
      const closed = await ok<{ status: string }>(
        await sales.post(`/admin/quotes/${quote.id}/close`, { reason }),
      );
      expect(closed.status).toBe('closed');
      await expectProblem(
        await sales.post(`/admin/quotes/${quote.id}/close`, { reason }),
        409,
        'QUOTE_NOT_OPEN',
      );

      const [audit] = await auditOf('quote.closed', quote.id);
      expect(audit).toMatchObject({ actorId: salesUser.id, targetType: 'quote' });
      expect(JSON.stringify(audit?.data)).toContain(reason);
      expect(JSON.stringify(audit?.data)).not.toContain(user.email);
      const after = await quoteOf(browser, quote.id);
      expect(after.status).toBe('closed');
      expect(after.history.at(-1)).toMatchObject({ kind: 'closed', by: 'store', note: reason });
      await expectProblem(
        await sendAcceptance(browser, quote, { shipToAddressId: address.id }),
        409,
        'QUOTE_NOT_OPEN',
      );

      // One email, however often the worker delivers the event.
      await testApp.deliverOutbox();
      const closings = (): string[] => mailTo(user).filter((one) => one.includes('was closed'));
      expect(closings()).toHaveLength(1);
      const mail = testApp.mailbox.find(
        (one) => one.to === user.email && one.subject.includes('was closed'),
      );
      expect(mail?.text).toContain(reason);
      const events = await testApp.prisma.outboxEvent.findMany({ where: { type: 'quote.closed' } });
      const event = events.find(
        (one) => (one.payload as { quoteId?: string }).quoteId === quote.id,
      );
      await testApp.prisma.outboxEvent.update({
        where: { id: event?.id ?? '' },
        data: { state: 'pending', processedAt: null, nextAttemptAt: new Date(0) },
      });
      await testApp.deliverOutbox();
      expect(closings()).toHaveLength(1);
    });

    it('sends each message once when its handler runs twice', async () => {
      const { browser, user, address, quote } = await quoted();
      const accepted = await acceptQuote(browser, quote, { shipToAddressId: address.id });
      await testApp.deliverOutbox();
      const subjects = (): string[] =>
        mailTo(user).filter((one) => one.includes(quote.quoteNumber));
      expect(subjects()).toEqual([
        `We have your request ${quote.quoteNumber}`,
        `Your quotation ${quote.quoteNumber} is ready`,
        `You accepted quotation ${quote.quoteNumber}`,
      ]);
      const ready = testApp.mailbox.find(
        (mail) => mail.to === user.email && mail.subject.endsWith('is ready'),
      );
      expect(ready?.text).toContain('It can be accepted until the end of');
      expect(ready?.text).toContain(`/account/quotes/${quote.id}`);
      // No message promises a delivery time.
      for (const mail of testApp.mailbox.filter((one) => one.to === user.email)) {
        expect(mail.text).not.toMatch(/within \d+|days? of|by tomorrow|dispatch(ed)? in/i);
      }

      // As after a crash between sending and saying so: every event is waiting again.
      const events = await testApp.prisma.outboxEvent.findMany({
        where: { type: { startsWith: 'quote.' } },
      });
      const mine = events.filter(
        (one) => (one.payload as { quoteId?: string }).quoteId === quote.id,
      );
      expect(mine.map((one) => one.type).sort()).toEqual([
        'quote.accepted',
        'quote.requested',
        'quote.revision_published',
      ]);
      await testApp.prisma.outboxEvent.updateMany({
        where: { id: { in: mine.map((one) => one.id) } },
        data: { state: 'pending', processedAt: null, nextAttemptAt: new Date(0) },
      });
      await testApp.deliverOutbox();

      expect(subjects()).toHaveLength(3);
      expect(await testApp.prisma.notification.count({ where: { quoteId: quote.id } })).toBe(3);
      await cancelOrder(browser, accepted.accepted?.order?.id ?? '');
    });

    it('shows staff the order of an accepted quotation, and the quotation on the order', async () => {
      const { browser, address, quote } = await quoted();
      const accepted = await acceptQuote(browser, quote, {
        shipToAddressId: address.id,
        poReference: 'PO-STAFF-1',
      });
      const orderId = accepted.accepted?.order?.id ?? '';

      const staffQuote = await staffQuoteOf(support, quote.id);
      expect(staffQuote.accepted).toMatchObject({
        outcome: 'order',
        poReference: 'PO-STAFF-1',
        order: { id: orderId, status: 'pending_payment' },
      });
      expect(staffQuote.actions).toEqual({
        saveDraft: false,
        publish: false,
        close: false,
        markReviewHandled: false,
      });
      const staffOrder = adminOrderSchema.parse(
        await ok(await admin.get(`/admin/orders/${orderId}`)),
      );
      expect(staffOrder.quote).toEqual({
        id: quote.id,
        quoteNumber: quote.quoteNumber,
        revisionNo: 1,
      });
      expect(staffOrder.business).toBeNull();
      // An accepted quotation takes no new draft and cannot be closed by staff.
      await expectProblem(
        await sales.post(`/admin/quotes/${quote.id}/close`, { reason: 'Too late to close' }),
        409,
        'QUOTE_NOT_OPEN',
      );
      await cancelOrder(browser, orderId);
    });
  });
});
