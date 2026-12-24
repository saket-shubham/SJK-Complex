// Server only: the reports a member of staff may take away as files, as the API offers them.
import {
  exportAnswerSchema,
  exportListSchema,
  type ExportAnswer,
  type ExportList,
  type ExportOffer,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import type { ApiResult } from './api-result';
import { apiGet } from './api.server';
import { reportApiPath, reportProblems, type ReportFilters } from './reports';

/** The reports the caller's roles may take, and how many rows a file may hold. */
export function getReportList(server: ServerContext): Promise<ApiResult<ExportList>> {
  return apiGet(server, '/admin/exports', exportListSchema);
}

/** What asking for a report came to: what is wrong with the boxes, or the API's answer. */
export type ReportOutcome =
  | { status: 'refused'; problems: Record<string, string> }
  | { status: 'answered'; answer: ApiResult<ExportAnswer> };

async function ask(
  server: ServerContext,
  offer: ExportOffer,
  filters: ReportFilters,
  check: boolean,
): Promise<ReportOutcome> {
  const problems = reportProblems(offer, filters);
  if (Object.keys(problems).length > 0) return { status: 'refused', problems };
  const path = reportApiPath(offer, filters, check);
  return { status: 'answered', answer: await apiGet(server, path, exportAnswerSchema) };
}

/** Counts the rows a file would have. Makes no file and writes nothing to the audit log. */
export function countReport(
  server: ServerContext,
  offer: ExportOffer,
  filters: ReportFilters,
): Promise<ReportOutcome> {
  return ask(server, offer, filters, true);
}

/** Asks for the file itself, which the API records in the audit log. */
export function makeReport(
  server: ServerContext,
  offer: ExportOffer,
  filters: ReportFilters,
): Promise<ReportOutcome> {
  return ask(server, offer, filters, false);
}
