// @vitest-environment node
import { returnRequestSchema, SIMULATOR_OUTCOMES } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import { returnFormSchema, returnQuantityField, simulatorOutcomeFormSchema } from './form-schemas';
import { fieldErrorsOf } from './form-state';

// The forms a buyer sends after an order is placed. Like the cart's, none has a field for an
// amount: a return names lines and packs, and the simulator's buttons name an outcome.

function problems(schema: { safeParse: (input: unknown) => unknown }, input: unknown) {
  const parsed = schema.safeParse(input) as
    { success: true } | { success: false; error: Parameters<typeof fieldErrorsOf>[0] };
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

/** An order with two lines that can go back: up to 3 packs of line 1, up to 1 of line 4. */
const LINES = [
  { lineNo: 1, returnableQuantity: 3 },
  { lineNo: 4, returnableQuantity: 1 },
];
const schema = returnFormSchema(LINES);

describe('the form of a return', () => {
  it('names each box after its line', () => {
    expect(returnQuantityField(1)).toBe('qty_1');
    expect(returnQuantityField(12)).toBe('qty_12');
  });

  it('reads the packs of each line, a reason and a note into what the API takes', () => {
    const request = schema.parse({
      qty_1: '2',
      qty_4: ' 1 ',
      reason: 'damaged',
      note: '  The box was crushed.  ',
    });
    expect(request).toEqual({
      lines: [
        { lineNo: 1, quantity: 2 },
        { lineNo: 4, quantity: 1 },
      ],
      reason: 'damaged',
      note: 'The box was crushed.',
    });
    expect(returnRequestSchema.safeParse(request).success).toBe(true);
  });

  it('leaves out a line whose box is at 0, is empty or was not sent', () => {
    for (const rest of [{ qty_4: '0' }, { qty_4: '' }, { qty_4: '  ' }, {}]) {
      expect(schema.parse({ qty_1: '1', reason: 'not_needed', note: '', ...rest })).toEqual({
        lines: [{ lineNo: 1, quantity: 1 }],
        reason: 'not_needed',
        note: null,
      });
    }
  });

  it('reads a note left empty, or not sent, as no note', () => {
    expect(schema.parse({ qty_1: '1', reason: 'other', note: '   ' }).note).toBeNull();
    expect(schema.parse({ qty_1: '1', reason: 'other' }).note).toBeNull();
  });

  it('asks for at least one line, at the first box', () => {
    const message = 'Enter how many packs to return, for at least one line';
    expect(problems(schema, { qty_1: '0', qty_4: '0', reason: 'damaged', note: '' })).toEqual({
      qty_1: message,
    });
    expect(problems(schema, { reason: 'damaged' })).toEqual({ qty_1: message });
  });

  it('refuses more packs of a line than may still go back, and anything that is not a whole number', () => {
    expect(problems(schema, { qty_1: '4', reason: 'damaged' })).toEqual({
      qty_1: 'Enter a whole number from 0 to 3',
    });
    expect(problems(schema, { qty_1: '1', qty_4: '2', reason: 'damaged' })).toEqual({
      qty_4: 'Enter a whole number from 0 to 1',
    });
    for (const typed of ['-1', '1.5', 'two', '1e1']) {
      expect(problems(schema, { qty_1: typed, reason: 'damaged' }), typed).toEqual({
        qty_1: 'Enter a whole number from 0 to 3',
      });
    }
  });

  it('asks for a reason from the list', () => {
    expect(problems(schema, { qty_1: '1', reason: '' })).toEqual({ reason: 'Choose a reason' });
    expect(problems(schema, { qty_1: '1' })).toEqual({ reason: 'Choose a reason' });
    expect(problems(schema, { qty_1: '1', reason: 'changed my mind' })).toEqual({
      reason: 'Choose a reason',
    });
  });

  it('refuses a note of more than 500 characters', () => {
    expect(problems(schema, { qty_1: '1', reason: 'other', note: 'x'.repeat(501) })).toEqual({
      note: 'Use at most 500 characters',
    });
    expect(problems(schema, { qty_1: '1', reason: 'other', note: 'x'.repeat(500) })).toEqual({});
  });

  it('reads only the boxes of the lines it was built for, and nothing that is an amount', () => {
    expect(
      schema.parse({
        qty_1: '1',
        qty_2: '5',
        qty_99: '5',
        reason: 'wrong_item',
        amount: '1',
        goodsValue: '1',
        refund: '1',
      }),
    ).toEqual({ lines: [{ lineNo: 1, quantity: 1 }], reason: 'wrong_item', note: null });
  });
});

describe('a button of the payment simulator', () => {
  it('names one of the outcomes the simulator knows', () => {
    for (const outcome of SIMULATOR_OUTCOMES) {
      expect(simulatorOutcomeFormSchema.parse({ outcome })).toEqual({ outcome });
    }
  });

  it('refuses any other, and reads nothing else a form might send', () => {
    expect(Object.keys(problems(simulatorOutcomeFormSchema, { outcome: 'paid' }))).toEqual([
      'outcome',
    ]);
    expect(Object.keys(problems(simulatorOutcomeFormSchema, {}))).toEqual(['outcome']);
    expect(
      simulatorOutcomeFormSchema.parse({ outcome: 'success', amount: '1', status: 'paid' }),
    ).toEqual({ outcome: 'success' });
  });
});
