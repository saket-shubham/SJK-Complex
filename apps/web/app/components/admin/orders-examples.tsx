import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  REFUND_STATUSES,
  RETURN_STATES,
  SHIPMENT_STATES,
  type AdminOrderHistoryEntry,
  type AdminPaymentAttempt,
  type AdminRefund,
} from '@app/contracts';
import {
  AttentionPill,
  EmptyList,
  OrderHistory,
  OrderStatusPill,
  PaymentReviewNotice,
  PaymentStatusPill,
  PaymentsTable,
  RefundStatusPill,
  RefundsTable,
  ReturnStatePill,
  ShipmentStatePill,
} from './orders';

// Working examples of the staff order components for /design-system. Everything here is made
// up: the references, the names and the amounts belong to no order.

const inr = (rupees: number) => ({ amountMinor: rupees * 100, currency: 'INR' as const });

const EXAMPLE_PAYMENTS: readonly AdminPaymentAttempt[] = [
  {
    id: '0193e7a0-0000-7000-8000-0000000000e1',
    provider: 'simulator',
    providerRef: 'EXAMPLE-PAY-0001',
    status: 'failed',
    amount: inr(940),
    captured: null,
    refunded: inr(0),
    refundable: inr(0),
    review: null,
    createdAt: '2026-12-19T08:30:00.000Z',
    capturedAt: null,
  },
  {
    id: '0193e7a0-0000-7000-8000-0000000000e2',
    provider: 'simulator',
    providerRef: 'EXAMPLE-PAY-0002',
    status: 'captured',
    amount: inr(940),
    captured: inr(940),
    refunded: inr(0),
    refundable: inr(940),
    review: null,
    createdAt: '2026-12-19T08:34:00.000Z',
    capturedAt: '2026-12-19T08:35:00.000Z',
  },
  {
    id: '0193e7a0-0000-7000-8000-0000000000e3',
    provider: 'simulator',
    providerRef: 'EXAMPLE-PAY-0003',
    status: 'captured',
    amount: inr(940),
    captured: inr(940),
    refunded: inr(0),
    refundable: inr(940),
    review: 'duplicate_capture',
    createdAt: '2026-12-19T08:36:00.000Z',
    capturedAt: '2026-12-19T08:37:00.000Z',
  },
];

const EXAMPLE_REFUNDS: readonly AdminRefund[] = [
  {
    id: '0193e7a0-0000-7000-8000-0000000000f1',
    paymentId: '0193e7a0-0000-7000-8000-0000000000e3',
    amount: inr(940),
    status: 'processed',
    reason: 'payment_not_matched',
    createdAt: '2026-12-19T09:10:00.000Z',
    processedAt: '2026-12-19T09:11:00.000Z',
    providerRef: 'EXAMPLE-REF-0001',
    requestedBy: 'Example Member of Staff',
    note: 'The order had been paid for a minute earlier.',
    returnId: null,
  },
  {
    id: '0193e7a0-0000-7000-8000-0000000000f2',
    paymentId: '0193e7a0-0000-7000-8000-0000000000e2',
    amount: inr(320),
    status: 'pending',
    reason: 'return',
    createdAt: '2026-12-24T06:00:00.000Z',
    processedAt: null,
    providerRef: null,
    requestedBy: null,
    note: null,
    returnId: null,
  },
];

const EXAMPLE_HISTORY: readonly AdminOrderHistoryEntry[] = [
  {
    from: null,
    status: 'pending_payment',
    at: '2026-12-19T08:29:00.000Z',
    by: 'buyer',
    actorName: null,
    reason: null,
  },
  {
    from: 'pending_payment',
    status: 'confirmed',
    at: '2026-12-19T08:35:00.000Z',
    by: 'system',
    actorName: null,
    reason: null,
  },
  {
    from: 'confirmed',
    status: 'processing',
    at: '2026-12-19T10:02:00.000Z',
    by: 'store',
    actorName: 'Example Member of Staff',
    reason: null,
  },
  {
    from: 'processing',
    status: 'cancelled',
    at: '2026-12-19T11:40:00.000Z',
    by: 'store',
    actorName: 'Example Member of Staff',
    reason: 'A pack was found damaged while packing.',
  },
];

/** Every state an order, a payment, a refund, a shipment and a return can be in. */
export function ExampleOrderStates() {
  const row = 'flex flex-wrap items-center gap-3';
  return (
    <div className="space-y-3">
      <div className={row}>
        {ORDER_STATUSES.map((status) => (
          <OrderStatusPill key={status} status={status} />
        ))}
        <AttentionPill />
      </div>
      <div className={row}>
        {PAYMENT_STATUSES.map((status) => (
          <PaymentStatusPill key={status} status={status} />
        ))}
        {REFUND_STATUSES.map((status) => (
          <RefundStatusPill key={status} status={status} />
        ))}
      </div>
      <div className={row}>
        {SHIPMENT_STATES.map((state) => (
          <ShipmentStatePill key={state} state={state} />
        ))}
      </div>
      <div className={row}>
        {RETURN_STATES.map((state) => (
          <ReturnStatePill key={state} state={state} />
        ))}
      </div>
      <p className="max-w-prose text-sm text-ink-muted">
        From the top: an order, a payment and a refund, a shipment, a return. A return is labelled
        in the words its buyer reads.
      </p>
    </div>
  );
}

/** The attempts to pay for an order, one of them waiting for staff, and the order's refunds. */
export function ExampleOrderPayments() {
  const waiting = EXAMPLE_PAYMENTS[2];
  return (
    <div className="space-y-6">
      <PaymentsTable payments={EXAMPLE_PAYMENTS} />
      {waiting !== undefined ? <PaymentReviewNotice payment={waiting} /> : null}
      <RefundsTable refunds={EXAMPLE_REFUNDS} />
      <p className="max-w-prose text-sm text-ink-muted">
        Every amount is shown as the server sent it: nothing is added up or taken away in the
        browser. These payments and refunds are made up.
      </p>
    </div>
  );
}

/** The steps an order has taken, and a staff list that has nothing to show. */
export function ExampleOrderHistory() {
  return (
    <div className="space-y-6">
      <OrderHistory entries={EXAMPLE_HISTORY} />
      <EmptyList
        total={0}
        filtered
        firstPage="/design-system#orders"
        everything="/design-system#orders"
        noMatch="No order matches"
        showAll="Show every order"
        nothing="There are no orders yet"
        heading="h4"
      />
    </div>
  );
}
