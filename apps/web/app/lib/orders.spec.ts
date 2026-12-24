// @vitest-environment node
import type { Order } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  checkedPaymentReturn,
  goodsAfterCancellation,
  hasReturnableLine,
  isClosedUnsent,
  isPaidFor,
  moneyWasReceived,
  pageNumberOf,
  paymentResultPath,
} from './orders';

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const inr = (rupees: number) => ({ amountMinor: rupees * 100, currency: 'INR' as const });

const UNPAID: Order['payment'] = {
  state: 'unpaid',
  canPay: true,
  provider: { name: 'simulator', label: 'Payment simulator', sandbox: true },
  paid: null,
  paidAt: null,
  refunded: inr(0),
  refundPending: inr(0),
};

describe('isPaidFor and isClosedUnsent', () => {
  it('call an order paid for only in the states that follow a confirmed payment', () => {
    expect(
      ['confirmed', 'processing', 'shipped', 'delivered'].map((s) => isPaidFor(s as never)),
    ).toEqual([true, true, true, true]);
    for (const status of ['pending_payment', 'cancelled', 'expired'] as const) {
      expect(isPaidFor(status), status).toBe(false);
    }
  });

  it('know a cancelled and a lapsed order', () => {
    expect(isClosedUnsent('cancelled')).toBe(true);
    expect(isClosedUnsent('expired')).toBe(true);
    expect(isClosedUnsent('pending_payment')).toBe(false);
    expect(isClosedUnsent('delivered')).toBe(false);
  });
});

describe('moneyWasReceived', () => {
  it('is false for an order nobody paid for, whatever became of the attempts', () => {
    for (const state of ['unpaid', 'in_progress', 'failed', 'expired'] as const) {
      expect(moneyWasReceived({ payment: { ...UNPAID, state }, refunds: [] }), state).toBe(false);
    }
  });

  it('is true once a payment was received, is being checked, or was refunded', () => {
    expect(
      moneyWasReceived({ payment: { ...UNPAID, state: 'paid', paid: inr(940) }, refunds: [] }),
    ).toBe(true);
    expect(moneyWasReceived({ payment: { ...UNPAID, state: 'under_review' }, refunds: [] })).toBe(
      true,
    );
    expect(
      moneyWasReceived({
        payment: UNPAID,
        refunds: [
          {
            id: ID,
            amount: inr(940),
            status: 'pending',
            reason: 'order_cancelled',
            createdAt: '2026-12-19T10:00:00.000Z',
            processedAt: null,
          },
        ],
      }),
    ).toBe(true);
  });
});

describe('goodsAfterCancellation', () => {
  it('says the goods were released only when they never left', () => {
    expect(goodsAfterCancellation({ shipment: null })).toMatch(/have been released/);
    expect(goodsAfterCancellation({ shipment: { state: 'preparing' } })).toMatch(
      /have been released/,
    );
  });

  it('says a parcel was sent and did not arrive, and nothing about stock', () => {
    const text = goodsAfterCancellation({ shipment: { state: 'undelivered' } });
    expect(text).toMatch(/did not reach you/);
    expect(text).not.toMatch(/released|stock/);
  });
});

describe('hasReturnableLine', () => {
  const line = { returnableQuantity: 0 } as Order['lines'][number];

  it('is true when a return may still be asked for one line at least', () => {
    expect(hasReturnableLine({ lines: [line, { ...line, returnableQuantity: 2 }] })).toBe(true);
    expect(hasReturnableLine({ lines: [line, line] })).toBe(false);
  });
});

describe('checkedPaymentReturn', () => {
  it('builds the payment result page of an order again from its reference', () => {
    expect(paymentResultPath(ID)).toBe(`/checkout/payment-result?order=${ID}`);
    expect(checkedPaymentReturn(`/checkout/payment-result?order=${ID}`)).toBe(
      `/checkout/payment-result?order=${ID}`,
    );
  });

  it('answers nothing for any other text, so that nobody is sent to it', () => {
    for (const value of [
      '',
      '/',
      '/account/orders',
      `https://evil.example/checkout/payment-result?order=${ID}`,
      `//evil.example/checkout/payment-result?order=${ID}`,
      `/checkout/payment-result?order=${ID}&next=https://evil.example`,
      `/checkout/payment-result?order=${ID}#x`,
      `/checkout/payment-result?order=${ID}/../../admin`,
      '/checkout/payment-result?order=12',
      '/checkout/payment-result?order=',
      `/checkout/payment-result?status=paid&order=${ID}`,
      ` /checkout/payment-result?order=${ID}`,
      `/checkout/payment-result?order=${ID}\n`,
    ]) {
      expect(checkedPaymentReturn(value), JSON.stringify(value)).toBeNull();
    }
  });
});

describe('pageNumberOf', () => {
  const at = (query: string) =>
    pageNumberOf(new Request(`http://shop.example/account/orders${query}`));

  it('reads a page number from the address', () => {
    expect(at('?page=3')).toBe(3);
    expect(at('?page=120')).toBe(120);
  });

  it('reads anything else as the first page', () => {
    for (const query of [
      '',
      '?page=',
      '?page=0',
      '?page=-2',
      '?page=two',
      '?page=1.5',
      '?page=1e3',
      '?page=0x10',
      '?page=9999999',
      '?page=2%20',
    ]) {
      expect(at(query), query).toBe(1);
    }
  });
});
