import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS, AUDIT_ACTION_LABELS } from './audit.js';
import {
  RETURN_REASONS,
  RETURN_REASON_LABELS,
  RETURN_STATES,
  RETURN_STATE_LABELS,
  SHIPMENT_STATES,
  SHIPMENT_STATE_LABELS,
  returnRequestSchema,
  shipOrderRequestSchema,
} from './fulfilment.js';
import { STAFF_ROLES } from './identity.js';
import {
  ORDER_READ_ROLES,
  ORDER_WRITE_ROLES,
  RETURN_DECIDE_ROLES,
  acceptReturnRequestSchema,
  adminOrderListQuerySchema,
  cancelOrderRequestSchema,
  refundPaymentRequestSchema,
  rejectReturnRequestSchema,
} from './orders-admin.js';
import {
  ORDER_PAYMENT_STATES,
  ORDER_PAYMENT_STATE_LABELS,
  PAYMENT_PROVIDERS,
  PAYMENT_REVIEW_LABELS,
  PAYMENT_REVIEW_REASONS,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_LABELS,
  PROVIDER_EVENT_TYPES,
  REFUND_REASONS,
  REFUND_REASON_LABELS,
  REFUND_STATUSES,
  REFUND_STATUS_LABELS,
  SIMULATOR_OUTCOMES,
  SIMULATOR_OUTCOME_LABELS,
  WEBHOOK_SIGNATURE_HEADER,
  isSimulatorPaymentPath,
  orderPaymentSchema,
  paymentStartSchema,
  simulatorEventSchema,
  simulatorOutcomeRequestSchema,
  simulatorSessionRefSchema,
  webhookAckSchema,
  webhookProviderParamSchema,
} from './payments.js';
import { PROBLEM_DEFINITIONS } from './problem.js';

const money = (amountMinor: number) => ({ amountMinor, currency: 'INR' });

describe('payments', () => {
  it('know one provider, which moves no money', () => {
    expect(PAYMENT_PROVIDERS).toEqual(['simulator']);
  });

  it('give every state, reason and outcome words of its own', () => {
    for (const [values, labels] of [
      [PAYMENT_STATUSES, PAYMENT_STATUS_LABELS],
      [PAYMENT_REVIEW_REASONS, PAYMENT_REVIEW_LABELS],
      [ORDER_PAYMENT_STATES, ORDER_PAYMENT_STATE_LABELS],
      [REFUND_STATUSES, REFUND_STATUS_LABELS],
      [REFUND_REASONS, REFUND_REASON_LABELS],
      [SIMULATOR_OUTCOMES, SIMULATOR_OUTCOME_LABELS],
      [SHIPMENT_STATES, SHIPMENT_STATE_LABELS],
      [RETURN_STATES, RETURN_STATE_LABELS],
      [RETURN_REASONS, RETURN_REASON_LABELS],
    ] as const) {
      const record: Record<string, string> = labels;
      expect(Object.keys(record).sort()).toEqual([...values].sort());
      expect(new Set(Object.values(record)).size).toBe(values.length);
    }
  });

  it('say "paid" of an order only in the one state that means it', () => {
    const saysPaid = ORDER_PAYMENT_STATES.filter((state) =>
      /^paid$/i.test(ORDER_PAYMENT_STATE_LABELS[state]),
    );
    expect(saysPaid).toEqual(['paid']);
  });

  it('tell an order where paying for it stands, with the server’s figures', () => {
    const payment = {
      state: 'paid',
      canPay: false,
      provider: { name: 'simulator', label: 'Payment simulator', sandbox: true },
      paid: money(56_000),
      paidAt: '2026-12-20T10:05:00.000Z',
      refunded: money(0),
      refundPending: money(0),
    };
    expect(orderPaymentSchema.safeParse(payment).success).toBe(true);
    expect(orderPaymentSchema.safeParse({ ...payment, provider: null }).success).toBe(true);
    expect(orderPaymentSchema.safeParse({ ...payment, state: 'success' }).success).toBe(false);
    expect(
      orderPaymentSchema.safeParse({
        ...payment,
        provider: { name: 'another', label: 'x', sandbox: false },
      }).success,
    ).toBe(false);
  });

  it('send a buyer only to the simulator’s own page', () => {
    expect(paymentStartSchema.safeParse({ redirectTo: '/sandbox/payment/abc' }).success).toBe(true);
    for (const good of [
      '/sandbox/payment/AbCdEfGhIjKlMnOp',
      `/sandbox/payment/${'a'.repeat(32)}`,
      '/sandbox/payment/a_b-c_d-e_f-g_h-1234',
    ]) {
      expect(isSimulatorPaymentPath(good), good).toBe(true);
    }
    for (const bad of [
      '',
      '/sandbox/payment/',
      '/sandbox/payment/short',
      `/sandbox/payment/${'a'.repeat(65)}`,
      `/sandbox/payment/${'a'.repeat(32)}/more`,
      `/sandbox/payment/${'a'.repeat(32)}?next=https://evil.example`,
      `//evil.example/sandbox/payment/${'a'.repeat(32)}`,
      `https://evil.example/sandbox/payment/${'a'.repeat(32)}`,
      `/sandbox/payment/${'a'.repeat(32)}\n`,
      `/sandbox/payment/${'a'.repeat(20)}%2F..`,
      'javascript:alert(1)',
    ]) {
      expect(isSimulatorPaymentPath(bad), bad).toBe(false);
    }
  });

  it('take a simulator reference and an outcome only as they are made', () => {
    expect(simulatorSessionRefSchema.safeParse('a'.repeat(32)).success).toBe(true);
    for (const bad of ['short', 'a'.repeat(65), `${'a'.repeat(20)}/x`, `${'a'.repeat(20)} `]) {
      expect(simulatorSessionRefSchema.safeParse(bad).success, bad).toBe(false);
    }
    for (const outcome of SIMULATOR_OUTCOMES) {
      expect(simulatorOutcomeRequestSchema.safeParse({ outcome }).success).toBe(true);
    }
    expect(simulatorOutcomeRequestSchema.safeParse({ outcome: 'paid' }).success).toBe(false);
    expect(simulatorOutcomeRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('a provider’s message', () => {
  const event = {
    id: 'simev_0123456789ab',
    type: 'payment.captured',
    paymentRef: 'a'.repeat(32),
    refundRef: null,
    amountMinor: 56_000,
    currency: 'INR',
    failureCode: null,
    occurredAt: '2026-12-20T10:05:00.000Z',
  };

  it('carries references and amounts, and is one of the kinds the store knows', () => {
    expect(simulatorEventSchema.safeParse(event).success).toBe(true);
    for (const type of PROVIDER_EVENT_TYPES) {
      expect(simulatorEventSchema.safeParse({ ...event, type }).success, type).toBe(true);
    }
    for (const bad of [
      { type: 'payment.succeeded' },
      { id: 'short' },
      { id: 'has spaces in it' },
      { amountMinor: -1 },
      { amountMinor: 1.5 },
      { amountMinor: '56000' },
      { currency: 'RUPEES' },
      { paymentRef: '' },
      { occurredAt: 'yesterday' },
    ]) {
      expect(
        simulatorEventSchema.safeParse({ ...event, ...bad }).success,
        JSON.stringify(bad),
      ).toBe(false);
    }
  });

  it('is answered with whether it had been received before', () => {
    expect(webhookAckSchema.safeParse({ received: true, duplicate: true }).success).toBe(true);
    expect(webhookAckSchema.safeParse({ received: false, duplicate: false }).success).toBe(false);
    expect(WEBHOOK_SIGNATURE_HEADER).toBe('X-Payment-Signature');
  });

  it('names its provider in the address with a plain word', () => {
    expect(webhookProviderParamSchema.safeParse('simulator').success).toBe(true);
    for (const bad of ['', 'S', 'Simulator', '../x', 'a b', 'a'.repeat(41)]) {
      expect(webhookProviderParamSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('is refused with codes of its own', () => {
    expect(PROBLEM_DEFINITIONS.WEBHOOK_SIGNATURE_INVALID.status).toBe(401);
    expect(PROBLEM_DEFINITIONS.REFUND_EXCEEDS_PAYMENT.status).toBe(409);
    expect(PROBLEM_DEFINITIONS.PAYMENT_UNAVAILABLE.status).toBe(503);
  });
});

describe('sending an order', () => {
  it('needs a carrier, and takes a plain reference or none', () => {
    expect(shipOrderRequestSchema.parse({ carrier: '  Test Carrier ' })).toEqual({
      carrier: 'Test Carrier',
      trackingRef: null,
    });
    expect(shipOrderRequestSchema.parse({ carrier: 'Test Carrier', trackingRef: '  ' })).toEqual({
      carrier: 'Test Carrier',
      trackingRef: null,
    });
    expect(
      shipOrderRequestSchema.parse({ carrier: 'Test Carrier', trackingRef: ' AB/12-3 ' })
        .trackingRef,
    ).toBe('AB/12-3');
    for (const bad of [
      {},
      { carrier: '' },
      { carrier: 'x' },
      { carrier: 'x'.repeat(81) },
      { carrier: 'Test Carrier', trackingRef: '<script>' },
      { carrier: 'Test Carrier', trackingRef: 'https://track.example/1?x=1' },
      { carrier: 'Test Carrier', trackingRef: 'x'.repeat(81) },
    ]) {
      expect(shipOrderRequestSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('asking for a return', () => {
  it('names lines and packs, once each, and a reason', () => {
    expect(
      returnRequestSchema.parse({ lines: [{ lineNo: 1, quantity: 2 }], reason: 'damaged' }),
    ).toEqual({ lines: [{ lineNo: 1, quantity: 2 }], reason: 'damaged', note: null });
    expect(
      returnRequestSchema.parse({
        lines: [{ lineNo: 1, quantity: 2 }],
        reason: 'other',
        note: '  bent  ',
      }).note,
    ).toBe('bent');
    for (const bad of [
      { lines: [], reason: 'damaged' },
      { lines: [{ lineNo: 0, quantity: 1 }], reason: 'damaged' },
      { lines: [{ lineNo: 1, quantity: 0 }], reason: 'damaged' },
      { lines: [{ lineNo: 1, quantity: 10_000 }], reason: 'damaged' },
      { lines: [{ lineNo: 1, quantity: 1.5 }], reason: 'damaged' },
      {
        lines: [
          { lineNo: 1, quantity: 1 },
          { lineNo: 1, quantity: 1 },
        ],
        reason: 'damaged',
      },
      { lines: [{ lineNo: 1, quantity: 1 }] },
      { lines: [{ lineNo: 1, quantity: 1 }], reason: 'changed_my_mind' },
      { lines: [{ lineNo: 1, quantity: 1 }], reason: 'damaged', note: 'x'.repeat(501) },
    ]) {
      expect(returnRequestSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('carries no amount: one that is sent is dropped', () => {
    const parsed = returnRequestSchema.parse({
      lines: [{ lineNo: 1, quantity: 1, amountMinor: 999 }],
      reason: 'damaged',
      amountMinor: 999,
      state: 'refunded',
    });
    expect(parsed).toEqual({ lines: [{ lineNo: 1, quantity: 1 }], reason: 'damaged', note: null });
  });
});

describe('what staff send', () => {
  it('is a reason, and never an amount', () => {
    for (const schema of [
      cancelOrderRequestSchema,
      refundPaymentRequestSchema,
      rejectReturnRequestSchema,
    ]) {
      expect(schema.parse({ reason: '  The buyer asked  ', amountMinor: 5 })).toEqual({
        reason: 'The buyer asked',
      });
      expect(schema.safeParse({}).success).toBe(false);
      expect(schema.safeParse({ reason: 'no' }).success).toBe(false);
    }
    expect(acceptReturnRequestSchema.parse({})).toEqual({ note: null });
    expect(acceptReturnRequestSchema.parse({ note: ' ' })).toEqual({ note: null });
  });

  it('filters the list of orders by a state the store knows', () => {
    expect(adminOrderListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(
      adminOrderListQuerySchema.parse({ status: 'confirmed', attention: '1', page: '2' }),
    ).toEqual({ status: 'confirmed', attention: '1', page: 2, pageSize: 25 });
    expect(adminOrderListQuerySchema.safeParse({ status: 'paid' }).success).toBe(false);
    expect(adminOrderListQuerySchema.safeParse({ attention: 'yes' }).success).toBe(false);
    expect(adminOrderListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });

  it('is allowed to real roles: order staff write, support reads and decides returns', () => {
    for (const roles of [ORDER_READ_ROLES, ORDER_WRITE_ROLES, RETURN_DECIDE_ROLES]) {
      for (const role of roles) expect(STAFF_ROLES).toContain(role);
    }
    expect(ORDER_WRITE_ROLES).not.toContain('staff_support');
    expect(ORDER_READ_ROLES).toContain('staff_support');
    expect(RETURN_DECIDE_ROLES).toContain('staff_support');
  });

  it('is written to the audit log under names of its own', () => {
    for (const action of [
      'order.packing_started',
      'order.shipped',
      'order.delivered',
      'order.cancelled_by_staff',
      'payment.held_for_review',
      'payment.refund_requested',
      'return.accepted',
      'return.rejected',
      'return.received',
    ] as const) {
      expect(AUDIT_ACTIONS).toContain(action);
      expect(AUDIT_ACTION_LABELS[action]).not.toBe('');
    }
  });
});
