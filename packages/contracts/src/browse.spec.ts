import { describe, expect, it } from 'vitest';
import {
  COLLECTION_CHOSEN_BY,
  COLLECTION_CHOSEN_BY_TEXT,
  COLLECTION_MAX_PRODUCTS,
  COLLECTION_STATUSES,
  COLLECTION_STATUS_LABELS,
  COMPARE_MAX_PRODUCTS,
  NOT_SPECIFIED_TEXT,
  adminCollectionDetailSchema,
  brandCardSchema,
  brandPageQuerySchema,
  brandPageSchema,
  collectionCardSchema,
  collectionCreateSchema,
  collectionOrderSchema,
  collectionPageQuerySchema,
  collectionPageSchema,
  collectionProductAddSchema,
  collectionUpdateSchema,
  collectionVisibilitySchema,
  compareQuerySchema,
  compareResponseSchema,
} from './browse.js';
import { MAX_FILTER_VALUES } from './catalogue.js';

const money = (amountMinor: number) => ({ amountMinor, currency: 'INR' as const });
const ID = '0198c5a0-0000-7000-8000-000000000001';
const OTHER_ID = '0198c5a0-0000-7000-8000-000000000002';
const WHEN = '2026-12-21T10:00:00.000Z';

const card = {
  slug: 'butt-hinge',
  title: 'Butt hinge',
  sku: 'DEMO-DW-1001',
  category: { slug: 'door-hardware', name: 'Door hardware' },
  brand: { slug: 'northfield-demo', name: 'Northfield (Demo)' },
  variantCount: 1,
  pack: { quantity: 2, unit: 'piece' as const },
  price: money(24_900),
  saleMode: 'buy' as const,
  demo: true,
};
const page = { items: [card], page: 1, pageSize: 24, total: 1 };
const brand = { slug: 'northfield-demo', name: 'Northfield (Demo)', productCount: 1, demo: true };
const collection = {
  slug: 'fit-a-door',
  title: 'Fit a door',
  summary: 'What a carpenter needs to hang one internal door.',
  productCount: 1,
  demo: true,
};

describe('brands', () => {
  it('lists a brand only with a product the public can see', () => {
    expect(brandCardSchema.parse(brand)).toEqual(brand);
    expect(brandCardSchema.safeParse({ ...brand, productCount: 0 }).success).toBe(false);
  });

  it('reads the query of a brand page as a category list is read, without the brand', () => {
    expect(brandPageQuerySchema.parse({})).toEqual({ attr: [], page: 1, pageSize: 24 });
    expect(
      brandPageQuerySchema.parse({
        category: 'door-hardware',
        sort: 'price_asc',
        attr: 'material:Brass',
        priceMin: '100',
        page: '2',
        pageSize: '12',
      }),
    ).toEqual({
      category: 'door-hardware',
      sort: 'price_asc',
      attr: ['material:Brass'],
      priceMin: 100,
      page: 2,
      pageSize: 12,
    });
    expect(Object.keys(brandPageQuerySchema.shape)).not.toContain('brand');
    expect(Object.keys(brandPageQuerySchema.shape)).not.toContain('featured');
    expect(brandPageQuerySchema.safeParse({ sort: 'popular' }).success).toBe(false);
  });

  it('answers with the brand, a page of cards and the filters', () => {
    const parsed = brandPageSchema.parse({
      brand,
      products: page,
      filters: { facets: [], priceRange: { min: money(100), max: money(200) }, total: 1 },
    });
    expect(parsed.products.items[0]?.slug).toBe('butt-hinge');
  });
});

describe('collections for the public', () => {
  it('says who chose the products, and that is the store’s staff', () => {
    const parsed = collectionPageSchema.parse({
      collection,
      chosenBy: COLLECTION_CHOSEN_BY,
      products: page,
    });
    expect(parsed.chosenBy).toBe('store_staff');
    expect(
      collectionPageSchema.safeParse({ collection, chosenBy: 'customers', products: page }).success,
    ).toBe(false);
    expect(COLLECTION_CHOSEN_BY_TEXT).not.toMatch(/popular|recommended|best|top/i);
  });

  it('lists a collection only with a product the public can see', () => {
    expect(collectionCardSchema.safeParse({ ...collection, productCount: 0 }).success).toBe(false);
  });

  it('pages and sorts, and takes no filter', () => {
    expect(collectionPageQuerySchema.parse({})).toEqual({ page: 1, pageSize: 24 });
    expect(collectionPageQuerySchema.parse({ sort: 'name', page: '3' })).toEqual({
      sort: 'name',
      page: 3,
      pageSize: 24,
    });
    expect(Object.keys(collectionPageQuerySchema.shape).sort()).toEqual([
      'page',
      'pageSize',
      'sort',
    ]);
  });
});

describe('collections in the back office', () => {
  const wording = {
    title: 'Fit a door',
    summary: 'What a carpenter needs to hang one internal door.',
    sortOrder: 0,
  };

  it('creates a collection from its wording, with a slug only if one is given', () => {
    expect(collectionCreateSchema.parse(wording)).toEqual(wording);
    expect(collectionCreateSchema.parse({ ...wording, slug: 'fit-a-door', demo: true })).toEqual({
      ...wording,
      slug: 'fit-a-door',
      demo: true,
    });
  });

  it.each([
    [{ ...wording, title: 'x' }],
    [{ ...wording, summary: 'short' }],
    [{ ...wording, summary: 'x'.repeat(301) }],
    [{ ...wording, sortOrder: -1 }],
    [{ ...wording, slug: 'Fit A Door' }],
  ])('refuses %j', (body) => {
    expect(collectionCreateSchema.safeParse(body).success).toBe(false);
  });

  it('cannot set the status when creating or editing: a new collection is hidden', () => {
    expect(collectionCreateSchema.parse({ ...wording, status: 'shown' })).toEqual(wording);
    expect(collectionUpdateSchema.parse({ ...wording, status: 'shown', slug: 'other' })).toEqual(
      wording,
    );
  });

  it('shows and hides with a reason', () => {
    expect(
      collectionVisibilitySchema.parse({ status: 'shown', reason: 'Checked by the owner' }),
    ).toEqual({ status: 'shown', reason: 'Checked by the owner' });
    expect(collectionVisibilitySchema.safeParse({ status: 'shown' }).success).toBe(false);
    expect(collectionVisibilitySchema.safeParse({ status: 'shown', reason: 'ok' }).success).toBe(
      false,
    );
    expect(
      collectionVisibilitySchema.safeParse({ status: 'gone', reason: 'A reason' }).success,
    ).toBe(false);
    for (const status of COLLECTION_STATUSES) {
      expect(COLLECTION_STATUS_LABELS[status].length).toBeGreaterThan(0);
    }
  });

  it('adds a product by a product code and orders by references', () => {
    expect(collectionProductAddSchema.parse({ sku: 'DEMO-DW-1001' })).toEqual({
      sku: 'DEMO-DW-1001',
    });
    expect(collectionProductAddSchema.safeParse({ sku: 'demo dw' }).success).toBe(false);
    expect(collectionOrderSchema.parse({ productIds: [ID, OTHER_ID] }).productIds).toHaveLength(2);
    expect(collectionOrderSchema.safeParse({ productIds: [] }).success).toBe(false);
    expect(collectionOrderSchema.safeParse({ productIds: ['not-a-reference'] }).success).toBe(
      false,
    );
    const tooMany = Array.from({ length: COLLECTION_MAX_PRODUCTS + 1 }, () => ID);
    expect(collectionOrderSchema.safeParse({ productIds: tooMany }).success).toBe(false);
  });

  it('shows staff which products the public cannot see', () => {
    const parsed = adminCollectionDetailSchema.parse({
      id: ID,
      slug: 'fit-a-door',
      ...wording,
      status: 'hidden',
      demo: true,
      productCount: 2,
      publicCount: 1,
      updatedAt: WHEN,
      maxProducts: COLLECTION_MAX_PRODUCTS,
      products: [
        {
          productId: ID,
          slug: 'butt-hinge',
          title: 'Butt hinge',
          sku: 'DEMO-DW-1001',
          demo: true,
          isPublic: true,
        },
        {
          productId: OTHER_ID,
          slug: 'a-draft',
          title: 'A draft',
          sku: null,
          demo: true,
          isPublic: false,
        },
      ],
    });
    expect(parsed.products.map((product) => product.isPublic)).toEqual([true, false]);
  });
});

describe('comparison', () => {
  it('reads one slug and several as a list, and none as an empty one', () => {
    expect(compareQuerySchema.parse({})).toEqual({ slug: [] });
    expect(compareQuerySchema.parse({ slug: 'a' })).toEqual({ slug: ['a'] });
    expect(compareQuerySchema.parse({ slug: ['a', 'b', 'c', 'd', 'e'] }).slug).toHaveLength(5);
  });

  it('refuses text that is not a slug and more slugs than a query may repeat', () => {
    expect(compareQuerySchema.safeParse({ slug: 'Not A Slug' }).success).toBe(false);
    const many = Array.from({ length: MAX_FILTER_VALUES + 1 }, (_, index) => `p-${index}`);
    expect(compareQuerySchema.safeParse({ slug: many }).success).toBe(false);
  });

  it('answers with a cell for each product in every row', () => {
    const parsed = compareResponseSchema.parse({
      products: [card, { ...card, slug: 'tee-hinge' }],
      rows: [
        {
          code: 'material',
          label: 'Material',
          unit: null,
          cells: [
            { values: ['Brass'], text: 'Brass' },
            { values: [], text: NOT_SPECIFIED_TEXT },
          ],
        },
      ],
      dropped: [{ slug: 'gone', reason: 'not_found' }],
    });
    expect(parsed.rows[0]?.cells).toHaveLength(2);
    expect(parsed.rows[0]?.cells[1]?.text).toBe('Not specified');
  });

  it('compares at most four products and states nothing about stock', () => {
    const five = Array.from({ length: COMPARE_MAX_PRODUCTS + 1 }, (_, index) => ({
      ...card,
      slug: `p-${index}`,
    }));
    expect(compareResponseSchema.safeParse({ products: five, rows: [], dropped: [] }).success).toBe(
      false,
    );
    expect(COMPARE_MAX_PRODUCTS).toBe(4);
    expect(Object.keys(compareResponseSchema.shape)).toEqual(['products', 'rows', 'dropped']);
    expect(
      compareResponseSchema.safeParse({
        products: [],
        rows: [],
        dropped: [{ slug: 'p', reason: 'out_of_stock' }],
      }).success,
    ).toBe(false);
  });
});
