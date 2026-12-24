// @vitest-environment node
import { RouterContextProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as brandPage from '~/routes/brand';
import * as brandsPage from '~/routes/brands';
import * as collectionPage from '~/routes/collection';
import { serverContext } from '~/server-context';
import { testServer } from '~/test/server-context';

// What the pages of brands and collections answer, and which of them search engines are
// offered: the real ones, as a first visit shows them, and nothing else.

const PRODUCTS = { items: [], page: 1, pageSize: 24, total: 0 };
const brand = (demo: boolean) => ({ slug: 'northgate', name: 'Northgate', productCount: 1, demo });
const brandAnswer = (demo: boolean) => ({
  brand: brand(demo),
  products: PRODUCTS,
  filters: { facets: [], priceRange: null, total: 0 },
});
const collectionAnswer = (demo: boolean) => ({
  collection: {
    slug: 'fit-a-door',
    title: 'Fit a door',
    summary: 'What it takes to hang an internal door.',
    productCount: 1,
    demo,
  },
  chosenBy: 'store_staff',
  products: PRODUCTS,
});

interface Module {
  loader: (args: never) => Promise<{ data: unknown; init: ResponseInit | null }>;
  meta: (args: never) => unknown[] | undefined;
}

/** Loads a page and reads its head tags, as on the launched site. */
async function visit(page: unknown, search: string, answer: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(answer), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    ),
  );
  const { loader, meta } = page as Module;
  const context = new RouterContextProvider();
  context.set(serverContext, testServer().server);
  const request = new Request(`http://127.0.0.1:5173/x${search}`);
  const params = { slug: 'northgate' };
  const loaded = await loader({ request, context, params } as never);
  const site = { origin: 'https://shop.example', indexing: true };
  const tags = JSON.stringify(
    meta({
      loaderData: loaded.data,
      params,
      matches: [{ id: 'root', loaderData: { site } }],
    } as never),
  );
  return {
    status: loaded.init?.status,
    indexed: tags.includes('"index, follow"'),
    canonical: /"canonical","href":"([^"]+)"/.exec(tags)?.[1],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the page of a brand', () => {
  it('is for search engines when the brand is real, under its one address', async () => {
    expect(await visit(brandPage, '', brandAnswer(false))).toEqual({
      status: 200,
      indexed: true,
      canonical: 'https://shop.example/brands/northgate',
    });
  });

  it.each(['?sort=name', '?page=2', '?category=fasteners', '?price_max=9', '?compare=a-hinge'])(
    'is not with %s',
    async (search) => {
      const page = await visit(brandPage, search, brandAnswer(false));
      expect(page).toEqual({ status: 200, indexed: false, canonical: undefined });
    },
  );

  it('is not when the brand is sample data', async () => {
    const page = await visit(brandPage, '', brandAnswer(true));
    expect(page).toEqual({ status: 200, indexed: false, canonical: undefined });
  });

  it('answers 503 when the API does not, and 404 when there is no such brand', async () => {
    expect(await visit(brandPage, '', {}, 500)).toMatchObject({ status: 503, indexed: false });
    await expect(visit(brandPage, '', {}, 404)).rejects.toMatchObject({ init: { status: 404 } });
  });
});

describe('the other pages', () => {
  it('offer a real collection, and not a sample or a sorted one', async () => {
    expect(await visit(collectionPage, '', collectionAnswer(false))).toEqual({
      status: 200,
      indexed: true,
      canonical: 'https://shop.example/collections/fit-a-door',
    });
    expect(await visit(collectionPage, '', collectionAnswer(true))).toMatchObject({
      indexed: false,
      canonical: undefined,
    });
    expect(await visit(collectionPage, '?sort=name', collectionAnswer(false))).toMatchObject({
      indexed: false,
      canonical: undefined,
    });
  });

  it('offer the list of brands once one of them is real', async () => {
    expect(await visit(brandsPage, '', { items: [brand(false)] })).toEqual({
      status: 200,
      indexed: true,
      canonical: 'https://shop.example/brands',
    });
    expect(await visit(brandsPage, '', { items: [brand(true)] })).toMatchObject({
      indexed: false,
      canonical: undefined,
    });
  });
});
