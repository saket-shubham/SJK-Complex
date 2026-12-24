import {
  ORDER_PAYMENT_STATE_LABELS,
  REFUND_REASON_LABELS,
  REFUND_STATUS_LABELS,
  SHIPMENT_STATE_LABELS,
  type OrderActor,
  type OrderPayment,
  type OrderPaymentState,
  type OrderStatus,
  type OrderTimelineEntry,
  type Refund,
  type Shipment,
} from '@app/contracts';
import type { ReactNode } from 'react';
import { Badge } from '~/components/ui/feedback';
import { DetailList } from '~/components/ui/section';
import { formatDateTimeIST, formatMoney } from '~/lib/format';

// What the pages of a placed order share once it can be paid for: the steps it has taken,
// where paying for it stands, its shipment and its refunds. Like the parts in
// `order-parts.tsx` they draw what the server sent and work nothing out: no amount is added
// or taken off here, and nothing is called paid unless the server said so.

/** What each step of an order's history is called, as something that happened. */
const STEP_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Order placed',
  confirmed: 'Payment received, order confirmed',
  processing: 'Packing began',
  shipped: 'Handed to the carrier',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  expired: 'Lapsed: not paid for in time',
};

/** Who took the step, as the buyer is told. A step the system took by itself names nobody. */
const ACTOR_TEXT: Record<OrderActor, string | null> = {
  buyer: 'by you',
  store: 'by the store',
  system: null,
};

/**
 * The steps an order has taken, oldest first, each with when it happened and who did it.
 * It lists what has happened and nothing that is still to come: the store states no time
 * for a later step.
 */
export function OrderTimeline({ entries }: { entries: readonly OrderTimelineEntry[] }) {
  return (
    <ol className="space-y-3 border-l-2 border-border-strong pl-4" data-testid="order-timeline">
      {entries.map((entry, index) => {
        const who = ACTOR_TEXT[entry.by];
        return (
          // An order is in each state once, but the position makes the key certain.
          <li key={`${index}-${entry.status}`}>
            <p className="font-semibold">{STEP_LABELS[entry.status]}</p>
            <p className="text-sm text-ink-muted">
              {`${formatDateTimeIST(entry.at)}${who !== null ? `, ${who}` : ''}`}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The sentence that goes wherever a payment through the simulator is mentioned: it is a
 * simulator, and no money moves.
 */
export function SimulatorNote({ past = false }: { past?: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="simulator-note">
      <Badge tone="demo">Demo</Badge>
      <span>
        {past
          ? 'This payment went through a payment simulator. No money moved.'
          : 'Payments on this build go through a payment simulator. No money moves.'}
      </span>
    </p>
  );
}

/** Where paying stands, in a sentence for the buyer. `null` where the label says it all. */
export function paymentStateText(state: OrderPaymentState): string | null {
  switch (state) {
    case 'in_progress':
      return 'A payment was started and the store has not heard from the payment provider yet.';
    case 'failed':
      return 'The last payment did not go through. Nothing was taken.';
    case 'expired':
      return 'The last payment was not finished. Nothing was taken.';
    case 'under_review':
      return 'A payment was received that could not be used for this order as it stands. The store will refund it. You need do nothing.';
    case 'unpaid':
    case 'paid':
      return null;
  }
}

/**
 * Where paying for an order stands: the state as the server gives it, what was received and
 * when, and what has gone back. An amount has a row only when the server sent one above
 * zero, and "Paid" appears only as the server's own state.
 */
export function PaymentFacts({ payment }: { payment: OrderPayment }) {
  const { provider } = payment;
  const note = paymentStateText(payment.state);
  const items: [string, ReactNode][] = [
    [
      'Payment',
      <span data-testid="payment-state">{ORDER_PAYMENT_STATE_LABELS[payment.state]}</span>,
    ],
  ];
  if (payment.paid !== null) {
    items.push(['Amount received', formatMoney(payment.paid)]);
    items.push(['Received', payment.paidAt === null ? null : formatDateTimeIST(payment.paidAt)]);
  }
  if (provider !== null) items.push(['Payment provider', provider.label]);
  if (payment.refunded.amountMinor > 0) items.push(['Refunded', formatMoney(payment.refunded)]);
  if (payment.refundPending.amountMinor > 0) {
    items.push(['Refund on its way', formatMoney(payment.refundPending)]);
  }

  return (
    <div data-testid="payment-facts">
      <DetailList items={items} />
      {note !== null ? <p className="mt-3">{note}</p> : null}
      {provider === null ? (
        <p className="mt-3 text-ink-muted">The store cannot take payments at present.</p>
      ) : provider.sandbox ? (
        <div className="mt-3">
          <SimulatorNote past={payment.paid !== null} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The shipment of an order: what has happened to it, and nothing about when it will arrive.
 * The store has agreed no delivery time with a carrier, so none is stated.
 */
export function ShipmentFacts({ shipment }: { shipment: Shipment }) {
  return (
    <div data-testid="shipment-facts">
      <DetailList
        items={[
          ['Shipment', SHIPMENT_STATE_LABELS[shipment.state]],
          ['Packing began', formatDateTimeIST(shipment.createdAt)],
          [
            'Carrier',
            // The carrier simulator made the name and the reference up.
            shipment.simulated && shipment.carrier !== null ? (
              <>
                {shipment.carrier} <Badge tone="demo">Demo</Badge>
              </>
            ) : (
              shipment.carrier
            ),
          ],
          [
            'Carrier’s reference',
            shipment.trackingRef === null ? null : (
              <span className="font-mono">{shipment.trackingRef}</span>
            ),
          ],
          ['Sent', shipment.shippedAt === null ? null : formatDateTimeIST(shipment.shippedAt)],
          [
            'Delivered',
            shipment.deliveredAt === null ? null : formatDateTimeIST(shipment.deliveredAt),
          ],
        ]}
      />
      <p className="mt-3 text-sm text-ink-muted">
        The store states no delivery time: none has been agreed with a carrier.
      </p>
    </div>
  );
}

/**
 * The refunds of an order, each with its amount, where it stands and why it was made. With
 * none it says so.
 */
export function RefundList({ refunds }: { refunds: readonly Refund[] }) {
  if (refunds.length === 0) {
    return <p className="text-ink-muted">No refund has been made for this order.</p>;
  }
  return (
    <ul className="divide-y divide-border" data-testid="refunds">
      {refunds.map((refund) => (
        <li
          key={refund.id}
          className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 py-3"
        >
          <div className="min-w-0">
            <p className="font-semibold">{REFUND_STATUS_LABELS[refund.status]}</p>
            <p className="text-ink-muted">{REFUND_REASON_LABELS[refund.reason]}</p>
            <p className="text-sm text-ink-muted">
              {refund.status === 'processed' && refund.processedAt !== null
                ? `Asked for ${formatDateTimeIST(refund.createdAt)}. Confirmed ${formatDateTimeIST(refund.processedAt)}`
                : `Asked for ${formatDateTimeIST(refund.createdAt)}`}
            </p>
          </div>
          <p className="font-semibold" data-testid="refund-amount">
            {formatMoney(refund.amount)}
          </p>
        </li>
      ))}
    </ul>
  );
}
