import { describe, expect, it } from 'vitest';
import { INDIAN_STATES, addressInputSchema, pinCodeSchema, stateName } from './addresses.js';
import { AUDIT_ACTIONS, AUDIT_ACTION_LABELS, AUDIT_DEMO_PRODUCT_KEY, demoMark } from './audit.js';
import {
  BUSINESS_STATUSES,
  BUSINESS_STATUS_LABELS,
  BUSINESS_TYPES,
  BUSINESS_TYPE_LABELS,
  businessApplicationSchema,
  businessReviewRequestSchema,
  gstinCheckCharacter,
  isWellFormedGstin,
} from './business.js';

// Two GSTINs that are printed in public guides to the format. Used only to check the check
// character; nothing here says anything about the businesses they belong to.
const PUBLISHED_EXAMPLES = ['27AAPFU0939F1ZV', '29AAGCB7383J1Z4'];

describe('GSTIN', () => {
  it('works out the check character of published examples', () => {
    for (const gstin of PUBLISHED_EXAMPLES) {
      expect(gstinCheckCharacter(gstin.slice(0, 14)), gstin).toBe(gstin.charAt(14));
      expect(isWellFormedGstin(gstin), gstin).toBe(true);
    }
  });

  it('catches a single mistyped character', () => {
    expect(isWellFormedGstin('27AAPFU0939F1ZW')).toBe(false);
    expect(isWellFormedGstin('27AAPFU0938F1ZV')).toBe(false);
  });

  it('rejects text of the wrong shape', () => {
    for (const value of [
      '',
      '27AAPFU0939F1Z',
      '27aapfu0939f1zv',
      'AAAAAAAAAAAAAAA',
      '27AAPFU0939F1ZVX',
    ]) {
      expect(isWellFormedGstin(value), value).toBe(false);
    }
  });
});

describe('businessApplicationSchema', () => {
  const valid = {
    legalName: 'Rao Interiors LLP',
    businessType: 'llp',
    contactPhone: '9876543210',
  };

  it('accepts an application without a GSTIN', () => {
    expect(businessApplicationSchema.parse(valid)).toEqual({
      legalName: 'Rao Interiors LLP',
      tradeName: null,
      businessType: 'llp',
      gstin: null,
      contactPhone: '+919876543210',
    });
    expect(
      businessApplicationSchema.parse({ ...valid, gstin: '', tradeName: '' }).gstin,
    ).toBeNull();
  });

  it('tidies a GSTIN typed in lower case with spaces', () => {
    expect(businessApplicationSchema.parse({ ...valid, gstin: '27 aapfu 0939 f1zv' }).gstin).toBe(
      '27AAPFU0939F1ZV',
    );
  });

  it('refuses a GSTIN with a wrong check character, with a message for the form', () => {
    const result = businessApplicationSchema.safeParse({ ...valid, gstin: '27AAPFU0939F1ZW' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['gstin']);
    expect(result.error?.issues[0]?.message).toBe(
      'Enter the 15-character GSTIN exactly as on the certificate',
    );
  });

  it('cannot carry a status: an applicant never decides their own verification', () => {
    const parsed = businessApplicationSchema.parse({ ...valid, status: 'approved' });
    expect(parsed).not.toHaveProperty('status');
  });
});

describe('labels', () => {
  it('exist for every business status, business type and audit action', () => {
    expect(Object.keys(BUSINESS_STATUS_LABELS).sort()).toEqual([...BUSINESS_STATUSES].sort());
    expect(Object.keys(BUSINESS_TYPE_LABELS).sort()).toEqual([...BUSINESS_TYPES].sort());
    expect(Object.keys(AUDIT_ACTION_LABELS).sort()).toEqual([...AUDIT_ACTIONS].sort());
  });

  it('audit actions are lower-case dotted names, as the database requires', () => {
    for (const action of AUDIT_ACTIONS) {
      expect(action).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
    }
  });
});

describe('the mark of a sample product in an audit entry', () => {
  it('is there for a sample product and absent for a real one', () => {
    expect({ sku: 'DEMO-FF-5001', ...demoMark(true) }).toEqual({
      sku: 'DEMO-FF-5001',
      [AUDIT_DEMO_PRODUCT_KEY]: true,
    });
    expect({ sku: 'FF-5001', ...demoMark(false) }).toEqual({ sku: 'FF-5001' });
  });
});

describe('a review by staff', () => {
  it('needs a note', () => {
    expect(businessReviewRequestSchema.safeParse({ decision: 'approve', note: '' }).success).toBe(
      false,
    );
    expect(
      businessReviewRequestSchema.safeParse({
        decision: 'approve',
        note: 'GST certificate checked',
      }).success,
    ).toBe(true);
    expect(
      businessReviewRequestSchema.safeParse({ decision: 'delete', note: 'not a decision' }).success,
    ).toBe(false);
  });
});

describe('addresses', () => {
  const valid = {
    fullName: 'Asha Rao',
    phone: '9876543210',
    line1: '14 MG Road',
    city: 'Bengaluru',
    state: 'KA',
    pinCode: '560001',
  };

  it('lists 36 states and union territories with unique two-letter codes', () => {
    expect(INDIAN_STATES).toHaveLength(36);
    expect(new Set(INDIAN_STATES.map((state) => state.code)).size).toBe(36);
    for (const state of INDIAN_STATES) expect(state.code).toMatch(/^[A-Z]{2}$/);
    expect(stateName('KA')).toBe('Karnataka');
  });

  it('fills in what an address form leaves out', () => {
    expect(addressInputSchema.parse(valid)).toEqual({
      ...valid,
      phone: '+919876543210',
      label: null,
      line2: null,
      landmark: null,
      isDefaultShipping: false,
      isDefaultBilling: false,
    });
  });

  it('accepts only six-digit PIN codes that do not start with zero', () => {
    expect(pinCodeSchema.safeParse('560001').success).toBe(true);
    for (const value of ['056001', '56001', '5600011', 'ABCDEF']) {
      expect(pinCodeSchema.safeParse(value).success, value).toBe(false);
    }
  });

  it('rejects a state that is not on the list', () => {
    expect(addressInputSchema.safeParse({ ...valid, state: 'XX' }).success).toBe(false);
  });
});
