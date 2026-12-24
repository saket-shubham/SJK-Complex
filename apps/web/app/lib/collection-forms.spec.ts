import { describe, expect, it } from 'vitest';
import {
  collectionAddFormSchema,
  collectionFormSchema,
  collectionMoveFormSchema,
  collectionNewFormSchema,
  collectionVisibilityFormSchema,
  moved,
} from './collection-forms';
import { fieldErrorsOf } from './form-state';

const A = '0193e7a0-0000-7000-8000-0000000000aa';
const B = '0193e7a0-0000-7000-8000-0000000000bb';
const C = '0193e7a0-0000-7000-8000-0000000000cc';

const WORDING = {
  title: ' Fit an internal door ',
  summary: 'Hinges, a latch and the screws that go with them.',
  sortOrder: '20',
};

function errorsOf(schema: typeof collectionFormSchema, input: unknown) {
  const parsed = schema.safeParse(input);
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

describe('the wording of a collection', () => {
  it('is trimmed and its position read as a number', () => {
    expect(collectionFormSchema.parse(WORDING)).toEqual({
      ...WORDING,
      title: 'Fit an internal door',
      sortOrder: 20,
    });
  });

  it('says what is wrong beside each field', () => {
    expect(
      errorsOf(collectionFormSchema, { title: '', summary: 'Short', sortOrder: '1000' }),
    ).toEqual({
      title: 'Enter a title',
      summary: 'Say in a sentence what the products are for',
      sortOrder: 'Enter a whole number from 0 to 999',
    });
  });

  it('reads the tick box of sample data from a posted form and from the browser', () => {
    expect(collectionNewFormSchema.parse(WORDING).demo).toBe(false);
    expect(collectionNewFormSchema.parse({ ...WORDING, demo: 'on' }).demo).toBe(true);
    expect(collectionNewFormSchema.parse({ ...WORDING, demo: true }).demo).toBe(true);
  });
});

describe('the other forms of a collection', () => {
  it('take a product code in capitals or not, and explain one that is not a code', () => {
    expect(collectionAddFormSchema.parse({ sku: ' hng-100-ss ' })).toEqual({ sku: 'HNG-100-SS' });
    for (const [sku, message] of [
      ['', 'Enter a product code'],
      ['hinge 100', /as it is written in the catalogue/],
    ] as const) {
      const parsed = collectionAddFormSchema.safeParse({ sku });
      expect(parsed.success).toBe(false);
      if (!parsed.success) expect(fieldErrorsOf(parsed.error).sku).toMatch(message);
    }
  });

  it('need a reason to show or hide it', () => {
    const parsed = collectionVisibilityFormSchema.safeParse({ status: 'shown', reason: 'ok' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrorsOf(parsed.error)).toEqual({
        reason: 'Give a reason of at least 5 characters',
      });
    }
    expect(
      collectionVisibilityFormSchema.safeParse({ status: 'gone', reason: 'A reason' }).success,
    ).toBe(false);
  });

  it('read the order a button carries, and nothing that is not one', () => {
    expect(collectionMoveFormSchema.parse({ productId: A, order: `${A},${B}` }).order).toEqual([
      A,
      B,
    ]);
    for (const order of ['', 'x,y', `${A},`]) {
      expect(collectionMoveFormSchema.safeParse({ productId: A, order }).success).toBe(false);
    }
  });
});

describe('moved', () => {
  it('swaps a product with its neighbour', () => {
    expect(moved([A, B, C], B, 'up')).toEqual([B, A, C]);
    expect(moved([A, B, C], B, 'down')).toEqual([A, C, B]);
  });

  it('is nothing past either end, or for a product that is not there', () => {
    expect(moved([A, B], A, 'up')).toBeNull();
    expect(moved([A, B], B, 'down')).toBeNull();
    expect(moved([A, B], C, 'up')).toBeNull();
    expect(moved([A, B], C, 'down')).toBeNull();
  });
});
