// The reports page: what a member of staff asked for, read from the address, and the address
// of the page and of a file for it.
import {
  exportQuerySchema,
  exportReportSchema,
  type ExportOffer,
  type ExportReport,
} from '@app/contracts';
import { fieldErrorsOf } from './form-state';
import { listAddress } from './staff-lists';

/** The boxes of a report's form as they were filled in. An empty box is a box not used. */
export interface ReportFilters {
  from: string;
  to: string;
  status: string;
}

export const NO_FILTERS: ReportFilters = { from: '', to: '', status: '' };

/** What is asked for: which report, and how its boxes were filled in. */
export interface ReportRequest {
  report: ExportReport;
  filters: ReportFilters;
}

/** The report the address names, or `null` when it names none that exists. */
export function readReportRequest(params: URLSearchParams): ReportRequest | null {
  const report = exportReportSchema.safeParse(params.get('report'));
  return report.success ? { report: report.data, filters: readReportFilters(params) } : null;
}

/**
 * The filters in the address as they were typed. Unlike the filter of a list, one that makes
 * no sense is not dropped: a file that is not what was asked for must not be handed over
 * without a word. The lengths only keep nonsense out of the page.
 */
export function readReportFilters(params: URLSearchParams): ReportFilters {
  const read = (name: string) => (params.get(name) ?? '').trim().slice(0, 60);
  return { from: read('from'), to: read('to'), status: read('status') };
}

/** What is wrong with the filters of a report, by box. Empty when nothing is. */
export function reportProblems(offer: ExportOffer, filters: ReportFilters): Record<string, string> {
  const parsed = exportQuerySchema.safeParse(usedFilters(offer, filters));
  const problems = parsed.success ? {} : fieldErrorsOf(parsed.error);
  const known = offer.filter.options.some((option) => option.value === filters.status);
  if (filters.status !== '' && !known) problems.status = 'Choose one of the list';
  return problems;
}

/** The boxes that were filled in and that the report has. */
function usedFilters(offer: ExportOffer, filters: ReportFilters) {
  const dates = offer.dateOf !== null;
  return {
    from: dates && filters.from !== '' ? filters.from : undefined,
    to: dates && filters.to !== '' ? filters.to : undefined,
    status: filters.status === '' ? undefined : filters.status,
  };
}

/** The API path of a report. With `check` it only counts the rows, and nothing is recorded. */
export function reportApiPath(offer: ExportOffer, filters: ReportFilters, check: boolean): string {
  return listAddress(offer.path, { ...usedFilters(offer, filters), check: check ? '1' : null });
}

/** The page, with this report's form filled in and its rows counted. */
export function reportPageHref({ report, filters }: ReportRequest): string {
  return `${listAddress('/admin/reports', { report, ...filters })}#${report}`;
}

/** The file of a report. Opening it makes the file and writes an entry in the audit log. */
export function reportFileHref({ report, filters }: ReportRequest): string {
  return listAddress(`/admin/reports/${report}/file.csv`, { ...filters });
}
