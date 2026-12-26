import { describe, expect, it } from 'vitest';
import {
  MAX_FILTER_PRICE_MINOR,
  MAX_FILTER_VALUES,
  SEARCH_QUERY_MAX_LENGTH,
  attributeFilterSchema,
  categoryFiltersQuerySchema,
  formatAttributeFilter,
  listingFiltersSchema,
  moneySchema,
  packSchema,
  parseAttributeFilter,
  productDetailSchema,
  productListQuerySchema,
  productSummarySchema,
  relatedProductsSchema,
  searchQuerySchema,
  searchResponseSchema,
  slugSchema,
  suggestQuerySchema,
  suggestResponseSchema,
} from './catalogue.js';

describe('slugSchema', () => {
  it.each(['fasteners-fixings', 'hex-bolt-m8-40mm-zinc', 'a', '2024'])('accepts %s', (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each([
    ['upper case', 'Fasteners'],
    ['a space', 'door fittings'],
    ['a leading hyphen', '-bolts'],
    ['a trailing hyphen', 'bolts-'],
    ['a double hyphen', 'hex--bolt'],
    ['a path separator', 'a/b'],
    ['a dot', '..'],
    ['nothing', ''],
    ['more than 80 characters', 'a'.repeat(81)],
  ])('rejects %s', (_name, slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(false);
  });
});

describe('moneySchema', () => {
  it('accepts whole paise in rupees', () => {
    expect(moneySchema.parse({ amountMinor: 24_000, currency: 'INR' })).toEqual({
      amountMinor: 24_000,
      currency: 'INR',
    });
  });

  it.each([
    ['a fraction of a paisa', { amountMinor: 240.5, currency: 'INR' }],
    ['a negative amount', { amountMinor: -1, currency: 'INR' }],
    ['an amount written as text', { amountMinor: '24000', currency: 'INR' }],
    ['another currency', { amountMinor: 100, currency: 'USD' }],
  ])('rejects %s', (_name, value) => {
    expect(moneySchema.safeParse(value).success).toBe(false);
  });
});

describe('packSchema', () => {
  it('needs at least one whole item in a pack', () => {
    expect(packSchema.safeParse({ quantity: 50, unit: 'piece' }).success).toBe(true);
    expect(packSchema.safeParse({ quantity: 0, unit: 'piece' }).success).toBe(false);
    expect(packSchema.safeParse({ quantity: 1.5, unit: 'metre' }).success).toBe(false);
    expect(packSchema.safeParse({ quantity: 1, unit: 'dozen' }).success).toBe(false);
  });
});

describe('productSummarySchema', () => {
  const product = {
    slug: 'hex-bolt-m8-40mm-zinc',
    title: 'Hex bolt M8 × 40 mm, zinc plated',
    sku: 'DEMO-FF-5001',
    category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
    brand: { slug: 'northfield-demo', name: 'Northfield (demo brand)' },
    variantCount: 2,
    pack: { quantity: 50, unit: 'piece' },
    price: { amountMinor: 24_000, currency: 'INR' },
    saleMode: 'buy',
    demo: true,
  };

  it('accepts a product card', () => {
    expect(productSummarySchema.parse(product)).toEqual(product);
  });

  it('accepts a product without a brand, and one that is sold on quotation only', () => {
    const quoted = { ...product, brand: null, saleMode: 'quote_only' };
    expect(productSummarySchema.parse(quoted)).toEqual(quoted);
  });

  it.each([
    ['no sizes at all', { variantCount: 0 }],
    ['a way of selling the store does not have', { saleMode: 'auction' }],
    ['a brand that is only a name', { brand: 'Northfield' }],
  ])('rejects %s', (_name, change) => {
    expect(productSummarySchema.safeParse({ ...product, ...change }).success).toBe(false);
  });

  it('accepts a picture of this site, and no address elsewhere', () => {
    const image = { url: '/api/v1/media/a.png', alt: 'A bolt', width: 8, height: 6, standIn: true };
    expect(productSummarySchema.parse({ ...product, image })).toEqual({ ...product, image });
    const elsewhere = { ...image, url: 'https://shop.example/a.png' };
    expect(productSummarySchema.safeParse({ ...product, image: elsewhere }).success).toBe(false);
  });

  it('requires the demo marker, so sample data can never go unlabelled', () => {
    const { demo: _demo, ...unmarked } = product;
    expect(productSummarySchema.safeParse(unmarked).success).toBe(false);
  });
});

describe('productListQuerySchema', () => {
  it('fills in the first page of 24 when nothing is asked for', () => {
    expect(productListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 24,
      brand: [],
      attr: [],
    });
  });

  it('reads the text values of a query string', () => {
    expect(
      productListQuerySchema.parse({
        category: 'plumbing-fittings',
        featured: 'true',
        page: '2',
        pageSize: '10',
      }),
    ).toEqual({
      category: 'plumbing-fittings',
      featured: true,
      page: 2,
      pageSize: 10,
      brand: [],
      attr: [],
    });
    expect(productListQuerySchema.parse({ featured: 'false' }).featured).toBe(false);
  });

  it.each([
    ['a page below 1', { page: '0' }],
    ['a page that is not a number', { page: 'two' }],
    ['a page size above 100', { pageSize: '101' }],
    ['a featured value other than true or false', { featured: 'yes' }],
    ['a category that is not a slug', { category: 'Plumbing Fittings' }],
    ['an order the store does not have', { sort: 'popularity' }],
    ['a brand that is not a slug', { brand: 'Northfield (demo)' }],
    ['a filter without a value', { attr: 'material:' }],
    ['a filter without a code', { attr: ':Brass' }],
    ['a filter given as an object', { attr: { material: 'Brass' } }],
    ['a price that is not a number', { priceMin: 'cheap' }],
    ['a price with a fraction of a paisa', { priceMax: '10.5' }],
    ['a price below zero', { priceMin: '-1' }],
    ['a price above the limit', { priceMax: String(MAX_FILTER_PRICE_MINOR + 1) }],
    [
      'more filter values than the limit',
      { attr: Array.from({ length: MAX_FILTER_VALUES + 1 }, (_, n) => `size_mm:${String(n)}`) },
    ],
  ])('rejects %s', (_name, query) => {
    expect(productListQuerySchema.safeParse(query).success).toBe(false);
  });

  it('reads one filter value as a list of one, and several as they come', () => {
    const one = productListQuerySchema.parse({ brand: 'plainline-demo', attr: 'material:Brass' });
    expect(one.brand).toEqual(['plainline-demo']);
    expect(one.attr).toEqual(['material:Brass']);

    const several = productListQuerySchema.parse({
      attr: ['material:Brass', 'material:Stainless steel', 'size_mm:100'],
      sort: 'price_asc',
      priceMin: '10000',
      priceMax: '50000',
    });
    expect(several.attr).toHaveLength(3);
    expect(several.sort).toBe('price_asc');
    expect(several.priceMin).toBe(10_000);
    expect(several.priceMax).toBe(50_000);
  });

  it('leaves the order out unless one is asked for', () => {
    expect(productListQuerySchema.parse({}).sort).toBeUndefined();
  });
});

describe('attributeFilterSchema', () => {
  it.each(['material:Stainless steel', 'size_mm:100', 'soft_close:Yes', 'size:200 × 250 mm'])(
    'accepts %s',
    (text) => {
      expect(attributeFilterSchema.safeParse(text).success).toBe(true);
    },
  );

  it.each([
    ['no colon', 'material'],
    ['a code in capitals', 'Material:Brass'],
    ['a code that starts with a digit', '1size:4'],
    ['a value that is only spaces', 'material:   '],
    ['a value that starts with a space', 'material: Brass'],
    ['a value above 160 characters', `material:${'a'.repeat(161)}`],
    ['a code above 40 characters', `${'a'.repeat(41)}:x`],
  ])('rejects %s', (_name, text) => {
    expect(attributeFilterSchema.safeParse(text).success).toBe(false);
  });

  it('splits at the first colon only, so a value may hold one', () => {
    expect(parseAttributeFilter('thread_size:M8:fine')).toEqual({
      code: 'thread_size',
      value: 'M8:fine',
    });
    const filter = { code: 'material', value: 'Stainless steel' };
    expect(parseAttributeFilter(formatAttributeFilter(filter))).toEqual(filter);
  });
});

describe('categoryFiltersQuerySchema', () => {
  it('takes the same filters as a product list, and nothing about pages', () => {
    expect(categoryFiltersQuerySchema.parse({ brand: 'plainline-demo' })).toEqual({
      brand: ['plainline-demo'],
      attr: [],
    });
  });
});

describe('listingFiltersSchema', () => {
  const filters = {
    facets: [
      {
        kind: 'attribute',
        code: 'size_mm',
        label: 'Size',
        unit: 'mm',
        values: [{ value: '100', label: '100', count: 2, selected: true }],
      },
    ],
    priceRange: {
      min: { amountMinor: 9_000, currency: 'INR' },
      max: { amountMinor: 88_000, currency: 'INR' },
    },
    total: 2,
  };

  it('accepts facets with counts and a price range', () => {
    expect(listingFiltersSchema.parse(filters)).toEqual(filters);
    expect(listingFiltersSchema.safeParse({ ...filters, priceRange: null }).success).toBe(true);
  });

  it('rejects a kind of facet the store does not have', () => {
    const facets = [{ ...filters.facets[0], kind: 'rating' }];
    expect(listingFiltersSchema.safeParse({ ...filters, facets }).success).toBe(false);
  });
});

describe('productDetailSchema', () => {
  const detail = {
    slug: 'hex-nut-zinc',
    title: 'Hex nut, zinc plated',
    sku: 'DEMO-FF-5004-M6',
    category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
    brand: null,
    variantCount: 1,
    pack: { quantity: 100, unit: 'piece' },
    price: { amountMinor: 9_000, currency: 'INR' },
    saleMode: 'buy',
    demo: true,
    description: '',
    specifications: [{ code: 'material', label: 'Material', value: 'Mild steel', unit: null }],
    specificationFields: [
      { code: 'material', label: 'Material', unit: null },
      { code: 'length_mm', label: 'Length', unit: 'mm' },
    ],
    variants: [
      {
        sku: 'DEMO-FF-5004-M6',
        name: 'M6',
        pack: { quantity: 100, unit: 'piece' },
        price: { amountMinor: 9_000, currency: 'INR' },
        saleMode: 'buy',
        minQuantity: 1,
        quantityStep: 1,
        specifications: [],
        priceTiers: [],
        availability: 'in_stock',
      },
    ],
    unavailableVariants: [
      {
        sku: 'DEMO-FF-5004-M12',
        name: 'M12',
        pack: { quantity: 100, unit: 'piece' },
        specifications: [],
      },
    ],
    images: [],
  };

  it('accepts a product with a size that is shown as unavailable', () => {
    expect(productDetailSchema.parse(detail)).toEqual(detail);
  });

  it('keeps no price on a size that is unavailable, even if one is sent', () => {
    const [unavailable] = detail.unavailableVariants;
    const withPrice = { ...unavailable, price: { amountMinor: 1, currency: 'INR' } };
    const parsed = productDetailSchema.parse({ ...detail, unavailableVariants: [withPrice] });
    expect(parsed.unavailableVariants[0]).not.toHaveProperty('price');
  });

  it('needs the list of specifications the category asks for', () => {
    const { specificationFields: _fields, ...without } = detail;
    expect(productDetailSchema.safeParse(without).success).toBe(false);
  });
});

describe('searchQuerySchema', () => {
  it('trims the search text', () => {
    expect(searchQuerySchema.parse({ q: '  hex bolt ' }).q).toBe('hex bolt');
  });

  it('orders by best match unless another order is asked for', () => {
    expect(searchQuerySchema.parse({ q: 'bolt' }).sort).toBe('relevance');
    expect(searchQuerySchema.parse({ q: 'bolt', sort: 'price_desc' }).sort).toBe('price_desc');
    expect(searchQuerySchema.safeParse({ q: 'bolt', sort: 'best' }).success).toBe(false);
  });

  it('takes a category and the filters of a product list', () => {
    const query = searchQuerySchema.parse({
      q: 'bolt',
      category: 'fasteners-fixings',
      attr: 'thread_size:M8',
    });
    expect(query.category).toBe('fasteners-fixings');
    expect(query.attr).toEqual(['thread_size:M8']);
    expect(searchQuerySchema.safeParse({ q: 'bolt', category: 'Fasteners' }).success).toBe(false);
  });

  it('rejects an empty or blank search', () => {
    expect(searchQuerySchema.safeParse({}).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: '' }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
  });

  it('rejects a search longer than the limit instead of cutting it', () => {
    expect(searchQuerySchema.safeParse({ q: 'a'.repeat(SEARCH_QUERY_MAX_LENGTH) }).success).toBe(
      true,
    );
    expect(
      searchQuerySchema.safeParse({ q: 'a'.repeat(SEARCH_QUERY_MAX_LENGTH + 1) }).success,
    ).toBe(false);
  });
});

describe('searchResponseSchema', () => {
  const response = {
    query: 'hinje',
    correctedQuery: 'hinge',
    categories: [],
    products: { items: [], page: 1, pageSize: 24, total: 0 },
    filters: { facets: [], priceRange: null, total: 0 },
  };

  it('says which spelling the results are for', () => {
    expect(searchResponseSchema.parse(response)).toEqual(response);
    expect(searchResponseSchema.safeParse({ ...response, correctedQuery: null }).success).toBe(
      true,
    );
  });

  it('cannot leave out whether the spelling was changed', () => {
    const { correctedQuery: _corrected, ...without } = response;
    expect(searchResponseSchema.safeParse(without).success).toBe(false);
  });
});

describe('suggestQuerySchema', () => {
  it('needs two characters after trimming', () => {
    expect(suggestQuerySchema.parse({ q: ' hi ' }).q).toBe('hi');
    expect(suggestQuerySchema.safeParse({ q: ' h ' }).success).toBe(false);
    expect(suggestQuerySchema.safeParse({}).success).toBe(false);
    expect(
      suggestQuerySchema.safeParse({ q: 'a'.repeat(SEARCH_QUERY_MAX_LENGTH + 1) }).success,
    ).toBe(false);
  });
});

describe('suggestResponseSchema', () => {
  it('requires the demo marker on every suggested product', () => {
    const product = { slug: 'hex-nut-zinc', title: 'Hex nut', sku: 'DEMO-FF-5004-M6' };
    const response = { query: 'hex', categories: [], products: [{ ...product, demo: true }] };
    expect(suggestResponseSchema.parse(response)).toEqual(response);
    expect(suggestResponseSchema.safeParse({ ...response, products: [product] }).success).toBe(
      false,
    );
  });
});

describe('relatedProductsSchema', () => {
  it('names the rule the list was made by', () => {
    const related = {
      rule: 'same_category',
      category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
      items: [],
    };
    expect(relatedProductsSchema.parse(related)).toEqual(related);
    expect(relatedProductsSchema.safeParse({ ...related, rule: 'bought_together' }).success).toBe(
      false,
    );
  });
});
