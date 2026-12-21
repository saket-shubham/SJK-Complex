import type { OrderPayment, OrderStatus, PaymentReviewReason, PaymentStatus } from '@app/contracts';

/** What deciding an order's payment state needs to know of one attempt. */
export interface AttemptFacts {
  status: PaymentStatus;
  review: PaymentReviewReason | null;
  capturedMinor: bigint | null;
  capturedAt: Date | null;
}

export interface RefundFacts {
  status: 'pending' | 'processed' | 'failed';
  amountMinor: bigint;
}

const inr = (amountMinor: bigint): { amountMinor: number; currency: 'INR' } => ({
  amountMinor: Number(amountMinor),
  currency: 'INR',
});

const sum = (amounts: readonly bigint[]): bigint =>
  amounts.reduce((total, amount) => total + amount, 0n);

/**
 * Where paying for an order stands, as its buyer is told. Pure: the same facts give the
 * same answer.
 *
 * `attempts` are oldest first. An order is `paid` only through an attempt that was
 * received and confirmed it; a payment that was received and could not be used makes it
 * `under_review`, whatever a later attempt did.
 */
export function orderPaymentOf(input: {
  attempts: readonly AttemptFacts[];
  refunds: readonly RefundFacts[];
  order: { status: OrderStatus; expiresAt: Date };
  provider: OrderPayment['provider'];
  now: Date;
}): OrderPayment {
  const { attempts, refunds, order, provider, now } = input;
  const received = attempts.filter((attempt) => attempt.status === 'captured');
  const used = received.find((attempt) => attempt.review === null);
  const waiting = order.status === 'pending_payment' && order.expiresAt > now;
  const last = attempts.at(-1);

  let state: OrderPayment['state'];
  if (used !== undefined) state = 'paid';
  else if (received.length > 0) state = 'under_review';
  else if (last === undefined) state = 'unpaid';
  else if (last.status === 'failed') state = 'failed';
  else if (last.status === 'initiated' && waiting) state = 'in_progress';
  else state = 'expired';

  const first = used ?? received[0];
  return {
    state,
    canPay: provider !== null && waiting && received.length === 0,
    provider,
    paid: received.length === 0 ? null : inr(sum(received.map((one) => one.capturedMinor ?? 0n))),
    paidAt: first?.capturedAt?.toISOString() ?? null,
    refunded: inr(
      sum(refunds.filter((one) => one.status === 'processed').map((one) => one.amountMinor)),
    ),
    refundPending: inr(
      sum(refunds.filter((one) => one.status === 'pending').map((one) => one.amountMinor)),
    ),
  };
}
