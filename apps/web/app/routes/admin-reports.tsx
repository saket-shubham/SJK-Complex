import { REPORT_PAGE_ROLES } from '@app/contracts';
import { data } from 'react-router';
import { ReportSection } from '~/components/admin/reports';
import { EmptyState, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { readReportRequest } from '~/lib/reports';
import { countReport, getReportList } from '~/lib/reports.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-reports';

const TITLE = 'Reports';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

/**
 * The reports the reader may take. When the address asks for one of them, its rows are
 * counted; no file is made by opening this page. A report the reader is not offered is
 * treated as none.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...REPORT_PAGE_ROLES);

  const list = await getReportList(server);
  const asked = readReportRequest(new URL(request.url).searchParams);
  const offer =
    list.status === 'ok'
      ? list.data.reports.find((candidate) => candidate.report === asked?.report)
      : undefined;
  if (asked === null || offer === undefined) {
    return data({ list, asked: null }, { status: list.status === 'ok' ? 200 : 503 });
  }
  const outcome = await countReport(server, offer, asked.filters);
  const failed = outcome.status === 'answered' && outcome.answer.status !== 'ok';
  return data({ list, asked: { ...asked, outcome } }, { status: failed ? 503 : 200 });
}

export default function AdminReports({ loaderData }: Route.ComponentProps) {
  const { list, asked } = loaderData;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          The store’s records as files for a spreadsheet. Count the rows first; the file is made
          when you download it, and each download is recorded in the audit log with your name.
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {list.status !== 'ok' ? (
          <ErrorState
            title="The reports could not be loaded"
            reference={list.status === 'unavailable' ? list.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : list.data.reports.length === 0 ? (
          <EmptyState title="There is no report for your role">
            <p>An administrator can give your account a role that may take reports.</p>
          </EmptyState>
        ) : (
          <>
            <ul className="max-w-prose list-disc space-y-1 pl-5 text-ink-muted">
              <li>Days are those of the UTC calendar: one begins at 05:30 IST.</li>
              <li>An amount is written twice: in rupees with two decimals, and in whole paise.</li>
              <li>A row that is sample data says “yes” in its “demo” column.</li>
            </ul>
            {list.data.reports.map((offer) => (
              <ReportSection
                key={offer.report}
                offer={offer}
                rowLimit={list.data.rowLimit}
                asked={asked !== null && asked.report === offer.report ? asked : null}
              />
            ))}
          </>
        )}
      </div>
    </>
  );
}
