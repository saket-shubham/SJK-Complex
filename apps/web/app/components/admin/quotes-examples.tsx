import { QUOTE_STATUSES } from '@app/contracts';
import {
  AcceptancePreview,
  AdminQuoteHistory,
  FollowUpPill,
  PublishedRevision,
  QuoteStatusPill,
  RequestedLines,
} from './quotes';
import { EXAMPLE_ADMIN_QUOTE } from './quotes.examples';

/** The staff parts of a quotation, for /design-system. Everything in them is made up. */
export function ExampleStaffQuote() {
  const quote = EXAMPLE_ADMIN_QUOTE;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {QUOTE_STATUSES.map((status) => (
          <QuoteStatusPill key={status} status={status} />
        ))}
        <FollowUpPill />
      </div>
      <RequestedLines items={quote.items} />
      <AcceptancePreview quote={quote} />
      {quote.revisions.slice(0, 1).map((revision) => (
        <PublishedRevision key={revision.revisionNo} revision={revision} />
      ))}
      <AdminQuoteHistory entries={quote.history} />
      <p className="max-w-prose text-sm text-ink-muted">
        What a buyer asked for with the store’s prices now, what accepting would lead to, a
        published revision and the history. Orange marks where staff have something to do. This
        quotation is made up.
      </p>
    </div>
  );
}
