import { z } from 'zod';
import { moneySchema } from './catalogue.js';
import {
  orderActorSchema,
  orderAddressSchema,
  orderLineSchema,
  orderStatusSchema,
  taxSummarySchema,
} from './checkout.js';
import {
  returnSchema,
  returnStateSchema,
  shipmentSchema,
  shipmentStateSchema,
} from './fulfilment.js';
import { reasonSchema, type StaffRole } from './identity.js';
import {
  paymentProviderSchema,
  paymentReviewReasonSchema,
  paymentStatusSchema,
  refundSchema,
} from './payments.js';

// Orders, shipments, returns and refunds as staff see them.
//
// Order staff and administrators move an order on; support staff read. Staff never type an
// amount: a refund is what remains of a payment, or the value of the goods that came back,
// worked out by the server. Every change writes an audit entry.

/** Who may read orders, shipments and returns in the back office. */
export const ORDER_READ_ROLES = [
  'staff_orders',
  'staff_support',
  'admin',
] as const satisfies readonly StaffRole[];
/** Who may move an order on, send it, cancel it or refund it. */
export const ORDER_WRITE_ROLES = ['staff_orders', 'admin'] as const satisfies readonly StaffRole[];
/** Who may accept or refuse a return. Receiving it, which refunds, needs a write role. */
export const RETURN_DECIDE_ROLES = [
  'staff_orders',
  'staff_support',
  'admin',
] as const satisfies readonly StaffRole[];

// --- Orders -------------------------------------------------------------------------------

/** Query of `GET /admin/orders`. */
export const adminOrderListQuerySchema = z.object({
  status: orderStatusSchema.optional(),
  /** `1`: only orders with a payment that waits for staff. */
  attention: z.literal('1').optional(),
  /** Part of an order reference. */
  q: z.string().trim().min(1).max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export const adminOrderListItemSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  placedAt: z.iso.datetime(),
  total: moneySchema,
  lineCount: z.int().positive(),
  /** From the order's own copy of the delivery address. */
  recipient: z.string(),
  city: z.string(),
  pinCode: z.string(),
  /** True when a payment for the order waits for staff (see `PAYMENT_REVIEW_REASONS`). */
  attention: z.boolean(),
  demo: z.boolean(),
});
export type AdminOrderListItem = z.infer<typeof adminOrderListItemSchema>;

/** `GET /admin/orders`, newest first. */
export const adminOrderPageSchema = z.object({
  items: z.array(adminOrderListItemSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
  /** How many orders stand where staff have something to do, whatever the filter. */
  counts: z.object({
    toPack: z.int().nonnegative(),
    packing: z.int().nonnegative(),
    shipped: z.int().nonnegative(),
    attention: z.int().nonnegative(),
  }),
});
export type AdminOrderPage = z.infer<typeof adminOrderPageSchema>;

/** One attempt to pay for an order. Only references and amounts: the store holds no card data. */
export const adminPaymentAttemptSchema = z.object({
  id: z.uuid(),
  provider: paymentProviderSchema,
  /** The payment's reference at the provider. */
  providerRef: z.string(),
  status: paymentStatusSchema,
  /** What the order asked for. */
  amount: moneySchema,
  /** What the provider says it took. `null` unless the payment was received. */
  captured: moneySchema.nullable(),
  /** Refunds asked for and not refused. */
  refunded: moneySchema,
  /** What could still be refunded. */
  refundable: moneySchema,
  review: paymentReviewReasonSchema.nullable(),
  createdAt: z.iso.datetime(),
  capturedAt: z.iso.datetime().nullable(),
});
export type AdminPaymentAttempt = z.infer<typeof adminPaymentAttemptSchema>;

export const adminRefundSchema = refundSchema.extend({
  paymentId: z.uuid(),
  /** The refund's reference at the provider. */
  providerRef: z.string().nullable(),
  /** The member of staff who asked for it. `null`: the system did, when an order was cancelled. */
  requestedBy: z.string().nullable(),
  note: z.string().nullable(),
  returnId: z.uuid().nullable(),
});
export type AdminRefund = z.infer<typeof adminRefundSchema>;

export const adminOrderHistoryEntrySchema = z.object({
  from: orderStatusSchema.nullable(),
  status: orderStatusSchema,
  at: z.iso.datetime(),
  by: orderActorSchema,
  /** The member of staff, for a step staff took. */
  actorName: z.string().nullable(),
  reason: z.string().nullable(),
});
export type AdminOrderHistoryEntry = z.infer<typeof adminOrderHistoryEntrySchema>;

/** `GET /admin/orders/:id` and the answer of every staff action on an order. */
export const adminOrderSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  placedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  confirmedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  /** The account that placed it. Its email address is not shown here. */
  buyer: z.object({ id: z.uuid(), fullName: z.string() }),
  lines: z.array(orderLineSchema.omit({ returnableQuantity: true })).min(1),
  shipTo: orderAddressSchema,
  billTo: orderAddressSchema,
  delivery: z.object({ code: z.string(), name: z.string(), demo: z.boolean() }),
  totals: z.object({
    subtotal: moneySchema,
    delivery: moneySchema,
    tax: taxSummarySchema,
    total: moneySchema,
  }),
  payments: z.array(adminPaymentAttemptSchema),
  refunds: z.array(adminRefundSchema),
  shipment: shipmentSchema.nullable(),
  history: z.array(adminOrderHistoryEntrySchema).min(1),
  returns: z.array(
    z.object({ id: z.uuid(), state: returnStateSchema, createdAt: z.iso.datetime() }),
  ),
  summaryNumber: z.string().nullable(),
  /** What may be done to the order as it stands. The server decides again when it is asked. */
  actions: z.object({
    startPacking: z.boolean(),
    ship: z.boolean(),
    deliver: z.boolean(),
    cancel: z.boolean(),
  }),
  demo: z.boolean(),
});
export type AdminOrder = z.infer<typeof adminOrderSchema>;

/** `POST /admin/orders/:id/cancel`. What was paid is refunded in full. */
export const cancelOrderRequestSchema = z.object({ reason: reasonSchema });
export type CancelOrderRequest = z.infer<typeof cancelOrderRequestSchema>;

/**
 * `POST /admin/payments/:id/refund`: refunds what remains of a payment that could not be
 * used for its order. The request names no amount.
 */
export const refundPaymentRequestSchema = z.object({ reason: reasonSchema });
export type RefundPaymentRequest = z.infer<typeof refundPaymentRequestSchema>;

// --- Shipments ----------------------------------------------------------------------------

/** Query of `GET /admin/shipments`. */
export const adminShipmentListQuerySchema = z.object({
  state: shipmentStateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminShipmentListQuery = z.infer<typeof adminShipmentListQuerySchema>;

export const adminShipmentSchema = shipmentSchema.extend({
  orderId: z.uuid(),
  orderNumber: z.string(),
  recipient: z.string(),
  city: z.string(),
  pinCode: z.string(),
  deliveryMethod: z.string(),
  demo: z.boolean(),
});
export type AdminShipment = z.infer<typeof adminShipmentSchema>;

/** `GET /admin/shipments`, the ones that began to be packed first at the top. */
export const adminShipmentPageSchema = z.object({
  items: z.array(adminShipmentSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type AdminShipmentPage = z.infer<typeof adminShipmentPageSchema>;

// --- Returns ------------------------------------------------------------------------------

/** Query of `GET /admin/returns`. */
export const adminReturnListQuerySchema = z.object({
  state: returnStateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminReturnListQuery = z.infer<typeof adminReturnListQuerySchema>;

/** A return as staff see it. */
export const adminReturnSchema = returnSchema.extend({
  buyer: z.object({ id: z.uuid(), fullName: z.string() }),
  /** The member of staff who accepted or refused it. */
  decidedBy: z.string().nullable(),
  actions: z.object({
    /** Accept or refuse: while it is `requested`. */
    decide: z.boolean(),
    /** Record that the goods came back, which refunds them: while it is `accepted`. */
    receive: z.boolean(),
  }),
  demo: z.boolean(),
});
export type AdminReturn = z.infer<typeof adminReturnSchema>;

/** `GET /admin/returns`, the oldest request first. */
export const adminReturnPageSchema = z.object({
  items: z.array(adminReturnSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type AdminReturnPage = z.infer<typeof adminReturnPageSchema>;

/** `POST /admin/returns/:id/accept`. The note is shown to the buyer. */
export const acceptReturnRequestSchema = z.object({
  note: z
    .string()
    .trim()
    .max(500, 'Use at most 500 characters')
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null),
});
export type AcceptReturnRequest = z.infer<typeof acceptReturnRequestSchema>;

/** `POST /admin/returns/:id/reject`. The reason is shown to the buyer. */
export const rejectReturnRequestSchema = z.object({ reason: reasonSchema });
export type RejectReturnRequest = z.infer<typeof rejectReturnRequestSchema>;
