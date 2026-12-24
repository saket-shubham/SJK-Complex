import {
  quoteStatusSchema,
  skuSchema,
  type QuoteAcceptBlock,
  type QuoteStatus,
} from '@app/contracts';

// Quotations as a buyer's pages use them: the addresses of the pages, what was chosen in an
// address, and what each state and each refusal is called in words. Used on both sides, so it
// holds no API call.

export const QUOTES_PATH = '/account/quotes';
export const QUOTE_REQUEST_PATH = '/bulk-quote';

export function quotePath(id: string): string {
  return `${QUOTES_PATH}/${id}`;
}

export function quoteRevisionPath(id: string, revisionNo: number): string {
  return `${quotePath(id)}/revisions/${revisionNo}`;
}

/** The page that adds an address, coming back to the quotation afterwards. */
export function addAddressForQuotePath(id: string): string {
  return `/account/addresses/new?next=${encodeURIComponent(quotePath(id))}`;
}

// --- What the page says after a step ---------------------------------------------------------

const QUOTE_NOTICES = {
  sent: 'Your request has been sent. You are sent an email when the quotation is ready.',
  accepted:
    'You accepted the quotation. No order was placed and nothing was charged: our team gets in touch to arrange it.',
  'changes-requested': 'Your note has been sent to the store.',
  declined: 'You declined the quotation.',
  withdrawn: 'The request has been withdrawn.',
} as const;

/** What a quotation has to be for each sentence to be true of it. */
const NOTICE_FITS: Record<
  keyof typeof QUOTE_NOTICES,
  (quote: { status: QuoteStatus; accepted: { order: unknown } | null }) => boolean
> = {
  sent: (quote) => quote.status === 'submitted',
  accepted: (quote) =>
    quote.status === 'accepted' && quote.accepted !== null && quote.accepted.order === null,
  'changes-requested': (quote) => quote.status === 'changes_requested',
  declined: (quote) => quote.status === 'declined',
  withdrawn: (quote) => quote.status === 'withdrawn',
};

/**
 * The sentence for `?notice=`, only while it is true of the quotation as the server sent it.
 * An address can be typed, shared or opened again later: it never makes the page say that a
 * quotation was accepted, declined or withdrawn when it was not.
 */
export function quoteNoticeOf(
  key: string | null,
  quote: { status: QuoteStatus; accepted: { order: unknown } | null },
): string | null {
  if (key === null || !Object.hasOwn(QUOTE_NOTICES, key)) return null;
  const name = key as keyof typeof QUOTE_NOTICES;
  return NOTICE_FITS[name](quote) ? QUOTE_NOTICES[name] : null;
}

// --- The list ------------------------------------------------------------------------------

export interface QuoteListState {
  /** `null`: requests in every status. */
  status: QuoteStatus | null;
  page: number;
}

/** What a list was asked for in its address. A value that makes no sense is dropped. */
export function readQuoteListState(params: URLSearchParams): QuoteListState {
  const status = quoteStatusSchema.safeParse(params.get('status'));
  const page = params.get('page') ?? '';
  return {
    status: status.success ? status.data : null,
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

export function quoteListHref(status: QuoteStatus | null, page = 1): string {
  const query = new URLSearchParams();
  if (status !== null) query.set('status', status);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? QUOTES_PATH : `${QUOTES_PATH}?${text}`;
}

// --- The request form's address ------------------------------------------------------------

/** How many rows the request form starts with, and how many each "More rows" adds. */
export const REQUEST_ROWS = 5;

export interface RequestChoices {
  /** Product codes to fill in, each once, in the order of the address. */
  skus: string[];
  /** Fill in the lines of the buyer's cart. */
  fromCart: boolean;
  /** The number of rows asked for. The page shows more when what it fills in needs more. */
  rows: number;
}

/** Reads `?sku=`, `?from=cart` and `?rows=`. `maxLines` is the store's own limit. */
export function readRequestChoices(params: URLSearchParams, maxLines: number): RequestChoices {
  const skus = params.getAll('sku').filter((sku) => skuSchema.safeParse(sku).success);
  const text = params.get('rows') ?? '';
  const rows = /^[1-9]\d{0,2}$/.test(text) ? Number(text) : REQUEST_ROWS;
  return {
    skus: [...new Set(skus)].slice(0, maxLines),
    fromCart: params.get('from') === 'cart',
    rows: Math.min(rows, maxLines),
  };
}

/** The address of the request form with these choices. */
export function quoteRequestHref(choices: Partial<RequestChoices> = {}): string {
  const query = new URLSearchParams();
  for (const sku of choices.skus ?? []) query.append('sku', sku);
  if (choices.fromCart === true) query.set('from', 'cart');
  if (choices.rows !== undefined && choices.rows !== REQUEST_ROWS) {
    query.set('rows', String(choices.rows));
  }
  const text = query.toString();
  return text === '' ? QUOTE_REQUEST_PATH : `${QUOTE_REQUEST_PATH}?${text}`;
}

/** A line the request form starts with. */
export interface PrefilledLine {
  sku: string;
  /** Packs, as text for the box. Empty when only the size is known. */
  quantity: string;
  /** The name of the size, where the page knows it. */
  name: string | null;
  demo: boolean;
}

// --- Words ---------------------------------------------------------------------------------

/** What each state means for the buyer, and what comes next. */
export const QUOTE_STATUS_MEANING: Record<QuoteStatus, string> = {
  submitted:
    'The store has your request. A member of staff prepares the quotation, and you are sent an email when it is ready.',
  quoted: 'The store has sent a quotation. You can accept it, ask for changes or decline it.',
  changes_requested:
    'The store has your note about what should change. You are sent an email when a new quotation is ready.',
  accepted: 'You accepted the quotation.',
  declined: 'You declined the quotation. Nothing was ordered or charged.',
  expired:
    'The date until which this quotation could be accepted has passed. Nothing was ordered or charged. You can send a new request.',
  withdrawn: 'You withdrew the request. Nothing was ordered or charged.',
  closed: 'The store closed the request. Its reason is in the history below.',
};

/** What the buyer can do when the quotation in force cannot be accepted as things stand. */
export const QUOTE_BLOCK_NEXT_STEP: Record<QuoteAcceptBlock, string> = {
  QUOTE_COMPANY_ACCESS:
    'Your company profile shows where the business stands. You can send a new request of your own.',
  QUOTE_INVALID: 'Ask for changes below, so that the store sends a corrected quotation.',
  QUOTE_LINE_UNAVAILABLE: 'Ask for changes below, and the store can send a new quotation.',
  INSUFFICIENT_STOCK:
    'Ask for changes below, for example a smaller quantity, or try again before the quotation’s date.',
};

/** Why a step was refused, for every step a buyer takes on a quotation. */
export const QUOTE_STEP_MESSAGES: Record<string, string> = {
  QUOTE_REVISION_STALE:
    'The store sent a newer quotation after this page was opened. Nothing was done. The quotation below is the one in force now: read it, then decide.',
  QUOTE_EXPIRED:
    'The date until which this quotation could be accepted has passed. Nothing was done. Send a new request if you still need the goods.',
  QUOTE_NOT_OPEN:
    'This can no longer be done: the quotation was already accepted, declined, withdrawn or closed. The page now shows where it stands.',
};

/** Why the quotation was not accepted. */
export const QUOTE_ACCEPT_MESSAGES: Record<string, string> = {
  ...QUOTE_STEP_MESSAGES,
  QUOTE_INVALID:
    'The figures of this quotation do not add up, so it cannot be accepted. Nothing was accepted or charged. Ask for changes, so that the store sends a corrected quotation.',
  QUOTE_CHANGED:
    'What accepting leads to has changed since the page was shown to you. Nothing was accepted or charged. Read below what would happen now, and accept again if you agree.',
  QUOTE_LINE_UNAVAILABLE:
    'A size on this quotation can no longer be ordered. Nothing was accepted or charged. Ask for changes, and the store can send a new quotation.',
  INSUFFICIENT_STOCK:
    'The store cannot supply everything on this quotation now. Nothing was accepted, set aside or charged. Ask for changes, for example a smaller quantity, or try again later.',
  QUOTE_COMPANY_ACCESS:
    'This quotation was made for a business you can no longer act for, or that is no longer verified. Nothing was accepted or charged. Your company profile shows where the business stands.',
  NOT_FOUND:
    'The address you chose is no longer in your address book. Nothing was accepted or charged. Choose another address and accept again.',
};
