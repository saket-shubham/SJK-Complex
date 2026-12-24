import {
  QUOTE_EVENT_LABELS,
  QUOTE_REVISION_STATE_LABELS,
  QUOTE_TERMS_DRAFT_HEADING,
  type OrderActor,
  type QuoteHistoryEntry,
  type QuoteItem,
  type QuoteLineNow,
  type QuoteRevision,
  type QuoteRevisionLine,
  type QuoteRevisionSummary,
  type QuoteTerms,
  type QuoteTotals,
} from '@app/contracts';
import { Link } from 'react-router';
import { LineIdentity, packsText } from '~/components/checkout/order-parts';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge } from '~/components/ui/feedback';
import {
  formatDateIST,
  formatDateTimeIST,
  formatMoney,
  formatPerPack,
  keepUnitsTogether,
} from '~/lib/format';
import { quoteRevisionPath } from '~/lib/quotes';

// The parts of a buyer's quotation pages. Like the parts of an order they draw what the
// server sent: no price is multiplied and no total is added up here.

type LineNames = Pick<
  QuoteItem,
  'kind' | 'sku' | 'title' | 'variantName' | 'pack' | 'demo' | 'description' | 'quantity'
>;

/** What a line is for: a size of the store with its code, or an item in the buyer's words. */
function QuoteLineName({ line, slug }: { line: LineNames; slug?: string | null | undefined }) {
  if (line.sku === null || line.title === null || line.pack === null) {
    return (
      <div className="min-w-0">
        <p className="font-semibold wrap-anywhere">{line.description ?? 'An item'}</p>
        <p className="text-sm text-ink-muted">
          An item described in words. It has no product code.
        </p>
      </div>
    );
  }
  const { sku, title, variantName, pack, demo, quantity } = line;
  return (
    <LineIdentity
      line={{ sku, title, variantName, pack, demo, quantity, unitPrice: null, lineTotal: null }}
      title={
        slug === null || slug === undefined ? undefined : (
          <Link to={`/p/${slug}?variant=${sku}`} className={TEXT_LINK}>
            {keepUnitsTogether(title)}
          </Link>
        )
      }
    />
  );
}

/**
 * How a size on a request is sold now, and whether it can be had now, as the API said. The
 * store never shows how many there are.
 */
export function lineNowText(now: QuoteLineNow): string {
  if (now.availability === 'unavailable') return 'Now: not on sale at present.';
  const sold =
    now.saleMode === 'buy' ? 'can be bought directly in the store' : 'sold on quotation only';
  switch (now.availability) {
    case 'in_stock':
      return `Now: ${sold}, in stock.`;
    case 'out_of_stock':
      return `Now: ${sold}, out of stock.`;
    case 'not_tracked':
      return `Now: ${sold}. The store keeps no stock record of this size.`;
  }
}

/** The lines of a request as they were asked for. */
export function QuoteRequestLines({ items }: { items: readonly QuoteItem[] }) {
  return (
    <ol className="divide-y divide-border" data-testid="quote-request-lines">
      {items.map((item) => (
        <li
          key={item.lineNo}
          className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"
        >
          <div className="min-w-0">
            <QuoteLineName line={item} slug={item.now?.slug} />
            {item.now !== null ? (
              <p className="mt-1 text-sm text-ink-muted" data-testid="line-now">
                {lineNowText(item.now)}
              </p>
            ) : null}
            {item.note !== null ? (
              <p className="mt-1 text-sm wrap-anywhere whitespace-pre-line">Note: {item.note}</p>
            ) : null}
          </div>
          <p className="font-semibold">{packsText(item.quantity)}</p>
        </li>
      ))}
    </ol>
  );
}

/** "₹150 per pack of 10, demo price", or "₹150 per pack" for an item described in words. */
export function quotedPriceText(
  line: Pick<QuoteRevisionLine, 'unitPrice' | 'pack' | 'demo'>,
): string {
  const per = line.pack === null ? 'per pack' : formatPerPack(line.pack);
  return `${formatMoney(line.unitPrice)} ${per}${line.demo ? ', demo price' : ''}`;
}

/** The lines the store offers, with the quoted price of one pack and each line's amount. */
export function QuotedLines({ lines }: { lines: readonly QuoteRevisionLine[] }) {
  return (
    <ol className="divide-y divide-border" data-testid="quoted-lines">
      {lines.map((line) => (
        <li
          key={line.lineNo}
          className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"
        >
          <div className="min-w-0">
            <QuoteLineName line={line} />
            {line.note !== null ? (
              <p className="mt-1 text-sm wrap-anywhere whitespace-pre-line">Note: {line.note}</p>
            ) : null}
          </div>
          <div className="text-right max-sm:w-full max-sm:text-left">
            <p>
              {packsText(line.quantity)} at {quotedPriceText(line)}
            </p>
            <p className="font-semibold" data-testid="line-total">
              {formatMoney(line.lineTotal)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * The amounts of a quotation as the server added them up. Delivery that is to be arranged is
 * not part of the total and the total says so; it is never called free.
 */
export function QuoteAmounts({
  totals,
  delivery,
}: {
  totals: QuoteTotals;
  delivery: QuoteRevision['delivery'];
}) {
  const row = 'flex items-baseline justify-between gap-4 py-2';
  const arranged = totals.delivery === null;
  return (
    <div>
      <dl className="divide-y divide-border" data-testid="quote-totals">
        <div className={row}>
          <dt>Goods</dt>
          <dd className="font-semibold">{formatMoney(totals.subtotal)}</dd>
        </div>
        <div className={row}>
          <dt className="min-w-0">
            Delivery{delivery !== null ? ` (${delivery.name})` : ''}
            {delivery?.demo === true ? (
              <span className="ml-2">
                <Badge tone="demo">Demo</Badge>
              </span>
            ) : null}
          </dt>
          <dd className="font-semibold" data-testid="quote-delivery">
            {totals.delivery === null ? 'To be arranged' : formatMoney(totals.delivery)}
          </dd>
        </div>
        <div className={row}>
          <dt>Tax</dt>
          <dd className="text-ink-muted">Not shown</dd>
        </div>
        <div className={`${row} text-lg`}>
          <dt className="font-semibold">{arranged ? 'Total without delivery' : 'Total'}</dt>
          <dd className="font-heading text-2xl font-semibold" data-testid="quote-total">
            {formatMoney(totals.total)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 max-w-prose text-sm text-ink-muted">
        Tax is not worked out or shown: the store has not set up its tax treatment yet. This is a
        quotation, not a tax invoice. The store states no delivery time.
      </p>
    </div>
  );
}

/** The terms a quotation carries, under the words that say they are a draft while they are. */
export function QuoteTermsText({
  terms,
  heading: Heading = 'h3',
}: {
  terms: QuoteTerms;
  heading?: 'h3' | 'h4';
}) {
  return (
    <div data-testid="quote-terms">
      <Heading className="text-lg font-semibold">
        {terms.approved ? 'Terms' : QUOTE_TERMS_DRAFT_HEADING}
      </Heading>
      <ul className="mt-2 max-w-prose list-disc space-y-1 pl-5">
        {terms.sentences.map((sentence) => (
          <li key={sentence}>{sentence}</li>
        ))}
      </ul>
    </div>
  );
}

const ACTOR_TEXT: Record<OrderActor, string | null> = {
  buyer: 'by you',
  store: 'by the store',
  system: null,
};

/** What has happened to a quotation, oldest first. */
export function QuoteHistory({ entries }: { entries: readonly QuoteHistoryEntry[] }) {
  return (
    <ol className="space-y-3 border-l-2 border-border-strong pl-4" data-testid="quote-history">
      {entries.map((entry, index) => {
        const who = ACTOR_TEXT[entry.by];
        return (
          <li key={`${index}-${entry.kind}`}>
            <p className="font-semibold">
              {QUOTE_EVENT_LABELS[entry.kind]}
              {entry.revisionNo !== null ? (
                <span className="font-normal text-ink-muted"> (revision {entry.revisionNo})</span>
              ) : null}
            </p>
            <p className="text-sm text-ink-muted">
              {`${formatDateTimeIST(entry.at)}${who !== null ? `, ${who}` : ''}`}
            </p>
            {entry.note !== null ? (
              <p className="mt-1 max-w-prose wrap-anywhere whitespace-pre-line">{entry.note}</p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Every quotation the store sent for a request, newest first, each a link to its document. */
export function QuoteRevisionList({
  quoteId,
  revisions,
}: {
  quoteId: string;
  revisions: readonly QuoteRevisionSummary[];
}) {
  return (
    <ul className="divide-y divide-border" data-testid="quote-revisions">
      {revisions.map((revision) => (
        <li
          key={revision.revisionNo}
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2"
        >
          <span className="flex flex-wrap items-center gap-x-3">
            <Link
              to={quoteRevisionPath(quoteId, revision.revisionNo)}
              className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
            >
              Revision {revision.revisionNo}
            </Link>
            <Badge>{QUOTE_REVISION_STATE_LABELS[revision.state]}</Badge>
          </span>
          <span className="text-sm text-ink-muted">
            Sent {formatDateIST(revision.publishedAt)}, total {formatMoney(revision.total)}
          </span>
        </li>
      ))}
    </ul>
  );
}
