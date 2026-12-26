import { Injectable } from '@nestjs/common';
import type {
  Category,
  CategoryFiltersQuery,
  ListingFilters,
  ProductDetail,
  ProductListQuery,
  ProductPage,
  ProductSummary,
  RelatedProducts,
  SearchQuery,
  SearchResponse,
  SuggestQuery,
  SuggestResponse,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, demoDataAllowed, type Prisma } from '../../platform/database/index.js';
import {
  LISTING_SELECT,
  PUBLIC_CATEGORY,
  PUBLIC_PRODUCT,
  WITH_DEFINITIONS,
  detailInclude,
  facetDefinitionsOf,
  summaryInclude,
  toCategory,
  toDetail,
  toListingRow,
  toSummary,
} from './catalogue.rows.js';
import {
  buildListing,
  hasChoice,
  sharedValues,
  sortListing,
  type FacetDefinition,
  type ListingRow,
} from './listing.js';
import { SearchProvider } from './search.provider.js';
import {
  correctableWords,
  correctedText,
  matchesPlan,
  planSearch,
  type SearchPlan,
  type SynonymGroup,
} from './search-terms.js';

/** The order of a public list when none is asked for: oldest first, which is stable. */
const LIST_ORDER = [
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.ProductOrderByWithRelationInput[];

const CATEGORY_ORDER = [
  { sortOrder: 'asc' },
  { name: 'asc' },
] satisfies Prisma.CategoryOrderByWithRelationInput[];

/**
 * The most products one list is narrowed and sorted over. Filters, counts and sorting are
 * worked out in this process (listing.ts), over small rows; a category or a search result
 * larger than this would be cut, in the order the products were added. Known issue 37.
 */
export const LISTING_LIMIT = 5000;

/** The most products a search ranks. */
const SEARCH_CANDIDATES = 1000;

const SUGGESTED_PRODUCTS = 6;
const SUGGESTED_CATEGORIES = 3;
const RELATED_PRODUCTS = 4;

/** Products of a category, and of its subcategories. */
function inCategory(slug: string): Prisma.ProductWhereInput {
  return { OR: [{ category: { slug } }, { category: { parent: { slug } } }] };
}

interface Found {
  plan: SearchPlan;
  /** Public products that match, best match first. */
  rows: ListingRow[];
  categories: Category[];
}

/**
 * Read access to the catalogue as the public sees it: products that staff have published, in
 * categories the store shows, with at least one variant on sale. Everything here is read
 * from the database on each request, so what staff change is what the next visitor sees.
 */
@Injectable()
export class CatalogueService {
  /** Whether a stand-in picture may be shown here (ADR 0028). */
  private readonly standIns: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly searchProvider: SearchProvider,
    config: AppConfig,
  ) {
    this.standIns = demoDataAllowed(config);
  }

  async listCategories(): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({
      where: PUBLIC_CATEGORY,
      orderBy: CATEGORY_ORDER,
      include: { parent: { select: { slug: true, sortOrder: true } } },
    });
    // Top-level categories in their order, each followed by its subcategories.
    const top = rows.filter((row) => row.parentId === null);
    return top.flatMap((parent) => [
      toCategory(parent),
      ...rows.filter((row) => row.parentId === parent.id).map(toCategory),
    ]);
  }

  async findCategory(slug: string): Promise<Category | undefined> {
    const row = await this.prisma.category.findFirst({
      where: { slug, ...PUBLIC_CATEGORY },
      include: { parent: { select: { slug: true } } },
    });
    return row === null ? undefined : toCategory(row);
  }

  /**
   * One page of products. With no order and no filter asked for, the database pages the
   * list itself, as it always has. With either, the public products of the category are
   * narrowed and sorted here and the page is cut from the result.
   */
  async listProducts(query: ProductListQuery): Promise<ProductPage> {
    const where: Prisma.ProductWhereInput = {
      AND: [
        PUBLIC_PRODUCT,
        // A category's list includes what is filed under its subcategories.
        query.category === undefined ? {} : inCategory(query.category),
        query.featured === undefined ? {} : { isFeatured: query.featured },
      ],
    };
    if (query.sort !== undefined || hasChoice(query)) {
      const [rows, definitions] = await Promise.all([
        this.listingRows(where),
        query.category === undefined ? [] : this.facetDefinitions(query.category),
      ]);
      const listing = buildListing(rows, definitions, query);
      return this.page(sortListing(listing.rows, query.sort), query);
    }

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: LIST_ORDER,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: summaryInclude(this.standIns),
      }),
      this.prisma.product.count({ where }),
    ]);
    return {
      items: rows.flatMap((row) => toSummary(row) ?? []),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /**
   * What a category's list can be narrowed by, given what is already chosen: the brands
   * and the specification values that occur among its products, each with a count, and the
   * range of prices. `undefined` for a category the public cannot see.
   */
  async categoryFilters(
    slug: string,
    query: CategoryFiltersQuery,
  ): Promise<ListingFilters | undefined> {
    const category = await this.prisma.category.findFirst({
      where: { slug, ...PUBLIC_CATEGORY },
      include: WITH_DEFINITIONS,
    });
    if (category === null) return undefined;
    const rows = await this.listingRows({ AND: [PUBLIC_PRODUCT, inCategory(slug)] });
    return buildListing(rows, facetDefinitionsOf(category), query).filters;
  }

  async findProduct(slug: string): Promise<ProductDetail | undefined> {
    const row = await this.prisma.product.findFirst({
      where: { slug, ...PUBLIC_PRODUCT },
      include: detailInclude(this.standIns),
    });
    return row === null ? undefined : toDetail(row);
  }

  /**
   * Other products of the same category, those that share the most specification values
   * first. `undefined` for a product the public cannot see.
   */
  async relatedProducts(slug: string): Promise<RelatedProducts | undefined> {
    const product = await this.prisma.product.findFirst({
      where: { slug, ...PUBLIC_PRODUCT },
      select: { ...LISTING_SELECT, categoryId: true },
    });
    const self = product === null ? undefined : toListingRow(product);
    if (product === null || self === undefined) return undefined;

    const others = await this.listingRows({
      AND: [PUBLIC_PRODUCT, { categoryId: product.categoryId }, { id: { not: product.id } }],
    });
    // Sorting keeps the order of equals, so products that are equally alike stay in the
    // order they were added.
    const nearest = others
      .map((row) => ({ row, shared: sharedValues(self, row) }))
      .sort((a, b) => b.shared - a.shared)
      .slice(0, RELATED_PRODUCTS)
      .map((entry) => entry.row.id);
    return {
      rule: 'same_category',
      category: { slug: product.category.slug, name: product.category.name },
      items: await this.summaries(nearest),
    };
  }

  /**
   * Search by name, brand, category, specification value and product code, with synonyms
   * and plural forms. Where nothing matches the text as typed and one of its words is close
   * to a word of the catalogue, the results are for the corrected text and say so.
   */
  async search(query: SearchQuery): Promise<SearchResponse> {
    const cleaned = query.q.split(/\s+/).join(' ');
    const synonyms = await this.searchProvider.synonyms();
    let found = await this.find(planSearch(query.q, synonyms));
    let correctedQuery: string | null = null;
    if (found.rows.length === 0 && found.categories.length === 0) {
      const corrected = await this.correct(found.plan, synonyms);
      if (corrected !== undefined) {
        found = corrected.found;
        correctedQuery = corrected.text;
      }
    }

    const definitions =
      query.category === undefined ? [] : await this.facetDefinitions(query.category);
    const listing = buildListing(found.rows, definitions, query, {
      categoryFacet: { chosen: query.category },
    });
    return {
      query: cleaned,
      correctedQuery,
      categories: found.categories,
      products: await this.page(sortListing(listing.rows, query.sort), query),
      filters: listing.filters,
    };
  }

  /** A few categories and products for text that is still being typed. Spelling is not corrected. */
  async suggest(query: SuggestQuery): Promise<SuggestResponse> {
    const synonyms = await this.searchProvider.synonyms();
    const plan = planSearch(query.q, synonyms);
    const [categories, ids] = await Promise.all([
      this.matchingCategories(plan),
      this.searchProvider.candidates(plan, SUGGESTED_PRODUCTS * 4),
    ]);
    const products = await this.summaries(ids);
    return {
      query: query.q.split(/\s+/).join(' '),
      categories: categories
        .slice(0, SUGGESTED_CATEGORIES)
        .map((category) => ({ slug: category.slug, name: category.name })),
      products: products.slice(0, SUGGESTED_PRODUCTS).map((product) => ({
        slug: product.slug,
        title: product.title,
        sku: product.sku,
        demo: product.demo,
      })),
    };
  }

  /** The public products and categories a plan finds. */
  private async find(plan: SearchPlan): Promise<Found> {
    // A search made only of punctuation has no words and must find nothing, not everything.
    if (plan.units.length === 0) return { plan, rows: [], categories: [] };
    const [categories, ids] = await Promise.all([
      this.matchingCategories(plan),
      this.searchProvider.candidates(plan, SEARCH_CANDIDATES),
    ]);
    // The search engine proposes; this query decides. A candidate the public may not see
    // is not in its answer, whatever the search rows hold.
    const rows = await this.listingRows({ AND: [PUBLIC_PRODUCT, { id: { in: ids } }] });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return { plan, rows: ids.flatMap((id) => byId.get(id) ?? []), categories };
  }

  /**
   * A second search with the spelling put right, where that finds something. Only words the
   * catalogue does not have are changed, and only to a word that is close; if any such word
   * has no close one, nothing is corrected, because the rest would then be a different search.
   */
  private async correct(
    plan: SearchPlan,
    synonyms: readonly SynonymGroup[],
  ): Promise<{ found: Found; text: string } | undefined> {
    const checks = await this.searchProvider.checkWords(correctableWords(plan));
    const corrections = new Map<string, string>();
    for (const check of checks) {
      if (check.known) continue;
      if (check.nearest === null) return undefined;
      corrections.set(check.word, check.nearest);
    }
    if (corrections.size === 0) return undefined;
    const text = correctedText(plan, corrections);
    const found = await this.find(planSearch(text, synonyms));
    // A correction that leads to nothing the visitor may see is not offered at all.
    return found.rows.length === 0 && found.categories.length === 0 ? undefined : { found, text };
  }

  private async matchingCategories(plan: SearchPlan): Promise<Category[]> {
    const categories = await this.listCategories();
    return categories.filter((category) =>
      matchesPlan(plan, [category.name, category.navLabel, ...category.includes].join(' ')),
    );
  }

  /** The specifications a public category's lists can be narrowed by. None if it is not public. */
  private async facetDefinitions(slug: string): Promise<FacetDefinition[]> {
    const category = await this.prisma.category.findFirst({
      where: { slug, ...PUBLIC_CATEGORY },
      include: WITH_DEFINITIONS,
    });
    return category === null ? [] : facetDefinitionsOf(category);
  }

  /** Small rows of the products that `where` selects, which must include PUBLIC_PRODUCT. */
  private async listingRows(where: Prisma.ProductWhereInput): Promise<ListingRow[]> {
    const rows = await this.prisma.product.findMany({
      where,
      orderBy: LIST_ORDER,
      take: LISTING_LIMIT,
      select: LISTING_SELECT,
    });
    return rows.flatMap((row) => toListingRow(row) ?? []);
  }

  /** Product cards for these ids, in the order given. An id that is no longer public is left out. */
  private async summaries(ids: readonly string[]): Promise<ProductSummary[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.product.findMany({
      where: { AND: [PUBLIC_PRODUCT, { id: { in: [...ids] } }] },
      include: summaryInclude(this.standIns),
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      return row === undefined ? [] : (toSummary(row) ?? []);
    });
  }

  /** One page of an ordered list, as product cards. */
  private async page(
    rows: readonly ListingRow[],
    query: { page: number; pageSize: number },
  ): Promise<ProductPage> {
    const start = (query.page - 1) * query.pageSize;
    const ids = rows.slice(start, start + query.pageSize).map((row) => row.id);
    return {
      items: await this.summaries(ids),
      page: query.page,
      pageSize: query.pageSize,
      total: rows.length,
    };
  }

  // --- Lists that other pages are built from (Phase 11) ----------------------------------

  /**
   * Product cards for these ids, in the order given. An id the public may not see is left
   * out: whoever found the ids (a wish list, a comparison) does not decide what is public.
   */
  cards(ids: readonly string[]): Promise<ProductSummary[]> {
    return this.summaries(ids);
  }

  /**
   * The public products among those `where` selects, narrowed, sorted and paged as a
   * category list and search results are. A brand's page and a collection's page are built
   * from this, so that there is one listing and not three.
   *
   * `order` is the order the list has when none is asked for (a collection's own order);
   * without it that is the order in which the products were added. `categoryFacet` gives
   * the list a facet of categories, as search results have, and the specification filters
   * of the category chosen.
   */
  async listingOf(
    where: Prisma.ProductWhereInput,
    query: {
      category?: string | undefined;
      sort?: ProductListQuery['sort'];
      attr?: readonly string[] | undefined;
      priceMin?: number | undefined;
      priceMax?: number | undefined;
      page: number;
      pageSize: number;
    },
    options: { order?: readonly string[]; categoryFacet?: boolean } = {},
  ): Promise<{ products: ProductPage; filters: ListingFilters }> {
    let rows = await this.listingRows({ AND: [PUBLIC_PRODUCT, where] });
    if (options.order !== undefined) {
      const place = new Map(options.order.map((id, index) => [id, index]));
      const last = options.order.length;
      rows = [...rows].sort((a, b) => (place.get(a.id) ?? last) - (place.get(b.id) ?? last));
    }
    const withFacet = options.categoryFacet === true;
    const definitions =
      withFacet && query.category !== undefined ? await this.facetDefinitions(query.category) : [];
    const listing = buildListing(
      rows,
      definitions,
      { brand: [], attr: query.attr ?? [], priceMin: query.priceMin, priceMax: query.priceMax },
      withFacet ? { categoryFacet: { chosen: query.category } } : {},
    );
    return {
      products: await this.page(sortListing(listing.rows, query.sort), query),
      filters: listing.filters,
    };
  }
}
