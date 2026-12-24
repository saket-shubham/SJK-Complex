// Every address the site answers, in one table.
//
// `routes.ts` builds the router from it, the "Planned" page reads its own entry from it, and
// tests use it to prove that no link in the navigation points at nothing. It is loaded while
// the router is being configured, so it must stay plain data: no JSX and no imports.
//
// Addresses that are deliberately absent: /seller/*, /admin/sellers and /admin/moderation.
// The marketplace is not part of this product (docs/adr/0010-marketplace-boundaries.md), so
// they get the ordinary "Page not found" page.

/** Pages built so far, as React Router path patterns without the leading slash. */
export const BUILT_PATHS = [
  '',
  'categories',
  'c/:category',
  'search',
  'p/:slug',
  // Products side by side (Phase 11)
  'compare',
  'solutions/:segment',
  // Brands and collections (Phase 11)
  'brands',
  'brands/:slug',
  'collections',
  'collections/:slug',
  'help',
  'contact',
  'policy/:slug',
  'status',
  'design-system',
  'wishlist',
  // Cart and checkout (Phase 7)
  'cart',
  'checkout',
  'checkout/order/:id',
  // Paying for an order (Phase 8)
  'sandbox/payment/:ref',
  'checkout/payment-result',
  'order-confirmation/:id',
  'robots.txt',
  'sitemap.xml',
  // Signing in and the emailed links (Phase 3)
  'login',
  'login/code',
  'logout',
  'register',
  'verify-email',
  'forgot-password',
  'reset-password',
  'business/apply',
  // Buying as a business, and asking for a quotation (Phase 9)
  'business',
  'bulk-quote',
  // A customer's own pages
  'account',
  'account/profile',
  'account/addresses',
  'account/addresses/new',
  'account/addresses/:id',
  'account/business',
  // A customer's orders and returns (Phase 8)
  'account/orders',
  'account/orders/:id',
  'account/orders/:id/summary',
  'account/returns',
  'account/returns/new',
  // A customer's quotations (Phase 9)
  'account/quotes',
  'account/quotes/:id',
  'account/quotes/:id/revisions/:revisionNo',
  // What a customer keeps for later (Phase 11)
  'account/wishlist',
  'account/purchase-lists',
  'account/purchase-lists/:id',
  // The staff back office
  'admin',
  'admin/customers',
  'admin/customers/:id',
  'admin/businesses',
  'admin/businesses/:id',
  'admin/settings',
  'admin/audit',
  // Reports as files (Phase 10)
  'admin/reports',
  'admin/reports/:report/file.csv',
  // The catalogue, as staff manage it (Phase 4)
  'admin/catalogue',
  'admin/catalogue/new',
  'admin/catalogue/import',
  'admin/catalogue/import/:id',
  'admin/catalogue/import/:id/rejected.csv',
  'admin/catalogue/:id',
  'admin/catalogue/:id/variants/new',
  'admin/catalogue/:id/variants/:variantId',
  'admin/categories',
  'admin/categories/:id',
  'admin/brands',
  'admin/collections',
  'admin/collections/:id',
  'admin/inventory',
  'admin/inventory/untracked',
  'admin/inventory/warehouses',
  'admin/inventory/:id',
  'admin/suppliers',
  'admin/suppliers/:id',
  'admin/delivery',
  'admin/delivery/methods',
  'admin/delivery/methods/:id',
  // Orders, shipments and returns, as staff handle them (Phase 8)
  'admin/orders',
  'admin/orders/:id',
  'admin/shipments',
  'admin/returns',
  'admin/returns/:id',
  // Quotations, as staff answer them (Phase 9)
  'admin/quotes',
  'admin/quotes/:id',
] as const;

/** store: public pages. account: a customer's own pages. admin: the staff back office. */
export type Area = 'store' | 'account' | 'admin';

export interface PlannedRoute {
  /** Route id. The "Planned" page finds its entry by this. */
  id: string;
  /** React Router path pattern, without the leading slash. */
  path: string;
  title: string;
  /** The phase of docs/PROJECT_PLAN.md that builds the page. */
  phase: number;
  area: Area;
  /** What the page is for, in a sentence or two. */
  summary: string;
  /** What a visitor will be able to do there. */
  points: readonly string[];
  /** Requirement the page serves, as numbered in the specification. */
  requirement?: string;
  /** Staff pages only: the roles that will be allowed in. */
  roles?: string;
}

/**
 * Pages that are designed but not built. Each one answers with a page that says so and names
 * the phase, instead of a dead link or an empty screen.
 */
export const PLANNED_ROUTES: readonly PlannedRoute[] = [
  // --- Public store -----------------------------------------------------------------------

  // --- A customer's own pages -------------------------------------------------------------

  // --- Staff back office ------------------------------------------------------------------
];

/**
 * A planned page's name for the browser tab. Staff pages say that they are the back office:
 * the store and the back office both have "Orders", "Returns", "Quotes" and "Brands", and two
 * tabs with one name cannot be told apart.
 */
export function tabTitle(route: PlannedRoute): string {
  return route.area === 'admin' ? `${route.title} | Back office` : route.title;
}

/** Every path pattern the router knows, built and planned. */
export const ALL_PATHS: readonly string[] = [
  ...BUILT_PATHS,
  ...PLANNED_ROUTES.map((route) => route.path),
];
