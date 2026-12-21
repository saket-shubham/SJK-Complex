import { describe, expect, it } from 'vitest';
import { cartSchema } from '@app/contracts';
import {
  EMPTY_CART,
  priceLine,
  subtotalOf,
  toCart,
  toCartLine,
  unitPriceOf,
  type LineSource,
} from './cart.pricing.js';

const inUse = { status: 'active' } as const;

function source(more: Partial<LineSource> = {}): LineSource {
  return {
    id: '0193a5b0-0000-7000-8000-000000000001',
    offerId: '0193a5b0-0000-7000-8000-000000000002',
    quantity: 2,
    seenPriceMinor: 18_000,
    sold: true,
    sellerId: '0193a5b0-0000-7000-8000-000000000003',
    basePriceMinor: 18_000,
    minQuantity: 1,
    quantityStep: 1,
    bands: [],
    stock: [{ onHand: 10, reserved: 0, warehouse: inUse }],
    sku: 'TEST-A',
    variantName: 'Pack of 2',
    packUnit: 'piece',
    packQuantity: 2,
    attributes: {},
    weightG: 100,
    lengthMm: 50,
    title: 'Test hinge',
    slug: 'test-hinge',
    demo: false,
    ...more,
  };
}

const checked = { checkStock: true };

describe('priceLine', () => {
  it('multiplies the price of one pack by the packs, in whole paise', () => {
    const line = priceLine(
      source({ quantity: 7, basePriceMinor: 33_333, seenPriceMinor: 33_333 }),
      checked,
    );

    expect(line).toMatchObject({
      unitPriceMinor: 33_333,
      lineTotalMinor: 233_331,
      quantityPrice: false,
      priceWasMinor: null,
      issue: null,
    });
  });

  it('takes the price of the band the quantity falls in', () => {
    const bands = [
      { minQuantity: 5, maxQuantity: 9, priceMinor: 15_000 },
      { minQuantity: 10, maxQuantity: null, priceMinor: 12_000 },
    ];
    const at = (quantity: number): number =>
      unitPriceOf({ basePriceMinor: 18_000, bands }, quantity);

    expect([1, 4, 5, 9, 10, 500].map(at)).toEqual([18_000, 18_000, 15_000, 15_000, 12_000, 12_000]);
    expect(
      priceLine(source({ quantity: 5, bands, seenPriceMinor: 15_000 }), checked),
    ).toMatchObject({
      unitPriceMinor: 15_000,
      lineTotalMinor: 75_000,
      quantityPrice: true,
    });
  });

  it('says what the price was when it is not the one the buyer was last shown', () => {
    expect(priceLine(source({ seenPriceMinor: 17_000 }), checked)).toMatchObject({
      unitPriceMinor: 18_000,
      lineTotalMinor: 36_000,
      priceWasMinor: 17_000,
      issue: null,
    });
  });

  it('states no price for a size that is no longer sold, and never charges what the cart remembered', () => {
    const line = priceLine(source({ sold: false, seenPriceMinor: 5 }), checked);

    expect(line).toMatchObject({
      unitPriceMinor: null,
      lineTotalMinor: null,
      priceWasMinor: null,
      issue: 'NO_LONGER_SOLD',
    });
    expect(toCartLine(line)).toMatchObject({
      unitPrice: null,
      minQuantity: null,
      quantityStep: null,
    });
  });

  it.each([
    ['below the minimum', { quantity: 2, minQuantity: 5 }, 'QUANTITY_NOT_SOLD'],
    ['off the step', { quantity: 7, minQuantity: 5, quantityStep: 5 }, 'QUANTITY_NOT_SOLD'],
    [
      'more than any one warehouse has free',
      { quantity: 9, stock: [{ onHand: 10, reserved: 2, warehouse: inUse }] },
      'NOT_ENOUGH_STOCK',
    ],
    ['nothing free', { stock: [{ onHand: 4, reserved: 4, warehouse: inUse }] }, 'OUT_OF_STOCK'],
    ['no stock record', { stock: [] }, 'NO_STOCK_RECORD'],
  ] as const)('marks a line that is %s', (_name, more, issue) => {
    expect(priceLine(source(more), checked).issue).toBe(issue);
  });

  it('does not read the stock while an order of the cart holds it', () => {
    const held = source({ stock: [{ onHand: 2, reserved: 2, warehouse: inUse }] });

    expect(priceLine(held, { checkStock: false }).issue).toBeNull();
    // The quantity rule is still checked.
    expect(priceLine({ ...held, minQuantity: 5 }, { checkStock: false }).issue).toBe(
      'QUANTITY_NOT_SOLD',
    );
  });
});

describe('a cart', () => {
  it('adds up only the lines that can be ordered, and can be checked out only when all can', () => {
    const fine = priceLine(source({ quantity: 3 }), checked);
    const short = priceLine(source({ quantity: 30, sku: 'TEST-B' }), checked);
    const gone = priceLine(source({ sold: false, sku: 'TEST-C' }), checked);

    expect(subtotalOf([fine, short, gone])).toBe(54_000);
    const cart = toCart([fine, short, gone], { guestCartWaiting: false, openOrder: null });
    expect(cart).toMatchObject({
      subtotal: { amountMinor: 54_000, currency: 'INR' },
      canCheckOut: false,
    });
    expect(toCart([fine], { guestCartWaiting: false, openOrder: null }).canCheckOut).toBe(true);
    expect(EMPTY_CART).toMatchObject({ lines: [], canCheckOut: false });
  });

  it('tells a buyer nothing about stock figures, the seller or what a pack weighs', () => {
    const cart = toCart([priceLine(source(), checked)], {
      guestCartWaiting: false,
      openOrder: null,
    });

    expect(() => cartSchema.parse(cart)).not.toThrow();
    expect(Object.keys(cart.lines[0] ?? {}).sort()).toEqual(
      [
        'demo',
        'id',
        'issue',
        'lineTotal',
        'minQuantity',
        'pack',
        'priceWas',
        'quantity',
        'quantityPrice',
        'quantityStep',
        'sku',
        'slug',
        'title',
        'unitPrice',
        'variantName',
      ].sort(),
    );
  });
});
