import { expect, test } from '@playwright/test';
import { CHAPTERS } from './story.js';
import {
  expectNoAccessibilityViolations,
  HOME_HEADING,
  horizontalOverflow,
  isPhone,
  openPage,
  openProducts,
  PRODUCT,
  SITE_NAME,
} from './support.js';

// Runs only against a web server whose API address leads nowhere (playwright.config.ts).
// When the API cannot be reached the site must keep its frame, say plainly what is missing,
// answer with a status that monitoring can see, and stay usable.

const CATALOGUE_PAGES = [
  { path: '/', heading: HOME_HEADING, message: 'The categories could not be loaded' },
  { path: '/categories', heading: 'All categories', message: 'The categories could not be loaded' },
  {
    path: `/c/${PRODUCT.category}`,
    heading: 'Category',
    message: 'This category could not be loaded',
  },
  { path: `/p/${PRODUCT.slug}`, heading: 'Product', message: 'This product could not be loaded' },
  {
    path: '/solutions/home',
    heading: 'Hardware for your home',
    message: 'The categories could not be loaded',
  },
  {
    path: '/search?q=hinge',
    heading: 'Search results for “hinge”',
    message: 'Search is not available right now',
  },
] as const;

test.describe('when the API cannot be reached', () => {
  for (const { path, heading, message } of CATALOGUE_PAGES) {
    test(`${path} says what is missing, with status 503 and a reference`, async ({ page }) => {
      const response = await openPage(page, path);
      const main = page.getByRole('main');

      expect(response?.status()).toBe(503);
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(heading);
      const alert = main.getByRole('alert').first();
      await expect(alert).toContainText(message);
      await expect(alert).toContainText('The catalogue service did not answer.');
      // The reference shown is the one in the response, so support can find the request.
      const reference = response?.headers()['x-request-id'] ?? '';
      expect(reference).not.toBe('');
      await expect(alert).toContainText(`Reference: ${reference}`);
      // No technical detail is shown to the visitor.
      await expect(main).not.toContainText(/ECONNREFUSED|fetch failed|127\.0\.0\.1|stack|Error:/);

      // The frame is whole and the page is still a page.
      await expect(page.getByRole('banner')).toContainText('KP');
      await expect(page.getByRole('contentinfo')).toContainText('Demonstration build.');
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await expectNoAccessibilityViolations(page);
    });
  }

  test('the home page keeps everything that does not come from the catalogue', async ({ page }) => {
    await openPage(page, '/');
    const main = page.getByRole('main');

    await expect(main.getByRole('link', { name: 'Browse categories' })).toBeVisible();
    // The story keeps its words, and has no product and nothing to choose from.
    for (const chapter of CHAPTERS.filter(({ id }) => id !== 'bolts')) {
      await expect(main.getByRole('heading', { name: chapter.title, exact: true })).toBeVisible();
    }
    // No pack of fifty was sent, so none is promised.
    await expect(main.getByRole('heading', { name: 'A pack is a count' })).toBeVisible();
    await expect(main.locator('.kps-row')).toHaveCount(0);
    await expect(main.locator('.kps-choice')).toHaveCount(0);
    await expect(
      main.getByRole('region', { name: 'What are you fitting out?' }).getByRole('link'),
    ).toHaveCount(3);
    await expect(
      main.getByRole('region', { name: 'Before you order' }).getByRole('link'),
    ).toHaveCount(4);
    await expect(main.getByRole('alert')).toHaveText([
      /The categories could not be loaded/,
      /The products could not be loaded/,
    ]);
    // Each stands inside a section, so its title sits one level below the section's heading.
    await expect(main.getByRole('alert').getByRole('heading', { level: 3 })).toHaveCount(2);
    await expect(main.getByRole('alert').getByRole('heading', { level: 2 })).toHaveCount(0);
    // Nothing is shown in place of the missing products: no placeholders dressed as content.
    await expect(main.getByRole('article')).toHaveCount(0);
  });

  test('the header and footer do without the categories but keep every other link', async ({
    page,
  }) => {
    await openPage(page, '/');
    const footer = page.getByRole('contentinfo');

    await expect(footer.getByRole('heading', { level: 2 })).toHaveText([
      'Shop',
      'Business buyers',
      'Support',
      'About this site',
    ]);
    await expect(footer.getByRole('link', { name: 'All categories' })).toBeVisible();

    if (isPhone()) {
      await page.getByRole('button', { name: 'Menu' }).click();
      const drawer = page.getByRole('dialog', { name: 'Menu' });
      await expect(drawer.getByRole('link', { name: 'All categories' })).toBeVisible();
      await expect(drawer.getByRole('link', { name: 'Help', exact: true })).toBeVisible();
    } else {
      const products = await openProducts(page);
      await expect(products.getByRole('link')).toHaveText(['All categories']);
    }
  });

  test('pages that need nothing from the API are unaffected', async ({ request }) => {
    for (const path of [
      '/help',
      '/contact',
      '/policy/delivery',
      '/business',
      '/design-system',
      '/search',
      '/robots.txt',
      '/font-licences.txt',
    ]) {
      expect((await request.get(path)).status(), path).toBe(200);
    }
  });

  test('the cart says that it could not be loaded, and that nothing in it is lost', async ({
    page,
  }) => {
    const response = await openPage(page, '/cart');
    const main = page.getByRole('main');

    expect(response?.status()).toBe(503);
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Cart');
    const alert = main.getByRole('alert').first();
    await expect(alert).toContainText('Your cart could not be loaded');
    await expect(alert).toContainText('Nothing in it has been lost');
    await expect(alert).toContainText('Reference:');
    await expect(main).not.toContainText(/ECONNREFUSED|fetch failed|127\.0\.0\.1|stack|Error:/);
    // It does not pretend to be an empty cart, and offers no form that could not work.
    await expect(main).not.toContainText('Your cart is empty');
    await expect(main.locator('form, input')).toHaveCount(0);
    // The header is whole; its cart link simply has no count.
    const cart = page.getByRole('banner').getByRole('link', { name: 'Cart' });
    await expect(cart).toHaveAccessibleName('Cart');
    await expect(page.getByRole('contentinfo')).toContainText('Demonstration build.');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await expectNoAccessibilityViolations(page);
  });

  test('pages that need to know who is signed in say that they are unavailable', async ({
    page,
  }) => {
    // Signing in needs the API, and so does deciding who may see an account or staff page.
    // None of them guesses: each answers 503, in the store's frame, with a reference.
    for (const path of [
      '/login',
      '/register',
      '/forgot-password',
      '/account',
      '/account/orders',
      '/checkout',
      // Pages of Phases 9 and 11 that show one thing to a visitor and another to an account
      '/bulk-quote',
      '/account/quotes',
      '/account/wishlist',
      '/admin',
      '/admin/audit',
      '/admin/quotes',
    ]) {
      const response = await openPage(page, path);

      expect(response?.status(), path).toBe(503);
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(
        'This page is unavailable right now',
      );
      await expect(page.getByRole('main'), path).toContainText('Reference:');
      await expect(page.getByRole('banner'), path).toBeVisible();
      await expect(page.getByRole('contentinfo'), path).toBeVisible();
      // Nothing of the page itself: no form to type a password into, no staff menu.
      await expect(page.getByRole('main').locator('form, input'), path).toHaveCount(0);
      await expect(page.getByRole('navigation', { name: /Back office|Account/ }), path).toHaveCount(
        0,
      );
    }
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await expectNoAccessibilityViolations(page);
  });

  test('moving between pages still works, and shows the same message without a reload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openPage(page, '/help');

    await page.getByRole('contentinfo').getByRole('link', { name: 'All categories' }).click();

    await expect(page).toHaveURL(/\/categories$/);
    await expect(page).toHaveTitle(`All categories | ${SITE_NAME}`);
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'The categories could not be loaded',
    );
    await expect(page.getByRole('main')).toBeFocused();

    // And back to a page that works.
    await page.getByRole('contentinfo').getByRole('link', { name: 'Contact' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contact');
    expect(errors).toEqual([]);
  });

  test('search still answers for an empty or over-long request, which need no API', async ({
    request,
  }) => {
    expect((await request.get('/search?q=')).status()).toBe(200);
    expect((await request.get(`/search?q=${'x'.repeat(101)}`)).status()).toBe(400);
  });

  test('an address that does not exist is still "not found", not "unavailable"', async ({
    page,
  }) => {
    const response = await openPage(page, '/no-such-page');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    // Text that cannot be a category or product address is refused without asking the API.
    expect((await page.request.get('/c/Not_A_Slug')).status()).toBe(404);
    expect((await page.request.get('/p/..%2Fadmin')).status()).toBe(404);
    expect((await page.request.get('/solutions/hospitals')).status()).toBe(404);
  });

  test('the sitemap asks crawlers to come back later instead of listing half a site', async ({
    request,
  }) => {
    const response = await request.get('/sitemap.xml');

    expect(response.status()).toBe(503);
    expect(response.headers()['retry-after']).toBe('120');
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(await response.text()).not.toContain('<urlset');
  });

  test('the system status page reports it', async ({ page }) => {
    const response = await openPage(page, '/status');
    const checks = page.getByRole('region', { name: 'Service checks' });

    expect(response?.status()).toBe(200);
    await expect(checks.getByRole('status')).toContainText(
      'The web server could not reach the API.',
    );
    await expect(checks).toContainText('Not reachable');
  });

  test('a failed page is never cached', async ({ request }) => {
    const response = await request.get('/categories');
    expect(response.status()).toBe(503);
    expect(response.headers()['cache-control']).toBe('no-store');
  });
});
