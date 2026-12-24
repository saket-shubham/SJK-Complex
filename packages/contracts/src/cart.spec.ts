import { describe, expect, it } from 'vitest';
import {
  CART_LINE_ISSUES,
  CART_LINE_ISSUE_TEXT,
  MAX_LINE_QUANTITY,
  cartItemAddSchema,
  cartItemUpdateSchema,
  cartSchema,
  deliveryRefusalText,
  nearestQuantity,
  packPriceFor,
  quantityProblem,
  quantityRuleText,
} from './cart.js';

const money = (amountMinor: number) => ({ amountMinor, currency: 'INR' as const });

describe('quantityProblem', () => {
  const single = { minQuantity: 1, quantityStep: 1 };
  const boxes = { minQuantity: 10, quantityStep: 5 };

  it.each([
    [1, single],
    [2, single],
    [MAX_LINE_QUANTITY, single],
    [10, boxes],
    [15, boxes],
    [9_995, boxes],
  ])('accepts %i packs', (quantity, rule) => {
    expect(quantityProblem(quantity, rule)).toBeNull();
  });

  it.each([
    [0, single, 'BELOW_MINIMUM'],
    [-3, single, 'BELOW_MINIMUM'],
    [1.5, single, 'BELOW_MINIMUM'],
    [Number.NaN, single, 'BELOW_MINIMUM'],
    [9, boxes, 'BELOW_MINIMUM'],
    [5, boxes, 'BELOW_MINIMUM'],
    [11, boxes, 'OFF_STEP'],
    [14, boxes, 'OFF_STEP'],
    [MAX_LINE_QUANTITY + 1, single, 'ABOVE_MAXIMUM'],
    [10_000, boxes, 'ABOVE_MAXIMUM'],
  ] as const)('refuses %d packs', (quantity, rule, problem) => {
    expect(quantityProblem(quantity, rule)).toBe(problem);
  });

  it('counts steps from the minimum, not from zero', () => {
    const rule = { minQuantity: 3, quantityStep: 2 };
    expect([3, 5, 7].map((quantity) => quantityProblem(quantity, rule))).toEqual([
      null,
      null,
      null,
    ]);
    expect([4, 6].map((quantity) => quantityProblem(quantity, rule))).toEqual([
      'OFF_STEP',
      'OFF_STEP',
    ]);
  });
});

describe('nearestQuantity', () => {
  const boxes = { minQuantity: 10, quantityStep: 5 };

  it.each([
    [0, 10],
    [9, 10],
    [10, 10],
    [12, 10],
    [13, 15],
    [17, 15],
    [18, 20],
    [1_000_000, 9_995],
    [Number.NaN, 10],
  ])('turns %d into %i', (asked, nearest) => {
    expect(nearestQuantity(asked, boxes)).toBe(nearest);
    expect(quantityProblem(nearestQuantity(asked, boxes), boxes)).toBeNull();
  });
});

describe('quantityRuleText', () => {
  it('names the minimum, and the step only when there is one', () => {
    expect(quantityRuleText({ minQuantity: 1, quantityStep: 1 })).toBe(
      'This size is sold from 1 pack',
    );
    expect(quantityRuleText({ minQuantity: 10, quantityStep: 5 })).toBe(
      'This size is sold from 10 packs, in steps of 5',
    );
  });
});

describe('packPriceFor', () => {
  const bands = [
    { minQuantity: 5, maxQuantity: 9, priceMinor: 9_000 },
    { minQuantity: 10, maxQuantity: null, priceMinor: 8_000 },
  ];

  it.each([
    [1, 10_000],
    [4, 10_000],
    [5, 9_000],
    [9, 9_000],
    [10, 8_000],
    [500, 8_000],
  ])('prices one pack of %i at %i paise', (quantity, price) => {
    expect(packPriceFor(10_000, bands, quantity)).toBe(price);
  });

  it('gives the ordinary price where there are no bands, and in a gap between two', () => {
    expect(packPriceFor(10_000, [], 50)).toBe(10_000);
    const gapped = [
      { minQuantity: 5, maxQuantity: 9, priceMinor: 9_000 },
      { minQuantity: 20, maxQuantity: null, priceMinor: 7_000 },
    ];
    expect(packPriceFor(10_000, gapped, 12)).toBe(10_000);
  });
});

describe('what a cart is sent', () => {
  it('accepts a product code and a whole number of packs', () => {
    expect(cartItemAddSchema.parse({ sku: 'DEMO-FF-5001', quantity: 3 })).toEqual({
      sku: 'DEMO-FF-5001',
      quantity: 3,
    });
  });

  it.each([
    { sku: 'demo-ff-5001', quantity: 1 },
    { sku: 'DEMO-FF-5001', quantity: 0 },
    { sku: 'DEMO-FF-5001', quantity: 1.5 },
    { sku: 'DEMO-FF-5001', quantity: '2' },
    { sku: 'DEMO-FF-5001', quantity: MAX_LINE_QUANTITY + 1 },
    { quantity: 1 },
  ])('refuses %o', (body) => {
    expect(cartItemAddSchema.safeParse(body).success).toBe(false);
  });

  it('has no field for a price: a cart cannot be told what something costs', () => {
    expect(Object.keys(cartItemAddSchema.shape)).toEqual(['sku', 'quantity']);
    expect(Object.keys(cartItemUpdateSchema.shape)).toEqual(['quantity']);
    const parsed = cartItemAddSchema.parse({ sku: 'DEMO-FF-5001', quantity: 1, unitPrice: 1 });
    expect(parsed).not.toHaveProperty('unitPrice');
  });
});

describe('what a cart answers', () => {
  it('has words for every reason a line cannot be ordered, and none states a number of packs', () => {
    for (const issue of CART_LINE_ISSUES) {
      expect(CART_LINE_ISSUE_TEXT[issue].length).toBeGreaterThan(20);
      expect(CART_LINE_ISSUE_TEXT[issue]).not.toMatch(/\d/);
    }
  });

  it('carries no stock figure in any field of a line', () => {
    const line = {
      id: '0193a5b0-0000-7000-8000-000000000001',
      sku: 'DEMO-FF-5001',
      title: 'Hex bolt',
      slug: 'hex-bolt',
      variantName: null,
      pack: { quantity: 50, unit: 'piece' },
      demo: true,
      quantity: 2,
      minQuantity: 1,
      quantityStep: 1,
      unitPrice: money(24_000),
      lineTotal: money(48_000),
      quantityPrice: false,
      businessPrice: false,
      priceWas: null,
      issue: null,
    };
    const cart = cartSchema.parse({
      lines: [{ ...line, onHand: 40, available: 38 }],
      subtotal: money(48_000),
      canCheckOut: true,
      guestCartWaiting: false,
      openOrder: null,
      buyingAs: { audience: 'all', business: null },
    });
    expect(JSON.stringify(cart)).not.toMatch(/onHand|available|reserved/);
  });
});

describe('deliveryRefusalText', () => {
  const charges = [{ fromOrderValue: money(0), charge: money(8_000) }];

  it('says nothing for a method that fits and has a charge', () => {
    expect(deliveryRefusalText({ fits: 'yes', charge: money(8_000), charges })).toBeNull();
    expect(deliveryRefusalText({ fits: null, charge: money(0), charges })).toBeNull();
  });

  it.each(['too_heavy', 'too_long', 'unknown'] as const)('explains %s', (fits) => {
    expect(deliveryRefusalText({ fits, charge: money(8_000), charges })).toMatch(/method/);
  });

  it('explains an order below every step of the charges, and never calls it free', () => {
    const text = deliveryRefusalText({ fits: 'yes', charge: null, charges });
    expect(text).toMatch(/No charge is set/);
    expect(text).not.toMatch(/free/i);
  });
});
