import {
  ORDER_READ_ROLES,
  SHIPMENT_STATE_LABELS,
  SHIPMENT_STATES,
  type AdminShipment,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { EmptyList, Reference, ShipmentStatePill } from '~/components/admin/orders';
import { FilterLinks } from '~/components/admin/stock';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { formatDateTimeIST } from '~/lib/format';
import { pageCountOf, readShipmentListState, shipmentListHref } from '~/lib/order-lists';
import { getAdminShipments } from '~/lib/orders-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-shipments';

const TITLE = 'Shipments';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...ORDER_READ_ROLES);

  // A state or a page number that makes no sense is ignored, not an error.
  const chosen = readShipmentListState(new URL(request.url).searchParams);
  const shipments = await getAdminShipments(server, chosen);
  return data({ shipments, chosen }, { status: shipments.status === 'ok' ? 200 : 503 });
}

/** A moment in a shipment's life, or that it has not come yet. */
function moment(at: string | null) {
  return at === null ? <span className="text-ink-muted">Not yet</span> : formatDateTimeIST(at);
}

const COLUMNS: readonly Column<AdminShipment>[] = [
  {
    key: 'order',
    header: 'Order reference',
    rowHeader: true,
    nowrap: true,
    cell: (shipment) => (
      <>
        <Link to={`/admin/orders/${shipment.orderId}`} className={TEXT_LINK}>
          <Reference>{shipment.orderNumber}</Reference>
        </Link>
        {shipment.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'state',
    header: 'State',
    nowrap: true,
    cell: (shipment) => <ShipmentStatePill state={shipment.state} />,
  },
  {
    key: 'recipient',
    header: 'Recipient',
    cell: (shipment) => <span className="wrap-anywhere">{shipment.recipient}</span>,
  },
  {
    key: 'place',
    header: 'City and PIN code',
    cell: (shipment) => (
      <>
        <span className="wrap-anywhere">{shipment.city}</span>{' '}
        <span className="font-mono whitespace-nowrap">{shipment.pinCode}</span>
      </>
    ),
  },
  {
    key: 'method',
    header: 'Delivery method',
    cell: (shipment) => shipment.deliveryMethod,
  },
  {
    key: 'carrier',
    header: 'Carrier and its reference',
    cell: (shipment) =>
      shipment.carrier === null ? (
        <span className="text-ink-muted">Not handed over</span>
      ) : (
        <>
          <span className="wrap-anywhere">{shipment.carrier}</span>
          <span className="block">
            {shipment.trackingRef === null ? (
              <span className="text-ink-muted">No reference recorded</span>
            ) : (
              <Reference>{shipment.trackingRef}</Reference>
            )}
          </span>
        </>
      ),
  },
  {
    key: 'began',
    header: 'Packing began',
    nowrap: true,
    cell: (shipment) => formatDateTimeIST(shipment.createdAt),
  },
  { key: 'sent', header: 'Sent', nowrap: true, cell: (shipment) => moment(shipment.shippedAt) },
  {
    key: 'delivered',
    header: 'Delivered',
    nowrap: true,
    cell: (shipment) => moment(shipment.deliveredAt),
  },
];

export default function AdminShipments({ loaderData }: Route.ComponentProps) {
  const { shipments, chosen } = loaderData;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          One shipment for each order that is being packed, has been sent or was delivered, the ones
          that began to be packed first at the top. A shipment is moved on from its order's page:
          open the order to hand it to the carrier or to mark it as delivered.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks
          label="Filter by state"
          items={[
            { to: shipmentListHref(null), label: 'All', current: chosen.state === null },
            ...SHIPMENT_STATES.map((state) => ({
              to: shipmentListHref(state),
              label: SHIPMENT_STATE_LABELS[state],
              current: chosen.state === state,
            })),
          ]}
        />
      </div>

      <div className="mt-6 space-y-6">
        {shipments.status !== 'ok' ? (
          <ErrorState
            title="The shipments could not be loaded"
            reference={shipments.status === 'unavailable' ? shipments.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : shipments.data.items.length === 0 ? (
          <EmptyList
            total={shipments.data.total}
            filtered={chosen.state !== null}
            firstPage={shipmentListHref(chosen.state)}
            everything={shipmentListHref(null)}
            noMatch="No shipment is in this state"
            showAll="Show every shipment"
            nothing="There are no shipments yet"
          >
            <p>A shipment begins when somebody starts to pack an order that has been paid for.</p>
          </EmptyList>
        ) : (
          <>
            <DataTable
              caption={`${shipments.data.total} ${shipments.data.total === 1 ? 'shipment' : 'shipments'}${
                chosen.state === null ? '' : `: ${SHIPMENT_STATE_LABELS[chosen.state]}`
              }`}
              columns={COLUMNS}
              rows={shipments.data.items}
              rowKey={(shipment) => shipment.orderId}
            />
            <Pagination
              label="Shipments"
              page={shipments.data.page}
              pageCount={pageCountOf(shipments.data)}
              hrefFor={(page) => shipmentListHref(chosen.state, page)}
            />
          </>
        )}
        <p className="max-w-prose text-sm text-ink-muted">
          The store states no delivery time to a buyer: this list says only what has happened to
          each shipment.
        </p>
      </div>
    </>
  );
}
