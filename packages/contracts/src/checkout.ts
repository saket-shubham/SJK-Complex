import { z } from 'zod';
import { stateCodeSchema } from './addresses.js';
import { businessRefSchema, buyingAsSchema } from './business.js';
import { basketDeliverySchema, cartLineSchema, openOrderSchema } from './cart.js';
import { moneySchema, packSchema } from './catalogue.js';
import { returnStateSchema, shipmentSchema } from './fulfilment.js';
import { orderPaymentSchema, refundSchema } from './payments.js';

// Checkout and orders.
//
// The buyer chooses an address and a delivery method; the server keeps those choices with
// the cart, works out every amount, and answers with the whole order as it would be placed
// and a hash of it. Placing the order presents that hash again. If anything that matters
// has changed in between (a price, the stock, the address, a charge) the hashes differ and
// the order is not placed: the buyer is shown the order as it now is and asked again.
//
// An order copies what it was placed with: codes, names, prices and addresses. Later changes
// to the catalogue or to the buyer's address book do not reach it.

/** The header that names one attempt to place an order, so that sending it twice places one. */
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

/** A key made up by the sender: 16 to 64 letters, digits, hyphens or underscores. */
export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,64}$/, 'must be 16 to 64 letters, digits, hyphens or underscores');

// --- The buyer's choices ------------------------------------------------------------------

/** `PUT /checkout`: the choices kept with the cart. Each may be `null`: not chosen. */
export const checkoutChoicesSchema = z.object({
  /** One of the buyer's own addresses, for the delivery. */
  shipToAddressId: z.uuid().nullable(),
  /** One of the buyer's own addresses, for the bill. `null`: the delivery address. */
  billToAddressId: z.uuid().nullable(),
  /** The code of a delivery method. */
  deliveryMethodCode: z.string().min(1).max(30).nullable(),
});
export type CheckoutChoices = z.infer<typeof checkoutChoicesSchema>;

/** An address as an order keeps it: a copy, not a link to the address book. */
export const orderAddressSchema = z.object({
  fullName: z.string(),
  phone: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  landmark: z.string().nullable(),
  city: z.string(),
  state: stateCodeSchema,
  pinCode: z.string(),
  country: z.literal('IN'),
});
export type OrderAddress = z.infer<typeof orderAddressSchema>;

/**
 * What stands between the buyer and placing the order. Each is something the buyer can put
 * right on the cart or checkout page.
 */
export const CHECKOUT_ISSUES = [
  'CART_EMPTY',
  'CART_LINE',
  'ORDER_OPEN',
  'NO_ADDRESS',
  'NOT_DELIVERED_TO',
  'NO_DELIVERY_METHOD',
  'METHOD_NOT_CHOSEN',
  'METHOD_NOT_AVAILABLE',
] as const;
export const checkoutIssueCodeSchema = z.enum(CHECKOUT_ISSUES);
export type CheckoutIssueCode = z.infer<typeof checkoutIssueCodeSchema>;

export const checkoutIssueSchema = z.object({
  code: checkoutIssueCodeSchema,
  /** Worded for the buyer. */
  message: z.string().min(1),
});
export type CheckoutIssue = z.infer<typeof checkoutIssueSchema>;

/**
 * Tax, as far as the store may state it. The owner has not approved a tax treatment, so
 * none is worked out: the amount is zero, and a page must say that tax is not shown and
 * that the summary is not a tax invoice.
 */
export const taxSummarySchema = z.object({
  status: z.literal('not_configured'),
  amount: moneySchema,
});
export type TaxSummary = z.infer<typeof taxSummarySchema>;

/** `GET /checkout` and `PUT /checkout`: the order as it would be placed now. */
export const checkoutSchema = z.object({
  lines: z.array(cartLineSchema),
  /** The buyer's choices as kept. An address that was deleted since reads as not chosen. */
  shipToAddressId: z.uuid().nullable(),
  billToAddressId: z.uuid().nullable(),
  deliveryMethodCode: z.string().nullable(),
  shipTo: orderAddressSchema.nullable(),
  /** The delivery address when no other was chosen for the bill. */
  billTo: orderAddressSchema.nullable(),
  /** What delivering this basket to the chosen address costs. `null`: no address chosen. */
  delivery: basketDeliverySchema.nullable(),
  totals: z.object({
    subtotal: moneySchema,
    /** `null` until a method that can be chosen is chosen. */
    delivery: moneySchema.nullable(),
    tax: taxSummarySchema,
    /** `null` while the delivery charge is. */
    total: moneySchema.nullable(),
  }),
  /** Empty when the order can be placed. */
  issues: z.array(checkoutIssueSchema),
  /**
   * The hash of everything above that an order would copy. `null` while there are issues.
   * `POST /orders` must present it.
   */
  pricingHash: z.string().nullable(),
  /** How long an order waits for payment before its stock is given back, in minutes. */
  paymentWindowMinutes: z.int().positive(),
  openOrder: openOrderSchema.nullable(),
  /**
   * For whom the order was priced and would be placed (Phase 9): a verified business the
   * buyer is an active member of, or nobody but the buyer. It is part of `pricingHash`.
   */
  buyingAs: buyingAsSchema,
});
export type Checkout = z.infer<typeof checkoutSchema>;

// --- Orders -------------------------------------------------------------------------------

/** `POST /orders` */
export const orderCreateSchema = z.object({
  /** The hash of the order the buyer was shown, from `GET /checkout`. */
  pricingHash: z.string().regex(/^[0-9a-f]{64}$/, 'is not a hash this server made'),
  /** The buyer ticked that they accept the terms shown at checkout. */
  termsAccepted: z.literal(true, 'Accept the terms to place the order'),
});
export type OrderCreate = z.infer<typeof orderCreateSchema>;

/**
 * Where an order stands. Its payment, its shipment and a return have states of their own
 * (`payments.ts`, `fulfilment.ts`).
 *
 *   pending_payment  placed, its stock held, waiting for payment until `expiresAt`
 *   confirmed        the store received the payment; the goods stay held for the order
 *   processing       staff are packing it
 *   shipped          handed to the carrier; the goods have left the stock
 *   delivered        delivered
 *   cancelled        cancelled before it was sent; its stock was given back, and what was
 *                    paid is refunded
 *   expired          not paid for in time; its stock was given back
 *
 * An order moves forwards only: pending_payment to confirmed, cancelled or expired;
 * confirmed to processing or cancelled; processing to shipped or cancelled; shipped to
 * delivered. Only a payment the provider confirmed to the server makes an order
 * `confirmed`; no request can.
 */
export const ORDER_STATUSES = [
  'pending_payment',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'expired',
] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  confirmed: 'Paid, to be packed',
  processing: 'Being packed',
  shipped: 'Sent',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  expired: 'Lapsed',
};

/** The states from which an order goes no further. */
export const FINAL_ORDER_STATUSES: readonly OrderStatus[] = ['delivered', 'cancelled', 'expired'];

/** Who moved an order from one state to the next, as far as its buyer is told. */
export const orderActorSchema = z.enum(['buyer', 'store', 'system']);
export type OrderActor = z.infer<typeof orderActorSchema>;

/** One step of an order's history. */
export const orderTimelineEntrySchema = z.object({
  status: orderStatusSchema,
  at: z.iso.datetime(),
  by: orderActorSchema,
});
export type OrderTimelineEntry = z.infer<typeof orderTimelineEntrySchema>;

/** One line of an order, as it was when the order was placed. */
export const orderLineSchema = z.object({
  /** The line's number within its order, from 1. A return names a line by it. */
  lineNo: z.int().positive(),
  sku: z.string(),
  title: z.string(),
  variantName: z.string().nullable(),
  pack: packSchema,
  demo: z.boolean(),
  quantity: z.int().positive(),
  unitPrice: moneySchema,
  lineTotal: moneySchema,
  /** How many packs of this line a return may still be asked for. 0 when none may. */
  returnableQuantity: z.int().nonnegative(),
});
export type OrderLine = z.infer<typeof orderLineSchema>;

/** The quotation an order was made from, and which of its revisions was accepted (Phase 9). */
export const orderQuoteRefSchema = z.object({
  id: z.uuid(),
  quoteNumber: z.string(),
  revisionNo: z.int().positive(),
});
export type OrderQuoteRef = z.infer<typeof orderQuoteRefSchema>;

/** `POST /orders`, `GET /me/orders/:id`, `POST /me/orders/:id/cancel` */
export const orderSchema = z.object({
  id: z.uuid(),
  /** The one reference of the order, for the buyer to quote. */
  orderNumber: z.string(),
  status: orderStatusSchema,
  placedAt: z.iso.datetime(),
  /** Until when the order waits for payment. */
  expiresAt: z.iso.datetime(),
  /** When the store received the payment. `null` for an order that was never paid for. */
  confirmedAt: z.iso.datetime().nullable(),
  /** When it was delivered, cancelled or lapsed. `null` while it is still under way. */
  closedAt: z.iso.datetime().nullable(),
  lines: z.array(orderLineSchema).min(1),
  shipTo: orderAddressSchema,
  billTo: orderAddressSchema,
  delivery: z.object({
    code: z.string(),
    name: z.string(),
    /** The method or its charge was sample data when the order was placed. */
    demo: z.boolean(),
  }),
  totals: z.object({
    subtotal: moneySchema,
    delivery: moneySchema,
    tax: taxSummarySchema,
    total: moneySchema,
  }),
  payment: orderPaymentSchema,
  /** `null` until staff begin to pack the order. */
  shipment: shipmentSchema.nullable(),
  /** Every state the order has been in, oldest first. */
  timeline: z.array(orderTimelineEntrySchema).min(1),
  /** True while the buyer may cancel: before payment, and after it until packing begins. */
  canCancel: z.boolean(),
  /** The number of the order summary, written when the order was paid for. */
  summaryNumber: z.string().nullable(),
  refunds: z.array(refundSchema),
  /** The returns asked for, newest first. Their details are under `/me/returns`. */
  returns: z.array(
    z.object({ id: z.uuid(), state: returnStateSchema, createdAt: z.iso.datetime() }),
  ),
  /** Until when a return may be asked for. `null` unless the order was delivered. */
  returnWindowEndsAt: z.iso.datetime().nullable(),
  /** The buyer's own purchase-order reference, for an order made from a quotation. */
  poReference: z.string().nullable(),
  /** The quotation the order was made from. `null` for an order placed from the cart. */
  quote: orderQuoteRefSchema.nullable(),
  /** The verified business the order was placed for. `null` for a private order. */
  business: businessRefSchema.nullable(),
});
export type Order = z.infer<typeof orderSchema>;

/** Query of `GET /me/orders`. */
export const orderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

/** One order in a list. */
export const orderListItemSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  placedAt: z.iso.datetime(),
  total: moneySchema,
  /** How many lines the order has, and the name of the first. */
  lineCount: z.int().positive(),
  firstLineTitle: z.string(),
  /** True when a line or the delivery charge was sample data. */
  demo: z.boolean(),
});
export type OrderListItem = z.infer<typeof orderListItemSchema>;

/** `GET /me/orders`, newest first. */
export const orderPageSchema = z.object({
  items: z.array(orderListItemSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(50),
  total: z.int().nonnegative(),
});
export type OrderPage = z.infer<typeof orderPageSchema>;

/**
 * `GET /me/orders/:id/summary`: the order summary, a document written once when the order
 * was paid for. It is a copy of the order and never changes. It is **not a tax invoice**:
 * the store has no approved tax treatment, so it states no tax, no tax number and no legal
 * name, and a page that shows it must say so.
 */
export const orderSummaryDocumentSchema = z.object({
  kind: z.literal('order_summary'),
  /** The document's own number, of the form `OS-XXXXX-XXXXX`. */
  number: z.string(),
  issuedAt: z.iso.datetime(),
  /** The name the store trades under on this site. Not a legal entity. */
  sellerName: z.string(),
  orderNumber: z.string(),
  placedAt: z.iso.datetime(),
  paidAt: z.iso.datetime(),
  /** How it was paid, as a label: never a card or an account. */
  paidWith: z.string(),
  /** True when the payment went through a provider that moves no real money. */
  sandbox: z.boolean(),
  lines: z.array(orderLineSchema.omit({ returnableQuantity: true })).min(1),
  shipTo: orderAddressSchema,
  billTo: orderAddressSchema,
  delivery: z.object({ name: z.string(), demo: z.boolean() }),
  totals: z.object({
    subtotal: moneySchema,
    delivery: moneySchema,
    tax: taxSummarySchema,
    total: moneySchema,
  }),
  /** True when a line or the delivery charge was sample data. */
  demo: z.boolean(),
});
export type OrderSummaryDocument = z.infer<typeof orderSummaryDocumentSchema>;
