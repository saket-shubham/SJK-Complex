import { describe, expect, it } from 'vitest';
import { fieldErrorsOf } from './form-state';
import {
  additionsOf,
  additionsTitle,
  failureText,
  isKeepIntent,
  KEEP_INTENTS,
  listLineAddFormSchema,
  listNameFormSchema,
  productListAddFormSchema,
  productListFormSchema,
  wishlistMoveFormSchema,
  wishlistSaveFormSchema,
} from './saved-forms';

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const EMPTY = { lines: [], added: 0, notAdded: 0, cartLines: 0 };

function problems(
  schema: { safeParse: (input: unknown) => { success: boolean; error?: unknown } },
  input: unknown,
) {
  const parsed = schema.safeParse(input);
  return parsed.success ? {} : fieldErrorsOf(parsed.error as Parameters<typeof fieldErrorsOf>[0]);
}

describe('a line typed onto a purchase list', () => {
  it('reads a code typed in small letters and the packs as a number', () => {
    expect(listLineAddFormSchema.parse({ sku: ' demo-ff-5001 ', quantity: '3' })).toEqual({
      sku: 'DEMO-FF-5001',
      quantity: 3,
    });
  });

  it('says in words what a product code looks like', () => {
    for (const sku of ['', 'x', 'two words', 'A--B']) {
      expect(problems(listLineAddFormSchema, { sku, quantity: '1' }).sku, sku).toMatch(
        /^Enter a product code/,
      );
    }
  });

  it('refuses a quantity that is not a whole number of packs', () => {
    expect(problems(listLineAddFormSchema, { sku: 'DEMO-1', quantity: '0' })).toHaveProperty(
      'quantity',
    );
  });
});

describe('the name of a list', () => {
  it('is trimmed, and is needed', () => {
    expect(listNameFormSchema.parse({ name: ' Site A ' })).toEqual({ name: 'Site A' });
    expect(problems(listNameFormSchema, { name: '  ' })).toEqual({
      name: 'Enter a name for the list',
    });
    expect(problems(listNameFormSchema, { name: 'x'.repeat(81) })).toHaveProperty('name');
  });
});

describe('the forms of a product page and the wish list', () => {
  it('drop anything that looks like a price', () => {
    const sent = { list: ID, id: ID, sku: 'DEMO-1', quantity: '2', price: '1', total: '1' };
    expect(productListAddFormSchema.parse(sent)).toEqual({ list: ID, sku: 'DEMO-1', quantity: 2 });
    expect(wishlistMoveFormSchema.parse(sent)).toEqual({ id: ID, sku: 'DEMO-1', quantity: 2 });
    expect(wishlistSaveFormSchema.parse(sent)).toEqual({ sku: 'DEMO-1' });
  });

  it('save a product without a size too', () => {
    expect(wishlistSaveFormSchema.parse({})).toEqual({});
  });

  it('ask for a list to be chosen', () => {
    expect(problems(productListFormSchema, { list: '', quantity: '1' })).toEqual({
      list: 'Choose a list',
    });
  });

  it('are told from the page’s other forms by their names', () => {
    for (const intent of Object.values(KEEP_INTENTS)) expect(isKeepIntent(intent)).toBe(true);
    expect(isKeepIntent(undefined)).toBe(false);
    expect(isKeepIntent('cancel')).toBe(false);
  });
});

describe('what happened to lines put into the cart', () => {
  it('is told in the counts the server gave', () => {
    const title = (added: number, notAdded: number) =>
      additionsTitle({ ...EMPTY, added, notAdded });
    expect(title(1, 0)).toBe('1 line was added to your cart');
    expect(title(3, 0)).toBe('3 lines were added to your cart');
    expect(title(2, 1)).toBe('2 lines were added to your cart and 1 line was not');
    expect(title(1, 2)).toBe('1 line was added to your cart and 2 lines were not');
    expect(title(0, 2)).toBe('Nothing was added to your cart');
  });

  it('is found only in an answer that carries it', () => {
    const accepted = { ok: true as const, intent: 'to-cart', message: 'x' };
    expect(additionsOf({ ...accepted, additions: EMPTY })).toBe(EMPTY);
    expect(additionsOf(accepted)).toBeUndefined();
    expect(additionsOf(undefined)).toBeUndefined();
  });
});

describe('failureText', () => {
  const failed = { ok: false as const, intent: 'move', message: undefined, fields: {}, values: {} };

  it('gives the message, or else the first field’s, or else says that it did not work', () => {
    expect(failureText({ ...failed, message: 'No.', fields: { sku: 'Gone.' } })).toBe('No.');
    expect(failureText({ ...failed, fields: { sku: 'Gone.' } })).toBe('Gone.');
    expect(failureText(failed)).toBe('That did not work');
  });
});
