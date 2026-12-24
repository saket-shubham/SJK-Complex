import {
  ACCEPTED_QUOTE_VIEW_LABELS,
  QUOTE_STATUS_LABELS,
  adminQuoteListQuerySchema,
  type AcceptedQuoteView,
  type ErrorCode,
  type QuoteLineAvailability,
  type QuoteStatus,
} from '@app/contracts';
import { formatDateIST } from './format';
import { STAFF_LIST_PAGE_SIZE } from './order-lists';

// Quotations as the staff pages use them: what was chosen on the queue, read from its
// address, and what each state and each refusal is called in words. Used on both sides, so
// it holds no API call.

const QUEUE = '/admin/quotes';

export function adminQuotePath(id: string): string {
  return `${QUEUE}/${id}`;
}

// --- The queue -----------------------------------------------------------------------------

export interface AdminQuoteListState {
  /** `null`: quotations in every status. */
  status: QuoteStatus | null;
  /** Only accepted quotations of this kind. It takes the place of `status`. */
  accepted: AcceptedQuoteView | null;
  /** Part of a quotation number. Empty when nothing is searched for. */
  q: string;
  page: number;
}

/** What the queue was asked for in its address. A value that makes no sense is dropped. */
export function readAdminQuoteListState(params: URLSearchParams): AdminQuoteListState {
  const { shape } = adminQuoteListQuerySchema;
  const status = shape.status.safeParse(params.get('status') ?? undefined);
  const accepted = shape.accepted.safeParse(params.get('accepted') ?? undefined);
  const q = shape.q.safeParse(params.get('q') ?? undefined);
  const page = params.get('page') ?? '';
  const view = accepted.data ?? null;
  return {
    status: view === null ? (status.data ?? null) : null,
    accepted: view,
    q: q.data ?? '',
    page: /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1,
  };
}

function choices(state: Partial<AdminQuoteListState>): URLSearchParams {
  const query = new URLSearchParams();
  if (state.accepted !== undefined && state.accepted !== null) {
    query.set('accepted', state.accepted);
  } else if (state.status !== undefined && state.status !== null) {
    query.set('status', state.status);
  }
  if (state.q !== undefined && state.q !== '') query.set('q', state.q);
  return query;
}

/** The query of `GET /admin/quotes` for these choices. */
export function adminQuoteListApiQuery(state: AdminQuoteListState): string {
  const query = choices(state);
  query.set('page', String(state.page));
  query.set('pageSize', String(STAFF_LIST_PAGE_SIZE));
  return query.toString();
}

/** The address of the queue with these choices. Page 1 unless `state` says otherwise. */
export function adminQuoteListHref(state: Partial<AdminQuoteListState> = {}): string {
  const query = choices(state);
  if (state.page !== undefined && state.page > 1) query.set('page', String(state.page));
  const text = query.toString();
  return text === '' ? QUEUE : `${QUEUE}?${text}`;
}

/** One view of the queue: its name, and what an empty one means. */
export interface QuoteView {
  status: QuoteStatus | null;
  accepted: AcceptedQuoteView | null;
  label: string;
  /** The heading and the sentence shown when no quotation is in this view. */
  empty: string;
  emptyText: string;
}

const inStatus = (status: QuoteStatus, empty: string, emptyText: string): QuoteView => ({
  status,
  accepted: null,
  label: QUOTE_STATUS_LABELS[status],
  empty,
  emptyText,
});
const acceptedAs = (accepted: AcceptedQuoteView, empty: string, emptyText: string): QuoteView => ({
  status: null,
  accepted,
  label: ACCEPTED_QUOTE_VIEW_LABELS[accepted],
  empty,
  emptyText,
});

/** The views of the queue, the ones where staff have something to do first. */
export const QUOTE_VIEWS: readonly QuoteView[] = [
  inStatus(
    'submitted',
    'No request is waiting for a quotation',
    'A new request appears here as soon as a buyer sends one.',
  ),
  inStatus(
    'changes_requested',
    'No buyer is waiting for changes',
    'A quotation comes here when its buyer asks for something to be changed.',
  ),
  acceptedAs(
    'to_follow_up',
    'No acceptance is waiting for a follow-up',
    'A quotation comes here when it is accepted and the store’s checkout cannot take it as an order.',
  ),
  inStatus(
    'quoted',
    'No quotation is waiting for its buyer',
    'A quotation stays here from when it is published until its buyer answers or its date passes.',
  ),
  acceptedAs(
    'with_order',
    'No accepted quotation has an order',
    'A quotation comes here when accepting it placed an order.',
  ),
  inStatus(
    'declined',
    'No quotation was declined',
    'A quotation comes here when its buyer declines it.',
  ),
  inStatus(
    'expired',
    'No quotation has expired',
    'A quotation comes here when its date passes before the buyer accepts it.',
  ),
  inStatus(
    'withdrawn',
    'No request was withdrawn',
    'A request comes here when its buyer withdraws it.',
  ),
  inStatus('closed', 'No request was closed', 'A request comes here when staff close it.'),
];

/** The view an address asks for, or `undefined` for the whole list. */
export function viewOf(
  state: Pick<AdminQuoteListState, 'status' | 'accepted'>,
): QuoteView | undefined {
  if (state.status === null && state.accepted === null) return undefined;
  // Every accepted quotation together has no link of its own: the two kinds have one each.
  if (state.status === 'accepted') {
    return inStatus(
      'accepted',
      'No quotation was accepted',
      'A quotation comes here when its buyer accepts it.',
    );
  }
  return QUOTE_VIEWS.find(
    (view) => view.status === state.status && view.accepted === state.accepted,
  );
}

// --- Words ---------------------------------------------------------------------------------

/** A day of the calendar as the API writes one, for reading: "2026-12-31" is "31 Dec 2026". */
export function formatDay(day: string): string {
  return formatDateIST(`${day}T00:00:00+05:30`);
}

/** Whether a size can be had now, as the product page words it. Never a number. */
export const LINE_AVAILABILITY_TEXT: Record<QuoteLineAvailability, string> = {
  in_stock: 'In stock',
  out_of_stock: 'Out of stock',
  not_tracked: 'No stock record is kept of this size',
  unavailable: 'Not on sale at present',
};

/** Why a step was refused, by the API's code, for every step staff take on a quotation. */
export const STAFF_QUOTE_MESSAGES = {
  NOT_FOUND: 'This quotation no longer exists. Nothing was changed.',
  FORBIDDEN:
    'Only sales staff and administrators can change a quotation. Nothing was changed. You can read everything on this page.',
  QUOTE_NOT_OPEN:
    'This can no longer be done: the quotation was accepted, declined, withdrawn, closed, followed up, or its date passed. Nothing was changed. The page now shows where it stands.',
  CONFLICT:
    'The draft was changed after this page was opened, so it was not published. The page now shows the draft as it is: read it again, then publish it.',
} as const satisfies Partial<Record<ErrorCode, string>>;

/** Said when a draft was saved by somebody else between opening the page and saving. */
export const DRAFT_CHANGED_MESSAGE =
  'Somebody else saved this draft after you opened the page. Nothing of yours was saved. Their draft is under "The draft as saved", and what you typed is still in the form: save it again only if it should replace theirs.';

/** Said when the draft was published in between, so that there is none to save any more. */
export const DRAFT_GONE_MESSAGE =
  'The draft was published after you opened the page. Nothing of yours was saved. The published revision is further down, and what you typed is still in the form: save it only if the buyer should be sent a further revision.';

/** Why a draft could not be published, from the fields the API names. */
export function publishRefusal(paths: readonly string[]): string {
  if (paths.some((path) => path === 'items' || path.startsWith('items.'))) {
    return 'The draft was not published: it needs at least one line. Add the lines, save the draft, then publish it.';
  }
  if (paths.includes('validUntil')) {
    return 'The draft was not published: the last day it could be accepted has passed, or is too far ahead. Choose another day, save the draft, then publish it.';
  }
  return 'The draft was not published. Save it again, then publish it.';
}
