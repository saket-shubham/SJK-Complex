import { describe, expect, it } from 'vitest';
import { basketFit, basketParcel } from './basket.js';

const NO_LIMITS = { maxWeightG: null, maxLengthMm: null };

describe('basketParcel', () => {
  it('weighs all the packs together and takes the longest pack', () => {
    expect(
      basketParcel([
        { quantity: 3, weightG: 400, lengthMm: 300 },
        { quantity: 2, weightG: 150, lengthMm: 1_200 },
      ]),
    ).toEqual({
      knownWeightG: 1_500,
      weightComplete: true,
      knownLengthMm: 1_200,
      lengthComplete: true,
    });
  });

  it('keeps what is not recorded apart from what is', () => {
    expect(
      basketParcel([
        { quantity: 3, weightG: 400, lengthMm: null },
        { quantity: 2, weightG: null, lengthMm: 500 },
      ]),
    ).toEqual({
      knownWeightG: 1_200,
      weightComplete: false,
      knownLengthMm: 500,
      lengthComplete: false,
    });
    expect(basketParcel([])).toEqual({
      knownWeightG: 0,
      weightComplete: true,
      knownLengthMm: 0,
      lengthComplete: true,
    });
  });
});

describe('basketFit', () => {
  const whole = basketParcel([{ quantity: 4, weightG: 500, lengthMm: 900 }]);
  const partial = basketParcel([
    { quantity: 4, weightG: 500, lengthMm: 900 },
    { quantity: 1, weightG: null, lengthMm: null },
  ]);

  it('fits a method without limits whatever is recorded', () => {
    expect(basketFit(whole, NO_LIMITS)).toBe('yes');
    expect(basketFit(partial, NO_LIMITS)).toBe('yes');
  });

  it('compares the whole weight and the longest pack with the limits', () => {
    expect(basketFit(whole, { maxWeightG: 2_000, maxLengthMm: 900 })).toBe('yes');
    expect(basketFit(whole, { maxWeightG: 1_999, maxLengthMm: null })).toBe('too_heavy');
    expect(basketFit(whole, { maxWeightG: null, maxLengthMm: 899 })).toBe('too_long');
  });

  it('cannot tell when something a limit needs is not recorded', () => {
    expect(basketFit(partial, { maxWeightG: 5_000, maxLengthMm: null })).toBe('unknown');
    expect(basketFit(partial, { maxWeightG: null, maxLengthMm: 2_000 })).toBe('unknown');
  });

  it('is too heavy or too long by what is known, even when something else is not recorded', () => {
    expect(basketFit(partial, { maxWeightG: 1_500, maxLengthMm: null })).toBe('too_heavy');
    expect(basketFit(partial, { maxWeightG: null, maxLengthMm: 600 })).toBe('too_long');
  });
});
