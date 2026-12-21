// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  acceptReturnFormSchema,
  cancelOrderFormSchema,
  refundPaymentFormSchema,
  refundPaymentSentFormSchema,
  rejectReturnFormSchema,
  shipOrderFormSchema,
} from './form-schemas';
import { fieldErrorsOf } from './form-state';

// The forms staff move an order and a return on with: a carrier, a reason, a note. None of
// them has a field for an amount: a refund is what the server works out, never what was typed.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const REASON_MESSAGE = 'Give a reason of at least 5 characters';

function problems(schema: { safeParse: (input: unknown) => unknown }, input: unknown) {
  const parsed = schema.safeParse(input) as
    { success: true } | { success: false; error: Parameters<typeof fieldErrorsOf>[0] };
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

describe('"Hand to the carrier"', () => {
  it('reads the carrier and its reference, trimmed', () => {
    expect(
      shipOrderFormSchema.parse({ carrier: ' Northline Carriers ', trackingRef: ' NL-4471/22 ' }),
    ).toEqual({ carrier: 'Northline Carriers', trackingRef: 'NL-4471/22' });
  });

  it('takes an empty box, or none, as "no reference recorded"', () => {
    expect(shipOrderFormSchema.parse({ carrier: 'Northline', trackingRef: '' })).toEqual({
      carrier: 'Northline',
      trackingRef: null,
    });
    expect(shipOrderFormSchema.parse({ carrier: 'Northline', trackingRef: '   ' })).toEqual({
      carrier: 'Northline',
      trackingRef: null,
    });
    expect(shipOrderFormSchema.parse({ carrier: 'Northline' })).toEqual({
      carrier: 'Northline',
      trackingRef: null,
    });
  });

  it('asks for a carrier of 2 to 80 characters', () => {
    for (const carrier of ['', ' ', 'N']) {
      expect(problems(shipOrderFormSchema, { carrier, trackingRef: '' })).toEqual({
        carrier: 'Name the carrier',
      });
    }
    expect(problems(shipOrderFormSchema, { carrier: 'N'.repeat(81), trackingRef: '' })).toEqual({
      carrier: 'Use at most 80 characters',
    });
    expect(problems(shipOrderFormSchema, { carrier: 'N'.repeat(80), trackingRef: '' })).toEqual({});
  });

  it('refuses a reference with anything but letters, digits, spaces, hyphens and slashes', () => {
    for (const trackingRef of ['<b>1</b>', 'NL#44', 'https://x.example?a=1', 'NL;44']) {
      expect(problems(shipOrderFormSchema, { carrier: 'Northline', trackingRef })).toEqual({
        trackingRef: 'Use letters, digits, spaces, hyphens and slashes only',
      });
    }
    expect(
      problems(shipOrderFormSchema, { carrier: 'Northline', trackingRef: 'A'.repeat(81) }),
    ).toEqual({ trackingRef: 'Use at most 80 characters' });
  });

  it('reads nothing but the carrier and the reference: a status or an amount is dropped', () => {
    expect(
      shipOrderFormSchema.parse({
        carrier: 'Northline',
        trackingRef: '',
        status: 'delivered',
        amountMinor: '1',
      }),
    ).toEqual({ carrier: 'Northline', trackingRef: null });
  });
});

describe('the forms that take a reason', () => {
  const FORMS = [
    ['"Cancel the order"', cancelOrderFormSchema],
    ['"Refund this payment"', refundPaymentFormSchema],
    ['"Refuse" a return', rejectReturnFormSchema],
  ] as const;

  it.each(FORMS)('%s reads the reason, trimmed', (_name, schema) => {
    expect(schema.parse({ reason: '  Damaged in the warehouse  ' })).toEqual({
      reason: 'Damaged in the warehouse',
    });
  });

  it.each(FORMS)('%s asks for a reason of 5 to 500 characters', (_name, schema) => {
    for (const reason of ['', '    ', 'four']) {
      expect(problems(schema, { reason })).toEqual({ reason: REASON_MESSAGE });
    }
    expect(problems(schema, { reason: 'r'.repeat(501) })).toEqual({
      reason: 'Use at most 500 characters',
    });
    expect(problems(schema, { reason: 'r'.repeat(500) })).toEqual({});
  });

  it.each(FORMS)('%s has no field for an amount', (_name, schema) => {
    expect(
      schema.parse({ reason: 'Paid twice by mistake', amount: '1', amountMinor: '100' }),
    ).toEqual({ reason: 'Paid twice by mistake' });
  });
});

describe('"Refund this payment", as the action reads it', () => {
  it('reads the payment the hidden field names, beside the reason', () => {
    expect(
      refundPaymentSentFormSchema.parse({ paymentId: ID, reason: 'Paid twice by mistake' }),
    ).toEqual({ paymentId: ID, reason: 'Paid twice by mistake' });
  });

  it('refuses a form whose hidden field is missing or is not a reference', () => {
    for (const paymentId of [undefined, '', '42', '../orders', `${ID}/refund`]) {
      expect(
        Object.keys(
          problems(refundPaymentSentFormSchema, { paymentId, reason: 'Paid twice by mistake' }),
        ),
      ).toEqual(['paymentId']);
    }
  });

  it('names no amount: what remains of the payment is the server’s to work out', () => {
    expect(Object.keys(refundPaymentSentFormSchema.shape).sort()).toEqual(['paymentId', 'reason']);
    expect(Object.keys(refundPaymentFormSchema.shape)).toEqual(['reason']);
  });
});

describe('"Accept" a return', () => {
  it('reads the note for the buyer, trimmed', () => {
    expect(acceptReturnFormSchema.parse({ note: '  Use the box it came in.  ' })).toEqual({
      note: 'Use the box it came in.',
    });
  });

  it('takes an empty box, or none, as "no note"', () => {
    expect(acceptReturnFormSchema.parse({ note: '' })).toEqual({ note: null });
    expect(acceptReturnFormSchema.parse({ note: '   ' })).toEqual({ note: null });
    expect(acceptReturnFormSchema.parse({})).toEqual({ note: null });
  });

  it('holds the note to 500 characters', () => {
    expect(problems(acceptReturnFormSchema, { note: 'n'.repeat(501) })).toEqual({
      note: 'Use at most 500 characters',
    });
    expect(problems(acceptReturnFormSchema, { note: 'n'.repeat(500) })).toEqual({});
  });
});
