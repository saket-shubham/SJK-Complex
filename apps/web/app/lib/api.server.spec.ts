// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ServerContext } from '~/server-context';
import { testServer } from '~/test/server-context';
import { apiGet } from './api.server';
import {
  getCategories,
  getCategory,
  getProduct,
  getProducts,
  searchCatalogue,
} from './catalogue.server';

const thingSchema = z.object({ name: z.string() });

const serverContext = (overrides: Partial<ServerContext> = {}) => testServer(overrides);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Replaces `fetch` and returns the mock, so a test can read what was asked. */
function stubFetch(answer: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn((url: string, init: RequestInit) => Promise.resolve(answer(url, init)));
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiGet', () => {
  it('asks the API under /api/v1 and returns the checked answer', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge', extra: 'ignored' }));
    const { server, reported } = serverContext();

    await expect(apiGet(server, '/things/1', thingSchema)).resolves.toEqual({
      status: 'ok',
      data: { name: 'hinge' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://api.internal:3000/api/v1/things/1');
    expect(reported).toEqual([]);
  });

  it("passes on the request reference and the visitor's address", async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = serverContext();

    await apiGet(server, '/things/1', thingSchema);

    const headers = new Headers(fetchMock.mock.calls[0]?.[1].headers);
    expect(headers.get('X-Request-Id')).toBe('req-123');
    expect(headers.get('X-Forwarded-For')).toBe('203.0.113.7');
    expect(headers.get('Accept')).toBe('application/json');
  });

  it('sends no visitor address when the server could not work one out', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = serverContext({ clientAddress: undefined });

    await apiGet(server, '/things/1', thingSchema);

    expect(new Headers(fetchMock.mock.calls[0]?.[1].headers).has('X-Forwarded-For')).toBe(false);
  });

  it('asks only once for the same thing within one page request', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = serverContext();

    const [first, second] = await Promise.all([
      apiGet(server, '/things/1', thingSchema),
      apiGet(server, '/things/1', thingSchema),
    ]);
    await apiGet(server, '/things/2', thingSchema);

    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not share answers between page requests', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));

    await apiGet(serverContext().server, '/things/1', thingSchema);
    await apiGet(serverContext().server, '/things/1', thingSchema);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports "not found" for a 404 without treating it as a failure', async () => {
    stubFetch(() => json({ code: 'NOT_FOUND' }, 404));
    const { server, reported } = serverContext();

    await expect(apiGet(server, '/things/9', thingSchema)).resolves.toEqual({
      status: 'not_found',
    });
    expect(reported).toEqual([]);
  });

  it.each([
    ['an error status', () => json({ code: 'INTERNAL' }, 500)],
    ['too many requests', () => json({ code: 'RATE_LIMITED' }, 429)],
    ['an answer that does not fit the contract', () => json({ name: 42 })],
    ['an answer that is not JSON', () => new Response('<html>', { status: 200 })],
  ])('reports "unavailable" with the request reference for %s', async (_case, answer) => {
    stubFetch(answer);
    const { server, reported } = serverContext();

    await expect(apiGet(server, '/things/1', thingSchema)).resolves.toEqual({
      status: 'unavailable',
      reference: 'req-123',
    });
    expect(reported).toHaveLength(1);
    expect(reported[0]?.message).toBe('API request failed: GET /things/1');
  });

  it('reports "unavailable" when the API cannot be reached at all', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    );
    const { server, reported } = serverContext();

    await expect(apiGet(server, '/things/1', thingSchema)).resolves.toEqual({
      status: 'unavailable',
      reference: 'req-123',
    });
    expect(reported).toHaveLength(1);
  });

  it('gives the request a time limit', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));

    await apiGet(serverContext().server, '/things/1', thingSchema);

    expect(fetchMock.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal);
  });

  it('never writes what a visitor searched for to the log', async () => {
    stubFetch(() => json({ code: 'INTERNAL' }, 500));
    const { server, reported } = serverContext();

    await apiGet(server, '/search?q=my+private+words', thingSchema);

    const logged = reported
      .map(({ error, message }) => `${message} ${error instanceof Error ? error.message : ''}`)
      .join(' ');
    expect(logged).toContain('GET /search');
    expect(logged).not.toContain('private');
    expect(logged).not.toContain('?');
  });
});

describe('catalogue requests', () => {
  const category = {
    slug: 'fasteners-fixings',
    name: 'Fasteners and fixings',
    navLabel: 'Fasteners',
    description: 'Screws and bolts.',
    includes: ['Screws'],
    segments: ['home'],
    parentSlug: null,
  };
  const emptyPage = { items: [], page: 1, pageSize: 24, total: 0 };

  it('unwraps the list of categories', async () => {
    const fetchMock = stubFetch(() => json({ items: [category] }));

    await expect(getCategories(serverContext().server)).resolves.toEqual({
      status: 'ok',
      data: [category],
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://api.internal:3000/api/v1/categories');
  });

  it('passes "unavailable" through unchanged', async () => {
    stubFetch(() => json({}, 503));

    await expect(getCategories(serverContext().server)).resolves.toEqual({
      status: 'unavailable',
      reference: 'req-123',
    });
  });

  it.each(['../admin', 'a/b', 'UPPER', 'a b', '', 'x?y=1', '%2e%2e', 'a--b', '-a'])(
    'answers "not found" for the address part "%s" without asking the API',
    async (text) => {
      // The API refuses such text with 422. Asking anyway would turn a mistyped address into
      // an error in the log, as if something had failed.
      const fetchMock = stubFetch(() => json({}, 422));
      const { server, reported } = serverContext();

      await expect(getCategory(server, text)).resolves.toEqual({ status: 'not_found' });
      await expect(getProduct(server, text)).resolves.toEqual({ status: 'not_found' });
      await expect(getProducts(server, { category: text })).resolves.toEqual({
        status: 'not_found',
      });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(reported).toEqual([]);
    },
  );

  it('asks for one category by its slug', async () => {
    const fetchMock = stubFetch(() => json(category));

    await expect(getCategory(serverContext().server, 'fasteners-fixings')).resolves.toEqual({
      status: 'ok',
      data: category,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://api.internal:3000/api/v1/categories/fasteners-fixings',
    );
  });

  it('builds the product filter into the query', async () => {
    const fetchMock = stubFetch(() => json(emptyPage));
    const { server } = serverContext();

    await getProducts(server);
    await getProducts(server, { category: 'fasteners-fixings', pageSize: 8 });
    await getProducts(server, { featured: true });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://api.internal:3000/api/v1/products',
      'http://api.internal:3000/api/v1/products?category=fasteners-fixings&pageSize=8',
      'http://api.internal:3000/api/v1/products?featured=true',
    ]);
  });

  it('encodes the search text, whatever it contains', async () => {
    const fetchMock = stubFetch(() => json({ query: 'x', categories: [], products: emptyPage }));

    await searchCatalogue(serverContext().server, 'M8 & 40mm/zinc #1?');

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://api.internal:3000/api/v1/search?q=M8+%26+40mm%2Fzinc+%231%3F',
    );
  });
});
