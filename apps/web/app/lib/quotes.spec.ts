// @vitest-environment node
import { QUOTE_ACCEPT_BLOCKS } from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import {
  addAddressForQuotePath,
  QUOTE_ACCEPT_MESSAGES,
  quoteListHref,
  quoteNoticeOf,
  quoteRequestHref,
  readQuoteListState,
  readRequestChoices,
} from './quotes';
import { getBusinessPrices, getQuote, getQuoteRevision, getQuotes } from './quotes.server';

// The addresses of the quotation pages, and what the pages ask the API: text from an address
// is checked before any of it goes into a request.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const read = (query: string) => readRequestChoices(new URLSearchParams(query), 50);

describe('the list’s address', () => {
  it('drops what makes no sense, each on its own', () => {
    const of = (query: string) => readQuoteListState(new URLSearchParams(query));
    expect(of('')).toEqual({ status: null, page: 1 });
    expect(of('status=quoted&page=3')).toEqual({ status: 'quoted', page: 3 });
    expect(of('status=paid&page=2')).toEqual({ status: null, page: 2 });
    expect(of('status=expired&page=two')).toEqual({ status: 'expired', page: 1 });
  });

  it('names a status and a page only where they are needed', () => {
    expect(quoteListHref(null)).toBe('/account/quotes');
    expect(quoteListHref('quoted', 2)).toBe('/account/quotes?status=quoted&page=2');
  });
});

describe('the sentence after a step', () => {
  const assisted = { status: 'accepted' as const, accepted: { order: null } };

  it('is said while it is true of the quotation', () => {
    expect(quoteNoticeOf('accepted', assisted)).toMatch(/^You accepted the quotation/);
    expect(quoteNoticeOf('declined', { status: 'declined', accepted: null })).toMatch(/declined/);
    expect(quoteNoticeOf('sent', { status: 'submitted', accepted: null })).toMatch(/sent/);
  });

  it('is not said because an address says so', () => {
    // Open again after its order closed unpaid, or simply never accepted.
    expect(quoteNoticeOf('accepted', { status: 'quoted', accepted: null })).toBeNull();
    // An order was placed: the order's page speaks of it, and something may be charged.
    expect(
      quoteNoticeOf('accepted', { status: 'accepted', accepted: { order: { id: 'x' } } }),
    ).toBeNull();
    expect(quoteNoticeOf('withdrawn', { status: 'quoted', accepted: null })).toBeNull();
    expect(quoteNoticeOf('declined', assisted)).toBeNull();
  });

  it('ignores a word it does not know', () => {
    expect(quoteNoticeOf(null, assisted)).toBeNull();
    expect(quoteNoticeOf('toString', assisted)).toBeNull();
    expect(quoteNoticeOf('paid', assisted)).toBeNull();
  });
});

describe('the request form’s address', () => {
  it('reads product codes, the cart and the number of rows', () => {
    expect(read('')).toEqual({ skus: [], fromCart: false, rows: 5 });
    expect(read('sku=HNG-100-SS&sku=HNG-100-SS&sku=BLT-1&from=cart&rows=10')).toEqual({
      skus: ['HNG-100-SS', 'BLT-1'],
      fromCart: true,
      rows: 10,
    });
  });

  it('drops text that is no product code and keeps the rows within the store’s limit', () => {
    expect(read('sku=<script>&sku=../admin&rows=-1&from=elsewhere')).toEqual({
      skus: [],
      fromCart: false,
      rows: 5,
    });
    expect(read('rows=900').rows).toBe(50);
  });

  it('is built again from the same choices', () => {
    const choices = read('sku=HNG-100-SS&from=cart&rows=10');
    expect(quoteRequestHref(choices)).toBe('/bulk-quote?sku=HNG-100-SS&from=cart&rows=10');
    expect(quoteRequestHref()).toBe('/bulk-quote');
  });
});

it('comes back to the quotation after adding an address', () => {
  expect(addAddressForQuotePath(ID)).toBe(
    `/account/addresses/new?next=%2Faccount%2Fquotes%2F${ID}`,
  );
});

it('has a sentence for every refusal of an acceptance, and each says that nothing was done', () => {
  for (const code of [
    ...QUOTE_ACCEPT_BLOCKS,
    'QUOTE_REVISION_STALE',
    'QUOTE_EXPIRED',
    'QUOTE_CHANGED',
    'NOT_FOUND',
  ]) {
    expect(QUOTE_ACCEPT_MESSAGES[code], code).toMatch(/Nothing was (accepted|done)/);
  }
  expect(QUOTE_ACCEPT_MESSAGES.QUOTE_NOT_OPEN).toMatch(/already accepted/);
});

describe('what the pages ask the API', () => {
  function stubApi(answer: () => Response = () => new Response('', { status: 500 })) {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const { pathname, search } = new URL(url);
        asked.push(pathname.replace(/^\/api\/v1/, '') + search);
        return Promise.resolve(answer());
      }),
    );
    return asked;
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for one page of the list, with the status when one was chosen', async () => {
    const asked = stubApi();
    await getQuotes(testServer().server, { status: null, page: 1 });
    await getQuotes(testServer().server, { status: 'quoted', page: 2 });
    expect(asked).toEqual([
      '/me/quotes?page=1&pageSize=10',
      '/me/quotes?page=2&pageSize=10&status=quoted',
    ]);
  });

  it('answers "not found" for text that names no quotation, without asking', async () => {
    const asked = stubApi();
    const missing = { status: 'not_found' };
    expect(await getQuote(testServer().server, '../orders')).toEqual(missing);
    expect(await getQuoteRevision(testServer().server, 'QR-1', '1')).toEqual(missing);
    for (const revision of [undefined, '0', '1/x', '1e3', 'draft']) {
      expect(await getQuoteRevision(testServer().server, ID, revision)).toEqual(missing);
    }
    expect(asked).toEqual([]);
  });

  it('asks for a revision by its number', async () => {
    const asked = stubApi();
    await getQuoteRevision(testServer().server, ID, '2');
    expect(asked).toEqual([`/me/quotes/${ID}/revisions/2`]);
  });

  it('asks for no business prices for a visitor who is not signed in', async () => {
    const asked = stubApi(
      () =>
        new Response(
          JSON.stringify({
            authenticated: false,
            mfaPending: false,
            user: null,
            csrfToken: 'form-token-form-token',
          }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
    );
    expect(await getBusinessPrices(testServer().server, 'hex-bolt')).toBeNull();
    expect(asked).toEqual(['/auth/session']);
  });
});
