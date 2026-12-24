import type { AdminQuote, AdminQuoteLineNow, AdminQuoteRevision } from '@app/contracts';
import { EXAMPLE_HASH, EXAMPLE_QUOTE, EXAMPLE_REVISION } from '~/components/quotes/quotes.examples';

// The made-up quotation of `components/quotes/quotes.examples.ts` as staff see it, for the
// examples on /design-system and for the tests of the staff components.

const inr = (rupees: number) => ({
  amountMinor: Math.round(rupees * 100),
  currency: 'INR' as const,
});

const NOW: AdminQuoteLineNow = {
  saleMode: 'buy',
  availability: 'not_tracked',
  slug: null,
  productId: '0193e7a0-0000-7000-8000-00000000f0c1',
  ordinaryPrice: inr(180),
  businessPrice: inr(160),
};

const PUBLISHED: AdminQuoteRevision = {
  ...EXAMPLE_REVISION,
  state: 'published',
  lines: EXAMPLE_REVISION.lines.map((line) => ({
    ...line,
    now: line.kind === 'catalogue' ? NOW : null,
  })),
  preparedBy: 'Example Member of Staff',
  preparedAt: '2026-12-20T05:30:00.000Z',
  publishedBy: 'Example Member of Staff',
  updatedAt: '2026-12-20T06:00:00.000Z',
  contentHash: EXAMPLE_HASH,
};

/** The next revision, written and not published. */
export const EXAMPLE_DRAFT: AdminQuoteRevision = {
  ...PUBLISHED,
  revisionNo: 3,
  state: 'draft',
  publishedAt: null,
  publishedBy: null,
  contentHash: null,
  updatedAt: '2026-12-21T09:15:00.000Z',
  delivery: { code: 'EXAMPLE-VAN', name: 'Example van', demo: true },
  totals: { ...PUBLISHED.totals, delivery: inr(150.5), total: inr(11_076.5) },
};

export const EXAMPLE_ADMIN_QUOTE: AdminQuote = {
  id: EXAMPLE_QUOTE.id,
  quoteNumber: EXAMPLE_QUOTE.quoteNumber,
  status: 'quoted',
  createdAt: EXAMPLE_QUOTE.createdAt,
  updatedAt: EXAMPLE_QUOTE.updatedAt,
  deliveryPincode: EXAMPLE_QUOTE.deliveryPincode,
  note: 'For a fit-out on two floors.',
  requester: {
    id: '0193e7a0-0000-7000-8000-00000000f0a1',
    fullName: 'Example Buyer',
    email: 'buyer@example.test',
  },
  business: {
    id: '0193e7a0-0000-7000-8000-00000000f0b1',
    name: 'Example Interiors',
    status: 'approved',
    requesterMayAct: true,
  },
  deliveryArea: { serviceable: true, city: 'Bengaluru', state: 'Karnataka', demo: true },
  items: EXAMPLE_QUOTE.items.map((item) => ({
    ...item,
    now: item.kind === 'catalogue' ? NOW : null,
  })),
  revisions: [
    PUBLISHED,
    {
      ...PUBLISHED,
      revisionNo: 1,
      state: 'superseded',
      publishedAt: '2026-12-19T06:00:00.000Z',
    },
  ],
  history: EXAMPLE_QUOTE.history.map((entry) => ({
    ...entry,
    actorName: entry.by === 'store' ? 'Example Member of Staff' : null,
  })),
  accepted: null,
  acceptancePreview: {
    expectedOutcome: 'assisted_review',
    assistedReasons: ['Delivery is to be arranged.'],
    blocked: null,
  },
  needsNewRevision: false,
  deliveryMethods: [{ code: 'EXAMPLE-VAN', name: 'Example van', demo: true }],
  rules: {
    maxLines: 50,
    maxQuantity: 100_000,
    maxValidityDays: 60,
    earliestValidUntilDate: '2026-12-22',
    latestValidUntilDate: '2027-02-20',
  },
  terms: EXAMPLE_REVISION.terms,
  actions: { saveDraft: true, publish: false, close: true, markReviewHandled: false },
  demo: true,
};
