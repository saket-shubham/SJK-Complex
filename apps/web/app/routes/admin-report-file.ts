import { exportReportSchema, REPORT_PAGE_ROLES } from '@app/contracts';
import { forbidden, goTo, unavailable } from '~/lib/answers';
import { notFound } from '~/lib/not-found';
import { readReportFilters, reportPageHref } from '~/lib/reports';
import { getReportList, makeReport } from '~/lib/reports.server';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/admin-report-file';

/**
 * A report as a file to save. The API makes it, with values that a spreadsheet could take for
 * a formula made harmless, and records who took it; this route only hands it over. When there
 * is no file to hand over (a day that makes no sense, too many rows) the browser is sent to
 * the reports page with the same choices, which says why.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...REPORT_PAGE_ROLES);
  const report = exportReportSchema.safeParse(params.report);
  if (!report.success) notFound();

  // Taking a file writes an entry in the audit log, and a link on another site can make a
  // signed-in browser ask for this address. Such a request gets the reports page, where
  // the member of staff chooses for themselves; nothing is made and nothing is recorded.
  if (server.browser.fetchSite === 'cross-site') {
    goTo(
      reportPageHref({
        report: report.data,
        filters: readReportFilters(new URL(request.url).searchParams),
      }),
    );
  }

  const list = await getReportList(server);
  if (list.status !== 'ok') unavailable(server.requestId);
  const offer = list.data.reports.find((candidate) => candidate.report === report.data);
  // It exists, and it is not for this reader's roles.
  if (offer === undefined) forbidden();

  const filters = readReportFilters(new URL(request.url).searchParams);
  const outcome = await makeReport(server, offer, filters);
  if (outcome.status === 'refused') goTo(reportPageHref({ report: report.data, filters }));
  if (outcome.answer.status !== 'ok') unavailable(server.requestId);
  const file = outcome.answer.data;
  if (file.status !== 'ready') goTo(reportPageHref({ report: report.data, filters }));

  // Only plain characters go into the header.
  const name = file.fileName.replace(/[^A-Za-z0-9.-]+/g, '-').slice(-80);
  // The mark at the start tells a spreadsheet that the text is UTF-8. The web server adds
  // `X-Content-Type-Options: nosniff` to every answer.
  return new Response(`\uFEFF${file.content}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name === '' ? 'report.csv' : name}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
