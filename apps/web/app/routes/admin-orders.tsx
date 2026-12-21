import {
  ORDER_READ_ROLES,
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  type AdminOrderListItem,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import { AttentionPill, EmptyList, OrderStatusPill, Reference } from '~/components/admin/orders';
import { FilterLinks } from '~/components/admin/stock';
import { Button, TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { Checkbox, Select, TextInput } from '~/components/ui/field';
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
import { getAdminOrders } from '~/lib/orders-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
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
  const orders = await getAdminOrders(server, state);
  return data({ orders, state }, { status: orders.status === 'ok' ? 200 : 503 });
}

const COLUMNS: readonly Column<AdminOrderListItem>[] = [
  {
    key: 'reference',
    header: 'Order reference',
    rowHeader: true,
    nowrap: true,
    cell: (order) => (
      <Link to={`/admin/orders/${order.id}`} className={TEXT_LINK}>
        <Reference>{order.orderNumber}</Reference>
      </Link>
    ),
  },
  {
    key: 'placed',
    header: 'Placed',
    nowrap: true,
    cell: (order) => formatDateTimeIST(order.placedAt),
  },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (order) => <OrderStatusPill status={order.status} />,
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
  {
    key: 'notes',
    header: 'Notes',
    cell: (order) =>
      order.attention || order.demo ? (
        <span className="flex flex-wrap items-center gap-2">
          {order.attention ? <AttentionPill /> : null}
          {order.demo ? <Badge tone="demo">Demo</Badge> : null}
        </span>
      ) : (
        <span className="text-ink-muted">None</span>
      ),
  },
];

/** "3 orders: Being packed, needing attention, matching "ORD-7"". */
function captionOf(total: number, state: Route.ComponentProps['loaderData']['state']): string {
  const parts = [
    ...(state.status !== null ? [ORDER_STATUS_LABELS[state.status]] : []),
    ...(state.attention ? ['with a payment that waits for staff'] : []),
    ...(state.q !== '' ? [`matching "${state.q}"`] : []),
  ];
  const count = `${total} ${total === 1 ? 'order' : 'orders'}`;
  return parts.length === 0 ? count : `${count}: ${parts.join(', ')}`;
}

export default function AdminOrders({ loaderData }: Route.ComponentProps) {
  const { orders, state } = loaderData;
  const counts = orders.status === 'ok' ? orders.data.counts : null;
  const filtered = isFilteredOrderList(state);
  const only = (status: typeof state.status) =>
    state.status === status && !state.attention && state.q === '';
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
              current: only('confirmed'),
            },
            {
              to: orderListHref({ status: 'processing' }),
              label: withCount('Being packed', counts?.packing),
              current: only('processing'),
            },
            {
              to: orderListHref({ status: 'shipped' }),
              label: withCount('Sent, not yet delivered', counts?.shipped),
              current: only('shipped'),
            },
            {
              to: orderListHref({ attention: true }),
              label: withCount('Needs attention', counts?.attention),
              current: state.attention && state.status === null && state.q === '',
            },
          ]}
        />
      </div>

      {/* A plain GET form: the choices are part of the address and work without scripts. Keyed
          by what is chosen, so that the boxes show the filter after a link changed it. */}
      <Form
        key={orderListHref(state)}
        method="get"
        role="search"
        className="mt-6 flex max-w-4xl flex-wrap items-end gap-3"
      >
        <div className="min-w-0 flex-1 basis-56">
          <TextInput
            label="Find by part of an order reference"
            name="q"
            type="search"
            defaultValue={state.q}
            maxLength={40}
            optional
            autoComplete="off"
            spellCheck={false}
          />
        </div>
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
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </Form>
      <p className="mt-3 max-w-prose text-sm text-ink-muted">
        An order needs attention when a payment for it was received that could not be used: it came
        too late, twice, or for another amount. Such a payment is refunded from the order's page.
      </p>

      <div className="mt-6 space-y-6">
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
