import { expect, test, type Page } from '@playwright/test';
import { CATEGORIES, HOME_HEADING, isPhone, openPage, PRODUCT, SITE_NAME } from './support.js';

// Phase 2: what the site tells search engines and share previews. This server is the
// demonstration build: SEARCH_INDEXING is off, so every page is kept out of search engines.
// The launched configuration is tested in indexing-on.spec.ts.

test.beforeEach(() => {
  test.skip(isPhone(), 'Does not depend on the width; runs in the desktop project.');
});

/** The content of a `<meta>` tag, by `name` or `property`. */
function meta(page: Page, key: string): Promise<string | null> {
  return page.locator(`meta[name="${key}"], meta[property="${key}"]`).getAttribute('content');
}

test.describe('page head', () => {
  const PAGES = [
    { path: '/', title: SITE_NAME, canonical: '/' },
    { path: '/categories', title: `All categories | ${SITE_NAME}`, canonical: '/categories' },
    {
      path: `/c/${PRODUCT.category}`,
      title: `Fasteners and fixings | ${SITE_NAME}`,
      canonical: `/c/${PRODUCT.category}`,
    },
    {
      path: '/solutions/office',
      title: `Supplies for offices and facilities | ${SITE_NAME}`,
      canonical: '/solutions/office',
    },
    { path: '/help', title: `Help | ${SITE_NAME}`, canonical: '/help' },
    { path: '/contact', title: `Contact | ${SITE_NAME}`, canonical: '/contact' },
  ];

  for (const { path, title, canonical } of PAGES) {
    test(`${path} has a title, a description, one address and a share preview`, async ({
      page,
      baseURL,
    }) => {
      await openPage(page, path);

      await expect(page).toHaveTitle(title);
      const description = (await meta(page, 'description')) ?? '';
      expect(description.length).toBeGreaterThan(50);
      expect(description.length).toBeLessThan(200);

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `${baseURL}${canonical}`,
      );
      expect(await meta(page, 'og:url')).toBe(`${baseURL}${canonical}`);
      expect(await meta(page, 'og:title')).toBe(title);
      expect(await meta(page, 'og:description')).toBe(description);
      expect(await meta(page, 'og:site_name')).toBe(SITE_NAME);
      expect(await meta(page, 'og:type')).toBe('website');
      expect(await meta(page, 'og:locale')).toBe('en_IN');
      expect(await meta(page, 'og:image')).toBe(`${baseURL}/share-image.png`);
      expect(await meta(page, 'og:image:alt')).toMatch(/drawing/);
      expect(await meta(page, 'twitter:card')).toBe('summary_large_image');
      // A demonstration is not for search engines, whatever the page.
      expect(await meta(page, 'robots')).toBe('noindex, nofollow');
    });
  }

  test('says what language the page is in and suits small screens', async ({ page }) => {
    // The colour a phone gives its own bars is the colour of the header's band: the peacock
    // of the home page (Phase 15), and the store's navy on every other page.
    for (const [path, band] of [
      ['/', '#00464e'],
      ['/categories', '#14213d'],
    ] as const) {
      await openPage(page, path);
      await expect(page.locator('html'), path).toHaveAttribute('lang', 'en-IN');
      expect(await meta(page, 'viewport'), path).toBe('width=device-width, initial-scale=1');
      await expect(page.locator('meta[name="theme-color"]'), path).toHaveCount(1);
      expect(await meta(page, 'theme-color'), path).toBe(band);
      await expect(page.locator('meta[charset]'), path).toHaveAttribute('charset', 'utf-8');
    }
  });

  test('names the colour of the page that is shown, also after a move without a reload', async ({
    page,
  }) => {
    await openPage(page, '/');
    expect(await meta(page, 'theme-color')).toBe('#00464e');

    // By links of the header, so that the test does not hang on what the home page holds.
    await page.getByRole('banner').getByRole('link', { name: 'All categories' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All categories');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#14213d');
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);

    await page.getByRole('banner').getByRole('link', { name: 'KP' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#00464e');
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
  });

  test('gives a different description to each kind of page', async ({ request }) => {
    const descriptions = new Map<string, string>();
    for (const path of [
      '/',
      '/categories',
      '/c/plumbing-fittings',
      '/c/storage-shelving',
      '/solutions/home',
      '/help',
      '/contact',
      '/policy/returns',
      '/cart',
    ]) {
      const html = await (await request.get(path)).text();
      const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
      expect(description, path).not.toBe('');
      const other = descriptions.get(description);
      expect(other, `${path} has the description of ${other}`).toBeUndefined();
      descriptions.set(description, path);
    }
  });

  test('changes the title and the tags when moving between pages without a reload', async ({
    page,
    baseURL,
  }) => {
    await openPage(page, '/categories');
    await page.getByRole('main').getByRole('link', { name: 'Storage and shelving' }).click();

    await expect(page).toHaveTitle(`Storage and shelving | ${SITE_NAME}`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${baseURL}/c/storage-shelving`,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('meta[name="description"]')).toHaveCount(1);
  });

  test('gives no single address to pages that have none worth pointing to', async ({ page }) => {
    for (const path of [
      '/search?q=hinge',
      // A category list filtered, sorted or past its first page is not the category's address.
      `/c/${PRODUCT.category}?sort=name`,
      `/c/${PRODUCT.category}?attr=material%3AMild+steel`,
      `/c/${PRODUCT.category}?page=2`,
      '/cart',
      '/login',
      '/register',
      '/forgot-password',
      '/business/apply',
      '/design-system',
      '/status',
    ]) {
      await openPage(page, path);
      await expect(page.locator('link[rel="canonical"]'), path).toHaveCount(0);
      expect(await meta(page, 'robots'), path).toBe('noindex, nofollow');
    }
  });
});

test.describe('share picture and icon', () => {
  test('the share picture is an original drawing of the stated size', async ({ request }) => {
    const response = await request.get('/share-image.png');
    const bytes = await response.body();

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
    // A PNG's width and height are the two numbers after its header.
    expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(bytes.readUInt32BE(16)).toBe(1200);
    expect(bytes.readUInt32BE(20)).toBe(630);
    expect(bytes.length).toBeLessThan(300_000);
  });

  test('the icon is served, and is the same hexagonal mark as the header', async ({ page }) => {
    await openPage(page, '/');
    const href = await page.locator('link[rel="icon"]').getAttribute('href');
    const response = await page.request.get(href ?? '');

    expect(href).toBe('/favicon.svg');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/svg+xml');
    expect(await response.text()).toContain('#f59e0b');
  });
});

test.describe('what crawlers are told', () => {
  test('robots.txt turns every crawler away from the demonstration', async ({ request }) => {
    const response = await request.get('/robots.txt');
    const lines = (await response.text()).split('\n');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('text/plain; charset=utf-8');
    expect(lines).toContain('User-agent: *');
    expect(lines).toContain('Disallow: /');
    expect(lines.some((line) => line.startsWith('Sitemap:'))).toBe(false);
    expect(lines.some((line) => line.startsWith('Allow:'))).toBe(false);
  });

  test('every response says "do not index", pages and files alike', async ({ request }) => {
    for (const path of [
      '/',
      '/categories',
      '/robots.txt',
      '/sitemap.xml',
      '/share-image.png',
      '/favicon.svg',
      '/no-such-page',
      '/api/v1/health',
    ]) {
      const response = await request.get(path);
      expect(response.headers()['x-robots-tag'], path).toBe('noindex, nofollow');
    }
  });

  test('the sitemap lists the pages that will be indexable, and only those', async ({
    request,
    baseURL,
  }) => {
    const response = await request.get('/sitemap.xml');
    const xml = await response.text();
    const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('application/xml; charset=utf-8');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(listed).toEqual([
      `${baseURL}/`,
      `${baseURL}/categories`,
      ...CATEGORIES.map((category) => `${baseURL}/c/${category.slug}`),
      `${baseURL}/solutions/home`,
      `${baseURL}/solutions/office`,
      `${baseURL}/solutions/business`,
      // How business buying works (Phase 9). Brand and collection pages join the list when
      // they hold products that are not samples; the demo catalogue has none.
      `${baseURL}/business`,
      `${baseURL}/help`,
      `${baseURL}/contact`,
    ]);
    // Demo products, draft policies, search results, sample brands and collections, a
    // visitor's own pages and the forms are not in it.
    expect(xml).not.toMatch(
      /\/p\/|\/policy\/|\/search|\/cart|\/account|\/admin|\/status|\/design-system/,
    );
    expect(xml).not.toMatch(/\/brands|\/collections|\/compare|\/bulk-quote|\/business\/apply/);
  });

  test('every address in the sitemap answers and names itself as its own address', async ({
    request,
  }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? '');

    expect(listed.length).toBeGreaterThan(10);
    for (const address of listed) {
      const response = await request.get(address);
      const html = await response.text();
      expect(response.status(), address).toBe(200);
      expect(html, address).toContain(`<link rel="canonical" href="${address}"/>`);
    }
  });

  test('the old wishlist address forwards for good to the one under the account', async ({
    request,
  }) => {
    const response = await request.get('/wishlist', { maxRedirects: 0 });

    expect(response.status()).toBe(301);
    expect(response.headers().location).toBe('/account/wishlist');
  });
});
