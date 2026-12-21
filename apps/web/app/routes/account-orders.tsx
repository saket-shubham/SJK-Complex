import { ORDER_STATUS_LABELS, type OrderListItem } from '@app/contracts';
import { data, Link } from 'react-router';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Badge, EmptyState, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { formatDateTimeIST, formatMoney, keepUnitsTogether } from '~/lib/format';
import { pageCountOf } from '~/lib/order-lists';
import { pageNumberOf } from '~/lib/orders';
import { getOrders } from '~/lib/orders.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-orders';

const TITLE = 'Orders';
const TRAIL = [ACCOUNT_ROOT, { label: TITLE }];
const PATH = '/account/orders';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** The page number is the only thing read from the address; nonsense is the first page. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const orders = await getOrders(server, pageNumberOf(request));
  return data({ orders }, { status: orders.status === 'ok' ? 200 : 503 });
}

const COLUMNS: readonly Column<OrderListItem>[] = [
  {
    key: 'reference',
    header: 'Order',
    rowHeader: true,
    nowrap: true,
    cell: (order) => (
      <Link
        to={`${PATH}/${order.id}`}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center font-mono`}
      >
        {order.orderNumber}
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
    cell: (order) => <Badge>{ORDER_STATUS_LABELS[order.status]}</Badge>,
  },
  {
    key: 'items',
    header: 'What was ordered',
    cell: (order) => (
      <>
        {keepUnitsTogether(order.firstLineTitle)}
        {order.lineCount > 1 ? (
          <span className="text-ink-muted"> and {order.lineCount - 1} more</span>
        ) : null}
        {order.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'total',
    header: 'Total',
    align: 'right',
    nowrap: true,
    cell: (order) => formatMoney(order.total),
  },
];

/**
 * The buyer's own orders, newest first. Each row is what the server keeps of the order: its
 * reference, when it was placed, where it stands and what it came to.
 */
export default function AccountOrders({ loaderData }: Route.ComponentProps) {
  const { orders } = loaderData;

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
        <p>Every order you have placed, newest first. Open one to pay for it or to follow it.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {orders.status !== 'ok' ? (
          <ErrorState
            title="Your orders could not be loaded"
            reference={orders.status === 'unavailable' ? orders.reference : undefined}
          >
            <p>Nothing about them has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        ) : orders.data.total === 0 ? (
          <EmptyState
            icon="cart"
            title="No orders yet"
            actions={<ButtonLink to="/categories">Browse the store</ButtonLink>}
          >
            <p>An order appears here as soon as you place it at the checkout.</p>
          </EmptyState>
        ) : orders.data.items.length === 0 ? (
          <EmptyState
            title="There is no such page of your orders"
            actions={<ButtonLink to={PATH}>Go to the first page</ButtonLink>}
          >
            <p>The list is shorter than the page number in the address.</p>
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption={`Your orders, newest first (${orders.data.total})`}
              columns={COLUMNS}
              rows={orders.data.items}
              rowKey={(order) => order.id}
            />
            <Pagination
              label="Your orders"
              page={orders.data.page}
              pageCount={pageCountOf(orders.data)}
              hrefFor={(page) => (page === 1 ? PATH : `${PATH}?page=${page}`)}
            />
          </>
        )}
      </div>
    </>
  );
}
