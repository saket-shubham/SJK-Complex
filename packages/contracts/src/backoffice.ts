import { z } from 'zod';
import { AUDIT_ACTION_LABELS, AUDIT_ACTIONS } from './audit.js';
import { businessStatusSchema, membershipRoleSchema } from './business.js';
import { moneySchema } from './catalogue.js';
import { calendarDaySchema } from './dates.js';
import { ORDER_STATUS_LABELS, ORDER_STATUSES, orderStatusSchema } from './checkout.js';
import { RETURN_STATE_LABELS, RETURN_STATES, returnStateSchema } from './fulfilment.js';
import type { StaffRole } from './identity.js';
import { STOCK_MOVEMENT_REASON_LABELS, STOCK_MOVEMENT_REASONS } from './inventory.js';
import { REFUND_STATUS_LABELS, REFUND_STATUSES } from './payments.js';
import { QUOTE_STATUS_LABELS, QUOTE_STATUSES, quoteStatusSchema } from './quotes.js';
import { STAFF_ROUTE_ROLES, type StaffRouteKey } from './staff-routes.js';

// The back office (Phase 10): the staff dashboard, customers and support notes, and the
// reports that can be taken away as a file.
//
// Nothing here is a second source of truth. A dashboard figure is counted from the database
// when it is asked for, and leads to the list that shows exactly the records it counted. A
// customer page shows what the account, its orders and its returns already say. A report is
// the rows of the lists staff already read, in a file.

// --- The dashboard ------------------------------------------------------------------------

export const DASHBOARD_FIGURE_KEYS = [
  'orders_to_pack',
  'orders_packing',
  'orders_sent',
  'payments_to_review',
  'refunds_refused',
  'returns_to_decide',
  'shipments_to_review',
  'business_applications',
  'quotes_waiting',
  'quotes_changes_requested',
  'quotes_to_follow_up',
  'stock_low',
  'stock_out',
  'sizes_untracked',
  'products_draft',
  'products_in_review',
] as const;
export const dashboardFigureKeySchema = z.enum(DASHBOARD_FIGURE_KEYS);
export type DashboardFigureKey = z.infer<typeof dashboardFigureKeySchema>;

/**
 * What each figure is called, what it counts, the page of the site that lists exactly those
 * records, and the staff route behind that page. Whoever may call the route is shown the
 * figure, and nobody else is.
 *
 * None is a sum of money, a trend or a comparison with another day: each is a number of
 * records that wait for somebody.
 */
export const DASHBOARD_FIGURES: Record<
  DashboardFigureKey,
  { label: string; counts: string; href: string; list: StaffRouteKey }
> = {
  orders_to_pack: {
    label: 'Orders to pack',
    counts: 'Orders that were paid for and that nobody has begun to pack.',
    href: '/admin/orders?status=confirmed',
    list: 'GET /admin/orders',
  },
  orders_packing: {
    label: 'Orders being packed',
    counts: 'Orders that are being packed and have not been handed to a carrier.',
    href: '/admin/orders?status=processing',
    list: 'GET /admin/orders',
  },
  orders_sent: {
    label: 'Orders sent and not yet delivered',
    counts: 'Orders that were handed to a carrier and are not recorded as delivered.',
    href: '/admin/orders?status=shipped',
    list: 'GET /admin/orders',
  },
  payments_to_review: {
    label: 'Orders with a payment to review',
    counts: 'Orders for which money came in that could not be used, and waits for a decision.',
    href: '/admin/orders?attention=1',
    list: 'GET /admin/orders',
  },
  refunds_refused: {
    label: 'Orders with a refund the provider refused',
    counts: 'Orders with a refund that the payment provider refused and nothing has made good.',
    href: '/admin/orders?refund=failed',
    list: 'GET /admin/orders',
  },
  returns_to_decide: {
    label: 'Returns waiting for a decision',
    counts: 'Returns that a buyer asked for and that nobody has accepted or refused.',
    href: '/admin/returns?state=requested',
    list: 'GET /admin/returns',
  },
  shipments_to_review: {
    label: 'Shipments with a delivery problem',
    counts: 'Shipments the carrier reported a problem with, waiting to be sent again or given up.',
    href: '/admin/shipments?state=exception',
    list: 'GET /admin/shipments',
  },
  business_applications: {
    label: 'Business applications waiting',
    counts: 'Business accounts that applied and that nobody has approved or rejected.',
    href: '/admin/businesses?status=submitted',
    list: 'GET /admin/businesses',
  },
  quotes_waiting: {
    label: 'Quotation requests waiting',
    counts: 'Requests for a quotation that the store has not answered with one yet.',
    href: '/admin/quotes?status=submitted',
    list: 'GET /admin/quotes',
  },
  quotes_changes_requested: {
    label: 'Quotations with changes asked for',
    counts: 'Quotations whose buyer asked for changes and waits for a new revision.',
    href: '/admin/quotes?status=changes_requested',
    list: 'GET /admin/quotes',
  },
  quotes_to_follow_up: {
    label: 'Accepted quotations to follow up',
    counts:
      'Quotations that were accepted without an order being made, which nobody has followed up.',
    href: '/admin/quotes?accepted=to_follow_up',
    list: 'GET /admin/quotes',
  },
  stock_low: {
    label: 'Stock records running low',
    counts: 'Stock records with something available, at or under their low mark.',
    href: '/admin/inventory?state=low',
    list: 'GET /admin/inventory',
  },
  stock_out: {
    label: 'Stock records with nothing available',
    counts: 'Stock records of which every pack is sold or held for an order.',
    href: '/admin/inventory?state=out',
    list: 'GET /admin/inventory',
  },
  sizes_untracked: {
    label: 'Sizes on sale without a stock record',
    counts: 'Sizes of published products that are on sale and that no warehouse keeps count of.',
    href: '/admin/inventory/untracked',
    list: 'GET /admin/inventory/untracked',
  },
  products_draft: {
    label: 'Products in draft',
    counts: 'Products that are being written and have not been sent for review.',
    href: '/admin/catalogue?state=draft',
    list: 'GET /admin/catalogue/products',
  },
  products_in_review: {
    label: 'Products waiting for review',
    counts: 'Products that were sent for review and are not yet published.',
    href: '/admin/catalogue?state=in_review',
    list: 'GET /admin/catalogue/products',
  },
};

/** The roles that are shown a figure: the ones that may open the list behind it. */
export function dashboardFigureRoles(key: DashboardFigureKey): readonly StaffRole[] {
  return STAFF_ROUTE_ROLES[DASHBOARD_FIGURES[key].list];
}

export const dashboardFigureSchema = z.object({
  key: dashboardFigureKeySchema,
  /** As in `DASHBOARD_FIGURES`. Sent with the figure so that a page draws only what came. */
  label: z.string(),
  counts: z.string(),
  /** The page of the site that lists exactly the records counted. */
  href: z.string().startsWith('/admin'),
  /** How many records there are at the moment of the answer. */
  count: z.int().nonnegative(),
  /** True when a counted record is sample data. The page says "includes demo data". */
  includesDemo: z.boolean(),
});
export type DashboardFigure = z.infer<typeof dashboardFigureSchema>;

/**
 * `GET /admin/dashboard`: the figures the caller's roles may see, in the order of
 * `DASHBOARD_FIGURE_KEYS`. A member of staff whose roles open none of the lists gets none.
 */
export const dashboardSchema = z.object({
  generatedAt: z.iso.datetime(),
  figures: z.array(dashboardFigureSchema),
});
export type Dashboard = z.infer<typeof dashboardSchema>;

// --- Customers ----------------------------------------------------------------------------

export const ACCOUNT_STATUSES = ['active', 'suspended'] as const;
export const accountStatusSchema = z.enum(ACCOUNT_STATUSES);
export type AccountStatus = z.infer<typeof accountStatusSchema>;

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Active',
  suspended: 'Suspended: cannot sign in',
};

/** What the search box of the customer list looks in. */
export const CUSTOMER_SEARCH_HINT = 'Part of a name or of an email address, or an order number';

/** Query of `GET /admin/customers`. */
export const adminCustomerListQuerySchema = z.object({
  /**
   * Part of a name or of an email address, in any case. A whole order number finds the
   * account that placed the order, for a caller who may read orders.
   */
  q: z
    .string()
    .trim()
    .min(2, 'Type at least 2 characters')
    .max(120, 'Use at most 120 characters')
    .optional(),
  status: accountStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminCustomerListQuery = z.infer<typeof adminCustomerListQuerySchema>;

/** The business an account belongs to, if it belongs to one. */
export const adminCustomerBusinessSchema = z.object({
  id: z.uuid(),
  /** The legal name. */
  name: z.string(),
  status: businessStatusSchema,
  /** What the account is in the business. */
  role: membershipRoleSchema,
});
export type AdminCustomerBusiness = z.infer<typeof adminCustomerBusinessSchema>;

export const adminCustomerListItemSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  status: accountStatusSchema,
  createdAt: z.iso.datetime(),
  /** True when the account also holds a staff role. */
  staff: z.boolean(),
  business: adminCustomerBusinessSchema.nullable(),
});
export type AdminCustomerListItem = z.infer<typeof adminCustomerListItemSchema>;

/** `GET /admin/customers`, the newest account first. */
export const adminCustomerPageSchema = z.object({
  items: z.array(adminCustomerListItemSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type AdminCustomerPage = z.infer<typeof adminCustomerPageSchema>;

/** How many of a customer's orders and returns the customer page carries: the newest. */
export const CUSTOMER_RECENT_COUNT = 10;

export const adminCustomerOrderSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  placedAt: z.iso.datetime(),
  total: moneySchema,
  demo: z.boolean(),
});
export type AdminCustomerOrder = z.infer<typeof adminCustomerOrderSchema>;

export const adminCustomerReturnSchema = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  orderNumber: z.string(),
  state: returnStateSchema,
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
});
export type AdminCustomerReturn = z.infer<typeof adminCustomerReturnSchema>;

/** A quotation the account asked for. Its page is `/admin/quotes/:id`. */
export const adminCustomerQuoteSchema = z.object({
  id: z.uuid(),
  quoteNumber: z.string(),
  status: quoteStatusSchema,
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
});
export type AdminCustomerQuote = z.infer<typeof adminCustomerQuoteSchema>;

/**
 * `GET /admin/customers/:id`: one account as the people who help its owner see it.
 *
 * It is the name, the email address, where the account stands, and what leads to its
 * business, its orders and its returns. It holds no address, no phone number, nothing about
 * the password, two-step sign-in or sessions, and nothing a staff page does not need.
 */
export const adminCustomerSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  status: accountStatusSchema,
  createdAt: z.iso.datetime(),
  /** True when the account also holds a staff role. Such an account is not suspended here. */
  staff: z.boolean(),
  /** The page of the business is `/admin/businesses/:id`, for those who may open it. */
  business: adminCustomerBusinessSchema.nullable(),
  /**
   * The newest orders and how many there are. `null` for a caller who may not read orders.
   * All of them: `/admin/orders?buyerId=<id>`.
   */
  orders: z
    .object({ total: z.int().nonnegative(), items: z.array(adminCustomerOrderSchema) })
    .nullable(),
  /** The newest returns. `null` as for orders. All of them: `/admin/returns?buyerId=<id>`. */
  returns: z
    .object({ total: z.int().nonnegative(), items: z.array(adminCustomerReturnSchema) })
    .nullable(),
  /**
   * The newest quotations the account asked for, and how many there are. `null` for a
   * caller who may not read quotations. Each leads to its own page: the quotation desk has
   * no list of one account's.
   */
  quotes: z
    .object({ total: z.int().nonnegative(), items: z.array(adminCustomerQuoteSchema) })
    .nullable()
    .optional(),
  /** How many support notes there are about the account. */
  noteCount: z.int().nonnegative(),
  /** What the caller may do to the account as it stands. The server decides again when asked. */
  actions: z.object({ suspend: z.boolean(), reinstate: z.boolean() }),
});
export type AdminCustomer = z.infer<typeof adminCustomerSchema>;

// `POST /admin/customers/:id/suspend` and `/reinstate` take `reasonRequestSchema` and answer
// with `adminCustomerSchema`. Suspending ends every session of the account.

// --- Support notes ------------------------------------------------------------------------

export const SUPPORT_NOTE_MAX_LENGTH = 2000;

/**
 * A note staff wrote about a customer or an order, for other staff.
 *
 * It is never shown or sent to the customer, and no answer of a route a customer can call
 * carries one. A note cannot be changed or taken back: what is wrong is put right by a
 * further note.
 */
export const supportNoteSchema = z.object({
  id: z.uuid(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  author: z.object({ id: z.uuid(), fullName: z.string() }),
});
export type SupportNote = z.infer<typeof supportNoteSchema>;

/** Query of `GET /admin/customers/:id/notes` and `GET /admin/orders/:id/notes`. */
export const supportNoteListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type SupportNoteListQuery = z.infer<typeof supportNoteListQuerySchema>;

/** The notes about one customer or one order, newest first. */
export const supportNotePageSchema = z.object({
  items: z.array(supportNoteSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type SupportNotePage = z.infer<typeof supportNotePageSchema>;

/** `POST /admin/customers/:id/notes` and `POST /admin/orders/:id/notes`. Answers with the note. */
export const addSupportNoteRequestSchema = z.object({
  body: z
    .string()
    .trim()
    .min(3, 'Write at least 3 characters')
    .max(SUPPORT_NOTE_MAX_LENGTH, `Use at most ${String(SUPPORT_NOTE_MAX_LENGTH)} characters`),
});
export type AddSupportNoteRequest = z.infer<typeof addSupportNoteRequestSchema>;

// --- Reports ------------------------------------------------------------------------------
//
// A report is a file of comma-separated values that a member of staff takes away. Each has
// a route of its own, so that who may take it is said where the route is written. Taking one
// changes nothing but the audit log, which records who took which report, with which
// filters and how many rows; never what was in it.
//
// In a file: a date is UTC in ISO 8601; money is two columns, rupees with two decimals
// (`_inr`) and whole paise (`_paise`); a text that a spreadsheet could take for a formula
// begins with an apostrophe; a row of sample data says `yes` in the `demo` column.

export const EXPORT_REPORTS = [
  'orders',
  'order-lines',
  'returns',
  'refunds',
  'quotes',
  'stock',
  'stock-movements',
  'audit',
] as const;
export const exportReportSchema = z.enum(EXPORT_REPORTS);
export type ExportReport = z.infer<typeof exportReportSchema>;

/** One choice of a report's filter. */
export interface ExportFilterOption {
  value: string;
  label: string;
}

function optionsOf<Value extends string>(
  values: readonly Value[],
  labels: Record<Value, string>,
): readonly ExportFilterOption[] {
  return values.map((value) => ({ value, label: labels[value] }));
}

export interface ExportReportInfo {
  /** What the report is called. */
  label: string;
  /** What the file holds, in a sentence. */
  contains: string;
  /** The staff route that makes the file. Who may call it may take the report. */
  route: StaffRouteKey;
  /** What the two dates choose by. `null`: the report is of this moment and takes no dates. */
  dateOf: string | null;
  /** The filter sent as `status`: what it is called on the page, and its choices. */
  filter: { label: string; options: readonly ExportFilterOption[] };
  /** The header row of the file. */
  columns: readonly string[];
}

export const EXPORT_REPORT_INFO: Record<ExportReport, ExportReportInfo> = {
  orders: {
    label: 'Orders',
    contains:
      'One row for each order: its number, dates, status and amounts, how many lines it has, and the city, state and PIN code it goes to. No name, phone number, email address or street.',
    route: 'GET /admin/exports/orders',
    dateOf: 'the day the order was placed',
    filter: { label: 'Order status', options: optionsOf(ORDER_STATUSES, ORDER_STATUS_LABELS) },
    columns: [
      'order_number',
      'placed_at',
      'status',
      'confirmed_at',
      'closed_at',
      'lines',
      'packs',
      'subtotal_inr',
      'subtotal_paise',
      'delivery_inr',
      'delivery_paise',
      'total_inr',
      'total_paise',
      'delivery_method',
      'city',
      'state',
      'pin_code',
      'demo',
    ],
  },
  'order-lines': {
    label: 'Order lines',
    contains:
      'One row for each line of each order: the product code and name as the order copied them, the packs and the price.',
    route: 'GET /admin/exports/order-lines',
    dateOf: 'the day the order was placed',
    filter: { label: 'Order status', options: optionsOf(ORDER_STATUSES, ORDER_STATUS_LABELS) },
    columns: [
      'order_number',
      'placed_at',
      'order_status',
      'line',
      'product_code',
      'product',
      'size',
      'packs',
      'unit_price_inr',
      'unit_price_paise',
      'line_total_inr',
      'line_total_paise',
      'demo',
    ],
  },
  returns: {
    label: 'Returns',
    contains:
      'One row for each return: its reference, its order, where it stands, the value of the goods and its refund. References and amounts only.',
    route: 'GET /admin/exports/returns',
    dateOf: 'the day the return was asked for',
    filter: { label: 'Return state', options: optionsOf(RETURN_STATES, RETURN_STATE_LABELS) },
    columns: [
      'return_reference',
      'order_number',
      'requested_at',
      'state',
      'reason',
      'decided_at',
      'received_at',
      'lines',
      'packs',
      'goods_value_inr',
      'goods_value_paise',
      'refund_status',
      'refund_inr',
      'refund_paise',
      'demo',
    ],
  },
  refunds: {
    label: 'Refunds',
    contains:
      'One row for each refund asked of the payment provider: its reference, its order, why, how much and where it stands. References and amounts only.',
    route: 'GET /admin/exports/refunds',
    dateOf: 'the day the refund was asked for',
    filter: { label: 'Refund status', options: optionsOf(REFUND_STATUSES, REFUND_STATUS_LABELS) },
    columns: [
      'refund_reference',
      'order_number',
      'requested_at',
      'status',
      'reason',
      'amount_inr',
      'amount_paise',
      'provider',
      'provider_reference',
      'processed_at',
      'return_reference',
      'demo',
    ],
  },
  quotes: {
    label: 'Quotations',
    contains:
      'One row for each request for a quotation: its reference, where it stands, the revision in force with its amounts, and the order it led to. No name, email address, street or note.',
    route: 'GET /admin/exports/quotes',
    dateOf: 'the day the quotation was asked for',
    filter: { label: 'Quotation status', options: optionsOf(QUOTE_STATUSES, QUOTE_STATUS_LABELS) },
    columns: [
      'quote_reference',
      'requested_at',
      'status',
      'for_a_business',
      'pin_code',
      'lines',
      'revision',
      'valid_until',
      'subtotal_inr',
      'subtotal_paise',
      'delivery_inr',
      'delivery_paise',
      'total_inr',
      'total_paise',
      'outcome',
      'accepted_at',
      'order_number',
      'demo',
    ],
  },
  stock: {
    label: 'Stock',
    contains:
      'One row for each stock record as it stands now: the product code, the warehouse, what is on hand, held and available, and the low mark.',
    route: 'GET /admin/exports/stock',
    dateOf: null,
    filter: {
      label: 'Stock state',
      options: [
        { value: 'low', label: 'Running low' },
        { value: 'out', label: 'Nothing available' },
      ],
    },
    columns: [
      'product_code',
      'product',
      'warehouse_code',
      'warehouse',
      'on_hand',
      'reserved',
      'available',
      'low_mark',
      'state',
      'demo',
    ],
  },
  'stock-movements': {
    label: 'Stock movements',
    contains:
      'One row for each change to a stock record: when, which product and warehouse, why, and by how much.',
    route: 'GET /admin/exports/stock-movements',
    dateOf: 'the day of the movement',
    filter: {
      label: 'Reason',
      options: optionsOf(STOCK_MOVEMENT_REASONS, STOCK_MOVEMENT_REASON_LABELS),
    },
    columns: [
      'moved_at',
      'product_code',
      'warehouse_code',
      'reason',
      'on_hand_change',
      'reserved_change',
      'reference_type',
      'reference',
      'by_staff',
      'demo',
    ],
  },
  audit: {
    label: 'Audit log',
    contains:
      'One row for each entry of the audit log: when, what was done, to what, by which account, and the details that were recorded.',
    route: 'GET /admin/exports/audit',
    dateOf: 'the day of the entry',
    filter: { label: 'Kind of entry', options: optionsOf(AUDIT_ACTIONS, AUDIT_ACTION_LABELS) },
    columns: [
      'occurred_at',
      'action',
      'what_was_done',
      'actor_reference',
      'target_type',
      'target_reference',
      'request_reference',
      'details',
      'demo',
    ],
  },
};

/** The roles that may take a report. */
export function exportReportRoles(report: ExportReport): readonly StaffRole[] {
  return STAFF_ROUTE_ROLES[EXPORT_REPORT_INFO[report].route];
}

/**
 * The roles that may take at least one report: who the reports page is for. Support and
 * catalogue staff are not among them, and are not offered the page.
 */
export const REPORT_PAGE_ROLES: readonly StaffRole[] = [
  ...new Set(EXPORT_REPORTS.flatMap((report) => [...exportReportRoles(report)])),
];

/** The path of a report's route: `/admin/exports/orders`. */
export function exportReportPath(report: ExportReport): string {
  return `/admin/exports/${report}`;
}

/**
 * Query of every `GET /admin/exports/<report>`.
 *
 * `from` and `to` are days of the UTC calendar and both count: `from=2027-01-01` and
 * `to=2027-01-31` is the whole of January. Either may be left out. `status` is one of the
 * values of the report's filter (`EXPORT_REPORT_INFO[report].filter.options`); another value
 * is refused with 422 on `status`. A report without dates (`dateOf: null`) refuses them.
 */
export const exportQuerySchema = z
  .object({
    from: calendarDaySchema.optional(),
    to: calendarDaySchema.optional(),
    status: z.string().trim().min(1).max(60).optional(),
    /** `1`: only count the rows. Nothing is made and nothing is written to the audit log. */
    check: z.literal('1').optional(),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to, {
    path: ['to'],
    message: 'The last day cannot be before the first',
  });
export type ExportQuery = z.infer<typeof exportQuerySchema>;

/** The file, ready to be handed over. */
export const exportFileSchema = z.object({
  status: z.literal('ready'),
  report: exportReportSchema,
  /** Letters, digits, dots and hyphens only: `orders-2027-01-01-to-2027-01-31.csv`. */
  fileName: z.string(),
  /** The comma-separated text: the header row first, lines ended with CRLF. */
  content: z.string(),
  rowCount: z.int().nonnegative(),
  rowLimit: z.int().positive(),
  /** True when a row is sample data (its `demo` column says `yes`). */
  includesDemo: z.boolean(),
  generatedAt: z.iso.datetime(),
});
export type ExportFile = z.infer<typeof exportFileSchema>;

/** There are more rows than a file may hold. No file is made, not even a part of one. */
export const exportTooLargeSchema = z.object({
  status: z.literal('too_many_rows'),
  report: exportReportSchema,
  rowCount: z.int().positive(),
  rowLimit: z.int().positive(),
  /** In plain words, for the page to show as it is. */
  message: z.string(),
});
export type ExportTooLarge = z.infer<typeof exportTooLargeSchema>;

/** The answer to `check=1`: how many rows the file would have. */
export const exportCountSchema = z.object({
  status: z.literal('counted'),
  report: exportReportSchema,
  rowCount: z.int().nonnegative(),
  rowLimit: z.int().positive(),
});
export type ExportCount = z.infer<typeof exportCountSchema>;

/**
 * The answer of every `GET /admin/exports/<report>`: always 200 when the caller may take the
 * report and the query makes sense, so that a page can tell "too many rows" from a fault.
 */
export const exportAnswerSchema = z.discriminatedUnion('status', [
  exportFileSchema,
  exportTooLargeSchema,
  exportCountSchema,
]);
export type ExportAnswer = z.infer<typeof exportAnswerSchema>;

/** What a page says when there are too many rows. */
export function exportTooManyRowsMessage(rowCount: number, rowLimit: number): string {
  return `This would be ${String(rowCount)} rows, and a file holds at most ${String(rowLimit)}. Choose fewer days or one status, and try again.`;
}

export const exportOfferSchema = z.object({
  report: exportReportSchema,
  label: z.string(),
  contains: z.string(),
  /** The API path of the report: `/admin/exports/orders`. */
  path: z.string().startsWith('/admin/exports/'),
  /** What the dates choose by. `null`: the report takes no dates. */
  dateOf: z.string().nullable(),
  filter: z.object({
    label: z.string(),
    options: z.array(z.object({ value: z.string(), label: z.string() })),
  }),
  columns: z.array(z.string()),
});
export type ExportOffer = z.infer<typeof exportOfferSchema>;

/**
 * `GET /admin/exports`: the reports the caller may take, in the order of `EXPORT_REPORTS`.
 * Empty for a member of staff who may take none (support staff, for one).
 */
export const exportListSchema = z.object({
  rowLimit: z.int().positive(),
  reports: z.array(exportOfferSchema),
});
export type ExportList = z.infer<typeof exportListSchema>;
