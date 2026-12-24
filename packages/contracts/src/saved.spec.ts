import { describe, expect, it } from 'vitest';
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from './cart.js';
import {
  CART_ADDITIONS_NOTE,
  CART_ADDITION_ADDED_TEXT,
  CART_ADDITION_REASONS,
  PURCHASE_LIST_LINE_STATES,
  PURCHASE_LIST_LINE_STATE_TEXT,
  PURCHASE_LIST_MAX_LINES,
  PURCHASE_LIST_MAX_LISTS,
  WISHLIST_MAX_ITEMS,
  WISHLIST_NOT_SOLD_TEXT,
  WISHLIST_SIZE_NOT_SOLD_TEXT,
  WISHLIST_STATE_MAX_SLUGS,
  cartAdditionsSchema,
  purchaseListCreateSchema,
  purchaseListLineAddSchema,
  purchaseListLineSchema,
  purchaseListLineUpdateSchema,
  purchaseListRenameSchema,
  purchaseListSchema,
  purchaseListsSchema,
  wishlistItemSchema,
  wishlistSaveSchema,
  wishlistSchema,
  wishlistSizeSchema,
  wishlistStateQuerySchema,
  wishlistStateSchema,
} from './saved.js';

const money = (amountMinor: number) => ({ amountMinor, currency: 'INR' as const });
const ID = '0198c5a0-0000-7000-8000-000000000001';
const WHEN = '2026-12-21T10:00:00.000Z';

const card = {
  slug: 'butt-hinge',
  title: 'Butt hinge',
  sku: 'DEMO-DW-1001',
  category: { slug: 'door-hardware', name: 'Door hardware' },
  brand: null,
  variantCount: 2,
  pack: { quantity: 2, unit: 'piece' as const },
  price: money(24_900),
  saleMode: 'buy' as const,
  demo: true,
};

const size = {
  sku: 'DEMO-DW-1001',
  name: '100 mm',
  pack: { quantity: 2, unit: 'piece' as const },
  price: money(24_900),
  saleMode: 'buy' as const,
  minQuantity: 1,
  quantityStep: 1,
};

describe('wishlistSaveSchema', () => {
  it('takes a product by its slug, with or without a size', () => {
    expect(wishlistSaveSchema.parse({ slug: 'butt-hinge' })).toEqual({ slug: 'butt-hinge' });
    expect(wishlistSaveSchema.parse({ slug: 'butt-hinge', sku: 'DEMO-DW-1001' })).toEqual({
      slug: 'butt-hinge',
      sku: 'DEMO-DW-1001',
    });
  });

  it.each([
    [{}],
    [{ slug: 'Butt Hinge' }],
    [{ slug: 'butt-hinge', sku: 'demo-dw-1001' }],
    [{ slug: '', sku: 'DEMO-DW-1001' }],
  ])('refuses %j', (body) => {
    expect(wishlistSaveSchema.safeParse(body).success).toBe(false);
  });

  it('carries nothing but the product and the size: a price sent with it is dropped', () => {
    const parsed = wishlistSaveSchema.parse({ slug: 'butt-hinge', price: 1, userId: ID });
    expect(parsed).toEqual({ slug: 'butt-hinge' });
  });
});

describe('wishlistSchema', () => {
  it('accepts a saved product with its size', () => {
    const item = { id: ID, savedAt: WHEN, product: card, savedSku: size.sku, size };
    const parsed = wishlistSchema.parse({
      items: [{ ...item, sizeNoLongerSold: false }],
      limit: WISHLIST_MAX_ITEMS,
    });
    expect(parsed.items[0]?.size?.minQuantity).toBe(1);
  });

  it('accepts an entry whose product is no longer sold, which says nothing about it', () => {
    const gone = {
      id: ID,
      savedAt: WHEN,
      product: null,
      savedSku: null,
      size: null,
      sizeNoLongerSold: false,
    };
    expect(wishlistItemSchema.parse(gone).product).toBeNull();
    expect(WISHLIST_NOT_SOLD_TEXT).toMatch(/no longer sold/);
    expect(WISHLIST_SIZE_NOT_SOLD_TEXT).toMatch(/no longer sold/);
  });

  it('states nothing about stock', () => {
    expect(Object.keys(wishlistItemSchema.shape)).toEqual([
      'id',
      'savedAt',
      'product',
      'savedSku',
      'size',
      'sizeNoLongerSold',
    ]);
    expect(Object.keys(wishlistSizeSchema.shape)).toEqual([
      'sku',
      'name',
      'pack',
      'price',
      'saleMode',
      'minQuantity',
      'quantityStep',
    ]);
  });
});

describe('wishlistStateQuerySchema', () => {
  it('reads one slug and several slugs as a list', () => {
    expect(wishlistStateQuerySchema.parse({ slug: 'a' })).toEqual({ slug: ['a'] });
    expect(wishlistStateQuerySchema.parse({ slug: ['a', 'b'] })).toEqual({ slug: ['a', 'b'] });
  });

  it('refuses none, a slug that is not one, and too many', () => {
    expect(wishlistStateQuerySchema.safeParse({}).success).toBe(false);
    expect(wishlistStateQuerySchema.safeParse({ slug: 'Not A Slug' }).success).toBe(false);
    const many = Array.from({ length: WISHLIST_STATE_MAX_SLUGS + 1 }, (_, index) => `p-${index}`);
    expect(wishlistStateQuerySchema.safeParse({ slug: many }).success).toBe(false);
    expect(wishlistStateQuerySchema.safeParse({ slug: many.slice(1) }).success).toBe(true);
  });

  it('answers with the entries only', () => {
    expect(
      wishlistStateSchema.parse({ saved: [{ slug: 'a', itemId: ID, savedSku: null }] }).saved,
    ).toHaveLength(1);
  });
});

describe('purchase list bodies', () => {
  it('trims a name and refuses an empty or an overlong one', () => {
    expect(purchaseListCreateSchema.parse({ name: '  Site A  ' })).toEqual({ name: 'Site A' });
    expect(purchaseListRenameSchema.parse({ name: 'Monthly' })).toEqual({ name: 'Monthly' });
    for (const name of ['', '   ', 'x'.repeat(81)]) {
      expect(purchaseListCreateSchema.safeParse({ name }).success).toBe(false);
      expect(purchaseListRenameSchema.safeParse({ name }).success).toBe(false);
    }
  });

  it('takes a product code and a whole number of packs, as a cart does', () => {
    expect(purchaseListLineAddSchema.parse({ sku: 'DEMO-FF-5001', quantity: 3 })).toEqual({
      sku: 'DEMO-FF-5001',
      quantity: 3,
    });
    for (const quantity of [0, -1, 1.5, MAX_LINE_QUANTITY + 1, '3']) {
      expect(purchaseListLineAddSchema.safeParse({ sku: 'DEMO-FF-5001', quantity }).success).toBe(
        false,
      );
      expect(purchaseListLineUpdateSchema.safeParse({ quantity }).success).toBe(false);
    }
    expect(purchaseListLineUpdateSchema.parse({ quantity: MAX_LINE_QUANTITY })).toEqual({
      quantity: MAX_LINE_QUANTITY,
    });
  });

  it('names no price, total or status: whatever is sent beside the fields is dropped', () => {
    expect(
      purchaseListLineAddSchema.parse({
        sku: 'DEMO-FF-5001',
        quantity: 1,
        unitPriceMinor: 1,
        total: 1,
        state: 'can_buy',
      }),
    ).toEqual({ sku: 'DEMO-FF-5001', quantity: 1 });
  });
});

describe('purchase list limits', () => {
  it('lets a whole list fit into an empty cart', () => {
    expect(PURCHASE_LIST_MAX_LINES).toBeLessThanOrEqual(MAX_CART_LINES);
    expect(PURCHASE_LIST_MAX_LISTS).toBeGreaterThan(0);
  });
});

describe('purchaseListSchema', () => {
  const summary = {
    id: ID,
    name: 'Site A',
    lineCount: 2,
    businessName: null,
    createdAt: WHEN,
    updatedAt: WHEN,
  };

  it('accepts a line that can be bought and one whose size is no longer sold', () => {
    const parsed = purchaseListSchema.parse({
      ...summary,
      canAddToCart: true,
      maxLines: PURCHASE_LIST_MAX_LINES,
      lines: [
        {
          id: ID,
          sku: 'DEMO-DW-1001',
          quantity: 4,
          product: { slug: 'butt-hinge', title: 'Butt hinge', demo: true },
          size: {
            name: '100 mm',
            pack: size.pack,
            price: size.price,
            saleMode: 'buy',
            minQuantity: 1,
            quantityStep: 1,
          },
          state: 'can_buy',
          message: PURCHASE_LIST_LINE_STATE_TEXT.can_buy,
        },
        {
          id: ID,
          sku: 'GONE-1',
          quantity: 1,
          product: null,
          size: null,
          state: 'no_longer_sold',
          message: PURCHASE_LIST_LINE_STATE_TEXT.no_longer_sold,
        },
      ],
    });
    expect(parsed.lines.map((line) => line.state)).toEqual(['can_buy', 'no_longer_sold']);
  });

  it('holds no total and no line total', () => {
    const keys = [
      ...Object.keys(purchaseListSchema.shape),
      ...Object.keys(purchaseListLineSchema.shape),
    ];
    for (const forbidden of ['total', 'subtotal', 'lineTotal', 'unitPrice']) {
      expect(keys).not.toContain(forbidden);
    }
  });

  it('accepts the list of lists with its limits', () => {
    const parsed = purchaseListsSchema.parse({
      items: [{ ...summary, businessName: 'Kaveri Fabrication' }],
      maxLists: PURCHASE_LIST_MAX_LISTS,
      maxLines: PURCHASE_LIST_MAX_LINES,
    });
    expect(parsed.items[0]?.businessName).toBe('Kaveri Fabrication');
  });

  it('has words for every state, and none of them states a number of packs', () => {
    for (const state of PURCHASE_LIST_LINE_STATES) {
      expect(PURCHASE_LIST_LINE_STATE_TEXT[state].length).toBeGreaterThan(10);
      expect(PURCHASE_LIST_LINE_STATE_TEXT[state]).not.toMatch(/\d/);
    }
  });
});

describe('cartAdditionsSchema', () => {
  const added = {
    sku: 'DEMO-DW-1001',
    title: 'Butt hinge',
    variantName: '100 mm',
    demo: true,
    quantity: 2,
    added: true,
    reason: null,
    message: CART_ADDITION_ADDED_TEXT,
    cartQuantity: 2,
  };

  it('accepts a line that was added and one that was not, each in words', () => {
    const parsed = cartAdditionsSchema.parse({
      lines: [
        added,
        {
          ...added,
          sku: 'GONE-1',
          title: null,
          variantName: null,
          demo: false,
          added: false,
          reason: 'NO_LONGER_SOLD',
          message: 'This size is no longer sold in the store.',
          cartQuantity: null,
        },
      ],
      added: 1,
      notAdded: 1,
      cartLines: 1,
    });
    expect(parsed.lines.map((line) => line.added)).toEqual([true, false]);
  });

  it('refuses a reason it does not know and a line without words', () => {
    const base = { lines: [added], added: 1, notAdded: 0, cartLines: 1 };
    expect(
      cartAdditionsSchema.safeParse({ ...base, lines: [{ ...added, reason: 'CHARGED' }] }).success,
    ).toBe(false);
    expect(
      cartAdditionsSchema.safeParse({ ...base, lines: [{ ...added, message: '' }] }).success,
    ).toBe(false);
    expect(CART_ADDITION_REASONS).toHaveLength(4);
  });

  it('answers with nothing about an order, a payment or an amount', () => {
    const keys = [
      ...Object.keys(cartAdditionsSchema.shape),
      ...Object.keys(cartAdditionsSchema.shape.lines.element.shape),
    ];
    for (const forbidden of ['order', 'orderId', 'payment', 'total', 'price', 'charged']) {
      expect(keys).not.toContain(forbidden);
    }
    expect(CART_ADDITIONS_NOTE).toMatch(/Nothing has been ordered and nothing has been charged/);
  });
});
