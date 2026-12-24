import { expect, test, type APIRequestContext } from '@playwright/test';
import { createSignedInAccount, signInAsDemo } from './accounts.js';
import { DEMO } from './settings.js';
import { read } from './shop.js';
import { isPhone, openPage, PRODUCT, SITE_NAME, unfoundedClaimsIn } from './support.js';

// Phase 11 gate: "indexing strategy verified on real rendered HTML". The pages are fetched as
// a crawler fetches them, without running a script, and what is checked is the HTML the
// server sent: that the content is in it, and what it tells a search engine.
//
// This server is the demonstration build, so nothing may be indexed here. What the launched
// site says is in indexing-on.spec.ts.

test.beforeEach(() => {
  test.skip(isPhone(), 'Does not depend on the width; runs in the desktop project.');
});

interface Sent {
  status: number;
  html: string;
  /** What can be read: the main part without tags, with single spaces. */
  text: string;
  title: string | undefined;
  description: string | undefined;
  robots: string | undefined;
  canonical: string | undefined;
  /** The blocks of structured data. */
  data: string[];
}

function decoded(text: string): string {
  return text
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

async function sentPage(request: APIRequestContext, path: string): Promise<Sent> {
  const response = await request.get(path);
  const html = await response.text();
  const tag = (pattern: RegExp) => {
    const found = pattern.exec(html)?.[1];
    return found === undefined ? undefined : decoded(found);
  };
  // Only what is inside the main part of the page: not the data its scripts start from.
  const main = /<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? '';
  return {
    status: response.status(),
    html,
    text: decoded(
      main
        .replace(/<script\b[\s\S]*?<\/script>/g, ' ')
        .replace(/<!--.*?-->/g, '')
        .replace(/<[^>]+>/g, ' '),
    ).replace(/\s+/g, ' '),
    title: tag(/<title>([^<]*)<\/title>/),
    description: tag(/<meta name="description" content="([^"]*)"/),
    robots: tag(/<meta name="robots" content="([^"]*)"/),
    canonical: tag(/<link rel="canonical" href="([^"]*)"/),
    data: [
      ...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
    ].map((match) => match[1] ?? ''),
  };
}

const tidy = (text: string): string => text.replace(/\s+/g, ' ');
const rupees = (minor: number): string => `₹${(minor / 100).toLocaleString('en-IN')}`;

interface Card {
  title: string;
  sku: string;
  price: { amountMinor: number };
}

/** Every card is in the HTML with its name, code and price. */
function expectCards(page: Sent, cards: readonly Card[], path: string): void {
  expect(cards.length, path).toBeGreaterThan(0);
  for (const card of cards) {
    expect(page.text, `${path}: ${card.sku}`).toContain(tidy(card.title));
    expect(page.text, `${path}: ${card.sku}`).toContain(`Code ${card.sku}`);
    expect(page.text, `${path}: ${card.sku}`).toContain(rupees(card.price.amountMinor));
  }
}

test.describe('the HTML the server sends', () => {
  test('a product page holds its name, price and specifications, and describes no sample product', async ({
    request,
  }) => {
    const product = await read<{
      title: string;
      description: string;
      specifications: { label: string; value: string; unit: string | null }[];
      variants: { sku: string; price: { amountMinor: number } }[];
    }>(request, `/products/${PRODUCT.slug}`);
    const page = await sentPage(request, `/p/${PRODUCT.slug}`);

    expect(page.status).toBe(200);
    expect(page.title).toBe(`${product.title} | ${SITE_NAME}`);
    expect(page.description?.length ?? 0).toBeGreaterThan(30);
    expect(page.text).toContain(tidy(product.title));
    expect(page.text).toContain(tidy(product.description));
    expect(page.text).toContain('Demo product');
    for (const variant of product.variants) {
      expect(page.text).toContain(rupees(variant.price.amountMinor));
    }
    expect(product.specifications.length).toBeGreaterThan(2);
    for (const { label, value, unit } of product.specifications) {
      expect(page.text).toContain(tidy(`${label} ${value}${unit === null ? '' : ` ${unit}`}`));
    }
    expect(unfoundedClaimsIn(page.text, { stockStated: true })).toEqual([]);

    // A sample product: not for search engines, no address of its own, nothing described.
    for (const path of [`/p/${PRODUCT.slug}`, `/p/${PRODUCT.slug}?variant=DEMO-FF-5001-P200`]) {
      const sent = await sentPage(request, path);
      expect(sent.robots, path).toBe('noindex, nofollow');
      expect(sent.canonical, path).toBeUndefined();
      expect(sent.data, path).toEqual([]);
    }
  });

  test('a category page holds its products and names its one address', async ({
    request,
    baseURL,
  }) => {
    const path = `/c/${PRODUCT.category}`;
    const page = await sentPage(request, path);
    const { items } = await read<{ items: Card[] }>(
      request,
      `/products?category=${PRODUCT.category}`,
    );

    expect(page.status).toBe(200);
    expect(page.title).toBe(`Fasteners and fixings | ${SITE_NAME}`);
    expect(page.description?.length ?? 0).toBeGreaterThan(50);
    expectCards(page, items, path);
    expect(page.canonical).toBe(`${baseURL}${path}`);
    // The switch for search engines is off: no page may be indexed or described.
    expect(page.robots).toBe('noindex, nofollow');
    expect(page.data).toEqual([]);
  });

  test('a brand page and a collection page hold their products; samples name no address', async ({
    request,
  }) => {
    const brand = await read<{ brand: { name: string }; products: { items: Card[] } }>(
      request,
      '/brands/northfield-demo',
    );
    const collection = await read<{
      collection: { title: string; summary: string };
      products: { items: Card[] };
    }>(request, '/collections/put-up-shelves-demo');
    const descriptions = new Set<string>();
    for (const [path, title, items] of [
      ['/brands/northfield-demo', brand.brand.name, brand.products.items],
      ['/collections/put-up-shelves-demo', collection.collection.title, collection.products.items],
    ] as const) {
      const page = await sentPage(request, path);
      expect(page.status, path).toBe(200);
      expect(page.title, path).toBe(`${title} | ${SITE_NAME}`);
      expect(page.description?.length ?? 0, path).toBeGreaterThan(30);
      descriptions.add(page.description ?? '');
      expectCards(page, items, path);
      expect(unfoundedClaimsIn(page.text), path).toEqual([]);
      expect(page.robots, path).toBe('noindex, nofollow');
      expect(page.canonical, path).toBeUndefined();
      expect(page.data, path).toEqual([]);
    }
    expect(descriptions.size).toBe(2);
    const shelves = await sentPage(request, '/collections/put-up-shelves-demo');
    expect(shelves.text).toContain(tidy(collection.collection.summary));

    // The lists of them hold only samples, so they are not offered either.
    for (const [path, name] of [
      ['/brands', brand.brand.name],
      ['/collections', collection.collection.title],
    ] as const) {
      const page = await sentPage(request, path);
      expect(page.text, path).toContain(name);
      expect(page.robots, path).toBe('noindex, nofollow');
      expect(page.canonical, path).toBeUndefined();
      expect(page.data, path).toEqual([]);
    }
  });

  test('comparison, filtered, later and search pages name no address and describe nothing', async ({
    request,
  }) => {
    for (const path of [
      `/compare?slug=${PRODUCT.slug}`,
      '/compare',
      `/c/${PRODUCT.category}?sort=price_asc`,
      `/c/${PRODUCT.category}?attr=material%3AMild+steel`,
      `/c/${PRODUCT.category}?page=2`,
      `/c/${PRODUCT.category}?compare=${PRODUCT.slug}`,
      '/brands/northfield-demo?sort=name',
      '/collections/put-up-shelves-demo?page=2',
      '/search?q=hinge',
      '/search',
    ]) {
      const page = await sentPage(request, path);
      expect(page.status, path).toBe(200);
      expect(page.robots, path).toBe('noindex, nofollow');
      expect(page.canonical, path).toBeUndefined();
      expect(page.data, path).toEqual([]);
    }
  });

  test('account and staff pages name no address and describe nothing', async ({ page }) => {
    await createSignedInAccount(page);
    for (const path of ['/account/wishlist', '/account/purchase-lists', '/account/orders']) {
      const sent = await sentPage(page.request, path);
      expect(sent.status, path).toBe(200);
      expect(sent.robots, path).toBe('noindex, nofollow');
      expect(sent.canonical, path).toBeUndefined();
      expect(sent.data, path).toEqual([]);
    }
    await signInAsDemo(page, DEMO.catalogue);
    const staff = await sentPage(page.request, '/admin/collections');
    expect(staff.status).toBe(200);
    expect(staff.robots).toBe('noindex, nofollow');
    expect(staff.canonical).toBeUndefined();
    expect(staff.data).toEqual([]);
  });

  test('the sitemap lists no sample, no choice of a visitor’s and nothing private', async ({
    request,
    baseURL,
  }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? '');
    expect(listed).toContain(`${baseURL}/c/${PRODUCT.category}`);
    for (const address of listed) {
      expect(address).not.toMatch(/\?|-demo|\/(p|compare|search|account|admin|cart|checkout)\b/);
      // Each names itself as its one address: nothing in the list is a copy of another page.
      const page = await sentPage(request, address);
      expect(page.status, address).toBe(200);
      expect(page.canonical, address).toBe(address);
    }
    // Only sample brands and collections exist, so neither list is there yet.
    expect(listed).not.toContain(`${baseURL}/brands`);
    expect(listed).not.toContain(`${baseURL}/collections`);
  });
});

test.describe('files of the build', () => {
  test('a second visit fetches no file under /assets again', async ({ page }) => {
    /** The files under /assets this page used, and how many bytes came over the network. */
    const assets = () =>
      page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .filter((entry) => new URL(entry.name).pathname.startsWith('/assets/'))
          .map((entry) => ({
            name: new URL(entry.name).pathname,
            bytes: (entry as PerformanceResourceTiming).transferSize,
          })),
      );
    for (const path of ['/', `/c/${PRODUCT.category}`, `/p/${PRODUCT.slug}`]) {
      await openPage(page, path);
      await page.waitForLoadState('networkidle');
      await page.goto('about:blank');
      await openPage(page, path);
      await page.waitForLoadState('networkidle');
      const second = await assets();
      expect(second.length, path).toBeGreaterThan(5);
      expect(
        second.filter((asset) => asset.bytes > 0),
        path,
      ).toEqual([]);
    }
  });

  test('a file that is not there is a 404 that nobody keeps', async ({ request }) => {
    const response = await request.get('/assets/nothing-AbCd1234.js');
    expect(response.status()).toBe(404);
    expect(response.headers()['cache-control']).toBe('no-store');
  });
});
