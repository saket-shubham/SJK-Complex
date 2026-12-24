import { QUOTE_STATUS_LABELS, QUOTE_STATUSES, type QuoteListItem } from '@app/contracts';
import { data, Link } from 'react-router';
import { FilterLinks } from '~/components/admin/stock';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Badge, EmptyState, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { formatDateIST, formatMoney, keepUnitsTogether } from '~/lib/format';
import { pageCountOf } from '~/lib/order-lists';
import { QUOTE_REQUEST_PATH, quoteListHref, quotePath, readQuoteListState } from '~/lib/quotes';
import { getQuotes } from '~/lib/quotes.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-quotes';

const TITLE = 'Quotes';
const TRAIL = [ACCOUNT_ROOT, { label: TITLE }];

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** The status and the page number are read from the address; nonsense is dropped. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const chosen = readQuoteListState(new URL(request.url).searchParams);
  const quotes = await getQuotes(server, chosen);
  return data({ quotes, chosen }, { status: quotes.status === 'ok' ? 200 : 503 });
}

const NONE = <span className="text-ink-muted">Not yet</span>;

const COLUMNS: readonly Column<QuoteListItem>[] = [
  {
    key: 'reference',
    header: 'Request',
    rowHeader: true,
    nowrap: true,
    cell: (quote) => (
      <Link
        to={quotePath(quote.id)}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center font-mono`}
      >
        {quote.quoteNumber}
      </Link>
    ),
  },
  {
    key: 'asked',
    header: 'Asked for',
    nowrap: true,
    cell: (quote) => formatDateIST(quote.createdAt),
  },
  {
    key: 'status',
    header: 'Status',
    cell: (quote) => <Badge>{QUOTE_STATUS_LABELS[quote.status]}</Badge>,
  },
  {
    key: 'items',
    header: 'What was asked for',
    cell: (quote) => (
      <>
        <span className="wrap-anywhere">{keepUnitsTogether(quote.firstLineTitle)}</span>
        {quote.lineCount > 1 ? (
          <span className="text-ink-muted"> and {quote.lineCount - 1} more</span>
        ) : null}
        {quote.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
        {quote.businessName !== null ? (
          <span className="block text-sm text-ink-muted">For {quote.businessName}</span>
        ) : null}
      </>
    ),
  },
  {
    key: 'valid',
    header: 'Can be accepted until',
    nowrap: true,
    // The date matters while the quotation waits for an answer. Afterwards it is history,
    // which the request's own page has.
    cell: (quote) =>
      quote.validUntil === null ? (
        NONE
      ) : quote.status === 'quoted' ? (
        formatDateIST(quote.validUntil)
      ) : (
        <span className="text-ink-muted">Not open</span>
      ),
  },
  {
    key: 'total',
    header: 'Quoted total',
    align: 'right',
    nowrap: true,
    cell: (quote) => (quote.total === null ? NONE : formatMoney(quote.total)),
  },
];

/** The buyer's requests for a quotation, newest first, and where each one stands. */
export default function AccountQuotes({ loaderData }: Route.ComponentProps) {
  const { quotes, chosen } = loaderData;
  const nothingYet = quotes.status === 'ok' && quotes.data.total === 0 && chosen.status === null;

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
        <p>
          Your requests for a quotation and what the store answered, newest first. Open one to read
          it, accept it or ask for changes.
        </p>
      </PageHeader>

      {nothingYet ? null : (
        <div className="mt-6 space-y-4">
          <ButtonLink to={QUOTE_REQUEST_PATH} variant="secondary">
            New request
          </ButtonLink>
          <FilterLinks
            label="Filter by status"
            items={[
              { to: quoteListHref(null), label: 'All', current: chosen.status === null },
              ...QUOTE_STATUSES.map((status) => ({
                to: quoteListHref(status),
                label: QUOTE_STATUS_LABELS[status],
                current: chosen.status === status,
              })),
            ]}
          />
        </div>
      )}

      <div className="mt-6 space-y-6">
        {quotes.status !== 'ok' ? (
          <ErrorState
            title="Your quotations could not be loaded"
            reference={quotes.status === 'unavailable' ? quotes.reference : undefined}
          >
            <p>Nothing about them has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        ) : nothingYet ? (
          <EmptyState
            icon="document"
            title="No requests yet"
            actions={<ButtonLink to={QUOTE_REQUEST_PATH}>Request a bulk quote</ButtonLink>}
          >
            <p>
              Send one list of what you need, and the store answers with a quotation that appears
              here.
            </p>
          </EmptyState>
        ) : quotes.data.total === 0 ? (
          <EmptyState
            title="No request has this status"
            actions={<ButtonLink to={quoteListHref(null)}>See all your requests</ButtonLink>}
          >
            <p>Choose another status above, or see them all.</p>
          </EmptyState>
        ) : quotes.data.items.length === 0 ? (
          <EmptyState
            title="There is no such page of your requests"
            actions={
              <ButtonLink to={quoteListHref(chosen.status)}>Go to the first page</ButtonLink>
            }
          >
            <p>The list is shorter than the page number in the address.</p>
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption={`Your requests for a quotation, newest first (${quotes.data.total})`}
              columns={COLUMNS}
              rows={quotes.data.items}
              rowKey={(quote) => quote.id}
            />
            <Pagination
              label="Your requests"
              page={quotes.data.page}
              pageCount={pageCountOf(quotes.data)}
              hrefFor={(page) => quoteListHref(chosen.status, page)}
            />
          </>
        )}
      </div>
    </>
  );
}
