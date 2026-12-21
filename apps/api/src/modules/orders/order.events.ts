/** Outbox events this module writes and delivers. Each one leads to an email to the buyer. */
export const ORDER_EVENTS = {
  /** Payload `{ orderId }`: the payment was received and the order confirmed. */
  confirmed: 'order.confirmed',
  /** Payload `{ orderId }`: the order was handed to the carrier. */
  shipped: 'order.shipped',
  /** Payload `{ orderId }`. */
  delivered: 'order.delivered',
  /** Payload `{ orderId, refundMinor }`: a paid order was cancelled. */
  cancelled: 'order.cancelled',
  /** Payload `{ orderId, refundId }`: the provider confirmed a refund. */
  refundProcessed: 'order.refund_processed',
  /** Payload `{ returnId }`: staff accepted or refused a return. */
  returnDecided: 'order.return_decided',
} as const;
