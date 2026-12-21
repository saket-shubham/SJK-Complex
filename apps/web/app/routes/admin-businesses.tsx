import {
  adminBusinessListQuerySchema,
  adminBusinessPageSchema,
  BUSINESS_STATUS_LABELS,
  BUSINESS_STATUSES,
  BUSINESS_TYPE_LABELS,
  type AdminBusiness,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { BusinessStatusPill } from '~/components/account/business-status';
import { TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet } from '~/lib/api.server';
import { formatDateIST } from '~/lib/format';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-businesses';

const TITLE = 'Businesses';
const PAGE_SIZE = 25;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_sales');

  // A filter or page number that makes no sense is ignored, not an error: the list is shown
  // from its start.
  const asked = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = adminBusinessListQuerySchema.safeParse(asked);
  const status = parsed.success ? parsed.data.status : undefined;
  const page = parsed.success ? parsed.data.page : 1;

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status !== undefined) query.set('status', status);
  const businesses = await apiGet(server, `/admin/businesses?${query}`, adminBusinessPageSchema);
  return data(
    { businesses, status: status ?? null },
    { status: businesses.status === 'ok' ? 200 : 503 },
  );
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

function hrefFor(status: string | null, page: number): string {
  const query = new URLSearchParams();
  if (status !== null) query.set('status', status);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? '/admin/businesses' : `/admin/businesses?${text}`;
}

export default function AdminBusinesses({ loaderData }: Route.ComponentProps) {
  const { businesses, status } = loaderData;
  const filters = [
    { value: null, label: 'All' },
    ...BUSINESS_STATUSES.map((value) => ({ value, label: BUSINESS_STATUS_LABELS[value] })),
  ];

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Business account applications and verified companies. Open one to decide on it or to
          manage who buys for it.
        </p>
      </PageHeader>

      <nav aria-label="Filter by status" className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const current = filter.value === status;
            return (
              <li key={filter.label}>
                <Link
                  to={hrefFor(filter.value, 1)}
                  aria-current={current ? 'page' : undefined}
                  className={`inline-flex min-h-11 items-center rounded-sm border px-3 font-semibold hover:bg-sunken ${
                    current ? 'border-ink bg-sunken' : 'border-border-strong bg-surface'
                  }`}
                >
                  {filter.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-6 space-y-6">
        {businesses.status !== 'ok' ? (
          <ErrorState
            title="The businesses could not be loaded"
            reference={businesses.status === 'unavailable' ? businesses.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${businesses.data.total} ${businesses.data.total === 1 ? 'business' : 'businesses'}${
                status === null ? '' : `: ${BUSINESS_STATUS_LABELS[status]}`
              }`}
              columns={COLUMNS}
              rows={businesses.data.items}
              rowKey={(business) => business.id}
              empty="No business matches this filter."
            />
            <Pagination
              label="Businesses"
              page={businesses.data.page}
              pageCount={Math.max(1, Math.ceil(businesses.data.total / businesses.data.pageSize))}
              hrefFor={(page) => hrefFor(status, page)}
            />
          </>
        )}
      </div>
    </>
  );
}
