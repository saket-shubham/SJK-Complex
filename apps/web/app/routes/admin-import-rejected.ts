import { importRejectedReportSchema } from '@app/contracts';
import { unavailable } from '~/lib/answers';
import { apiGet } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { notFound } from '~/lib/not-found';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/admin-import-rejected';

/**
 * The rejected rows of an import as a file to save: the original columns, the row's number
 * and the reasons. The API makes the file, with values that a spreadsheet could take for a
 * formula made harmless; this route only hands it over as a download.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const report = await apiGet(
    server,
    `/admin/imports/${idOf(params.id)}/rejected`,
    importRejectedReportSchema,
  );
  if (report.status === 'not_found') notFound();
  if (report.status !== 'ok') unavailable(server.requestId);

  // The name came from an upload. Only plain characters go into the header.
  const name = report.data.fileName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80);
  // The mark at the start tells a spreadsheet that the text is UTF-8. The web server adds
  // `X-Content-Type-Options: nosniff` to every answer.
  return new Response(`\uFEFF${report.data.content}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name === '' ? 'rejected.csv' : name}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
