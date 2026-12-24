// Server only: quotations, as the staff pages ask the API for them. Who may read and change
// them is `QUOTE_READ_ROLES` and `QUOTE_WRITE_ROLES` of `@app/contracts`, which the pages
// pass to `requireStaff`.
import {
  adminQuotePageSchema,
  adminQuoteSchema,
  idParamSchema,
  type AdminQuote,
  type AdminQuotePage,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import type { ApiResult } from './api-result';
import { apiGet } from './api.server';
import { adminQuoteListApiQuery, type AdminQuoteListState } from './quote-admin';

/** A page of the queue, with the counts of what waits for staff. */
export function getAdminQuotes(
  server: ServerContext,
  state: AdminQuoteListState,
): Promise<ApiResult<AdminQuotePage>> {
  return apiGet(server, `/admin/quotes?${adminQuoteListApiQuery(state)}`, adminQuotePageSchema);
}

/** One quotation as staff see it. Text that is not an id is "not found" without asking. */
export function getAdminQuote(
  server: ServerContext,
  id: string | undefined,
): Promise<ApiResult<AdminQuote>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/admin/quotes/${parsed.data}`, adminQuoteSchema);
}
