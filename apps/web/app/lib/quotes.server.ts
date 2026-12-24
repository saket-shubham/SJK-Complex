// Server only: quotations and business prices, as the buyer's pages ask the API for them.
import {
  addressListResponseSchema,
  businessPricesSchema,
  idParamSchema,
  quotePageSchema,
  quoteRevisionDocumentSchema,
  quoteRulesSchema,
  quoteSchema,
  slugSchema,
  type Address,
  type BusinessPrices,
  type Quote,
  type QuotePage,
  type QuoteRevisionDocument,
  type QuoteRules,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import type { ApiResult } from './api-result';
import { apiGet } from './api.server';
import type { QuoteListState } from './quotes';
import { getSession } from './session.server';

/** How many requests one page of the buyer's list shows. */
export const QUOTE_LIST_PAGE_SIZE = 10;

const NOT_FOUND = { status: 'not_found' } as const;

/** How many lines a request may have, and the terms a quotation would carry. */
export function getQuoteRules(server: ServerContext): Promise<ApiResult<QuoteRules>> {
  return apiGet(server, '/quotes/rules', quoteRulesSchema);
}

/** The signed-in buyer's requests, newest first. */
export function getQuotes(
  server: ServerContext,
  state: QuoteListState,
): Promise<ApiResult<QuotePage>> {
  const query = new URLSearchParams({
    page: String(state.page),
    pageSize: String(QUOTE_LIST_PAGE_SIZE),
  });
  if (state.status !== null) query.set('status', state.status);
  return apiGet(server, `/me/quotes?${query.toString()}`, quotePageSchema);
}

/** One of the buyer's quotations. An id that is not one is "not found" without asking. */
export function getQuote(server: ServerContext, id: string | undefined): Promise<ApiResult<Quote>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve(NOT_FOUND);
  return apiGet(server, `/me/quotes/${parsed.data}`, quoteSchema);
}

/** One published revision in full. Text that is not a revision's number is "not found". */
export function getQuoteRevision(
  server: ServerContext,
  id: string | undefined,
  revisionNo: string | undefined,
): Promise<ApiResult<QuoteRevisionDocument>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success || !/^[1-9]\d{0,4}$/.test(revisionNo ?? '')) {
    return Promise.resolve(NOT_FOUND);
  }
  return apiGet(
    server,
    `/me/quotes/${parsed.data}/revisions/${revisionNo ?? ''}`,
    quoteRevisionDocumentSchema,
  );
}

/** The buyer's own addresses, for accepting a quotation. */
export async function getOwnAddresses(server: ServerContext): Promise<ApiResult<Address[]>> {
  const answer = await apiGet(server, '/me/addresses', addressListResponseSchema);
  return answer.status === 'ok' ? { status: 'ok', data: answer.data.items } : answer;
}

/**
 * The prices kept for verified businesses, for the person looking at a product. A visitor
 * who is not signed in cannot have any, and the API is not asked: `null`.
 */
export async function getBusinessPrices(
  server: ServerContext,
  slug: string | undefined,
): Promise<ApiResult<BusinessPrices> | null> {
  const session = await getSession(server);
  if (session.status !== 'ok' || session.data.user === null || session.data.mfaPending) return null;
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return NOT_FOUND;
  return apiGet(server, `/catalogue/products/${parsed.data}/business-prices`, businessPricesSchema);
}
