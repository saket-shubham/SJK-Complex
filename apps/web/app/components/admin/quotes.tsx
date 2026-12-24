import {
  QUOTE_EVENT_LABELS,
  QUOTE_REVISION_STATE_LABELS,
  QUOTE_STATUS_LABELS,
  type AdminOrder,
  type AdminQuote,
  type AdminQuoteHistoryEntry,
  type AdminQuoteItem,
  type AdminQuoteLineNow,
  type AdminQuoteListItem,
  type AdminQuoteRevision,
  type Money,
  type QuoteOutcome,
  type QuoteStatus,
} from '@app/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LineIdentity } from '~/components/checkout/order-parts';
import { QuoteAmounts, QuotedLines, QuoteTermsText } from '~/components/quotes/quote-parts';
import { StatusPill, type Tone } from '~/components/status-pill';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge } from '~/components/ui/feedback';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { formatDateTimeIST, formatMoney, keepUnitsTogether } from '~/lib/format';
import { adminQuotePath, formatDay, LINE_AVAILABILITY_TEXT } from '~/lib/quote-admin';
import { historyActor, Reference } from './orders';

// What the staff pages of quotations are made of. They draw what the server sent: no price
// is multiplied, no total is added up, and what an acceptance leads to is the server's word.

// Orange is for where staff have something to do.
const STATUS_TONES: Record<QuoteStatus, Tone> = {
  submitted: 'warning',
  quoted: 'neutral',
  changes_requested: 'warning',
  accepted: 'success',
  declined: 'danger',
  expired: 'neutral',
  withdrawn: 'neutral',
  closed: 'neutral',
};

/** Where a quotation stands, as a label that does not rely on colour. */
export function QuoteStatusPill({ status }: { status: QuoteStatus }) {
  return <StatusPill tone={STATUS_TONES[status]}>{QUOTE_STATUS_LABELS[status]}</StatusPill>;
}

/** The mark of an acceptance without an order that nobody has followed up yet. */
export function FollowUpPill() {
  return <StatusPill tone="warning">To follow up</StatusPill>;
}

/** What an acceptance led to, in the words of the store's own staff. */
export const OUTCOME_TEXT: Record<QuoteOutcome, string> = {
  order: 'With an order',
  assisted_review: 'Without an order',
};

function Muted({ children }: { children: ReactNode }) {
  return <span className="font-normal text-ink-muted">{children}</span>;
}

// --- The queue -----------------------------------------------------------------------------

const QUEUE_COLUMNS: readonly Column<AdminQuoteListItem>[] = [
  {
    key: 'number',
    header: 'Quotation number',
    rowHeader: true,
    nowrap: true,
    cell: (quote) => (
      <Link to={adminQuotePath(quote.id)} className={TEXT_LINK}>
        <Reference>{quote.quoteNumber}</Reference>
      </Link>
    ),
  },
  {
    key: 'asked',
    header: 'Asked for',
    nowrap: true,
    cell: (quote) => formatDateTimeIST(quote.createdAt),
  },
  {
    key: 'for',
    header: 'For',
    cell: (quote) => (
      <>
        <span className="wrap-anywhere">{quote.businessName ?? 'Personal account'}</span>
        <span className="block wrap-anywhere text-ink-muted">{quote.requesterName}</span>
      </>
    ),
  },
  { key: 'lines', header: 'Lines', align: 'right', cell: (quote) => quote.lineCount },
  {
    key: 'status',
    header: 'Status',
    cell: (quote) => (
      <span className="flex flex-col items-start gap-1">
        <QuoteStatusPill status={quote.status} />
        {quote.toFollowUp ? (
          <FollowUpPill />
        ) : quote.outcome !== null ? (
          <Muted>{OUTCOME_TEXT[quote.outcome]}</Muted>
        ) : null}
        {quote.hasDraft ? <Muted>A draft is not published yet</Muted> : null}
      </span>
    ),
  },
  {
    key: 'total',
    header: 'Total quoted',
    align: 'right',
    nowrap: true,
    cell: (quote) =>
      quote.total === null ? (
        <Muted>Not quoted yet</Muted>
      ) : (
        <>
          {formatMoney(quote.total)}
          {quote.revisionNo !== null ? (
            <span className="block text-ink-muted">Revision {quote.revisionNo}</span>
          ) : null}
        </>
      ),
  },
  {
    key: 'valid',
    header: 'Valid until',
    nowrap: true,
    cell: (quote) =>
      quote.validUntil === null ? <Muted>No date yet</Muted> : formatDateTimeIST(quote.validUntil),
  },
  {
    key: 'demo',
    header: 'Notes',
    cell: (quote) =>
      quote.demo ? <Badge tone="demo">Demo</Badge> : <span className="text-ink-muted">None</span>,
  },
];

/** The rows of the queue. */
export function QuoteQueue({
  caption,
  quotes,
}: {
  caption: string;
  quotes: readonly AdminQuoteListItem[];
}) {
  return (
    <div data-testid="quote-queue">
      <DataTable
        caption={caption}
        columns={QUEUE_COLUMNS}
        rows={quotes}
        rowKey={(quote) => quote.id}
      />
    </div>
  );
}

// --- One request ---------------------------------------------------------------------------

/** A price for reference, marked when it is a sample product's. */
export function referencePrice(price: Money, demo: boolean): string {
  return `${formatMoney(price)}${demo ? ', demo price' : ''}`;
}

function ItemName({ item }: { item: AdminQuoteItem }) {
  const { sku, title, variantName, pack, demo, quantity } = item;
  if (sku === null || title === null || pack === null) {
    return (
      <>
        <span className="wrap-anywhere">{item.description ?? 'An item'}</span>
        <span className="block font-normal text-ink-muted">
          Described in words, no product code
        </span>
      </>
    );
  }
  const slug = item.now?.slug ?? null;
  return (
    <div className="font-normal">
      <LineIdentity
        line={{ sku, title, variantName, pack, demo, quantity, unitPrice: null, lineTotal: null }}
        title={
          slug === null ? undefined : (
            <Link to={`/p/${slug}?variant=${sku}`} className={TEXT_LINK}>
              {keepUnitsTogether(title)}
            </Link>
          )
        }
      />
    </div>
  );
}

const NOT_IN_CATALOGUE = <Muted>Not in the catalogue</Muted>;

const ITEM_COLUMNS: readonly Column<AdminQuoteItem>[] = [
  { key: 'line', header: 'Line', align: 'right', cell: (item) => item.lineNo },
  {
    key: 'item',
    header: 'Item asked for',
    rowHeader: true,
    cell: (item) => (
      <div className="min-w-48">
        <ItemName item={item} />
        {item.note !== null ? (
          <p className="mt-1 font-normal wrap-anywhere whitespace-pre-line">
            Buyer’s note: {item.note}
          </p>
        ) : null}
      </div>
    ),
  },
  { key: 'packs', header: 'Packs', align: 'right', cell: (item) => item.quantity },
  {
    key: 'now',
    header: 'Now',
    cell: (item) => (item.now === null ? NOT_IN_CATALOGUE : <SoldNow now={item.now} />),
  },
  {
    key: 'ordinary',
    header: 'Ordinary price',
    align: 'right',
    nowrap: true,
    cell: (item) => priceCell(item, 'ordinaryPrice', 'No price set'),
  },
  {
    key: 'business',
    header: 'Business price',
    align: 'right',
    nowrap: true,
    cell: (item) => priceCell(item, 'businessPrice', 'None kept'),
  },
];

function priceCell(
  item: AdminQuoteItem,
  which: 'ordinaryPrice' | 'businessPrice',
  missing: string,
): ReactNode {
  const price = item.now?.[which] ?? null;
  return price === null ? (
    <Muted>{item.now === null ? 'None' : missing}</Muted>
  ) : (
    referencePrice(price, item.demo)
  );
}

function SoldNow({ now }: { now: AdminQuoteLineNow }) {
  return (
    <>
      {LINE_AVAILABILITY_TEXT[now.availability]}
      <span className="block text-ink-muted">
        {now.saleMode === 'buy' ? 'Sold directly' : 'Sold on quotation only'}
      </span>
    </>
  );
}

/**
 * The lines a buyer asked for, each with what the store knows of it now: whether it can be
 * had, how it is sold, and the price of one pack at that quantity for every buyer and for
 * verified businesses. The buyer is not shown this table.
 */
export function RequestedLines({ items }: { items: readonly AdminQuoteItem[] }) {
  return (
    <div data-testid="requested-lines">
      <DataTable
        caption={`${items.length} ${items.length === 1 ? 'line' : 'lines'} asked for`}
        columns={ITEM_COLUMNS}
        rows={items}
        rowKey={(item) => String(item.lineNo)}
      />
      <p className="mt-3 max-w-prose text-sm text-ink-muted">
        The prices are those of one pack at the quantity asked for, as they stand in the store now.
        They are for reference: the price on the quotation is the one you type.
      </p>
    </div>
  );
}

/**
 * What would happen if the buyer accepted the revision in force now, and what stands in the
 * way. Draws nothing while no quotation is waiting for its buyer.
 */
export function AcceptancePreview({
  quote,
}: {
  quote: Pick<AdminQuote, 'acceptancePreview' | 'needsNewRevision' | 'revisions'>;
}) {
  const { acceptancePreview: preview, needsNewRevision } = quote;
  const inForce = quote.revisions.find((revision) => revision.state === 'published');
  const name = inForce === undefined ? 'the quotation' : `revision ${inForce.revisionNo}`;

  if (needsNewRevision) {
    return (
      <div data-testid="needs-new-revision">
        <Alert tone="danger" title={`The buyer cannot accept ${name}: a new revision is needed`}>
          <p>
            Its figures no longer add up to what was published. Write a new revision below and
            publish it.
          </p>
        </Alert>
      </div>
    );
  }
  if (preview === null) return null;
  const order = preview.expectedOutcome === 'order';
  return (
    <div data-testid="acceptance-preview" className="space-y-3">
      {preview.blocked !== null ? (
        <Alert tone="warning" title={`The buyer cannot accept ${name} as things stand`}>
          <p>{preview.blocked.message}</p>
        </Alert>
      ) : null}
      <Alert
        tone="info"
        title={
          order
            ? `Accepting ${name} would place an order`
            : `Accepting ${name} would come to staff for a follow-up`
        }
      >
        {order ? (
          <p>The buyer then pays for the order through the store’s checkout.</p>
        ) : (
          <>
            <p>No order would be placed and nothing charged. Staff arrange it with the buyer.</p>
            {preview.assistedReasons.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {preview.assistedReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </Alert>
    </div>
  );
}

/** What a revision offers: its lines, its amounts, its last day, its note and its terms. */
export function RevisionContent({
  revision,
  terms = revision.terms,
  heading = 'h4',
}: {
  revision: AdminQuoteRevision;
  /** For a draft: the terms it would be published with now. */
  terms?: AdminQuoteRevision['terms'];
  /** The level of the heading above the terms that fits where the revision stands. */
  heading?: 'h3' | 'h4';
}) {
  return (
    <div className="space-y-5">
      {revision.lines.length === 0 ? (
        <p>This draft has no line yet. It needs at least one before it can be published.</p>
      ) : (
        <QuotedLines lines={revision.lines} />
      )}
      <div className="max-w-md">
        <QuoteAmounts totals={revision.totals} delivery={revision.delivery} />
      </div>
      <DetailList
        items={[
          [
            'Can be accepted until',
            revision.validUntilDate === null ? (
              <Muted key="until">No day chosen</Muted>
            ) : (
              `The end of ${formatDay(revision.validUntilDate)}, in India${revision.expired ? ' (passed)' : ''}`
            ),
          ],
          [
            'Note to the buyer',
            revision.noteToBuyer === null ? (
              <Muted key="note">None</Muted>
            ) : (
              <span key="note" className="font-normal whitespace-pre-line">
                {revision.noteToBuyer}
              </span>
            ),
          ],
        ]}
      />
      <QuoteTermsText terms={terms} heading={heading} />
    </div>
  );
}

/**
 * A revision that was published, with what the buyer was sent. The latest is open; an older
 * one is folded away under its number, and opens without scripts.
 */
export function PublishedRevision({ revision }: { revision: AdminQuoteRevision }) {
  const latest = revision.state === 'published';
  return (
    <details
      open={latest}
      className="rounded-lg border border-border bg-surface"
      data-testid={`revision-${revision.revisionNo}`}
    >
      <summary className="min-h-11 cursor-pointer px-4 py-3">
        <h3 className="inline text-lg">Revision {revision.revisionNo}</h3>{' '}
        <Badge>{QUOTE_REVISION_STATE_LABELS[revision.state]}</Badge>{' '}
        {revision.demo ? <Badge tone="demo">Demo</Badge> : null}
      </summary>
      <div className="border-t border-border p-4">
        <p className="mb-3 text-sm text-ink-muted">
          {revision.publishedAt !== null
            ? `Published ${formatDateTimeIST(revision.publishedAt)}`
            : 'Published'}
          {revision.publishedBy !== null ? ` by ${revision.publishedBy}` : ''}.
          {revision.preparedBy !== null ? ` Written by ${revision.preparedBy}.` : ''}
        </p>
        <RevisionContent revision={revision} />
      </div>
    </details>
  );
}

const HISTORY_COLUMNS: readonly Column<AdminQuoteHistoryEntry>[] = [
  { key: 'at', header: 'When', nowrap: true, cell: (entry) => formatDateTimeIST(entry.at) },
  {
    key: 'what',
    header: 'What happened',
    rowHeader: true,
    cell: (entry) => QUOTE_EVENT_LABELS[entry.kind],
  },
  {
    key: 'revision',
    header: 'Revision',
    align: 'right',
    cell: (entry) => entry.revisionNo ?? <Muted>None</Muted>,
  },
  {
    key: 'by',
    header: 'By',
    cell: (entry) => <span className="wrap-anywhere">{historyActor(entry)}</span>,
  },
  {
    key: 'note',
    header: 'Note or reason',
    cell: (entry) =>
      entry.note === null ? (
        <Muted>None given</Muted>
      ) : (
        <span className="wrap-anywhere whitespace-pre-line">{entry.note}</span>
      ),
  },
];

/** Every step a quotation has taken, oldest first, with who took it and what they wrote. */
export function AdminQuoteHistory({ entries }: { entries: readonly AdminQuoteHistoryEntry[] }) {
  return (
    <div data-testid="quote-history">
      <DataTable
        caption={`${entries.length} ${entries.length === 1 ? 'step' : 'steps'}`}
        columns={HISTORY_COLUMNS}
        rows={entries}
        // A step is known by its place: two steps can share a kind and, in a test, a moment.
        rowKey={(entry) => `${entries.indexOf(entry)}`}
      />
    </div>
  );
}

/** The section that lists what the buyer has been sent. */
export function PublishedRevisions({ revisions }: { revisions: readonly AdminQuoteRevision[] }) {
  const published = revisions.filter((revision) => revision.state !== 'draft');
  return (
    <Section
      id="revisions"
      title="Published revisions"
      description="What the buyer was sent, newest first. A published revision is never changed: a correction is a new one."
    >
      {published.length === 0 ? (
        <p>Nothing has been published yet, so the buyer has not been sent a quotation.</p>
      ) : (
        <div className="space-y-4">
          {published.map((revision) => (
            <PublishedRevision key={revision.revisionNo} revision={revision} />
          ))}
        </div>
      )}
    </Section>
  );
}

// --- On the staff page of an order ---------------------------------------------------------

/**
 * Rows for the details of an order that was made from a quotation or placed for a business.
 * There are none for any other order. Whoever may read an order may read its quotation.
 */
export function orderQuoteFacts(
  order: Pick<AdminOrder, 'quote' | 'poReference' | 'business'>,
): (readonly [label: string, value: ReactNode])[] {
  const facts: (readonly [string, ReactNode])[] = [];
  if (order.business !== null) facts.push(['Placed for the business', order.business.name]);
  if (order.quote !== null) {
    facts.push([
      'Made from quotation',
      <Link key="quote" to={adminQuotePath(order.quote.id)} className={TEXT_LINK}>
        <Reference>{order.quote.quoteNumber}</Reference>, revision {order.quote.revisionNo}
      </Link>,
    ]);
  }
  if (order.poReference !== null) {
    facts.push([
      "Buyer's purchase-order reference",
      <Reference key="po">{order.poReference}</Reference>,
    ]);
  }
  return facts;
}
