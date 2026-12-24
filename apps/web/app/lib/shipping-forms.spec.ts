// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fieldErrorsOf } from './form-state';
import {
  advanceSimulatedFormSchema,
  giveUpFormSchema,
  recordTrackingFormSchema,
  sendAgainFormSchema,
  simulateProblemFormSchema,
} from './shipping-forms';

const errorsOf = (
  schema: typeof recordTrackingFormSchema | typeof sendAgainFormSchema,
  input: unknown,
) => {
  const parsed = schema.safeParse(input);
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
};

describe('recordTrackingFormSchema', () => {
  it('takes an event with its boxes left empty', () => {
    expect(
      recordTrackingFormSchema.parse({ kind: 'in_transit', exceptionReason: '', note: ' ' }),
    ).toEqual({ kind: 'in_transit', exceptionReason: null, note: null });
  });

  it('takes an event from a form that offers no problem', () => {
    expect(recordTrackingFormSchema.parse({ kind: 'delivered' })).toEqual({
      kind: 'delivered',
      exceptionReason: null,
      note: null,
    });
  });

  it('takes a problem with its reason and a note', () => {
    expect(
      recordTrackingFormSchema.parse({
        kind: 'exception',
        exceptionReason: 'damaged',
        note: ' Box torn ',
      }),
    ).toEqual({ kind: 'exception', exceptionReason: 'damaged', note: 'Box torn' });
  });

  it('says in plain words what is missing or does not belong', () => {
    expect(errorsOf(recordTrackingFormSchema, { kind: '' })).toEqual({
      kind: 'Choose what the carrier reported',
    });
    expect(errorsOf(recordTrackingFormSchema, { kind: 'booked' })).toHaveProperty('kind');
    expect(errorsOf(recordTrackingFormSchema, { kind: 'exception', exceptionReason: '' })).toEqual({
      exceptionReason: 'Say what the problem is',
    });
    expect(
      errorsOf(recordTrackingFormSchema, { kind: 'delivered', exceptionReason: 'damaged' }),
    ).toEqual({ exceptionReason: 'Only a problem has a reason' });
    expect(
      errorsOf(recordTrackingFormSchema, { kind: 'delivered', note: 'x'.repeat(501) }),
    ).toEqual({ note: 'Use at most 500 characters' });
  });
});

describe('the simulator’s forms', () => {
  it('advance by a step that is not a problem', () => {
    expect(advanceSimulatedFormSchema.safeParse({ kind: 'out_for_delivery' }).success).toBe(true);
    expect(advanceSimulatedFormSchema.safeParse({ kind: 'exception' }).success).toBe(false);
    expect(advanceSimulatedFormSchema.safeParse({ kind: 'booked' }).success).toBe(false);
  });

  it('need to know which problem to simulate', () => {
    expect(simulateProblemFormSchema.safeParse({ exceptionReason: 'damaged' }).success).toBe(true);
    const empty = simulateProblemFormSchema.safeParse({ exceptionReason: '' });
    expect(empty.success ? {} : fieldErrorsOf(empty.error)).toEqual({
      exceptionReason: 'Say what the problem is',
    });
  });
});

describe('a decision about a shipment', () => {
  it('needs a note either way', () => {
    expect(giveUpFormSchema.safeParse({ note: 'no' }).success).toBe(false);
    expect(giveUpFormSchema.parse({ note: 'Came back damaged' })).toEqual({
      note: 'Came back damaged',
    });
    expect(errorsOf(sendAgainFormSchema, { note: '' })).toHaveProperty('note');
  });

  it('keeps the carrier and the reference that are left empty', () => {
    expect(
      sendAgainFormSchema.parse({ note: 'Address put right', carrier: '', trackingRef: '' }),
    ).toEqual({ note: 'Address put right', carrier: null, trackingRef: null });
    expect(
      errorsOf(sendAgainFormSchema, { note: 'Address put right', trackingRef: '<b>' }),
    ).toHaveProperty('trackingRef');
  });
});
