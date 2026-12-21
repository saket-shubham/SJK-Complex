import {
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  PAYMENT_REVIEW_LABELS,
  RETURN_STATE_LABELS,
  RETURN_STATES,
  SHIPMENT_STATE_LABELS,
  SHIPMENT_STATES,
  type AdminOrderHistoryEntry,
  type AdminPaymentAttempt,
  type AdminRefund,
} from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { readableText } from '~/test/readable-text';
import {
  AttentionPill,
  EmptyList,
  OrderHistory,
  OrderStatusPill,
  PaymentReviewNotice,
  PaymentsTable,
  RefundsTable,
  ReturnStatePill,
  ShipmentStatePill,
  anyPaymentIsSimulated,
  canBeRefundedByStaff,
  historyActor,
} from './orders';
import { ExampleOrderHistory, ExampleOrderPayments, ExampleOrderStates } from './orders-examples';

const inr = (rupees: number) => ({
  amountMinor: Math.round(rupees * 100),
  currency: 'INR' as const,
});

const PAYMENT: AdminPaymentAttempt = {
  id: '0193e7a0-0000-7000-8000-0000000000e1',
  provider: 'simulator',
  providerRef: 'sim_pay_4f7a',
  status: 'captured',
  amount: inr(620),
  captured: inr(620),
  refunded: inr(0),
  refundable: inr(620),
  review: null,
  createdAt: '2026-12-19T08:30:00.000Z',
  capturedAt: '2026-12-19T08:35:00.000Z',
};
const LATE: AdminPaymentAttempt = {
  ...PAYMENT,
  id: '0193e7a0-0000-7000-8000-0000000000e2',
  providerRef: 'sim_pay_9c21',
  review: 'late_capture',
};

const REFUND: AdminRefund = {
  id: '0193e7a0-0000-7000-8000-0000000000f1',
  paymentId: LATE.id,
  amount: inr(620),
  status: 'pending',
  reason: 'payment_not_matched',
  createdAt: '2026-12-19T09:10:00.000Z',
  processedAt: null,
  providerRef: null,
  requestedBy: 'Meera Staff',
  note: 'Paid after the order had lapsed.',
  returnId: null,
};

const STEP: AdminOrderHistoryEntry = {
  from: 'confirmed',
  status: 'processing',
  at: '2026-12-19T10:02:00.000Z',
  by: 'store',
  actorName: 'Meera Staff',
  reason: null,
};

const inRouter = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('the pills', () => {
  it('name every state of an order, a shipment and a return in words', () => {
    for (const status of ORDER_STATUSES) {
      const { unmount } = render(<OrderStatusPill status={status} />);
      expect(screen.getByText(ORDER_STATUS_LABELS[status])).toBeInTheDocument();
      unmount();
    }
    for (const state of SHIPMENT_STATES) {
      const { unmount } = render(<ShipmentStatePill state={state} />);
      expect(screen.getByText(SHIPMENT_STATE_LABELS[state])).toBeInTheDocument();
      unmount();
    }
    for (const state of RETURN_STATES) {
      const { unmount } = render(<ReturnStatePill state={state} />);
      expect(screen.getByText(RETURN_STATE_LABELS[state])).toBeInTheDocument();
      unmount();
    }
  });

  it('mark an order that waits for staff', () => {
    render(<AttentionPill />);
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
  });
});

describe('canBeRefundedByStaff', () => {
  it('is true only for a payment that waits for staff and has something left', () => {
    expect(canBeRefundedByStaff(LATE)).toBe(true);
    expect(canBeRefundedByStaff(PAYMENT)).toBe(false);
    expect(canBeRefundedByStaff({ ...LATE, refunded: inr(620), refundable: inr(0) })).toBe(false);
  });
});

describe('PaymentsTable', () => {
  it('shows each attempt with its reference, its status and the amounts the server gave', () => {
    render(<PaymentsTable payments={[PAYMENT]} />);
    const row = screen.getByRole('row', { name: /sim_pay_4f7a/ });
    const cells = within(row).getAllByRole('cell');
    expect(within(row).getByRole('rowheader')).toHaveTextContent('Payment simulator');
    expect(cells[0]).toHaveTextContent('sim_pay_4f7a');
    expect(cells[1]).toHaveTextContent('Received');
    expect(cells[2]).toHaveTextContent('₹620');
    expect(cells[3]).toHaveTextContent('₹620');
    expect(cells[4]).toHaveTextContent('₹0');
    expect(cells[5]).toHaveTextContent('₹620');
  });

  it('shows what was sent as still refundable, never the difference of two other figures', () => {
    // Figures that do not add up: the page shows the server's own, as they are.
    render(<PaymentsTable payments={[{ ...PAYMENT, refunded: inr(100), refundable: inr(50) }]} />);
    const cells = within(screen.getByRole('row', { name: /sim_pay_4f7a/ })).getAllByRole('cell');
    expect(cells[4]).toHaveTextContent('₹100');
    expect(cells[5]).toHaveTextContent('₹50');
  });

  it('says "Nothing" for an attempt that received no money', () => {
    render(
      <PaymentsTable
        payments={[{ ...PAYMENT, status: 'failed', captured: null, capturedAt: null }]}
      />,
    );
    const cells = within(screen.getByRole('row', { name: /sim_pay_4f7a/ })).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('Failed');
    expect(cells[3]).toHaveTextContent('Nothing');
  });

  it('says in words that a payment waits for staff, and why', () => {
    render(<PaymentsTable payments={[PAYMENT, LATE]} />);
    const waiting = screen.getByRole('row', { name: /sim_pay_9c21/ });
    expect(waiting).toHaveTextContent('Waits for staff');
    expect(waiting).toHaveTextContent(PAYMENT_REVIEW_LABELS.late_capture);
    expect(screen.getByRole('row', { name: /sim_pay_4f7a/ })).not.toHaveTextContent(
      'Waits for staff',
    );
  });

  it('says plainly that the simulator moves no money', () => {
    expect(anyPaymentIsSimulated([PAYMENT])).toBe(true);
    expect(anyPaymentIsSimulated([])).toBe(false);
    render(<PaymentsTable payments={[PAYMENT]} />);
    expect(screen.getByTestId('payments')).toHaveTextContent(
      'The payment simulator moves no money',
    );
  });

  it('says that nobody has tried to pay when there is no attempt', () => {
    render(<PaymentsTable payments={[]} />);
    expect(screen.getByText('Nobody has tried to pay for this order.')).toBeInTheDocument();
    expect(screen.getByTestId('payments')).not.toHaveTextContent('simulator');
  });

  it('holds nothing about a card or an account', () => {
    const { container } = render(<PaymentsTable payments={[PAYMENT, LATE]} />);
    expect(readableText(container)).not.toMatch(/\b(card number|cvv|expiry date|upi id)\b/i);
  });
});

describe('PaymentReviewNotice', () => {
  it('says why the payment waits and what of it can still be refunded, as the server sent it', () => {
    render(<PaymentReviewNotice payment={{ ...LATE, refundable: inr(500) }} />);
    const notice = screen.getByTestId('payment-review');
    expect(notice).toHaveTextContent(PAYMENT_REVIEW_LABELS.late_capture);
    expect(notice).toHaveTextContent('Payment sim_pay_9c21: ₹620 was received.');
    expect(notice).toHaveTextContent('₹500 of it can still be refunded.');
  });

  it('says that nothing is left once the payment has been refunded', () => {
    render(<PaymentReviewNotice payment={{ ...LATE, refunded: inr(620), refundable: inr(0) }} />);
    expect(screen.getByTestId('payment-review')).toHaveTextContent(
      'Nothing of it is left to refund.',
    );
  });

  it('puts the form it is given beneath the warning', () => {
    render(
      <PaymentReviewNotice payment={LATE}>
        <button type="button">Refund this payment</button>
      </PaymentReviewNotice>,
    );
    expect(
      within(screen.getByTestId('payment-review')).getByRole('button', {
        name: 'Refund this payment',
      }),
    ).toBeInTheDocument();
  });

  it('shows nothing for a payment that does not wait for staff', () => {
    const { container } = render(<PaymentReviewNotice payment={PAYMENT} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('RefundsTable', () => {
  it('shows the amount, the status, the reason, the note and who asked', () => {
    inRouter(<RefundsTable refunds={[REFUND]} />);
    const row = within(screen.getByTestId('refunds')).getAllByRole('row')[1] as HTMLElement;
    expect(row).toHaveTextContent('19 Dec 2026, 14:40 IST');
    expect(row).toHaveTextContent('₹620');
    expect(row).toHaveTextContent('On its way');
    expect(row).toHaveTextContent('The payment could not be used for the order');
    expect(row).toHaveTextContent('Paid after the order had lapsed.');
    expect(row).toHaveTextContent('Meera Staff');
    expect(row).toHaveTextContent('None yet');
  });

  it('names the system for a refund nobody asked for by hand, and links to the return it is for', () => {
    const returnId = '0193e7a0-0000-7000-8000-0000000000c1';
    inRouter(
      <RefundsTable
        refunds={[
          {
            ...REFUND,
            reason: 'return',
            status: 'processed',
            processedAt: '2026-12-20T05:00:00.000Z',
            providerRef: 'sim_ref_77',
            requestedBy: null,
            note: null,
            returnId,
          },
        ]}
      />,
    );
    const row = within(screen.getByTestId('refunds')).getAllByRole('row')[1] as HTMLElement;
    expect(row).toHaveTextContent('The system');
    expect(row).toHaveTextContent('Refunded');
    expect(row).toHaveTextContent('Confirmed 20 Dec 2026, 10:30 IST');
    expect(row).toHaveTextContent('sim_ref_77');
    expect(within(row).getByRole('link', { name: 'See the return' })).toHaveAttribute(
      'href',
      `/admin/returns/${returnId}`,
    );
  });

  it('says that nothing has been refunded when there is no refund', () => {
    inRouter(<RefundsTable refunds={[]} />);
    expect(screen.getByText('Nothing has been refunded for this order.')).toBeInTheDocument();
  });
});

describe('historyActor', () => {
  it('names the buyer, the system, and the member of staff who took a step', () => {
    expect(historyActor({ by: 'buyer', actorName: null })).toBe('The buyer');
    expect(historyActor({ by: 'system', actorName: null })).toBe('The system');
    expect(historyActor({ by: 'store', actorName: 'Meera Staff' })).toBe('Meera Staff');
    expect(historyActor({ by: 'store', actorName: null })).toBe('The store');
  });
});

describe('OrderHistory', () => {
  it('shows every step with where it came from, where it went, when, who and why', () => {
    render(
      <OrderHistory
        entries={[
          { ...STEP, from: null, status: 'pending_payment', by: 'buyer', actorName: null },
          STEP,
          {
            ...STEP,
            from: 'processing',
            status: 'cancelled',
            at: '2026-12-19T11:40:00.000Z',
            reason: 'A pack was found damaged.',
          },
        ]}
      />,
    );
    const rows = within(screen.getByTestId('order-history')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(readableText(rows[0] as HTMLElement)).toBe(
      '19 Dec 2026, 15:32 IST A new order Waiting for payment The buyer None given',
    );
    expect(readableText(rows[1] as HTMLElement)).toBe(
      '19 Dec 2026, 15:32 IST Paid, to be packed Being packed Meera Staff None given',
    );
    expect(readableText(rows[2] as HTMLElement)).toBe(
      '19 Dec 2026, 17:10 IST Being packed Cancelled Meera Staff A pack was found damaged.',
    );
  });

  it('keeps two steps that look the same apart', () => {
    render(<OrderHistory entries={[STEP, { ...STEP }]} />);
    expect(within(screen.getByTestId('order-history')).getAllByRole('row')).toHaveLength(3);
  });
});

describe('EmptyList', () => {
  const PROPS = {
    firstPage: '/admin/orders?status=shipped',
    everything: '/admin/orders',
    noMatch: 'No order matches',
    showAll: 'Show every order',
    nothing: 'There are no orders yet',
  };

  it('says that there is nothing at all, with no link that leads nowhere new', () => {
    inRouter(
      <EmptyList {...PROPS} total={0} filtered={false}>
        <p>An order appears here as soon as a buyer places one.</p>
      </EmptyList>,
    );
    expect(screen.getByRole('heading', { level: 2, name: PROPS.nothing })).toBeInTheDocument();
    expect(screen.getByText(/as soon as a buyer places one/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says that nothing matches a filter, and offers the whole list', () => {
    inRouter(<EmptyList {...PROPS} total={0} filtered />);
    expect(screen.getByRole('heading', { name: PROPS.noMatch })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: PROPS.showAll })).toHaveAttribute(
      'href',
      '/admin/orders',
    );
  });

  it('says that a page past the end is empty, and offers the first page of the same list', () => {
    inRouter(<EmptyList {...PROPS} total={3} filtered />);
    expect(
      screen.getByRole('heading', { name: 'This page of the list is empty' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/orders?status=shipped',
    );
  });

  it('takes the heading level that fits where it stands', () => {
    inRouter(<EmptyList {...PROPS} total={0} filtered heading="h4" />);
    expect(screen.getByRole('heading', { level: 4, name: PROPS.noMatch })).toBeInTheDocument();
  });
});

describe('the examples on /design-system', () => {
  it('render, and add no second-level heading to the page', () => {
    const { container } = inRouter(
      <>
        <ExampleOrderStates />
        <ExampleOrderPayments />
        <ExampleOrderHistory />
      </>,
    );
    expect(screen.getByTestId('payments')).toBeInTheDocument();
    expect(screen.getByTestId('refunds')).toBeInTheDocument();
    expect(screen.getByTestId('order-history')).toBeInTheDocument();
    expect(screen.getByTestId('payment-review')).toBeInTheDocument();
    expect(container.querySelector('h2')).toBeNull();
    expect(readableText(container)).toContain('made up');
  });
});
