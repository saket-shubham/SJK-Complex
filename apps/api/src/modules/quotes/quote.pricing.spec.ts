import { describe, expect, it } from 'vitest';
import type { OrderAddress } from '@app/contracts';
import { QUOTE_NUMBER_PATTERN, newQuoteNumber } from './quote-number.js';
import {
  addDays,
  endOfIndiaDay,
  indiaDateOf,
  orderBlockOf,
  outcomeOf,
  quoteOrderHashOf,
  revisionHashOf,
  revisionProblem,
  totalsOf,
  validityWindow,
  type AcceptanceFacts,
  type AcceptanceLine,
  type RevisionFacts,
  type RevisionLineFacts,
} from './quote.pricing.js';
import { QUOTE_TERMS, termsOf } from './quote.terms.js';

const line = (overrides: Partial<RevisionLineFacts> = {}): RevisionLineFacts => ({
  lineNo: 1,
  requestLineNo: 1,
  offerId: '0193a5b0-0000-7000-8000-00000000000a',
  sellerId: '0193a5b0-0000-7000-8000-00000000000b',
  sku: 'BOLT-M8',
  title: 'Hex bolt',
  variantName: 'M8 × 40',
  packUnit: 'piece',
  packQuantity: 50,
  description: null,
  quantity: 10,
  unitPriceMinor: 12_500,
  lineTotalMinor: 125_000,
  note: null,
  ...overrides,
});

const revision = (overrides: Partial<RevisionFacts> = {}): RevisionFacts => ({
  quoteId: '0193a5b0-0000-7000-8000-000000000001',
  revisionNo: 1,
  validUntil: '2026-12-31T18:29:59.999Z',
  subtotalMinor: 125_000,
  deliveryMinor: 4_900,
  taxMinor: 0,
  totalMinor: 129_900,
  deliveryMethodCode: 'ROAD',
  deliveryMethodName: 'Road transport',
  termsVersion: 'draft-1',
  terms: ['Payment in full, in advance.'],
  noteToBuyer: null,
  lines: [line()],
  ...overrides,
});

describe('days in India', () => {
  it('names the day as the calendar in India has it', () => {
    expect(indiaDateOf(new Date('2026-12-21T18:29:59.999Z'))).toBe('2026-12-21');
    expect(indiaDateOf(new Date('2026-12-21T18:30:00.000Z'))).toBe('2026-12-22');
  });

  it('ends a day at its last millisecond in India', () => {
    expect(endOfIndiaDay('2026-12-31').toISOString()).toBe('2026-12-31T18:29:59.999Z');
    expect(indiaDateOf(endOfIndiaDay('2026-12-31'))).toBe('2026-12-31');
  });

  it('counts days across a month and a year', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('lets a quotation run from today to the last day allowed', () => {
    expect(validityWindow(new Date('2026-12-21T20:00:00.000Z'), 30)).toEqual({
      earliest: '2026-12-22',
      latest: '2027-01-21',
    });
  });
});

describe('the totals of a revision', () => {
  it('multiplies each line and adds the delivery charge', () => {
    expect(
      totalsOf(
        [
          { quantity: 10, unitPriceMinor: 12_500 },
          { quantity: 3, unitPriceMinor: 199 },
        ],
        4_900,
      ),
    ).toEqual({
      lineTotalsMinor: [125_000, 597],
      subtotalMinor: 125_597,
      deliveryMinor: 4_900,
      taxMinor: 0,
      totalMinor: 130_497,
    });
  });

  it('leaves delivery out of the total when it is to be arranged', () => {
    const totals = totalsOf([{ quantity: 2, unitPriceMinor: 500 }], null);
    expect(totals.deliveryMinor).toBeNull();
    expect(totals.totalMinor).toBe(1_000);
  });
});

describe('the hash of a revision', () => {
  it('is the same for the same revision, whatever order its lines come in', () => {
    const two = [line(), line({ lineNo: 2, sku: 'NUT-M8', lineTotalMinor: 125_000 })];
    expect(revisionHashOf(revision({ lines: two }))).toBe(
      revisionHashOf(revision({ lines: [...two].reverse() })),
    );
    expect(revisionHashOf(revision())).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each<[string, Partial<RevisionFacts>]>([
    ['another quotation', { quoteId: '0193a5b0-0000-7000-8000-000000000002' }],
    ['another revision', { revisionNo: 2 }],
    ['another last day', { validUntil: '2027-01-01T18:29:59.999Z' }],
    ['another price', { lines: [line({ unitPriceMinor: 12_499 })] }],
    ['another quantity', { lines: [line({ quantity: 11 })] }],
    ['another size', { lines: [line({ sku: 'BOLT-M10' })] }],
    ['another line note', { lines: [line({ note: 'Zinc plated' })] }],
    ['another delivery charge', { deliveryMinor: 0 }],
    ['delivery to be arranged', { deliveryMinor: null }],
    ['another delivery method', { deliveryMethodCode: 'RAIL' }],
    ['another total', { totalMinor: 129_901 }],
    ['other terms', { terms: ['Payment on delivery.'] }],
    ['another version of the terms', { termsVersion: 'draft-2' }],
    ['another note', { noteToBuyer: 'As discussed' }],
  ])('changes with %s', (_what, change) => {
    expect(revisionHashOf(revision(change))).not.toBe(revisionHashOf(revision()));
  });
});

describe('whether a stored revision still is what was published', () => {
  const good = revision();
  const hash = revisionHashOf(good);

  it('finds nothing wrong with a revision that adds up and has its hash', () => {
    expect(revisionProblem(good, hash)).toBeNull();
  });

  it.each<[string, Partial<RevisionFacts>]>([
    ['no line', { lines: [] }],
    ['a price of zero', { lines: [line({ unitPriceMinor: 0, lineTotalMinor: 0 })] }],
    ['a price below zero', { lines: [line({ unitPriceMinor: -1, lineTotalMinor: -10 })] }],
    ['a fraction of a paisa', { lines: [line({ unitPriceMinor: 0.5, lineTotalMinor: 5 })] }],
    ['a quantity of zero', { lines: [line({ quantity: 0, lineTotalMinor: 0 })] }],
    ['a line total that is not its parts', { lines: [line({ lineTotalMinor: 124_999 })] }],
    ['a subtotal that is not the sum of the lines', { subtotalMinor: 100_000 }],
    ['a total that is not the sum of its parts', { totalMinor: 125_000 }],
    ['a delivery charge below zero', { deliveryMinor: -1, totalMinor: 124_999 }],
    ['a tax amount', { taxMinor: 100, totalMinor: 130_000 }],
  ])('refuses %s', (_what, change) => {
    const changed = revision(change);
    // Even with the hash such figures would give: the figures themselves are wrong.
    expect(revisionProblem(changed, revisionHashOf(changed))).toEqual(expect.any(String));
  });

  it('refuses figures that add up but are not the ones that were published', () => {
    const cheaper = revision({
      lines: [line({ unitPriceMinor: 100, lineTotalMinor: 1_000 })],
      subtotalMinor: 1_000,
      totalMinor: 5_900,
    });
    expect(revisionProblem(cheaper, hash)).toBe(
      'The stored hash is not the hash of the stored figures.',
    );
    expect(revisionProblem(good, null)).toEqual(expect.any(String));
  });
});

describe('what accepting leads to', () => {
  const stocked = (overrides: Partial<AcceptanceLine> = {}): AcceptanceLine => ({
    lineNo: 1,
    label: 'BOLT-M8 Hex bolt',
    catalogue: true,
    sellable: true,
    packAsQuoted: true,
    holdable: 'yes',
    ...overrides,
  });
  const facts = (overrides: Partial<AcceptanceFacts> = {}): AcceptanceFacts => ({
    lines: [stocked()],
    deliveryQuoted: true,
    methodActive: true,
    pincodeServed: true,
    ...overrides,
  });

  it('is an order when the store’s checkout can take all of it', () => {
    expect(outcomeOf(facts())).toEqual({ outcome: 'order', reasons: [] });
    expect(orderBlockOf(facts())).toBeNull();
  });

  it.each<[string, Partial<AcceptanceFacts>]>([
    [
      'an item described in words',
      { lines: [stocked(), stocked({ lineNo: 2, catalogue: false, holdable: null })] },
    ],
    ['a size with no stock record', { lines: [stocked({ holdable: 'not_tracked' })] }],
    ['delivery to be arranged', { deliveryQuoted: false, methodActive: false }],
    ['a method that was switched off', { methodActive: false }],
    ['a PIN code that is no longer delivered to', { pincodeServed: false }],
  ])('goes to staff for %s, and says why', (_what, change) => {
    const { outcome, reasons } = outcomeOf(facts(change));
    expect(outcome).toBe('assisted_review');
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/\.$/);
  });

  it('blocks an order for a size that can no longer be ordered', () => {
    expect(orderBlockOf(facts({ lines: [stocked({ sellable: false })] }))).toMatchObject({
      code: 'QUOTE_LINE_UNAVAILABLE',
      lineNo: 1,
    });
  });

  it('blocks an order for a size whose pack was changed since it was quoted', () => {
    const block = orderBlockOf(facts({ lines: [stocked({ packAsQuoted: false })] }));
    expect(block).toMatchObject({ code: 'QUOTE_LINE_UNAVAILABLE', lineNo: 1 });
    expect(block?.message).toContain('another pack');
    // An item described in words has no size whose pack could change.
    expect(
      orderBlockOf(
        facts({ lines: [stocked({ catalogue: false, packAsQuoted: false, holdable: null })] }),
      ),
    ).toBeNull();
  });

  it('blocks an order the store cannot supply in full, and never says how many packs', () => {
    for (const holdable of ['none', 'not_enough'] as const) {
      const block = orderBlockOf(facts({ lines: [stocked(), stocked({ lineNo: 2, holdable })] }));
      expect(block).toMatchObject({ code: 'INSUFFICIENT_STOCK', lineNo: 2 });
      expect(block?.message).not.toMatch(/\d+ packs?/);
    }
  });
});

describe('the hash an order from a quotation keeps', () => {
  const address: OrderAddress = {
    fullName: 'Test Buyer',
    phone: '+919876543210',
    line1: '12 Test Road',
    line2: null,
    landmark: null,
    city: 'Cartpur',
    state: 'KA',
    pinCode: '812345',
    country: 'IN',
  };
  const order = {
    buyerId: '0193a5b0-0000-7000-8000-000000000003',
    quoteId: '0193a5b0-0000-7000-8000-000000000001',
    revisionNo: 2,
    contentHash: 'a'.repeat(64),
    businessId: null,
    shipTo: address,
    billTo: address,
    poReference: null,
  };

  it('changes with the revision, the business, the address and the reference', () => {
    const base = quoteOrderHashOf(order);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(quoteOrderHashOf({ ...order })).toBe(base);
    expect(quoteOrderHashOf({ ...order, revisionNo: 3 })).not.toBe(base);
    expect(quoteOrderHashOf({ ...order, contentHash: 'b'.repeat(64) })).not.toBe(base);
    expect(quoteOrderHashOf({ ...order, businessId: order.buyerId })).not.toBe(base);
    expect(quoteOrderHashOf({ ...order, poReference: 'PO-77' })).not.toBe(base);
    expect(quoteOrderHashOf({ ...order, shipTo: { ...address, line1: '14 Test Road' } })).not.toBe(
      base,
    );
  });
});

describe('quotation numbers and terms', () => {
  it('writes a number of the form QR-XXXXX-XXXXX without letters that read as digits', () => {
    for (let round = 0; round < 50; round += 1) {
      expect(newQuoteNumber()).toMatch(QUOTE_NUMBER_PATTERN);
    }
    expect(newQuoteNumber(() => 0)).toMatch(/^QR-(.)\1{4}-\1{5}$/);
  });

  it('marks the terms as a draft until the owner approves a version', () => {
    const terms = termsOf(QUOTE_TERMS.version, QUOTE_TERMS.sentences);
    expect(terms.version).toBe('draft-1');
    expect(terms.approved).toBe(false);
    expect(terms.sentences.length).toBeGreaterThan(0);
    expect(termsOf('2027-01', ['Payment in full, in advance.']).approved).toBe(true);
    // No credit, no financing, no delivery date.
    expect(terms.sentences.join(' ')).not.toMatch(/credit period|financ|within \d+ days/i);
  });
});
