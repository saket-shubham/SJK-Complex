import {
  ORDER_READ_ROLES,
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  type AdminOrderListItem,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { ListSearch, OneBuyer } from '~/components/admin/lists';
import { AttentionPill, EmptyList, OrderStatusPill, Reference } from '~/components/admin/orders';
import { FilterLinks } from '~/components/admin/stock';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { Checkbox, Select } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import {
  isFilteredOrderList,
  orderListHref,
  pageCountOf,
  readOrderListState,
} from '~/lib/order-lists';
import { getAdminOrders, getListBuyer } from '~/lib/orders-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { listCaption, matching } from '~/lib/staff-lists';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-orders';

const TITLE = 'Orders';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...ORDER_READ_ROLES);

  // A status, a search or a page number that makes no sense is ignored, not an error.
  const state = readOrderListState(new URL(request.url).searchParams);
  const [orders, buyer] = await Promise.all([
    getAdminOrders(server, state),
    getListBuyer(server, state.buyerId),
  ]);
  return data({ orders, state, buyer }, { status: orders.status === 'ok' ? 200 : 503 });
}

// Six columns, so that the whole table is in sight at desktop width: the day an order was
// placed is under its reference, and its marks are under its status.
const COLUMNS: readonly Column<AdminOrderListItem>[] = [
  {
    key: 'reference',
    header: 'Order reference',
    rowHeader: true,
    nowrap: true,
    cell: (order) => (
      <>
        <Link to={`/admin/orders/${order.id}`} className={TEXT_LINK}>
          <Reference>{order.orderNumber}</Reference>
        </Link>
        <span className="mt-1 block font-normal text-ink-muted">
          <span className="sr-only">Placed </span>
          {formatDateTimeIST(order.placedAt)}
        </span>
      </>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (order) => (
      <span className="flex flex-col items-start gap-1.5">
        <OrderStatusPill status={order.status} />
        {order.attention ? <AttentionPill /> : null}
        {order.demo ? <Badge tone="demo">Demo</Badge> : null}
      </span>
    ),
  },
  {
    key: 'recipient',
    header: 'Recipient',
    cell: (order) => <span className="wrap-anywhere">{order.recipient}</span>,
  },
  {
    key: 'place',
    header: 'City and PIN code',
    cell: (order) => (
      <>
        <span className="wrap-anywhere">{order.city}</span>{' '}
        <span className="font-mono whitespace-nowrap">{order.pinCode}</span>
      </>
    ),
  },
  { key: 'lines', header: 'Lines', align: 'right', cell: (order) => order.lineCount },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    nowrap: true,
    cell: (order) => formatMoney(order.total),
  },
];

/** "3 orders: Being packed, matching "ORD-7"". */
function captionOf(total: number, state: Route.ComponentProps['loaderData']['state']): string {
  return listCaption(
    total,
    ['order', 'orders'],
    [
      state.status === null ? null : ORDER_STATUS_LABELS[state.status],
      state.attention ? 'with a payment that waits for staff' : null,
      state.refund === null ? null : 'with a refund the provider refused',
      state.buyerId === null ? null : 'of one customer',
      matching(state.q),
    ],
  );
}

export default function AdminOrders({ loaderData }: Route.ComponentProps) {
  const { orders, state, buyer } = loaderData;
  const counts = orders.status === 'ok' ? orders.data.counts : null;
  const filtered = isFilteredOrderList(state);
  // A shortcut is the open one when the list is narrowed by it and by nothing else.
  const only = (choice: Partial<typeof state>) =>
    orderListHref({ ...state, page: 1 }) === orderListHref(choice);
  const withCount = (label: string, count: number | undefined) =>
    count === undefined ? label : `${label} (${count})`;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Every order, newest first. An order is moved on, sent, cancelled or refunded from its own
          page.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks
          label="Orders with something to do"
          items={[
            {
              to: orderListHref({ status: 'confirmed' }),
              label: withCount('To pack', counts?.toPack),
              current: only({ status: 'confirmed' }),
            },
            {
              to: orderListHref({ status: 'processing' }),
              label: withCount('Being packed', counts?.packing),
              current: only({ status: 'processing' }),
            },
            {
              to: orderListHref({ status: 'shipped' }),
              label: withCount('Sent, not yet delivered', counts?.shipped),
              current: only({ status: 'shipped' }),
            },
            {
              to: orderListHref({ attention: true }),
              label: withCount('Needs attention', counts?.attention),
              current: only({ attention: true }),
            },
            {
              to: orderListHref({ refund: 'failed' }),
              label: 'Refund refused',
              current: only({ refund: 'failed' }),
            },
          ]}
        />
      </div>

      <ListSearch
        label="Find by part of an order reference"
        q={state.q}
        maxLength={40}
        current={orderListHref(state)}
        keep={{ refund: state.refund, buyerId: state.buyerId }}
      >
        <div className="min-w-0 basis-56">
          <Select label="Status" name="status" defaultValue={state.status ?? ''} optional>
            <option value="">All</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {ORDER_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </div>
        <Checkbox
          label="Needs attention"
          name="attention"
          value="1"
          defaultChecked={state.attention}
        />
      </ListSearch>
      <p className="mt-3 max-w-prose text-sm text-ink-muted">
        An order needs attention when a payment for it was received that could not be used: it came
        too late, twice, or for another amount. Such a payment is refunded from the order's page.
        “Refund refused” lists the orders with a refund that the payment provider refused and that
        nothing has made good.
      </p>

      <div className="mt-6 space-y-6">
        {buyer !== null ? (
          <OneBuyer buyer={buyer} what="orders" everything={orderListHref()} />
        ) : null}
        {orders.status !== 'ok' ? (
          <ErrorState
            title="The orders could not be loaded"
            reference={orders.status === 'unavailable' ? orders.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : orders.data.items.length === 0 ? (
          <EmptyList
            total={orders.data.total}
            filtered={filtered}
            firstPage={orderListHref({ ...state, page: 1 })}
            everything={orderListHref()}
            noMatch="No order matches"
            showAll="Show every order"
            nothing="There are no orders yet"
          >
            <p>An order appears here as soon as a buyer places one.</p>
          </EmptyList>
        ) : (
          <>
            <DataTable
              caption={captionOf(orders.data.total, state)}
              columns={COLUMNS}
              rows={orders.data.items}
              rowKey={(order) => order.id}
            />
            <Pagination
              label="Orders"
              page={orders.data.page}
              pageCount={pageCountOf(orders.data)}
              hrefFor={(page) => orderListHref({ ...state, page })}
            />
          </>
        )}
      </div>
    </>
  );
}
