import { describe, expect, it } from 'vitest';
import {
  MAX_LEAD_TIME_DAYS,
  supplierDecisionRequestSchema,
  supplierItemWriteSchema,
  supplierStatusAfter,
  supplierWriteSchema,
} from './suppliers.js';

describe('supplierStatusAfter', () => {
  it.each([
    ['pending', 'approve', 'approved'],
    ['suspended', 'approve', 'approved'],
    ['approved', 'approve', null],
    ['approved', 'suspend', 'suspended'],
    ['pending', 'suspend', null],
    ['suspended', 'suspend', null],
  ] as const)('from %s, %s leads to %s', (status, decision, after) => {
    expect(supplierStatusAfter(status, decision)).toBe(after);
  });
});

describe('supplierWriteSchema', () => {
  it('needs only a name', () => {
    expect(supplierWriteSchema.parse({ name: ' Fixings Wholesale ' })).toEqual({
      name: 'Fixings Wholesale',
    });
    expect(supplierWriteSchema.safeParse({ name: 'F' }).success).toBe(false);
  });

  it('puts the contact details into their stored form', () => {
    const parsed = supplierWriteSchema.parse({
      name: 'Fixings Wholesale',
      contactName: 'A Contact',
      contactEmail: ' Buyer@Supplier.Example ',
      contactPhone: '98765 43210',
      notes: null,
    });
    expect(parsed.contactEmail).toBe('buyer@supplier.example');
    expect(parsed.contactPhone).toBe('+919876543210');
    expect(parsed.notes).toBeNull();
  });

  it('refuses an email address or a telephone number that is not one', () => {
    const name = 'Fixings Wholesale';
    expect(supplierWriteSchema.safeParse({ name, contactEmail: 'buyer' }).success).toBe(false);
    expect(supplierWriteSchema.safeParse({ name, contactPhone: '12345' }).success).toBe(false);
  });

  it('has no field for a status: a new supplier always waits for approval', () => {
    const parsed = supplierWriteSchema.parse({ name: 'Fixings Wholesale', status: 'approved' });
    expect(parsed).toEqual({ name: 'Fixings Wholesale' });
  });
});

describe('supplierDecisionRequestSchema', () => {
  it('needs a reason', () => {
    expect(
      supplierDecisionRequestSchema.safeParse({ decision: 'approve', reason: 'Papers checked' })
        .success,
    ).toBe(true);
    expect(supplierDecisionRequestSchema.safeParse({ decision: 'approve' }).success).toBe(false);
    expect(
      supplierDecisionRequestSchema.safeParse({ decision: 'reject', reason: 'Papers checked' })
        .success,
    ).toBe(false);
  });
});

describe('supplierItemWriteSchema', () => {
  it('needs a product code and takes the terms when they are known', () => {
    expect(supplierItemWriteSchema.parse({ sku: 'DEMO-BOLT-M8' })).toEqual({ sku: 'DEMO-BOLT-M8' });
    expect(
      supplierItemWriteSchema.safeParse({
        sku: 'DEMO-BOLT-M8',
        supplierSku: 'HB-8-40',
        leadTimeDays: 7,
        costMinor: 12050,
      }).success,
    ).toBe(true);
  });

  it('refuses a cost that is negative or a fraction of a paisa, and a lead time over a year', () => {
    const sku = 'DEMO-BOLT-M8';
    expect(supplierItemWriteSchema.safeParse({ sku, costMinor: -1 }).success).toBe(false);
    expect(supplierItemWriteSchema.safeParse({ sku, costMinor: 10.5 }).success).toBe(false);
    expect(
      supplierItemWriteSchema.safeParse({ sku, leadTimeDays: MAX_LEAD_TIME_DAYS + 1 }).success,
    ).toBe(false);
  });
});
