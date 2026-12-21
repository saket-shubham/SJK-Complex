import { PRODUCT_SORTS, SEARCH_SORTS, type ListingFilters, type SearchSort } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  LIST_PAGE_SIZE,
  activeFilters,
  apiListingParams,
  hasFilters,
  isPlain,
  listingHref,
  listingSummary,
  pageCountOf,
  readListingState,
  withoutFilters,
  type ListingState,
} from './listing';

const CATEGORY_SORTS: readonly SearchSort[] = ['relevance', ...PRODUCT_SORTS];
const read = (query: string, sorts = CATEGORY_SORTS): ListingState =>
  readListingState(new URLSearchParams(query), sorts);
const PLAIN: ListingState = {
  sort: undefined,
  brand: [],
  attr: [],
  priceMin: undefined,
  priceMax: undefined,
  page: 1,
};

describe('readListingState', () => {
  it('reads nothing from an address without choices', () => {
    expect(read('')).toEqual(PLAIN);
    expect(isPlain(read(''))).toBe(true);
  });

  it('reads every choice', () => {
    expect(
      read(
        'sort=price_asc&brand=northfield-demo&brand=plainline-demo&attr=material%3ABrass&attr=size_mm%3A100&price_min=100&price_max=500&page=3',
      ),
    ).toEqual({
      sort: 'price_asc',
      brand: ['northfield-demo', 'plainline-demo'],
      attr: ['material:Brass', 'size_mm:100'],
      priceMin: 100,
      priceMax: 500,
      page: 3,
    });
  });

  it.each([
    ['an order the page does not offer', 'sort=popular'],
    ["the page's own order", 'sort=relevance'],
    ['a brand that is not an address', 'brand=Bad%20Brand&brand=..%2F..'],
    ['a filter that is not code and value', 'attr=material&attr=%3ABrass&attr=Material%3ABrass'],
    ['a price that is not whole rupees', 'price_min=1.5&price_max=-3'],
    ['a price with letters', 'price_min=cheap&price_max=1e3'],
    ['a price beyond the limit', 'price_max=999999999'],
    ['a page that is not a number', 'page=two'],
    ['page zero', 'page=0'],
    ['a page beyond anything real', 'page=99999999'],
    ['an empty value', 'sort=&brand=&attr=&price_min=&page='],
  ])('leaves out %s', (_name, query) => {
    expect(read(query)).toEqual(PLAIN);
  });

  it('keeps what is valid beside what is not', () => {
    const state = read('attr=material%3ABrass&attr=nonsense&brand=ok-brand&brand=NOT+OK&page=x');
    expect(state.attr).toEqual(['material:Brass']);
    expect(state.brand).toEqual(['ok-brand']);
    expect(state.page).toBe(1);
  });

  it('counts a repeated value once, and no more values than the API takes', () => {
    expect(read('brand=a&brand=a&brand=b').brand).toEqual(['a', 'b']);
    const many = Array.from({ length: 40 }, (_, n) => `attr=size_mm%3A${String(n)}`).join('&');
    expect(read(many).attr).toHaveLength(20);
  });

  it('accepts best match as an order only where it is not the page’s own', () => {
    expect(read('sort=relevance', SEARCH_SORTS).sort).toBeUndefined();
    expect(read('sort=newest', SEARCH_SORTS).sort).toBe('newest');
    expect(read('sort=relevance', ['name', 'relevance']).sort).toBe('relevance');
  });
});

describe('listingHref', () => {
  it('is the bare address when nothing is chosen', () => {
    expect(listingHref('/c/fasteners-fixings', PLAIN)).toBe('/c/fasteners-fixings');
  });

  it('writes the choices so that reading them back gives the same choices', () => {
    const state: ListingState = {
      sort: 'newest',
      brand: ['northfield-demo'],
      attr: ['material:Stainless steel', 'size:200 × 250 mm', 'thread_size:M8'],
      priceMin: 50,
      priceMax: 900,
      page: 2,
    };
    const href = listingHref('/c/x', state);
    expect(href.startsWith('/c/x?')).toBe(true);
    expect(read(href.slice(href.indexOf('?') + 1))).toEqual(state);
  });

  it('puts the page’s own parameters first and leaves out empty ones', () => {
    expect(listingHref('/search', { ...PLAIN, page: 2 }, { q: 'hex bolt', category: '' })).toBe(
      '/search?q=hex+bolt&page=2',
    );
    expect(listingHref('/search', PLAIN, { q: 'a&b=c', category: 'fixings' })).toBe(
      '/search?q=a%26b%3Dc&category=fixings',
    );
  });

  it('has no page parameter for the first page', () => {
    expect(listingHref('/c/x', { ...PLAIN, sort: 'name', page: 1 })).toBe('/c/x?sort=name');
  });
});

describe('apiListingParams', () => {
  it('asks in paise, and always for a page of the site’s size', () => {
    const params = apiListingParams({ ...PLAIN, priceMin: 100, priceMax: 250, page: 2 });
    expect(Object.fromEntries(params)).toEqual({
      priceMin: '10000',
      priceMax: '25000',
      page: '2',
      pageSize: String(LIST_PAGE_SIZE),
    });
  });

  it('repeats brands and specification filters and names the order', () => {
    const params = apiListingParams({
      ...PLAIN,
      sort: 'price_desc',
      brand: ['a', 'b'],
      attr: ['material:Brass', 'size_mm:100'],
    });
    expect(params.getAll('brand')).toEqual(['a', 'b']);
    expect(params.getAll('attr')).toEqual(['material:Brass', 'size_mm:100']);
    expect(params.get('sort')).toBe('price_desc');
    expect(params.has('price_min')).toBe(false);
  });
});

describe('hasFilters, isPlain and withoutFilters', () => {
  it('tell an order and a page apart from a filter', () => {
    expect(hasFilters({ ...PLAIN, sort: 'name', page: 4 })).toBe(false);
    expect(isPlain({ ...PLAIN, sort: 'name' })).toBe(false);
    expect(isPlain({ ...PLAIN, page: 2 })).toBe(false);
    expect(hasFilters({ ...PLAIN, priceMin: 0 })).toBe(true);
    expect(hasFilters({ ...PLAIN, attr: ['a_b:c'] })).toBe(true);
  });

  it('clear the filters, keep the order and go back to the first page', () => {
    expect(
      withoutFilters({
        sort: 'name',
        brand: ['a'],
        attr: ['material:Brass'],
        priceMin: 1,
        priceMax: 2,
        page: 5,
      }),
    ).toEqual({ ...PLAIN, sort: 'name' });
  });
});

describe('activeFilters', () => {
  const FILTERS: ListingFilters = {
    facets: [
      {
        kind: 'category',
        code: 'category',
        label: 'Category',
        unit: null,
        values: [{ value: 'fixings', label: 'Fixings', count: 3, selected: true }],
      },
      {
        kind: 'brand',
        code: 'brand',
        label: 'Brand',
        unit: null,
        values: [
          { value: 'north', label: 'North (demo brand)', count: 2, selected: true },
          { value: 'south', label: 'South', count: 1, selected: false },
        ],
      },
      {
        kind: 'attribute',
        code: 'size_mm',
        label: 'Size',
        unit: 'mm',
        values: [
          { value: '100', label: '100', count: 2, selected: true },
          { value: '150', label: '150', count: 1, selected: true },
        ],
      },
    ],
    priceRange: null,
    total: 2,
  };
  const STATE: ListingState = {
    sort: 'name',
    brand: ['north'],
    attr: ['size_mm:100', 'size_mm:150', 'colour:Red'],
    priceMin: 100,
    priceMax: undefined,
    page: 3,
  };

  it('lists what the API confirmed, with units and in the panel’s order', () => {
    expect(activeFilters(STATE, FILTERS).map((filter) => filter.label)).toEqual([
      'Brand: North (demo brand)',
      'Size: 100 mm',
      'Size: 150 mm',
      'From ₹100',
    ]);
  });

  it('takes one filter off at a time and goes back to the first page', () => {
    const [brand, size] = activeFilters(STATE, FILTERS);
    expect(brand?.without).toEqual({ ...STATE, brand: [], page: 1 });
    expect(size?.without.attr).toEqual(['size_mm:150', 'colour:Red']);
    expect(size?.without.sort).toBe('name');
    const price = activeFilters(STATE, FILTERS).at(-1);
    expect(price?.without.priceMin).toBeUndefined();
  });

  it('names both ends of a price range', () => {
    const labels = activeFilters(
      { ...PLAIN, priceMin: 5, priceMax: 20 },
      { ...FILTERS, facets: [] },
    );
    expect(labels.map((filter) => filter.label)).toEqual(['From ₹5', 'Up to ₹20']);
  });

  it('has unique keys', () => {
    const keys = activeFilters({ ...STATE, priceMax: 900 }, FILTERS).map((filter) => filter.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('listingSummary and pageCountOf', () => {
  it('says how many, and which of them when there is more than a page', () => {
    expect(listingSummary(1, 0, 0)).toBe('No products');
    expect(listingSummary(1, 1, 1)).toBe('1 product');
    expect(listingSummary(1, 7, 7)).toBe('7 products');
    expect(listingSummary(1, 24, 31)).toBe('Showing 1 to 24 of 31 products');
    expect(listingSummary(2, 7, 31)).toBe('Showing 25 to 31 of 31 products');
  });

  it('counts pages, and never fewer than one', () => {
    expect(pageCountOf(0)).toBe(1);
    expect(pageCountOf(24)).toBe(1);
    expect(pageCountOf(25)).toBe(2);
    expect(pageCountOf(240)).toBe(10);
  });
});
