import { describe, expect, it } from 'vitest';
import type { OrderPayment } from '@app/contracts';
import { deriveKey } from '../../platform/security/app-keys.js';
import { orderPaymentOf, type AttemptFacts, type RefundFacts } from './payment-state.js';
import { signSimulatorBody, simulatorSignatureIsValid } from './simulator.signature.js';

const KEY = deriveKey('unit-test-only-secret-0123456789-abcdefgh', 'payment-simulator-webhook');
const OTHER_KEY = deriveKey('unit-test-only-secret-0123456789-abcdefgh', 'csrf');
const BODY = '{"id":"simev_1","type":"payment.captured","amountMinor":56000}';
const NOW = 1_800_000_000;
const TOLERANCE = 300;

const valid = (body: string, header: string | undefined, now = NOW, key = KEY): boolean =>
  simulatorSignatureIsValid(key, body, header, now, TOLERANCE);

describe('the signature of a simulator message', () => {
  it('is the time and an HMAC over the time and the body', () => {
    const header = signSimulatorBody(KEY, BODY, NOW);
    expect(header).toMatch(/^t=1800000000,v1=[0-9a-f]{64}$/);
    expect(signSimulatorBody(KEY, BODY, NOW)).toBe(header);
    expect(valid(BODY, header)).toBe(true);
  });

  it('is good for the body it was made for and no other', () => {
    const header = signSimulatorBody(KEY, BODY, NOW);
    expect(valid(BODY.replace('56000', '1'), header)).toBe(false);
    expect(valid(`${BODY} `, header)).toBe(false);
    expect(valid('', header)).toBe(false);
  });

  it('is good with the key it was made with and no other', () => {
    expect(valid(BODY, signSimulatorBody(OTHER_KEY, BODY, NOW))).toBe(false);
    expect(valid(BODY, signSimulatorBody(KEY, BODY, NOW), NOW, OTHER_KEY)).toBe(false);
  });

  it('is good only for a while, whichever way the clocks differ', () => {
    const header = signSimulatorBody(KEY, BODY, NOW);
    expect(valid(BODY, header, NOW + TOLERANCE)).toBe(true);
    expect(valid(BODY, header, NOW - TOLERANCE)).toBe(true);
    expect(valid(BODY, header, NOW + TOLERANCE + 1)).toBe(false);
    expect(valid(BODY, header, NOW - TOLERANCE - 1)).toBe(false);
  });

  it('cannot be given a newer time: the time is part of what is signed', () => {
    const old = signSimulatorBody(KEY, BODY, NOW - 10_000);
    const mac = old.split(',')[1] ?? '';
    expect(valid(BODY, old)).toBe(false);
    expect(valid(BODY, `t=${NOW},${mac}`)).toBe(false);
  });

  it('is refused when it is missing or is not one', () => {
    const header = signSimulatorBody(KEY, BODY, NOW);
    const mac = header.slice(header.indexOf('v1=') + 3);
    for (const bad of [
      undefined,
      '',
      'v1=',
      `v1=${mac}`,
      `t=${NOW}`,
      `t=${NOW},v1=`,
      `t=${NOW},v1=${mac.slice(0, 63)}`,
      `t=${NOW},v1=${mac}0`,
      `t=${NOW},v1=${mac.toUpperCase()}`,
      `t=${NOW},v2=${mac}`,
      ` ${header}`,
      `${header},v1=${mac}`,
      `t=-${NOW},v1=${mac}`,
      `t=${NOW}.0,v1=${mac}`,
      `t=${'9'.repeat(13)},v1=${mac}`,
    ]) {
      expect(valid(BODY, bad), String(bad)).toBe(false);
    }
  });
});

describe('where paying for an order stands', () => {
  const provider: OrderPayment['provider'] = {
    name: 'simulator',
    label: 'Payment simulator',
    sandbox: true,
  };
  const now = new Date('2026-12-20T10:10:00.000Z');
  const waiting = {
    status: 'pending_payment' as const,
    expiresAt: new Date(now.getTime() + 60_000),
  };
  const lapsed = { status: 'expired' as const, expiresAt: new Date(now.getTime() - 60_000) };
  const at = new Date('2026-12-20T10:05:00.000Z');
  const attempt = (more: Partial<AttemptFacts> = {}): AttemptFacts => ({
    status: 'initiated',
    review: null,
    capturedMinor: null,
    capturedAt: null,
    ...more,
  });
  const received = (minor: bigint, review: AttemptFacts['review'] = null): AttemptFacts =>
    attempt({ status: 'captured', capturedMinor: minor, capturedAt: at, review });
  const state = (
    attempts: AttemptFacts[],
    order: Parameters<typeof orderPaymentOf>[0]['order'] = waiting,
    refunds: RefundFacts[] = [],
    by: OrderPayment['provider'] = provider,
  ): OrderPayment => orderPaymentOf({ attempts, refunds, order, provider: by, now });
  const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' });

  it('is unpaid, and can be paid, while nothing was tried and the order waits', () => {
    expect(state([])).toEqual({
      state: 'unpaid',
      canPay: true,
      provider,
      paid: null,
      paidAt: null,
      refunded: inr(0),
      refundPending: inr(0),
    });
  });

  it('cannot be paid where there is no provider, or once the order no longer waits', () => {
    expect(state([], waiting, [], null)).toMatchObject({ state: 'unpaid', canPay: false });
    expect(state([], lapsed)).toMatchObject({ state: 'unpaid', canPay: false });
    expect(state([], { status: 'cancelled', expiresAt: waiting.expiresAt })).toMatchObject({
      canPay: false,
    });
    // Its time is up, though no sweep has reached it yet.
    expect(state([], { status: 'pending_payment', expiresAt: lapsed.expiresAt })).toMatchObject({
      canPay: false,
    });
  });

  it('follows the last attempt until a payment is received', () => {
    expect(state([attempt()])).toMatchObject({ state: 'in_progress', canPay: true });
    expect(state([attempt({ status: 'failed' })])).toMatchObject({ state: 'failed', canPay: true });
    expect(state([attempt({ status: 'expired' })])).toMatchObject({
      state: 'expired',
      canPay: true,
    });
    expect(state([attempt({ status: 'failed' }), attempt()])).toMatchObject({
      state: 'in_progress',
    });
    // An attempt left open by an order that lapsed was not finished.
    expect(state([attempt()], lapsed)).toMatchObject({ state: 'expired', canPay: false });
  });

  it('is paid only through a payment that was received and used for the order', () => {
    const paid = state([attempt({ status: 'failed' }), received(56_000n)], {
      status: 'confirmed',
      expiresAt: lapsed.expiresAt,
    });
    expect(paid).toMatchObject({
      state: 'paid',
      canPay: false,
      paid: inr(56_000),
      paidAt: at.toISOString(),
    });
  });

  it('is being checked when a payment was received that the order could not use', () => {
    for (const review of ['amount_mismatch', 'late_capture', 'duplicate_capture'] as const) {
      expect(state([received(55_900n, review)]), review).toMatchObject({
        state: 'under_review',
        canPay: false,
        paid: inr(55_900),
      });
    }
    // Whatever a later attempt did.
    expect(
      state([received(55_900n, 'amount_mismatch'), attempt({ status: 'failed' })]),
    ).toMatchObject({
      state: 'under_review',
      canPay: false,
    });
  });

  it('stays paid, and counts everything received, when a second payment arrives', () => {
    expect(
      state([received(56_000n, 'duplicate_capture'), received(56_000n)], {
        status: 'confirmed',
        expiresAt: lapsed.expiresAt,
      }),
    ).toMatchObject({ state: 'paid', paid: inr(112_000) });
  });

  it('adds up refunds by whether the provider confirmed them, leaving out those refused', () => {
    expect(
      state([received(56_000n)], { status: 'cancelled', expiresAt: lapsed.expiresAt }, [
        { status: 'processed', amountMinor: 10_000n },
        { status: 'processed', amountMinor: 5_000n },
        { status: 'pending', amountMinor: 20_000n },
        { status: 'failed', amountMinor: 56_000n },
      ]),
    ).toMatchObject({ state: 'paid', refunded: inr(15_000), refundPending: inr(20_000) });
  });
});
