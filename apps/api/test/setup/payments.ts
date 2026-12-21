import { randomBytes } from 'node:crypto';
import { expect } from 'vitest';
import {
  WEBHOOK_SIGNATURE_HEADER,
  adminOrderSchema,
  orderSchema,
  paymentStartSchema,
  webhookAckSchema,
  type AdminOrder,
  type Order,
  type SimulatorEvent,
  type WebhookAck,
} from '@app/contracts';
import { SimulatorProvider } from '../../src/modules/payments/index.js';
import { ok } from './catalogue.js';
import type { TestBrowser } from './client.js';
import type { TestApp } from './test-app.js';

// Helpers for the payment tests.
//
// A test plays the payment provider itself: it writes the provider's message, signs it as
// the simulator does, and posts it to the webhook over HTTP, with no cookie and no form
// token, exactly as a provider's server would. That makes every case (twice, late, another
// amount, a bad signature) a matter of what is posted and when, with nothing left to chance.

export const WEBHOOK_PATH = '/api/v1/webhooks/payments/simulator';

/** Begins to pay for an order and answers with the payment's reference at the provider. */
export async function startPayment(browser: TestBrowser, orderId: string): Promise<string> {
  const response = await browser.post(`/me/orders/${orderId}/payment`, undefined);
  const text = await response.text();
  expect(response.status, text).toBe(200);
  const { redirectTo } = paymentStartSchema.parse(JSON.parse(text));
  expect(redirectTo).toMatch(/^\/sandbox\/payment\/[A-Za-z0-9_-]{16,64}$/);
  return redirectTo.slice('/sandbox/payment/'.length);
}

/** A message of the simulated provider about a payment. Each has an id of its own. */
export function providerEvent(
  type: SimulatorEvent['type'],
  paymentRef: string,
  amountMinor: number,
  more: Partial<SimulatorEvent> = {},
): SimulatorEvent {
  return {
    id: `test_${randomBytes(12).toString('base64url')}`,
    type,
    paymentRef,
    refundRef: null,
    amountMinor,
    currency: 'INR',
    failureCode: type === 'payment.failed' ? 'declined' : null,
    occurredAt: new Date().toISOString(),
    ...more,
  };
}

export interface WebhookOptions {
  /** The header to send. Left out: a good signature, made now. `null`: no header at all. */
  signature?: string | null;
  /** The body to send instead of the event written out. */
  body?: string;
  /** When the signature says it was made. */
  signedAt?: Date;
}

/** Posts a provider's message to the webhook, as it came from outside. */
export function postWebhook(
  testApp: TestApp,
  event: SimulatorEvent,
  options: WebhookOptions = {},
): Promise<Response> {
  const body = options.body ?? JSON.stringify(event);
  const signature =
    options.signature === undefined
      ? testApp.app.get(SimulatorProvider).sign(body, options.signedAt)
      : options.signature;
  return fetch(`${testApp.url}${WEBHOOK_PATH}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(signature === null ? {} : { [WEBHOOK_SIGNATURE_HEADER]: signature }),
    },
    body,
  });
}

/** Posts a message that must be accepted, and answers with what the store said. */
export async function deliver(testApp: TestApp, event: SimulatorEvent): Promise<WebhookAck> {
  const response = await postWebhook(testApp, event);
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return webhookAckSchema.parse(JSON.parse(text));
}

export async function orderOf(browser: TestBrowser, orderId: string): Promise<Order> {
  return orderSchema.parse(await ok(await browser.get(`/me/orders/${orderId}`)));
}

export async function staffOrderOf(staff: TestBrowser, orderId: string): Promise<AdminOrder> {
  return adminOrderSchema.parse(await ok(await staff.get(`/admin/orders/${orderId}`)));
}

/** Pays for an order as the provider would report it, and answers with the paid order. */
export async function payFor(
  testApp: TestApp,
  browser: TestBrowser,
  order: Order,
): Promise<{ order: Order; ref: string }> {
  const ref = await startPayment(browser, order.id);
  await deliver(testApp, providerEvent('payment.captured', ref, order.totals.total.amountMinor));
  const paid = await orderOf(browser, order.id);
  expect(paid.status).toBe('confirmed');
  return { order: paid, ref };
}

/** A step staff take on an order, which must succeed. */
export async function staffStep(
  staff: TestBrowser,
  orderId: string,
  step: 'start-packing' | 'ship' | 'deliver' | 'cancel',
  body?: Record<string, unknown>,
): Promise<AdminOrder> {
  const response = await staff.post(`/admin/orders/${orderId}/${step}`, body);
  const text = await response.text();
  expect(response.status, `${step}: ${text}`).toBe(200);
  return adminOrderSchema.parse(JSON.parse(text));
}

/** Takes a paid order through packing and sending to delivered. */
export async function deliverOrder(staff: TestBrowser, orderId: string): Promise<AdminOrder> {
  await staffStep(staff, orderId, 'start-packing');
  await staffStep(staff, orderId, 'ship', { carrier: 'Test Carrier', trackingRef: 'TC-1001' });
  return staffStep(staff, orderId, 'deliver');
}
