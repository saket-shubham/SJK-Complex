import { ORDER_PAYMENT_STATES, type OrderPayment } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readableText } from '~/test/readable-text';
import {
  OrderTimeline,
  PaymentFacts,
  paymentStateText,
  RefundList,
  ShipmentFacts,
  SimulatorNote,
} from './order-progress';
import {
  EXAMPLE_PAYMENT,
  EXAMPLE_PAYMENT_UNAVAILABLE,
  EXAMPLE_REFUNDS,
  EXAMPLE_SHIPMENT,
  EXAMPLE_TIMELINE,
} from './order-progress.examples';

const inr = (rupees: number) => ({ amountMinor: rupees * 100, currency: 'INR' as const });

/** Waiting for payment through the simulator: nothing received, nothing refunded. */
const UNPAID: OrderPayment = {
  state: 'unpaid',
  canPay: true,
  provider: { name: 'simulator', label: 'Payment simulator', sandbox: true },
  paid: null,
  paidAt: null,
  refunded: inr(0),
  refundPending: inr(0),
};

/** A promise of when something will arrive, in any of the ways a page might word one. */
const DELIVERY_TIME = /\b(days?|hours?|tomorrow|arrives?|expected|estimated|within)\b/i;

describe('OrderTimeline', () => {
  it('lists the steps in the order given, each with when it happened', () => {
    render(<OrderTimeline entries={EXAMPLE_TIMELINE} />);
    const steps = within(screen.getByTestId('order-timeline')).getAllByRole('listitem');
    expect(steps.map((step) => readableText(step))).toEqual([
      'Order placed 14 Dec 2026, 10:00 IST, by you',
      'Payment received, order confirmed 14 Dec 2026, 10:02 IST',
      'Packing began 14 Dec 2026, 14:30 IST, by the store',
      'Handed to the carrier 15 Dec 2026, 11:45 IST, by the store',
      'Delivered 17 Dec 2026, 14:15 IST, by the store',
    ]);
  });

  it('is an ordered list, so that a screen reader says how many steps there are', () => {
    render(<OrderTimeline entries={EXAMPLE_TIMELINE} />);
    expect(screen.getByTestId('order-timeline').tagName).toBe('OL');
  });

  it('names nobody for a step the system took by itself', () => {
    render(
      <OrderTimeline
        entries={[
          { status: 'pending_payment', at: '2026-12-14T04:30:00.000Z', by: 'buyer' },
          { status: 'expired', at: '2026-12-14T05:00:00.000Z', by: 'system' },
        ]}
      />,
    );
    const [, lapsed] = screen.getAllByRole('listitem');
    expect(readableText(lapsed as HTMLElement)).toBe(
      'Lapsed: not paid for in time 14 Dec 2026, 10:30 IST',
    );
  });

  it('says who cancelled an order', () => {
    render(
      <OrderTimeline
        entries={[
          { status: 'cancelled', at: '2026-12-14T05:00:00.000Z', by: 'buyer' },
          { status: 'cancelled', at: '2026-12-14T05:00:00.000Z', by: 'store' },
        ]}
      />,
    );
    const steps = screen.getAllByRole('listitem').map((step) => readableText(step));
    expect(steps[0]).toMatch(/^Cancelled .*, by you$/);
    expect(steps[1]).toMatch(/^Cancelled .*, by the store$/);
  });

  it('lists only what has happened: nothing still to come, and no time for it', () => {
    const { container } = render(<OrderTimeline entries={EXAMPLE_TIMELINE.slice(0, 2)} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(readableText(container)).not.toMatch(DELIVERY_TIME);
  });
});

describe('SimulatorNote', () => {
  it('says plainly that it is a simulator and that no money moves', () => {
    const { unmount } = render(<SimulatorNote />);
    expect(readableText(screen.getByTestId('simulator-note'))).toBe(
      'Demo Payments on this build go through a payment simulator. No money moves.',
    );
    unmount();

    render(<SimulatorNote past />);
    expect(readableText(screen.getByTestId('simulator-note'))).toBe(
      'Demo This payment went through a payment simulator. No money moved.',
    );
  });
});

describe('paymentStateText', () => {
  it('has a sentence for every state that needs explaining', () => {
    expect(paymentStateText('in_progress')).toMatch(/has not heard from the payment provider/);
    expect(paymentStateText('failed')).toBe(
      'The last payment did not go through. Nothing was taken.',
    );
    expect(paymentStateText('expired')).toBe(
      'The last payment was not finished. Nothing was taken.',
    );
    expect(paymentStateText('under_review')).toMatch(
      /could not be used for this order as it stands\. The store will refund it\. You need do nothing\.$/,
    );
    expect(paymentStateText('unpaid')).toBeNull();
    expect(paymentStateText('paid')).toBeNull();
  });

  it('calls nothing paid: only the server’s own state says that', () => {
    for (const state of ORDER_PAYMENT_STATES) {
      expect(paymentStateText(state) ?? '', state).not.toMatch(/\bpaid\b/i);
    }
  });
});

describe('PaymentFacts', () => {
  it('shows the state, what was received and when, and what went back, as the server sent them', () => {
    render(<PaymentFacts payment={EXAMPLE_PAYMENT} />);
    const text = readableText(screen.getByTestId('payment-facts'));
    expect(screen.getByTestId('payment-state')).toHaveTextContent('Paid');
    expect(text).toContain('Amount received ₹940');
    expect(text).toContain('Received 14 Dec 2026, 10:02 IST');
    expect(text).toContain('Payment provider Payment simulator');
    expect(text).toContain('Refunded ₹180');
    expect(text).toContain('Refund on its way ₹320');
  });

  it('says that a payment through the simulator moved no money', () => {
    render(<PaymentFacts payment={EXAMPLE_PAYMENT} />);
    expect(screen.getByTestId('simulator-note')).toHaveTextContent(
      'This payment went through a payment simulator. No money moved.',
    );
  });

  it('claims no payment for an order that is not paid for', () => {
    render(<PaymentFacts payment={UNPAID} />);
    const text = readableText(screen.getByTestId('payment-facts'));
    expect(screen.getByTestId('payment-state')).toHaveTextContent('Not paid');
    expect(text).not.toMatch(/Amount received|Refunded|Refund on its way|₹/);
    expect(screen.getByTestId('simulator-note')).toHaveTextContent(
      'Payments on this build go through a payment simulator. No money moves.',
    );
  });

  it.each(['in_progress', 'failed', 'expired', 'under_review'] as const)(
    'explains the state "%s" in a sentence',
    (state) => {
      render(<PaymentFacts payment={{ ...UNPAID, state }} />);
      expect(screen.getByTestId('payment-facts')).toHaveTextContent(paymentStateText(state) ?? '');
    },
  );

  it('says that the store cannot take payments where no provider is set up', () => {
    render(<PaymentFacts payment={EXAMPLE_PAYMENT_UNAVAILABLE} />);
    const text = readableText(screen.getByTestId('payment-facts'));
    expect(text).toContain('The store cannot take payments at present.');
    expect(text).not.toContain('Payment provider');
    expect(screen.queryByTestId('simulator-note')).toBeNull();
  });

  it('adds no simulator note for a provider that moves real money', () => {
    render(
      <PaymentFacts
        payment={{
          ...UNPAID,
          provider: { name: 'simulator', label: 'A real provider', sandbox: false },
        }}
      />,
    );
    expect(screen.queryByTestId('simulator-note')).toBeNull();
  });

  it('shows the amounts it was given, never one worked out from the others', () => {
    // Figures that do not add up: each is shown as sent.
    render(
      <PaymentFacts
        payment={{ ...EXAMPLE_PAYMENT, paid: inr(100), refunded: inr(700), refundPending: inr(0) }}
      />,
    );
    const text = readableText(screen.getByTestId('payment-facts'));
    expect(text).toContain('Amount received ₹100');
    expect(text).toContain('Refunded ₹700');
    expect(text).not.toContain('Refund on its way');
  });
});

describe('ShipmentFacts', () => {
  it('shows what has happened to the shipment, with the carrier and its reference', () => {
    render(<ShipmentFacts shipment={EXAMPLE_SHIPMENT} />);
    const text = readableText(screen.getByTestId('shipment-facts'));
    expect(text).toContain('Shipment Sent');
    expect(text).toContain('Packing began 14 Dec 2026, 14:30 IST');
    expect(text).toContain('Carrier Example Carriers');
    expect(text).toContain('Carrier’s reference EXAMPLE-12345');
    expect(text).toContain('Sent 15 Dec 2026, 11:45 IST');
    expect(text).toContain('Delivered —');
  });

  it('shows a dash for what is not known yet, while the goods are being packed', () => {
    render(
      <ShipmentFacts
        shipment={{
          ...EXAMPLE_SHIPMENT,
          state: 'preparing',
          carrier: null,
          trackingRef: null,
          shippedAt: null,
        }}
      />,
    );
    const text = readableText(screen.getByTestId('shipment-facts'));
    expect(text).toContain('Shipment Being packed');
    expect(text).toContain('Carrier —');
    expect(text).toContain('Carrier’s reference —');
    expect(text).toContain('Sent —');
  });

  it('states no delivery time, and says that the store states none', () => {
    render(<ShipmentFacts shipment={EXAMPLE_SHIPMENT} />);
    const text = readableText(screen.getByTestId('shipment-facts'));
    const sentence = 'The store states no delivery time: none has been agreed with a carrier.';
    expect(text).toContain(sentence);
    expect(text.replace(sentence, '')).not.toMatch(DELIVERY_TIME);
  });
});

describe('RefundList', () => {
  it('lists each refund with its amount, where it stands and why it was made', () => {
    render(<RefundList refunds={EXAMPLE_REFUNDS} />);
    const rows = within(screen.getByTestId('refunds')).getAllByRole('listitem');
    expect(rows.map((row) => readableText(row))).toEqual([
      'Refunded Goods were returned Asked for 18 Dec 2026, 10:30 IST. Confirmed 18 Dec 2026, 10:31 IST ₹180',
      'On its way Goods were returned Asked for 19 Dec 2026, 16:00 IST ₹320',
    ]);
  });

  it('does not call a refund confirmed that the provider refused', () => {
    render(
      <RefundList
        refunds={[
          {
            ...(EXAMPLE_REFUNDS[0] as (typeof EXAMPLE_REFUNDS)[number]),
            status: 'failed',
            reason: 'order_cancelled',
          },
        ]}
      />,
    );
    const text = readableText(screen.getByTestId('refunds'));
    expect(text).toContain('Could not be refunded');
    expect(text).toContain('The order was cancelled');
    expect(text).not.toContain('Confirmed');
  });

  it('says so when there is none', () => {
    render(<RefundList refunds={[]} />);
    expect(screen.getByText('No refund has been made for this order.')).toBeInTheDocument();
    expect(screen.queryByTestId('refunds')).toBeNull();
  });
});
