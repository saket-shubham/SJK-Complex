import {
  ORDER_READ_ROLES,
  SHIPMENT_EXCEPTION_REASON_LABELS,
  SHIPMENT_STATE_LABELS,
  SHIPMENT_STATES,
  type AdminShipment,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { ListSearch } from '~/components/admin/lists';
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
import { isNarrowed, listCaption, matching } from '~/lib/staff-lists';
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

/** One moment in a shipment's life, or that it has not come yet. */
function Moment({ label, at }: { label: string; at: string | null }) {
  return (
    <span className="block">
      <span className="text-ink-muted">{label}: </span>
      {at === null ? 'not yet' : formatDateTimeIST(at)}
    </span>
  );
}

// Five columns, so that the whole table is in sight at desktop width: the recipient stands
// with the place, and the three moments of a shipment under each other.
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
        {/* A sample product in the order, or a consignment the carrier simulator made up. */}
        {shipment.demo || shipment.simulated ? (
          <span className="mt-1 block">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'state',
    header: 'State',
    cell: (shipment) => (
      <>
        <ShipmentStatePill state={shipment.state} />
        {shipment.problem !== null ? (
          <span className="mt-1 block">{SHIPMENT_EXCEPTION_REASON_LABELS[shipment.problem]}</span>
        ) : null}
      </>
    ),
  },
  {
    key: 'recipient',
    header: 'Recipient',
    cell: (shipment) => (
      <>
        <span className="block wrap-break-word">{shipment.recipient}</span>
        <span className="text-ink-muted">
          <span className="wrap-break-word">{shipment.city}</span>{' '}
          <span className="font-mono whitespace-nowrap">{shipment.pinCode}</span>
        </span>
      </>
    ),
  },
  {
    key: 'carrier',
    header: 'Method and carrier',
    cell: (shipment) => (
      <>
        <span className="block">{shipment.deliveryMethod}</span>
        {shipment.carrier === null ? (
          <span className="text-ink-muted">Not handed over</span>
        ) : (
          <>
            <span className="block wrap-anywhere">{shipment.carrier}</span>
            {shipment.trackingRef === null ? (
              <span className="text-ink-muted">No reference recorded</span>
            ) : (
              <Reference>{shipment.trackingRef}</Reference>
            )}
          </>
        )}
      </>
    ),
  },
  {
    key: 'when',
    header: 'What has happened',
    nowrap: true,
    cell: (shipment) => (
      <>
        <Moment label="Packing began" at={shipment.createdAt} />
        <Moment label="Sent" at={shipment.shippedAt} />
        <Moment label="Delivered" at={shipment.deliveredAt} />
      </>
    ),
  },
];

export default function AdminShipments({ loaderData }: Route.ComponentProps) {
  const { shipments, chosen } = loaderData;
  const { state: open, q } = chosen;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          One shipment for each order that is being packed, has been sent or was delivered, the ones
          that began to be packed first at the top. A shipment is moved on from its order's page:
          open the order to hand it to the carrier, to record what the carrier reported or to decide
          about a delivery problem.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks
          label="Filter by state"
          items={[
            { to: shipmentListHref({ q }), label: 'All', current: open === null },
            // First, because it is the one that waits for a member of staff.
            {
              to: shipmentListHref({ state: 'exception', q }),
              label: 'Needs review',
              current: open === 'exception',
            },
            ...SHIPMENT_STATES.filter((state) => state !== 'exception').map((state) => ({
              to: shipmentListHref({ state, q }),
              label: SHIPMENT_STATE_LABELS[state],
              current: open === state,
            })),
          ]}
        />
      </div>

      <ListSearch
        label="Find by part of an order reference or of the carrier's reference"
        q={q}
        maxLength={80}
        current={shipmentListHref(chosen)}
        keep={{ state: open }}
      />
      <p className="mt-3 max-w-prose text-sm text-ink-muted">
        A shipment needs review when the carrier reported a problem with it: it is sent again, or
        its order is cancelled and refunded, from the order's page.
      </p>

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
            filtered={isNarrowed({ state: open, q })}
            firstPage={shipmentListHref({ state: open, q })}
            everything={shipmentListHref()}
            noMatch="No shipment matches"
            showAll="Show every shipment"
            nothing="There are no shipments yet"
          >
            <p>A shipment begins when somebody starts to pack an order that has been paid for.</p>
          </EmptyList>
        ) : (
          <>
            <DataTable
              caption={listCaption(
                shipments.data.total,
                ['shipment', 'shipments'],
                [open === null ? null : SHIPMENT_STATE_LABELS[open], matching(q)],
              )}
              columns={COLUMNS}
              rows={shipments.data.items}
              rowKey={(shipment) => shipment.orderId}
            />
            <Pagination
              label="Shipments"
              page={shipments.data.page}
              pageCount={pageCountOf(shipments.data)}
              hrefFor={(page) => shipmentListHref({ ...chosen, page })}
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
