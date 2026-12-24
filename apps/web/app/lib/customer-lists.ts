// The staff pages of customers and support notes: what a member of staff chose, read from the
// address, and the address of each other choice. As in `order-lists.ts`, a status or a page
// number that makes no sense is dropped without a word. A search is different: somebody typed
// it, so a text that cannot be searched for is shown again with the reason beside the box.
import {
  adminCustomerListQuerySchema,
  type AccountStatus,
  type SupportNotePage,
} from '@app/contracts';

/** How many accounts a page of the list has. */
export const CUSTOMER_LIST_PAGE_SIZE = 25;
/** How many notes a customer's or an order's page shows at a time. */
export const NOTES_PAGE_SIZE = 20;

export interface CustomerListState {
  /** What is searched for. Empty when nothing is, or when what was typed cannot be. */
  q: string;
  /** What was typed, whether or not it can be searched for. */
  typed: string;
  /** Why what was typed cannot be searched for. */
  problem: string | null;
  /** `null`: accounts in every state. */
  status: AccountStatus | null;
  page: number;
}

/** A page number from the address. Digits only; anything else is page 1. */
function readPage(value: string | null): number {
  return value !== null && /^\d{1,5}$/.test(value) ? Math.max(1, Number(value)) : 1;
}

export function readCustomerListState(params: URLSearchParams): CustomerListState {
  const { shape } = adminCustomerListQuerySchema;
  const typed = (params.get('q') ?? '').trim();
  const q = shape.q.safeParse(typed === '' ? undefined : typed);
  const status = shape.status.safeParse(params.get('status') ?? undefined);
  return {
    q: q.data ?? '',
    typed: typed.slice(0, 200),
    problem: q.success ? null : (q.error.issues[0]?.message ?? 'This cannot be searched for'),
    status: status.data ?? null,
    page: readPage(params.get('page')),
  };
}

/**
 * True when there is something to ask the API for. The page does not list every account to
 * somebody who has asked for nobody, nor to somebody whose search cannot be made.
 */
export function isCustomerSearch(state: CustomerListState): boolean {
  return state.problem === null && (state.q !== '' || state.status !== null);
}

/** The query of `GET /admin/customers` for these choices. */
export function customerListApiQuery(state: CustomerListState): string {
  const query = new URLSearchParams({
    page: String(state.page),
    pageSize: String(CUSTOMER_LIST_PAGE_SIZE),
  });
  if (state.q !== '') query.set('q', state.q);
  if (state.status !== null) query.set('status', state.status);
  return query.toString();
}

/** The address of the list with these choices. Page 1 unless `state` says otherwise. */
export function customerListHref(
  state: Partial<Pick<CustomerListState, 'q' | 'status' | 'page'>> = {},
): string {
  const query = new URLSearchParams();
  if (state.q !== undefined && state.q !== '') query.set('q', state.q);
  if (state.status !== undefined && state.status !== null) query.set('status', state.status);
  if (state.page !== undefined && state.page > 1) query.set('page', String(state.page));
  const text = query.toString();
  return text === '' ? '/admin/customers' : `/admin/customers?${text}`;
}

// --- Support notes ------------------------------------------------------------------------

/** Which page of the notes a record's page shows: `?notes=2`. */
export function readNotesPage(params: URLSearchParams): number {
  return readPage(params.get('notes'));
}

/** The address of a page of the notes, on the page of the record they are about. */
export function notesHref(record: string, page: number): string {
  return `${record}${page > 1 ? `?notes=${page}` : ''}#notes`;
}

/** "3 notes", for the heading of the notes. */
export function noteCountText(notes: SupportNotePage): string {
  return `${notes.total} ${notes.total === 1 ? 'note' : 'notes'}`;
}
