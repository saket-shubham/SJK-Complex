import { idParamSchema, type Order, type OrderStatus } from '@app/contracts';

// Addresses of the order pages, and the questions several of them ask about an order. Used
// on both sides: a loader builds an address to send the buyer to, and a page builds the
// same address for a link.

/** The states of an order that has been paid for and is on its way to the buyer. */
const PAID_FOR: readonly OrderStatus[] = ['confirmed', 'processing', 'shipped', 'delivered'];

/** True once the store has received the payment and the order was not cancelled since. */
export function isPaidFor(status: OrderStatus): boolean {
  return PAID_FOR.includes(status);
}

/** True for an order that was cancelled or lapsed. */
export function isClosedUnsent(status: OrderStatus): boolean {
  return status === 'cancelled' || status === 'expired';
}

/**
 * True when money came in for the order at some point: a payment was received, one is being
 * checked, or a refund exists. A page may say "nothing was charged" only when this is false.
 */
export function moneyWasReceived(order: Pick<Order, 'payment' | 'refunds'>): boolean {
  return (
    order.payment.paid !== null ||
    order.payment.state === 'paid' ||
    order.payment.state === 'under_review' ||
    order.refunds.length > 0
  );
}

/**
 * What became of the goods of an order that was paid for and then cancelled. Goods that were
 * only set aside were released. Goods that were sent and did not arrive were not: the page
 * says what happened and claims nothing about where they are.
 */
export function goodsAfterCancellation(order: { shipment: { state: string } | null }): string {
  return order.shipment?.state === 'undelivered'
    ? 'The parcel was sent and did not reach you, so the order was cancelled.'
    : 'The goods that were set aside for it have been released.';
}

/** True when a return may still be asked for at least one line of the order. */
export function hasReturnableLine(order: Pick<Order, 'lines'>): boolean {
  return order.lines.some((line) => line.returnableQuantity > 0);
}

/** The page a buyer comes back to from the payment provider's page. */
export function paymentResultPath(orderId: string): string {
  return `/checkout/payment-result?order=${orderId}`;
}

/**
 * The page to go back to after the payment provider's page, from what the API named.
 *
 * The API's text is never used as an address. It is read, and only when it is the payment
 * result page of one order is that address built again here from the order's reference.
 * Anything else gives `null`, and the caller goes somewhere it knows.
 */
export function checkedPaymentReturn(value: string): string | null {
  const match = /^\/checkout\/payment-result\?order=([^&#/?]+)$/.exec(value);
  if (match === null) return null;
  const id = idParamSchema.safeParse(match[1]);
  return id.success ? paymentResultPath(id.data) : null;
}

/**
 * The page number a list was asked for in its address. Anything that is not a page number
 * is the first page: a mistyped address is never an error.
 */
export function pageNumberOf(request: Request): number {
  const text = new URL(request.url).searchParams.get('page') ?? '';
  return /^[1-9]\d{0,5}$/.test(text) ? Number(text) : 1;
}
