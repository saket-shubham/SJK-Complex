import {
  ORDER_STATUS_LABELS,
  PAYMENT_PROVIDER_LABELS,
  PAYMENT_REVIEW_LABELS,
  PAYMENT_STATUS_LABELS,
  REFUND_REASON_LABELS,
  REFUND_STATUS_LABELS,
  RETURN_STATE_LABELS,
  SHIPMENT_STATE_LABELS,
  type AdminOrderHistoryEntry,
  type AdminPaymentAttempt,
  type AdminRefund,
  type OrderStatus,
  type PaymentProviderName,
  type PaymentStatus,
  type RefundStatus,
  type ReturnState,
  type ShipmentState,
} from '@app/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { StatusPill, type Tone } from '~/components/status-pill';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, EmptyState } from '~/components/ui/feedback';
import { DataTable, type Column } from '~/components/ui/table';
import { formatDateTimeIST, formatMoney } from '~/lib/format';

// What the staff pages of orders, shipments and returns share: how each record stands, the
// attempts to pay for an order, its refunds and its history. They draw what the server sent:
// no amount is added, subtracted or compared with another here.

// Orange is for where staff have something to do, green for where it is done.
const ORDER_TONES: Record<OrderStatus, Tone> = {
  pending_payment: 'neutral',
  confirmed: 'warning',
  processing: 'warning',
  shipped: 'neutral',
  delivered: 'success',
  cancelled: 'danger',
  expired: 'neutral',
};

/** Where an order stands, as a label that does not rely on colour. */
export function OrderStatusPill({ status }: { status: OrderStatus }) {
  return <StatusPill tone={ORDER_TONES[status]}>{ORDER_STATUS_LABELS[status]}</StatusPill>;
}

const PAYMENT_TONES: Record<PaymentStatus, Tone> = {
  initiated: 'neutral',
  captured: 'success',
  failed: 'danger',
  expired: 'neutral',
};

/** Where one attempt to pay stands. */
export function PaymentStatusPill({ status }: { status: PaymentStatus }) {
  return <StatusPill tone={PAYMENT_TONES[status]}>{PAYMENT_STATUS_LABELS[status]}</StatusPill>;
}

const REFUND_TONES: Record<RefundStatus, Tone> = {
  pending: 'warning',
  processed: 'success',
  failed: 'danger',
};

/** Where a refund stands. */
export function RefundStatusPill({ status }: { status: RefundStatus }) {
  return <StatusPill tone={REFUND_TONES[status]}>{REFUND_STATUS_LABELS[status]}</StatusPill>;
}

const SHIPMENT_TONES: Record<ShipmentState, Tone> = {
  preparing: 'warning',
  shipped: 'neutral',
  delivered: 'success',
  exception: 'danger',
  undelivered: 'neutral',
};

/** Where a shipment stands. */
export function ShipmentStatePill({ state }: { state: ShipmentState }) {
  return <StatusPill tone={SHIPMENT_TONES[state]}>{SHIPMENT_STATE_LABELS[state]}</StatusPill>;
}

const RETURN_TONES: Record<ReturnState, Tone> = {
  requested: 'warning',
  accepted: 'neutral',
  rejected: 'danger',
  received: 'warning',
  refunded: 'success',
};

/** Where a return stands, in the words its buyer reads. */
export function ReturnStatePill({ state }: { state: ReturnState }) {
  return <StatusPill tone={RETURN_TONES[state]}>{RETURN_STATE_LABELS[state]}</StatusPill>;
}

/** The mark of an order with a payment that waits for staff. */
export function AttentionPill() {
  return <StatusPill tone="warning">Needs attention</StatusPill>;
}

/** A reference somebody may have to read out or type: an order's, a payment's, a carrier's. */
export function Reference({ children }: { children: string }) {
  return <span className="font-mono wrap-anywhere">{children}</span>;
}

/** Something a record does not have, said in words and set back from what it does have. */
function Missing({ children }: { children: string }) {
  return <span className="text-ink-muted">{children}</span>;
}

// Every provider is listed, so that a new one cannot be added without deciding this.
const MOVES_NO_MONEY: Record<PaymentProviderName, boolean> = { simulator: true };

/** True when one of these payments went through a provider that moves no real money. */
export function anyPaymentIsSimulated(payments: readonly AdminPaymentAttempt[]): boolean {
  return payments.some((payment) => MOVES_NO_MONEY[payment.provider]);
}

/** True for a payment that waits for staff and of which something can still be refunded. */
export function canBeRefundedByStaff(payment: AdminPaymentAttempt): boolean {
  return payment.review !== null && payment.refundable.amountMinor > 0;
}

const PAYMENT_COLUMNS: readonly Column<AdminPaymentAttempt>[] = [
  {
    key: 'provider',
    header: 'Paid through',
    rowHeader: true,
    cell: (payment) => (
      <>
        {PAYMENT_PROVIDER_LABELS[payment.provider]}
        <span className="block font-normal text-ink-muted">
          Started {formatDateTimeIST(payment.createdAt)}
        </span>
      </>
    ),
  },
  {
    key: 'reference',
    header: "Provider's reference",
    cell: (payment) => <Reference>{payment.providerRef}</Reference>,
  },
  {
    key: 'status',
    header: 'Status',
    cell: (payment) => (
      <>
        <PaymentStatusPill status={payment.status} />
        {payment.review !== null ? (
          <>
            <span className="mt-2 block">
              <StatusPill tone="warning">Waits for staff</StatusPill>
            </span>
            <span className="mt-1 block">{PAYMENT_REVIEW_LABELS[payment.review]}</span>
          </>
        ) : null}
      </>
    ),
  },
  {
    key: 'asked',
    header: 'Asked for',
    align: 'right',
    nowrap: true,
    cell: (payment) => formatMoney(payment.amount),
  },
  {
    key: 'received',
    header: 'Received',
    align: 'right',
    nowrap: true,
    cell: (payment) =>
      payment.captured === null ? (
        <Missing>Nothing</Missing>
      ) : (
        <>
          {formatMoney(payment.captured)}
          {payment.capturedAt !== null ? (
            <span className="block text-ink-muted">{formatDateTimeIST(payment.capturedAt)}</span>
          ) : null}
        </>
      ),
  },
  {
    key: 'refunded',
    header: 'Refunded',
    align: 'right',
    nowrap: true,
    cell: (payment) => formatMoney(payment.refunded),
  },
  {
    key: 'refundable',
    header: 'Can still be refunded',
    align: 'right',
    nowrap: true,
    cell: (payment) => formatMoney(payment.refundable),
  },
];

/**
 * Every attempt to pay for an order: through whom, under which reference, where it stands
 * and its amounts as the server gave them. The store holds references and amounts only,
 * never anything about a card or an account.
 */
export function PaymentsTable({ payments }: { payments: readonly AdminPaymentAttempt[] }) {
  return (
    <div data-testid="payments">
      <DataTable
        caption={`${payments.length} ${payments.length === 1 ? 'attempt' : 'attempts'} to pay`}
        columns={PAYMENT_COLUMNS}
        rows={payments}
        rowKey={(payment) => payment.id}
        empty="Nobody has tried to pay for this order."
      />
      {anyPaymentIsSimulated(payments) ? (
        <p className="mt-3 max-w-prose text-sm text-ink-muted">
          The payment simulator moves no money: these amounts are for testing, and a refund through
          it returns nothing to anybody.
        </p>
      ) : null}
    </div>
  );
}

/**
 * The warning for a payment that was received and could not be used for its order. It says
 * why, and what of it is left to refund; the form that refunds it goes beneath, as `children`.
 */
export function PaymentReviewNotice({
  payment,
  children,
}: {
  payment: AdminPaymentAttempt;
  children?: ReactNode;
}) {
  if (payment.review === null) return null;
  return (
    <div data-testid="payment-review">
      <Alert tone="warning" title={PAYMENT_REVIEW_LABELS[payment.review]}>
        <p>
          Payment <Reference>{payment.providerRef}</Reference>
          {payment.captured !== null ? `: ${formatMoney(payment.captured)} was received` : ''}.{' '}
          {canBeRefundedByStaff(payment)
            ? `${formatMoney(payment.refundable)} of it can still be refunded.`
            : 'Nothing of it is left to refund.'}
        </p>
      </Alert>
      {children !== undefined ? <div className="mt-4">{children}</div> : null}
    </div>
  );
}

const REFUND_COLUMNS: readonly Column<AdminRefund>[] = [
  {
    key: 'asked',
    header: 'Asked for on',
    rowHeader: true,
    nowrap: true,
    cell: (refund) => formatDateTimeIST(refund.createdAt),
  },
  {
    key: 'amount',
    header: 'Amount',
    align: 'right',
    nowrap: true,
    cell: (refund) => formatMoney(refund.amount),
  },
  {
    key: 'status',
    header: 'Status',
    cell: (refund) => (
      <>
        <RefundStatusPill status={refund.status} />
        {refund.processedAt !== null ? (
          <span className="mt-1 block text-ink-muted">
            Confirmed {formatDateTimeIST(refund.processedAt)}
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'reason',
    header: 'Reason',
    cell: (refund) => (
      <>
        {REFUND_REASON_LABELS[refund.reason]}
        {refund.note !== null ? (
          <span className="block wrap-anywhere text-ink-muted">{refund.note}</span>
        ) : null}
        {refund.returnId !== null ? (
          <Link to={`/admin/returns/${refund.returnId}`} className={`${TEXT_LINK} block`}>
            See the return
          </Link>
        ) : null}
      </>
    ),
  },
  {
    key: 'by',
    header: 'Asked for by',
    cell: (refund) =>
      refund.requestedBy === null ? (
        <Missing>The system</Missing>
      ) : (
        <span className="wrap-anywhere">{refund.requestedBy}</span>
      ),
  },
  {
    key: 'reference',
    header: "Provider's reference",
    cell: (refund) =>
      refund.providerRef === null ? (
        <Missing>None yet</Missing>
      ) : (
        <Reference>{refund.providerRef}</Reference>
      ),
  },
];

/** The refunds of an order: how much, where each stands, why, and who asked for it. */
export function RefundsTable({ refunds }: { refunds: readonly AdminRefund[] }) {
  return (
    <div data-testid="refunds">
      <DataTable
        caption={`${refunds.length} ${refunds.length === 1 ? 'refund' : 'refunds'}`}
        columns={REFUND_COLUMNS}
        rows={refunds}
        rowKey={(refund) => refund.id}
        empty="Nothing has been refunded for this order."
      />
    </div>
  );
}

/** Who took a step of an order's history: the buyer, a named member of staff or the system. */
export function historyActor(entry: Pick<AdminOrderHistoryEntry, 'by' | 'actorName'>): string {
  if (entry.by === 'buyer') return 'The buyer';
  if (entry.by === 'system') return 'The system';
  return entry.actorName ?? 'The store';
}

const HISTORY_COLUMNS: readonly Column<AdminOrderHistoryEntry>[] = [
  {
    key: 'at',
    header: 'When',
    nowrap: true,
    cell: (entry) => formatDateTimeIST(entry.at),
  },
  {
    key: 'from',
    header: 'From',
    cell: (entry) =>
      entry.from === null ? <Missing>A new order</Missing> : ORDER_STATUS_LABELS[entry.from],
  },
  {
    key: 'to',
    header: 'To',
    rowHeader: true,
    cell: (entry) => ORDER_STATUS_LABELS[entry.status],
  },
  {
    key: 'by',
    header: 'By',
    cell: (entry) => <span className="wrap-anywhere">{historyActor(entry)}</span>,
  },
  {
    key: 'reason',
    header: 'Reason',
    cell: (entry) =>
      entry.reason === null ? (
        <Missing>None given</Missing>
      ) : (
        <span className="wrap-anywhere">{entry.reason}</span>
      ),
  },
];

/**
 * Every step an order has taken, in the order the server sent them: from which state to
 * which, when, by whom and why. A step is never changed or removed.
 */
export function OrderHistory({ entries }: { entries: readonly AdminOrderHistoryEntry[] }) {
  return (
    <div data-testid="order-history">
      <DataTable
        caption={`${entries.length} ${entries.length === 1 ? 'step' : 'steps'}`}
        columns={HISTORY_COLUMNS}
        rows={entries}
        // A step is known by its place: two steps can share a state and, in a test, a moment.
        rowKey={(entry) => `${entries.indexOf(entry)}`}
      />
    </div>
  );
}

interface EmptyListProps {
  /** How many records the list has on all its pages together, as it is filtered now. */
  total: number;
  /** Whether the list is narrowed by a filter or a search. */
  filtered: boolean;
  /** The first page of the list as it is filtered now. */
  firstPage: string;
  /** The list with nothing chosen. */
  everything: string;
  /** The heading when the filter leaves nothing: "No order matches". */
  noMatch: string;
  /** The words of the link back to the whole list: "Show every order". */
  showAll: string;
  /** The heading when there is nothing at all: "There are no orders yet". */
  nothing: string;
  /** Said under `nothing`. */
  children?: ReactNode;
  /** The heading level that fits where the box stands. `h2` on a page whose list it replaces. */
  heading?: 'h2' | 'h3' | 'h4';
}

/**
 * Shown in place of a staff list that has no rows, and says which of three things that
 * means: nothing matches the filter, there is nothing at all, or the page number in the
 * address is past the end of a list that does have rows.
 */
export function EmptyList({
  total,
  filtered,
  firstPage,
  everything,
  noMatch,
  showAll,
  nothing,
  children,
  heading = 'h2',
}: EmptyListProps) {
  if (total > 0) {
    return (
      <EmptyState
        heading={heading}
        title="This page of the list is empty"
        actions={
          <ButtonLink to={firstPage} variant="secondary">
            Go to the first page
          </ButtonLink>
        }
      >
        <p>The list has fewer pages than the number in the address.</p>
      </EmptyState>
    );
  }
  if (filtered) {
    return (
      <EmptyState
        heading={heading}
        title={noMatch}
        actions={
          <ButtonLink to={everything} variant="secondary">
            {showAll}
          </ButtonLink>
        }
      >
        <p>Nothing fits what is chosen above.</p>
      </EmptyState>
    );
  }
  return (
    <EmptyState heading={heading} title={nothing}>
      {children}
    </EmptyState>
  );
}
