import {
  API_BASE_PATH,
  STAND_IN_LICENCE,
  type Category,
  type ProductDetail,
  type ProductImage,
  type ProductSummary,
  type ProductVariant,
  type SegmentCode,
  type SpecificationField,
  type UnavailableVariant,
} from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';
import { STOCK_FOR_AVAILABILITY, availabilityOf } from '../inventory/index.js';
import { toSpecifications, type AttributeDefinition } from './attributes.js';
import { collectValues, type FacetDefinition, type ListingRow } from './listing.js';

// What "public" means, in one place. Every query that answers a visitor is built from these,
// so a draft, a hidden category or a variant with no price cannot slip into one of them.

/** A category the store shows: not hidden, not restricted, and neither is its parent. */
export const PUBLIC_CATEGORY = {
  status: 'active',
  isRestricted: false,
  OR: [{ parentId: null }, { parent: { status: 'active', isRestricted: false } }],
} satisfies Prisma.CategoryWhereInput;

/** A variant that is on sale: active, with an active offer from an active seller. */
export const ON_SALE_VARIANT = {
  status: 'active',
  offers: { some: { status: 'active', seller: { status: 'active' } } },
} satisfies Prisma.VariantWhereInput;

/** A product the public may see: published, in a public category, with something on sale. */
export const PUBLIC_PRODUCT = {
  publicationState: 'published',
  category: PUBLIC_CATEGORY,
  variants: { some: ON_SALE_VARIANT },
} satisfies Prisma.ProductWhereInput;

/** The order of a product's sizes everywhere: as staff arranged them. */
const VARIANT_ORDER = [
  { sortOrder: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.VariantOrderByWithRelationInput[];

/** The offer a size is sold by: the first active one. There is one seller, so one offer. */
export const SELLING_OFFER = {
  where: { status: 'active' },
  orderBy: { createdAt: 'asc' },
  take: 1,
} satisfies Prisma.Variant$offersArgs;

const WITH_SELLING_OFFER = {
  offers: {
    ...SELLING_OFFER,
    // Prices for verified businesses are not sent to anyone yet: buying as a business is
    // built in Phase 9, and until then nobody may be shown them.
    include: {
      tiers: { where: { audience: 'all' }, orderBy: { minQty: 'asc' } },
      // Read for one word only, "in stock" or not: no stock figure goes into any answer.
      inventory: STOCK_FOR_AVAILABILITY,
    },
  },
} satisfies Prisma.VariantInclude;

const ON_SALE_VARIANTS = {
  where: ON_SALE_VARIANT,
  orderBy: VARIANT_ORDER,
  include: WITH_SELLING_OFFER,
} satisfies Prisma.Product$variantsArgs;

/**
 * A size a product's own page lists: on sale, or marked as unavailable by staff. With
 * `PUBLIC_PRODUCT` for its product, it is a size the public may see; a quotation may be
 * asked for such a size (Phase 9).
 */
export const LISTED_VARIANT = {
  OR: [ON_SALE_VARIANT, { status: 'unavailable' }],
} satisfies Prisma.VariantWhereInput;

/**
 * The sizes a product's own page lists: those on sale, and those staff have marked as
 * unavailable, which are shown without a price. A hidden size is in neither.
 *
 * This widens what is shown of a product that is already public. It never makes a product
 * public: that is `PUBLIC_PRODUCT`, which still asks for a size that is on sale.
 */
const LISTED_VARIANTS = {
  where: LISTED_VARIANT,
  orderBy: VARIANT_ORDER,
  include: WITH_SELLING_OFFER,
} satisfies Prisma.Product$variantsArgs;

/**
 * The pictures the public may see: approved, and a stand-in only where demo data is allowed
 * (`standIns`). The answers and the route that serves the files both use it.
 */
export function publicMedia(standIns: boolean) {
  return {
    approvedAt: { not: null },
    ...(standIns ? {} : { licence: { not: STAND_IN_LICENCE } }),
  } satisfies Prisma.ProductMediaWhereInput;
}

function mediaOf(standIns: boolean) {
  return {
    where: publicMedia(standIns),
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { storageKey: true, altText: true, width: true, height: true, licence: true },
  } satisfies Prisma.Product$mediaArgs;
}

/** What a product card needs. */
export function summaryInclude(standIns: boolean) {
  return {
    category: { select: { slug: true, name: true } },
    brand: { select: { slug: true, name: true } },
    variants: ON_SALE_VARIANTS,
    media: mediaOf(standIns),
  } satisfies Prisma.ProductInclude;
}
export type SummaryRow = Prisma.ProductGetPayload<{
  include: ReturnType<typeof summaryInclude>;
}>;

/** What a product's own page needs. */
export function detailInclude(standIns: boolean) {
  return {
    category: {
      include: { attributes: true, parent: { include: { attributes: true } } },
    },
    brand: { select: { slug: true, name: true, status: true } },
    variants: LISTED_VARIANTS,
    media: mediaOf(standIns),
  } satisfies Prisma.ProductInclude;
}
export type DetailRow = Prisma.ProductGetPayload<{ include: ReturnType<typeof detailInclude> }>;

/**
 * What filtering and sorting a list need of each product, and no more: lists are narrowed
 * in the API process (see listing.ts), so the rows are kept small.
 */
export const LISTING_SELECT = {
  id: true,
  title: true,
  attributes: true,
  createdAt: true,
  firstPublishedAt: true,
  category: {
    select: { slug: true, name: true, parent: { select: { slug: true, name: true } } },
  },
  brand: { select: { slug: true, name: true } },
  variants: {
    where: ON_SALE_VARIANT,
    orderBy: VARIANT_ORDER,
    select: {
      attributes: true,
      offers: { ...SELLING_OFFER, select: { unitPriceMinor: true, saleMode: true } },
    },
  },
} satisfies Prisma.ProductSelect;
export type ListingDbRow = Prisma.ProductGetPayload<{ select: typeof LISTING_SELECT }>;

/** A category with the specifications it and its parent ask for. */
export const WITH_DEFINITIONS = {
  attributes: true,
  parent: { include: { attributes: true } },
} satisfies Prisma.CategoryInclude;

type CategoryRow = Prisma.CategoryGetPayload<{ include: { parent: { select: { slug: true } } } }>;
type AttributeRow = Prisma.CategoryAttributeGetPayload<object>;

export function toCategory(row: CategoryRow): Category {
  return {
    slug: row.slug,
    name: row.name,
    navLabel: row.navLabel,
    description: row.description,
    includes: row.includes,
    segments: row.segments as SegmentCode[],
    parentSlug: row.parent?.slug ?? null,
  };
}

export function toDefinition(row: AttributeRow): AttributeDefinition {
  return {
    code: row.code,
    label: row.label,
    dataType: row.dataType,
    unit: row.unit,
    required: row.isRequired,
    allowedValues: row.allowedValues,
    sortOrder: row.sortOrder,
  };
}

/**
 * The specifications a category asks for: its parent's, then its own. Where both have the
 * same code, the category's own counts.
 */
export function definitionsOf(category: {
  attributes: readonly AttributeRow[];
  parent: { attributes: readonly AttributeRow[] } | null;
}): AttributeDefinition[] {
  const byCode = new Map<string, AttributeDefinition>();
  for (const row of [...(category.parent?.attributes ?? []), ...category.attributes]) {
    byCode.set(row.code, toDefinition(row));
  }
  return [...byCode.values()];
}

/**
 * The specifications a category's lists can be narrowed by: those staff marked as a filter,
 * the parent's and the category's own.
 */
export function facetDefinitionsOf(category: {
  attributes: readonly AttributeRow[];
  parent: { attributes: readonly AttributeRow[] } | null;
}): FacetDefinition[] {
  const byCode = new Map<string, AttributeRow>();
  for (const row of [...(category.parent?.attributes ?? []), ...category.attributes]) {
    byCode.set(row.code, row);
  }
  return [...byCode.values()]
    .filter((row) => row.isFilterable)
    .map((row) => ({
      code: row.code,
      label: row.label,
      dataType: row.dataType,
      unit: row.unit,
      allowedValues: row.allowedValues,
      sortOrder: row.sortOrder,
    }));
}

/** The stored JSON of a product's or variant's specifications, as a plain record. */
export function valuesOf(json: unknown): Record<string, unknown> {
  return typeof json === 'object' && json !== null && !Array.isArray(json)
    ? (json as Record<string, unknown>)
    : {};
}

type VariantRow = SummaryRow['variants'][number];

function toVariant(
  row: VariantRow,
  definitions: readonly AttributeDefinition[],
): ProductVariant | undefined {
  const offer = row.offers[0];
  if (offer === undefined) return undefined;
  return {
    sku: row.canonicalSku,
    name: row.name,
    pack: { quantity: row.packQuantity, unit: row.packUnit },
    price: { amountMinor: Number(offer.unitPriceMinor), currency: 'INR' },
    saleMode: offer.saleMode,
    minQuantity: offer.minQty,
    quantityStep: offer.qtyStep,
    specifications: toSpecifications(definitions, valuesOf(row.attributes)),
    priceTiers: offer.tiers.map((tier) => ({
      minQuantity: tier.minQty,
      maxQuantity: tier.maxQty,
      price: { amountMinor: Number(tier.tierPriceMinor), currency: 'INR' },
    })),
    availability: availabilityOf(offer.inventory),
  };
}

/**
 * A product as filtering and sorting see it. Its price is the one its card shows: that of
 * the first size on sale. `undefined` if the row has nothing on sale.
 */
export function toListingRow(row: ListingDbRow): ListingRow | undefined {
  const onSale = row.variants.filter((variant) => variant.offers.length > 0);
  const offer = onSale[0]?.offers[0];
  if (offer === undefined) return undefined;
  const values = new Map<string, Set<string>>();
  collectValues(values, valuesOf(row.attributes));
  for (const variant of onSale) collectValues(values, valuesOf(variant.attributes));
  return {
    id: row.id,
    title: row.title,
    listedAt: row.firstPublishedAt ?? row.createdAt,
    categorySlug: row.category.slug,
    topCategory: row.category.parent ?? { slug: row.category.slug, name: row.category.name },
    brand: row.brand,
    priceMinor: offer.saleMode === 'buy' ? Number(offer.unitPriceMinor) : null,
    values,
  };
}

/**
 * The pictures to show, in order. A stand-in only fills an empty place: once a product has a
 * picture the store may use, its stand-ins are left out.
 */
export function toImages(media: SummaryRow['media']): ProductImage[] {
  const own = media.filter((picture) => picture.licence !== STAND_IN_LICENCE);
  return (own.length > 0 ? own : media).map((picture) => ({
    url: `${API_BASE_PATH}/media/${picture.storageKey}`,
    alt: picture.altText,
    width: picture.width,
    height: picture.height,
    ...(picture.licence === STAND_IN_LICENCE ? { standIn: true } : {}),
  }));
}

/** A product card. `undefined` if the row has nothing on sale, which the queries exclude. */
export function toSummary(row: SummaryRow): ProductSummary | undefined {
  const variants = row.variants.flatMap((variant) => toVariant(variant, []) ?? []);
  const [first] = variants;
  if (first === undefined) return undefined;
  const [image] = toImages(row.media);
  return {
    slug: row.slug,
    title: row.title,
    sku: first.sku,
    category: row.category,
    brand: row.brand,
    variantCount: variants.length,
    pack: first.pack,
    price: first.price,
    saleMode: first.saleMode,
    demo: row.isDemo,
    ...(image === undefined ? {} : { image }),
  };
}

function toUnavailable(
  row: VariantRow,
  definitions: readonly AttributeDefinition[],
): UnavailableVariant {
  // Whatever price the size has stored stays in the database: a size that cannot be
  // ordered is shown without one.
  return {
    sku: row.canonicalSku,
    name: row.name,
    pack: { quantity: row.packQuantity, unit: row.packUnit },
    specifications: toSpecifications(definitions, valuesOf(row.attributes)),
  };
}

function toFields(definitions: readonly AttributeDefinition[]): SpecificationField[] {
  return [...definitions]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label))
    .map((definition) => ({
      code: definition.code,
      label: definition.label,
      unit: definition.unit,
    }));
}

export function toDetail(row: DetailRow): ProductDetail | undefined {
  const definitions = definitionsOf(row.category);
  const variants = row.variants
    .filter((variant) => variant.status === 'active')
    .flatMap((variant) => toVariant(variant, definitions) ?? []);
  const [first] = variants;
  if (first === undefined) return undefined;
  const images = toImages(row.media);
  return {
    slug: row.slug,
    title: row.title,
    sku: first.sku,
    category: { slug: row.category.slug, name: row.category.name },
    brand: row.brand === null ? null : { slug: row.brand.slug, name: row.brand.name },
    variantCount: variants.length,
    pack: first.pack,
    price: first.price,
    saleMode: first.saleMode,
    demo: row.isDemo,
    description: row.description,
    specifications: toSpecifications(definitions, valuesOf(row.attributes)),
    specificationFields: toFields(definitions),
    variants,
    unavailableVariants: row.variants
      .filter((variant) => variant.status === 'unavailable')
      .map((variant) => toUnavailable(variant, definitions)),
    ...(images[0] === undefined ? {} : { image: images[0] }),
    images,
    // A brand has a page of its own while the store uses it: this product is public, so the
    // page has something to show (Phase 11).
    brandPage: row.brand?.status === 'active',
  };
}
