// Server only: what loaders use to read the catalogue from the API.
import {
  categoryListResponseSchema,
  categorySchema,
  deliveryCheckResponseSchema,
  listingFiltersSchema,
  pincodeSchema,
  productDetailSchema,
  productPageSchema,
  relatedProductsSchema,
  searchResponseSchema,
  skuSchema,
  slugSchema,
  type Category,
  type DeliveryCheckResponse,
  type ListingFilters,
  type ProductDetail,
  type ProductPage,
  type RelatedProducts,
  type SearchResponse,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import { apiGet } from './api.server';
import type { ApiResult } from './api-result';
import { apiListingParams, type ListingState } from './listing';

/**
 * Every category the store shows, subcategories included: each top-level category in its
 * order, followed by its subcategories.
 */
export async function getAllCategories(server: ServerContext): Promise<ApiResult<Category[]>> {
  const result = await apiGet(server, '/categories', categoryListResponseSchema);
  return result.status === 'ok' ? { status: 'ok', data: result.data.items } : result;
}

/** The categories of the top level, which is what the menus and the home page list. */
export async function getCategories(server: ServerContext): Promise<ApiResult<Category[]>> {
  const result = await getAllCategories(server);
  if (result.status !== 'ok') return result;
  return { status: 'ok', data: result.data.filter((category) => category.parentSlug === null) };
}

/**
 * One category. Text that cannot be a category address is "not found" without asking the
 * API, so nothing a visitor typed into the address bar is ever put into a request path.
 */
export function getCategory(server: ServerContext, slug: string): Promise<ApiResult<Category>> {
  if (!slugSchema.safeParse(slug).success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/categories/${slug}`, categorySchema);
}

export interface ProductFilter {
  category?: string;
  featured?: boolean;
  pageSize?: number;
}

/**
 * Products, optionally of one category or only the featured ones.
 *
 * A category that cannot be a category address is "not found" without asking the API, as in
 * `getCategory`. The API would refuse the request, and a mistyped address would then be
 * logged as a failure.
 */
export function getProducts(
  server: ServerContext,
  filter: ProductFilter = {},
): Promise<ApiResult<ProductPage>> {
  if (filter.category !== undefined && !slugSchema.safeParse(filter.category).success) {
    return Promise.resolve({ status: 'not_found' });
  }

  const query = new URLSearchParams();
  if (filter.category !== undefined) query.set('category', filter.category);
  if (filter.featured !== undefined) query.set('featured', String(filter.featured));
  if (filter.pageSize !== undefined) query.set('pageSize', String(filter.pageSize));
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  return apiGet(server, `/products${suffix}`, productPageSchema);
}

/**
 * One page of a category's products, narrowed and ordered by a visitor's choices. `state`
 * comes from `readListingState`, which keeps only values the API accepts.
 */
export function getProductList(
  server: ServerContext,
  category: string,
  state: ListingState,
): Promise<ApiResult<ProductPage>> {
  if (!slugSchema.safeParse(category).success) return Promise.resolve({ status: 'not_found' });
  const query = apiListingParams(state);
  query.set('category', category);
  return apiGet(server, `/products?${query.toString()}`, productPageSchema);
}

/** What a category's list can be narrowed by, with counts that follow the choices made. */
export function getCategoryFilters(
  server: ServerContext,
  category: string,
  state: ListingState,
): Promise<ApiResult<ListingFilters>> {
  if (!slugSchema.safeParse(category).success) return Promise.resolve({ status: 'not_found' });
  const query = apiListingParams(state);
  // Counts are for the whole list, whichever page and order is on show.
  for (const name of ['page', 'pageSize', 'sort']) query.delete(name);
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  return apiGet(server, `/categories/${category}/filters${suffix}`, listingFiltersSchema);
}

/** One product with everything its page shows, by the slug in its address. */
export function getProduct(server: ServerContext, slug: string): Promise<ApiResult<ProductDetail>> {
  if (!slugSchema.safeParse(slug).success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/products/${slug}`, productDetailSchema);
}

/** Other products of the same category, for a product's own page. */
export function getRelatedProducts(
  server: ServerContext,
  slug: string,
): Promise<ApiResult<RelatedProducts>> {
  if (!slugSchema.safeParse(slug).success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/products/${slug}/related`, relatedProductsSchema);
}

/**
 * Categories and products that match what a visitor typed, narrowed and ordered by their
 * choices. `text` must already be valid; a category that cannot be a category address is
 * left out, as if none had been chosen.
 */
export function searchCatalogue(
  server: ServerContext,
  text: string,
  options: { category?: string | undefined; state?: ListingState } = {},
): Promise<ApiResult<SearchResponse>> {
  const query =
    options.state === undefined ? new URLSearchParams() : apiListingParams(options.state);
  query.set('q', text);
  if (options.category !== undefined && slugSchema.safeParse(options.category).success) {
    query.set('category', options.category);
  }
  return apiGet(server, `/search?${query.toString()}`, searchResponseSchema);
}

/**
 * Whether the store delivers to a PIN code, and by which methods at what charge. Text that
 * is not a PIN code is "not found" without asking the API: the page tells the visitor what a
 * PIN code looks like.
 *
 * With `size`, the answer also says whether that many packs of the size fit each method. A
 * code that is not a product code is left out of the question, not sent.
 */
export function checkDelivery(
  server: ServerContext,
  pincode: string,
  size?: { sku: string; quantity: number },
): Promise<ApiResult<DeliveryCheckResponse>> {
  if (!pincodeSchema.safeParse(pincode).success) return Promise.resolve({ status: 'not_found' });
  const query = new URLSearchParams({ pincode });
  if (
    size !== undefined &&
    skuSchema.safeParse(size.sku).success &&
    Number.isInteger(size.quantity) &&
    size.quantity >= 1
  ) {
    query.set('sku', size.sku);
    query.set('quantity', String(size.quantity));
  }
  return apiGet(server, `/delivery/check?${query}`, deliveryCheckResponseSchema);
}
