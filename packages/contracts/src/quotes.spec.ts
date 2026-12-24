import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS, AUDIT_ACTION_LABELS } from './audit.js';
import { buyingAsSchema, businessPricesSchema } from './business.js';
import { PROBLEM_DEFINITIONS } from './problem.js';
import {
  ACCEPTED_QUOTE_VIEWS,
  ACCEPTED_QUOTE_VIEW_LABELS,
  QUOTE_READ_ROLES,
  QUOTE_WRITE_ROLES,
  adminQuoteListQuerySchema,
  quoteCloseSchema,
  quoteDraftSchema,
  quotePublishSchema,
  quoteReviewHandledSchema,
} from './quotes-admin.js';
import {
  MAX_PO_REFERENCE_LENGTH,
  MAX_QUOTE_LINES,
  MAX_QUOTE_QUANTITY,
  OPEN_QUOTE_STATUSES,
  QUOTE_ACCEPT_BLOCKS,
  QUOTE_EVENT_KINDS,
  QUOTE_EVENT_LABELS,
  QUOTE_OUTCOMES,
  QUOTE_OUTCOME_LABELS,
  QUOTE_REVISION_STATES,
  QUOTE_REVISION_STATE_LABELS,
  QUOTE_STATUSES,
  QUOTE_STATUS_LABELS,
  QUOTE_TERMS_DRAFT_HEADING,
  quoteAcceptSchema,
  quoteChangeRequestSchema,
  quoteDeclineSchema,
  quoteListQuerySchema,
  quoteRequestSchema,
} from './quotes.js';

const ID = '0193a5b0-0000-7000-8000-000000000001';
const HASH = 'a'.repeat(64);

describe('the words of a quotation', () => {
  it('has a label for every status, outcome, revision state and kind of event', () => {
    for (const [values, labels] of [
      [QUOTE_STATUSES, QUOTE_STATUS_LABELS],
      [QUOTE_OUTCOMES, QUOTE_OUTCOME_LABELS],
      [QUOTE_REVISION_STATES, QUOTE_REVISION_STATE_LABELS],
      [QUOTE_EVENT_KINDS, QUOTE_EVENT_LABELS],
      [ACCEPTED_QUOTE_VIEWS, ACCEPTED_QUOTE_VIEW_LABELS],
    ] as const) {
      expect(Object.keys(labels).sort()).toEqual([...values].sort());
      for (const label of Object.values(labels)) expect(label.trim()).not.toBe('');
    }
  });

  it('counts as open only what still waits for the store or the buyer', () => {
    expect([...OPEN_QUOTE_STATUSES]).toEqual(['submitted', 'quoted', 'changes_requested']);
    for (const status of OPEN_QUOTE_STATUSES) expect(QUOTE_STATUSES).toContain(status);
  });

  it('says that the terms are a draft', () => {
    expect(QUOTE_TERMS_DRAFT_HEADING).toBe('Draft terms, not yet approved by the business owner');
  });

  it('has a problem for every refusal of an acceptance, worded for the buyer', () => {
    for (const code of [
      'QUOTE_REVISION_STALE',
      'QUOTE_EXPIRED',
      'QUOTE_NOT_OPEN',
      'QUOTE_INVALID',
      'QUOTE_CHANGED',
      'QUOTE_LINE_UNAVAILABLE',
    ] as const) {
      expect(PROBLEM_DEFINITIONS[code].status, code).toBe(409);
    }
    expect(PROBLEM_DEFINITIONS.QUOTE_COMPANY_ACCESS.status).toBe(403);
    for (const code of QUOTE_ACCEPT_BLOCKS) expect(PROBLEM_DEFINITIONS[code]).toBeDefined();
  });

  it('names an audit action for every step staff take, and none for the buyer’s', () => {
    const quoteActions = AUDIT_ACTIONS.filter((action) => action.startsWith('quote.'));
    expect([...quoteActions].sort()).toEqual([
      'quote.closed',
      'quote.draft_saved',
      'quote.review_handled',
      'quote.revision_published',
    ]);
    for (const action of quoteActions) expect(AUDIT_ACTION_LABELS[action].trim()).not.toBe('');
  });

  it('lets sales staff and administrators write, and order and support staff read', () => {
    expect([...QUOTE_WRITE_ROLES].sort()).toEqual(['admin', 'staff_sales']);
    expect([...QUOTE_READ_ROLES].sort()).toEqual([
      'admin',
      'staff_orders',
      'staff_sales',
      'staff_support',
    ]);
    for (const role of QUOTE_WRITE_ROLES) expect(QUOTE_READ_ROLES).toContain(role);
    expect([...QUOTE_READ_ROLES, ...QUOTE_WRITE_ROLES]).not.toContain('seller');
  });
});

describe('a request for a quotation', () => {
  const request = (items: unknown[], more: Record<string, unknown> = {}) =>
    quoteRequestSchema.safeParse({ deliveryPincode: '560001', items, ...more });

  it('takes a product code or a description on each line', () => {
    const parsed = request(
      [
        { sku: 'BOLT-M8', quantity: 10, note: '  For site 2  ' },
        { sku: '', description: 'Anchor bolts, M12', quantity: 40 },
      ],
      { note: '' },
    );
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      deliveryPincode: '560001',
      note: null,
      items: [
        { sku: 'BOLT-M8', description: null, quantity: 10, note: 'For site 2' },
        { sku: null, description: 'Anchor bolts, M12', quantity: 40, note: null },
      ],
    });
  });

  it.each<[string, unknown[]]>([
    ['no line', []],
    ['a line with neither', [{ quantity: 1 }]],
    ['a line with both', [{ sku: 'BOLT-M8', description: 'A bolt as well', quantity: 1 }]],
    ['a description of two letters', [{ description: 'ab', quantity: 1 }]],
    ['no quantity', [{ sku: 'BOLT-M8' }]],
    ['a quantity of zero', [{ sku: 'BOLT-M8', quantity: 0 }]],
    ['half a pack', [{ sku: 'BOLT-M8', quantity: 1.5 }]],
    ['more packs than a line may have', [{ sku: 'BOLT-M8', quantity: MAX_QUOTE_QUANTITY + 1 }]],
    [
      'more lines than any setting allows',
      Array.from({ length: MAX_QUOTE_LINES + 1 }, () => ({
        description: 'One more item',
        quantity: 1,
      })),
    ],
  ])('refuses %s', (_what, items) => {
    expect(request(items).success).toBe(false);
  });

  it('refuses a PIN code that is not one', () => {
    for (const deliveryPincode of ['', '5600', '56000a', '012345']) {
      expect(request([{ sku: 'BOLT-M8', quantity: 1 }], { deliveryPincode }).success).toBe(false);
    }
  });

  it('carries no price, total, status or business: such fields are dropped', () => {
    const parsed = request([{ sku: 'BOLT-M8', quantity: 2, unitPriceMinor: 1, lineTotal: 2 }], {
      status: 'quoted',
      businessId: ID,
      totalMinor: 2,
    });
    expect(parsed.success).toBe(true);
    expect(Object.keys(parsed.data ?? {}).sort()).toEqual(['deliveryPincode', 'items', 'note']);
    expect(Object.keys(parsed.data?.items[0] ?? {}).sort()).toEqual([
      'description',
      'note',
      'quantity',
      'sku',
    ]);
  });

  it('lists the buyer’s quotations a page at a time', () => {
    expect(quoteListQuerySchema.parse({})).toMatchObject({ page: 1 });
    expect(quoteListQuerySchema.parse({ status: 'quoted', page: '3' })).toMatchObject({
      status: 'quoted',
      page: 3,
    });
    expect(quoteListQuerySchema.safeParse({ status: 'paid' }).success).toBe(false);
    expect(quoteListQuerySchema.safeParse({ pageSize: '500' }).success).toBe(false);
  });
});

describe('the buyer’s answer to a quotation', () => {
  const acceptance = {
    revisionNo: 2,
    contentHash: HASH,
    expectedOutcome: 'order',
    shipToAddressId: ID,
    acceptTerms: true,
  };

  it('accepts with the revision, its hash, the outcome shown, an address and the tick', () => {
    expect(quoteAcceptSchema.parse(acceptance)).toEqual({
      ...acceptance,
      billToAddressId: null,
      poReference: null,
    });
    expect(
      quoteAcceptSchema.parse({ ...acceptance, billToAddressId: '', poReference: ' PO-7 ' }),
    ).toMatchObject({ billToAddressId: null, poReference: 'PO-7' });
  });

  it.each<[string, Record<string, unknown>]>([
    ['no tick', { acceptTerms: false }],
    ['a tick that is text', { acceptTerms: 'true' }],
    ['no address', { shipToAddressId: '' }],
    ['a hash that is not one', { contentHash: 'abc' }],
    ['a revision of zero', { revisionNo: 0 }],
    ['an outcome the store does not have', { expectedOutcome: 'paid' }],
    ['a reference that is too long', { poReference: 'P'.repeat(MAX_PO_REFERENCE_LENGTH + 1) }],
  ])('refuses %s', (_what, change) => {
    expect(quoteAcceptSchema.safeParse({ ...acceptance, ...change }).success).toBe(false);
  });

  it('names no amount: a price or a total in an acceptance is dropped', () => {
    const parsed = quoteAcceptSchema.parse({ ...acceptance, totalMinor: 1, unitPriceMinor: 1 });
    expect(Object.keys(parsed).sort()).toEqual([
      'acceptTerms',
      'billToAddressId',
      'contentHash',
      'expectedOutcome',
      'poReference',
      'revisionNo',
      'shipToAddressId',
    ]);
  });

  it('declines with or without a reason, and asks for changes only with a note', () => {
    expect(quoteDeclineSchema.parse({ revisionNo: 1 })).toEqual({ revisionNo: 1, reason: null });
    expect(quoteDeclineSchema.parse({ revisionNo: 1, reason: ' Too dear ' }).reason).toBe(
      'Too dear',
    );
    expect(quoteChangeRequestSchema.safeParse({ revisionNo: 1 }).success).toBe(false);
    expect(quoteChangeRequestSchema.safeParse({ revisionNo: 1, note: '  ' }).success).toBe(false);
    expect(
      quoteChangeRequestSchema.safeParse({ revisionNo: 1, note: 'Fewer packs, please' }).success,
    ).toBe(true);
  });
});

describe('what staff send', () => {
  const draft = {
    validUntil: '2026-12-31',
    delivery: { methodCode: 'ROAD', chargeMinor: 4_900 },
    items: [{ requestLineNo: 1, sku: 'BOLT-M8', quantity: 10, unitPriceMinor: 12_500 }],
  };

  it('takes a draft with a last day, the price of one pack on each line and a delivery charge', () => {
    expect(quoteDraftSchema.parse(draft)).toEqual({
      validUntil: '2026-12-31',
      noteToBuyer: null,
      delivery: { methodCode: 'ROAD', chargeMinor: 4_900 },
      items: [
        {
          requestLineNo: 1,
          sku: 'BOLT-M8',
          description: null,
          quantity: 10,
          unitPriceMinor: 12_500,
          note: null,
        },
      ],
    });
    // Delivery to be arranged, no line yet, and a charge of nothing are all a draft.
    expect(quoteDraftSchema.safeParse({ ...draft, delivery: null, items: [] }).success).toBe(true);
    expect(
      quoteDraftSchema.safeParse({ ...draft, delivery: { methodCode: 'ROAD', chargeMinor: 0 } })
        .success,
    ).toBe(true);
  });

  it.each<[string, number]>([
    ['nothing', 0],
    ['less than nothing', -500],
    ['a fraction of a paisa', 99.5],
    ['more than the store accepts', Number.MAX_SAFE_INTEGER],
  ])('refuses a price of %s', (_what, unitPriceMinor) => {
    const parsed = quoteDraftSchema.safeParse({
      ...draft,
      items: [{ sku: 'BOLT-M8', quantity: 1, unitPriceMinor }],
    });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(['items', 0, 'unitPriceMinor']);
  });

  it.each<[string, Record<string, unknown>]>([
    ['a day that is not a date', { validUntil: '31/12/2026' }],
    ['a moment instead of a day', { validUntil: '2026-12-31T00:00:00.000Z' }],
    ['a delivery charge below nothing', { delivery: { methodCode: 'ROAD', chargeMinor: -1 } }],
    ['a delivery charge of half a paisa', { delivery: { methodCode: 'ROAD', chargeMinor: 0.5 } }],
    ['a line with neither code nor description', { items: [{ quantity: 1, unitPriceMinor: 5 }] }],
    ['a line with no price', { items: [{ sku: 'BOLT-M8', quantity: 1 }] }],
  ])('refuses %s', (_what, change) => {
    expect(quoteDraftSchema.safeParse({ ...draft, ...change }).success).toBe(false);
  });

  it('names no line total and no total: the server works them out', () => {
    const parsed = quoteDraftSchema.parse({
      ...draft,
      totalMinor: 1,
      subtotalMinor: 1,
      items: [{ sku: 'BOLT-M8', quantity: 10, unitPriceMinor: 12_500, lineTotalMinor: 1 }],
    });
    expect(Object.keys(parsed).sort()).toEqual(['delivery', 'items', 'noteToBuyer', 'validUntil']);
    expect(parsed.items[0]).not.toHaveProperty('lineTotalMinor');
  });

  it('publishes the draft it was shown, and closes and follows up with words', () => {
    expect(
      quotePublishSchema.safeParse({ revisionNo: 1, draftUpdatedAt: '2026-12-22T10:00:00.000Z' })
        .success,
    ).toBe(true);
    expect(quotePublishSchema.safeParse({ revisionNo: 1 }).success).toBe(false);
    expect(quoteCloseSchema.safeParse({ reason: 'no' }).success).toBe(false);
    expect(quoteCloseSchema.safeParse({ reason: 'We no longer stock this' }).success).toBe(true);
    expect(quoteReviewHandledSchema.safeParse({}).success).toBe(false);
    expect(quoteReviewHandledSchema.safeParse({ note: 'Phoned the buyer' }).success).toBe(true);
  });

  it('filters the queue by status or by what an acceptance still needs', () => {
    expect(adminQuoteListQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 25 });
    expect(adminQuoteListQuerySchema.parse({ accepted: 'to_follow_up' }).accepted).toBe(
      'to_follow_up',
    );
    expect(adminQuoteListQuerySchema.safeParse({ accepted: 'paid' }).success).toBe(false);
    expect(adminQuoteListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});

describe('for whom a cart is priced', () => {
  it('is everybody, or one named business', () => {
    expect(buyingAsSchema.safeParse({ audience: 'all', business: null }).success).toBe(true);
    expect(
      buyingAsSchema.safeParse({ audience: 'business', business: { id: ID, name: 'Rao LLP' } })
        .success,
    ).toBe(true);
    expect(buyingAsSchema.safeParse({ audience: 'seller', business: null }).success).toBe(false);
  });

  it('sends business prices as sizes with their bands', () => {
    const parsed = businessPricesSchema.safeParse({
      audience: 'business',
      business: { id: ID, name: 'Rao LLP' },
      sizes: [
        {
          sku: 'BOLT-M8',
          priceTiers: [
            { minQuantity: 2, maxQuantity: null, price: { amountMinor: 15_000, currency: 'INR' } },
          ],
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});
