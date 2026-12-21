import { describe, expect, it } from 'vitest';
import {
  chargeFor,
  deliveryCheckQuerySchema,
  deliveryCheckResponseSchema,
  deliveryMethodCreateSchema,
  deliveryRateSetSchema,
  deliveryZoneSchema,
  parcelFit,
  pincodeSchema,
  pincodesAddSchema,
  pincodeUpdateSchema,
  readPincodes,
} from './delivery.js';

describe('pincodeSchema', () => {
  it.each(['560001', '110001', '999999'])('accepts %s', (pincode) => {
    expect(pincodeSchema.safeParse(pincode).success).toBe(true);
  });

  it.each([
    ['five digits', '56000'],
    ['seven digits', '5600011'],
    ['a leading zero', '060001'],
    ['letters', '56000A'],
    ['a space inside', '560 001'],
    ['a number, not text', 560001],
    ['nothing', ''],
  ])('rejects %s', (_name, pincode) => {
    expect(pincodeSchema.safeParse(pincode).success).toBe(false);
  });
});

describe('deliveryCheckQuerySchema', () => {
  it('needs a PIN code', () => {
    expect(deliveryCheckQuerySchema.parse({ pincode: '560001' })).toEqual({ pincode: '560001' });
    expect(deliveryCheckQuerySchema.safeParse({}).success).toBe(false);
  });

  it('takes the size being looked at and a number of packs, read from the address', () => {
    expect(
      deliveryCheckQuerySchema.parse({ pincode: '560001', sku: 'DEMO-BOLT-M8', quantity: '4' }),
    ).toEqual({ pincode: '560001', sku: 'DEMO-BOLT-M8', quantity: 4 });
    for (const quantity of ['0', '-1', '1.5', 'many']) {
      expect(deliveryCheckQuerySchema.safeParse({ pincode: '560001', quantity }).success).toBe(
        false,
      );
    }
    expect(deliveryCheckQuerySchema.safeParse({ pincode: '560001', sku: 'bolt m8' }).success).toBe(
      false,
    );
  });
});

describe('deliveryCheckResponseSchema', () => {
  const answer = {
    pincode: '560001',
    serviceable: true,
    area: { city: 'Bengaluru', state: 'Karnataka' },
    demo: true,
    methods: [
      {
        code: 'DEMO-PARCEL',
        name: 'Parcel',
        demo: true,
        fits: null,
        charges: [
          {
            fromOrderValue: { amountMinor: 0, currency: 'INR' },
            charge: { amountMinor: 8_000, currency: 'INR' },
          },
        ],
      },
    ],
  };

  it('accepts an answer for a PIN code on the list, and one for a PIN code that is not', () => {
    expect(deliveryCheckResponseSchema.parse(answer)).toEqual(answer);
    const unknown = {
      pincode: '110001',
      serviceable: false,
      area: null,
      demo: false,
      methods: [],
    };
    expect(deliveryCheckResponseSchema.parse(unknown)).toEqual(unknown);
  });

  it('requires the demo marker, so a sample delivery area can never go unlabelled', () => {
    const { demo: _demo, ...unmarked } = answer;
    expect(deliveryCheckResponseSchema.safeParse(unmarked).success).toBe(false);
  });

  it('holds no delivery time: none is configured, so none can be stated', () => {
    const parsed = deliveryCheckResponseSchema.parse({
      ...answer,
      days: 2,
      methods: [{ ...answer.methods[0], days: 2, estimate: 'Tomorrow' }],
    });
    expect(Object.keys(parsed).sort()).toEqual([
      'area',
      'demo',
      'methods',
      'pincode',
      'serviceable',
    ]);
    expect(Object.keys(parsed.methods[0] ?? {}).sort()).toEqual([
      'charges',
      'code',
      'demo',
      'fits',
      'name',
    ]);
  });

  it('refuses a method without a charge: a method is listed only where a charge is set', () => {
    const bare = { ...answer, methods: [{ ...answer.methods[0], charges: [] }] };
    expect(deliveryCheckResponseSchema.safeParse(bare).success).toBe(false);
  });
});

describe('parcelFit', () => {
  const limits = { maxWeightG: 20_000, maxLengthMm: 1_200 };

  it.each([
    ['within both limits', { weightG: 20_000, lengthMm: 1_200 }, limits, 'yes'],
    ['a gram too heavy', { weightG: 20_001, lengthMm: 100 }, limits, 'too_heavy'],
    ['a millimetre too long', { weightG: 100, lengthMm: 1_201 }, limits, 'too_long'],
    ['too heavy and too long', { weightG: 30_000, lengthMm: 3_000 }, limits, 'too_heavy'],
    ['a weight nobody recorded', { weightG: null, lengthMm: 100 }, limits, 'unknown'],
    ['a length nobody recorded', { weightG: 100, lengthMm: null }, limits, 'unknown'],
    ['too long, weight not recorded', { weightG: null, lengthMm: 3_000 }, limits, 'too_long'],
    [
      'nothing recorded, no limits',
      { weightG: null, lengthMm: null },
      { maxWeightG: null, maxLengthMm: null },
      'yes',
    ],
    [
      'a length not recorded, only a weight limit',
      { weightG: 500, lengthMm: null },
      { maxWeightG: 1_000, maxLengthMm: null },
      'yes',
    ],
  ] as const)('answers for %s', (_name, parcel, methodLimits, fit) => {
    expect(parcelFit(parcel, methodLimits)).toBe(fit);
  });
});

describe('chargeFor', () => {
  const steps = [
    { fromOrderValueMinor: 0, chargeMinor: 8_000 },
    { fromOrderValueMinor: 200_000, chargeMinor: 0 },
    { fromOrderValueMinor: 50_000, chargeMinor: 4_000 },
  ];

  it.each([
    [0, 8_000],
    [49_999, 8_000],
    [50_000, 4_000],
    [199_999, 4_000],
    [200_000, 0],
    [900_000, 0],
  ])('an order worth %i paise pays %i', (orderValue, charge) => {
    expect(chargeFor(steps, orderValue)?.chargeMinor).toBe(charge);
  });

  it('has no answer for an order below the lowest step, or where nothing is set', () => {
    expect(chargeFor([{ fromOrderValueMinor: 10_000, chargeMinor: 5_000 }], 9_999)).toBeNull();
    expect(chargeFor([], 10_000)).toBeNull();
  });
});

describe('deliveryZoneSchema', () => {
  it.each(['demo-city', 'south-2', 'blr'])('accepts %s', (zone) => {
    expect(deliveryZoneSchema.safeParse(zone).success).toBe(true);
  });

  it.each(['Demo City', 'demo_city', '-demo', 'demo--city', 'd'])('rejects %s', (zone) => {
    expect(deliveryZoneSchema.safeParse(zone).success).toBe(false);
  });
});

describe('readPincodes', () => {
  it('reads PIN codes however they are separated, each once and in order', () => {
    expect(readPincodes('560001, 560002\n560003;560001  560004')).toEqual({
      pincodes: ['560001', '560002', '560003', '560004'],
      invalid: [],
    });
  });

  it('names what is not a PIN code', () => {
    expect(readPincodes('560001 56002 abc 060001 56002')).toEqual({
      pincodes: ['560001'],
      invalid: ['56002', 'abc', '060001'],
    });
    expect(readPincodes('  ')).toEqual({ pincodes: [], invalid: [] });
  });
});

describe('PIN codes as staff write them', () => {
  const place = { city: 'Bengaluru', state: 'Karnataka', zone: 'bengaluru-city' };

  it('adds up to two hundred of one place at a time, none of them twice', () => {
    expect(pincodesAddSchema.safeParse({ pincodes: ['560001', '560002'], ...place }).success).toBe(
      true,
    );
    expect(pincodesAddSchema.safeParse({ pincodes: [], ...place }).success).toBe(false);
    expect(pincodesAddSchema.safeParse({ pincodes: ['560001', '560001'], ...place }).success).toBe(
      false,
    );
    const many = Array.from({ length: 201 }, (_unused, index) => String(560_001 + index));
    expect(pincodesAddSchema.safeParse({ pincodes: many, ...place }).success).toBe(false);
  });

  it('needs an area for every PIN code, so that a charge can apply to it', () => {
    expect(pincodeUpdateSchema.safeParse({ ...place, active: true }).success).toBe(true);
    expect(pincodeUpdateSchema.safeParse({ ...place, zone: null, active: true }).success).toBe(
      false,
    );
  });
});

describe('delivery methods as staff write them', () => {
  it('takes a code, a name and limits that may be left out', () => {
    expect(deliveryMethodCreateSchema.parse({ code: 'PARCEL', name: 'Parcel' })).toEqual({
      code: 'PARCEL',
      name: 'Parcel',
      sortOrder: 0,
    });
    expect(
      deliveryMethodCreateSchema.safeParse({ code: 'PARCEL', name: 'Parcel', maxWeightG: 0 })
        .success,
    ).toBe(false);
    expect(deliveryMethodCreateSchema.safeParse({ code: 'parcel', name: 'Parcel' }).success).toBe(
      false,
    );
  });

  it('sets a charge in whole paise, zero included, from an order value that defaults to zero', () => {
    expect(deliveryRateSetSchema.parse({ zone: 'demo-city', chargeMinor: 0 })).toEqual({
      zone: 'demo-city',
      minOrderMinor: 0,
      chargeMinor: 0,
    });
    expect(deliveryRateSetSchema.safeParse({ zone: 'demo-city', chargeMinor: -1 }).success).toBe(
      false,
    );
    expect(deliveryRateSetSchema.safeParse({ zone: 'demo-city', chargeMinor: 80.5 }).success).toBe(
      false,
    );
    expect(deliveryRateSetSchema.safeParse({ zone: 'demo-city' }).success).toBe(false);
  });
});
