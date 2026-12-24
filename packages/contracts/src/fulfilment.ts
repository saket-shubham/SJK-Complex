import { z } from 'zod';
import { moneySchema, packSchema } from './catalogue.js';
import { refundStatusSchema } from './payments.js';
import { trackingEventSchema } from './tracking.js';

// Shipments and returns.
//
// An order, its payment, its shipment and a return each have a state of their own. A paid
// order is sent as one shipment. The store states no delivery time: a shipment says only
// what has happened to it.

// --- Shipments ----------------------------------------------------------------------------

/**
 *   preparing    the goods are being packed
 *   shipped      handed to the carrier
 *   delivered    the carrier, or the buyer, confirmed delivery
 *   exception    the carrier reported a problem; a member of staff must look (Phase 10)
 *   undelivered  it never reached the buyer; staff gave it up and the order was cancelled
 *
 * A shipment goes from `preparing` to `shipped`, from `shipped` to `delivered` or
 * `exception`, and from `exception` back to `shipped` (sent again) or to `undelivered`.
 */
export const SHIPMENT_STATES = [
  'preparing',
  'shipped',
  'delivered',
  'exception',
  'undelivered',
] as const;
export const shipmentStateSchema = z.enum(SHIPMENT_STATES);
export type ShipmentState = z.infer<typeof shipmentStateSchema>;

export const SHIPMENT_STATE_LABELS: Record<ShipmentState, string> = {
  preparing: 'Being packed',
  shipped: 'Sent',
  delivered: 'Delivered',
  exception: 'Delivery problem, being looked into',
  undelivered: 'Not delivered',
};

/** The shipment of an order, as its buyer sees it. */
export const shipmentSchema = z.object({
  state: shipmentStateSchema,
  /** Who carries it. `null` until it is sent. */
  carrier: z.string().nullable(),
  /** The carrier's own reference, if staff recorded one. */
  trackingRef: z.string().nullable(),
  createdAt: z.iso.datetime(),
  shippedAt: z.iso.datetime().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
  /**
   * True when the carrier simulator booked it: the carrier's name and the reference are
   * sample data and nothing was really carried. A page that shows them says "Demo".
   */
  simulated: z.boolean(),
  /** What happened to it since it was handed over, oldest first. Never a time to come. */
  events: z.array(trackingEventSchema),
});
export type Shipment = z.infer<typeof shipmentSchema>;

/**
 * `POST /admin/orders/:id/ship`, where staff enter the carrier by hand
 * (`CARRIER_PROVIDER=manual`): who carries the order and, if there is one, its reference.
 */
export const shipOrderRequestSchema = z.object({
  carrier: z.string().trim().min(2, 'Name the carrier').max(80, 'Use at most 80 characters'),
  trackingRef: z
    .string()
    .trim()
    .max(80, 'Use at most 80 characters')
    .regex(/^[A-Za-z0-9 _/-]*$/, 'Use letters, digits, spaces, hyphens and slashes only')
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null),
});
export type ShipOrderRequest = z.infer<typeof shipOrderRequestSchema>;

const optionalCarrier = z
  .string()
  .trim()
  .max(80, 'Use at most 80 characters')
  .refine((value) => value === '' || value.length >= 2, 'Name the carrier')
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .default(null);
const optionalTrackingRef = z
  .string()
  .trim()
  .max(80, 'Use at most 80 characters')
  .regex(/^[A-Za-z0-9 _/-]*$/, 'Use letters, digits, spaces, hyphens and slashes only')
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .default(null);

/**
 * What `POST /admin/orders/:id/ship` accepts, whichever carrier adapter is in use.
 *
 * Where staff enter the carrier by hand the body must also satisfy
 * `shipOrderRequestSchema`: without a carrier the answer is 422 with the message on
 * `carrier`. Where the carrier simulator books the consignment (`dispatch.sandbox` in the
 * staff order answer), the body is empty and anything in it is ignored: the simulator names
 * the carrier and makes up the reference.
 */
export const handOverRequestSchema = z.object({
  carrier: optionalCarrier,
  trackingRef: optionalTrackingRef,
});
export type HandOverRequest = z.infer<typeof handOverRequestSchema>;

// --- Returns ------------------------------------------------------------------------------

/**
 *   requested  the buyer asked; staff have not decided
 *   accepted   staff agreed; the buyer sends the goods back
 *   rejected   staff refused, with a note to the buyer
 *   received   the goods came back; the refund was asked of the provider
 *   refunded   the provider confirmed the refund
 */
export const RETURN_STATES = ['requested', 'accepted', 'rejected', 'received', 'refunded'] as const;
export const returnStateSchema = z.enum(RETURN_STATES);
export type ReturnState = z.infer<typeof returnStateSchema>;

export const RETURN_STATE_LABELS: Record<ReturnState, string> = {
  requested: 'Waiting for the store',
  accepted: 'Accepted: send the goods back',
  rejected: 'Not accepted',
  received: 'Goods received, refund on its way',
  refunded: 'Refunded',
};

export const RETURN_REASONS = [
  'damaged',
  'wrong_item',
  'not_as_described',
  'not_needed',
  'other',
] as const;
export const returnReasonSchema = z.enum(RETURN_REASONS);
export type ReturnReason = z.infer<typeof returnReasonSchema>;

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  damaged: 'Arrived damaged',
  wrong_item: 'Not the item ordered',
  not_as_described: 'Not as described',
  not_needed: 'No longer needed',
  other: 'Another reason',
};

/** The most lines one request may name: an order has at most this many. */
export const MAX_RETURN_LINES = 50;

/** `POST /me/orders/:id/returns` */
export const returnRequestSchema = z.object({
  /** Which lines of the order, by their number, and how many packs of each. */
  lines: z
    .array(
      z.object({
        lineNo: z.int().positive(),
        quantity: z.int().positive().max(9_999),
      }),
    )
    .min(1, 'Choose at least one line to return')
    .max(MAX_RETURN_LINES)
    .refine(
      (lines) => new Set(lines.map((line) => line.lineNo)).size === lines.length,
      'A line is listed twice',
    ),
  reason: returnReasonSchema,
  /** In the buyer's own words. Kept with the request; never put in a log. */
  note: z
    .string()
    .trim()
    .max(500, 'Use at most 500 characters')
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null),
});
export type ReturnRequest = z.infer<typeof returnRequestSchema>;

export const returnLineSchema = z.object({
  lineNo: z.int().positive(),
  sku: z.string(),
  title: z.string(),
  variantName: z.string().nullable(),
  pack: packSchema,
  demo: z.boolean(),
  quantity: z.int().positive(),
  /** The price of one pack as the order was placed. */
  unitPrice: moneySchema,
  amount: moneySchema,
});
export type ReturnLine = z.infer<typeof returnLineSchema>;

/** A return, as the buyer who asked for it sees it. */
export const returnSchema = z.object({
  id: z.uuid(),
  orderId: z.uuid(),
  orderNumber: z.string(),
  state: returnStateSchema,
  reason: returnReasonSchema,
  note: z.string().nullable(),
  lines: z.array(returnLineSchema).min(1),
  /** What the returned goods cost. The delivery charge is not part of it. */
  goodsValue: moneySchema,
  /** What staff wrote to the buyer when they decided. */
  decisionNote: z.string().nullable(),
  createdAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
  receivedAt: z.iso.datetime().nullable(),
  refund: z.object({ status: refundStatusSchema, amount: moneySchema }).nullable(),
});
export type Return = z.infer<typeof returnSchema>;

/** Query of `GET /me/returns`. */
export const returnListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
export type ReturnListQuery = z.infer<typeof returnListQuerySchema>;

/** `GET /me/returns`, newest first. */
export const returnPageSchema = z.object({
  items: z.array(returnSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(50),
  total: z.int().nonnegative(),
});
export type ReturnPage = z.infer<typeof returnPageSchema>;
