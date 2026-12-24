// @vitest-environment node
import { MAX_QUOTE_LINES, quoteDraftSchema } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_ADMIN_QUOTE, EXAMPLE_DRAFT } from '~/components/admin/quotes.examples';
import { fieldErrorsOf } from './form-state';
import {
  draftFieldNames,
  draftRowsSent,
  draftRowsShown,
  draftStart,
  quoteDraftFormSchema,
  quotePublishFormSchema,
  readRowCount,
} from './quote-admin-forms';

// The draft of a quotation as staff type it: rupees into paise, rows left empty or left out,
// and every mistake named beside its box.

const RULES = { rows: 3, earliest: '2026-12-22', latest: '2027-02-20' };
const schema = quoteDraftFormSchema(RULES);
const FORM: Record<string, string> = {
  sku_1: 'abc-1',
  description_1: '',
  quantity_1: '10',
  price_1: '125.50',
  note_1: '',
  request_1: '2',
  sku_3: '',
  description_3: 'Steel bracket',
  quantity_3: '4',
  price_3: '80',
  note_3: ' Painted ',
  delivery: 'VAN',
  charge: '0',
  validUntil: '2026-12-31',
  noteToBuyer: '',
};

function problems(change: Record<string, unknown>) {
  const parsed = schema.safeParse({ ...FORM, ...change });
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

describe('the draft form', () => {
  it('comes to what the API takes, with rupees as paise and empty rows left out', () => {
    const { draft, rows } = schema.parse(FORM);
    expect(draft).toEqual({
      validUntil: '2026-12-31',
      noteToBuyer: null,
      delivery: { methodCode: 'VAN', chargeMinor: 0 },
      items: [
        {
          requestLineNo: 2,
          sku: 'ABC-1',
          description: null,
          quantity: 10,
          unitPriceMinor: 12_550,
          note: null,
        },
        {
          requestLineNo: null,
          sku: null,
          description: 'Steel bracket',
          quantity: 4,
          unitPriceMinor: 8000,
          note: 'Painted',
        },
      ],
    });
    expect(rows).toEqual([1, 3]);
    expect(quoteDraftSchema.parse(draft)).toEqual(draft);
  });

  it('leaves out a row that is ticked, from the browser and from a posted form', () => {
    for (const ticked of [true, 'on']) {
      const parsed = schema.parse({ ...FORM, remove_1: ticked, price_1: 'wrong' });
      expect(parsed.rows).toEqual([3]);
    }
    expect(schema.parse({ ...FORM, remove_1: 'on', remove_3: 'on' }).draft.items).toEqual([]);
  });

  it('takes "to be arranged" as no delivery, and then no charge', () => {
    expect(schema.parse({ ...FORM, delivery: 'arrange', charge: '' }).draft.delivery).toBeNull();
    expect(problems({ delivery: 'arrange', charge: '10' })).toEqual({
      charge: 'Leave this empty when delivery is to be arranged',
    });
    expect(problems({ delivery: '' })).toEqual({
      delivery: 'Choose a delivery method, or "To be arranged"',
    });
    expect(Object.keys(problems({ charge: '' }))).toEqual(['charge']);
    expect(Object.keys(problems({ charge: '100001' }))).toEqual(['charge']);
  });

  it.each([
    [{ sku_1: 'a b' }, 'sku_1', 'This is not a product code. Correct it, or describe the item'],
    [{ sku_1: '' }, 'sku_1', 'Give a product code or a description, or tick "Leave this line out"'],
    [
      { description_1: 'Also words' },
      'description_1',
      'Give a product code or a description, not both',
    ],
    [
      { sku_3: 'ABC-1', description_3: '' },
      'sku_3',
      'This code is on line 1 already. Add the packs together there',
    ],
    [{ description_3: 'ab' }, 'description_3', 'Describe the item in at least 3 characters'],
    [{ quantity_1: '1.5' }, 'quantity_1', 'Enter a whole number of packs'],
    [{ quantity_1: '0' }, 'quantity_1', 'Enter at least 1'],
    [{ quantity_1: '100001' }, 'quantity_1', 'Enter at most 100000'],
    [
      { price_1: '' },
      'price_1',
      'Enter the price of one pack in rupees, such as 240 or 240.50, with no symbol',
    ],
    [{ price_1: '0' }, 'price_1', 'Enter a price above zero'],
    [{ validUntil: '' }, 'validUntil', 'Choose the last day the quotation can be accepted'],
    [{ validUntil: '2026-12-21' }, 'validUntil', 'Choose 22 Dec 2026 or a later day'],
    [{ validUntil: '2027-02-21' }, 'validUntil', 'Choose 20 Feb 2027 or an earlier day'],
    [{ noteToBuyer: 'n'.repeat(1001) }, 'noteToBuyer', 'Use at most 1000 characters'],
  ])('refuses %j beside its box', (change, name, message) => {
    expect(problems(change)).toEqual({ [name]: message });
  });

  it('says all of what is wrong at once', () => {
    expect(Object.keys(problems({ price_1: '', quantity_3: 'x', validUntil: '' })).sort()).toEqual([
      'price_1',
      'quantity_3',
      'validUntil',
    ]);
  });

  it('puts what the API says about a line beside the row it was typed in', () => {
    const names = draftFieldNames([1, 3]);
    expect(names['items.1.sku']).toBe('sku_3');
    expect(names['items.1.unitPriceMinor']).toBe('price_3');
    expect(names['delivery.methodCode']).toBe('delivery');
    expect(names.items).toBe('');
  });
});

describe('what the form starts with', () => {
  it('is the request while nothing was written, without prices', () => {
    const start = draftStart({ ...EXAMPLE_ADMIN_QUOTE, revisions: [] });
    expect(start).toMatchObject({ source: 'request', revisionNo: 1, requestLines: [1, 2] });
    expect(start.values).toMatchObject({ sku_1: 'DEMO-FF-5001', quantity_1: '40' });
    expect(start.values.description_2).toBe('Steel bracket, 300 mm, painted black');
    expect(start.values.price_1).toBeUndefined();
  });

  it('is the revision the buyer has when there is no draft', () => {
    const start = draftStart(EXAMPLE_ADMIN_QUOTE);
    expect(start).toMatchObject({ source: 'revision', revisionNo: 3, methodGone: null });
    expect(start.values).toMatchObject({
      price_1: '150.00',
      price_2: '410.50',
      delivery: 'arrange',
      charge: '',
      validUntil: '2027-01-15',
    });
  });

  it('is the draft when there is one', () => {
    const quote = {
      ...EXAMPLE_ADMIN_QUOTE,
      revisions: [EXAMPLE_DRAFT, ...EXAMPLE_ADMIN_QUOTE.revisions],
    };
    const start = draftStart(quote);
    expect(start).toMatchObject({ source: 'draft', revisionNo: 3 });
    expect(start.values).toMatchObject({ delivery: 'EXAMPLE-VAN', charge: '150.50' });
    // What was saved can be saved again as it is.
    expect(quoteDraftFormSchema({ ...RULES, rows: 3 }).safeParse(start.values).success).toBe(true);
  });

  it('asks again for a method that is switched off and for a day that has passed', () => {
    const start = draftStart({
      ...EXAMPLE_ADMIN_QUOTE,
      deliveryMethods: [],
      revisions: [{ ...EXAMPLE_DRAFT, validUntilDate: '2026-12-21' }],
    });
    expect(start.methodGone).toBe('Example van');
    expect(start.values).toMatchObject({ delivery: '', validUntil: '' });
  });
});

describe('the rows of the form', () => {
  it('are counted from the address, which is dropped when it makes no sense', () => {
    const count = (query: string) => readRowCount(new URLSearchParams(query));
    expect(count('rows=8')).toBe(8);
    expect(count('rows=999')).toBe(MAX_QUOTE_LINES);
    for (const query of ['', 'rows=0', 'rows=-1', 'rows=two', 'rows=1e3']) {
      expect(count(query)).toBe(0);
    }
  });

  it('are never fewer than what is filled in, nor more than the store allows', () => {
    expect(draftRowsShown(4, 2, 50)).toBe(4);
    expect(draftRowsShown(2, 8, 50)).toBe(8);
    expect(draftRowsShown(2, 80, 50)).toBe(50);
    expect(draftRowsShown(60, 8, 50)).toBe(60);
    expect(draftRowsShown(0, 0, 50)).toBe(1);
  });

  it('are counted from the boxes of a form that was sent', () => {
    expect(draftRowsSent(FORM)).toBe(3);
    expect(draftRowsSent({ quantity_999: '1' })).toBe(MAX_QUOTE_LINES);
    expect(draftRowsSent({})).toBe(1);
  });
});

describe('publishing', () => {
  it('names the draft and when it was saved, and nothing else', () => {
    const at = '2026-12-21T09:15:00.000Z';
    expect(
      quotePublishFormSchema.parse({ revisionNo: '3', draftUpdatedAt: at, total: '1' }),
    ).toEqual({ revisionNo: 3, draftUpdatedAt: at });
    for (const change of [{ revisionNo: '0' }, { revisionNo: 'x' }, { draftUpdatedAt: 'now' }]) {
      expect(
        quotePublishFormSchema.safeParse({ revisionNo: '3', draftUpdatedAt: at, ...change })
          .success,
      ).toBe(false);
    }
  });
});
