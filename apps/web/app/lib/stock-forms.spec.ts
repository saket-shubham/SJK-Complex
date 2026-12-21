// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  deliveryMethodFormSchema,
  deliveryMethodNewFormSchema,
  deliveryRateFormSchema,
  pincodeFormSchema,
  pincodesAddFormSchema,
  stockAdjustFormSchema,
  stockThresholdFormSchema,
  stockTrackFormSchema,
  supplierDecisionFormSchema,
  supplierFormSchema,
  supplierItemFormSchema,
  supplierItemTermsFormSchema,
  warehouseFormSchema,
  warehouseNewFormSchema,
} from './form-schemas';
import { fieldErrorsOf } from './form-state';

// The forms of the stock, supplier and delivery pages: what a member of staff types, read
// into what the API takes. The API checks everything again; these are the messages a person
// sees before the form is sent.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';

function problems(schema: { safeParse: (input: unknown) => unknown }, input: unknown) {
  const parsed = schema.safeParse(input) as
    { success: true } | { success: false; error: Parameters<typeof fieldErrorsOf>[0] };
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

describe('stock forms', () => {
  const TRACK = {
    sku: ' hng-100-ss ',
    warehouseId: ID,
    openingQuantity: '40',
    lowStockThreshold: '0',
  };

  it('reads a new stock record: the code in capitals and the packs as numbers', () => {
    expect(stockTrackFormSchema.parse(TRACK)).toEqual({
      sku: 'HNG-100-SS',
      warehouseId: ID,
      openingQuantity: 40,
      lowStockThreshold: 0,
    });
  });

  it('asks for a warehouse and for whole numbers of packs', () => {
    expect(problems(stockTrackFormSchema, { ...TRACK, warehouseId: '' })).toEqual({
      warehouseId: 'Choose a warehouse',
    });
    for (const openingQuantity of ['-1', '1.5', 'ten', '1000001', '']) {
      expect(problems(stockTrackFormSchema, { ...TRACK, openingQuantity })).toEqual({
        openingQuantity: 'Enter a whole number from 0 to 1000000',
      });
    }
  });

  const ADJUST = { kind: 'add', quantity: '12', reason: 'received', note: ' Delivery note 418 ' };

  it('reads an adjustment', () => {
    expect(stockAdjustFormSchema.parse(ADJUST)).toEqual({
      kind: 'add',
      quantity: 12,
      reason: 'received',
      note: 'Delivery note 418',
    });
  });

  it('takes zero only as a counted number', () => {
    expect(problems(stockAdjustFormSchema, { ...ADJUST, quantity: '0' })).toEqual({
      quantity: 'Enter how many packs, at least 1',
    });
    expect(problems(stockAdjustFormSchema, { ...ADJUST, kind: 'remove', quantity: '0' })).toEqual({
      quantity: 'Enter how many packs, at least 1',
    });
    expect(
      stockAdjustFormSchema.parse({
        ...ADJUST,
        kind: 'set',
        reason: 'count_correction',
        quantity: '0',
      }).quantity,
    ).toBe(0);
  });

  it('asks what happened, and accepts only the reasons staff may give', () => {
    expect(problems(stockAdjustFormSchema, { ...ADJUST, note: ' no ' })).toEqual({
      note: 'Say what happened, in at least 5 characters',
    });
    // "Sold" and "held back" are the system's own reasons: no form may claim them.
    for (const reason of ['sale', 'reservation_made', 'opening']) {
      expect(Object.keys(problems(stockAdjustFormSchema, { ...ADJUST, reason }))).toEqual([
        'reason',
      ]);
    }
  });

  it('reads a low-stock level', () => {
    expect(stockThresholdFormSchema.parse({ lowStockThreshold: ' 10 ' })).toEqual({
      lowStockThreshold: 10,
    });
    expect(Object.keys(problems(stockThresholdFormSchema, { lowStockThreshold: '-1' }))).toEqual([
      'lowStockThreshold',
    ]);
  });

  it('reads a warehouse, with its code in capitals', () => {
    expect(
      warehouseNewFormSchema.parse({ code: ' blr-2 ', name: ' Peenya store ', pincode: '560058' }),
    ).toEqual({ code: 'BLR-2', name: 'Peenya store', pincode: '560058' });
    expect(
      Object.keys(
        problems(warehouseNewFormSchema, { code: 'BLR 2', name: 'P', pincode: '56005' }),
      ).sort(),
    ).toEqual(['code', 'name', 'pincode']);
    expect(
      warehouseFormSchema.parse({ name: 'Peenya store', pincode: '560058', status: 'inactive' })
        .status,
    ).toBe('inactive');
  });
});

describe('supplier forms', () => {
  it('reads a supplier, with every box left empty as "none"', () => {
    expect(
      supplierFormSchema.parse({
        name: ' Kaveri Fasteners ',
        contactName: '',
        contactEmail: ' ',
        contactPhone: '',
        notes: '',
      }),
    ).toEqual({
      name: 'Kaveri Fasteners',
      contactName: null,
      contactEmail: null,
      contactPhone: null,
      notes: null,
    });
  });

  it('reads the contact as the API stores it', () => {
    const read = supplierFormSchema.parse({
      name: 'Kaveri Fasteners',
      contactName: 'A. Buyer',
      contactEmail: 'Orders@Example.com',
      contactPhone: '98765 43210',
      notes: 'Bolts and anchors.',
    });
    expect(read.contactEmail).toBe('orders@example.com');
    expect(read.contactPhone).toBe('+919876543210');
  });

  it('refuses a contact that is not an email address or a mobile number', () => {
    expect(
      Object.keys(
        problems(supplierFormSchema, {
          name: 'Kaveri Fasteners',
          contactEmail: 'orders',
          contactPhone: '12345',
        }),
      ).sort(),
    ).toEqual(['contactEmail', 'contactPhone']);
  });

  it('takes a decision only with a reason', () => {
    expect(problems(supplierDecisionFormSchema, { decision: 'approve', reason: 'ok' })).toEqual({
      reason: 'Give a reason of at least 5 characters',
    });
    expect(
      Object.keys(
        problems(supplierDecisionFormSchema, { decision: 'reject', reason: 'Checked the firm' }),
      ),
    ).toEqual(['decision']);
    expect(
      supplierDecisionFormSchema.parse({ decision: 'suspend', reason: ' Late three times ' }),
    ).toEqual({ decision: 'suspend', reason: 'Late three times' });
  });

  it('reads the terms of a supplied size: the cost in paise, empty boxes as "none"', () => {
    expect(
      supplierItemFormSchema.parse({
        sku: 'hng-100-ss',
        supplierSku: ' KF-88 ',
        leadTimeDays: '7',
        cost: '180.50',
      }),
    ).toEqual({ sku: 'HNG-100-SS', supplierSku: 'KF-88', leadTimeDays: 7, cost: 18_050 });
    expect(
      supplierItemFormSchema.parse({
        sku: 'HNG-100-SS',
        supplierSku: '',
        leadTimeDays: '',
        cost: '',
      }),
    ).toEqual({ sku: 'HNG-100-SS', supplierSku: null, leadTimeDays: null, cost: null });
    expect(
      Object.keys(
        problems(supplierItemFormSchema, { sku: 'HNG-100-SS', leadTimeDays: '366', cost: '₹180' }),
      ).sort(),
    ).toEqual(['cost', 'leadTimeDays']);
  });
});

describe("the terms of a size that is on a supplier's record already", () => {
  it('are checked in the browser without the code, which is not a field of that form', () => {
    expect(
      supplierItemTermsFormSchema.parse({ supplierSku: 'KF-88', leadTimeDays: '', cost: '99' }),
    ).toEqual({ supplierSku: 'KF-88', leadTimeDays: null, cost: 9900 });
    expect(Object.keys(problems(supplierItemTermsFormSchema, { cost: 'ninety' }))).toEqual([
      'cost',
    ]);
  });
});

describe('delivery forms', () => {
  const PLACE = { city: ' Bengaluru ', state: 'Karnataka', zone: ' Bengaluru-City ' };

  it('reads PIN codes typed or pasted in any of the usual ways, each once', () => {
    expect(
      pincodesAddFormSchema.parse({ ...PLACE, pincodes: '560001, 560002\n560003;560001  ' }),
    ).toEqual({
      pincodes: ['560001', '560002', '560003'],
      city: 'Bengaluru',
      state: 'Karnataka',
      zone: 'bengaluru-city',
    });
  });

  it('names what is not a PIN code', () => {
    expect(problems(pincodesAddFormSchema, { ...PLACE, pincodes: '560001 56001 abc' })).toEqual({
      pincodes: 'Not a six-digit PIN code: 56001, abc',
    });
    expect(problems(pincodesAddFormSchema, { ...PLACE, pincodes: ' \n ' })).toEqual({
      pincodes: 'Enter at least one PIN code',
    });
  });

  it('takes at most 200 PIN codes at a time', () => {
    const many = Array.from({ length: 201 }, (_, index) => String(560_001 + index)).join(' ');
    expect(problems(pincodesAddFormSchema, { ...PLACE, pincodes: many })).toEqual({
      pincodes: 'Add at most 200 PIN codes at a time',
    });
  });

  it('refuses an area that is not small letters, digits and hyphens', () => {
    expect(
      Object.keys(
        problems(pincodesAddFormSchema, { ...PLACE, zone: 'North zone', pincodes: '560001' }),
      ),
    ).toEqual(['zone']);
  });

  it('reads a PIN code that is switched off as switched off', () => {
    expect(pincodeFormSchema.parse({ ...PLACE })).toEqual({
      city: 'Bengaluru',
      state: 'Karnataka',
      zone: 'bengaluru-city',
      active: false,
    });
    expect(pincodeFormSchema.parse({ ...PLACE, active: 'on' }).active).toBe(true);
  });

  const METHOD = {
    name: ' Parcel carrier ',
    maxWeightG: '20',
    maxLengthMm: '1200',
    sortOrder: '10',
  };

  it('reads a weight limit typed in kilograms into grams', () => {
    expect(deliveryMethodNewFormSchema.parse({ ...METHOD, code: ' parcel ' })).toEqual({
      code: 'PARCEL',
      name: 'Parcel carrier',
      maxWeightG: 20_000,
      maxLengthMm: 1200,
      sortOrder: 10,
    });
    const weightOf = (maxWeightG: string) =>
      deliveryMethodFormSchema.parse({ ...METHOD, status: 'active', maxWeightG }).maxWeightG;
    expect(weightOf('2.5')).toBe(2500);
    expect(weightOf('0.25')).toBe(250);
    expect(weightOf('10000')).toBe(10_000_000);
  });

  it('reads a limit left empty as no limit', () => {
    expect(
      deliveryMethodFormSchema.parse({
        ...METHOD,
        status: 'inactive',
        maxWeightG: '',
        maxLengthMm: ' ',
      }),
    ).toEqual({
      name: 'Parcel carrier',
      maxWeightG: null,
      maxLengthMm: null,
      sortOrder: 10,
      status: 'inactive',
    });
  });

  it.each(['0', '2.5555', '20 kg', '-1', '10001'])('refuses "%s" as a weight limit', (text) => {
    expect(
      problems(deliveryMethodFormSchema, { ...METHOD, status: 'active', maxWeightG: text }),
    ).toEqual({ maxWeightG: 'Enter a weight in kilograms, such as 20 or 2.5' });
  });

  it('reads a charge typed in rupees into paise, and zero as a deliberate "no charge"', () => {
    expect(
      deliveryRateFormSchema.parse({ zone: 'bengaluru-city', minOrder: '2000', charge: '40.50' }),
    ).toEqual({ zone: 'bengaluru-city', minOrder: 200_000, charge: 4050 });
    expect(
      deliveryRateFormSchema.parse({ zone: 'bengaluru-city', minOrder: '0', charge: '0' }),
    ).toEqual({ zone: 'bengaluru-city', minOrder: 0, charge: 0 });
  });

  it('refuses a charge with no area, no amount or an amount above one lakh rupees', () => {
    expect(
      Object.keys(problems(deliveryRateFormSchema, { zone: '', minOrder: '0', charge: '' })).sort(),
    ).toEqual(['charge', 'zone']);
    expect(
      problems(deliveryRateFormSchema, {
        zone: 'bengaluru-city',
        minOrder: '0',
        charge: '100000.01',
      }),
    ).toEqual({ charge: 'This is more than the store accepts as a delivery charge' });
  });
});
