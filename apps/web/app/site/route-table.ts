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
  'solutions/:segment',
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
  // The staff back office
  'admin/businesses',
  'admin/businesses/:id',
  'admin/settings',
  'admin/audit',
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
  {
    id: 'bulk-quote',
    path: 'bulk-quote',
    title: 'Request a bulk quote',
    phase: 9,
    area: 'store',
    requirement: 'FR-17',
    summary:
      'For larger orders you will send one list of what you need and receive a quotation to review, instead of buying item by item.',
    points: [
      'List items from the catalogue, or describe items you cannot find.',
      'Give a quantity for each item and the PIN code for delivery.',
      'Follow the request in your account and accept or decline the quotation there.',
    ],
  },
  {
    id: 'business',
    path: 'business',
    title: 'Business purchasing',
    phase: 9,
    area: 'store',
    requirement: 'FR-16',
    summary:
      'An overview of buying as a company: how a business account is verified, what it changes, and how quotations work.',
    points: [
      'See what a verified business account offers.',
      'Start a business account application.',
      'Start a bulk quote request.',
    ],
  },
  {
    id: 'brands',
    path: 'brands',
    title: 'Brands',
    phase: 11,
    area: 'store',
    requirement: 'FR-01',
    summary: 'A list of the approved brands whose products are in the catalogue.',
    points: ['Browse the catalogue brand by brand.'],
  },
  {
    id: 'brand',
    path: 'brands/:slug',
    title: 'Brand',
    phase: 11,
    area: 'store',
    requirement: 'FR-01',
    summary: 'The products of one brand, with the same filters as a category page.',
    points: ['See every product of the brand that is on sale.'],
  },
  {
    id: 'compare',
    path: 'compare',
    title: 'Compare products',
    phase: 11,
    area: 'store',
    requirement: 'FR-08',
    summary:
      'A side-by-side table of the products you choose, lined up specification by specification.',
    points: [
      'Compare size, material, finish and pack quantity.',
      'See a blank, not a guess, where a specification is unknown.',
    ],
  },

  // --- A customer's own pages -------------------------------------------------------------
  {
    id: 'account-quotes',
    path: 'account/quotes',
    title: 'Quotes',
    phase: 9,
    area: 'account',
    requirement: 'FR-17',
    summary: 'Your bulk quote requests and the quotations sent in reply.',
    points: ['See which requests are waiting, quoted, accepted or expired.'],
  },
  {
    id: 'account-quote',
    path: 'account/quotes/:id',
    title: 'Quote details',
    phase: 9,
    area: 'account',
    requirement: 'FR-19',
    summary:
      'One quotation: its items and prices, how long it is valid for, and the order it became.',
    points: [
      'Review the current version of the quotation.',
      'Accept or decline it while it is valid.',
    ],
  },
  {
    id: 'account-wishlist',
    path: 'account/wishlist',
    title: 'Wishlist',
    phase: 11,
    area: 'account',
    requirement: 'FR-08',
    summary: 'Products you have saved to look at again.',
    points: ['Save a product from its page.', 'Move a saved product to the cart.'],
  },
  {
    id: 'account-purchase-lists',
    path: 'account/purchase-lists',
    title: 'Purchase lists',
    phase: 11,
    area: 'account',
    requirement: 'FR-20',
    summary: 'Named lists of items you buy regularly, for ordering again in a few steps.',
    points: [
      'Build a list for a project or a regular order.',
      'Order from a list at the current prices. Nothing is ever charged automatically.',
    ],
  },

  // --- Staff back office ------------------------------------------------------------------
  {
    id: 'admin',
    path: 'admin',
    title: 'Dashboard',
    phase: 10,
    area: 'admin',
    requirement: 'FR-22',
    roles: 'Any member of staff',
    summary: 'Orders, stock, quotes and exceptions that need attention today.',
    points: [
      'See counts taken from the database, never estimates.',
      'Open the queue behind each count.',
    ],
  },
  {
    id: 'admin-quotes',
    path: 'admin/quotes',
    title: 'Quotes',
    phase: 9,
    area: 'admin',
    requirement: 'FR-18',
    roles: 'Sales staff, administrators',
    summary: 'Bulk quote requests waiting for a quotation, and quotations already sent.',
    points: [
      'Price a request and publish the quotation with a validity date.',
      'Revise a quotation; earlier versions are kept.',
    ],
  },
  {
    id: 'admin-customers',
    path: 'admin/customers',
    title: 'Customers',
    phase: 10,
    area: 'admin',
    requirement: 'FR-22',
    roles: 'Order staff, support staff, administrators',
    summary:
      'Look up a customer to help with an order. Only the details needed for that are shown.',
    points: ['Find a customer by name, email address or order reference.'],
  },
  {
    id: 'admin-reports',
    path: 'admin/reports',
    title: 'Reports',
    phase: 10,
    area: 'admin',
    requirement: 'FR-23',
    roles: 'Each role, for its own area',
    summary: 'Exports of orders, stock and quotations.',
    points: ['Download a report for your own area of work.'],
  },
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
