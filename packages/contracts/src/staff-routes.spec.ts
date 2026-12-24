import { describe, expect, it } from 'vitest';
import { STAFF_ROLES } from './identity.js';
import {
  CUSTOMER_READ_ROLES,
  ORDER_EXPORT_ROLES,
  QUOTE_EXPORT_ROLES,
  STAFF_ROUTES,
  STAFF_ROUTE_ROLES,
  STOCK_EXPORT_ROLES,
  isStaffRouteKey,
  mayCallStaffRoute,
  staffRouteRoles,
} from './staff-routes.js';

// That the table matches the running application is the work of
// `apps/api/test/staff-routes.int-spec.ts`. Here: that the table is well formed, and says
// what was decided.

describe('the staff role matrix', () => {
  it('writes every route as a method and a path under /admin', () => {
    expect(STAFF_ROUTES.length).toBeGreaterThan(100);
    for (const route of STAFF_ROUTES) {
      expect(route.key, route.key).toMatch(
        /^(GET|POST|PUT|PATCH|DELETE) \/admin\/[a-zA-Z0-9/:_-]+$/,
      );
      expect(`${route.method} ${route.path}`).toBe(route.key);
    }
    expect(new Set(STAFF_ROUTES.map((route) => route.key)).size).toBe(STAFF_ROUTES.length);
  });

  it('names real roles, an administrator on every line and a seller on none', () => {
    for (const route of STAFF_ROUTES) {
      expect(route.roles.length, route.key).toBeGreaterThan(0);
      expect(route.roles, route.key).toContain('admin');
      for (const role of route.roles) expect(STAFF_ROLES, route.key).toContain(role);
      expect(route.roles as readonly string[], route.key).not.toContain('seller');
      expect(new Set(route.roles).size, route.key).toBe(route.roles.length);
    }
  });

  it('answers a page that asks whether to offer a link', () => {
    expect(mayCallStaffRoute('GET /admin/orders', ['staff_support'])).toBe(true);
    expect(mayCallStaffRoute('POST /admin/orders/:id/ship', ['staff_support'])).toBe(false);
    expect(
      mayCallStaffRoute('POST /admin/orders/:id/ship', ['staff_support', 'staff_orders']),
    ).toBe(true);
    expect(mayCallStaffRoute('GET /admin/audit', ['staff_orders', 'staff_sales'])).toBe(false);
    expect(mayCallStaffRoute('GET /admin/audit', ['admin'])).toBe(true);
    // A customer, and a role that is not a role of staff.
    expect(mayCallStaffRoute('GET /admin/dashboard', [])).toBe(false);
    expect(mayCallStaffRoute('GET /admin/dashboard', ['seller'])).toBe(false);
    expect(mayCallStaffRoute('GET /admin/dashboard', ['staff_catalogue'])).toBe(true);
    expect(staffRouteRoles('GET /admin/dashboard')).toEqual(STAFF_ROLES);
  });

  it('knows its own keys', () => {
    expect(isStaffRouteKey('GET /admin/orders')).toBe(true);
    expect(isStaffRouteKey('GET /admin/nothing')).toBe(false);
    expect(isStaffRouteKey('get /admin/orders')).toBe(false);
    expect(isStaffRouteKey('toString')).toBe(false);
    expect(isStaffRouteKey('constructor')).toBe(false);
  });

  it('keeps changes that undo something, and decisions of the business, for the right people', () => {
    // Only an administrator.
    for (const key of [
      'PUT /admin/users/:id/roles',
      'POST /admin/customers/:id/suspend',
      'POST /admin/customers/:id/reinstate',
      'POST /admin/categories',
      'POST /admin/suppliers/:id/decision',
      'POST /admin/collections/:id/visibility',
      'GET /admin/audit',
      'GET /admin/exports/audit',
    ] as const) {
      expect(STAFF_ROUTE_ROLES[key], key).toEqual(['admin']);
    }
    // Money goes back through order staff, never through support or sales.
    expect(STAFF_ROUTE_ROLES['POST /admin/payments/:id/refund']).toEqual(['staff_orders', 'admin']);
    expect(STAFF_ROUTE_ROLES['POST /admin/orders/:id/tracking/resolve']).toEqual([
      'staff_orders',
      'admin',
    ]);
  });

  it('lets the people who help a customer look one up', () => {
    expect([...CUSTOMER_READ_ROLES].sort()).toEqual(
      ['admin', 'staff_orders', 'staff_sales', 'staff_support'].sort(),
    );
  });

  it('gives support staff no report to take away', () => {
    for (const roles of [ORDER_EXPORT_ROLES, STOCK_EXPORT_ROLES, QUOTE_EXPORT_ROLES]) {
      expect(roles as readonly string[]).not.toContain('staff_support');
      expect(roles).toContain('admin');
    }
    const exports = STAFF_ROUTES.filter((route) => route.path.startsWith('/admin/exports/'));
    expect(exports.length).toBeGreaterThanOrEqual(8);
    for (const route of exports) {
      expect(route.method).toBe('GET');
      expect(route.roles as readonly string[], route.key).not.toContain('staff_support');
    }
  });
});
