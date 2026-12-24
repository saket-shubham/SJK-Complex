import {
  adminBusinessPageSchema,
  BUSINESS_STATUS_LABELS,
  BUSINESS_STATUSES,
  BUSINESS_TYPE_LABELS,
  type AdminBusiness,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { BusinessStatusPill } from '~/components/account/business-status';
import { ListSearch } from '~/components/admin/lists';
import { EmptyList } from '~/components/admin/orders';
import { FilterLinks } from '~/components/admin/stock';
import { TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet } from '~/lib/api.server';
import { formatDateIST } from '~/lib/format';
import { pageCountOf } from '~/lib/order-lists';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import {
  isNarrowed,
  listAddress,
  listApiQuery,
  listCaption,
  matching,
  readBusinessListState,
  type BusinessListState,
} from '~/lib/staff-lists';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-businesses';

const TITLE = 'Businesses';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_sales');

  // A filter, a search or a page number that makes no sense is ignored, not an error.
  const chosen = readBusinessListState(new URL(request.url).searchParams);
  const { page, ...choices } = chosen;
  const businesses = await apiGet(
    server,
    `/admin/businesses?${listApiQuery(choices, page)}`,
    adminBusinessPageSchema,
  );
  return data({ businesses, chosen }, { status: businesses.status === 'ok' ? 200 : 503 });
}

const COLUMNS: readonly Column<AdminBusiness>[] = [
  {
    key: 'name',
    header: 'Business',
    rowHeader: true,
    cell: (business) => (
      <Link to={`/admin/businesses/${business.id}`} className={TEXT_LINK}>
        {business.legalName}
      </Link>
    ),
  },
  { key: 'type', header: 'Kind', cell: (business) => BUSINESS_TYPE_LABELS[business.businessType] },
  {
    key: 'gstin',
    header: 'GSTIN',
    nowrap: true,
    cell: (business) =>
      business.gstin === null ? (
        <span className="text-ink-muted">None given</span>
      ) : (
        <span className="font-mono">{business.gstin}</span>
      ),
  },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (business) => <BusinessStatusPill status={business.status} />,
  },
  {
    key: 'sent',
    header: 'Sent',
    nowrap: true,
    cell: (business) => formatDateIST(business.submittedAt),
  },
  {
    key: 'members',
    header: 'Members',
    align: 'right',
    cell: (business) => business.members.length,
  },
];

function hrefFor({ status, q, page }: Partial<BusinessListState> = {}): string {
  return listAddress('/admin/businesses', { status, q }, page);
}

export default function AdminBusinesses({ loaderData }: Route.ComponentProps) {
  const { businesses, chosen } = loaderData;
  const { status, q } = chosen;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Business account applications and verified companies. Open one to decide on it or to
          manage who buys for it.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks
          label="Filter by status"
          items={[
            { to: hrefFor({ q }), label: 'All', current: status === null },
            ...BUSINESS_STATUSES.map((value) => ({
              to: hrefFor({ status: value, q }),
              label: BUSINESS_STATUS_LABELS[value],
              current: status === value,
            })),
          ]}
        />
      </div>

      <ListSearch
        label="Find by name or GSTIN"
        hint="Part of the legal or trading name, or a whole GSTIN."
        q={q}
        maxLength={160}
        current={hrefFor(chosen)}
        keep={{ status }}
      />

      <div className="mt-6 space-y-6">
        {businesses.status !== 'ok' ? (
          <ErrorState
            title="The businesses could not be loaded"
            reference={businesses.status === 'unavailable' ? businesses.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : businesses.data.items.length === 0 ? (
          <EmptyList
            total={businesses.data.total}
            filtered={isNarrowed({ status, q })}
            firstPage={hrefFor({ status, q })}
            everything={hrefFor()}
            noMatch="No business matches"
            showAll="Show every business"
            nothing="No business has applied yet"
          >
            <p>An application appears here as soon as a customer sends one.</p>
          </EmptyList>
        ) : (
          <>
            <DataTable
              caption={listCaption(
                businesses.data.total,
                ['business', 'businesses'],
                [status === null ? null : BUSINESS_STATUS_LABELS[status], matching(q)],
              )}
              columns={COLUMNS}
              rows={businesses.data.items}
              rowKey={(business) => business.id}
            />
            <Pagination
              label="Businesses"
              page={businesses.data.page}
              pageCount={pageCountOf(businesses.data)}
              hrefFor={(page) => hrefFor({ ...chosen, page })}
            />
          </>
        )}
      </div>
    </>
  );
}
