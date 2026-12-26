import { z } from 'zod';
import {
  packUnitSchema,
  saleModeSchema,
  segmentCodeSchema,
  skuSchema,
  slugSchema,
  type PackUnit,
  type SaleMode,
} from './catalogue.js';

// The catalogue as staff manage it: categories and their specifications, brands, products
// with their variants, prices and pictures, and the import of products from a spreadsheet.
//
// Product, variant and offer are separate things in the database. These shapes show a variant
// together with its one offer, the store's own, because at launch there is no other seller.

// --- Money typed into a form --------------------------------------------------------------

/** The highest price of one pack the store accepts: ten lakh rupees. */
export const MAX_PRICE_MINOR = 100_000_000;

/**
 * Reads an amount in rupees, as a person types it, into paise. "240", "240.5" and "240.50"
 * are 24000, 24050 and 24050. Anything else, a negative amount or a third decimal place is
 * `null`. The text is never turned into a fraction, so no rounding error can appear.
 */
export function parseRupees(text: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (match === null) return null;
  const [, rupees = '0', paise = ''] = match;
  const minor = Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Paise as rupees for a form's box: 24050 is "240.50". No symbol, no separators. */
export function rupeesText(minor: number): string {
  return `${Math.trunc(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
}

const priceMinorSchema = z
  .int('must be a whole number of paise')
  .min(0)
  .max(MAX_PRICE_MINOR, 'is more than the store accepts for one pack');

// --- Words for states ---------------------------------------------------------------------

export const PUBLICATION_STATES = ['draft', 'in_review', 'published', 'unpublished'] as const;
export const publicationStateSchema = z.enum(PUBLICATION_STATES);
export type PublicationState = z.infer<typeof publicationStateSchema>;

export const PUBLICATION_STATE_LABELS: Record<PublicationState, string> = {
  draft: 'Draft',
  in_review: 'In review',
  published: 'Published',
  unpublished: 'Unpublished',
};

/** What staff can do to a product's publication state. */
export const PRODUCT_TRANSITIONS = ['submit', 'send_back', 'publish', 'unpublish'] as const;
export const productTransitionSchema = z.enum(PRODUCT_TRANSITIONS);
export type ProductTransition = z.infer<typeof productTransitionSchema>;

/**
 * The state each step starts from and the state it leads to. `publish` starts from two:
 * a product in review, and one that was public before.
 */
export const PRODUCT_TRANSITION_RULES: Record<
  ProductTransition,
  { from: readonly PublicationState[]; to: PublicationState; noteRequired: boolean }
> = {
  submit: { from: ['draft'], to: 'in_review', noteRequired: false },
  send_back: { from: ['in_review'], to: 'draft', noteRequired: true },
  publish: { from: ['in_review', 'unpublished'], to: 'published', noteRequired: false },
  unpublish: { from: ['published'], to: 'unpublished', noteRequired: true },
};

export const PACK_UNIT_LABELS: Record<PackUnit, string> = {
  piece: 'Pieces',
  pair: 'Pairs',
  set: 'Sets',
  metre: 'Metres',
};

export const SALE_MODE_LABELS: Record<SaleMode, string> = {
  buy: 'Sold at its price',
  quote_only: 'By quotation only',
};

// --- Categories and their specifications ----------------------------------------------------

export const ATTRIBUTE_DATA_TYPES = ['text', 'number', 'option', 'boolean'] as const;
export const attributeDataTypeSchema = z.enum(ATTRIBUTE_DATA_TYPES);
export type AttributeDataType = z.infer<typeof attributeDataTypeSchema>;

export const ATTRIBUTE_DATA_TYPE_LABELS: Record<AttributeDataType, string> = {
  text: 'Text',
  number: 'Number',
  option: 'One of a list',
  boolean: 'Yes or no',
};

/** The key a specification's values are stored under: `thread_size`. */
export const attributeCodeSchema = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z][a-z0-9_]*$/, 'must be lower-case letters, digits and underscores');

/** One specification a category asks for. */
export const categoryAttributeSchema = z.object({
  id: z.uuid(),
  code: attributeCodeSchema,
  label: z.string().min(1).max(60),
  dataType: attributeDataTypeSchema,
  unit: z.string().min(1).max(12).nullable(),
  required: z.boolean(),
  filterable: z.boolean(),
  /** For "one of a list": the values that may be chosen. Otherwise empty. */
  allowedValues: z.array(z.string().min(1).max(60)),
  sortOrder: z.int(),
});
export type CategoryAttribute = z.infer<typeof categoryAttributeSchema>;

const allowedValuesSchema = z.array(z.string().trim().min(1).max(60)).max(40);

const attributeRules = (
  value: { dataType: AttributeDataType; unit?: string | null | undefined; allowedValues: string[] },
  context: z.RefinementCtx,
): void => {
  if (value.dataType === 'option' && value.allowedValues.length === 0) {
    context.addIssue({
      code: 'custom',
      path: ['allowedValues'],
      message: 'Give at least one value to choose from',
    });
  }
  if (value.dataType !== 'option' && value.allowedValues.length > 0) {
    context.addIssue({
      code: 'custom',
      path: ['allowedValues'],
      message: 'Only "one of a list" has values to choose from',
    });
  }
  if (
    new Set(value.allowedValues.map((item) => item.toLowerCase())).size !==
    value.allowedValues.length
  ) {
    context.addIssue({
      code: 'custom',
      path: ['allowedValues'],
      message: 'The same value is listed twice',
    });
  }
  if (value.unit !== null && value.unit !== undefined && value.dataType !== 'number') {
    context.addIssue({ code: 'custom', path: ['unit'], message: 'Only a number has a unit' });
  }
};

/** Body of `POST /admin/categories/:id/attributes`. */
export const categoryAttributeCreateSchema = z
  .object({
    code: attributeCodeSchema,
    label: z.string().trim().min(1).max(60),
    dataType: attributeDataTypeSchema,
    unit: z.string().trim().min(1).max(12).nullish(),
    required: z.boolean().default(false),
    filterable: z.boolean().default(false),
    allowedValues: allowedValuesSchema.default([]),
    sortOrder: z.int().min(0).max(999).default(0),
  })
  .superRefine(attributeRules);
export type CategoryAttributeCreate = z.infer<typeof categoryAttributeCreateSchema>;

/**
 * Body of `PATCH /admin/category-attributes/:id`. The code and the kind of value stay as they
 * are: products already hold values under that code.
 */
export const categoryAttributeUpdateSchema = z.object({
  label: z.string().trim().min(1).max(60),
  unit: z.string().trim().min(1).max(12).nullish(),
  required: z.boolean(),
  filterable: z.boolean(),
  allowedValues: allowedValuesSchema,
  sortOrder: z.int().min(0).max(999),
});
export type CategoryAttributeUpdate = z.infer<typeof categoryAttributeUpdateSchema>;

export const CATEGORY_STATUSES = ['active', 'hidden'] as const;
export const categoryStatusSchema = z.enum(CATEGORY_STATUSES);
export type CategoryStatus = z.infer<typeof categoryStatusSchema>;

export const CATEGORY_STATUS_LABELS: Record<CategoryStatus, string> = {
  active: 'Shown in the store',
  hidden: 'Hidden',
};

/** A category as staff see it. */
export const adminCategorySchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  name: z.string().min(1).max(80),
  navLabel: z.string().min(1).max(24),
  description: z.string().min(1).max(240),
  includes: z.array(z.string().min(1).max(40)).max(12),
  segments: z.array(segmentCodeSchema),
  parent: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  status: categoryStatusSchema,
  /** Goods that may not be sold. Nothing under a restricted category can be published. */
  restricted: z.boolean(),
  sortOrder: z.int(),
  /** Products filed directly under it, in any state. */
  productCount: z.int().nonnegative(),
  /** The specifications it asks for itself. */
  attributes: z.array(categoryAttributeSchema),
  /** Those it takes over from its parent. */
  inheritedAttributes: z.array(categoryAttributeSchema),
});
export type AdminCategory = z.infer<typeof adminCategorySchema>;

/**
 * Query of `GET /admin/categories` (Phase 10). With neither, the answer is every category
 * as before. The server applies both; the order stays parents before their subcategories.
 */
export const adminCategoryListQuerySchema = z.object({
  /** Part of a name or of the address, in any case. */
  q: z.string().trim().min(1).max(80).optional(),
  status: categoryStatusSchema.optional(),
});
export type AdminCategoryListQuery = z.infer<typeof adminCategoryListQuerySchema>;

/** `GET /admin/categories`: every category, parents before their subcategories. */
export const adminCategoryListSchema = z.object({ items: z.array(adminCategorySchema) });
export type AdminCategoryList = z.infer<typeof adminCategoryListSchema>;

const categoryWording = {
  name: z.string().trim().min(2).max(80),
  navLabel: z.string().trim().min(2).max(24),
  description: z.string().trim().min(10).max(240),
  includes: z.array(z.string().trim().min(1).max(40)).max(12),
  segments: z.array(segmentCodeSchema).max(3),
  sortOrder: z.int().min(0).max(999),
};

/** A reason for a change that is kept in the audit log. */
export const changeReasonSchema = z.string().trim().min(5).max(500);

/**
 * Body of `POST /admin/categories`. Administrators only: which goods the store sells is a
 * business decision.
 */
export const categoryCreateSchema = z.object({
  ...categoryWording,
  /** Left out, it is made from the name. It never changes afterwards. */
  slug: slugSchema.optional(),
  /** The category this one is part of. Left out for a category of the top level. */
  parentId: z.uuid().nullish(),
  /** Left out, the category goes after the ones the store opened with. */
  sortOrder: categoryWording.sortOrder.default(100),
  reason: changeReasonSchema,
});
export type CategoryCreate = z.infer<typeof categoryCreateSchema>;

/** Body of `PATCH /admin/categories/:id`: the wording and the order. */
export const categoryUpdateSchema = z.object(categoryWording);
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;

/**
 * Body of `POST /admin/categories/:id/availability`. Administrators only. Hiding a category
 * or marking it restricted takes everything in it out of the store at once.
 */
export const categoryAvailabilitySchema = z.object({
  status: categoryStatusSchema,
  restricted: z.boolean(),
  reason: changeReasonSchema,
});
export type CategoryAvailability = z.infer<typeof categoryAvailabilitySchema>;

// --- Brands -------------------------------------------------------------------------------

export const BRAND_STATUSES = ['active', 'inactive'] as const;
export const brandStatusSchema = z.enum(BRAND_STATUSES);
export type BrandStatus = z.infer<typeof brandStatusSchema>;

export const BRAND_STATUS_LABELS: Record<BrandStatus, string> = {
  active: 'In use',
  inactive: 'Not in use',
};

export const adminBrandSchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  name: z.string().min(1).max(80),
  status: brandStatusSchema,
  productCount: z.int().nonnegative(),
});
export type AdminBrand = z.infer<typeof adminBrandSchema>;

/**
 * Query of `GET /admin/brands` (Phase 10). Without `page` the answer holds every brand that
 * matches, which is what a form that offers the brands needs. With `page` it holds one page
 * and says how many there are.
 */
export const adminBrandListQuerySchema = z.object({
  /** Part of a name, in any case. */
  q: z.string().trim().min(1).max(80).optional(),
  status: brandStatusSchema.optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminBrandListQuery = z.infer<typeof adminBrandListQuerySchema>;

/** `GET /admin/brands`, by name. `page`, `pageSize` and `total` are set when a page was asked for. */
export const adminBrandListSchema = z.object({
  items: z.array(adminBrandSchema),
  page: z.int().min(1).optional(),
  pageSize: z.int().min(1).max(100).optional(),
  total: z.int().nonnegative().optional(),
});
export type AdminBrandList = z.infer<typeof adminBrandListSchema>;

/** Body of `POST /admin/brands`. */
export const brandCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  /** Left out, it is made from the name. It never changes afterwards. */
  slug: slugSchema.optional(),
});
export type BrandCreate = z.infer<typeof brandCreateSchema>;

/** Body of `PATCH /admin/brands/:id`. */
export const brandUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  status: brandStatusSchema,
});
export type BrandUpdate = z.infer<typeof brandUpdateSchema>;

// --- Products -----------------------------------------------------------------------------

/** A specification's value as it is stored: text, a number, or yes/no. */
export const attributeValueSchema = z.union([
  z.string().trim().min(1).max(160),
  z.number().finite(),
  z.boolean(),
]);
export type AttributeValue = z.infer<typeof attributeValueSchema>;

/** Specification values by attribute code. */
export const attributeValuesSchema = z.record(attributeCodeSchema, attributeValueSchema);
export type AttributeValues = z.infer<typeof attributeValuesSchema>;

export const PRICE_AUDIENCES = ['all', 'business'] as const;
export const priceAudienceSchema = z.enum(PRICE_AUDIENCES);
export type PriceAudience = z.infer<typeof priceAudienceSchema>;

export const PRICE_AUDIENCE_LABELS: Record<PriceAudience, string> = {
  all: 'Everyone',
  business: 'Verified businesses only',
};

export const adminPriceTierSchema = z.object({
  id: z.uuid(),
  audience: priceAudienceSchema,
  minQuantity: z.int().min(2),
  maxQuantity: z.int().min(2).nullable(),
  priceMinor: z.int().positive(),
});
export type AdminPriceTier = z.infer<typeof adminPriceTierSchema>;

/** Body of `POST /admin/catalogue/variants/:id/price-tiers`. */
export const priceTierCreateSchema = z
  .object({
    audience: priceAudienceSchema,
    minQuantity: z.int().min(2, 'A tier starts at 2 packs or more').max(100_000),
    maxQuantity: z.int().min(2).max(100_000).nullish(),
    priceMinor: priceMinorSchema.min(1, 'Give a price above zero'),
  })
  .refine((tier) => (tier.maxQuantity ?? tier.minQuantity) >= tier.minQuantity, {
    path: ['maxQuantity'],
    message: 'The last quantity cannot be below the first',
  });
export type PriceTierCreate = z.infer<typeof priceTierCreateSchema>;

/**
 * Whether a size is on sale. `unavailable` keeps it in view: the product page lists it,
 * without a price, as something that cannot be ordered at present. `inactive` hides it.
 */
export const VARIANT_STATUSES = ['active', 'unavailable', 'inactive'] as const;
export const variantStatusSchema = z.enum(VARIANT_STATUSES);
export type VariantStatus = z.infer<typeof variantStatusSchema>;

export const VARIANT_STATUS_LABELS: Record<VariantStatus, string> = {
  active: 'On sale',
  unavailable: 'Shown as unavailable',
  inactive: 'Not on sale',
};

/** The heaviest one pack may be recorded as: a tonne. */
export const MAX_SHIPPING_WEIGHT_G = 1_000_000;
/** The longest one pack may be recorded as: twenty metres. */
export const MAX_SHIPPING_LENGTH_MM = 20_000;

/** One size or pack of a product, with the store's price and terms for it. */
export const adminVariantSchema = z.object({
  id: z.uuid(),
  sku: skuSchema,
  name: z.string().nullable(),
  attributes: attributeValuesSchema,
  pack: z.object({ quantity: z.int().positive(), unit: packUnitSchema }),
  status: variantStatusSchema,
  sortOrder: z.int(),
  /** Price of one pack, in paise. */
  priceMinor: z.int().nonnegative(),
  minQuantity: z.int().positive(),
  quantityStep: z.int().positive(),
  saleMode: saleModeSchema,
  priceTiers: z.array(adminPriceTierSchema),
  /** Weight of one pack as it is sent, in grams. `null` while nobody has weighed it. */
  shippingWeightG: z.int().positive().nullable(),
  /** The longest side of one pack as it is sent, in millimetres. */
  shippingLengthMm: z.int().positive().nullable(),
});
export type AdminVariant = z.infer<typeof adminVariantSchema>;

const variantFields = {
  name: z.string().trim().min(1).max(80).nullish(),
  attributes: attributeValuesSchema.default({}),
  packQuantity: z.int().min(1, 'A pack holds at least 1').max(100_000),
  packUnit: packUnitSchema,
  priceMinor: priceMinorSchema,
  minQuantity: z.int().min(1).max(100_000).default(1),
  quantityStep: z.int().min(1).max(100_000).default(1),
  saleMode: saleModeSchema.default('buy'),
  sortOrder: z.int().min(0).max(999).default(0),
  shippingWeightG: z.int().min(1).max(MAX_SHIPPING_WEIGHT_G).nullish(),
  shippingLengthMm: z.int().min(1).max(MAX_SHIPPING_LENGTH_MM).nullish(),
};

const buyNeedsPrice = (
  variant: { saleMode: SaleMode; priceMinor: number },
  context: z.RefinementCtx,
): void => {
  if (variant.saleMode === 'buy' && variant.priceMinor === 0) {
    context.addIssue({
      code: 'custom',
      path: ['priceMinor'],
      message: 'An item sold at its price needs a price above zero',
    });
  }
};

/** Body of `POST /admin/catalogue/products/:id/variants`. */
export const variantCreateSchema = z
  .object({ sku: skuSchema, ...variantFields })
  .superRefine(buyNeedsPrice);
export type VariantCreate = z.infer<typeof variantCreateSchema>;

/**
 * Body of `PATCH /admin/catalogue/variants/:id`. The code can be changed only while the
 * product has never been public.
 */
export const variantUpdateSchema = z
  .object({ sku: skuSchema, ...variantFields, status: variantStatusSchema })
  .superRefine(buyNeedsPrice);
export type VariantUpdate = z.infer<typeof variantUpdateSchema>;

export const MEDIA_LICENCES = [
  'own_work',
  'supplier_permission',
  'licensed',
  'public_domain',
  'stand_in',
] as const;
export const mediaLicenceSchema = z.enum(MEDIA_LICENCES);
export type MediaLicence = z.infer<typeof mediaLicenceSchema>;

/**
 * A picture copied from another site to fill a place until the store has its own photograph.
 * The store has no permission to use it: it is shown only where demo data is allowed, and
 * always with the words "Sample picture" (docs/adr/0028-stand-in-pictures.md).
 */
export const STAND_IN_LICENCE = 'stand_in' satisfies MediaLicence;

export const MEDIA_LICENCE_LABELS: Record<MediaLicence, string> = {
  own_work: 'Our own photograph or drawing',
  supplier_permission: 'From the supplier, with written permission',
  licensed: 'Licensed from a picture library',
  public_domain: 'In the public domain',
  stand_in: 'Sample from another site, without permission',
};

/** The largest picture file accepted, in bytes: 2 MB. */
export const MEDIA_MAX_BYTES = 2 * 1024 * 1024;
/** The longest side of a picture, in pixels. */
export const MEDIA_MAX_DIMENSION = 4000;
/** How many pictures one product may have. */
export const MEDIA_MAX_PER_PRODUCT = 8;

/**
 * A file's name as uploaded: no path, no control characters, and one of the extensions the
 * store accepts. The name is kept as a label only; the file is stored under a name the
 * server makes up.
 */
const fileNameSchema = (extensions: readonly string[]) =>
  z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine(
      (name) => !/[\\/:*?"<>|]/.test(name) && !/\p{Cc}/u.test(name) && !name.startsWith('.'),
      {
        message: 'The file name has characters that are not allowed',
      },
    )
    .refine((name) => extensions.some((extension) => name.toLowerCase().endsWith(extension)), {
      message: `The file must be one of: ${extensions.join(', ')}`,
    });

const base64Schema = z
  .string()
  .min(1, 'Choose a file')
  .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'The file could not be read');

/** Body of `POST /admin/catalogue/products/:id/media`. The file travels as base64 text. */
export const mediaUploadSchema = z.object({
  fileName: fileNameSchema(['.png', '.jpg', '.jpeg', '.webp']),
  /** At most `MEDIA_MAX_BYTES` once decoded. */
  contentBase64: base64Schema.max(
    Math.ceil(MEDIA_MAX_BYTES / 3) * 4,
    'The file is larger than 2 MB',
  ),
  /** What the picture shows, for people who cannot see it. */
  altText: z.string().trim().min(5).max(160),
  /** Who took it or who supplied it. */
  source: z.string().trim().min(3).max(160),
  licence: mediaLicenceSchema,
});
export type MediaUpload = z.infer<typeof mediaUploadSchema>;

export const adminMediaSchema = z.object({
  id: z.uuid(),
  fileName: z.string(),
  contentType: z.string(),
  byteSize: z.int().positive(),
  width: z.int().positive(),
  height: z.int().positive(),
  altText: z.string(),
  source: z.string(),
  licence: mediaLicenceSchema,
  /** Approved pictures are shown in the store once the product is published. */
  approved: z.boolean(),
  approvedAt: z.iso.datetime().nullable(),
  /** Address of the file for staff, whether or not it is approved. */
  url: z.string().startsWith('/'),
});
export type AdminMedia = z.infer<typeof adminMediaSchema>;

/** One thing that stops a product from being published, in words staff can act on. */
export const publicationBlockerSchema = z.object({
  code: z.string(),
  message: z.string(),
});
export type PublicationBlocker = z.infer<typeof publicationBlockerSchema>;

const productReference = {
  id: z.uuid(),
  slug: slugSchema,
  title: z.string().min(1).max(160),
  state: publicationStateSchema,
  demo: z.boolean(),
  featured: z.boolean(),
  category: z.object({ id: z.uuid(), name: z.string() }),
  brand: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  updatedAt: z.iso.datetime(),
};

/** A product in the staff list. */
export const adminProductSummarySchema = z.object({
  ...productReference,
  variantCount: z.int().nonnegative(),
  /** The code of its first variant, if it has one. */
  firstSku: z.string().nullable(),
});
export type AdminProductSummary = z.infer<typeof adminProductSummarySchema>;

/** Query of `GET /admin/catalogue/products`. */
export const adminProductListQuerySchema = z.object({
  state: publicationStateSchema.optional(),
  /** Only products filed under this category or its subcategories. */
  categoryId: z.uuid().optional(),
  /** Part of a title or a code. */
  q: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminProductListQuery = z.infer<typeof adminProductListQuerySchema>;

/** `GET /admin/catalogue/products`, most recently changed first. */
export const adminProductPageSchema = z.object({
  items: z.array(adminProductSummarySchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type AdminProductPage = z.infer<typeof adminProductPageSchema>;

/** A product with everything staff edit. */
export const adminProductSchema = z.object({
  ...productReference,
  description: z.string(),
  attributes: attributeValuesSchema,
  /** True once the product has been public. Its address and codes are then fixed. */
  everPublished: z.boolean(),
  publishedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  variants: z.array(adminVariantSchema),
  media: z.array(adminMediaSchema),
  /** The specifications its category asks for, inherited ones included. */
  attributeSchema: z.array(categoryAttributeSchema),
  /** What stops it from being published as it stands. Empty when nothing does. */
  blockers: z.array(publicationBlockerSchema),
});
export type AdminProduct = z.infer<typeof adminProductSchema>;

const productFields = {
  title: z.string().trim().min(3).max(160),
  categoryId: z.uuid('Choose a category'),
  brandId: z.uuid().nullish(),
  description: z.string().trim().max(2000).default(''),
  /** Sample data: shown with a "Demo" label wherever it appears. */
  demo: z.boolean().default(false),
  /** Shown on the home page. */
  featured: z.boolean().default(false),
};

/** Body of `POST /admin/catalogue/products`. The product starts as a draft. */
export const productCreateSchema = z.object({
  ...productFields,
  /** Left out, it is made from the title. */
  slug: slugSchema.optional(),
});
export type ProductCreate = z.infer<typeof productCreateSchema>;

/** Body of `PATCH /admin/catalogue/products/:id`. */
export const productUpdateSchema = z.object({
  ...productFields,
  attributes: attributeValuesSchema.default({}),
});
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

/** Body of `POST /admin/catalogue/products/:id/transition`. */
export const productTransitionRequestSchema = z
  .object({
    transition: productTransitionSchema,
    /** Why. Needed to send a product back or to take it out of the store. */
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((request, context) => {
    const note = request.note ?? '';
    if (PRODUCT_TRANSITION_RULES[request.transition].noteRequired && note.length < 5) {
      context.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Say why, in at least 5 characters',
      });
    }
  });
export type ProductTransitionRequest = z.infer<typeof productTransitionRequestSchema>;

/** Answer of a `DELETE` that removed something. */
export const removedSchema = z.object({ removed: z.literal(true) });
export type Removed = z.infer<typeof removedSchema>;

// --- Import from a spreadsheet --------------------------------------------------------------

/** The largest import file accepted, in characters: about 1 MB. */
export const IMPORT_MAX_CHARACTERS = 1_000_000;
/** The most rows of products one file may hold. */
export const IMPORT_MAX_ROWS = 500;

/**
 * The columns of an import file. One row is one variant; rows with the same `product_title`
 * and `category` are the variants of one product. Specifications are given in columns named
 * `attr:` and the attribute's code, for example `attr:length_mm`.
 */
export const IMPORT_COLUMNS = [
  'product_title',
  'category',
  'brand',
  'description',
  'sku',
  'variant_name',
  'pack_quantity',
  'pack_unit',
  'price',
  'min_quantity',
  'quantity_step',
  'sale_mode',
  'demo',
] as const;
export const IMPORT_REQUIRED_COLUMNS = [
  'product_title',
  'category',
  'sku',
  'pack_quantity',
  'pack_unit',
  'price',
] as const;
/** What comes before an attribute's code in a column heading. */
export const IMPORT_ATTRIBUTE_PREFIX = 'attr:';
/**
 * The columns the report of rejected rows adds to a file. An import skips them, so a
 * corrected report can be uploaded as it is.
 */
export const IMPORT_REPORT_COLUMNS = ['row', 'errors'] as const;

/** Body of `POST /admin/imports`: the file's name and its text. */
export const importUploadSchema = z.object({
  fileName: fileNameSchema(['.csv']),
  content: z
    .string()
    .min(1, 'The file is empty')
    .max(IMPORT_MAX_CHARACTERS, 'The file is larger than 1 MB'),
});
export type ImportUpload = z.infer<typeof importUploadSchema>;

export const IMPORT_STATUSES = ['previewed', 'committed'] as const;
export const importStatusSchema = z.enum(IMPORT_STATUSES);
export type ImportStatus = z.infer<typeof importStatusSchema>;

export const IMPORT_STATUS_LABELS: Record<ImportStatus, string> = {
  previewed: 'Checked, not imported',
  committed: 'Imported',
};

export const IMPORT_ROW_OUTCOMES = ['valid', 'rejected', 'created'] as const;
export const importRowOutcomeSchema = z.enum(IMPORT_ROW_OUTCOMES);
export type ImportRowOutcome = z.infer<typeof importRowOutcomeSchema>;

export const IMPORT_ROW_OUTCOME_LABELS: Record<ImportRowOutcome, string> = {
  valid: 'Ready to import',
  rejected: 'Rejected',
  created: 'Imported',
};

export const importRowSchema = z.object({
  /** The row's number in the file, counting the heading row as 1. */
  rowNumber: z.int().min(2),
  outcome: importRowOutcomeSchema,
  sku: z.string().nullable(),
  title: z.string().nullable(),
  /** Why the row was rejected. Empty otherwise. */
  errors: z.array(z.string()),
});
export type ImportRow = z.infer<typeof importRowSchema>;

const importJobFields = {
  id: z.uuid(),
  fileName: z.string(),
  status: importStatusSchema,
  rowCount: z.int().nonnegative(),
  validCount: z.int().nonnegative(),
  rejectedCount: z.int().nonnegative(),
  /** Products made when the import was committed. */
  createdCount: z.int().nonnegative(),
  uploadedBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
  committedAt: z.iso.datetime().nullable(),
};

export const importJobSummarySchema = z.object(importJobFields);
export type ImportJobSummary = z.infer<typeof importJobSummarySchema>;

/** Query of `GET /admin/imports`. */
export const importListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ImportListQuery = z.infer<typeof importListQuerySchema>;

/** `GET /admin/imports`, newest first. */
export const importJobPageSchema = z.object({
  items: z.array(importJobSummarySchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type ImportJobPage = z.infer<typeof importJobPageSchema>;

/** Query of `GET /admin/imports/:id`. */
export const importRowsQuerySchema = z.object({
  outcome: importRowOutcomeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type ImportRowsQuery = z.infer<typeof importRowsQuerySchema>;

/** `GET /admin/imports/:id`: the job, how many products it would make, and a page of rows. */
export const importJobSchema = z.object({
  ...importJobFields,
  /** How many products the rows that are ready would make. */
  productCount: z.int().nonnegative(),
  rows: z.object({
    items: z.array(importRowSchema),
    page: z.int().min(1),
    pageSize: z.int().min(1).max(100),
    total: z.int().nonnegative(),
  }),
});
export type ImportJob = z.infer<typeof importJobSchema>;

/** `GET /admin/imports/:id/rejected`: the rejected rows as a file to correct and send again. */
export const importRejectedReportSchema = z.object({
  fileName: z.string(),
  /** CSV text: the original columns and a last column, `errors`. */
  content: z.string(),
  rowCount: z.int().nonnegative(),
});
export type ImportRejectedReport = z.infer<typeof importRejectedReportSchema>;
