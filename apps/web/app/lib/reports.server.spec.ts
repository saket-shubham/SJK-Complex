// @vitest-environment node
import {
  EXPORT_REPORT_INFO,
  exportReportPath,
  type ExportOffer,
  type ExportReport,
} from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import { NO_FILTERS, readReportRequest, reportFileHref, reportPageHref } from './reports';
import { countReport, getReportList, makeReport } from './reports.server';

function offerOf(report: ExportReport): ExportOffer {
  const { label, contains, dateOf, filter, columns } = EXPORT_REPORT_INFO[report];
  return {
    report,
    label,
    contains,
    path: exportReportPath(report),
    dateOf,
    filter: { label: filter.label, options: [...filter.options] },
    columns: [...columns],
  };
}

/** Replaces `fetch`: every request gets `body`. Returns the paths that were asked for. */
function stubApi(body: unknown, status = 200) {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(new URL(url).pathname.replace(/^\/api\/v1/, '') + new URL(url).search);
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  );
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const COUNTED = { status: 'counted', report: 'orders', rowCount: 12, rowLimit: 5000 };

describe('readReportRequest', () => {
  const read = (query: string) => readReportRequest(new URLSearchParams(query));

  it('reads the report and its boxes as they were typed', () => {
    expect(read('report=orders&from=2026-12-01&to=nonsense&status=')).toEqual({
      report: 'orders',
      filters: { from: '2026-12-01', to: 'nonsense', status: '' },
    });
  });

  it('is nothing for an address that names no report', () => {
    expect(read('')).toBeNull();
    expect(read('report=passwords&from=2026-12-01')).toBeNull();
  });
});

describe('the addresses of a report', () => {
  it('carry the boxes that were filled in', () => {
    const request = {
      report: 'orders' as const,
      filters: { from: '2026-12-01', to: '', status: 'shipped' },
    };
    expect(reportPageHref(request)).toBe(
      '/admin/reports?report=orders&from=2026-12-01&status=shipped#orders',
    );
    expect(reportFileHref(request)).toBe(
      '/admin/reports/orders/file.csv?from=2026-12-01&status=shipped',
    );
  });
});

describe('asking for a report', () => {
  it('counts with "check", and makes the file without it', async () => {
    const asked = stubApi(COUNTED);
    const filters = { from: '2026-12-01', to: '2026-12-31', status: 'shipped' };
    expect(await countReport(testServer().server, offerOf('orders'), filters)).toEqual({
      status: 'answered',
      answer: { status: 'ok', data: COUNTED },
    });
    await makeReport(testServer().server, offerOf('orders'), filters);
    expect(asked).toEqual([
      '/admin/exports/orders?from=2026-12-01&to=2026-12-31&status=shipped&check=1',
      '/admin/exports/orders?from=2026-12-01&to=2026-12-31&status=shipped',
    ]);
  });

  it('asks nothing when a box makes no sense, and says which', async () => {
    const asked = stubApi(COUNTED);
    const { server } = testServer();
    const refused = async (filters: Partial<typeof NO_FILTERS>) => {
      const outcome = await countReport(server, offerOf('orders'), { ...NO_FILTERS, ...filters });
      return outcome.status === 'refused' ? outcome.problems : null;
    };
    expect(await refused({ from: '2026-02-30' })).toEqual({
      from: 'This is not a day of the calendar',
    });
    expect(await refused({ from: '2026-12-31', to: '2026-12-01' })).toEqual({
      to: 'The last day cannot be before the first',
    });
    expect(await refused({ status: 'low' })).toEqual({ status: 'Choose one of the list' });
    expect(asked).toEqual([]);
  });

  it('sends no days for a report of this moment', async () => {
    const asked = stubApi({ ...COUNTED, report: 'stock' });
    await countReport(testServer().server, offerOf('stock'), {
      from: '2026-12-01',
      to: 'x',
      status: 'low',
    });
    expect(asked).toEqual(['/admin/exports/stock?status=low&check=1']);
  });

  it('does not take a fault for an answer', async () => {
    stubApi({ message: 'no' }, 500);
    const { server } = testServer();
    expect((await getReportList(server)).status).toBe('unavailable');
    const outcome = await countReport(server, offerOf('orders'), NO_FILTERS);
    expect(outcome).toMatchObject({ status: 'answered', answer: { status: 'unavailable' } });
  });
});
