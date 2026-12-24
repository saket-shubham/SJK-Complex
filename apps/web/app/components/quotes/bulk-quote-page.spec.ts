// @vitest-environment node
import { RouterContextProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { action, loader } from '~/routes/bulk-quote';
import { serverContext } from '~/server-context';
import { testServer } from '~/test/server-context';
import { EXAMPLE_QUOTE, EXAMPLE_QUOTE_ID, EXAMPLE_REVISION } from './quotes.examples';

// The request for a quotation on the page server: what it is filled in with, and where the
// API's complaint about a line ends up.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const session = (signedIn: boolean) => ({
  authenticated: signedIn,
  mfaPending: false,
  csrfToken: 'form-token-form-token',
  user: signedIn
    ? {
        id: EXAMPLE_QUOTE_ID,
        email: 'buyer@example.com',
        fullName: 'Example Buyer',
        phone: null,
        emailVerified: true,
        mfaEnabled: false,
        isStaff: false,
        roles: [],
        mfaEnrolmentRequired: false,
        createdAt: '2026-12-01T00:00:00.000Z',
      }
    : null,
});
const RULES = { maxLines: 7, maxQuantity: 100_000, terms: EXAMPLE_REVISION.terms };

function visit(path: string, answers: Record<string, () => Response>, init: RequestInit = {}) {
  const asked: { route: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, sent: RequestInit) => {
      const route = `${sent.method ?? 'GET'} ${new URL(url).pathname.replace('/api/v1', '')}`;
      asked.push({ route, body: typeof sent.body === 'string' ? JSON.parse(sent.body) : null });
      return Promise.resolve(answers[route]?.() ?? new Response('', { status: 500 }));
    }),
  );
  const context = new RouterContextProvider();
  context.set(serverContext, testServer().server);
  const request = new Request(`http://127.0.0.1:5173${path}`, init);
  return { asked, args: { request, params: {}, context } };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('opening the request form', () => {
  it('offers a visitor sign-in that comes back with what was to be filled in', async () => {
    const { asked, args } = visit('/bulk-quote?sku=HNG-100-SS', {
      'GET /auth/session': () => json(session(false)),
    });
    expect(await loader(args as unknown as Parameters<typeof loader>[0])).toEqual({
      signedIn: false,
      next: encodeURIComponent('/bulk-quote?sku=HNG-100-SS'),
    });
    expect(asked.map((entry) => entry.route)).toEqual(['GET /auth/session']);
  });

  it('fills in a code, and adds rows up to the store’s limit', async () => {
    const { asked, args } = visit('/bulk-quote?sku=DEMO-FF-5001', {
      'GET /auth/session': () => json(session(true)),
      'GET /quotes/rules': () => json(RULES),
    });
    const answer = await loader(args as unknown as Parameters<typeof loader>[0]);
    expect('data' in answer && answer.data).toMatchObject({
      rows: 5,
      moreRows: '/bulk-quote?sku=DEMO-FF-5001&rows=7',
      prefilled: [{ sku: 'DEMO-FF-5001', quantity: '', demo: true }],
      cartNote: null,
    });
    // Filling in only reads.
    expect(asked.every((entry) => entry.route.startsWith('GET '))).toBe(true);
  });

  it('still shows the form, with 503, when the cart cannot be read', async () => {
    const { args } = visit('/bulk-quote?from=cart', {
      'GET /auth/session': () => json(session(true)),
      'GET /quotes/rules': () => json(RULES),
    });
    const answer = await loader(args as unknown as Parameters<typeof loader>[0]);
    expect('init' in answer && answer.init?.status).toBe(503);
    expect('data' in answer && answer.data).toMatchObject({
      rows: 5,
      cartNote: { state: 'unavailable' },
    });
  });
});

describe('sending the request', () => {
  const send = (answer: () => Response) =>
    visit(
      '/bulk-quote',
      { 'GET /auth/session': () => json(session(true)), 'POST /quotes': answer },
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          _csrf: 'form-token',
          quantity_1: '',
          sku_3: 'NO-SUCH-1',
          quantity_3: '4',
          deliveryPincode: '560001',
          note: '',
        }).toString(),
      },
    );

  it('reports a code the store does not know on its own row', async () => {
    const { args } = send(() =>
      json(
        {
          type: 'about:blank',
          title: 'Not valid',
          status: 422,
          code: 'VALIDATION_FAILED',
          requestId: 'r-1',
          errors: [
            {
              path: 'items.0.sku',
              code: 'UNKNOWN',
              message: 'There is no such size in the store.',
            },
          ],
        },
        422,
      ),
    );
    const answer = await action(args as unknown as Parameters<typeof action>[0]);
    expect(answer.init?.status).toBe(422);
    expect(answer.data.fields).toEqual({ sku_3: 'There is no such size in the store.' });
    expect(answer.data.values.quantity_3).toBe('4');
  });

  it('goes to the quotation’s page', async () => {
    const { asked, args } = send(() => json(EXAMPLE_QUOTE, 201));
    const thrown: unknown = await action(args as unknown as Parameters<typeof action>[0]).catch(
      (reason: unknown) => reason,
    );
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get('Location')).toBe(
      `/account/quotes/${EXAMPLE_QUOTE_ID}?notice=sent`,
    );
    expect(asked.at(-1)?.body).toEqual({
      deliveryPincode: '560001',
      note: null,
      items: [{ sku: 'NO-SUCH-1', description: null, quantity: 4, note: null }],
    });
  });
});
