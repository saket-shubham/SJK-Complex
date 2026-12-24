import {
  ORDER_READ_ROLES,
  RETURN_REASON_LABELS,
  RETURN_STATE_LABELS,
  RETURN_STATES,
  type AdminReturn,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { ListSearch, OneBuyer } from '~/components/admin/lists';
import { EmptyList, Reference, RefundStatusPill, ReturnStatePill } from '~/components/admin/orders';
import { FilterLinks } from '~/components/admin/stock';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import { pageCountOf, readReturnListState, returnListHref } from '~/lib/order-lists';
import { getAdminReturns, getListBuyer } from '~/lib/orders-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { isNarrowed, listCaption, matching } from '~/lib/staff-lists';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-returns';

const TITLE = 'Returns';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...ORDER_READ_ROLES);

  // A state or a page number that makes no sense is ignored, not an error.
  const chosen = readReturnListState(new URL(request.url).searchParams);
  const [returns, buyer] = await Promise.all([
    getAdminReturns(server, chosen),
    getListBuyer(server, chosen.buyerId),
  ]);
  return data({ returns, chosen, buyer }, { status: returns.status === 'ok' ? 200 : 503 });
}

// The day a return was asked for is under its order's reference, so that the whole table is
// in sight at desktop width.
const COLUMNS: readonly Column<AdminReturn>[] = [
  {
    key: 'order',
    header: 'Order reference',
    rowHeader: true,
    nowrap: true,
    cell: (request) => (
      <>
        <Link to={`/admin/orders/${request.orderId}`} className={TEXT_LINK}>
          <Reference>{request.orderNumber}</Reference>
        </Link>
        <span className="mt-1 block font-normal text-ink-muted">
          <span className="sr-only">Asked for on </span>
          {formatDateTimeIST(request.createdAt)}
        </span>
        {request.demo ? (
          <span className="mt-1 block">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'buyer',
    header: 'Buyer',
    cell: (request) => <span className="wrap-anywhere">{request.buyer.fullName}</span>,
  },
  {
    key: 'state',
    header: 'State',
    cell: (request) => <ReturnStatePill state={request.state} />,
  },
  { key: 'reason', header: 'Reason', cell: (request) => RETURN_REASON_LABELS[request.reason] },
  {
    key: 'value',
    header: 'Goods value',
    align: 'right',
    nowrap: true,
    cell: (request) => formatMoney(request.goodsValue),
  },
  {
    key: 'refund',
    header: 'Refund',
    cell: (request) =>
      request.refund === null ? (
        <span className="text-ink-muted">None asked for</span>
      ) : (
        <>
          <RefundStatusPill status={request.refund.status} />
          <span className="mt-1 block whitespace-nowrap">{formatMoney(request.refund.amount)}</span>
        </>
      ),
  },
  {
    key: 'open',
    header: 'Return',
    nowrap: true,
    cell: (request) => (
      <Link
        to={`/admin/returns/${request.id}`}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
      >
        Open<span className="sr-only"> the return for order {request.orderNumber}</span>
      </Link>
    ),
  },
];

export default function AdminReturns({ loaderData }: Route.ComponentProps) {
  const { returns, chosen, buyer } = loaderData;
  const { state: open, buyerId, q } = chosen;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          What buyers have asked to send back, the oldest request first. A return is accepted or
          refused, and its goods are recorded as received, on its own page.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks
          label="Filter by state"
          items={[
            { to: returnListHref({ buyerId, q }), label: 'All', current: open === null },
            ...RETURN_STATES.map((state) => ({
              to: returnListHref({ state, buyerId, q }),
              label: RETURN_STATE_LABELS[state],
              current: open === state,
            })),
          ]}
        />
      </div>

      <ListSearch
        label="Find by part of an order reference"
        q={q}
        maxLength={40}
        current={returnListHref(chosen)}
        keep={{ state: open, buyerId }}
      />

      <div className="mt-6 space-y-6">
        {buyer !== null ? (
          <OneBuyer buyer={buyer} what="returns" everything={returnListHref()} />
        ) : null}
        {returns.status !== 'ok' ? (
          <ErrorState
            title="The returns could not be loaded"
            reference={returns.status === 'unavailable' ? returns.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : returns.data.items.length === 0 ? (
          <EmptyList
            total={returns.data.total}
            filtered={isNarrowed({ state: open, buyerId, q })}
            firstPage={returnListHref({ state: open, buyerId, q })}
            everything={returnListHref()}
            noMatch="No return matches"
            showAll="Show every return"
            nothing="Nobody has asked to return anything"
          >
            <p>A request appears here when a buyer asks to send back goods that were delivered.</p>
          </EmptyList>
        ) : (
          <>
            <DataTable
              caption={listCaption(
                returns.data.total,
                ['return', 'returns'],
                [
                  open === null ? null : RETURN_STATE_LABELS[open],
                  buyerId === null ? null : 'of one customer',
                  matching(q),
                ],
              )}
              columns={COLUMNS}
              rows={returns.data.items}
              rowKey={(request) => request.id}
            />
            <Pagination
              label="Returns"
              page={returns.data.page}
              pageCount={pageCountOf(returns.data)}
              hrefFor={(page) => returnListHref({ ...chosen, page })}
            />
          </>
        )}
      </div>
    </>
  );
}
