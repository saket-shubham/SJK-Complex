import type { BusinessPrices, Quote, QuoteItem, QuoteRevision } from '@app/contracts';

// A made-up request and its quotation, for the examples on /design-system and for the tests
// of the components. They are nobody's: the references are marked as examples.

const inr = (rupees: number) => ({
  amountMinor: Math.round(rupees * 100),
  currency: 'INR' as const,
});

export const EXAMPLE_QUOTE_ID = '0193e7a0-0000-7000-8000-00000000f001';
export const EXAMPLE_HASH = 'ab'.repeat(32);

const BOLT: QuoteItem = {
  lineNo: 1,
  kind: 'catalogue',
  sku: 'DEMO-FF-5001',
  title: 'Example hex bolt M8 × 40 mm',
  variantName: null,
  pack: { quantity: 10, unit: 'piece' },
  demo: true,
  description: null,
  quantity: 40,
  note: 'For the first floor',
  now: { saleMode: 'buy', availability: 'not_tracked', slug: null },
};

const BRACKET: QuoteItem = {
  lineNo: 2,
  kind: 'described',
  sku: null,
  title: null,
  variantName: null,
  pack: null,
  demo: false,
  description: 'Steel bracket, 300 mm, painted black',
  quantity: 12,
  note: null,
  now: null,
};

export const EXAMPLE_REVISION: QuoteRevision = {
  revisionNo: 2,
  state: 'published',
  publishedAt: '2026-12-20T06:00:00.000Z',
  validUntil: '2027-01-15T18:29:59.000Z',
  validUntilDate: '2027-01-15',
  expired: false,
  lines: [
    { ...BOLT, requestLineNo: 1, unitPrice: inr(150), lineTotal: inr(6000), note: null },
    { ...BRACKET, requestLineNo: 2, unitPrice: inr(410.5), lineTotal: inr(4926) },
  ],
  totals: {
    subtotal: inr(10_926),
    delivery: null,
    tax: { status: 'not_configured', amount: inr(0) },
    total: inr(10_926),
  },
  delivery: null,
  terms: {
    version: 'draft-1',
    approved: false,
    sentences: [
      'An example of a term: the price of each line is for one pack.',
      'An example of a term: the quotation is paid for in full through the store’s checkout.',
    ],
  },
  noteToBuyer: 'The bracket is made to order.',
  contentHash: EXAMPLE_HASH,
  demo: true,
};

export const EXAMPLE_QUOTE: Quote = {
  id: EXAMPLE_QUOTE_ID,
  quoteNumber: 'QR-EXAMP-LE001',
  status: 'quoted',
  createdAt: '2026-12-18T05:00:00.000Z',
  updatedAt: '2026-12-20T06:00:00.000Z',
  deliveryPincode: '560001',
  note: null,
  business: { id: '0193e7a0-0000-7000-8000-00000000f0b1', name: 'Example Interiors' },
  items: [BOLT, BRACKET],
  currentRevision: EXAMPLE_REVISION,
  revisions: [
    {
      revisionNo: 2,
      state: 'published',
      publishedAt: '2026-12-20T06:00:00.000Z',
      validUntil: '2027-01-15T18:29:59.000Z',
      total: inr(10_926),
    },
    {
      revisionNo: 1,
      state: 'superseded',
      publishedAt: '2026-12-19T06:00:00.000Z',
      validUntil: '2027-01-10T18:29:59.000Z',
      total: inr(11_400),
    },
  ],
  history: [
    {
      kind: 'requested',
      at: '2026-12-18T05:00:00.000Z',
      by: 'buyer',
      revisionNo: null,
      note: null,
    },
    {
      kind: 'revision_published',
      at: '2026-12-19T06:00:00.000Z',
      by: 'store',
      revisionNo: 1,
      note: null,
    },
    {
      kind: 'changes_requested',
      at: '2026-12-19T09:00:00.000Z',
      by: 'buyer',
      revisionNo: 1,
      note: 'Please quote 40 packs of the bolt.',
    },
    {
      kind: 'revision_published',
      at: '2026-12-20T06:00:00.000Z',
      by: 'store',
      revisionNo: 2,
      note: null,
    },
  ],
  acceptance: {
    canAccept: true,
    revisionNo: 2,
    contentHash: EXAMPLE_HASH,
    expectedOutcome: 'assisted_review',
    assistedReasons: ['Delivery is to be arranged.'],
    blocked: null,
  },
  actions: { accept: true, decline: true, requestChanges: true, withdraw: true },
  accepted: null,
  demo: true,
};

export const EXAMPLE_BUSINESS_PRICES: BusinessPrices = {
  audience: 'business',
  business: { id: '0193e7a0-0000-7000-8000-00000000f0b1', name: 'Example Interiors' },
  sizes: [
    {
      sku: 'DEMO-FF-5001',
      priceTiers: [
        { minQuantity: 1, maxQuantity: 9, price: inr(172) },
        { minQuantity: 10, maxQuantity: null, price: inr(160) },
      ],
    },
  ],
};
