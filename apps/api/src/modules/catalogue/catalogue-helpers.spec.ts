import { describe, expect, it } from 'vitest';
import {
  checkAttributeValues,
  missingRequired,
  toSpecifications,
  type AttributeDefinition,
} from './attributes.js';
import { csvCell, parseCsv, toCsv } from './csv.js';
import { probeImage } from './image-probe.js';
import { publicationBlockers, type PublishableProduct } from './publication.js';
import { firstFreeSlug, slugify } from './slugs.js';

describe('slugify', () => {
  it('makes an address from a name', () => {
    expect(slugify('Hex bolt M8 × 40 mm, zinc plated')).toBe('hex-bolt-m8-40-mm-zinc-plated');
    expect(slugify('  Café   door-stop  ')).toBe('cafe-door-stop');
    expect(slugify('CPVC elbow 90°, 20 mm')).toBe('cpvc-elbow-90-20-mm');
  });

  it('gives nothing for a name with no letter or digit', () => {
    expect(slugify('— × —')).toBe('');
  });

  it('cuts a long name at a hyphen, within 80 characters', () => {
    const slug = slugify('stainless steel '.repeat(12));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug.endsWith('steel') || slug.endsWith('stainless')).toBe(true);
  });
});

describe('firstFreeSlug', () => {
  it('numbers an address that is taken', () => {
    expect(firstFreeSlug('towel-rail', new Set())).toBe('towel-rail');
    expect(firstFreeSlug('towel-rail', new Set(['towel-rail']))).toBe('towel-rail-2');
    expect(firstFreeSlug('towel-rail', new Set(['towel-rail', 'towel-rail-2']))).toBe(
      'towel-rail-3',
    );
  });

  it('keeps the numbered form within the limit', () => {
    const base = 'a'.repeat(80);
    const numbered = firstFreeSlug(base, new Set([base]));
    expect(numbered).toHaveLength(80);
    expect(numbered.endsWith('-2')).toBe(true);
  });
});

const DEFINITIONS: AttributeDefinition[] = [
  {
    code: 'material',
    label: 'Material',
    dataType: 'option',
    unit: null,
    required: true,
    allowedValues: ['Stainless steel', 'Brass'],
    sortOrder: 10,
  },
  {
    code: 'length_mm',
    label: 'Length',
    dataType: 'number',
    unit: 'mm',
    required: false,
    allowedValues: [],
    sortOrder: 20,
  },
  {
    code: 'soft_close',
    label: 'Soft close',
    dataType: 'boolean',
    unit: null,
    required: false,
    allowedValues: [],
    sortOrder: 30,
  },
  {
    code: 'thread',
    label: 'Thread',
    dataType: 'text',
    unit: null,
    required: false,
    allowedValues: [],
    sortOrder: 40,
  },
];

describe('checkAttributeValues', () => {
  it('puts each value into its stored form', () => {
    const { values, problems } = checkAttributeValues(DEFINITIONS, {
      material: ' stainless STEEL ',
      length_mm: '40.5',
      soft_close: 'Yes',
      thread: ' M8 ',
    });
    expect(problems).toEqual([]);
    expect(values).toEqual({
      material: 'Stainless steel',
      length_mm: 40.5,
      soft_close: true,
      thread: 'M8',
    });
  });

  it('leaves out what is blank', () => {
    expect(checkAttributeValues(DEFINITIONS, { material: '  ', thread: null }).values).toEqual({});
  });

  it.each([
    [{ material: 'Gold' }, 'Material must be one of: Stainless steel, Brass'],
    [{ length_mm: '40mm' }, 'Length must be a number, written with digits only'],
    [{ length_mm: '1e3' }, 'Length must be a number, written with digits only'],
    [{ soft_close: 'maybe' }, 'Soft close must be yes or no'],
    [{ thread: 'x'.repeat(161) }, 'Thread must be text of 1 to 160 characters'],
    [{ colour: 'Red' }, '"colour" is not a specification of this category'],
  ])('refuses %j', (given, message) => {
    const { values, problems } = checkAttributeValues(DEFINITIONS, given);
    expect(values).toEqual({});
    expect(problems.map((problem) => problem.message)).toEqual([message]);
  });
});

describe('missingRequired and toSpecifications', () => {
  it('names the required specifications that have no value', () => {
    expect(missingRequired(DEFINITIONS, { length_mm: 40 }).map((d) => d.code)).toEqual([
      'material',
    ]);
    expect(missingRequired(DEFINITIONS, { material: 'Brass' })).toEqual([]);
  });

  it('shows values in the order of the category, with yes and no as words', () => {
    const shown = toSpecifications(DEFINITIONS, {
      soft_close: false,
      length_mm: 40,
      material: 'Brass',
      // A value whose specification the category no longer has is not shown.
      colour: 'Red',
    });
    expect(shown).toEqual([
      { code: 'material', label: 'Material', value: 'Brass', unit: null },
      { code: 'length_mm', label: 'Length', value: '40', unit: 'mm' },
      { code: 'soft_close', label: 'Soft close', value: 'No', unit: null },
    ]);
  });
});

describe('parseCsv', () => {
  it('reads quoted cells, both kinds of line end and a byte-order mark', () => {
    const text = '\uFEFFa,b,c\r\n1,"two, with comma","say ""hi"""\n\n"line\nbreak",,3\n';
    expect(parseCsv(text)).toEqual({
      ok: true,
      rows: [
        ['a', 'b', 'c'],
        ['1', 'two, with comma', 'say "hi"'],
        ['line\nbreak', '', '3'],
      ],
    });
  });

  it('reads a last row that has no line end', () => {
    expect(parseCsv('a,b\n1,2')).toEqual({
      ok: true,
      rows: [
        ['a', 'b'],
        ['1', '2'],
      ],
    });
  });

  it.each([
    ['a,b\n1,"never closed', 'Line 2: a quotation mark is opened and never closed.'],
    ['a,b\n1,"closed"x', 'Line 2: text follows a closing quotation mark.'],
    ['a,b\n1,mid"dle', 'Line 2: a quotation mark in the middle of a value.'],
    ['a,b\n1,\u0000', 'The file is not text. Save it as CSV (UTF-8) and try again.'],
  ])('refuses a file that is not well formed: %j', (text, message) => {
    expect(parseCsv(text)).toEqual({ ok: false, message });
  });
});

describe('toCsv', () => {
  it('quotes what needs it and reads back as it was written', () => {
    const rows = [
      ['row', 'reason'],
      ['2', 'price must be an amount, such as "240"'],
      ['3', 'two\nlines'],
    ];
    const text = toCsv(rows);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(parseCsv(text)).toEqual({ ok: true, rows });
  });

  it('stops a value from being run as a formula by a spreadsheet program', () => {
    expect(csvCell('=HYPERLINK("http://example.test")')).toBe(
      '"\'=HYPERLINK(""http://example.test"")"',
    );
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-cmd')).toBe("'-cmd");
    // A negative number is a number, not a formula.
    expect(csvCell('-12.5')).toBe('-12.5');
    expect(csvCell('-7')).toBe('-7');
    // Something that only begins like a negative number is a formula all the same.
    expect(csvCell('-1-1')).toBe("'-1-1");
    expect(csvCell("-2+3+cmd|' /C calc'!A0")).toBe("'-2+3+cmd|' /C calc'!A0");
    expect(csvCell('-.5+A1')).toBe("'-.5+A1");
    expect(csvCell('-1.')).toBe("'-1.");
    expect(csvCell('plain')).toBe('plain');
  });
});

function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

function jpeg(width: number, height: number): Uint8Array {
  // Start of image, an application block of 16 bytes, then a start-of-frame block.
  const bytes = new Uint8Array(2 + 18 + 19 + 4);
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  bytes.set([0xff, 0xc0, 0x00, 0x11, 0x08], 20);
  const view = new DataView(bytes.buffer);
  view.setUint16(25, height);
  view.setUint16(27, width);
  return bytes;
}

function webp(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  bytes.set([...'RIFF'].map((char) => char.charCodeAt(0)));
  bytes.set(
    [...'WEBPVP8X'].map((char) => char.charCodeAt(0)),
    8,
  );
  const view = new DataView(bytes.buffer);
  view.setUint16(24, width - 1, true);
  view.setUint16(27, height - 1, true);
  return bytes;
}

describe('probeImage', () => {
  it('recognises PNG, JPEG and WebP from their bytes and reads the size', () => {
    expect(probeImage(png(640, 480))).toEqual({
      contentType: 'image/png',
      extension: 'png',
      width: 640,
      height: 480,
    });
    expect(probeImage(jpeg(800, 600))).toEqual({
      contentType: 'image/jpeg',
      extension: 'jpg',
      width: 800,
      height: 600,
    });
    expect(probeImage(webp(320, 200))).toEqual({
      contentType: 'image/webp',
      extension: 'webp',
      width: 320,
      height: 200,
    });
  });

  it('refuses anything else, whatever it is called', () => {
    const text = (value: string): Uint8Array => new TextEncoder().encode(value);
    expect(probeImage(text('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(probeImage(text('GIF89a' + ' '.repeat(40)))).toBeNull();
    expect(probeImage(text('<!doctype html><html></html>' + ' '.repeat(20)))).toBeNull();
    expect(probeImage(new Uint8Array(0))).toBeNull();
    // A PNG heading with no size is not a picture.
    expect(probeImage(png(0, 480))).toBeNull();
    // Cut short before the heading ends.
    expect(probeImage(png(640, 480).subarray(0, 20))).toBeNull();
  });
});

const VARIANT: PublishableProduct['variants'][number] = {
  sku: 'HNG-100',
  status: 'active',
  attributes: {},
  offer: { status: 'active', saleMode: 'buy', priceMinor: 18_000 },
};

function publishable(change: Partial<PublishableProduct> = {}): PublishableProduct {
  return {
    description: 'A plain butt hinge for room doors.',
    attributes: { material: 'Brass' },
    category: { status: 'active', restricted: false, parent: null },
    brand: null,
    definitions: DEFINITIONS,
    variants: [VARIANT],
    ...change,
  };
}

describe('publicationBlockers', () => {
  const codes = (product: PublishableProduct): string[] =>
    publicationBlockers(product).map((blocker) => blocker.code);

  it('finds nothing wrong with a complete product', () => {
    expect(publicationBlockers(publishable())).toEqual([]);
  });

  it('blocks a product in a restricted or hidden category, or under one', () => {
    const open = { status: 'active', restricted: false } as const;
    expect(codes(publishable({ category: { ...open, restricted: true, parent: null } }))).toEqual([
      'CATEGORY_RESTRICTED',
    ]);
    expect(codes(publishable({ category: { ...open, status: 'hidden', parent: null } }))).toEqual([
      'CATEGORY_HIDDEN',
    ]);
    expect(
      codes(publishable({ category: { ...open, parent: { status: 'hidden', restricted: true } } })),
    ).toEqual(['CATEGORY_RESTRICTED', 'CATEGORY_HIDDEN']);
  });

  it('blocks a product with no description, an unused brand or nothing on sale', () => {
    expect(codes(publishable({ description: 'Too short.' }))).toEqual(['DESCRIPTION_MISSING']);
    expect(codes(publishable({ brand: { status: 'inactive' } }))).toEqual(['BRAND_INACTIVE']);
    expect(codes(publishable({ variants: [] }))).toEqual(['NO_VARIANT']);
    expect(codes(publishable({ variants: [{ ...VARIANT, status: 'inactive' }] }))).toEqual([
      'NO_VARIANT',
    ]);
  });

  it('blocks a variant with no price, unless it is sold by quotation', () => {
    const withOffer = (offer: PublishableProduct['variants'][number]['offer']) =>
      codes(publishable({ variants: [{ ...VARIANT, offer }] }));

    expect(withOffer(null)).toEqual(['NO_PRICE']);
    expect(withOffer({ status: 'inactive', saleMode: 'buy', priceMinor: 18_000 })).toEqual([
      'NO_PRICE',
    ]);
    expect(withOffer({ status: 'active', saleMode: 'buy', priceMinor: 0 })).toEqual(['NO_PRICE']);
    expect(withOffer({ status: 'active', saleMode: 'quote_only', priceMinor: 0 })).toEqual([]);
  });

  it('accepts a required specification on the product or on each variant, and names what is missing', () => {
    const onVariant = publishable({
      attributes: {},
      variants: [{ ...VARIANT, attributes: { material: 'Brass' } }],
    });
    expect(publicationBlockers(onVariant)).toEqual([]);

    expect(publicationBlockers(publishable({ attributes: {} }))).toEqual([
      {
        code: 'SPECIFICATION_MISSING',
        message: 'HNG-100 has no value for "Material", which its category requires.',
      },
    ]);
  });

  it('blocks values that no longer fit the category', () => {
    expect(codes(publishable({ attributes: { material: 'Gold' } }))).toEqual([
      'SPECIFICATION_INVALID',
    ]);
    expect(
      codes(publishable({ variants: [{ ...VARIANT, attributes: { colour: 'Red' } }] })),
    ).toEqual(['SPECIFICATION_INVALID']);
  });
});
