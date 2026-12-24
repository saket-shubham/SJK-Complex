// Server only: what loaders use to read collections, as the public and as staff see them.
import {
  adminCollectionDetailSchema,
  adminCollectionListSchema,
  collectionListResponseSchema,
  collectionPageSchema,
  slugSchema,
  type AdminCollection,
  type AdminCollectionDetail,
  type CollectionCard,
  type CollectionPage,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import { apiGet } from './api.server';
import type { ApiResult } from './api-result';
import { LIST_PAGE_SIZE, type ListingState } from './listing';

/** The collections the store shows, in the order staff gave them. */
export async function getCollections(server: ServerContext): Promise<ApiResult<CollectionCard[]>> {
  const result = await apiGet(server, '/collections', collectionListResponseSchema);
  return result.status === 'ok' ? { status: 'ok', data: result.data.items } : result;
}

/**
 * One collection with a page of its products. A collection's list has an order and pages and
 * nothing to filter by, so nothing else of `state` is sent. Text that cannot be a
 * collection's address is "not found" without asking the API.
 */
export function getCollectionPage(
  server: ServerContext,
  slug: string,
  state: Pick<ListingState, 'sort' | 'page'>,
): Promise<ApiResult<CollectionPage>> {
  if (!slugSchema.safeParse(slug).success) return Promise.resolve({ status: 'not_found' });
  const query = new URLSearchParams();
  if (state.sort !== undefined) query.set('sort', state.sort);
  query.set('page', String(state.page));
  query.set('pageSize', String(LIST_PAGE_SIZE));
  return apiGet(server, `/collections/${slug}?${query.toString()}`, collectionPageSchema);
}

/** Every collection, hidden ones included, in the order the public sees them. */
export async function getAdminCollections(
  server: ServerContext,
): Promise<ApiResult<AdminCollection[]>> {
  const result = await apiGet(server, '/admin/collections', adminCollectionListSchema);
  return result.status === 'ok' ? { status: 'ok', data: result.data.items } : result;
}

/** One collection with its products, as staff see it. `id` has been checked with `idOf`. */
export function getAdminCollection(
  server: ServerContext,
  id: string,
): Promise<ApiResult<AdminCollectionDetail>> {
  return apiGet(server, `/admin/collections/${id}`, adminCollectionDetailSchema);
}
