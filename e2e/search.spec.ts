import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectNoAccessibilityViolations,
  openPage,
  PRODUCT,
  SITE_NAME,
  watchForProblems,
} from './support.js';

// The search box in the header, against the demo catalogue (Phase 2). Suggestions while
// typing, filters, sorting and tolerant matching came in Phase 5: see discovery.spec.ts.

/** The header's search box. There are two copies; only the one that fits the width is shown. */
function headerSearchBox(page: Page): Locator {
  // With scripts the box has a list of suggestions, which makes it a combobox.
  return page.getByRole('banner').getByRole('combobox').locator('visible=true');
}

function results(page: Page): Locator {
  return page.getByRole('main').getByRole('article');
}

test.describe('search', () => {
  test('finds products and categories from the header box', async ({ page }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/');

    await headerSearchBox(page).fill('hinge');
    await headerSearchBox(page).press('Enter');

    await expect(page).toHaveURL(/\/search\?q=hinge$/);
    await expect(page).toHaveTitle(`Search: hinge | ${SITE_NAME}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search results for “hinge”');
    await expect(page.getByRole('main')).toContainText('2 products and 2 categories matched.');
    await expect(results(page)).toHaveCount(2);
    await expect(results(page).first()).toContainText('hinge');
    await expect(page.getByRole('region', { name: 'Categories' }).getByRole('link')).toHaveText([
      'Door and window fittings',
      'Cabinet and furniture hardware',
    ]);
    // The box keeps what was searched for, and focus has moved to the results.
    await expect(headerSearchBox(page)).toHaveValue('hinge');
    await expect(page.getByRole('main')).toBeFocused();
    expect(problems).toEqual([]);
  });

  test('works with the search button as well as with Enter', async ({ page }) => {
    await openPage(page, '/help');

    await headerSearchBox(page).fill('towel');
    await page
      .getByRole('banner')
      .getByRole('button', { name: 'Search' })
      .locator('visible=true')
      .click();

    await expect(page).toHaveURL(/\/search\?q=towel$/);
    await expect(results(page)).toHaveCount(1);
    await expect(results(page)).toContainText('Towel rail');
  });

  test('finds a product by its code, whatever the case', async ({ page }) => {
    await openPage(page, `/search?q=${PRODUCT.sku.toLowerCase()}`);

    await expect(results(page)).toHaveCount(1);
    await expect(results(page)).toContainText(PRODUCT.sku);
    await results(page).getByRole('link').click();
    await expect(page).toHaveURL(new RegExp(`/p/${PRODUCT.slug}$`));
  });

  test('needs every word to match, and tidies the spaces', async ({ page }) => {
    await openPage(page, '/search?q=%20%20towel%20%20%20rail%20');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Search results for “towel rail”',
    );
    await expect(results(page)).toHaveCount(1);

    await openPage(page, '/search?q=towel+hinge');
    await expect(page.getByRole('main')).toContainText('No results for “towel hinge”');
  });

  test('labels every result as a demo and says what search looks at', async ({ page }) => {
    await openPage(page, '/search?q=bolt');
    const main = page.getByRole('main');

    expect(await results(page).count()).toBeGreaterThan(0);
    for (const card of await results(page).all()) {
      await expect(card.getByText('Demo', { exact: true })).toBeVisible();
    }
    await expect(main).toContainText('Demo products: names, codes and prices are made up.');
    await expect(main).toContainText(
      'Search looks at product names, codes, brands, categories and specification values.',
    );
    // Nothing is said about work still to come: what is on the page works.
    await expect(main).not.toContainText(/planned for Phase|not built yet/);
    await expect(main.getByRole('combobox', { name: 'Order' })).toBeVisible();
  });

  test('says so when nothing matches, and offers another try', async ({ page }) => {
    await openPage(page, '/search?q=zzzz');
    const main = page.getByRole('main');

    await expect(main.getByRole('heading', { name: 'No results for “zzzz”' })).toBeVisible();
    await expect(main).toContainText('0 products and 0 categories matched.');
    await expect(main).toContainText('Check the spelling');
    await expect(main.getByRole('link', { name: 'Browse categories' })).toHaveAttribute(
      'href',
      '/categories',
    );
    await expectNoAccessibilityViolations(page);

    // The form on the page is a second way to search, told apart from the header's by name.
    const again = main.getByRole('search', { name: 'Search again' });
    await expect(again.getByRole('combobox')).toHaveValue('zzzz');
    await again.getByRole('combobox').fill('shelf');
    await again.getByRole('button', { name: 'Search' }).click();

    await expect(page).toHaveURL(/\/search\?q=shelf$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search results for “shelf”');
    await expect(results(page)).not.toHaveCount(0);
    await expect(headerSearchBox(page)).toHaveValue('shelf');
  });

  test('asks what to look for when the address has no search text', async ({ page }) => {
    for (const path of ['/search', '/search?q=', '/search?q=%20%20']) {
      const response = await openPage(page, path);
      expect(response?.status(), path).toBe(200);
      await expect(page).toHaveTitle(`Search | ${SITE_NAME}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search');
      await expect(
        page.getByRole('main').getByRole('heading', { name: 'What are you looking for?' }),
      ).toBeVisible();
    }
  });

  test('does not search for nothing', async ({ page }) => {
    await openPage(page, '/categories');

    await headerSearchBox(page).press('Enter');

    // The browser's own "fill in this field" stops the form; the page has not changed.
    await expect(page).toHaveURL(/\/categories$/);
    expect(
      await headerSearchBox(page).evaluate(
        (input: HTMLInputElement) => input.validity.valueMissing,
      ),
    ).toBe(true);
  });

  test('refuses text that is too long, without echoing it back', async ({ page }) => {
    const tooLong = 'x'.repeat(101);
    const response = await openPage(page, `/search?q=${tooLong}`);

    expect(response?.status()).toBe(400);
    await expect(page.getByRole('alert')).toContainText('That search is too long');
    await expect(page.getByRole('alert')).toContainText('Use 100 characters or fewer');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search');
    await expect(page.getByRole('main')).not.toContainText(tooLong);

    // The box itself does not accept more than the limit.
    await expect(headerSearchBox(page)).toHaveAttribute('maxlength', '100');
    // One hundred characters is still a search.
    const atLimit = await page.request.get(`/search?q=${'x'.repeat(100)}`);
    expect(atLimit.status()).toBe(200);
  });

  test('shows what was typed as text, never as markup', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', (dialog) => {
      dialogs += 1;
      void dialog.dismiss();
    });
    const typed = '<img src=x onerror=alert(1)><script>alert(2)</script>"\'&';

    const response = await openPage(page, `/search?q=${encodeURIComponent(typed)}`);
    const html = await (await page.request.get(`/search?q=${encodeURIComponent(typed)}`)).text();

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `Search results for “${typed}”`,
    );
    await expect(headerSearchBox(page)).toHaveValue(typed);
    // Nothing of it became an element, and nothing ran.
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script>alert(2)</script>');
    expect(dialogs).toBe(0);
  });

  test('is never offered to search engines', async ({ page }) => {
    await openPage(page, '/search?q=hinge');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  });

  test('shows that a search is under way, then the results', async ({ page }) => {
    await openPage(page, '/search?q=hinge');
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    // A search made on the page fetches only the data of the next page.
    await page.route('**/search.data*', async (route) => {
      await held;
      await route.continue();
    });

    await headerSearchBox(page).fill('bolt');
    await headerSearchBox(page).press('Enter');

    const main = page.getByRole('main');
    await expect(main.getByRole('status')).toHaveText('Searching…');
    await expect(main.locator('[aria-busy="true"]')).toHaveCount(1);
    // The old results are not left standing as if they answered the new search.
    await expect(results(page)).toHaveCount(0);

    release();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search results for “bolt”');
    await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
    expect(await results(page).count()).toBeGreaterThan(0);
  });

  test('can be reached and used with the keyboard alone', async ({ page }) => {
    await openPage(page, '/');

    await headerSearchBox(page).focus();
    await page.keyboard.type('castor');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/search\?q=castor$/);
    await expect(results(page)).toHaveCount(1);
    // From the results region the first stop onward is inside the results.
    await expect(page.getByRole('main')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('main') !== null)).toBe(true);
  });
});
