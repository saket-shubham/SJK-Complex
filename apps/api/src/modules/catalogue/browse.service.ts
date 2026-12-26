import { Injectable } from '@nestjs/common';
import {
  COLLECTION_CHOSEN_BY,
  COMPARE_MAX_PRODUCTS,
  NOT_SPECIFIED_TEXT,
  type BrandCard,
  type BrandPage,
  type BrandPageQuery,
  type CollectionCard,
  type CollectionPage,
  type CollectionPageQuery,
  type CompareResponse,
  type CompareRow,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { displayValue } from './attributes.js';
import { PUBLIC_PRODUCT, definitionsOf, detailInclude, valuesOf } from './catalogue.rows.js';
import { CatalogueService } from './catalogue.service.js';

// More ways into the catalogue (Phase 11): brand pages, collections and the comparison.
//
// Each of them finds products and nothing more. What the public may see is PUBLIC_PRODUCT in
// every query here, the lists are the catalogue's own listing (`CatalogueService.listingOf`),
// and the cards are the catalogue's own cards.

/** A public product that is not sample data. One of them makes a brand or a collection real. */
const REAL_PUBLIC_PRODUCT = {
  AND: [PUBLIC_PRODUCT, { isDemo: false }],
} satisfies Prisma.ProductWhereInput;

/** A brand that has a page: the store uses it, and the public can see a product of it. */
const BRAND_WITH_PAGE = {
  status: 'active',
  products: { some: PUBLIC_PRODUCT },
} satisfies Prisma.BrandWhereInput;

const BRAND_CARD = {
  id: true,
  slug: true,
  name: true,
  _count: { select: { products: { where: PUBLIC_PRODUCT } } },
  products: { where: REAL_PUBLIC_PRODUCT, select: { id: true }, take: 1 },
} satisfies Prisma.BrandSelect;
type BrandRow = Prisma.BrandGetPayload<{ select: typeof BRAND_CARD }>;

function toBrandCard(row: BrandRow): BrandCard {
  return {
    slug: row.slug,
    name: row.name,
    productCount: row._count.products,
    // A brand that only sample products carry is sample data itself.
    demo: row.products.length === 0,
  };
}

/** A collection the public sees: staff have shown it, and a product of it is public. */
const SHOWN_COLLECTION = {
  status: 'shown',
  items: { some: { product: PUBLIC_PRODUCT } },
} satisfies Prisma.CollectionWhereInput;

const COLLECTION_CARD = {
  id: true,
  slug: true,
  title: true,
  summary: true,
  isDemo: true,
  _count: { select: { items: { where: { product: PUBLIC_PRODUCT } } } },
  items: { where: { product: REAL_PUBLIC_PRODUCT }, select: { id: true }, take: 1 },
} satisfies Prisma.CollectionSelect;
type CollectionRow = Prisma.CollectionGetPayload<{ select: typeof COLLECTION_CARD }>;

function toCollectionCard(row: CollectionRow): CollectionCard {
  return {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    productCount: row._count.items,
    demo: row.isDemo || row.items.length === 0,
  };
}

/** The order of a collection's products everywhere: as staff arranged them. */
export const COLLECTION_ITEM_ORDER = [
  { sortOrder: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.CollectionItemOrderByWithRelationInput[];

const byText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

interface CompareField {
  key: string;
  code: string;
  label: string;
  unit: string | null;
  sortOrder: number;
}

/** Two categories share a row when they ask for the same thing under the same name and unit. */
function fieldKey(field: { code: string; label: string; unit: string | null }): string {
  return JSON.stringify([field.code, field.label, field.unit]);
}

@Injectable()
export class BrowseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogue: CatalogueService,
  ) {}

  // --- Brands -----------------------------------------------------------------------------

  async listBrands(): Promise<BrandCard[]> {
    const rows = await this.prisma.brand.findMany({
      where: BRAND_WITH_PAGE,
      orderBy: [{ name: 'asc' }, { slug: 'asc' }],
      select: BRAND_CARD,
    });
    return rows.map(toBrandCard);
  }

  /** One brand and a page of its products. `undefined` for a brand that has no page. */
  async brandPage(slug: string, query: BrandPageQuery): Promise<BrandPage | undefined> {
    const row = await this.prisma.brand.findFirst({
      where: { slug, ...BRAND_WITH_PAGE },
      select: BRAND_CARD,
    });
    if (row === null) return undefined;
    const listing = await this.catalogue.listingOf({ brandId: row.id }, query, {
      categoryFacet: true,
    });
    return { brand: toBrandCard(row), ...listing };
  }

  // --- Collections ------------------------------------------------------------------------

  async listCollections(): Promise<CollectionCard[]> {
    const rows = await this.prisma.collection.findMany({
      where: SHOWN_COLLECTION,
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }, { id: 'asc' }],
      select: COLLECTION_CARD,
    });
    return rows.map(toCollectionCard);
  }

  /**
   * One collection and a page of its products, in the order staff gave them unless another
   * is asked for. `undefined` for a collection the public does not see.
   */
  async collectionPage(
    slug: string,
    query: CollectionPageQuery,
  ): Promise<CollectionPage | undefined> {
    const row = await this.prisma.collection.findFirst({
      where: { slug, ...SHOWN_COLLECTION },
      select: COLLECTION_CARD,
    });
    if (row === null) return undefined;
    const items = await this.prisma.collectionItem.findMany({
      where: { collectionId: row.id },
      orderBy: COLLECTION_ITEM_ORDER,
      select: { productId: true },
    });
    const { products } = await this.catalogue.listingOf(
      { collectionItems: { some: { collectionId: row.id } } },
      query,
      { order: items.map((item) => item.productId) },
    );
    return { collection: toCollectionCard(row), chosenBy: COLLECTION_CHOSEN_BY, products };
  }

  // --- Comparison -------------------------------------------------------------------------

  /**
   * Up to four public products side by side: their cards, and one row for each specification
   * that their categories ask for. A slug the public may not see is reported as dropped and
   * nothing else is said about it. Stock is not part of the answer.
   */
  async compare(slugs: readonly string[]): Promise<CompareResponse> {
    const asked = [...new Set(slugs)];
    if (asked.length === 0) return { products: [], rows: [], dropped: [] };

    const found = await this.prisma.product.findMany({
      where: { AND: [PUBLIC_PRODUCT, { slug: { in: asked } }] },
      // The cards carry the pictures, so none is needed here.
      include: detailInclude(false),
    });
    const cards = await this.catalogue.cards(found.map((row) => row.id));
    const cardBySlug = new Map(cards.map((card) => [card.slug, card]));
    const rowBySlug = new Map(found.map((row) => [row.slug, row]));

    const compared: { row: (typeof found)[number]; card: (typeof cards)[number] }[] = [];
    const dropped: CompareResponse['dropped'] = [];
    for (const slug of asked) {
      const row = rowBySlug.get(slug);
      const card = cardBySlug.get(slug);
      if (row === undefined || card === undefined) dropped.push({ slug, reason: 'not_found' });
      else if (compared.length >= COMPARE_MAX_PRODUCTS)
        dropped.push({ slug, reason: 'over_limit' });
      else compared.push({ row, card });
    }

    const fields = new Map<string, CompareField>();
    const valuesOfProducts = compared.map(({ row }) => {
      const definitions = definitionsOf(row.category);
      // The product's own values first, then those of its sizes on sale, as staff arranged them.
      const sources = [
        valuesOf(row.attributes),
        ...row.variants
          .filter((variant) => variant.status === 'active' && variant.offers.length > 0)
          .map((variant) => valuesOf(variant.attributes)),
      ];
      const values = new Map<string, string[]>();
      for (const definition of definitions) {
        const key = fieldKey(definition);
        const known = fields.get(key);
        if (known === undefined) {
          fields.set(key, {
            key,
            code: definition.code,
            label: definition.label,
            unit: definition.unit,
            sortOrder: definition.sortOrder,
          });
        } else {
          known.sortOrder = Math.min(known.sortOrder, definition.sortOrder);
        }
        const seen: string[] = [];
        for (const source of sources) {
          const value = displayValue(source[definition.code]);
          if (value !== undefined && !seen.includes(value)) seen.push(value);
        }
        values.set(key, seen);
      }
      return values;
    });

    // An order that depends on the specifications alone, not on which product was named first.
    const ordered = [...fields.values()].sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        byText.compare(a.label, b.label) ||
        byText.compare(a.code, b.code) ||
        byText.compare(a.unit ?? '', b.unit ?? ''),
    );
    const rows: CompareRow[] = ordered.map((field) => ({
      code: field.code,
      label: field.label,
      unit: field.unit,
      cells: valuesOfProducts.map((values) => {
        const own = values.get(field.key) ?? [];
        return { values: own, text: own.length === 0 ? NOT_SPECIFIED_TEXT : own.join(', ') };
      }),
    }));

    return { products: compared.map(({ card }) => card), rows, dropped };
  }
}
