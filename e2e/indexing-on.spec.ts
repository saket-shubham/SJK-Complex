import { expect, test, type APIRequestContext } from '@playwright/test';
import { CATEGORIES, PRODUCT } from './support.js';

// Runs only against a web server configured as the launched site: APP_ENV=production,
// SEARCH_INDEXING=true and PUBLIC_ORIGIN=https://shop.example (playwright.config.ts).
//
// It proves that the one switch opens the right pages to search engines and no others, and
// that every absolute address is built from the public origin, not from the address the
// server happens to be reached at. The pages are read over plain HTTP, as a crawler does.

const PUBLIC_ORIGIN = 'https://shop.example';

interface Head {
  status: number;
  robots: string | undefined;
  canonical: string | undefined;
  ogUrl: string | undefined;
  ogImage: string | undefined;
  robotsHeader: string | undefined;
  /** The blocks of structured data, as they were sent. */
  data: string[];
}

async function headOf(request: APIRequestContext, path: string): Promise<Head> {
  const response = await request.get(path);
  const html = await response.text();
  const tag = (pattern: RegExp) => pattern.exec(html)?.[1];
  return {
    status: response.status(),
    robots: tag(/<meta name="robots" content="([^"]*)"/),
    canonical: tag(/<link rel="canonical" href="([^"]*)"/),
    ogUrl: tag(/<meta property="og:url" content="([^"]*)"/),
    ogImage: tag(/<meta property="og:image" content="([^"]*)"/),
    robotsHeader: response.headers()['x-robots-tag'],
    data: [
      ...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
    ].map((match) => match[1] ?? ''),
  };
}

test.describe('with search indexing switched on', () => {
  const INDEXABLE = [
    '/',
    '/categories',
    ...CATEGORIES.map((category) => `/c/${category.slug}`),
    '/solutions/home',
    '/solutions/office',
    '/solutions/business',
    '/business',
    '/help',
    '/contact',
  ];

  test('the public pages may be indexed, each under its address on the public origin', async ({
    request,
  }) => {
    for (const path of INDEXABLE) {
      const head = await headOf(request, path);

      expect(head.status, path).toBe(200);
      expect(head.robots, path).toBe('index, follow');
      expect(head.canonical, path).toBe(`${PUBLIC_ORIGIN}${path}`);
      expect(head.ogUrl, path).toBe(`${PUBLIC_ORIGIN}${path}`);
      expect(head.ogImage, path).toBe(`${PUBLIC_ORIGIN}/share-image.png`);
      expect(head.robotsHeader, path).toBeUndefined();
    }
  });

  test('everything else stays out: demo products, drafts, search, placeholders and sign-in', async ({
    request,
  }) => {
    const KEPT_OUT = [
      `/p/${PRODUCT.slug}`, // a demo product, and an interim page
      '/policy/returns', // a draft the owner has not approved
      '/policy/privacy',
      '/search?q=hinge',
      '/search',
      // A category in another arrangement: only the list as a first visit shows it is indexed.
      `/c/${PRODUCT.category}?sort=price_asc`,
      `/c/${PRODUCT.category}?attr=material%3AMild+steel`,
      `/c/${PRODUCT.category}?price_max=100`,
      `/c/${PRODUCT.category}?page=2`,
      `/p/${PRODUCT.slug}?variant=DEMO-FF-5001-P200`,
      '/cart', // a visitor's own, and the checkout, which sends a visitor to sign in
      '/checkout',
      '/bulk-quote', // a form to sign in for, not content
      '/compare', // one visitor's own choice of products
      '/login', // signing in and the pages the emailed links open
      '/register',
      '/forgot-password',
      '/verify-email',
      '/reset-password',
      '/business/apply',
      '/status',
      '/design-system',
    ];
    for (const path of KEPT_OUT) {
      const head = await headOf(request, path);
      expect(head.status, path).toBe(200);
      expect(head.robots, path).toBe('noindex, nofollow');
    }
    // An address that only fills in nothing is still the category itself.
    const empty = await headOf(request, `/c/${PRODUCT.category}?price_min=&price_max=&sort=`);
    expect(empty.robots).toBe('index, follow');
    expect(empty.canonical).toBe(`${PUBLIC_ORIGIN}/c/${PRODUCT.category}`);
    // And a filtered one names no address of its own.
    const filtered = await headOf(request, `/c/${PRODUCT.category}?sort=price_asc`);
    expect(filtered.canonical).toBeUndefined();
  });

  test('a category describes its place in the store, on the public origin, and nothing else', async ({
    request,
  }) => {
    for (const { slug } of CATEGORIES) {
      const path = `/c/${slug}`;
      const { data } = await headOf(request, path);
      expect(data, path).toHaveLength(1);
      const trail = JSON.parse(data[0] ?? '') as {
        '@type': string;
        itemListElement: { item?: string }[];
      };
      expect(trail['@type'], path).toBe('BreadcrumbList');
      const addresses = trail.itemListElement.flatMap(({ item }) => item ?? []);
      expect(addresses.length, path).toBeGreaterThan(0);
      for (const address of addresses) {
        expect(new URL(address).origin, `${path}: ${address}`).toBe(PUBLIC_ORIGIN);
      }
      expect(data[0], path).not.toMatch(/aggregateRating|"review"|availability/i);
    }
  });

  test('samples, choices and searches name no address and describe nothing', async ({
    request,
  }) => {
    const category = `/c/${PRODUCT.category}`;
    for (const path of [
      `/p/${PRODUCT.slug}`,
      `/p/${PRODUCT.slug}?variant=DEMO-FF-5001-P200`,
      `${category}?sort=price_asc`,
      `${category}?attr=material%3AMild+steel`,
      `${category}?page=2`,
      `${category}?compare=${PRODUCT.slug}`,
      // Only sample products are in them, so there is nothing to find yet.
      '/brands',
      '/brands/northfield-demo',
      '/collections',
      '/collections/put-up-shelves-demo',
      `/compare?slug=${PRODUCT.slug}`,
      '/search?q=hinge',
    ]) {
      const head = await headOf(request, path);
      expect(head.status, path).toBe(200);
      expect(head.robots, path).toBe('noindex, nofollow');
      expect(head.canonical, path).toBeUndefined();
      expect(head.data, path).toEqual([]);
    }
    for (const path of INDEXABLE.filter((address) => !address.startsWith('/c/'))) {
      expect((await headOf(request, path)).data, path).toEqual([]);
    }
  });

  test('the browser accepts the structured data of a category under the content policy', async ({
    page,
  }) => {
    const refused: string[] = [];
    page.on('console', (message) => {
      if (/content security policy/i.test(message.text())) refused.push(message.text());
    });
    await page.goto(`/c/${PRODUCT.category}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
    expect(refused).toEqual([]);
  });

  test('the account area and the back office show a crawler nothing at all', async ({
    request,
  }) => {
    for (const path of ['/account', '/account/orders', '/admin', '/admin/orders', '/admin/audit']) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(302);
      expect(response.headers().location, path).toBe(`/login?next=${encodeURIComponent(path)}`);
      // Where it leads is not indexable either.
      const head = await headOf(request, path);
      expect(head.robots, path).toBe('noindex, nofollow');
      expect(head.canonical, path).toBeUndefined();
    }
  });

  test('a page that does not exist is not indexable either', async ({ request }) => {
    for (const path of ['/no-such-page', '/c/no-such-category', '/solutions/hospitals']) {
      const head = await headOf(request, path);
      expect(head.status, path).toBe(404);
      expect(head.robots, path).toBe('noindex, nofollow');
      expect(head.canonical, path).toBeUndefined();
    }
  });

  test('robots.txt opens the store, keeps the private parts closed and names the sitemap', async ({
    request,
  }) => {
    const response = await request.get('/robots.txt');
    const lines = (await response.text()).split('\n');

    expect(response.status()).toBe(200);
    expect(response.headers()['x-robots-tag']).toBeUndefined();
    expect(lines).toContain('User-agent: *');
    expect(lines).not.toContain('Disallow: /');
    for (const path of [
      '/account',
      '/admin',
      '/api/',
      '/cart',
      '/checkout',
      '/search',
      '/status',
      '/design-system',
      '/login',
    ]) {
      expect(lines, path).toContain(`Disallow: ${path}`);
    }
    expect(lines).toContain(`Sitemap: ${PUBLIC_ORIGIN}/sitemap.xml`);
  });

  test('the sitemap lists exactly the indexable pages, on the public origin', async ({
    request,
  }) => {
    const response = await request.get('/sitemap.xml');
    const xml = await response.text();
    const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

    expect(response.status()).toBe(200);
    expect(listed).toEqual(INDEXABLE.map((path) => `${PUBLIC_ORIGIN}${path}`));
  });

  test('no page in the sitemap is one that robots.txt closes', async ({ request }) => {
    const robots = (await (await request.get('/robots.txt')).text())
      .split('\n')
      .filter((line) => line.startsWith('Disallow: '))
      .map((line) => line.slice('Disallow: '.length));

    for (const path of INDEXABLE) {
      const closedBy = robots.find((prefix) => path.startsWith(prefix));
      expect(closedBy, `${path} is closed by "${closedBy}"`).toBeUndefined();
    }
  });

  test('the site still says that it is a demonstration: the switch changes nothing else', async ({
    request,
  }) => {
    const html = await (await request.get('/')).text();
    expect(html).toContain('Sample products and prices. Payments are simulated: no money moves.');
    expect(html).toContain('demo price');
  });
});
