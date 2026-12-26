// @vitest-environment node
import {
  COMPARE_MAX_PRODUCTS,
  compareResponseSchema,
  slugSchema,
  type ProductSummary,
} from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import { STORY_PRODUCTS } from './landing';
import { getStoryProducts } from './landing.server';

// What the home page asks the API for its cabinet story, and what it makes of the answers.

function product(slug: string, rupees: number, more: Partial<ProductSummary> = {}): ProductSummary {
  return {
    slug,
    title: `Sample ${slug}`,
    sku: 'DEMO-XX-0001',
    category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
    brand: null,
    variantCount: 1,
    pack: { quantity: 10, unit: 'piece' },
    price: { amountMinor: rupees * 100, currency: 'INR' },
    saleMode: 'buy',
    demo: true,
    ...more,
  };
}

/** Every product of the story as the API would send it, each with a price of its own. */
const ALL = STORY_PRODUCTS.map((slug, index) => product(slug, 101 + index * 7));
const FIRST = STORY_PRODUCTS.slice(0, COMPARE_MAX_PRODUCTS);
const SECOND = STORY_PRODUCTS.slice(COMPARE_MAX_PRODUCTS, 2 * COMPARE_MAX_PRODUCTS);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });
}

/** The comparison's answer for these products, as the API shapes it. */
function comparison(products: readonly ProductSummary[], asked: readonly string[] = []): Response {
  const sent = new Set(products.map((entry) => entry.slug));
  const body = {
    products,
    rows: [],
    dropped: asked
      .filter((slug) => !sent.has(slug))
      .map((slug) => ({ slug, reason: 'not_found' as const })),
  };
  // A stand-in that the API could not send would prove nothing.
  if (products.length <= COMPARE_MAX_PRODUCTS) compareResponseSchema.parse(body);
  return json(body);
}

interface Asked {
  method: string;
  path: string;
  slugs: string[];
}

/**
 * Replaces `fetch`. Each request is answered from the slugs it asks for. Returns what was
 * asked, in the order it was asked.
 */
function stubApi(answer: (slugs: string[]) => Response | Promise<Response>): Asked[] {
  const asked: Asked[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((address: string, init: RequestInit) => {
      const url = new URL(address);
      const slugs = url.searchParams.getAll('slug');
      asked.push({
        method: init.method ?? 'GET',
        path: url.pathname.replace(/^\/api\/v1/, ''),
        slugs,
      });
      return Promise.resolve(answer(slugs));
    }),
  );
  return asked;
}

/** The API as it answers when every product of the story is public. */
const whole = (slugs: string[]): Response =>
  comparison(
    ALL.filter((entry) => slugs.includes(entry.slug)),
    slugs,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getStoryProducts', () => {
  it('asks the comparison four times, for four products each, in the written order', async () => {
    const asked = stubApi(whole);
    await getStoryProducts(testServer().server);

    expect(asked).toHaveLength(4);
    for (const request of asked) {
      expect(request.method).toBe('GET');
      expect(request.path).toBe('/compare');
      expect(request.slugs.length).toBeLessThanOrEqual(COMPARE_MAX_PRODUCTS);
      // The API refuses a whole request for one slug that could not be a product's address,
      // and every written slug is asked for as it stands: so each has to be one.
      for (const slug of request.slugs) expect(slugSchema.safeParse(slug).success, slug).toBe(true);
    }
    expect(asked.slice(0, 2).map((request) => request.slugs)).toEqual([FIRST, SECOND]);
    expect(asked.flatMap((request) => request.slugs)).toEqual(STORY_PRODUCTS);
    expect(STORY_PRODUCTS).toHaveLength(16);
  });

  it('gives the answers as one list, as the API sent each product', async () => {
    stubApi(whole);
    const result = await getStoryProducts(testServer().server);
    expect(result).toEqual({ status: 'ok', data: ALL });
  });

  it('keeps the written order when the answers come in another', async () => {
    // Each answer back to front, and the second request answered before the first.
    stubApi(async (slugs) => {
      if (slugs[0] === FIRST[0]) await new Promise((resolve) => setTimeout(resolve, 20));
      return comparison(ALL.filter((entry) => slugs.includes(entry.slug)).reverse(), slugs);
    });
    const result = await getStoryProducts(testServer().server);
    expect(result).toEqual({ status: 'ok', data: ALL });
  });

  it('leaves out a product the store does not show, and is still an answer', async () => {
    const hidden = [FIRST[1], SECOND[3]];
    stubApi((slugs) =>
      comparison(
        ALL.filter((entry) => slugs.includes(entry.slug) && !hidden.includes(entry.slug)),
        slugs,
      ),
    );
    const { server, reported } = testServer();
    const result = await getStoryProducts(server);
    expect(result).toEqual({
      status: 'ok',
      data: ALL.filter((entry) => !hidden.includes(entry.slug)),
    });
    expect(reported).toEqual([]);
  });

  it('is an empty answer, not a failure, in a store without the sample products', async () => {
    stubApi((slugs) => comparison([], slugs));
    const { server, reported } = testServer();
    expect(await getStoryProducts(server)).toEqual({ status: 'ok', data: [] });
    expect(reported).toEqual([]);
  });

  it.each([
    ['the first', FIRST],
    ['the second', SECOND],
  ])('is unavailable as a whole when %s request fails', async (_which, failing) => {
    stubApi((slugs) => (slugs[0] === failing[0] ? json({}, 500) : whole(slugs)));
    const { server, reported } = testServer();
    const result = await getStoryProducts(server);
    // No half story: the reference is the one a visitor can quote for this page.
    expect(result).toEqual({ status: 'unavailable', reference: 'req-123' });
    expect(reported).toHaveLength(1);
    expect(reported[0]?.message).toBe('API request failed: GET /compare');
  });

  it('is unavailable when both fail, or when the API cannot be reached', async () => {
    stubApi(() => json({}, 503));
    expect((await getStoryProducts(testServer().server)).status).toBe('unavailable');

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('connect ECONNREFUSED'))),
    );
    expect((await getStoryProducts(testServer().server)).status).toBe('unavailable');
  });

  it('does not use an answer that is not a comparison', async () => {
    // More products than the comparison ever sets side by side.
    stubApi((slugs) => (slugs[0] === FIRST[0] ? comparison(ALL.slice(0, 5)) : whole(slugs)));
    expect((await getStoryProducts(testServer().server)).status).toBe('unavailable');

    stubApi((slugs) => (slugs[0] === FIRST[0] ? json({ items: ALL }) : whole(slugs)));
    expect((await getStoryProducts(testServer().server)).status).toBe('unavailable');
  });

  it('takes a 404 for a fault of the API and writes it to the log', async () => {
    stubApi((slugs) => (slugs[0] === SECOND[0] ? json({}, 404) : whole(slugs)));
    const { server, reported } = testServer();
    expect(await getStoryProducts(server)).toEqual({
      status: 'unavailable',
      reference: 'req-123',
    });
    expect(reported.map((entry) => entry.message)).toEqual(['API request failed: GET /compare']);
  });

  it('leaves out a product it did not ask for, and takes one that is sent twice once', async () => {
    const stranger = product('zzq-not-in-the-story', 999);
    const again = product(SECOND[0] ?? '', 888, { title: 'Sent a second time' });
    stubApi((slugs) => {
      const own = ALL.filter((entry) => slugs.includes(entry.slug));
      if (slugs[0] === FIRST[0]) return comparison([stranger, ...own.slice(0, 3)]);
      if (slugs[0] === SECOND[0]) return comparison([...own.slice(0, 2), again, own[2] ?? again]);
      return comparison([]);
    });
    const result = await getStoryProducts(testServer().server);
    // The fourth product of the first two requests was not sent; nothing else is missing or added.
    expect(result).toEqual({
      status: 'ok',
      data: [...ALL.slice(0, 3), ...ALL.slice(4, 7)],
    });
  });

  it('passes every price on as it came, and works out none', async () => {
    stubApi(whole);
    const result = await getStoryProducts(testServer().server);
    const prices = result.status === 'ok' ? result.data.map((entry) => entry.price) : [];
    expect(prices).toEqual(ALL.map((entry) => entry.price));
    expect(prices[0]).toEqual({ amountMinor: 10_100, currency: 'INR' });
  });

  it('asks again for nothing it has already asked within one page', async () => {
    const asked = stubApi(whole);
    const { server } = testServer();
    await getStoryProducts(server);
    await getStoryProducts(server);
    expect(asked).toHaveLength(4);
  });
});
