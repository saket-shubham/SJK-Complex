import { z } from 'zod';
import { moneySchema } from './catalogue.js';

// Payments and refunds.
//
// The store never takes card details. A buyer who pays is sent to the payment provider's own
// page; the provider then tells the server what happened, in a signed message (a webhook).
// Only such a message, verified and processed once, marks a payment as received. Nothing a
// browser sends does.
//
// The only provider built is a simulator that moves no money. It exists to try every outcome
// a real provider can produce: success, failure, expiry, the same message twice, a message
// that arrives late, and an amount that does not match the order.

/** The providers this build knows. `simulator` moves no money and is refused in production. */
export const PAYMENT_PROVIDERS = ['simulator'] as const;
export const paymentProviderSchema = z.enum(PAYMENT_PROVIDERS);
export type PaymentProviderName = z.infer<typeof paymentProviderSchema>;

export const PAYMENT_PROVIDER_LABELS: Record<PaymentProviderName, string> = {
  simulator: 'Payment simulator',
};

/**
 * Where one attempt to pay stands.
 *
 *   initiated  the buyer was sent to the provider's page; nothing is known yet
 *   captured   the provider says it took the money
 *   failed     the provider says the payment did not go through
 *   expired    the provider closed the attempt because nobody finished it
 */
export const PAYMENT_STATUSES = ['initiated', 'captured', 'failed', 'expired'] as const;
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  initiated: 'Started',
  captured: 'Received',
  failed: 'Failed',
  expired: 'Expired',
};

/**
 * Why a payment that was received did not confirm its order, and waits for staff.
 *
 *   amount_mismatch    the amount or currency the provider reports is not the order's
 *   late_capture       the order had already been cancelled or had lapsed
 *   duplicate_capture  the order had already been paid for by another attempt
 */
export const PAYMENT_REVIEW_REASONS = [
  'amount_mismatch',
  'late_capture',
  'duplicate_capture',
] as const;
export const paymentReviewReasonSchema = z.enum(PAYMENT_REVIEW_REASONS);
export type PaymentReviewReason = z.infer<typeof paymentReviewReasonSchema>;

export const PAYMENT_REVIEW_LABELS: Record<PaymentReviewReason, string> = {
  amount_mismatch: 'The amount received is not the amount of the order',
  late_capture: 'Received after the order was cancelled or had lapsed',
  duplicate_capture: 'The order had already been paid for',
};

/**
 * Paying for an order, as its buyer is told.
 *
 *   unpaid        no attempt has been made
 *   in_progress   the buyer was sent to the provider and the store has not heard back
 *   failed        the last attempt did not go through; the buyer may try again
 *   expired       the last attempt was closed unfinished; the buyer may try again
 *   paid          the store received the payment and confirmed the order
 *   under_review  a payment was received that did not confirm the order; staff will refund it
 */
export const ORDER_PAYMENT_STATES = [
  'unpaid',
  'in_progress',
  'failed',
  'expired',
  'paid',
  'under_review',
] as const;
export const orderPaymentStateSchema = z.enum(ORDER_PAYMENT_STATES);
export type OrderPaymentState = z.infer<typeof orderPaymentStateSchema>;

export const ORDER_PAYMENT_STATE_LABELS: Record<OrderPaymentState, string> = {
  unpaid: 'Not paid',
  in_progress: 'Payment in progress',
  failed: 'Payment failed',
  expired: 'Payment not finished',
  paid: 'Paid',
  under_review: 'Payment being checked',
};

/** Part of every order answer: where paying for it stands. Every figure is the server's. */
export const orderPaymentSchema = z.object({
  state: orderPaymentStateSchema,
  /** True while the buyer may start a payment, or go back to one that is in progress. */
  canPay: z.boolean(),
  /** `null` where no payment provider is set up: then nothing can be paid for. */
  provider: z
    .object({
      name: paymentProviderSchema,
      label: z.string(),
      /** True for a provider that moves no real money. Pages must say so. */
      sandbox: z.boolean(),
    })
    .nullable(),
  /** What the store received for this order. `null` until a payment is received. */
  paid: moneySchema.nullable(),
  paidAt: z.iso.datetime().nullable(),
  /** Refunds the provider has confirmed. */
  refunded: moneySchema,
  /** Refunds asked of the provider and not yet confirmed. */
  refundPending: moneySchema,
});
export type OrderPayment = z.infer<typeof orderPaymentSchema>;

/** `POST /me/orders/:id/payment` */
export const paymentStartSchema = z.object({
  /**
   * Where to send the buyer: the provider's page. For the simulator it is a path on this
   * site that begins with `/sandbox/payment/`.
   */
  redirectTo: z.string().min(1).max(500),
});
export type PaymentStart = z.infer<typeof paymentStartSchema>;

/** True for a place the web server may send a buyer to in order to pay. */
export function isSimulatorPaymentPath(value: string): boolean {
  return /^\/sandbox\/payment\/[A-Za-z0-9_-]{16,64}$/.test(value);
}

// --- Refunds ------------------------------------------------------------------------------

/**
 *   pending    asked of the provider; not yet confirmed
 *   processed  the provider confirmed that the money went back
 *   failed     the provider refused; the amount counts as not refunded
 */
export const REFUND_STATUSES = ['pending', 'processed', 'failed'] as const;
export const refundStatusSchema = z.enum(REFUND_STATUSES);
export type RefundStatus = z.infer<typeof refundStatusSchema>;

export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  pending: 'On its way',
  processed: 'Refunded',
  failed: 'Could not be refunded',
};

export const REFUND_REASONS = ['order_cancelled', 'return', 'payment_not_matched'] as const;
export const refundReasonSchema = z.enum(REFUND_REASONS);
export type RefundReason = z.infer<typeof refundReasonSchema>;

export const REFUND_REASON_LABELS: Record<RefundReason, string> = {
  order_cancelled: 'The order was cancelled',
  return: 'Goods were returned',
  payment_not_matched: 'The payment could not be used for the order',
};

/** A refund, as the buyer of the order sees it. */
export const refundSchema = z.object({
  id: z.uuid(),
  amount: moneySchema,
  status: refundStatusSchema,
  reason: refundReasonSchema,
  createdAt: z.iso.datetime(),
  processedAt: z.iso.datetime().nullable(),
});
export type Refund = z.infer<typeof refundSchema>;

// --- The simulator's own page -------------------------------------------------------------

/** What a visitor of the simulator's page can make the simulated provider report. */
export const SIMULATOR_OUTCOMES = [
  'success',
  'failure',
  'expiry',
  'success_twice',
  'success_late',
  'amount_mismatch',
] as const;
export const simulatorOutcomeSchema = z.enum(SIMULATOR_OUTCOMES);
export type SimulatorOutcome = z.infer<typeof simulatorOutcomeSchema>;

export const SIMULATOR_OUTCOME_LABELS: Record<SimulatorOutcome, string> = {
  success: 'Payment succeeds',
  failure: 'Payment fails',
  expiry: 'The attempt expires unfinished',
  success_twice: 'Payment succeeds and the provider reports it twice',
  success_late: 'Payment succeeds and the provider reports it late',
  amount_mismatch: 'The provider reports a different amount',
};

/** The reference of a simulated payment, as it appears in the address of its page. */
export const simulatorSessionRefSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,64}$/, 'This is not a payment reference');

/** `GET /payments/simulator/sessions/:ref`: what the simulator's page shows. */
export const simulatorSessionSchema = z.object({
  ref: z.string(),
  orderNumber: z.string(),
  amount: moneySchema,
  /** `open`: an outcome can still be chosen. `closed`: one was, or the attempt is over. */
  state: z.enum(['open', 'closed']),
  expiresAt: z.iso.datetime(),
  /** How long "reports it late" waits before the report is sent, in seconds. */
  lateSeconds: z.int().nonnegative(),
  /** The page of this site the buyer goes back to afterwards. */
  returnTo: z.string(),
});
export type SimulatorSession = z.infer<typeof simulatorSessionSchema>;

/** `POST /payments/simulator/sessions/:ref/outcome` */
export const simulatorOutcomeRequestSchema = z.object({ outcome: simulatorOutcomeSchema });
export type SimulatorOutcomeRequest = z.infer<typeof simulatorOutcomeRequestSchema>;

export const simulatorOutcomeResultSchema = z.object({
  accepted: z.literal(true),
  returnTo: z.string(),
});
export type SimulatorOutcomeResult = z.infer<typeof simulatorOutcomeResultSchema>;

// --- Webhooks -----------------------------------------------------------------------------

/** The header a provider's message is signed in: `t=<unix seconds>,v1=<hex HMAC-SHA256>`. */
export const WEBHOOK_SIGNATURE_HEADER = 'X-Payment-Signature';

/** What the simulator's messages say happened. A real provider's are mapped onto these. */
export const PROVIDER_EVENT_TYPES = [
  'payment.captured',
  'payment.failed',
  'payment.expired',
  'refund.processed',
  'refund.failed',
] as const;
export const providerEventTypeSchema = z.enum(PROVIDER_EVENT_TYPES);
export type ProviderEventType = z.infer<typeof providerEventTypeSchema>;

/**
 * The body of a simulator message. It carries references and amounts and nothing about a
 * card, a bank account or a person.
 */
export const simulatorEventSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/),
  type: providerEventTypeSchema,
  /** The payment's reference at the provider. */
  paymentRef: z.string().min(1).max(120),
  /** For refund events: the refund's reference at the provider. */
  refundRef: z.string().min(1).max(120).nullable(),
  amountMinor: z.int().nonnegative(),
  currency: z.string().length(3),
  /** For `payment.failed`: a short word for why. */
  failureCode: z.string().max(60).nullable(),
  occurredAt: z.iso.datetime(),
});
export type SimulatorEvent = z.infer<typeof simulatorEventSchema>;

/** The provider named in the address of `POST /webhooks/payments/:provider`. */
export const webhookProviderParamSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, 'is not a provider');

/** `POST /webhooks/payments/:provider` */
export const webhookAckSchema = z.object({
  received: z.literal(true),
  /** True when this message had been received before: nothing was done again. */
  duplicate: z.boolean(),
});
export type WebhookAck = z.infer<typeof webhookAckSchema>;
