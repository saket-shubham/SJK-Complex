// @vitest-environment node
import type { SessionResponse } from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import type { SubmittedForm } from './forms.server';
import {
  getComparison,
  getProductSaves,
  getPurchaseList,
  getWishlistState,
  keepProduct,
  putLinesInCart,
  removeFromWishlist,
} from './saved.server';
import { KEEP_INTENTS } from './saved-forms';

// What the pages for keeping and comparing products ask the API, and what they send it.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const LIST = '0193e7a0-0000-7000-8000-0000000000bb';
const NOW = '2026-12-22T10:00:00.000Z';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });
}

function problem(status: number, code: string, detail: string, errors?: unknown): Response {
  return json(
    { type: 'about:blank', title: 'Refused', status, detail, code, requestId: 'req-1', errors },
    status,
  );
}

/** Replaces `fetch`: each request is answered by method and path. Returns what was asked. */
function stubApi(answers: Record<string, () => Response>) {
  const asked: { call: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((address: string, init: RequestInit) => {
      const url = new URL(address);
      const call = `${init.method ?? 'GET'} ${url.pathname.replace(/^\/api\/v1/, '')}${url.search}`;
      asked.push({
        call,
        body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      return Promise.resolve(answers[call]?.() ?? new Response('', { status: 500 }));
    }),
  );
  return asked;
}

const SIGNED_IN = {
  authenticated: true,
  mfaPending: false,
  csrfToken: 'token',
  user: {
    id: ID,
    email: 'buyer@example.test',
    fullName: 'Example Buyer',
    phone: null,
    emailVerified: true,
    isStaff: false,
    roles: [],
    mfaEnabled: false,
    mfaEnrolmentRequired: false,
    createdAt: NOW,
  },
} as unknown as SessionResponse;
const SIGNED_OUT = { ...SIGNED_IN, authenticated: false, user: null } as SessionResponse;

const SUMMARY = {
  id: LIST,
  name: 'Site A',
  lineCount: 0,
  businessName: null,
  createdAt: NOW,
  updatedAt: NOW,
};
const FULL_LIST = { ...SUMMARY, lines: [], canAddToCart: false, maxLines: 50 };

function form(intent: string, fields: Record<string, string> = {}): SubmittedForm {
  return { fields, all: () => [], file: () => undefined, csrfToken: 'form-token', intent };
}

const request = (path: string) => new Request(`http://127.0.0.1:5173${path}`);

/** Where an action sent the visitor. */
async function sentTo(result: Promise<unknown>): Promise<string | null> {
  try {
    await result;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.headers.get('Location');
    throw thrown;
  }
  return null;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('text from an address', () => {
  it('is never sent to the API when it cannot be a reference or a product', async () => {
    const asked = stubApi({});
    const { server } = testServer();
    expect(await getPurchaseList(server, '../orders')).toEqual({ status: 'not_found' });
    expect(await getPurchaseList(server, undefined)).toEqual({ status: 'not_found' });
    expect(await getWishlistState(server, 'a&b')).toEqual({ status: 'not_found' });
    expect(asked).toEqual([]);
  });
});

describe('getComparison', () => {
  it('asks for the products in order', async () => {
    const answer = { products: [], rows: [], dropped: [{ slug: 'b', reason: 'not_found' }] };
    const asked = stubApi({ 'GET /compare?slug=b&slug=a': () => json(answer) });
    const { server } = testServer();
    expect(await getComparison(server, ['b', 'a'])).toEqual({ status: 'ok', data: answer });
    expect(asked).toHaveLength(1);
  });

  it('asks nothing when nothing is compared', async () => {
    const asked = stubApi({});
    const result = await getComparison(testServer().server, []);
    expect(result).toEqual({ status: 'ok', data: { products: [], rows: [], dropped: [] } });
    expect(asked).toEqual([]);
  });
});

describe('getProductSaves', () => {
  const saved = `GET /me/wishlist/saved?slug=bolt`;
  const lists = 'GET /me/purchase-lists';
  const LISTS = { items: [SUMMARY], maxLists: 20, maxLines: 50 };

  it('offers a visitor who is not signed in the way in and back, and asks nothing', async () => {
    const asked = stubApi({});
    const result = await getProductSaves(
      testServer().server,
      request('/p/bolt?variant=DEMO-1&kept=saved&other=x'),
      { status: 'ok', data: SIGNED_OUT },
      'bolt',
    );
    expect(result).toEqual({
      state: 'signed_out',
      signInTo: `/login?next=${encodeURIComponent('/p/bolt?variant=DEMO-1')}`,
    });
    expect(asked).toEqual([]);
  });

  it('says whether the product is saved and which lists there are', async () => {
    stubApi({
      [saved]: () => json({ saved: [{ slug: 'bolt', itemId: ID, savedSku: 'DEMO-1' }] }),
      [lists]: () => json(LISTS),
    });
    const result = await getProductSaves(
      testServer().server,
      request(`/p/bolt?kept=listed&list=${LIST}`),
      { status: 'ok', data: SIGNED_IN },
      'bolt',
    );
    expect(result).toEqual({
      state: 'ready',
      saved: { itemId: ID, savedSku: 'DEMO-1' },
      lists: [SUMMARY],
      done: {
        text: 'Added to your list “Site A”.',
        to: `/account/purchase-lists/${LIST}`,
        link: 'See the list',
      },
    });
  });

  it('claims nothing about a list that is not the buyer’s', async () => {
    stubApi({ [saved]: () => json({ saved: [] }), [lists]: () => json(LISTS) });
    const result = await getProductSaves(
      testServer().server,
      request(`/p/bolt?kept=listed&list=${ID}`),
      { status: 'ok', data: SIGNED_IN },
      'bolt',
    );
    expect(result).toMatchObject({ state: 'ready', saved: null, done: null });
  });

  it('claims that the product was saved or removed only when that is so', async () => {
    const doneFor = async (kept: string, isSaved: boolean) => {
      const entries = isSaved ? [{ slug: 'bolt', itemId: ID, savedSku: null }] : [];
      stubApi({ [saved]: () => json({ saved: entries }), [lists]: () => json(LISTS) });
      const result = await getProductSaves(
        testServer().server,
        request(`/p/bolt?kept=${kept}`),
        { status: 'ok', data: SIGNED_IN },
        'bolt',
      );
      return result.state === 'ready' ? (result.done?.text ?? null) : result.state;
    };
    expect(await doneFor('saved', true)).toBe('Saved to your wish list.');
    expect(await doneFor('saved', false)).toBeNull();
    expect(await doneFor('removed', false)).toBe('Removed from your wish list.');
    expect(await doneFor('removed', true)).toBeNull();
  });

  it('says that it does not know when the API cannot answer', async () => {
    stubApi({ [saved]: () => json({ saved: [] }) });
    const result = await getProductSaves(
      testServer().server,
      request('/p/bolt'),
      { status: 'ok', data: SIGNED_IN },
      'bolt',
    );
    expect(result).toEqual({ state: 'unavailable' });
  });
});

describe('keepProduct', () => {
  const session = { 'GET /auth/session': () => json(SIGNED_IN) };

  it('sends a visitor who is not signed in to sign in, and changes nothing', async () => {
    const asked = stubApi({ 'GET /auth/session': () => json(SIGNED_OUT) });
    const place = await sentTo(
      keepProduct(testServer().server, request('/p/bolt'), form(KEEP_INTENTS.save), 'bolt'),
    );
    expect(place).toMatch(/^\/login\?next=/);
    expect(asked.map(({ call }) => call)).toEqual(['GET /auth/session']);
  });

  it('adds packs of a size to the chosen list and comes back to the same product', async () => {
    const asked = stubApi({
      ...session,
      [`POST /me/purchase-lists/${LIST}/items`]: () => json(FULL_LIST),
    });
    const place = await sentTo(
      keepProduct(
        testServer().server,
        request('/p/bolt?variant=DEMO-1&compare=hinge'),
        form(KEEP_INTENTS.addToList, { list: LIST, sku: 'DEMO-1', quantity: '4' }),
        'bolt',
      ),
    );
    expect(place).toBe(`/p/bolt?variant=DEMO-1&compare=hinge&kept=listed&list=${LIST}#keep`);
    expect(asked.at(-1)?.body).toEqual({ sku: 'DEMO-1', quantity: 4 });
  });

  it('shows the API’s reason beside the field it names', async () => {
    const message = 'This size is sold from 10 packs.';
    stubApi({
      ...session,
      [`POST /me/purchase-lists/${LIST}/items`]: () =>
        problem(422, 'VALIDATION_FAILED', 'Check the form.', [
          { path: 'quantity', code: 'BELOW_MINIMUM', message },
        ]),
    });
    const result = await keepProduct(
      testServer().server,
      request('/p/bolt'),
      form(KEEP_INTENTS.addToList, { list: LIST, sku: 'DEMO-1', quantity: '4' }),
      'bolt',
    );
    expect(result.data).toMatchObject({ ok: false, fields: { quantity: message } });
    expect(result.init?.status).toBe(422);
  });

  it('treats an entry that is already gone as removed', async () => {
    stubApi({
      ...session,
      [`DELETE /me/wishlist/${ID}`]: () => problem(404, 'NOT_FOUND', 'Gone.'),
    });
    const place = await sentTo(
      keepProduct(
        testServer().server,
        request('/p/bolt'),
        form(KEEP_INTENTS.remove, { id: ID }),
        'bolt',
      ),
    );
    expect(place).toBe('/p/bolt?kept=removed#keep');
  });
});

describe('removeFromWishlist', () => {
  it('reports a removal that did not happen', async () => {
    stubApi({});
    const result = await removeFromWishlist(testServer().server, form('remove'), ID);
    expect(result?.status).toBe('unavailable');
  });
});

describe('putLinesInCart', () => {
  const path = `/me/orders/${ID}/reorder`;
  const additions = { lines: [], added: 2, notAdded: 0, cartLines: 2 };

  it('sends no amount and answers with what happened to each line', async () => {
    const asked = stubApi({ [`POST ${path}`]: () => json(additions) });
    const result = await putLinesInCart(testServer().server, form('order-again'), path);
    expect(asked).toEqual([{ call: `POST ${path}`, body: {} }]);
    expect(result.data).toMatchObject({
      ok: true,
      intent: 'order-again',
      message: '2 lines were added to your cart',
      additions,
    });
  });

  it('warns that lines may be in the cart when no answer came, because twice is double', async () => {
    stubApi({});
    const result = await putLinesInCart(testServer().server, form('order-again'), path);
    expect(result.init?.status).toBe(503);
    expect(result.data).toMatchObject({ ok: false });
    expect(result.data.message).toMatch(/Look at your cart before you try again/);
  });
});
