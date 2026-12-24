// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_ADMIN_QUOTE } from '~/components/admin/quotes.examples';
import { testServer } from '~/test/server-context';
import { getAdminQuote, getAdminQuotes } from './quotes-admin.server';

// What the staff pages of quotations ask the API: text from the address is checked first.

const ID = EXAMPLE_ADMIN_QUOTE.id;

function stubApi(body: unknown, status = 200) {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(new URL(url).pathname.replace(/^\/api\/v1/, '') + new URL(url).search);
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  );
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('one quotation', () => {
  it.each(['', 'abc', '../audit', `${ID}/draft`, undefined])(
    'answers "not found" for %j without asking the API',
    async (id) => {
      const asked = stubApi({});
      expect(await getAdminQuote(testServer().server, id)).toEqual({ status: 'not_found' });
      expect(asked).toEqual([]);
    },
  );

  it('is read by its id', async () => {
    const asked = stubApi(EXAMPLE_ADMIN_QUOTE);
    expect(await getAdminQuote(testServer().server, ID)).toEqual({
      status: 'ok',
      data: EXAMPLE_ADMIN_QUOTE,
    });
    expect(asked).toEqual([`/admin/quotes/${ID}`]);
  });

  it('is "unavailable", with the reference to quote, when the answer is something else', async () => {
    stubApi({ id: ID });
    expect(await getAdminQuote(testServer().server, ID)).toEqual({
      status: 'unavailable',
      reference: 'req-123',
    });
  });
});

describe('the queue', () => {
  it('is asked for with the view, the search and the page', async () => {
    const page = {
      items: [],
      page: 2,
      pageSize: 25,
      total: 0,
      counts: { submitted: 1, changesRequested: 0, toFollowUp: 2 },
    };
    const asked = stubApi(page);
    const state = { status: 'submitted' as const, accepted: null, q: 'QR 7', page: 2 };
    expect(await getAdminQuotes(testServer().server, state)).toEqual({ status: 'ok', data: page });
    expect(asked).toEqual(['/admin/quotes?status=submitted&q=QR+7&page=2&pageSize=25']);
  });
});
