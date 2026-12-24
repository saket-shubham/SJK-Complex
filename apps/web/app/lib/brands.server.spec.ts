// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import { getBrandPage, getBrands } from './brands.server';
import {
  getAdminCollection,
  getAdminCollections,
  getCollectionPage,
  getCollections,
} from './collections.server';
import { readListingState } from './listing';

// What the pages of brands and collections ask the API, and what they never send it.

const BRAND = { slug: 'northgate', name: 'Northgate', productCount: 1, demo: false };
const COLLECTION = {
  slug: 'fit-a-door',
  title: 'Fit a door',
  summary: 'What it takes to hang an internal door.',
  productCount: 1,
  demo: false,
};
const PRODUCTS = { items: [], page: 1, pageSize: 24, total: 0 };
const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const ADMIN_COLLECTION = {
  id: ID,
  slug: 'fit-a-door',
  title: 'Fit a door',
  summary: 'What it takes to hang an internal door.',
  status: 'hidden',
  demo: false,
  sortOrder: 10,
  productCount: 0,
  publicCount: 0,
  updatedAt: '2026-12-21T10:00:00.000Z',
};

/** Replaces `fetch` with one answer. Returns the paths that were asked for. */
function stubApi(body: unknown, status = 200): string[] {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const { pathname, search } = new URL(url);
      asked.push(pathname.replace(/^\/api\/v1/, '') + search);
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

const stateOf = (query: string) =>
  readListingState(new URLSearchParams(query), ['relevance', 'name', 'price_asc']);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('brands', () => {
  it('are read as a list', async () => {
    const asked = stubApi({ items: [BRAND] });
    expect(await getBrands(testServer().server)).toEqual({ status: 'ok', data: [BRAND] });
    expect(asked).toEqual(['/brands']);
  });

  it('send a visitor’s choices, with the category and without a brand', async () => {
    const asked = stubApi({
      brand: BRAND,
      products: PRODUCTS,
      filters: { facets: [], priceRange: null, total: 0 },
    });
    const result = await getBrandPage(testServer().server, 'northgate', {
      category: 'fasteners-fixings',
      state: stateOf('sort=price_asc&brand=other&attr=material:Brass&price_min=10&page=2'),
    });
    expect(result.status).toBe('ok');
    const query = new URLSearchParams(asked[0]?.split('?')[1]);
    expect(asked[0]).toMatch(/^\/brands\/northgate\?/);
    expect(Object.fromEntries(query)).toEqual({
      sort: 'price_asc',
      attr: 'material:Brass',
      priceMin: '1000',
      page: '2',
      pageSize: '24',
      category: 'fasteners-fixings',
    });
  });

  it('never put text that is not an address into a request', async () => {
    const asked = stubApi({});
    const { server } = testServer();
    expect(await getBrandPage(server, '../admin', { state: stateOf('') })).toEqual({
      status: 'not_found',
    });
    expect(asked).toEqual([]);
    await getBrandPage(server, 'northgate', { category: 'No Such', state: stateOf('') });
    expect(asked).toEqual(['/brands/northgate?page=1&pageSize=24']);
  });
});

describe('collections', () => {
  it('are read as a list', async () => {
    const asked = stubApi({ items: [COLLECTION] });
    expect(await getCollections(testServer().server)).toEqual({ status: 'ok', data: [COLLECTION] });
    expect(asked).toEqual(['/collections']);
  });

  it('send an order and a page, and no filter', async () => {
    const asked = stubApi({
      collection: COLLECTION,
      chosenBy: 'store_staff',
      products: PRODUCTS,
    });
    const { server } = testServer();
    const state = stateOf('sort=name&attr=material:Brass&page=3');
    expect((await getCollectionPage(server, 'fit-a-door', state)).status).toBe('ok');
    expect(asked).toEqual(['/collections/fit-a-door?sort=name&page=3&pageSize=24']);
    expect(await getCollectionPage(server, 'Fit a door', state)).toEqual({ status: 'not_found' });
    expect(asked).toHaveLength(1);
  });

  it('answer "not found" and "unavailable" without throwing', async () => {
    stubApi({}, 404);
    expect((await getCollectionPage(testServer().server, 'gone', stateOf(''))).status).toBe(
      'not_found',
    );
    stubApi({}, 500);
    expect((await getCollections(testServer().server)).status).toBe('unavailable');
  });

  it('are read by staff with the hidden ones', async () => {
    const asked = stubApi({ items: [ADMIN_COLLECTION] });
    expect(await getAdminCollections(testServer().server)).toMatchObject({ status: 'ok' });
    stubApi({ ...ADMIN_COLLECTION, products: [], maxProducts: 60 });
    expect(await getAdminCollection(testServer().server, ID)).toMatchObject({ status: 'ok' });
    expect(asked).toEqual(['/admin/collections']);
  });
});
