import { describe, expect, it } from 'vitest';
import {
  buildListing,
  collectValues,
  hasChoice,
  sharedValues,
  sortListing,
  type FacetDefinition,
  type ListingChoice,
  type ListingRow,
} from './listing.js';

const FITTINGS = { slug: 'fittings', name: 'Fittings' };
const FIXINGS = { slug: 'fixings', name: 'Fixings' };
const NORTH = { slug: 'north', name: 'North' };
const SOUTH = { slug: 'south', name: 'South' };

let made = 0;
function row(
  title: string,
  more: {
    category?: { slug: string; name: string };
    brand?: { slug: string; name: string } | null;
    price?: number | null;
    values?: Record<string, unknown>[];
    listedAt?: string;
  } = {},
): ListingRow {
  made += 1;
  const values = new Map<string, Set<string>>();
  for (const attributes of more.values ?? []) collectValues(values, attributes);
  const category = more.category ?? FITTINGS;
  return {
    id: `id-${String(made).padStart(3, '0')}`,
    title,
    listedAt: new Date(more.listedAt ?? '2026-01-01T00:00:00Z'),
    categorySlug: category.slug,
    topCategory: category,
    brand: more.brand === undefined ? NORTH : more.brand,
    priceMinor: more.price === undefined ? 10_000 : more.price,
    values,
  };
}

const MATERIAL: FacetDefinition = {
  code: 'material',
  label: 'Material',
  dataType: 'option',
  unit: null,
  allowedValues: ['Steel', 'Brass', 'Nylon'],
  sortOrder: 10,
};
const SIZE: FacetDefinition = {
  code: 'size_mm',
  label: 'Size',
  dataType: 'number',
  unit: 'mm',
  allowedValues: [],
  sortOrder: 20,
};
const SOFT_CLOSE: FacetDefinition = {
  code: 'soft_close',
  label: 'Soft close',
  dataType: 'boolean',
  unit: null,
  allowedValues: [],
  sortOrder: 30,
};
const DEFINITIONS = [SOFT_CLOSE, SIZE, MATERIAL];

const ROWS: ListingRow[] = [
  row('Hinge A', {
    price: 18_000,
    values: [{ material: 'Steel', size_mm: 100, soft_close: true }],
  }),
  row('Hinge B', {
    price: 22_000,
    brand: SOUTH,
    values: [{ material: 'Brass', soft_close: false }, { size_mm: 75 }, { size_mm: 100 }],
  }),
  row('Hinge C', { price: 9_000, values: [{ material: 'Steel', size_mm: 1000 }] }),
  row('Hinge D', { price: null, brand: null, values: [{ material: 'Brass', size_mm: 75 }] }),
];

const choice = (more: Partial<ListingChoice> = {}): ListingChoice => ({
  brand: [],
  attr: [],
  ...more,
});
const titles = (rows: readonly ListingRow[]): string[] => rows.map((entry) => entry.title);
const facet = (listing: ReturnType<typeof buildListing>, code: string) =>
  listing.filters.facets.find((entry) => entry.code === code);
const counts = (listing: ReturnType<typeof buildListing>, code: string) =>
  Object.fromEntries(
    (facet(listing, code)?.values ?? []).map((value) => [value.value, value.count]),
  );

describe('collectValues', () => {
  it('keeps text, numbers and yes/no as the store shows them, and nothing else', () => {
    const values = new Map<string, Set<string>>();
    collectValues(values, { material: 'Steel', size_mm: 100, soft_close: true, note: '' });
    collectValues(values, { size_mm: 75, odd: { a: 1 }, none: null });
    expect([...values.keys()].sort()).toEqual(['material', 'size_mm', 'soft_close']);
    expect([...(values.get('size_mm') ?? [])]).toEqual(['100', '75']);
    expect([...(values.get('soft_close') ?? [])]).toEqual(['Yes']);
  });
});

describe('buildListing', () => {
  it('offers the specifications of the category in its order, with the values that occur', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice());
    expect(listing.filters.facets.map((entry) => entry.code)).toEqual([
      'brand',
      'material',
      'size_mm',
      'soft_close',
    ]);
    expect(facet(listing, 'size_mm')).toMatchObject({
      kind: 'attribute',
      label: 'Size',
      unit: 'mm',
    });
    expect(listing.filters.total).toBe(4);
    expect(titles(listing.rows)).toEqual(['Hinge A', 'Hinge B', 'Hinge C', 'Hinge D']);
  });

  it('orders numbers by size, choices as the category lists them, and yes before no', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice());
    expect(facet(listing, 'size_mm')?.values.map((value) => value.value)).toEqual([
      '75',
      '100',
      '1000',
    ]);
    expect(facet(listing, 'material')?.values.map((value) => value.value)).toEqual([
      'Steel',
      'Brass',
    ]);
    expect(facet(listing, 'soft_close')?.values.map((value) => value.value)).toEqual(['Yes', 'No']);
  });

  it('counts a product once under each of its values, sizes included', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice());
    expect(counts(listing, 'size_mm')).toEqual({ '75': 2, '100': 2, '1000': 1 });
    expect(counts(listing, 'brand')).toEqual({ north: 2, south: 1 });
  });

  it('widens within one filter and narrows across filters', () => {
    const either = buildListing(
      ROWS,
      DEFINITIONS,
      choice({ attr: ['size_mm:75', 'size_mm:1000'] }),
    );
    expect(titles(either.rows)).toEqual(['Hinge B', 'Hinge C', 'Hinge D']);

    const both = buildListing(
      ROWS,
      DEFINITIONS,
      choice({ attr: ['size_mm:75', 'size_mm:1000', 'material:Brass'] }),
    );
    expect(titles(both.rows)).toEqual(['Hinge B', 'Hinge D']);
    expect(both.filters.total).toBe(2);
  });

  it('counts each value with every other filter applied, and its own left out', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice({ attr: ['material:Brass'] }));
    // The material facet still offers Steel, with what choosing it as well would add.
    expect(counts(listing, 'material')).toEqual({ Steel: 2, Brass: 2 });
    // The other facets count within brass only.
    expect(counts(listing, 'size_mm')).toEqual({ '75': 2, '100': 1 });
    expect(
      facet(listing, 'material')?.values.find((value) => value.value === 'Brass')?.selected,
    ).toBe(true);
  });

  it('filters by brand, and a product without a brand is in no brand', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice({ brand: ['south', 'north'] }));
    expect(titles(listing.rows)).toEqual(['Hinge A', 'Hinge B', 'Hinge C']);
  });

  it('filters by price, and an item without a price is outside every range', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice({ priceMin: 9_000, priceMax: 18_000 }));
    expect(titles(listing.rows)).toEqual(['Hinge A', 'Hinge C']);
    expect(titles(buildListing(ROWS, DEFINITIONS, choice({ priceMin: 0 })).rows)).not.toContain(
      'Hinge D',
    );
  });

  it('gives the price range of what matches the other filters, the price filter left out', () => {
    const all = buildListing(ROWS, DEFINITIONS, choice());
    expect(all.filters.priceRange).toEqual({
      min: { amountMinor: 9_000, currency: 'INR' },
      max: { amountMinor: 22_000, currency: 'INR' },
    });
    const narrowed = buildListing(
      ROWS,
      DEFINITIONS,
      choice({ attr: ['material:Steel'], priceMin: 15_000 }),
    );
    expect(narrowed.filters.priceRange?.min.amountMinor).toBe(9_000);
    expect(narrowed.filters.priceRange?.max.amountMinor).toBe(18_000);
    const unpriced = buildListing([ROWS[3] as ListingRow], DEFINITIONS, choice());
    expect(unpriced.filters.priceRange).toBeNull();
  });

  it('ignores a filter the category does not have, instead of emptying the list', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice({ attr: ['thread_size:M8'] }));
    expect(listing.filters.total).toBe(4);
    expect(facet(listing, 'thread_size')).toBeUndefined();
  });

  it('keeps a chosen value that no product has, so it can be switched off', () => {
    const listing = buildListing(ROWS, DEFINITIONS, choice({ attr: ['material:Nylon'] }));
    expect(listing.rows).toEqual([]);
    expect(facet(listing, 'material')?.values).toContainEqual({
      value: 'Nylon',
      label: 'Nylon',
      count: 0,
      selected: true,
    });
    const brand = buildListing(ROWS, DEFINITIONS, choice({ brand: ['gone'] }));
    expect(facet(brand, 'brand')?.values.find((value) => value.value === 'gone')).toMatchObject({
      count: 0,
      selected: true,
    });
  });

  it('leaves out a facet with nothing to choose between', () => {
    const same = [ROWS[0] as ListingRow, ROWS[2] as ListingRow];
    const listing = buildListing(same, DEFINITIONS, choice());
    expect(facet(listing, 'material')).toBeUndefined();
    expect(facet(listing, 'brand')).toBeUndefined();
    expect(facet(listing, 'size_mm')).toBeDefined();
  });

  it('offers no specification filters without definitions', () => {
    const listing = buildListing(ROWS, [], choice({ attr: ['material:Brass'] }));
    expect(listing.filters.facets.map((entry) => entry.code)).toEqual(['brand']);
    expect(listing.filters.total).toBe(4);
  });

  describe('with a category facet, as search results have', () => {
    const MIXED = [
      ...ROWS,
      row('Bolt E', { category: FIXINGS, values: [{ material: 'Steel' }] }),
      row('Bolt F', { category: FIXINGS, brand: SOUTH, values: [{ material: 'Nylon' }] }),
    ];

    it('counts the products of each category', () => {
      const listing = buildListing(MIXED, [], choice(), { categoryFacet: { chosen: undefined } });
      expect(listing.filters.facets[0]).toMatchObject({ kind: 'category', code: 'category' });
      expect(counts(listing, 'category')).toEqual({ fittings: 4, fixings: 2 });
      expect(listing.filters.total).toBe(6);
    });

    it('narrows to the chosen category and still counts the others', () => {
      const listing = buildListing(MIXED, DEFINITIONS, choice({ attr: ['material:Brass'] }), {
        categoryFacet: { chosen: 'fittings' },
      });
      expect(titles(listing.rows)).toEqual(['Hinge B', 'Hinge D']);
      // The specification filter belongs to the chosen category: it does not count against
      // the other one.
      expect(counts(listing, 'category')).toEqual({ fittings: 4, fixings: 2 });
      expect(
        facet(listing, 'category')?.values.find((value) => value.value === 'fittings')?.selected,
      ).toBe(true);
    });

    it('applies the brand filter to the category counts', () => {
      const listing = buildListing(MIXED, [], choice({ brand: ['south'] }), {
        categoryFacet: { chosen: undefined },
      });
      expect(counts(listing, 'category')).toEqual({ fittings: 1, fixings: 1 });
    });

    it('narrows to a subcategory by its own address', () => {
      const sub = { ...row('Sub G', { category: FIXINGS }), categorySlug: 'fixings-small' };
      const listing = buildListing([...MIXED, sub], [], choice(), {
        categoryFacet: { chosen: 'fixings-small' },
      });
      expect(titles(listing.rows)).toEqual(['Sub G']);
    });
  });
});

describe('hasChoice', () => {
  it('is true for any filter, and false for none', () => {
    expect(hasChoice(choice())).toBe(false);
    expect(hasChoice(choice({ brand: ['north'] }))).toBe(true);
    expect(hasChoice(choice({ attr: ['material:Brass'] }))).toBe(true);
    expect(hasChoice(choice({ priceMin: 0 }))).toBe(true);
    expect(hasChoice(choice({ priceMax: 100 }))).toBe(true);
  });
});

describe('sortListing', () => {
  const LIST = [
    row('Washer M10', { price: 12_000, listedAt: '2026-03-01T00:00:00Z' }),
    row('washer M8', { price: 9_000, listedAt: '2026-05-01T00:00:00Z' }),
    row('Anchor', { price: null, listedAt: '2026-04-01T00:00:00Z' }),
    row('Washer M6', { price: 9_000, listedAt: '2026-02-01T00:00:00Z' }),
  ];

  it('keeps the order it was given for no order and for best match', () => {
    expect(sortListing(LIST, undefined)).toEqual(LIST);
    expect(sortListing(LIST, 'relevance')).toEqual(LIST);
  });

  it('orders names as a person would: without regard to case, 6 before 10', () => {
    expect(titles(sortListing(LIST, 'name'))).toEqual([
      'Anchor',
      'Washer M6',
      'washer M8',
      'Washer M10',
    ]);
  });

  it('orders by price either way, with unpriced items last and equals as they came', () => {
    expect(titles(sortListing(LIST, 'price_asc'))).toEqual([
      'washer M8',
      'Washer M6',
      'Washer M10',
      'Anchor',
    ]);
    expect(titles(sortListing(LIST, 'price_desc'))).toEqual([
      'Washer M10',
      'washer M8',
      'Washer M6',
      'Anchor',
    ]);
  });

  it('orders newest first', () => {
    expect(titles(sortListing(LIST, 'newest'))).toEqual([
      'washer M8',
      'Anchor',
      'Washer M10',
      'Washer M6',
    ]);
  });

  it('does not change the list it was given', () => {
    const before = titles(LIST);
    sortListing(LIST, 'name');
    expect(titles(LIST)).toEqual(before);
  });
});

describe('sharedValues', () => {
  it('counts the specification values two products have in common', () => {
    const [a, b, c] = ROWS as [ListingRow, ListingRow, ListingRow, ListingRow];
    expect(sharedValues(a, b)).toBe(1); // 100 mm
    expect(sharedValues(a, c)).toBe(1); // steel
    expect(sharedValues(b, ROWS[3] as ListingRow)).toBe(2); // brass, 75 mm
    expect(sharedValues(a, row('Plain'))).toBe(0);
  });
});
