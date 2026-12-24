// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import type { SubmittedForm } from './forms.server';
import { SHIPPING_INTENTS } from './shipping-forms';
import { handleShippingForm } from './shipping.server';

// What each form of the tracking section asks the API for. The API's answer is a refusal in
// every one of these: what is sent is what matters here, and that a refusal comes back.

const BASE = '/admin/orders/0193e7a0-0000-7000-8000-0000000000aa';

const formOf = (intent: string, fields: Record<string, string> = {}): SubmittedForm =>
  ({
    intent,
    csrfToken: 'token',
    fields,
    all: () => [],
    file: () => null,
  }) as unknown as SubmittedForm;

function stubApi() {
  const sent: { path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: { body: string }) => {
      sent.push({ path: new URL(url).pathname, body: JSON.parse(init.body) as unknown });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            code: 'CONFLICT',
            detail: 'The shipment cannot take this step.',
            instance: '/x',
            requestId: 'req-1',
          }),
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      );
    }),
  );
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const NOTE = 'The address was put right';

describe('handleShippingForm', () => {
  it.each([
    [SHIPPING_INTENTS.handToSimulator, {}, 'ship', {}],
    [
      SHIPPING_INTENTS.record,
      { kind: 'in_transit', exceptionReason: '', note: '' },
      'tracking',
      { kind: 'in_transit', exceptionReason: null, note: null },
    ],
    [
      SHIPPING_INTENTS.advance,
      { kind: 'delivered' },
      'tracking',
      { kind: 'delivered', exceptionReason: null, note: null },
    ],
    [
      SHIPPING_INTENTS.simulateProblem,
      { exceptionReason: 'delivery_failed' },
      'tracking',
      { kind: 'exception', exceptionReason: 'delivery_failed', note: null },
    ],
    [
      SHIPPING_INTENTS.sendAgain,
      { note: NOTE, carrier: 'Blue Road', trackingRef: '' },
      'tracking/resolve',
      { resolution: 'send_again', note: NOTE, carrier: 'Blue Road', trackingRef: null },
    ],
    [
      SHIPPING_INTENTS.giveUp,
      { note: NOTE },
      'tracking/resolve',
      { resolution: 'cancel_and_refund', note: NOTE, carrier: null, trackingRef: null },
    ],
  ])('sends the form "%s" on', async (intent, fields, path, body) => {
    const sent = stubApi();
    const answer = await handleShippingForm(testServer().server, formOf(intent, fields), BASE);
    expect(sent).toEqual([{ path: `/api/v1${BASE}/${path}`, body }]);
    expect(answer).toMatchObject({
      data: { ok: false, intent, message: 'The shipment cannot take this step.' },
      init: { status: 409 },
    });
  });

  it.each([
    [SHIPPING_INTENTS.record, { kind: '' }, 'kind'],
    [SHIPPING_INTENTS.advance, { kind: 'exception' }, 'kind'],
    [SHIPPING_INTENTS.simulateProblem, { exceptionReason: '' }, 'exceptionReason'],
    [SHIPPING_INTENTS.sendAgain, { note: '' }, 'note'],
    [SHIPPING_INTENTS.giveUp, { note: 'no' }, 'note'],
  ])('refuses the form "%s" without asking when a box is wrong', async (intent, fields, box) => {
    const sent = stubApi();
    const answer = await handleShippingForm(testServer().server, formOf(intent, fields), BASE);
    expect(sent).toEqual([]);
    expect(answer).toMatchObject({ data: { ok: false }, init: { status: 422 } });
    expect(Object.keys((answer as { data: { fields: object } }).data.fields)).toEqual([box]);
  });

  it('leaves a form that is not its own to the page', async () => {
    expect(await handleShippingForm(testServer().server, formOf('ship'), BASE)).toBeNull();
  });
});
