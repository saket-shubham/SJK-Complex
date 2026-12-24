import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_FIGURES,
  DASHBOARD_FIGURE_KEYS,
  EXPORT_REPORTS,
  EXPORT_REPORT_INFO,
  REPORT_PAGE_ROLES,
  addSupportNoteRequestSchema,
  adminCustomerListQuerySchema,
  adminCustomerSchema,
  dashboardFigureRoles,
  dashboardSchema,
  exportAnswerSchema,
  exportQuerySchema,
  exportReportPath,
  exportReportRoles,
  exportTooManyRowsMessage,
  supportNoteSchema,
} from './backoffice.js';
import { STAFF_ROUTE_ROLES, isStaffRouteKey } from './staff-routes.js';

const AT = '2027-01-05T06:30:00.000Z';
const ID = '0193a5b0-0000-7000-8000-000000000001';

describe('the dashboard', () => {
  it('has, for every figure, words and the list that shows what it counts', () => {
    expect(Object.keys(DASHBOARD_FIGURES).sort()).toEqual([...DASHBOARD_FIGURE_KEYS].sort());
    for (const key of DASHBOARD_FIGURE_KEYS) {
      const figure = DASHBOARD_FIGURES[key];
      expect(figure.label.length, key).toBeGreaterThan(5);
      expect(figure.counts.endsWith('.'), key).toBe(true);
      expect(figure.href, key).toMatch(/^\/admin\/[a-z/]+(\?[a-z]+=[a-z_0-9]+)?$/);
      expect(isStaffRouteKey(figure.list), key).toBe(true);
      expect(figure.list.startsWith('GET '), key).toBe(true);
      expect(dashboardFigureRoles(key)).toEqual(STAFF_ROUTE_ROLES[figure.list]);
    }
    expect(new Set(Object.values(DASHBOARD_FIGURES).map((figure) => figure.href)).size).toBe(
      DASHBOARD_FIGURE_KEYS.length,
    );
  });

  it('counts records that wait for somebody, and no money, trend or comparison', () => {
    const words = Object.values(DASHBOARD_FIGURES)
      .map((figure) => `${figure.label} ${figure.counts}`)
      .join(' ');
    expect(words).not.toMatch(
      /revenue|turnover|sales\b|rupees|₹|average|trend|growth|yesterday|last week|this month|%/i,
    );
  });

  it('is a list of figures and the moment they were counted', () => {
    const parsed = dashboardSchema.parse({
      generatedAt: AT,
      figures: [
        {
          key: 'orders_to_pack',
          label: 'Orders to pack',
          counts: 'Orders that were paid for.',
          href: '/admin/orders?status=confirmed',
          count: 3,
          includesDemo: true,
          revenueMinor: 100,
        },
      ],
    });
    expect(parsed.figures[0]).not.toHaveProperty('revenueMinor');
    for (const bad of [
      { count: -1 },
      { count: 1.5 },
      { href: 'https://elsewhere.example/' },
      { key: 'revenue' },
    ]) {
      expect(
        dashboardSchema.safeParse({
          generatedAt: AT,
          figures: [{ ...parsed.figures[0], ...bad }],
        }).success,
        JSON.stringify(bad),
      ).toBe(false);
    }
  });
});

describe('customers', () => {
  it('are searched with at least two characters', () => {
    expect(adminCustomerListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(adminCustomerListQuerySchema.parse({ q: '  asha  ', page: '2' })).toMatchObject({
      q: 'asha',
      page: 2,
    });
    for (const bad of [
      { q: 'a' },
      { q: ' a ' },
      { status: 'closed' },
      { pageSize: '101' },
      { page: '0' },
    ]) {
      expect(adminCustomerListQuerySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('are shown without anything a staff page does not need', () => {
    const customer = adminCustomerSchema.parse({
      id: ID,
      fullName: 'Asha Rao',
      email: 'asha@test.example',
      emailVerified: true,
      status: 'active',
      createdAt: AT,
      staff: false,
      business: null,
      orders: null,
      returns: null,
      noteCount: 0,
      actions: { suspend: false, reinstate: false },
      // None of these is part of the shape, and none passes through it.
      phone: '9876543210',
      passwordHash: 'x',
      addresses: [{ line1: '12 Test Road' }],
      sessions: [{ id: ID }],
      mfaEnabled: true,
    });
    expect(Object.keys(customer).sort()).toEqual([
      'actions',
      'business',
      'createdAt',
      'email',
      'emailVerified',
      'fullName',
      'id',
      'noteCount',
      'orders',
      'returns',
      'staff',
      'status',
    ]);
  });
});

describe('support notes', () => {
  it('are a few words to two thousand characters, trimmed', () => {
    expect(addSupportNoteRequestSchema.parse({ body: '  Rang back.  ' })).toEqual({
      body: 'Rang back.',
    });
    for (const body of ['', '  ', 'ab', 'x'.repeat(2001), 7, null]) {
      expect(addSupportNoteRequestSchema.safeParse({ body }).success).toBe(false);
    }
    expect(addSupportNoteRequestSchema.safeParse({ body: 'x'.repeat(2000) }).success).toBe(true);
  });

  it('say who wrote them and when, and nothing else', () => {
    const note = supportNoteSchema.parse({
      id: ID,
      body: 'Rang back.',
      createdAt: AT,
      author: { id: ID, fullName: 'A Clerk', email: 'clerk@test.example' },
      customerId: ID,
    });
    expect(note).toEqual({
      id: ID,
      body: 'Rang back.',
      createdAt: AT,
      author: { id: ID, fullName: 'A Clerk' },
    });
  });
});

describe('reports', () => {
  it('have, each, a route of their own with roles, a filter and columns', () => {
    expect(Object.keys(EXPORT_REPORT_INFO).sort()).toEqual([...EXPORT_REPORTS].sort());
    for (const report of EXPORT_REPORTS) {
      const info = EXPORT_REPORT_INFO[report];
      expect(info.route).toBe(`GET ${exportReportPath(report)}`);
      expect(exportReportRoles(report)).toEqual(STAFF_ROUTE_ROLES[info.route]);
      expect(info.filter.options.length, report).toBeGreaterThan(1);
      expect(new Set(info.columns).size, report).toBe(info.columns.length);
      // Sample data is marked in every file, in its last column.
      expect(info.columns.at(-1), report).toBe('demo');
      for (const column of info.columns) expect(column, report).toMatch(/^[a-z][a-z_]*$/);
      // Money is written twice: rupees for a person, paise for a sum.
      for (const column of info.columns.filter((one) => one.endsWith('_inr'))) {
        expect(info.columns, report).toContain(column.replace(/_inr$/, '_paise'));
      }
    }
  });

  it('hold nothing that names a person', () => {
    for (const report of EXPORT_REPORTS) {
      for (const column of EXPORT_REPORT_INFO[report].columns) {
        expect(column, report).not.toMatch(
          /name$|^name|email|phone|street|line1|line2|address|buyer|customer|recipient|gstin|card|upi|bank/,
        );
      }
    }
  });

  it('are for the roles that read the lists, and never for support staff', () => {
    for (const report of EXPORT_REPORTS) {
      expect(exportReportRoles(report) as readonly string[], report).not.toContain('staff_support');
      expect(exportReportRoles(report), report).toContain('admin');
    }
    expect(exportReportRoles('audit')).toEqual(['admin']);
    expect(REPORT_PAGE_ROLES as readonly string[]).not.toContain('staff_support');
    expect(REPORT_PAGE_ROLES as readonly string[]).not.toContain('staff_catalogue');
    expect([...REPORT_PAGE_ROLES].sort()).toEqual(
      ['admin', 'staff_inventory', 'staff_orders', 'staff_sales'].sort(),
    );
  });

  it('take two days in order, a status and a wish only to count', () => {
    expect(exportQuerySchema.parse({})).toEqual({});
    expect(
      exportQuerySchema.parse({
        from: '2027-01-01',
        to: '2027-01-31',
        status: ' delivered ',
        check: '1',
      }),
    ).toEqual({ from: '2027-01-01', to: '2027-01-31', status: 'delivered', check: '1' });
    expect(exportQuerySchema.safeParse({ from: '2027-01-01', to: '2027-01-01' }).success).toBe(
      true,
    );

    const backwards = exportQuerySchema.safeParse({ from: '2027-02-02', to: '2027-02-01' });
    expect(backwards.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['to']);
    for (const bad of [
      { from: '2027-02-30' },
      { to: 'yesterday' },
      { check: '0' },
      { check: 'true' },
      { status: '' },
    ]) {
      expect(exportQuerySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('answer with a file, a count or a refusal in plain words', () => {
    const file = {
      status: 'ready',
      report: 'orders',
      fileName: 'orders-2027-01-01-to-2027-01-31.csv',
      content: 'order_number\r\n',
      rowCount: 0,
      rowLimit: 5000,
      includesDemo: false,
      generatedAt: AT,
    };
    expect(exportAnswerSchema.parse(file).status).toBe('ready');
    expect(
      exportAnswerSchema.parse({
        status: 'counted',
        report: 'stock',
        rowCount: 12,
        rowLimit: 5000,
      }),
    ).toEqual({ status: 'counted', report: 'stock', rowCount: 12, rowLimit: 5000 });
    // A refusal carries no part of a file.
    const refused = exportAnswerSchema.parse({
      status: 'too_many_rows',
      report: 'orders',
      rowCount: 5001,
      rowLimit: 5000,
      message: exportTooManyRowsMessage(5001, 5000),
      content: 'order_number\r\n',
    });
    expect(refused).not.toHaveProperty('content');
    expect(exportTooManyRowsMessage(5001, 5000)).toBe(
      'This would be 5001 rows, and a file holds at most 5000. Choose fewer days or one status, and try again.',
    );
    expect(exportAnswerSchema.safeParse({ ...file, status: 'partial' }).success).toBe(false);
    expect(exportAnswerSchema.safeParse({ ...file, report: 'customers' }).success).toBe(false);
  });
});
