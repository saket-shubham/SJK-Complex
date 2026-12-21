// @vitest-environment node
import { MAX_LINE_QUANTITY } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  cartAddFormSchema,
  cartLineFormSchema,
  cartLineRefFormSchema,
  cartQuantityFormSchema,
  checkoutBillToFormSchema,
  checkoutChoicesFormSchema,
  placeOrderFormSchema,
  placeOrderTermsFormSchema,
} from './form-schemas';
import { fieldErrorsOf } from './form-state';

// The forms of the cart and the checkout. They send a product code, a quantity and choices,
// and nothing that is an amount: no schema here has a field for a price or a total.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const OTHER_ID = '0193e7a0-0000-7000-8000-0000000000bb';
const HASH = 'a'.repeat(64);
const ATTEMPT = '0d0f8a5e-58b4-4d5e-9a57-3c0b3f6f2c11';
const QUANTITY_MESSAGE = `Enter a whole number from 1 to ${MAX_LINE_QUANTITY}`;

function problems(schema: { safeParse: (input: unknown) => unknown }, input: unknown) {
  const parsed = schema.safeParse(input) as
    { success: true } | { success: false; error: Parameters<typeof fieldErrorsOf>[0] };
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

describe('the quantity box', () => {
  it('reads a whole number of packs', () => {
    expect(cartQuantityFormSchema.parse({ quantity: ' 12 ' })).toEqual({ quantity: 12 });
    expect(cartQuantityFormSchema.parse({ quantity: String(MAX_LINE_QUANTITY) })).toEqual({
      quantity: MAX_LINE_QUANTITY,
    });
  });

  it('refuses nothing, zero, a fraction, a negative number, words and too many', () => {
    for (const quantity of ['', '0', '1.5', '-2', 'ten', '1e3', String(MAX_LINE_QUANTITY + 1)]) {
      expect(problems(cartQuantityFormSchema, { quantity }), quantity).toEqual({
        quantity: QUANTITY_MESSAGE,
      });
    }
  });

  it('leaves the size’s own minimum and step to the API, which knows them now', () => {
    expect(problems(cartQuantityFormSchema, { quantity: '1' })).toEqual({});
  });
});

describe('"Add to cart"', () => {
  it('reads the product code as the page sent it and the packs as a number', () => {
    expect(cartAddFormSchema.parse({ sku: 'DEMO-FF-5001', quantity: '5' })).toEqual({
      sku: 'DEMO-FF-5001',
      quantity: 5,
    });
  });

  it('refuses a code that is not one', () => {
    expect(Object.keys(problems(cartAddFormSchema, { sku: 'a b', quantity: '5' }))).toEqual([
      'sku',
    ]);
    expect(Object.keys(problems(cartAddFormSchema, { quantity: '5' }))).toEqual(['sku']);
  });

  it('keeps nothing else that a form might send, such as a price', () => {
    expect(
      cartAddFormSchema.parse({ sku: 'DEMO-FF-5001', quantity: '5', price: '1', unitPrice: '1' }),
    ).toEqual({ sku: 'DEMO-FF-5001', quantity: 5 });
  });
});

describe('a cart line', () => {
  it('is named by its reference', () => {
    expect(cartLineFormSchema.parse({ id: ID, quantity: '3' })).toEqual({ id: ID, quantity: 3 });
    expect(cartLineRefFormSchema.parse({ id: ID })).toEqual({ id: ID });
  });

  it('refuses a reference that is not one, so that it never reaches an address', () => {
    for (const id of ['', '12', '../items', `${ID}/x`]) {
      expect(Object.keys(problems(cartLineFormSchema, { id, quantity: '3' }))).toEqual(['id']);
      expect(Object.keys(problems(cartLineRefFormSchema, { id }))).toEqual(['id']);
    }
  });
});

describe('the choices of the checkout', () => {
  it('reads an address, another for the bill and a method', () => {
    expect(
      checkoutChoicesFormSchema.parse({ shipTo: ID, billTo: OTHER_ID, method: ' PARCEL ' }),
    ).toEqual({ shipTo: ID, billTo: OTHER_ID, method: 'PARCEL' });
  });

  it('reads "the delivery address" for the bill, and no method, as none', () => {
    expect(checkoutChoicesFormSchema.parse({ shipTo: ID, billTo: '' })).toEqual({
      shipTo: ID,
      billTo: null,
      method: null,
    });
  });

  it('asks for the address to deliver to when none is chosen', () => {
    expect(problems(checkoutChoicesFormSchema, { billTo: '', method: 'PARCEL' })).toEqual({
      shipTo: 'Choose the address to deliver to',
    });
    expect(problems(checkoutChoicesFormSchema, { shipTo: 'home', billTo: '' })).toEqual({
      shipTo: 'Choose the address to deliver to',
    });
  });

  it('refuses a billing choice that is not an address of the list', () => {
    expect(problems(checkoutChoicesFormSchema, { shipTo: ID, billTo: 'office' })).toEqual({
      billTo: 'Choose an address from the list',
    });
  });

  it('lets the browser check the one list it knows', () => {
    expect(problems(checkoutBillToFormSchema, { billTo: '' })).toEqual({});
    expect(problems(checkoutBillToFormSchema, { billTo: OTHER_ID })).toEqual({});
    expect(problems(checkoutBillToFormSchema, { billTo: 'office' })).toEqual({
      billTo: 'Choose an address from the list',
    });
  });
});

describe('"Place order"', () => {
  const FORM = { terms: 'on', pricingHash: HASH, attempt: ATTEMPT };

  it('reads the tick, the hash of the order that was shown and the name of the attempt', () => {
    expect(placeOrderFormSchema.parse(FORM)).toEqual({
      terms: true,
      pricingHash: HASH,
      attempt: ATTEMPT,
    });
  });

  it('asks for the tick: an empty box sends nothing at all', () => {
    const { terms: _terms, ...unticked } = FORM;
    expect(problems(placeOrderFormSchema, unticked)).toEqual({
      terms: 'Tick the box to accept the terms',
    });
    expect(problems(placeOrderTermsFormSchema, { terms: false })).toEqual({
      terms: 'Tick the box to accept the terms',
    });
    expect(problems(placeOrderTermsFormSchema, { terms: true })).toEqual({});
  });

  it('refuses a hash or an attempt that the page did not make', () => {
    expect(Object.keys(problems(placeOrderFormSchema, { ...FORM, pricingHash: 'abc' }))).toEqual([
      'pricingHash',
    ]);
    expect(Object.keys(problems(placeOrderFormSchema, { ...FORM, attempt: 'short' }))).toEqual([
      'attempt',
    ]);
    expect(
      Object.keys(problems(placeOrderFormSchema, { ...FORM, attempt: 'has spaces in it!!' })),
    ).toEqual(['attempt']);
  });

  it('has no field for an amount: a total sent by a form is not read', () => {
    expect(placeOrderFormSchema.parse({ ...FORM, total: '1', totalMinor: '1' })).toEqual({
      terms: true,
      pricingHash: HASH,
      attempt: ATTEMPT,
    });
  });
});
