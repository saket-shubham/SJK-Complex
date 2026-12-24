import type { OrderPayment, OrderTimelineEntry, Refund, Shipment } from '@app/contracts';

// Made-up facts about an order, for the examples on /design-system and for the tests of the
// components. They are no order of the store's: the references are marked as examples.

const inr = (rupees: number) => ({ amountMinor: rupees * 100, currency: 'INR' as const });

/** An order that was placed, paid for, packed, sent and delivered. */
export const EXAMPLE_TIMELINE: readonly OrderTimelineEntry[] = [
  { status: 'pending_payment', at: '2026-12-14T04:30:00.000Z', by: 'buyer' },
  { status: 'confirmed', at: '2026-12-14T04:32:00.000Z', by: 'system' },
  { status: 'processing', at: '2026-12-14T09:00:00.000Z', by: 'store' },
  { status: 'shipped', at: '2026-12-15T06:15:00.000Z', by: 'store' },
  { status: 'delivered', at: '2026-12-17T08:45:00.000Z', by: 'store' },
];

/** Paid through the simulator, with part of it refunded and part on its way back. */
export const EXAMPLE_PAYMENT: OrderPayment = {
  state: 'paid',
  canPay: false,
  provider: { name: 'simulator', label: 'Payment simulator', sandbox: true },
  paid: inr(940),
  paidAt: '2026-12-14T04:32:00.000Z',
  refunded: inr(180),
  refundPending: inr(320),
};

/** Not paid for yet, where no payment provider is set up. */
export const EXAMPLE_PAYMENT_UNAVAILABLE: OrderPayment = {
  state: 'unpaid',
  canPay: false,
  provider: null,
  paid: null,
  paidAt: null,
  refunded: inr(0),
  refundPending: inr(0),
};

export const EXAMPLE_SHIPMENT: Shipment = {
  state: 'shipped',
  carrier: 'Example Carriers',
  trackingRef: 'EXAMPLE-12345',
  createdAt: '2026-12-14T09:00:00.000Z',
  shippedAt: '2026-12-15T06:15:00.000Z',
  deliveredAt: null,
  simulated: false,
  events: [],
};

export const EXAMPLE_REFUNDS: readonly Refund[] = [
  {
    id: '0193e7a0-0000-7000-8000-00000000e001',
    amount: inr(180),
    status: 'processed',
    reason: 'return',
    createdAt: '2026-12-18T05:00:00.000Z',
    processedAt: '2026-12-18T05:01:00.000Z',
  },
  {
    id: '0193e7a0-0000-7000-8000-00000000e002',
    amount: inr(320),
    status: 'pending',
    reason: 'return',
    createdAt: '2026-12-19T10:30:00.000Z',
    processedAt: null,
  },
];
