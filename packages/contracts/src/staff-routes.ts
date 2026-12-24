import { STAFF_ROLES, type StaffRole } from './identity.js';
import { ORDER_READ_ROLES, ORDER_WRITE_ROLES, RETURN_DECIDE_ROLES } from './orders-admin.js';
import { QUOTE_READ_ROLES, QUOTE_WRITE_ROLES } from './quotes-admin.js';

// The staff role matrix (Phase 10): every route of the back office, and the roles that may
// call it.
//
// The API still says who may call a route where the route is written (`@RequireStaff`).
// This table says the same thing in one place, so that a person can read it, a page can ask
// it which links to offer, and a test can hold the two together: the test walks the running
// router, fails for a staff route that is missing here, signs in once for each role and
// calls every route directly. A new staff route is added to the route and to this table in
// the same change.
//
// A key is the method, a space and the path as the router knows it. `admin` is written out
// in every entry, although an administrator may do what every other role can do, so that a
// reader needs to know no rule to read a line.

/** Every member of staff, whatever their role. */
const ANY_STAFF = STAFF_ROLES;
const ADMIN = ['admin'] as const satisfies readonly StaffRole[];
const CATALOGUE = ['staff_catalogue', 'admin'] as const satisfies readonly StaffRole[];
const INVENTORY = ['staff_inventory', 'admin'] as const satisfies readonly StaffRole[];
const SALES = ['staff_sales', 'admin'] as const satisfies readonly StaffRole[];

/** Who may look a customer up and write a support note about one. */
export const CUSTOMER_READ_ROLES = [
  'staff_support',
  'staff_orders',
  'staff_sales',
  'admin',
] as const satisfies readonly StaffRole[];

/** Who may export orders, order lines, returns and refunds. Support staff export nothing. */
export const ORDER_EXPORT_ROLES = ['staff_orders', 'admin'] as const satisfies readonly StaffRole[];
/**
 * Who may export quotations: the staff who write them. Order and support staff read a
 * quotation on screen and take no file of them away.
 */
export const QUOTE_EXPORT_ROLES = ['staff_sales', 'admin'] as const satisfies readonly StaffRole[];
/** Who may export stock and its movements. */
export const STOCK_EXPORT_ROLES = [
  'staff_inventory',
  'admin',
] as const satisfies readonly StaffRole[];

export const STAFF_ROUTE_ROLES = {
  // The dashboard: every member of staff has one; the figures on it depend on the roles.
  'GET /admin/dashboard': ANY_STAFF,

  // Staff accounts and the audit log.
  'GET /admin/users': ADMIN,
  'GET /admin/users/lookup': ADMIN,
  'PUT /admin/users/:id/roles': ADMIN,
  'POST /admin/users/:id/mfa/reset': ADMIN,
  'GET /admin/audit': ADMIN,

  // Customers and support notes.
  'GET /admin/customers': CUSTOMER_READ_ROLES,
  'GET /admin/customers/:id': CUSTOMER_READ_ROLES,
  'GET /admin/customers/:id/notes': CUSTOMER_READ_ROLES,
  'POST /admin/customers/:id/notes': CUSTOMER_READ_ROLES,
  'POST /admin/customers/:id/suspend': ADMIN,
  'POST /admin/customers/:id/reinstate': ADMIN,

  // Business accounts.
  'GET /admin/businesses': SALES,
  'GET /admin/businesses/:id': SALES,
  'POST /admin/businesses/:id/review': SALES,
  'POST /admin/businesses/:id/members': SALES,
  'DELETE /admin/businesses/:id/members/:userId': SALES,

  // The catalogue.
  'GET /admin/catalogue/products': CATALOGUE,
  'POST /admin/catalogue/products': CATALOGUE,
  'GET /admin/catalogue/products/:id': CATALOGUE,
  'PATCH /admin/catalogue/products/:id': CATALOGUE,
  'DELETE /admin/catalogue/products/:id': CATALOGUE,
  'POST /admin/catalogue/products/:id/transition': CATALOGUE,
  'POST /admin/catalogue/products/:id/variants': CATALOGUE,
  'PATCH /admin/catalogue/variants/:id': CATALOGUE,
  'POST /admin/catalogue/variants/:id/price-tiers': CATALOGUE,
  'DELETE /admin/catalogue/price-tiers/:id': CATALOGUE,
  'POST /admin/catalogue/products/:id/media': CATALOGUE,
  'POST /admin/catalogue/media/:id/approve': CATALOGUE,
  'DELETE /admin/catalogue/media/:id': CATALOGUE,
  'GET /admin/catalogue/media/:id/file': CATALOGUE,
  'GET /admin/categories': CATALOGUE,
  'GET /admin/categories/:id': CATALOGUE,
  'POST /admin/categories': ADMIN,
  'PATCH /admin/categories/:id': CATALOGUE,
  'POST /admin/categories/:id/availability': ADMIN,
  'POST /admin/categories/:id/attributes': CATALOGUE,
  'PATCH /admin/category-attributes/:id': CATALOGUE,
  'DELETE /admin/category-attributes/:id': CATALOGUE,
  'GET /admin/brands': CATALOGUE,
  'POST /admin/brands': CATALOGUE,
  'PATCH /admin/brands/:id': CATALOGUE,
  'GET /admin/imports': CATALOGUE,
  'POST /admin/imports': CATALOGUE,
  'GET /admin/imports/:id': CATALOGUE,
  'POST /admin/imports/:id/commit': CATALOGUE,
  'GET /admin/imports/:id/rejected': CATALOGUE,

  // Stock, warehouses, suppliers and delivery.
  'GET /admin/warehouses': INVENTORY,
  'POST /admin/warehouses': INVENTORY,
  'PATCH /admin/warehouses/:id': INVENTORY,
  'GET /admin/inventory': INVENTORY,
  'GET /admin/inventory/untracked': INVENTORY,
  'GET /admin/inventory/reconciliation': INVENTORY,
  'GET /admin/inventory/:id': INVENTORY,
  'POST /admin/inventory': INVENTORY,
  'PATCH /admin/inventory/:id': INVENTORY,
  'POST /admin/inventory/:id/adjust': INVENTORY,
  'GET /admin/suppliers': INVENTORY,
  'GET /admin/suppliers/:id': INVENTORY,
  'POST /admin/suppliers': INVENTORY,
  'PATCH /admin/suppliers/:id': INVENTORY,
  'POST /admin/suppliers/:id/decision': ADMIN,
  'PUT /admin/suppliers/:id/items': INVENTORY,
  'DELETE /admin/supplier-items/:id': INVENTORY,
  'GET /admin/delivery/pincodes': INVENTORY,
  'POST /admin/delivery/pincodes': INVENTORY,
  'PATCH /admin/delivery/pincodes/:pincode': INVENTORY,
  'GET /admin/delivery/methods': INVENTORY,
  'GET /admin/delivery/methods/:id': INVENTORY,
  'POST /admin/delivery/methods': INVENTORY,
  'PATCH /admin/delivery/methods/:id': INVENTORY,
  'PUT /admin/delivery/methods/:id/rates': INVENTORY,
  'DELETE /admin/delivery/rates/:id': INVENTORY,

  // Orders, payments, shipments and returns.
  'GET /admin/orders': ORDER_READ_ROLES,
  'GET /admin/orders/:id': ORDER_READ_ROLES,
  'POST /admin/orders/:id/start-packing': ORDER_WRITE_ROLES,
  'POST /admin/orders/:id/ship': ORDER_WRITE_ROLES,
  'POST /admin/orders/:id/deliver': ORDER_WRITE_ROLES,
  'POST /admin/orders/:id/cancel': ORDER_WRITE_ROLES,
  'POST /admin/orders/:id/tracking': ORDER_WRITE_ROLES,
  'POST /admin/orders/:id/tracking/resolve': ORDER_WRITE_ROLES,
  'GET /admin/orders/:id/notes': ORDER_READ_ROLES,
  'POST /admin/orders/:id/notes': ORDER_READ_ROLES,
  'POST /admin/payments/:id/refund': ORDER_WRITE_ROLES,
  'GET /admin/shipments': ORDER_READ_ROLES,
  'GET /admin/returns': ORDER_READ_ROLES,
  'GET /admin/returns/:id': ORDER_READ_ROLES,
  'POST /admin/returns/:id/accept': RETURN_DECIDE_ROLES,
  'POST /admin/returns/:id/reject': RETURN_DECIDE_ROLES,
  'POST /admin/returns/:id/receive': ORDER_WRITE_ROLES,

  // Quotations (Phase 9).
  'GET /admin/quotes': QUOTE_READ_ROLES,
  'GET /admin/quotes/:id': QUOTE_READ_ROLES,
  'PUT /admin/quotes/:id/draft': QUOTE_WRITE_ROLES,
  'POST /admin/quotes/:id/publish': QUOTE_WRITE_ROLES,
  'POST /admin/quotes/:id/close': QUOTE_WRITE_ROLES,
  'POST /admin/quotes/:id/review-handled': QUOTE_WRITE_ROLES,

  // Collections of products (Phase 11). Showing one to the public is an administrator's step.
  'GET /admin/collections': CATALOGUE,
  'POST /admin/collections': CATALOGUE,
  'GET /admin/collections/:id': CATALOGUE,
  'PATCH /admin/collections/:id': CATALOGUE,
  'POST /admin/collections/:id/products': CATALOGUE,
  'DELETE /admin/collections/:id/products/:productId': CATALOGUE,
  'PUT /admin/collections/:id/order': CATALOGUE,
  'POST /admin/collections/:id/visibility': ADMIN,

  // Reports. Each export is a route of its own, so that each can have its own roles.
  'GET /admin/exports': ANY_STAFF,
  'GET /admin/exports/orders': ORDER_EXPORT_ROLES,
  'GET /admin/exports/order-lines': ORDER_EXPORT_ROLES,
  'GET /admin/exports/returns': ORDER_EXPORT_ROLES,
  'GET /admin/exports/refunds': ORDER_EXPORT_ROLES,
  'GET /admin/exports/stock': STOCK_EXPORT_ROLES,
  'GET /admin/exports/stock-movements': STOCK_EXPORT_ROLES,
  'GET /admin/exports/quotes': QUOTE_EXPORT_ROLES,
  'GET /admin/exports/audit': ADMIN,
} as const satisfies Record<string, readonly StaffRole[]>;

/** A staff route, written as the method, a space and the path. */
export type StaffRouteKey = keyof typeof STAFF_ROUTE_ROLES;

/** The roles that may call a staff route. */
export function staffRouteRoles(route: StaffRouteKey): readonly StaffRole[] {
  return STAFF_ROUTE_ROLES[route];
}

/**
 * Returns true when somebody who holds `roles` may call `route`. A page uses it to decide
 * which links and forms to offer; the API decides again when it is asked.
 */
export function mayCallStaffRoute(route: StaffRouteKey, roles: readonly string[]): boolean {
  const allowed: readonly string[] = STAFF_ROUTE_ROLES[route];
  return roles.some((role) => allowed.includes(role));
}

/** Returns true when `key` names a route of the table. */
export function isStaffRouteKey(key: string): key is StaffRouteKey {
  return Object.hasOwn(STAFF_ROUTE_ROLES, key);
}

/** The table as rows, in the order it is written. */
export const STAFF_ROUTES: readonly {
  key: StaffRouteKey;
  method: string;
  path: string;
  roles: readonly StaffRole[];
}[] = (Object.keys(STAFF_ROUTE_ROLES) as StaffRouteKey[]).map((key) => {
  const [method = '', path = ''] = key.split(' ');
  return { key, method, path, roles: STAFF_ROUTE_ROLES[key] };
});
