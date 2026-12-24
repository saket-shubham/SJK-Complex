// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { fieldErrorsOf } from './form-state';
import {
  quoteAcceptFormSchema,
  quoteAcceptTermsFormSchema,
  quoteChangesFormSchema,
  quoteDeclineFormSchema,
  quoteRequestFormSchema,
  requestFieldNames,
  rowsSent,
} from './quote-forms';

// The forms of the quotation pages: what they accept, what they refuse and with which words.

function errorsOf(schema: z.ZodType, form: unknown): Record<string, string> {
  const parsed = schema.safeParse(form);
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

const EMPTY_ROW = (row: number) => ({
  [`sku_${row}`]: '',
  [`description_${row}`]: '',
  [`quantity_${row}`]: '',
  [`note_${row}`]: '',
});

describe('the request form', () => {
  const schema = quoteRequestFormSchema(3);

  it('sends the rows that were filled in, and remembers which row each came from', () => {
    const parsed = schema.parse({
      ...EMPTY_ROW(1),
      sku_2: ' hng-100-ss ',
      description_2: '',
      quantity_2: '40',
      note_2: '',
      sku_3: '',
      description_3: 'Steel bracket, painted',
      quantity_3: '12',
      note_3: 'Black',
      deliveryPincode: '560001',
      note: '  ',
    });
    expect(parsed).toEqual({
      request: {
        deliveryPincode: '560001',
        note: null,
        items: [
          { sku: 'HNG-100-SS', description: null, quantity: 40, note: null },
          { sku: null, description: 'Steel bracket, painted', quantity: 12, note: 'Black' },
        ],
      },
      rows: [2, 3],
    });
  });

  it('has no field for a price: one that is sent goes nowhere', () => {
    const parsed = schema.parse({
      sku_1: 'HNG-100-SS',
      quantity_1: '1',
      unitPriceMinor_1: '1',
      total: '1',
      deliveryPincode: '560001',
    });
    expect(JSON.stringify(parsed)).not.toMatch(/price|total/i);
  });

  it('says everything that is wrong at once, each beside its own box', () => {
    expect(
      errorsOf(schema, {
        sku_1: 'HNG-100-SS',
        description_1: 'A hinge',
        quantity_1: '0',
        sku_2: 'not a code!',
        quantity_2: '2.5',
        note_3: 'x'.repeat(301),
        quantity_3: '1',
        description_3: 'ab',
        deliveryPincode: '012',
        note: 'x'.repeat(1001),
      }),
    ).toEqual({
      quantity_1: 'Enter at least 1',
      description_1: expect.stringMatching(/not both/) as string,
      sku_2: expect.stringMatching(/not a product code/) as string,
      quantity_2: 'Enter a whole number of packs',
      description_3: 'Describe the item in at least 3 characters',
      note_3: 'Use at most 300 characters',
      deliveryPincode: 'Enter a six-digit PIN code, such as 560001',
      note: 'Use at most 1000 characters',
    });
  });

  it('wants at least one item, and an item in a row that has packs', () => {
    expect(errorsOf(schema, { ...EMPTY_ROW(1), deliveryPincode: '560001' })).toEqual({
      sku_1: 'Give at least one item: a product code or a description',
    });
    expect(errorsOf(schema, { quantity_2: '4', deliveryPincode: '560001' })).toEqual({
      sku_2: 'Give a product code, or describe the item',
    });
  });

  it('refuses the same code twice, naming the row that has it', () => {
    expect(
      errorsOf(schema, {
        sku_1: 'HNG-100-SS',
        quantity_1: '1',
        sku_3: 'hng-100-ss',
        quantity_3: '2',
        deliveryPincode: '560001',
      }),
    ).toEqual({ sku_3: 'This code is on item 1 already. Add the packs together there' });
  });

  it('counts the rows of a form that was sent, within the limit', () => {
    expect(rowsSent({})).toBe(1);
    expect(rowsSent({ quantity_1: '', quantity_10: '', note_99: '' })).toBe(10);
    expect(rowsSent({ quantity_999: '' })).toBe(200);
  });

  it('puts the API’s complaint about a line beside the row it was typed in', () => {
    const names = requestFieldNames([2, 5]);
    expect(names['items.0.sku']).toBe('sku_2');
    expect(names['items.1.quantity']).toBe('quantity_5');
    expect(names['items.1']).toBe('sku_5');
    expect(names.items).toBe('');
  });
});

describe('accepting', () => {
  const ADDRESS = '0193e7a0-0000-7000-8000-0000000000aa';
  const FORM = {
    shipTo: ADDRESS,
    billTo: '',
    poReference: ' PO-77 ',
    terms: 'on',
    revisionNo: '2',
    contentHash: 'ab'.repeat(32),
    expectedOutcome: 'order',
    attempt: '0193e7a0-0000-7000-8000-0000000000bb',
  };

  it('names the revision, its hash and what the page said would happen', () => {
    expect(quoteAcceptFormSchema.parse(FORM)).toEqual({
      ...FORM,
      billTo: null,
      poReference: 'PO-77',
      terms: true,
      revisionNo: 2,
    });
  });

  it('wants the tick and an address', () => {
    const { shipTo: _address, terms: _tick, ...rest } = FORM;
    expect(errorsOf(quoteAcceptFormSchema, rest)).toEqual({
      shipTo: 'Choose a delivery address',
      terms: 'Tick the box to accept the terms',
    });
    expect(errorsOf(quoteAcceptTermsFormSchema, { terms: false, poReference: '' })).toEqual({
      terms: 'Tick the box to accept the terms',
    });
  });

  it('refuses hidden fields the page did not make', () => {
    for (const change of [
      { revisionNo: '0' },
      { contentHash: 'abc' },
      { expectedOutcome: 'paid' },
      { attempt: 'short' },
    ]) {
      expect(quoteAcceptFormSchema.safeParse({ ...FORM, ...change }).success).toBe(false);
    }
  });
});

describe('asking for changes and declining', () => {
  it('wants to know what should change', () => {
    expect(errorsOf(quoteChangesFormSchema, { revisionNo: '1', note: ' no ' })).toEqual({
      note: 'Say what should change, in at least 5 characters',
    });
    expect(quoteChangesFormSchema.parse({ revisionNo: '1', note: 'Fewer packs' })).toEqual({
      revisionNo: 1,
      note: 'Fewer packs',
    });
  });

  it('takes a decline without a reason', () => {
    expect(quoteDeclineFormSchema.parse({ revisionNo: '3', reason: '' })).toEqual({
      revisionNo: 3,
      reason: null,
    });
  });
});
