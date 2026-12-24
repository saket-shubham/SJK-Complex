/**
 * Outbox events this module writes and delivers. Each is written in the transaction of the
 * step it reports and carries references only; the letter is made from the database when
 * the worker delivers it.
 */
export const QUOTE_EVENTS = {
  /** Payload `{ quoteId }`: the request was received. */
  requested: 'quote.requested',
  /** Payload `{ quoteId, revisionNo }`: a revision was published. */
  revisionPublished: 'quote.revision_published',
  /** Payload `{ quoteId }`: the buyer accepted the quotation. */
  accepted: 'quote.accepted',
  /** Payload `{ quoteId }`: staff closed the request. */
  closed: 'quote.closed',
} as const;
