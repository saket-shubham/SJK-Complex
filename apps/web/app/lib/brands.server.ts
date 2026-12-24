// Server only: what loaders use to read the brands that have a page.
import {
  brandListResponseSchema,
  brandPageSchema,
  slugSchema,
  type BrandCard,
  type BrandPage,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import { apiGet } from './api.server';
import type { ApiResult } from './api-result';
import { apiListingParams, type ListingState } from './listing';

/** Every brand that has a page, by name. */
export async function getBrands(server: ServerContext): Promise<ApiResult<BrandCard[]>> {
  const result = await apiGet(server, '/brands', brandListResponseSchema);
  return result.status === 'ok' ? { status: 'ok', data: result.data.items } : result;
}

/**
 * One brand with a page of its products, narrowed and ordered by a visitor's choices. Text
 * that cannot be a brand's address is "not found" without asking the API; a category that
 * cannot be a category's address is left out, as if none had been chosen.
 */
export function getBrandPage(
  server: ServerContext,
  slug: string,
  options: { category?: string | undefined; state: ListingState },
): Promise<ApiResult<BrandPage>> {
  if (!slugSchema.safeParse(slug).success) return Promise.resolve({ status: 'not_found' });
  const query = apiListingParams(options.state);
  // The brand is the page itself, so its list cannot be narrowed by one.
  query.delete('brand');
  if (options.category !== undefined && slugSchema.safeParse(options.category).success) {
    query.set('category', options.category);
  }
  return apiGet(server, `/brands/${slug}?${query.toString()}`, brandPageSchema);
}
