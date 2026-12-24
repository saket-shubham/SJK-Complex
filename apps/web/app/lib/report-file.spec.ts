// @vitest-environment node
import { EXPORT_REPORT_INFO, exportReportPath } from '@app/contracts';
import { RouterContextProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loader } from '~/routes/admin-report-file';
import { serverContext } from '~/server-context';
import { testServer } from '~/test/server-context';

// The address of a report's file is a GET, and taking a file writes an entry in the audit
// log. So a request that another site caused must make no file.

type LoaderArgs = Parameters<typeof loader>[0];

const SESSION = {
  authenticated: true,
  mfaPending: false,
  csrfToken: 'form-token-form-token',
  user: {
    id: '0193e7a0-0000-7000-8000-0000000000aa',
    email: 'admin@example.com',
    fullName: 'Example Admin',
    phone: null,
    emailVerified: true,
    mfaEnabled: true,
    isStaff: true,
    roles: ['admin'],
    mfaEnrolmentRequired: false,
    createdAt: '2026-12-01T00:00:00.000Z',
  },
};

const { label, contains, dateOf, filter, columns } = EXPORT_REPORT_INFO.orders;
const LIST = {
  rowLimit: 5000,
  reports: [
    {
      report: 'orders',
      label,
      contains,
      path: exportReportPath('orders'),
      dateOf,
      filter: { label: filter.label, options: [...filter.options] },
      columns: [...columns],
    },
  ],
};
const FILE = {
  status: 'ready',
  report: 'orders',
  fileName: 'orders-2026-12-23.csv',
  rowCount: 1,
  rowLimit: 5000,
  content: 'order,demo\r\nORD-1,no\r\n',
  includesDemo: false,
  generatedAt: '2026-12-23T06:00:00.000Z',
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

/** Asks for the orders report as a browser would, with what the browser says of the request. */
async function ask(fetchSite: string | undefined) {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const { pathname } = new URL(url);
      asked.push(pathname.replace(/^\/api\/v1/, ''));
      if (pathname.endsWith('/auth/session')) return Promise.resolve(json(SESSION));
      if (pathname.endsWith('/admin/exports')) return Promise.resolve(json(LIST));
      return Promise.resolve(json(FILE));
    }),
  );
  const { server } = testServer({}, { session: 'a-session' });
  server.browser.fetchSite = fetchSite;
  const context = new RouterContextProvider();
  context.set(serverContext, server);
  const request = new Request(
    'http://127.0.0.1:5173/admin/reports/orders/file.csv?from=2026-12-01&to=2026-12-23',
  );
  const args = { request, params: { report: 'orders' }, context } as unknown as LoaderArgs;
  try {
    const response = await loader(args);
    return { asked, status: response.status, location: null, body: await response.text() };
  } catch (thrown) {
    if (!(thrown instanceof Response)) throw thrown;
    return { asked, status: thrown.status, location: thrown.headers.get('Location'), body: '' };
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the file of a report', () => {
  it.each(['same-origin', 'none', undefined])(
    'is handed over to a request of the site itself (%s)',
    async (fetchSite) => {
      const answer = await ask(fetchSite);
      expect(answer.status).toBe(200);
      expect(answer.body).toContain('ORD-1');
      expect(answer.asked).toContain(exportReportPath('orders'));
    },
  );

  it('is not made for a request that another site caused: the reports page is shown instead', async () => {
    const answer = await ask('cross-site');
    expect(answer.status).toBe(302);
    expect(answer.location).toBe(
      '/admin/reports?report=orders&from=2026-12-01&to=2026-12-23#orders',
    );
    // Nothing was asked of the API beyond who is signed in: no file, so no audit entry.
    expect(answer.asked.filter((path) => path.startsWith('/admin'))).toEqual([]);
  });
});
