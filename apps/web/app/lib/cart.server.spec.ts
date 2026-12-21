// @vitest-environment node
import { IDEMPOTENCY_HEADER, cartSchema, type SessionResponse } from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import { apiSend } from './api.server';
import {
  getCartCount,
  getCartDelivery,
  getOrder,
  hasCartCookie,
  mergeCartAfterSignIn,
} from './cart.server';

// What the pages ask the API about a cart, and what they do not ask: a browser that cannot
// have a cart costs the API nothing, and text from the address is checked before it is sent.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';

const SIGNED_IN: SessionResponse = {
  authenticated: true,
  mfaPending: false,
  user: {
    id: ID,
    email: 'buyer@shop.example',
    fullName: 'Asha Buyer',
    phone: null,
    roles: [],
    isStaff: false,
    mfaEnabled: false,
    mfaEnrolmentRequired: false,
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  csrfToken: 'token-of-the-new-session',
};

const EMPTY_CART = {
  lines: [],
  subtotal: { amountMinor: 0, currency: 'INR' },
  canCheckOut: false,
  guestCartWaiting: false,
  openOrder: null,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Replaces `fetch`: each request is answered by path. Returns what was asked. */
function stubApi(answers: Record<string, () => Response>) {
  const asked: { method: string; path: string; headers: Headers }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const path = new URL(url).pathname.replace(/^\/api\/v1/, '') + new URL(url).search;
      asked.push({ method: init.method ?? 'GET', path, headers: new Headers(init.headers) });
      const answer = answers[`${init.method ?? 'GET'} ${path}`];
      return Promise.resolve(answer === undefined ? new Response('', { status: 500 }) : answer());
    }),
  );
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('hasCartCookie', () => {
  it('knows the cart cookie by either of its names', () => {
    expect(hasCartCookie(testServer().server)).toBe(false);
    expect(hasCartCookie(testServer({}, { cart: 'abc' }).server)).toBe(true);
    expect(hasCartCookie(testServer({}, { '__Host-cart': 'abc' }).server)).toBe(true);
    expect(hasCartCookie(testServer({}, { session: 'abc' }).server)).toBe(false);
  });
});

describe('getCartCount', () => {
  it('does not ask the API about a browser that can have no cart', async () => {
    const asked = stubApi({});
    expect(await getCartCount(testServer().server)).toBeNull();
    expect(await getCartCount(testServer({}, { csrf: 'only-a-form-token' }).server)).toBeNull();
    expect(asked).toEqual([]);
  });

  it('asks for a browser with a cart cookie, and for one that is signed in', async () => {
    const asked = stubApi({ 'GET /cart/count': () => json({ lines: 3 }) });
    expect(await getCartCount(testServer({}, { cart: 'abc' }).server)).toBe(3);
    expect(await getCartCount(testServer({}, { session: 'abc' }).server)).toBe(3);
    expect(asked.map((request) => request.path)).toEqual(['/cart/count', '/cart/count']);
  });

  it('shows no number for an empty cart', async () => {
    stubApi({ 'GET /cart/count': () => json({ lines: 0 }) });
    expect(await getCartCount(testServer({}, { cart: 'abc' }).server)).toBeNull();
  });

  it('shows no number when the API cannot say: the header stays', async () => {
    stubApi({});
    const { server, reported } = testServer({}, { cart: 'abc' });
    expect(await getCartCount(server)).toBeNull();
    expect(reported).toHaveLength(1);
  });
});

describe('getCartDelivery', () => {
  it('asks the API only about a PIN code', async () => {
    const asked = stubApi({});
    for (const typed of ['', '56001', '5600011', 'abcdef', '560001&x=1', '012345', '../cart']) {
      expect(await getCartDelivery(testServer().server, typed)).toEqual({ status: 'not_found' });
    }
    expect(asked).toEqual([]);
  });

  it('puts a PIN code into the question', async () => {
    const asked = stubApi({});
    await getCartDelivery(testServer().server, '560001');
    expect(asked.map((request) => request.path)).toEqual(['/cart/delivery?pincode=560001']);
  });
});

describe('getOrder', () => {
  it('answers "not found" for text that is not an order id, without asking', async () => {
    const asked = stubApi({});
    for (const id of [undefined, '', '12', 'SO-ABCDE-FGHJK', `${ID}/cancel`, '../cart']) {
      expect(await getOrder(testServer().server, id)).toEqual({ status: 'not_found' });
    }
    expect(asked).toEqual([]);
  });

  it('asks for an order by its id, among the buyer’s own', async () => {
    const asked = stubApi({});
    await getOrder(testServer({}, { session: 'abc' }).server, ID);
    expect(asked.map((request) => request.path)).toEqual([`/me/orders/${ID}`]);
  });
});

describe('mergeCartAfterSignIn', () => {
  it('does nothing for a browser that carried no cart', async () => {
    const asked = stubApi({});
    await mergeCartAfterSignIn(testServer({}, { session: 'abc' }).server);
    expect(asked).toEqual([]);
  });

  it('adds the carried cart with the token of the session that was just made', async () => {
    const asked = stubApi({
      'GET /auth/session': () => json(SIGNED_IN),
      'POST /cart/merge': () => json({ added: 1, combined: 0, skipped: 0, cart: EMPTY_CART }),
    });
    await mergeCartAfterSignIn(testServer({}, { session: 'abc', cart: 'guest' }).server);

    expect(asked.map((request) => `${request.method} ${request.path}`)).toEqual([
      'GET /auth/session',
      'POST /cart/merge',
    ]);
    expect(asked[1]?.headers.get('X-CSRF-Token')).toBe('token-of-the-new-session');
  });

  it('waits while the authenticator code is still owed', async () => {
    const asked = stubApi({
      'GET /auth/session': () => json({ ...SIGNED_IN, mfaPending: true, user: null }),
    });
    await mergeCartAfterSignIn(testServer({}, { session: 'abc', cart: 'guest' }).server);
    expect(asked.map((request) => request.method)).toEqual(['GET']);
  });

  it('never fails the sign-in: a refusal or a silent API is swallowed', async () => {
    stubApi({ 'GET /auth/session': () => json(SIGNED_IN) });
    await expect(
      mergeCartAfterSignIn(testServer({}, { session: 'abc', cart: 'guest' }).server),
    ).resolves.toBeUndefined();

    stubApi({});
    await expect(
      mergeCartAfterSignIn(testServer({}, { session: 'abc', cart: 'guest' }).server),
    ).resolves.toBeUndefined();
  });
});

describe('a change that carries a header of its own', () => {
  it('sends the key that names one attempt to place an order', async () => {
    const asked = stubApi({ 'POST /orders': () => json(EMPTY_CART) });
    await apiSend(testServer().server, {
      method: 'POST',
      path: '/orders',
      csrfToken: 'form-token',
      headers: { [IDEMPOTENCY_HEADER]: 'attempt-0123456789abcdef' },
      schema: cartSchema,
    });
    expect(asked[0]?.headers.get(IDEMPOTENCY_HEADER)).toBe('attempt-0123456789abcdef');
  });

  it('cannot replace a header the request sets itself', async () => {
    const asked = stubApi({ 'POST /orders': () => json(EMPTY_CART) });
    await apiSend(testServer().server, {
      method: 'POST',
      path: '/orders',
      csrfToken: 'form-token',
      headers: { 'X-CSRF-Token': 'forged', 'Content-Type': 'text/plain', Cookie: 'session=x' },
      schema: cartSchema,
    });
    expect(asked[0]?.headers.get('X-CSRF-Token')).toBe('form-token');
    expect(asked[0]?.headers.get('Content-Type')).toBe('application/json');
  });
});
