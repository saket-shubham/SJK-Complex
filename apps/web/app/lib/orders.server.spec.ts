// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import type { SubmittedForm } from './forms.server';
import {
  getOrders,
  getOrderSummary,
  getReturns,
  getSimulatorSession,
  startPayment,
} from './orders.server';

// What the order pages ask the API, and what they never do: text from an address is checked
// before it is sent, and a buyer is sent to pay only at a place the page has checked.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const REF = 'sim_0123456789abcdefABCDEF';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Replaces `fetch`: each request is answered by path. Returns what was asked. */
function stubApi(answers: Record<string, () => Response>) {
  const asked: { method: string; path: string; body: string | undefined }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const path = new URL(url).pathname.replace(/^\/api\/v1/, '') + new URL(url).search;
      const method = init.method ?? 'GET';
      asked.push({ method, path, body: typeof init.body === 'string' ? init.body : undefined });
      const answer = answers[`${method} ${path}`];
      return Promise.resolve(answer === undefined ? new Response('', { status: 500 }) : answer());
    }),
  );
  return asked;
}

const FORM: SubmittedForm = {
  fields: {},
  all: () => [],
  file: () => undefined,
  csrfToken: 'form-token',
  intent: 'pay',
};

/** What `startPayment` came to: where it sent the buyer, or the failure it answered with. */
async function paying(answer: () => Response) {
  const asked = stubApi({ [`POST /me/orders/${ID}/payment`]: answer });
  const { server, reported } = testServer();
  try {
    const result = await startPayment(server, FORM, ID);
    return {
      asked,
      reported,
      location: null,
      status: result.init?.status,
      failure: result.data,
    };
  } catch (thrown) {
    if (!(thrown instanceof Response)) throw thrown;
    return {
      asked,
      reported,
      location: thrown.headers.get('Location'),
      status: thrown.status,
      failure: undefined,
    };
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the lists', () => {
  it('ask for one page of the buyer’s orders and returns', async () => {
    const asked = stubApi({});
    await getOrders(testServer().server, 1);
    await getReturns(testServer().server, 3);
    expect(asked.map((request) => request.path)).toEqual([
      '/me/orders?page=1&pageSize=10',
      '/me/returns?page=3&pageSize=10',
    ]);
  });
});

describe('getOrderSummary', () => {
  it('answers "not found" for text that is not an order id, without asking', async () => {
    const asked = stubApi({});
    for (const id of [undefined, '', '12', 'OS-ABCDE-FGHJK', `${ID}/summary`, '../orders']) {
      expect(await getOrderSummary(testServer().server, id)).toEqual({ status: 'not_found' });
    }
    expect(asked).toEqual([]);
  });

  it('asks for the summary of an order, and passes on that there is none', async () => {
    const asked = stubApi({
      [`GET /me/orders/${ID}/summary`]: () => json({ code: 'NOT_FOUND' }, 404),
    });
    expect(await getOrderSummary(testServer().server, ID)).toEqual({ status: 'not_found' });
    expect(asked.map((request) => request.path)).toEqual([`/me/orders/${ID}/summary`]);
  });
});

describe('getSimulatorSession', () => {
  it('answers "not found" for text that is not a payment reference, without asking', async () => {
    const asked = stubApi({});
    for (const ref of [
      undefined,
      '',
      'short',
      'has spaces in it !!',
      `${REF}/outcome`,
      '../../admin',
    ]) {
      expect(await getSimulatorSession(testServer().server, ref)).toEqual({ status: 'not_found' });
    }
    expect(asked).toEqual([]);
  });

  it('asks about a reference', async () => {
    const asked = stubApi({});
    await getSimulatorSession(testServer().server, REF);
    expect(asked.map((request) => request.path)).toEqual([`/payments/simulator/sessions/${REF}`]);
  });
});

describe('startPayment', () => {
  it('sends the buyer to the payment simulator’s page that the API names', async () => {
    const result = await paying(() => json({ redirectTo: `/sandbox/payment/${REF}` }));
    expect(result.location).toBe(`/sandbox/payment/${REF}`);
    expect(result.status).toBe(302);
  });

  it('sends no amount, no status and nothing else: the API knows the order', async () => {
    const { asked } = await paying(() => json({ redirectTo: `/sandbox/payment/${REF}` }));
    expect(asked).toEqual([{ method: 'POST', path: `/me/orders/${ID}/payment`, body: '{}' }]);
  });

  it.each([
    'https://pay.example/session/abc',
    '//pay.example/sandbox/payment/abcdefghijklmnop',
    `/sandbox/payment/${REF}?next=https://evil.example`,
    `/sandbox/payment/${REF}/../../admin`,
    '/sandbox/payment/short',
    '/account/orders',
    'javascript:alert(1)',
  ])('sends nobody to %s, and says that nothing was charged', async (redirectTo) => {
    const result = await paying(() => json({ redirectTo }));
    expect(result.location).toBeNull();
    expect(result.status).toBe(502);
    expect(result.failure?.ok).toBe(false);
    expect(result.failure?.message).toBe(
      'The payment page could not be opened. Nothing was charged.',
    );
  });

  it('passes on the API’s refusal: the order no longer waits for payment', async () => {
    const result = await paying(() =>
      json(
        {
          type: 'about:blank',
          title: 'Conflict',
          status: 409,
          code: 'CONFLICT',
          detail: 'This order is not waiting for payment.',
          requestId: 'req-9',
        },
        409,
      ),
    );
    expect(result.location).toBeNull();
    expect(result.status).toBe(409);
    expect(result.failure?.message).toBe('This order is not waiting for payment.');
  });

  it('says that nothing was charged when payments cannot be reached', async () => {
    const result = await paying(() => json({ code: 'PAYMENT_UNAVAILABLE' }, 503));
    expect(result.location).toBeNull();
    expect(result.status).toBe(503);
    expect(result.failure?.message).toMatch(/Nothing was charged/);
    expect(result.failure?.reference).toBe('req-123');
    expect(result.reported).toHaveLength(1);
  });
});
