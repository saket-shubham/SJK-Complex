import { describe, expect, it } from 'vitest';
import { IMPORT_MAX_ROWS } from '@app/contracts';
import { readImport, type ImportContext, type ReadRow } from './import-rows.js';

const CONTEXT: ImportContext = {
  categories: new Map([
    [
      'fasteners-fixings',
      {
        id: 'cat-fasteners',
        restricted: false,
        definitions: [
          {
            code: 'material',
            label: 'Material',
            dataType: 'option',
            unit: null,
            required: true,
            allowedValues: ['Mild steel', 'Brass'],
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
        ],
      },
    ],
    ['restricted-goods', { id: 'cat-restricted', restricted: true, definitions: [] }],
  ]),
  brands: new Map([['northfield', { id: 'brand-northfield' }]]),
  skus: new Set(['BLT-M8-40']),
  products: new Set(['cat-fasteners|hex bolt m8']),
};

const HEADING =
  'product_title,category,brand,description,sku,variant_name,pack_quantity,pack_unit,price,attr:material,attr:length_mm';

function read(...lines: string[]): ReadRow[] {
  const result = readImport([HEADING, ...lines].join('\n'), CONTEXT);
  if (!result.ok) throw new Error(result.message);
  return result.rows;
}

const refusal = (text: string): string => {
  const result = readImport(text, CONTEXT);
  return result.ok ? 'accepted' : result.message;
};

describe('readImport: the file as a whole', () => {
  it.each([
    ['', 'The file is empty.'],
    [HEADING, 'The file has a heading row and no rows of products.'],
    [
      'product_title,category,sku,pack_quantity,pack_unit,price,colour\nA,b,C,1,piece,1',
      'The heading row has columns the import does not know: "colour". Specifications are named "attr:" and the code.',
    ],
    [
      'product_title,category,sku,sku,pack_quantity,pack_unit,price\nA,b,C,D,1,piece,1',
      'The heading row has the column "sku" twice.',
    ],
    [
      'product_title,category,sku\nA,b,C',
      'The heading row has no column: pack_quantity, pack_unit, price.',
    ],
    [
      'product_title,category,sku,pack_quantity,pack_unit,price,attr:Not A Code\nA,b,C,1,piece,1,x',
      'The heading row has columns the import does not know: "attr:not a code". Specifications are named "attr:" and the code.',
    ],
  ])('refuses %j', (text, message) => {
    expect(refusal(text)).toBe(message);
  });

  it('refuses a file with more rows than one import may hold', () => {
    const lines = Array.from(
      { length: IMPORT_MAX_ROWS + 1 },
      (_, index) => `Washer ${index},fasteners-fixings,,,WSH-${index},,100,piece,90,Brass,`,
    );
    expect(refusal([HEADING, ...lines].join('\n'))).toBe(
      `The file has ${IMPORT_MAX_ROWS + 1} rows of products. One file may hold ${IMPORT_MAX_ROWS}: split it.`,
    );
  });

  it('accepts the heading row in any case and order, with spaces around the names', () => {
    const text =
      ' SKU , Price ,Pack_Unit,pack_quantity,CATEGORY,Product_Title\nwsh-m8,90.50,PIECE,100,Fasteners-Fixings,Flat washer M8';
    const result = readImport(text, CONTEXT);
    expect(result.ok && result.rows[0]?.planned).toMatchObject({
      sku: 'WSH-M8',
      priceMinor: 9_050,
      packUnit: 'piece',
      packQuantity: 100,
      title: 'Flat washer M8',
    });
  });

  it('skips the two columns the report of rejected rows adds, so a corrected report can be sent', () => {
    const text =
      'product_title,category,sku,pack_quantity,pack_unit,price,row,errors\nFlat washer M8,fasteners-fixings,WSH-M8,100,piece,90.50,4,price must be an amount in rupees.';
    const result = readImport(text, CONTEXT);
    if (!result.ok) throw new Error(result.message);

    expect(result.columns).toEqual([
      'product_title',
      'category',
      'sku',
      'pack_quantity',
      'pack_unit',
      'price',
    ]);
    expect(result.rows[0]?.errors).toEqual([]);
    expect(result.rows[0]?.planned).toMatchObject({ sku: 'WSH-M8', priceMinor: 9_050 });
    // What is kept of the row has no trace of them either.
    expect(result.rows[0]?.cells.map(([column]) => column)).toEqual(result.columns);
  });
});

describe('readImport: one row', () => {
  it('reads a complete row into the variant it would create', () => {
    const [row] = read(
      'Hex nut M8,fasteners-fixings,northfield,"A plain hexagon nut, metric coarse thread.",nut-m8,Pack of 100,100,piece,130,mild steel,',
    );
    expect(row).toMatchObject({ rowNumber: 2, errors: [] });
    expect(row?.planned).toEqual({
      productKey: 'cat-fasteners|hex nut m8',
      title: 'Hex nut M8',
      categoryId: 'cat-fasteners',
      brandId: 'brand-northfield',
      description: 'A plain hexagon nut, metric coarse thread.',
      demo: false,
      sku: 'NUT-M8',
      name: 'Pack of 100',
      packQuantity: 100,
      packUnit: 'piece',
      priceMinor: 13_000,
      minQuantity: 1,
      quantityStep: 1,
      saleMode: 'buy',
      attributes: { material: 'Mild steel' },
    });
    // The row is kept as it was read, in the file's order.
    expect(row?.cells.slice(0, 2)).toEqual([
      ['product_title', 'Hex nut M8'],
      ['category', 'fasteners-fixings'],
    ]);
  });

  it.each([
    [
      'X,fasteners-fixings,,,NUT-1,,100,piece,130,Brass,',
      'product_title must be 3 to 160 characters.',
    ],
    [
      'Hex nut,power-tools,,,NUT-1,,100,piece,130,,',
      'category "power-tools" does not exist. Use the category\'s address name.',
    ],
    [
      'Hex nut,restricted-goods,,,NUT-1,,100,piece,130,,',
      'category "restricted-goods" is restricted: nothing in it may be sold.',
    ],
    [
      'Hex nut,fasteners-fixings,acme,,NUT-1,,100,piece,130,Brass,',
      'brand "acme" does not exist. Add the brand first.',
    ],
    [
      'Hex nut,fasteners-fixings,,,nut_1,,100,piece,130,Brass,',
      'sku must be 3 to 40 capitals and digits joined by single hyphens.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,0,piece,130,Brass,',
      'pack_quantity must be a whole number from 1 to 100000.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,2.5,piece,130,Brass,',
      'pack_quantity must be a whole number from 1 to 100000.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,100,box,130,Brass,',
      'pack_unit must be one of: piece, pair, set, metre.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,100,piece,₹130,Brass,',
      'price must be an amount in rupees such as 240 or 240.50, with no symbol.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,100,piece,-5,Brass,',
      'price must be an amount in rupees such as 240 or 240.50, with no symbol.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,100,piece,0,Brass,',
      'price must be above zero unless sale_mode is quote_only.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,100,piece,130,Gold,',
      'Material must be one of: Mild steel, Brass.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,100,piece,130,Brass,long',
      'Length must be a number, written with digits only.',
    ],
    [
      'Hex nut,fasteners-fixings,,,NUT-1,,100,piece,130,Brass,40,extra',
      'The row has 12 values and the heading row 11.',
    ],
  ])('rejects %j', (line, reason) => {
    const [row] = read(line);
    expect(row?.errors).toEqual([reason]);
    expect(row?.planned).toBeUndefined();
  });

  it('gives every reason a row is wrong, not only the first', () => {
    const [row] = read('X,power-tools,,,bad sku,,none,box,free,,');
    expect(row?.errors).toHaveLength(6);
  });
});

describe('readImport: duplicates and whole products', () => {
  it('rejects a code that is already in the catalogue', () => {
    const [row] = read('Hex bolt M8 long,fasteners-fixings,,,blt-m8-40,,50,piece,240,Brass,');
    expect(row?.errors).toEqual(['sku BLT-M8-40 is already in the catalogue.']);
  });

  it('rejects the second use of a code in the file, and with it the rest of that product', () => {
    const rows = read(
      'Hex nut M6,fasteners-fixings,,,NUT-M6,,100,piece,90,Brass,',
      'Hex nut M10,fasteners-fixings,,,NUT-M6,,100,piece,190,Brass,',
      'Hex nut M10,fasteners-fixings,,,NUT-M10-B,Pack of 500,500,piece,900,Brass,',
    );
    expect(rows.map((row) => row.errors)).toEqual([
      [],
      ['sku NUT-M6 is also on row 2. A code can be used once.'],
      ['Row 3 of the same product was rejected. A product is imported whole.'],
    ]);
    expect(rows.map((row) => row.planned !== undefined)).toEqual([true, false, false]);
  });

  it('rejects a product that already exists, whatever the case of its title', () => {
    const [row] = read('HEX BOLT M8,fasteners-fixings,,,BLT-M8-60,,50,piece,260,Brass,');
    expect(row?.errors).toEqual([
      'A product with this title already exists in this category. Add variants to it in the back office.',
    ]);
  });

  it('reads rows with one title and category as the variants of one product', () => {
    const rows = read(
      'Flat washer,fasteners-fixings,,Spreads the load under a nut.,WSH-M6,M6,100,piece,70,Brass,',
      'Flat washer,fasteners-fixings,,Spreads the load under a nut.,WSH-M8,M8,100,piece,90,Brass,',
    );
    expect(rows.map((row) => row.errors)).toEqual([[], []]);
    expect(new Set(rows.map((row) => row.planned?.productKey)).size).toBe(1);
  });

  it('rejects a row that disagrees with the first row of its product', () => {
    const rows = read(
      'Flat washer,fasteners-fixings,,Spreads the load under a nut.,WSH-M6,M6,100,piece,70,Brass,',
      'Flat washer,fasteners-fixings,northfield,Something else.,WSH-M8,M8,100,piece,90,Brass,',
    );
    expect(rows[1]?.errors).toEqual([
      'brand, description and demo must be the same on every row of a product; this row differs from row 2.',
    ]);
    // And the first row goes with it: a product is imported whole.
    expect(rows[0]?.errors).toEqual([
      'Row 3 of the same product was rejected. A product is imported whole.',
    ]);
  });
});
