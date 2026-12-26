import { z } from 'zod';

// Public catalogue shapes: what the storefront reads to show categories and product cards.
//
// Since Phase 4 these are answered from the database, and only for products that staff have
// published. Phase 5 added search, filters, sorting and what a product page needs to let a
// visitor choose a size; Phase 6 adds stock. Fields are only ever added to these shapes, so
// pages written against them keep working.

/** Part of a page address: lower-case letters and digits, joined by single hyphens. */
export const slugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be lower-case letters, digits and single hyphens');

/** Who a category is useful for. Drives the "shop by requirement" pages. */
export const segmentCodeSchema = z.enum(['home', 'office', 'business']);
export type SegmentCode = z.infer<typeof segmentCodeSchema>;
export const SEGMENT_CODES = segmentCodeSchema.options;

/** An amount in the smallest unit of its currency: paise for INR. Never a decimal. */
export const moneySchema = z.object({
  amountMinor: z.int().nonnegative(),
  currency: z.literal('INR'),
});
export type Money = z.infer<typeof moneySchema>;

/** What the items inside one pack are counted in. */
export const packUnitSchema = z.enum(['piece', 'pair', 'set', 'metre']);
export type PackUnit = z.infer<typeof packUnitSchema>;

/**
 * What one pack holds. Prices are always for one pack, and order quantities count packs.
 * `{ quantity: 50, unit: 'piece' }` is a pack of 50; `{ quantity: 1, unit: 'pair' }` is one pair.
 */
export const packSchema = z.object({
  quantity: z.int().positive(),
  unit: packUnitSchema,
});
export type Pack = z.infer<typeof packSchema>;

export const categorySchema = z.object({
  slug: slugSchema,
  name: z.string().min(1).max(80),
  /** Short form of the name for navigation bars. */
  navLabel: z.string().min(1).max(24),
  description: z.string().min(1).max(240),
  /** Kinds of item found in the category, for example "Hinges". */
  includes: z.array(z.string().min(1).max(40)).max(12),
  segments: z.array(segmentCodeSchema),
  /** The category this one is part of. `null` for a category of the top level. */
  parentSlug: slugSchema.nullable(),
});
export type Category = z.infer<typeof categorySchema>;

/** `GET /categories` */
export const categoryListResponseSchema = z.object({
  items: z.array(categorySchema),
});
export type CategoryListResponse = z.infer<typeof categoryListResponseSchema>;

/**
 * The store's code for one size or pack of a product: capitals and digits joined by single
 * hyphens, such as `DEMO-FF-5001`.
 */
export const skuSchema = z
  .string()
  .min(3)
  .max(40)
  .regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/, 'must be capitals and digits joined by single hyphens');

/** How an item is sold: bought at its price, or only through a quotation. */
export const saleModeSchema = z.enum(['buy', 'quote_only']);
export type SaleMode = z.infer<typeof saleModeSchema>;

/** One line of a product's specifications, ready to show: "Length", "40", "mm". */
export const specificationSchema = z.object({
  code: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  /** The value as text. A yes-or-no specification says "Yes" or "No". */
  value: z.string().min(1).max(160),
  unit: z.string().min(1).max(12).nullable(),
});
export type Specification = z.infer<typeof specificationSchema>;

/** A picture of a product that staff have approved. */
export const productImageSchema = z.object({
  /** Address of the file on this site. */
  url: z.string().startsWith('/'),
  alt: z.string().min(1).max(160),
  width: z.int().positive(),
  height: z.int().positive(),
  /**
   * True for a stand-in: a picture the store has no permission to use, shown only where demo
   * data is allowed. Every screen that shows it says "Sample picture". Left out otherwise.
   */
  standIn: z.boolean().optional(),
});
export type ProductImage = z.infer<typeof productImageSchema>;

/**
 * What a product card shows. A product can come in several sizes or packs (its variants);
 * `sku`, `pack`, `price` and `saleMode` are those of the first one, and `variantCount` says
 * how many there are.
 */
export const productSummarySchema = z.object({
  slug: slugSchema,
  title: z.string().min(1).max(160),
  sku: z.string().min(1).max(40),
  category: z.object({ slug: slugSchema, name: z.string().min(1).max(80) }),
  /** The maker's brand, where the product has one. */
  brand: z.object({ slug: slugSchema, name: z.string().min(1).max(80) }).nullable(),
  /** How many sizes or packs the product is sold in. At least one. */
  variantCount: z.int().positive(),
  pack: packSchema,
  /** Price of one pack. Zero for an item sold by quotation only, which shows no price. */
  price: moneySchema,
  saleMode: saleModeSchema,
  /**
   * True while the item is sample data: its title, price and code are made up for the
   * demonstration. Every screen that shows such an item must label it.
   */
  demo: z.boolean(),
  /** The product's first picture. Left out when it has none. */
  image: productImageSchema.optional(),
});
export type ProductSummary = z.infer<typeof productSummarySchema>;

/** A lower pack price from a quantity upwards. */
export const publicPriceTierSchema = z.object({
  /** The fewest packs the price applies to. */
  minQuantity: z.int().min(2),
  /** The most packs it applies to. `null`: no upper end. */
  maxQuantity: z.int().min(2).nullable(),
  /** Price of one pack within the band. */
  price: moneySchema,
});
export type PublicPriceTier = z.infer<typeof publicPriceTierSchema>;

/** One size or pack of a product, as the public sees it. */
/**
 * Whether a size can be had now. `in_stock` and `out_of_stock` come from the store's stock
 * records; `not_tracked` means the store keeps no stock record for the size, and a page must
 * not say either. No quantity is ever sent.
 */
export const AVAILABILITIES = ['in_stock', 'out_of_stock', 'not_tracked'] as const;
export const availabilitySchema = z.enum(AVAILABILITIES);
export type Availability = z.infer<typeof availabilitySchema>;

export const productVariantSchema = z.object({
  sku: z.string().min(1).max(40),
  /** What tells it from the other variants, for example "M8 × 40 mm". */
  name: z.string().min(1).max(80).nullable(),
  pack: packSchema,
  /** Price of one pack. */
  price: moneySchema,
  saleMode: saleModeSchema,
  /** Fewest packs in one order. */
  minQuantity: z.int().positive(),
  /** Packs are ordered in multiples of this, counted from the minimum. */
  quantityStep: z.int().positive(),
  /** Specifications of this variant only. */
  specifications: z.array(specificationSchema),
  /** Prices for larger quantities that anyone may have, lowest quantity first. */
  priceTiers: z.array(publicPriceTierSchema),
  availability: availabilitySchema,
});
export type ProductVariant = z.infer<typeof productVariantSchema>;

/** A specification a category asks for, whether or not a product gives it a value. */
export const specificationFieldSchema = z.object({
  code: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  unit: z.string().min(1).max(12).nullable(),
});
export type SpecificationField = z.infer<typeof specificationFieldSchema>;

/**
 * A size or pack that staff have marked as unavailable: it is shown so that a visitor can
 * see it exists, and it cannot be ordered. No price is sent for it.
 */
export const unavailableVariantSchema = z.object({
  sku: z.string().min(1).max(40),
  name: z.string().min(1).max(80).nullable(),
  pack: packSchema,
  /** Specifications of this variant only. */
  specifications: z.array(specificationSchema),
});
export type UnavailableVariant = z.infer<typeof unavailableVariantSchema>;

/** `GET /products/:slug`: everything a card shows, and what the product's own page adds. */
export const productDetailSchema = productSummarySchema.extend({
  /** Plain text. Empty when staff have written none. */
  description: z.string().max(2000),
  /** Specifications that hold for every variant. */
  specifications: z.array(specificationSchema),
  /**
   * Every specification the product's category asks for, in the category's order. One that
   * has no value in `specifications` or in the chosen variant is not known for this product,
   * and a page must say so instead of leaving it out.
   */
  specificationFields: z.array(specificationFieldSchema),
  /** The sizes and packs on sale, in the order staff gave them. At least one. */
  variants: z.array(productVariantSchema).min(1),
  /** Sizes and packs that are shown but cannot be ordered at present. Often empty. */
  unavailableVariants: z.array(unavailableVariantSchema),
  images: z.array(productImageSchema),
  /**
   * True when the product's brand has a page of its own (`/brands/<slug>`), so that a product
   * page links the brand's name only where the link leads somewhere. Added in Phase 11.
   */
  brandPage: z.boolean().optional(),
});
export type ProductDetail = z.infer<typeof productDetailSchema>;

const pageNumber = z.coerce.number().int().min(1).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(24);

/** One page of a list, in the envelope every paginated endpoint uses. */
export const productPageSchema = z.object({
  items: z.array(productSummarySchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  /** Number of matching items across all pages. */
  total: z.int().nonnegative(),
});
export type ProductPage = z.infer<typeof productPageSchema>;

// --- Filters and sorting -------------------------------------------------------------------

/** The orders a product list can be asked for. */
export const PRODUCT_SORTS = ['name', 'price_asc', 'price_desc', 'newest'] as const;
export const productSortSchema = z.enum(PRODUCT_SORTS);
export type ProductSort = z.infer<typeof productSortSchema>;

/** The orders of search results: best match first, or any order of a product list. */
export const SEARCH_SORTS = ['relevance', ...PRODUCT_SORTS] as const;
export const searchSortSchema = z.enum(SEARCH_SORTS);
export type SearchSort = z.infer<typeof searchSortSchema>;

/** Most values of one repeated query parameter (`brand`, `attr`) in one request. */
export const MAX_FILTER_VALUES = 20;

/** Highest price a filter accepts, in paise: one crore rupees. */
export const MAX_FILTER_PRICE_MINOR = 1_000_000_000;

/**
 * A specification filter as it travels in a query string: the specification's code, a
 * colon, and the value as the store shows it. `material:Stainless steel`, `size_mm:100`,
 * `soft_close:Yes`.
 */
export const attributeFilterSchema = z
  .string()
  .max(201)
  .regex(/^[a-z][a-z0-9_]{0,39}:\S(?:.{0,158}\S)?$/u, 'must be a code, a colon and a value');

export interface AttributeFilter {
  code: string;
  value: string;
}

/** Splits `material:Stainless steel` at its first colon. The text must already be valid. */
export function parseAttributeFilter(text: string): AttributeFilter {
  const colon = text.indexOf(':');
  return { code: text.slice(0, colon), value: text.slice(colon + 1) };
}

export function formatAttributeFilter(filter: AttributeFilter): string {
  return `${filter.code}:${filter.value}`;
}

/**
 * A query parameter that may be given several times. A query string gives one value as
 * text and several as a list; both become a list, and a parameter left out an empty one.
 */
function repeated<Item extends z.ZodType>(item: Item) {
  return z.preprocess(
    (value: unknown): unknown[] =>
      value === undefined ? [] : Array.isArray(value) ? (value as unknown[]) : [value],
    z.array(item).max(MAX_FILTER_VALUES),
  );
}

const priceBound = z.coerce.number().int().min(0).max(MAX_FILTER_PRICE_MINOR).optional();

/**
 * The filters every product list accepts. Values of one filter widen the list (steel or
 * brass); different filters narrow it (steel or brass, and 100 mm).
 */
const listingFilterShape = {
  /** Only these brands, by slug. */
  brand: repeated(slugSchema),
  /** Only products with these specification values. See `attributeFilterSchema`. */
  attr: repeated(attributeFilterSchema),
  /** Lowest price of one pack, in paise. */
  priceMin: priceBound,
  /** Highest price of one pack, in paise. */
  priceMax: priceBound,
};

/** Query of `GET /products`. */
export const productListQuerySchema = z.object({
  category: slugSchema.optional(),
  /** `true` returns only the items chosen for the home page. */
  featured: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  /** Left out: the order in which the products were added, which never changes. */
  sort: productSortSchema.optional(),
  ...listingFilterShape,
  page: pageNumber,
  pageSize,
});
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

/** Query of `GET /categories/:slug/filters`: the filters already chosen. */
export const categoryFiltersQuerySchema = z.object(listingFilterShape);
export type CategoryFiltersQuery = z.infer<typeof categoryFiltersQuerySchema>;

/** One value a list can be narrowed to. */
export const facetValueSchema = z.object({
  /** What to send back: a slug, or a specification value as the store shows it. */
  value: z.string().min(1).max(160),
  label: z.string().min(1).max(160),
  /** Products the list would hold with this value chosen and every other filter as it is. */
  count: z.int().nonnegative(),
  selected: z.boolean(),
});
export type FacetValue = z.infer<typeof facetValueSchema>;

/**
 * One way of narrowing a list, with the values that occur among the products. An
 * `attribute` facet is a specification of the category, so two categories offer different
 * ones.
 */
export const facetSchema = z.object({
  kind: z.enum(['category', 'brand', 'attribute']),
  /** `category`, `brand`, or the code of the specification. */
  code: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  /** The unit of an attribute's values, where it has one. */
  unit: z.string().min(1).max(12).nullable(),
  values: z.array(facetValueSchema),
});
export type Facet = z.infer<typeof facetSchema>;

/** What a list can be narrowed by, given what is already chosen. */
export const listingFiltersSchema = z.object({
  facets: z.array(facetSchema),
  /**
   * Lowest and highest pack price among the products that match every filter except the
   * price itself. `null` when none of them is sold at a price.
   */
  priceRange: z.object({ min: moneySchema, max: moneySchema }).nullable(),
  /** Products that match every filter. */
  total: z.int().nonnegative(),
});
export type ListingFilters = z.infer<typeof listingFiltersSchema>;

// --- Search --------------------------------------------------------------------------------

/** Longest search text accepted. Longer input is a validation error, not silently cut. */
export const SEARCH_QUERY_MAX_LENGTH = 100;

/** Query of `GET /search`. */
export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(SEARCH_QUERY_MAX_LENGTH),
  /** Only products of this category and its subcategories. */
  category: slugSchema.optional(),
  sort: searchSortSchema.default('relevance'),
  ...listingFilterShape,
  page: pageNumber,
  pageSize,
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

/** `GET /search` */
export const searchResponseSchema = z.object({
  /** The search text as the server understood it: trimmed, with single spaces. */
  query: z.string(),
  /**
   * Set when nothing matched the text as typed and the results are for this spelling
   * instead. A page must say so.
   */
  correctedQuery: z.string().nullable(),
  categories: z.array(categorySchema),
  products: productPageSchema,
  /** What the product results can be narrowed by. */
  filters: listingFiltersSchema,
});
export type SearchResponse = z.infer<typeof searchResponseSchema>;

/** Fewest characters for which suggestions are given. */
export const SUGGEST_MIN_LENGTH = 2;

/** Query of `GET /search/suggest`. */
export const suggestQuerySchema = z.object({
  q: z.string().trim().min(SUGGEST_MIN_LENGTH).max(SEARCH_QUERY_MAX_LENGTH),
});
export type SuggestQuery = z.infer<typeof suggestQuerySchema>;

/** `GET /search/suggest`: a few categories and products for text that is still being typed. */
export const suggestResponseSchema = z.object({
  query: z.string(),
  categories: z.array(z.object({ slug: slugSchema, name: z.string().min(1).max(80) })).max(4),
  products: z
    .array(
      z.object({
        slug: slugSchema,
        title: z.string().min(1).max(160),
        sku: z.string().min(1).max(40),
        /** Sample data, which a list of suggestions must label as well. */
        demo: z.boolean(),
      }),
    )
    .max(8),
});
export type SuggestResponse = z.infer<typeof suggestResponseSchema>;

// --- Related products ----------------------------------------------------------------------

/**
 * `GET /products/:slug/related`: other products of the same category, those that share the
 * most specification values first. The rule is stated so that a page can say what it shows;
 * nothing here is based on what anyone bought or viewed.
 */
export const relatedProductsSchema = z.object({
  rule: z.literal('same_category'),
  category: z.object({ slug: slugSchema, name: z.string().min(1).max(80) }),
  items: z.array(productSummarySchema).max(8),
});
export type RelatedProducts = z.infer<typeof relatedProductsSchema>;
