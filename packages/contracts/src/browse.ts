import { z } from 'zod';
import {
  MAX_FILTER_VALUES,
  listingFiltersSchema,
  productListQuerySchema,
  productPageSchema,
  productSummarySchema,
  skuSchema,
  slugSchema,
} from './catalogue.js';
import { changeReasonSchema } from './catalogue-admin.js';

// More ways into the catalogue (Phase 11): the pages of approved brands, collections that
// the store's staff put together ("shop by requirement"), and a comparison of products side
// by side.
//
// Each of them only finds products. What the public may see is decided where every other
// list decides it (PUBLIC_PRODUCT in the API), a card is the card of every other list, and
// nothing is called "popular", "recommended" or "best".

// --- Brands --------------------------------------------------------------------------------

/** A brand that has a page: the store uses it and the public can see a product of it. */
export const brandCardSchema = z.object({
  slug: slugSchema,
  name: z.string().min(1).max(80),
  /** Products of the brand that the public can see now. */
  productCount: z.int().positive(),
  /**
   * True when every one of those products is sample data. The brand is then sample data too:
   * a page labels it "Demo" and is not offered to search engines.
   */
  demo: z.boolean(),
});
export type BrandCard = z.infer<typeof brandCardSchema>;

/** `GET /brands`, by name. */
export const brandListResponseSchema = z.object({ items: z.array(brandCardSchema) });
export type BrandListResponse = z.infer<typeof brandListResponseSchema>;

/**
 * Query of `GET /brands/:slug`: what a category list accepts, without the brand. `category`
 * narrows the list to one category and its subcategories; `attr` then narrows by that
 * category's specifications.
 */
export const brandPageQuerySchema = productListQuerySchema.omit({ brand: true, featured: true });
export type BrandPageQuery = z.infer<typeof brandPageQuerySchema>;

/** `GET /brands/:slug`: one page of the brand's products and what the list can be narrowed by. */
export const brandPageSchema = z.object({
  brand: brandCardSchema,
  products: productPageSchema,
  filters: listingFiltersSchema,
});
export type BrandPage = z.infer<typeof brandPageSchema>;

// --- Collections ---------------------------------------------------------------------------

/** How many products one collection may hold. */
export const COLLECTION_MAX_PRODUCTS = 60;

/**
 * A collection the public can see: staff have shown it, and the public can see at least one
 * of its products.
 */
export const collectionCardSchema = z.object({
  slug: slugSchema,
  title: z.string().min(1).max(80),
  /** One or two sentences that say what the products are for. */
  summary: z.string().min(1).max(300),
  /** Products of the collection that the public can see now. */
  productCount: z.int().positive(),
  /**
   * True when the collection is sample data, or when every product of it that the public can
   * see is. A page labels it "Demo" and is not offered to search engines.
   */
  demo: z.boolean(),
});
export type CollectionCard = z.infer<typeof collectionCardSchema>;

/** `GET /collections`, in the order staff gave them. */
export const collectionListResponseSchema = z.object({ items: z.array(collectionCardSchema) });
export type CollectionListResponse = z.infer<typeof collectionListResponseSchema>;

/**
 * Query of `GET /collections/:slug`. Without `sort` the products come in the order staff
 * gave them.
 */
export const collectionPageQuerySchema = productListQuerySchema.pick({
  sort: true,
  page: true,
  pageSize: true,
});
export type CollectionPageQuery = z.infer<typeof collectionPageQuerySchema>;

/**
 * Who put a collection together. There is one answer: the store's staff. It is in the answer
 * so that a page states it; nothing in a collection is based on what anyone bought, viewed or
 * rated.
 */
export const COLLECTION_CHOSEN_BY = 'store_staff';
/** The sentence a collection's page carries. */
export const COLLECTION_CHOSEN_BY_TEXT = 'The store’s staff chose the products shown here.';

/** `GET /collections/:slug` */
export const collectionPageSchema = z.object({
  collection: collectionCardSchema,
  chosenBy: z.literal(COLLECTION_CHOSEN_BY),
  products: productPageSchema,
});
export type CollectionPage = z.infer<typeof collectionPageSchema>;

// --- Collections in the back office --------------------------------------------------------

/**
 *   hidden   the public cannot see it; every new collection starts here
 *   shown    the public sees it, while it has a product the public can see
 */
export const COLLECTION_STATUSES = ['hidden', 'shown'] as const;
export const collectionStatusSchema = z.enum(COLLECTION_STATUSES);
export type CollectionStatus = z.infer<typeof collectionStatusSchema>;

export const COLLECTION_STATUS_LABELS: Record<CollectionStatus, string> = {
  hidden: 'Hidden',
  shown: 'Shown',
};

export const adminCollectionSchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  title: z.string().min(1).max(80),
  summary: z.string().min(1).max(300),
  status: collectionStatusSchema,
  /** Sample data. Set when the collection is made and not changed afterwards. */
  demo: z.boolean(),
  sortOrder: z.int().min(0),
  /** Products staff have put into it. */
  productCount: z.int().nonnegative(),
  /** How many of those the public can see now. A shown collection with none is not listed. */
  publicCount: z.int().nonnegative(),
  updatedAt: z.iso.datetime(),
});
export type AdminCollection = z.infer<typeof adminCollectionSchema>;

/** `GET /admin/collections`, in the order the public sees them. */
export const adminCollectionListSchema = z.object({ items: z.array(adminCollectionSchema) });
export type AdminCollectionList = z.infer<typeof adminCollectionListSchema>;

/** A product of a collection, as staff see it. */
export const adminCollectionProductSchema = z.object({
  productId: z.uuid(),
  slug: slugSchema,
  title: z.string().min(1).max(160),
  /** The product code of its first size, or `null` for a product that has no size yet. */
  sku: z.string().min(1).max(40).nullable(),
  /** Sample data. A page that shows the code says "Demo product" beside it. */
  demo: z.boolean(),
  /** True when the public can see the product now, and so sees it in the collection. */
  isPublic: z.boolean(),
});
export type AdminCollectionProduct = z.infer<typeof adminCollectionProductSchema>;

/** `GET /admin/collections/:id`, and the answer of every change to a collection. */
export const adminCollectionDetailSchema = adminCollectionSchema.extend({
  /** In the order the public sees them. */
  products: z.array(adminCollectionProductSchema),
  /** How many products one collection may hold (`COLLECTION_MAX_PRODUCTS`). */
  maxProducts: z.int().positive(),
});
export type AdminCollectionDetail = z.infer<typeof adminCollectionDetailSchema>;

const collectionWording = {
  title: z.string().trim().min(2, 'Enter a title').max(80, 'Use at most 80 characters'),
  summary: z
    .string()
    .trim()
    .min(10, 'Say in a sentence what the products are for')
    .max(300, 'Use at most 300 characters'),
  sortOrder: z.int().min(0).max(999),
};

/** Body of `POST /admin/collections`. The collection starts hidden. */
export const collectionCreateSchema = z.object({
  ...collectionWording,
  /** Left out, it is made from the title. It never changes afterwards. */
  slug: slugSchema.optional(),
  /** Sample data. Left out: no. */
  demo: z.boolean().optional(),
});
export type CollectionCreate = z.infer<typeof collectionCreateSchema>;

/** Body of `PATCH /admin/collections/:id`: the wording and the place in the list. */
export const collectionUpdateSchema = z.object(collectionWording);
export type CollectionUpdate = z.infer<typeof collectionUpdateSchema>;

/** Body of `POST /admin/collections/:id/products`: a product, by the code of any of its sizes. */
export const collectionProductAddSchema = z.object({ sku: skuSchema });
export type CollectionProductAdd = z.infer<typeof collectionProductAddSchema>;

/**
 * Body of `PUT /admin/collections/:id/order`: every product of the collection, once, in the
 * order the public should see them.
 */
export const collectionOrderSchema = z.object({
  productIds: z.array(z.uuid()).min(1).max(COLLECTION_MAX_PRODUCTS),
});
export type CollectionOrder = z.infer<typeof collectionOrderSchema>;

/**
 * Body of `POST /admin/collections/:id/visibility`. Administrators only: what the store puts
 * in front of the public is a business decision, and the reason is kept in the audit log.
 */
export const collectionVisibilitySchema = z.object({
  status: collectionStatusSchema,
  reason: changeReasonSchema,
});
export type CollectionVisibility = z.infer<typeof collectionVisibilitySchema>;

// --- Comparison ----------------------------------------------------------------------------

/** How many products are compared side by side. */
export const COMPARE_MAX_PRODUCTS = 4;

/**
 * Query of `GET /compare`: the products, by slug, in the order they should stand. `slug` is
 * given once for each product. More than `COMPARE_MAX_PRODUCTS` may be asked for; the answer
 * says which were left out.
 */
export const compareQuerySchema = z.object({
  slug: z.preprocess(
    (value: unknown): unknown[] =>
      value === undefined ? [] : Array.isArray(value) ? (value as unknown[]) : [value],
    z.array(slugSchema).max(MAX_FILTER_VALUES),
  ),
});
export type CompareQuery = z.infer<typeof compareQuerySchema>;

/** What a comparison says where a product gives a specification no value. */
export const NOT_SPECIFIED_TEXT = 'Not specified';

/**
 * One specification, across the products compared. The rows are the specifications that the
 * products' categories ask for, each once; two categories that ask for the same thing under
 * the same name and unit share a row.
 */
export const compareRowSchema = z.object({
  code: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  unit: z.string().min(1).max(12).nullable(),
  /** One cell for each product, in the order of `products`. */
  cells: z.array(
    z.object({
      /**
       * What the product says: its own value, then the values of its sizes on sale, each
       * once. Empty when it gives none.
       */
      values: z.array(z.string().min(1).max(160)),
      /** The values in one line, or `NOT_SPECIFIED_TEXT`. Ready to show. */
      text: z.string().min(1),
    }),
  ),
});
export type CompareRow = z.infer<typeof compareRowSchema>;

/**
 * Why a product that was asked for is not in a comparison.
 *
 *   not_found    there is no such product in the store (or the public may not see it)
 *   over_limit   more products were asked for than are compared side by side
 */
export const COMPARE_DROP_REASONS = ['not_found', 'over_limit'] as const;
export const compareDropReasonSchema = z.enum(COMPARE_DROP_REASONS);
export type CompareDropReason = z.infer<typeof compareDropReasonSchema>;

/**
 * `GET /compare`: the cards of the products and their specifications, row by row. Nothing
 * about stock is stated, and nothing ranks one product above another.
 */
export const compareResponseSchema = z.object({
  products: z.array(productSummarySchema).max(COMPARE_MAX_PRODUCTS),
  rows: z.array(compareRowSchema),
  /** Slugs that were asked for and are not in `products`, in the order asked. */
  dropped: z.array(z.object({ slug: slugSchema, reason: compareDropReasonSchema })),
});
export type CompareResponse = z.infer<typeof compareResponseSchema>;
