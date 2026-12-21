// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  attributeField,
  attributeFormValues,
  attributeLabels,
  attributeRenames,
  attributesFrom,
  attributeText,
} from './attribute-fields';
import {
  attributeFormSchema,
  attributeNewFormSchema,
  availabilityFormSchema,
  categoryNewFormSchema,
  confirmFormSchema,
  importFormSchema,
  pictureFormSchema,
  priceTierFormSchema,
  productFormSchema,
  productNewFormSchema,
  transitionNoteFormSchema,
  variantFormSchema,
  variantNewFormSchema,
} from './form-schemas';
import { fieldErrorsOf } from './form-state';
import { checkForm, readForm } from './forms.server';

const ID = '0193e7a0-0000-7000-8000-0000000000aa';

/** The messages a schema gives for what a form sent, by field. Empty when it passes. */
function problems(schema: { safeParse: (input: unknown) => unknown }, input: unknown) {
  const parsed = schema.safeParse(input) as
    { success: true } | { success: false; error: Parameters<typeof fieldErrorsOf>[0] };
  return parsed.success ? {} : fieldErrorsOf(parsed.error);
}

function upload(parts: [string, string | File][], headers: Record<string, string> = {}): Request {
  const body = new FormData();
  for (const [name, value] of parts) body.append(name, value);
  return new Request('http://127.0.0.1:5173/form', { method: 'POST', body, headers });
}

const VARIANT = {
  sku: 'hng-100-ss',
  name: '',
  packQuantity: '10',
  packUnit: 'piece',
  price: '240.5',
  minQuantity: '1',
  quantityStep: '1',
  saleMode: 'buy',
  sortOrder: '10',
};

describe('specification fields', () => {
  it('names each field after its code and collects the filled ones back by code', () => {
    expect(attributeField('thread_size')).toBe('attr_thread_size');
    expect(
      attributesFrom({
        title: 'Hex bolt',
        attr_material: ' Brass ',
        attr_length_mm: '40',
        attr_finish: '   ',
        attr_soft_close: '',
      }),
    ).toEqual({ material: 'Brass', length_mm: '40' });
  });

  it("maps the API's names for the fields a form sent to the form's own", () => {
    expect(attributeRenames({ title: 'x', attr_material: '', attr_length_mm: '4' })).toEqual({
      'attributes.material': 'attr_material',
      'attributes.length_mm': 'attr_length_mm',
    });
  });

  it('turns stored values into the text a form starts with', () => {
    expect(attributeFormValues({ material: 'Brass', length_mm: 40, soft_close: false })).toEqual({
      attr_material: 'Brass',
      attr_length_mm: '40',
      attr_soft_close: 'no',
    });
    expect(attributeFormValues({ soft_close: true })).toEqual({ attr_soft_close: 'yes' });
  });

  it('labels the fields and words the values for reading', () => {
    const definition = {
      id: ID,
      code: 'length_mm',
      label: 'Length',
      dataType: 'number' as const,
      unit: 'mm',
      required: false,
      filterable: false,
      allowedValues: [],
      sortOrder: 10,
    };
    expect(attributeLabels([definition])).toEqual({ attr_length_mm: 'Length' });
    expect(attributeText(definition, 40)).toBe('40\u00A0mm');
    expect(attributeText({ unit: null }, 'Brass')).toBe('Brass');
    expect(attributeText(undefined, true)).toBe('Yes');
    expect(attributeText(undefined, false)).toBe('No');
  });
});

describe('a specification form that shows only the boxes its kind of value needs', () => {
  it('accepts a list of values without a unit box, and a unit without a list box', () => {
    const list = attributeFormSchema.safeParse({
      label: 'Load class',
      allowedValues: 'Light\nHeavy',
      sortOrder: '100',
    });
    expect(list.success && list.data).toMatchObject({
      unit: null,
      allowedValues: ['Light', 'Heavy'],
    });

    const number = attributeFormSchema.safeParse({ label: 'Length', unit: 'mm', sortOrder: '20' });
    expect(number.success && number.data).toMatchObject({ unit: 'mm', allowedValues: [] });
  });
});

describe('product forms', () => {
  it('reads a new product: an unchosen brand is none, a ticked box is true', () => {
    expect(
      productNewFormSchema.parse({
        title: ' Butt hinge ',
        categoryId: ID,
        brandId: '',
        demo: 'on',
      }),
    ).toEqual({ title: 'Butt hinge', categoryId: ID, brandId: null, demo: true });
    expect(
      productNewFormSchema.parse({ title: 'Butt hinge', categoryId: ID, brandId: ID }),
    ).toEqual({
      title: 'Butt hinge',
      categoryId: ID,
      brandId: ID,
      demo: false,
    });
  });

  it('asks for a title and a category', () => {
    expect(
      Object.keys(problems(productNewFormSchema, { title: 'ab', categoryId: '', brandId: '' })),
    ).toEqual(['title', 'categoryId']);
  });

  it('keeps the specification fields out of the checked details: the action collects them', () => {
    const parsed = productFormSchema.parse({
      title: 'Butt hinge',
      categoryId: ID,
      brandId: '',
      description: '  Steel hinge for doors.  ',
      featured: 'on',
      attr_material: 'Steel',
    });
    expect(parsed).toEqual({
      title: 'Butt hinge',
      categoryId: ID,
      brandId: null,
      description: 'Steel hinge for doors.',
      featured: true,
      demo: false,
    });
  });

  it('needs a reason of five characters to send back or unpublish', () => {
    expect(problems(transitionNoteFormSchema, { note: ' no ' })).toEqual({
      note: 'Say why, in at least 5 characters',
    });
    expect(transitionNoteFormSchema.parse({ note: ' Wrong price ' })).toEqual({
      note: 'Wrong price',
    });
  });

  it('deletes only when the box is ticked', () => {
    expect(problems(confirmFormSchema, {})).toEqual({ confirm: 'Tick the box to confirm' });
    expect(confirmFormSchema.parse({ confirm: 'on' })).toEqual({ confirm: true });
  });
});

describe('size and price forms', () => {
  it('reads what was typed into what the API takes: capitals, numbers and paise', () => {
    expect(variantNewFormSchema.parse(VARIANT)).toEqual({
      sku: 'HNG-100-SS',
      name: null,
      packQuantity: 10,
      packUnit: 'piece',
      price: 24_050,
      minQuantity: 1,
      quantityStep: 1,
      saleMode: 'buy',
      sortOrder: 10,
      shippingWeightG: null,
      shippingLengthMm: null,
    });
    expect(variantFormSchema.parse({ ...VARIANT, status: 'inactive' }).status).toBe('inactive');
  });

  it('reads the packed weight and length as whole grams and millimetres, or as not known', () => {
    const packed = variantNewFormSchema.parse({
      ...VARIANT,
      shippingWeightG: ' 18000 ',
      shippingLengthMm: '1600',
    });
    expect(packed.shippingWeightG).toBe(18_000);
    expect(packed.shippingLengthMm).toBe(1600);

    expect(problems(variantNewFormSchema, { ...VARIANT, shippingWeightG: '1.5' })).toEqual({
      shippingWeightG: 'Enter a whole number from 1 to 1000000',
    });
    expect(problems(variantNewFormSchema, { ...VARIANT, shippingLengthMm: '0' })).toEqual({
      shippingLengthMm: 'Enter a whole number from 1 to 20000',
    });
  });

  it.each([
    ['240.505', 'three decimal places'],
    ['₹240', 'a symbol'],
    ['-5', 'a negative amount'],
    ['1,200', 'a separator'],
    ['', 'nothing'],
    ['1000000.01', 'more than the store accepts'],
  ])('refuses %s as a price (%s)', (price) => {
    expect(problems(variantNewFormSchema, { ...VARIANT, price })).toEqual({
      price: 'Enter an amount in rupees, such as 240 or 240.50, with no symbol',
    });
  });

  it('wants a price above zero for an item sold at its price, and none for one by quotation', () => {
    expect(problems(variantNewFormSchema, { ...VARIANT, price: '0' })).toEqual({
      price: 'An item sold at its price needs a price above zero',
    });
    expect(
      problems(variantNewFormSchema, { ...VARIANT, price: '0', saleMode: 'quote_only' }),
    ).toEqual({});
  });

  it('refuses a code, a pack or a quantity that cannot be right', () => {
    expect(
      Object.keys(
        problems(variantNewFormSchema, {
          ...VARIANT,
          sku: 'hng 100',
          packQuantity: '0',
          minQuantity: '1.5',
          quantityStep: 'two',
        }),
      ).sort(),
    ).toEqual(['minQuantity', 'packQuantity', 'quantityStep', 'sku']);
  });

  it('reads a quantity price, with or without an upper limit', () => {
    expect(
      priceTierFormSchema.parse({
        audience: 'all',
        minQuantity: '5',
        maxQuantity: '',
        price: '220',
      }),
    ).toEqual({ audience: 'all', minQuantity: 5, maxQuantity: null, price: 22_000 });
    expect(
      priceTierFormSchema.parse({
        audience: 'business',
        minQuantity: '5',
        maxQuantity: '9',
        price: '210.50',
      }),
    ).toEqual({ audience: 'business', minQuantity: 5, maxQuantity: 9, price: 21_050 });
  });

  it('refuses a quantity price that starts at one pack, ends before it starts or costs nothing', () => {
    expect(
      Object.keys(
        problems(priceTierFormSchema, {
          audience: 'all',
          minQuantity: '1',
          maxQuantity: '',
          price: '0',
        }),
      ).sort(),
    ).toEqual(['minQuantity', 'price']);
    expect(
      problems(priceTierFormSchema, {
        audience: 'all',
        minQuantity: '10',
        maxQuantity: '5',
        price: '200',
      }),
    ).toEqual({ maxQuantity: 'The last quantity cannot be below the first' });
  });
});

describe('category forms', () => {
  it('reads a list typed one to a line and an unchosen parent as none', () => {
    const parsed = categoryNewFormSchema.parse({
      name: 'Garden hardware',
      navLabel: 'Garden',
      description: 'Hose fittings, hooks and brackets for outdoors.',
      includes: 'Hose fittings\r\n\n  Hooks  \n',
      sortOrder: '100',
      parentId: '',
      reason: 'Approved by the owner',
    });
    expect(parsed).toMatchObject({
      includes: ['Hose fittings', 'Hooks'],
      sortOrder: 100,
      parentId: null,
    });
  });

  it('needs a reason to add a category or to change where it is shown', () => {
    expect(
      problems(availabilityFormSchema, { status: 'hidden', restricted: 'on', reason: 'no' }),
    ).toHaveProperty('reason');
    expect(
      availabilityFormSchema.parse({ status: 'active', reason: 'Owner approved the range' }),
    ).toEqual({ status: 'active', restricted: false, reason: 'Owner approved the range' });
  });

  it('reads a new specification with its values to choose from', () => {
    expect(
      attributeNewFormSchema.parse({
        code: 'finish',
        dataType: 'option',
        label: 'Finish',
        unit: '',
        allowedValues: 'Satin\nPolished',
        required: 'on',
        sortOrder: '20',
      }),
    ).toEqual({
      code: 'finish',
      dataType: 'option',
      label: 'Finish',
      unit: null,
      allowedValues: ['Satin', 'Polished'],
      required: true,
      filterable: false,
      sortOrder: 20,
    });
    expect(
      Object.keys(
        problems(attributeNewFormSchema, {
          code: 'Finish',
          dataType: 'colour',
          label: '',
          unit: '',
          allowedValues: '',
          sortOrder: '1000',
        }),
      ).sort(),
    ).toEqual(['code', 'dataType', 'label', 'sortOrder']);
  });
});

describe('forms that take a file', () => {
  const png = (size: number, name = 'hinge.png') =>
    new File([new Uint8Array(size)], name, { type: 'image/png' });
  const WORDS = {
    altText: 'A steel butt hinge',
    source: 'Our own photograph',
    licence: 'own_work',
  };

  it('accepts a picture by the ending of its name and its size', () => {
    const file = png(1024);
    expect(pictureFormSchema.parse({ ...WORDS, file })).toMatchObject({
      file,
      licence: 'own_work',
    });
    expect(pictureFormSchema.parse({ ...WORDS, file: png(10, 'HINGE.JPEG') }).file.name).toBe(
      'HINGE.JPEG',
    );
  });

  it.each([
    [undefined, 'Choose a file'],
    ['hinge.png', 'Choose a file'],
    [new File([], '', { type: 'application/octet-stream' }), 'Choose a file'],
    [new File([], 'hinge.png'), 'The file is empty'],
    [png(10, 'hinge.svg'), 'Choose a file whose name ends in .png, .jpg, .jpeg, .webp'],
    [png(2 * 1024 * 1024 + 1), 'The file is larger than 2 MB'],
  ])('refuses %s as a picture', (file, message) => {
    expect(problems(pictureFormSchema, { ...WORDS, file })).toEqual({ file: message });
  });

  it('wants to know what a picture shows and where it comes from', () => {
    expect(
      Object.keys(
        problems(pictureFormSchema, { file: png(10), altText: 'x', source: '', licence: 'mine' }),
      ).sort(),
    ).toEqual(['altText', 'licence', 'source']);
  });

  it('takes only a CSV file for an import', () => {
    const csv = new File(['sku\n'], 'products.csv', { type: 'text/csv' });
    expect(importFormSchema.parse({ file: csv }).file).toBe(csv);
    expect(problems(importFormSchema, { file: png(10, 'products.xlsx') })).toEqual({
      file: 'Choose a file whose name ends in .csv',
    });
  });

  it('reads the chosen file from a submitted form, and no file from an empty file field', async () => {
    const sent = await readForm(
      upload([
        ['_csrf', 'token-1'],
        ['_intent', 'add-picture'],
        ['altText', 'A steel butt hinge'],
        ['file', png(64)],
      ]),
    );
    expect(sent.intent).toBe('add-picture');
    expect(sent.fields).toEqual({ altText: 'A steel butt hinge' });
    expect(sent.file('file')).toMatchObject({ name: 'hinge.png', size: 64 });
    expect(sent.file('altText')).toBeUndefined();
    expect(sent.file('missing')).toBeUndefined();

    const empty = await readForm(upload([['file', new File([], '')]]));
    expect(empty.file('file')).toBeUndefined();
    const checked = checkForm(importFormSchema, empty, { file: empty.file('file') });
    expect(checked).toMatchObject({ ok: false, failure: { fields: { file: 'Choose a file' } } });
  });

  it('never sends the file back with a refused form', async () => {
    const sent = await readForm(
      upload([
        ['altText', 'x'],
        ['file', png(64)],
      ]),
    );
    const checked = checkForm(pictureFormSchema, sent, { ...sent.fields, file: sent.file('file') });
    expect(checked.ok).toBe(false);
    expect(!checked.ok && checked.failure.values).toEqual({ altText: 'x' });
  });
});

describe('the size limit of a form', () => {
  /** The status the page answers with when the form is refused outright. */
  async function refusedWith(request: Request, maxBytes?: number): Promise<number | 'read'> {
    try {
      await readForm(request, maxBytes === undefined ? {} : { maxBytes });
      return 'read';
    } catch (thrown) {
      const { init } = thrown as { init?: { status?: number } };
      if (init?.status === undefined) throw thrown;
      return init.status;
    }
  }

  const text = (size: number, headers: Record<string, string> = {}) =>
    new Request('http://127.0.0.1:5173/form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: `note=${'a'.repeat(size)}`,
    });

  it('reads an ordinary form and refuses one over 256 KiB with "too large"', async () => {
    expect(await refusedWith(text(1_000))).toBe('read');
    expect(await refusedWith(text(256 * 1024 + 1))).toBe(413);
  });

  it('goes by the bytes that arrive, not by the size the request declares', async () => {
    expect(await refusedWith(text(300_000, { 'Content-Length': '10' }))).toBe(413);
  });

  it('refuses by the declared size without reading anything', async () => {
    expect(await refusedWith(text(10, { 'Content-Length': '999999999' }))).toBe(413);
  });

  it('lets a page that takes a file set a higher limit, which holds as well', async () => {
    const picture = new File([new Uint8Array(400_000)], 'hinge.png');
    expect(await refusedWith(upload([['file', picture]]))).toBe(413);
    expect(await refusedWith(upload([['file', picture]]), 500_000)).toBe('read');
    expect(await refusedWith(upload([['file', picture]]), 300_000)).toBe(413);
  });
});
