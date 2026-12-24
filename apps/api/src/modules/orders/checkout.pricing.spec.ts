import { describe, expect, it } from 'vitest';
import type { BasketDelivery, BasketDeliveryOption, BuyingAs } from '@app/contracts';
import { priceLine, type LineSource, type PricedLine } from '../cart/index.js';
import {
  amountsOf,
  checkoutIssues,
  effectiveMethod,
  planAddresses,
  pricingHashOf,
  toOrderAddress,
  type AddressFacts,
} from './checkout.pricing.js';

function line(more: Partial<LineSource> = {}): PricedLine {
  return priceLine(
    {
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
      businessBands: [],
      stock: [{ onHand: 10, reserved: 0, warehouse: { status: 'active' } }],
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
    },
    { checkStock: true },
  );
}

function address(id: string, more: Partial<AddressFacts> = {}): AddressFacts {
  return {
    id,
    fullName: 'Asha Rao',
    phone: '9876543210',
    line1: '12 Test Road',
    line2: null,
    landmark: null,
    city: 'Testpur',
    state: 'KA',
    pinCode: '560001',
    isDefaultShipping: false,
    ...more,
  };
}

function option(code: string, more: Partial<BasketDeliveryOption> = {}): BasketDeliveryOption {
  return {
    code,
    name: `Carrier ${code}`,
    demo: false,
    fits: 'yes',
    charges: [
      {
        fromOrderValue: { amountMinor: 0, currency: 'INR' },
        charge: { amountMinor: 4_900, currency: 'INR' },
      },
    ],
    charge: { amountMinor: 4_900, currency: 'INR' },
    selectable: true,
    ...more,
  };
}

const delivery = (methods: BasketDeliveryOption[], serviceable = true): BasketDelivery => ({
  pincode: '560001',
  serviceable,
  area: serviceable ? { city: 'Testpur', state: 'Test State' } : null,
  demo: false,
  methods,
});

const NOTHING_CHOSEN = { shipToAddressId: null, billToAddressId: null, deliveryMethodCode: null };

describe('planAddresses', () => {
  const a = address('a');
  const b = address('b', { isDefaultShipping: true });
  const c = address('c');

  it('delivers to the address chosen, and bills it unless another was chosen', () => {
    expect(
      planAddresses({ addresses: [a, b, c], chosen: { ...NOTHING_CHOSEN, shipToAddressId: 'c' } }),
    ).toEqual({ shipTo: c, billTo: c, billToAddressId: null });
    expect(
      planAddresses({
        addresses: [a, b, c],
        chosen: { ...NOTHING_CHOSEN, shipToAddressId: 'c', billToAddressId: 'a' },
      }),
    ).toEqual({ shipTo: c, billTo: a, billToAddressId: 'a' });
  });

  it('falls back to the default, then to an only address, and otherwise chooses nothing', () => {
    expect(planAddresses({ addresses: [a, b, c], chosen: NOTHING_CHOSEN }).shipTo).toBe(b);
    expect(planAddresses({ addresses: [a], chosen: NOTHING_CHOSEN }).shipTo).toBe(a);
    expect(planAddresses({ addresses: [a, c], chosen: NOTHING_CHOSEN })).toEqual({
      shipTo: null,
      billTo: null,
      billToAddressId: null,
    });
    expect(planAddresses({ addresses: [], chosen: NOTHING_CHOSEN }).shipTo).toBeNull();
  });

  it('reads a choice that is no longer in the address book as not made', () => {
    const plan = planAddresses({
      addresses: [a, c],
      chosen: { ...NOTHING_CHOSEN, shipToAddressId: 'deleted', billToAddressId: 'deleted' },
    });

    expect(plan).toEqual({ shipTo: null, billTo: null, billToAddressId: null });
  });
});

describe('effectiveMethod', () => {
  it('is the chosen method when the order can go by it, and nothing when it cannot', () => {
    const answer = delivery([option('A'), option('B', { fits: 'too_heavy', selectable: false })]);

    expect(effectiveMethod(answer, 'A')?.code).toBe('A');
    expect(effectiveMethod(answer, 'B')).toBeNull();
    expect(effectiveMethod(answer, 'GONE')).toBeNull();
    expect(effectiveMethod(null, 'A')).toBeNull();
  });

  it('is the only method that can be chosen when none was, and nothing when there are several', () => {
    const one = delivery([option('A'), option('B', { charge: null, selectable: false })]);

    expect(effectiveMethod(one, null)?.code).toBe('A');
    expect(effectiveMethod(delivery([option('A'), option('B')]), null)).toBeNull();
    expect(effectiveMethod(delivery([]), null)).toBeNull();
  });
});

describe('checkoutIssues', () => {
  const shipTo = address('a');
  const plan = { shipTo, billTo: shipTo, billToAddressId: null };
  const facts = { lines: [line()], openOrder: null, chosen: NOTHING_CHOSEN };
  const codes = (...args: Parameters<typeof checkoutIssues>): string[] =>
    checkoutIssues(...args).map((issue) => issue.code);

  it('finds nothing in the way of a cart that can be ordered to a served address by a method', () => {
    const answer = delivery([option('A')]);
    expect(codes(facts, plan, answer, effectiveMethod(answer, null))).toEqual([]);
  });

  it('names what is in the way', () => {
    const one = delivery([option('A')]);
    const two = delivery([option('A'), option('B')]);
    const none = delivery([option('A', { fits: 'too_long', selectable: false })]);
    const noPlan = { shipTo: null, billTo: null, billToAddressId: null };

    expect(codes({ ...facts, lines: [] }, plan, null, null)).toEqual(['CART_EMPTY']);
    expect(codes({ ...facts, lines: [line({ stock: [] })] }, plan, one, option('A'))).toEqual([
      'CART_LINE',
    ]);
    expect(codes(facts, noPlan, null, null)).toEqual(['NO_ADDRESS']);
    expect(codes(facts, plan, delivery([], false), null)).toEqual(['NOT_DELIVERED_TO']);
    expect(codes(facts, plan, delivery([]), null)).toEqual(['NO_DELIVERY_METHOD']);
    expect(codes(facts, plan, none, null)).toEqual(['NO_DELIVERY_METHOD']);
    expect(codes(facts, plan, two, null)).toEqual(['METHOD_NOT_CHOSEN']);
    expect(
      codes(
        { ...facts, chosen: { ...NOTHING_CHOSEN, deliveryMethodCode: 'GONE' } },
        plan,
        two,
        null,
      ),
    ).toEqual(['METHOD_NOT_AVAILABLE']);
    expect(
      codes(
        {
          ...facts,
          openOrder: {
            id: 'x',
            orderNumber: 'SO-AAAAA-BBBBB',
            expiresAt: '2027-01-01T00:00:00.000Z',
          },
        },
        plan,
        one,
        option('A'),
      ),
    ).toEqual(['ORDER_OPEN']);
  });
});

describe('pricingHashOf', () => {
  const shipTo = toOrderAddress(address('a'));
  const base = {
    buyerId: '0193a5b0-0000-7000-8000-00000000000a',
    lines: [
      line(),
      line({ sku: 'TEST-B', quantity: 3, offerId: '0193a5b0-0000-7000-8000-000000000009' }),
    ],
    shipTo,
    billTo: shipTo,
    method: { code: 'A', name: 'Carrier A' },
    amounts: amountsOf([line(), line({ sku: 'TEST-B', quantity: 3 })], 4_900),
    buyingAs: { audience: 'all', business: null } as BuyingAs,
  };

  it('adds the order up in whole paise, with no tax', () => {
    expect(base.amounts).toEqual({
      subtotalMinor: 90_000,
      deliveryMinor: 4_900,
      taxMinor: 0,
      totalMinor: 94_900,
    });
  });

  it('is the same for the same order and is 64 hexadecimal characters', () => {
    const copy = structuredClone(base);
    expect(pricingHashOf(base)).toMatch(/^[0-9a-f]{64}$/);
    expect(pricingHashOf(copy)).toBe(pricingHashOf(base));
  });

  it('does not copy the address book: an address is hashed by what it says, not by its id', () => {
    expect(toOrderAddress(address('a'))).toEqual(toOrderAddress(address('zzz')));
    expect(Object.keys(shipTo)).not.toContain('id');
  });

  it.each([
    [
      'a price',
      { lines: [line({ basePriceMinor: 18_001, seenPriceMinor: 18_001 }), base.lines[1]] },
    ],
    ['a quantity', { lines: [line({ quantity: 3 }), base.lines[1]] }],
    ['a name', { lines: [line({ title: 'Test hinge, new' }), base.lines[1]] }],
    ['a pack', { lines: [line({ packQuantity: 3 }), base.lines[1]] }],
    ['a line taken out', { lines: [line()] }],
    ['the order of the lines', { lines: [base.lines[1], base.lines[0]] }],
    ['the delivery address', { shipTo: { ...shipTo, line1: '13 Test Road' } }],
    ['the billing address', { billTo: { ...shipTo, phone: '9876543211' } }],
    ['the method', { method: { code: 'B', name: 'Carrier A' } }],
    [
      'the delivery charge',
      { amounts: { ...base.amounts, deliveryMinor: 5_000, totalMinor: 95_000 } },
    ],
    ['the buyer', { buyerId: '0193a5b0-0000-7000-8000-00000000000b' }],
    [
      'the buyer has become a business buyer',
      {
        buyingAs: {
          audience: 'business',
          business: { id: '0193a5b0-0000-7000-8000-00000000000c', name: 'Rao Interiors LLP' },
        },
      },
    ],
  ] as const)('is another when %s differs', (_name, change) => {
    expect(pricingHashOf({ ...base, ...change } as typeof base)).not.toBe(pricingHashOf(base));
  });
});
