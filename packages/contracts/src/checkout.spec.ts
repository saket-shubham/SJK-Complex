import { describe, expect, it } from 'vitest';
import {
  FINAL_ORDER_STATUSES,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  checkoutChoicesSchema,
  idempotencyKeySchema,
  orderCreateSchema,
  orderSchema,
  orderSummaryDocumentSchema,
} from './checkout.js';
import { PROBLEM_DEFINITIONS } from './problem.js';

const HASH = 'a'.repeat(64);

describe('placing an order', () => {
  it('needs the hash of the order that was shown and the terms accepted', () => {
    expect(orderCreateSchema.parse({ pricingHash: HASH, termsAccepted: true })).toEqual({
      pricingHash: HASH,
      termsAccepted: true,
    });
  });

  it.each([
    { pricingHash: HASH },
    { pricingHash: HASH, termsAccepted: false },
    { pricingHash: HASH, termsAccepted: 'true' },
    { pricingHash: 'A'.repeat(64), termsAccepted: true },
    { pricingHash: 'abc', termsAccepted: true },
    { termsAccepted: true },
  ])('refuses %o', (body) => {
    expect(orderCreateSchema.safeParse(body).success).toBe(false);
  });

  it('has no field for an amount, a price or a status: the browser decides none of them', () => {
    expect(Object.keys(orderCreateSchema.shape)).toEqual(['pricingHash', 'termsAccepted']);
    const parsed = orderCreateSchema.parse({
      pricingHash: HASH,
      termsAccepted: true,
      total: 1,
      status: 'paid',
      paid: true,
    });
    expect(Object.keys(parsed)).toEqual(['pricingHash', 'termsAccepted']);
  });
});

describe('idempotencyKeySchema', () => {
  it.each(['0193a5b0-0000-7000-8000-000000000000', 'abcdefghijklmnop', 'A_b-9'.repeat(4)])(
    'accepts %s',
    (key) => {
      expect(idempotencyKeySchema.safeParse(key).success).toBe(true);
    },
  );

  it.each(['', 'short', 'has a space in it!!', 'x'.repeat(65), 'key;drop table orders'])(
    'refuses %s',
    (key) => {
      expect(idempotencyKeySchema.safeParse(key).success).toBe(false);
    },
  );
});

describe('the choices kept with a cart', () => {
  it('lets each choice be left open', () => {
    const open = { shipToAddressId: null, billToAddressId: null, deliveryMethodCode: null };
    expect(checkoutChoicesSchema.parse(open)).toEqual(open);
  });

  it('refuses an address that is not a reference, and a missing choice', () => {
    expect(
      checkoutChoicesSchema.safeParse({
        shipToAddressId: '12',
        billToAddressId: null,
        deliveryMethodCode: null,
      }).success,
    ).toBe(false);
    expect(checkoutChoicesSchema.safeParse({ shipToAddressId: null }).success).toBe(false);
  });
});

describe('order states', () => {
  it('are the seven an order can be in, each with words of its own', () => {
    expect(ORDER_STATUSES).toEqual([
      'pending_payment',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'expired',
    ]);
    expect(new Set(Object.values(ORDER_STATUS_LABELS)).size).toBe(ORDER_STATUSES.length);
    expect(FINAL_ORDER_STATUSES).toEqual(['delivered', 'cancelled', 'expired']);
  });

  it('say "paid" only of an order the store was paid for', () => {
    for (const status of ['pending_payment', 'cancelled', 'expired'] as const) {
      expect(ORDER_STATUS_LABELS[status]).not.toMatch(/paid|confirmed|success/i);
    }
    expect(ORDER_STATUS_LABELS.confirmed).toMatch(/paid/i);
  });

  it('promise no time: no label says when anything arrives', () => {
    for (const label of Object.values(ORDER_STATUS_LABELS)) {
      expect(label).not.toMatch(/\d|day|hour|soon|tomorrow|on its way/i);
    }
  });

  it('refuses an order answer with a state the contract does not know', () => {
    const address = {
      fullName: 'Asha Rao',
      phone: '+919876543210',
      line1: '12 Market Road',
      line2: null,
      landmark: null,
      city: 'Bengaluru',
      state: 'KA',
      pinCode: '560001',
      country: 'IN',
    };
    const money = (amountMinor: number) => ({ amountMinor, currency: 'INR' });
    const order = {
      id: '0193a5b0-0000-7000-8000-000000000001',
      orderNumber: 'SO-AB12C-DE34F',
      status: 'pending_payment',
      placedAt: '2026-12-20T10:00:00.000Z',
      expiresAt: '2026-12-20T10:15:00.000Z',
      confirmedAt: null,
      closedAt: null,
      lines: [
        {
          lineNo: 1,
          returnableQuantity: 0,
          sku: 'DEMO-FF-5001',
          title: 'Hex bolt',
          variantName: null,
          pack: { quantity: 50, unit: 'piece' },
          demo: true,
          quantity: 2,
          unitPrice: money(24_000),
          lineTotal: money(48_000),
        },
      ],
      shipTo: address,
      billTo: address,
      delivery: { code: 'DEMO-PARCEL', name: 'Parcel carrier', demo: true },
      totals: {
        subtotal: money(48_000),
        delivery: money(8_000),
        tax: { status: 'not_configured', amount: money(0) },
        total: money(56_000),
      },
      payment: {
        state: 'unpaid',
        canPay: true,
        provider: { name: 'simulator', label: 'Payment simulator', sandbox: true },
        paid: null,
        paidAt: null,
        refunded: money(0),
        refundPending: money(0),
      },
      shipment: null,
      timeline: [{ status: 'pending_payment', at: '2026-12-20T10:00:00.000Z', by: 'buyer' }],
      canCancel: true,
      summaryNumber: null,
      refunds: [],
      returns: [],
      returnWindowEndsAt: null,
      poReference: null,
      quote: null,
      business: null,
    };
    expect(orderSchema.safeParse(order).success).toBe(true);
    // An order made from a quotation says which, and for whom.
    expect(
      orderSchema.safeParse({
        ...order,
        poReference: 'PO-2026-0412',
        quote: { id: order.id, quoteNumber: 'QR-AB12C-DE34F', revisionNo: 2 },
        business: { id: order.id, name: 'Rao Interiors LLP' },
      }).success,
    ).toBe(true);
    expect(orderSchema.safeParse({ ...order, status: 'paid' }).success).toBe(false);
    expect(orderSchema.safeParse({ ...order, lines: [] }).success).toBe(false);
    // An order always has a history and always says where paying for it stands.
    expect(orderSchema.safeParse({ ...order, timeline: [] }).success).toBe(false);
    expect(orderSchema.safeParse({ ...order, payment: undefined }).success).toBe(false);
    expect(
      orderSchema.safeParse({ ...order, payment: { ...order.payment, state: 'success' } }).success,
    ).toBe(false);

    // The order summary is a copy of the order and is its own kind of document.
    const summary = {
      kind: 'order_summary',
      number: 'OS-AB12C-DE34F',
      issuedAt: '2026-12-20T10:05:00.000Z',
      sellerName: 'Demo store',
      orderNumber: order.orderNumber,
      placedAt: order.placedAt,
      paidAt: '2026-12-20T10:05:00.000Z',
      paidWith: 'Payment simulator',
      sandbox: true,
      lines: order.lines.map(({ returnableQuantity: _, ...line }) => line),
      shipTo: address,
      billTo: address,
      delivery: { name: 'Parcel carrier', demo: true },
      totals: order.totals,
      demo: true,
    };
    expect(orderSummaryDocumentSchema.safeParse(summary).success).toBe(true);
    expect(orderSummaryDocumentSchema.safeParse({ ...summary, kind: 'tax_invoice' }).success).toBe(
      false,
    );
    expect(orderSummaryDocumentSchema.safeParse({ ...summary, paidAt: null }).success).toBe(false);
  });
});

describe('the answers of a refused order', () => {
  it('are conflicts, each with its own code', () => {
    expect(PROBLEM_DEFINITIONS.CHECKOUT_CHANGED.status).toBe(409);
    expect(PROBLEM_DEFINITIONS.CHECKOUT_NOT_READY.status).toBe(409);
    expect(PROBLEM_DEFINITIONS.ORDER_OPEN.status).toBe(409);
    expect(PROBLEM_DEFINITIONS.CHECKOUT_CHANGED.detail).toMatch(/Nothing was placed/);
  });
});
