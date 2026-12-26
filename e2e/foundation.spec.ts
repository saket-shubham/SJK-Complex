import { expect, test, type Page } from '@playwright/test';
import { signInAsDemo } from './accounts.js';
import { DEMO } from './settings.js';
import {
  CATEGORIES,
  expectNoAccessibilityViolations,
  HOME_HEADING,
  isPhone,
  openPage,
  openProducts,
  PRODUCT,
  SITE_NAME,
} from './support.js';

// Phase 1 gate, kept: the web server, the API and the database work together, and the web
// server is the single, hardened origin a browser talks to. Runs against the production build.
// The system status page that Phase 1 used as its start page is tested in status.spec.ts.

test.describe('the web server as the single origin', () => {
  test('serves the API under /api', async ({ request }) => {
    const health = await request.get('/api/v1/health');
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });

    const ready = await request.get('/api/v1/health/ready');
    expect(ready.status()).toBe(200);
    expect(await ready.json()).toMatchObject({
      status: 'ready',
      checks: { database: 'up', migrations: 'applied' },
    });
  });

  test('passes API errors through in the standard error format', async ({ request }) => {
    const response = await request.get('/api/v1/no-such-endpoint');
    const problem = (await response.json()) as { code: string; requestId: string };

    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).toBe('application/problem+json; charset=utf-8');
    expect(problem.code).toBe('NOT_FOUND');
    expect(problem.requestId).toBe(response.headers()['x-request-id']);
  });

  test('serves the API reference outside production', async ({ request }) => {
    const response = await request.get('/api/v1/docs');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/html');
  });

  test('serves the catalogue the pages are built from', async ({ request }) => {
    const categories = await request.get('/api/v1/categories');
    expect(categories.status()).toBe(200);
    const { items } = (await categories.json()) as { items: { slug: string }[] };
    expect(items.map((item) => item.slug)).toEqual(CATEGORIES.map((category) => category.slug));
  });

  test('sends pages with a strict Content Security Policy and the other security headers', async ({
    request,
  }) => {
    const response = await request.get('/');
    const headers = response.headers();
    const html = await response.text();
    const nonce = /'nonce-([^']+)'/.exec(headers['content-security-policy'] ?? '')?.[1];

    expect(response.status()).toBe(200);
    expect(headers['content-type']).toBe('text/html; charset=utf-8');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).not.toContain('unsafe-inline');
    expect(nonce).toBeTruthy();
    // Every script in the page carries this response's nonce; none is left for the policy to block.
    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(script).toContain(`nonce="${nonce}"`);
    }
    expect(html).not.toContain(' style="');

    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['cache-control']).toBe('no-store');
    expect(headers['x-powered-by']).toBeUndefined();
    expect(headers['x-request-id']).toBeTruthy();
  });

  test('gives each page response a nonce of its own', async ({ request }) => {
    const nonceOf = async () =>
      /'nonce-([^']+)'/.exec(
        (await request.get('/help')).headers()['content-security-policy'] ?? '',
      )?.[1];

    const first = await nonceOf();
    const second = await nonceOf();
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
  });

  test('caches built files for a long time, because their names change with their content', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    const stylesheet = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');

    const response = await request.get(stylesheet ?? '');

    expect(stylesheet).toMatch(/^\/assets\/.+\.css$/);
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('loads its fonts from itself and nothing from any other site', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));

    // A product page uses both typefaces of the store: Archivo, and the one of the product code.
    await openPage(page, `/p/${PRODUCT.slug}`);
    await page.evaluate(() => document.fonts.ready);

    const origin = new URL(page.url()).origin;
    const elsewhere = requested.filter(
      (url) => !url.startsWith(origin) && !url.startsWith('data:'),
    );
    expect(elsewhere).toEqual([]);

    const fonts = requested.filter((url) => url.endsWith('.woff2'));
    expect(fonts.length).toBeGreaterThan(0);
    for (const url of fonts) expect(new URL(url).pathname).toMatch(/^\/assets\//);

    const loaded = await page.evaluate(() =>
      ['Archivo', 'JetBrains Mono', 'Inter', 'Barlow Semi Condensed'].filter((family) =>
        [...document.fonts].some(
          (font) => font.family.includes(family) && font.status === 'loaded',
        ),
      ),
    );
    // The other two are the back office's, and a page of the store does not fetch them.
    expect(loaded).toEqual(['Archivo', 'JetBrains Mono']);
  });

  test('sets the home page in Archivo, which it serves itself as well', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));

    await openPage(page, '/');
    await page.evaluate(() => document.fonts.ready);

    const origin = new URL(page.url()).origin;
    const elsewhere = requested.filter(
      (url) => !url.startsWith(origin) && !url.startsWith('data:'),
    );
    expect(elsewhere).toEqual([]);

    const fonts = requested
      .filter((url) => url.endsWith('.woff2'))
      .map((url) => new URL(url).pathname);
    for (const path of fonts) expect(path).toMatch(/^\/assets\//);
    expect(
      fonts.filter((path) => /\/archivo-latin-wdth-normal-[^/]+\.woff2$/.test(path)),
    ).toHaveLength(1);
    // The page asks early for the one file of the store's typeface, and not for the files of
    // the typefaces the back office is set in: it would fetch them for nothing.
    expect(await preloadedFonts(page)).toEqual(['archivo-latin-wdth-normal']);
    expect(fonts.filter((path) => /\/(inter|barlow)-/.test(path))).toEqual([]);

    // Archivo itself has arrived, not only the stand-in face that shows until it does, and
    // the text and the headings of the page are set in it.
    const faces = await page.evaluate(() =>
      [...document.fonts]
        .filter((font) => font.status === 'loaded')
        .map((font) => font.family.replace(/["']/g, '')),
    );
    expect(faces).toContain('Archivo');
    for (const selector of ['body', 'main h1', 'main h2', 'header a', 'footer a']) {
      const family = await page
        .locator(selector)
        .first()
        .evaluate((element) => getComputedStyle(element).fontFamily);
      expect(family, selector).toMatch(/^"?Archivo"?, "?Archivo Fallback"?, /);
    }
  });

  test('sets every page of the store in Archivo', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));
    const typeface = () => page.evaluate(() => getComputedStyle(document.body).fontFamily);

    for (const path of ['/categories', `/c/${PRODUCT.category}`, '/help', '/login']) {
      requested.length = 0;
      await openPage(page, path);
      await page.evaluate(() => document.fonts.ready);

      expect(
        requested.filter((url) => /\/(inter|barlow)-/.test(url)),
        path,
      ).toEqual([]);
      expect(await preloadedFonts(page), path).toEqual(['archivo-latin-wdth-normal']);
      expect(await typeface(), path).toMatch(/^"?Archivo"?, /);
    }
  });

  // On its own: a browser that has a font at hand from an earlier page counts it again.
  test('sets the back office in its own typefaces, without the store’s', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));

    await signInAsDemo(page, DEMO.catalogue);
    await openPage(page, '/admin');
    await page.evaluate(() => document.fonts.ready);

    expect(requested.filter((url) => /archivo/i.test(url))).toEqual([]);
    expect(await preloadedFonts(page)).toEqual([
      'inter-latin-400-normal',
      'inter-latin-600-normal',
      'barlow-semi-condensed-latin-600-normal',
    ]);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(
      /^"?Inter"?, /,
    );
  });
});

/**
 * The font files the page's head asks for early. A built file is named after its source with
 * eight characters added that change with its content; the answer leaves those out.
 */
function preloadedFonts(page: Page): Promise<string[]> {
  return page
    .locator('head link[rel="preload"][as="font"]')
    .evaluateAll((links) =>
      links.map((link) =>
        (link.getAttribute('href') ?? '')
          .replace(/^\/assets\//, '')
          .replace(/-[\w-]{8}\.woff2$/, ''),
      ),
    );
}

test.describe('an address that does not exist', () => {
  test('gets the "Page not found" page with status 404 and a way back', async ({ page }) => {
    const response = await page.goto('/this-page-does-not-exist');

    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(`Page not found | ${SITE_NAME}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await expectNoAccessibilityViolations(page);

    await page.getByRole('link', { name: 'Go to the home page' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
  });

  test('keeps the whole frame of the site, categories included', async ({ page }) => {
    await openPage(page, '/this-page-does-not-exist');

    // The footer lists the categories at every width.
    const footerCategories = page
      .getByRole('contentinfo')
      .getByRole('list', { name: 'Categories' })
      .getByRole('link');
    await expect(footerCategories).toHaveText(CATEGORIES.map((category) => category.name));

    if (!isPhone()) {
      const products = await openProducts(page);
      await expect(products.getByRole('link')).toHaveCount(CATEGORIES.length + 1);
    }
    await expect(page.getByRole('banner').getByRole('search')).toBeVisible();
  });

  test('is also the answer for an unknown category, product, buyer type or policy', async ({
    request,
  }) => {
    for (const path of [
      '/c/no-such-category',
      '/c/Not_A_Slug',
      '/p/no-such-product',
      '/solutions/hospitals',
      '/policy/no-such-policy',
      '/account/no-such-page',
      '/admin/no-such-page',
    ]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(404);
      expect(await response.text(), path).toContain('Page not found');
    }
  });

  test('includes seller and marketplace addresses, which are not part of this product', async ({
    request,
  }) => {
    for (const path of [
      '/seller',
      '/seller/register',
      '/seller/dashboard',
      '/sell',
      '/admin/sellers',
      '/admin/moderation',
      '/admin/settlements',
    ]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  test('answers a form posted to an unknown address the same way', async ({ request }) => {
    const response = await request.post('/this-page-does-not-exist', { form: { a: 'b' } });
    expect(response.status()).toBe(404);
  });

  test('is answered cheaply for missing built files', async ({ request }) => {
    const response = await request.get('/assets/missing-file.js');

    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).toContain('text/plain');
  });
});
