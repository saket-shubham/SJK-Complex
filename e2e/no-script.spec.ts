import { expect, test } from '@playwright/test';
import { addAddress, createSignedInAccount, signInAsDemo } from './accounts.js';
import { DEMO } from './settings.js';
import { addressAt, addToCart, cancelOrder, closeShop, openShop, placeOrder } from './shop.js';
import { CHAPTERS } from './story.js';
import {
  CATEGORIES,
  HOME_HEADING,
  horizontalOverflow,
  isPhone,
  openProducts,
  PRODUCT,
} from './support.js';

// Phase 2: the site is ordinary pages, links and forms first. With JavaScript switched off
// everything can still be read and reached; scripts only make it smoother.

test.use({ javaScriptEnabled: false });

test.describe('without JavaScript', () => {
  test('the home page shows its categories and demo products', async ({ page }) => {
    await page.goto('/');
    const main = page.getByRole('main');

    await expect(main.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
    await expect(
      main.getByRole('region', { name: 'Eight categories, one store' }).getByRole('listitem'),
    ).toHaveCount(CATEGORIES.length);
    expect(
      await main
        .getByRole('region', { name: 'See what is in the pack' })
        .getByRole('article')
        .count(),
    ).toBeGreaterThanOrEqual(4);
  });

  test('the cabinet story is a page to read: its words, products and links are all there', async ({
    page,
  }) => {
    await page.goto('/');
    const story = page.locator('.kps');

    for (const chapter of CHAPTERS) {
      await expect(story.getByRole('heading', { name: chapter.title, exact: true })).toBeVisible();
    }
    const rows = story.locator('.kps-row');
    await expect(rows).toHaveCount(8);
    for (const row of await rows.all()) {
      await expect(row).toContainText('Demo');
      await expect(row).toContainText('demo price');
    }
    // The choices work by script only, so they are not offered.
    await expect(story.getByRole('button')).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    await page
      .getByRole('navigation', { name: 'Chapters' })
      .getByRole('link', { name: '01 Doors' })
      .click();
    await expect(page).toHaveURL(/\/#doors$/);
    await expect(story.getByRole('heading', { name: 'Hinges first' })).toBeInViewport();
  });

  test('links lead from page to page', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('main').getByRole('link', { name: 'Browse categories' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All categories');

    await page.getByRole('main').getByRole('link', { name: 'Fasteners and fixings' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fasteners and fixings');

    await page
      .getByRole('main')
      .getByRole('link', { name: /Hex bolt M8/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/p/${PRODUCT.slug}$`));
    await expect(page.getByRole('main')).toContainText(PRODUCT.sku);
  });

  test('a cart is filled, changed and emptied with ordinary forms', async ({ page }) => {
    // A visitor's cart of the sample product: it holds no stock and belongs to this browser.
    await page.goto(`/p/${PRODUCT.slug}`);
    const add = page.getByTestId('add-to-cart');
    await add.getByLabel('Packs').fill('2');
    await add.getByRole('button', { name: /^Add to cart/ }).click();

    await expect(page).toHaveURL(/\/cart\?notice=added$/);
    const line = page.locator(`[data-testid="cart-line"][data-sku="${PRODUCT.sku}"]`);
    await expect(line.getByTestId('line-total')).toHaveText('₹480');
    await expect(page.getByTestId('cart-count')).toHaveText('1');

    // Four packs earn the lower price; the server works it out and draws the page again.
    await line.getByLabel('Packs').fill('4');
    await line.getByRole('button', { name: /^Update/ }).click();
    await expect(page).toHaveURL(/\/cart\?notice=updated$/);
    await expect(line.getByTestId('line-price')).toContainText('₹225');
    await expect(page.getByTestId('cart-subtotal')).toHaveText('₹900');

    // The checkout asks who is buying, by sending the visitor to sign in.
    await page.getByRole('link', { name: 'Go to checkout' }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcheckout$/);
    await page.goBack();

    await line.getByRole('button', { name: /^Remove/ }).click();
    await expect(page).toHaveURL(/\/cart\?notice=removed$/);
    await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
  });

  test('the search form sends an ordinary request and gets results', async ({ page }) => {
    await page.goto('/');
    const box = page.getByRole('banner').getByRole('searchbox').locator('visible=true');

    await box.fill('hinge');
    await box.press('Enter');

    await expect(page).toHaveURL(/\/search\?q=hinge$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search results for “hinge”');
    await expect(page.getByRole('main').getByRole('article')).toHaveCount(2);
  });

  test('the menu button is a link to every category, never a button that does nothing', async ({
    page,
  }) => {
    test.skip(!isPhone(), 'The menu button exists only below 1024 px.');
    await page.goto('/help');
    const banner = page.getByRole('banner');

    await expect(banner.getByRole('button', { name: 'Menu' })).toHaveCount(0);
    await banner.getByRole('link', { name: 'Menu' }).click();

    await expect(page).toHaveURL(/\/categories$/);
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveCount(
      CATEGORIES.length,
    );
  });

  test('the menus of the header open, and lead on by plain links', async ({ page }) => {
    test.skip(isPhone(), 'The menus are in the header only from 1024 px.');
    await page.goto('/');

    const products = await openProducts(page);
    await products.getByRole('link', { name: 'Plumbing' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plumbing fittings');
  });

  test('every panel of a set of tabs is shown, so no content is locked away', async ({ page }) => {
    await page.goto('/design-system');
    const panels = page.getByRole('tabpanel');

    await expect(panels).toHaveCount(3);
    await expect(panels).toHaveText([
      /The first panel\./,
      /The second panel\./,
      /The third panel\./,
    ]);
    for (const panel of await panels.all()) await expect(panel).toBeVisible();
  });

  test('pagination moves between pages', async ({ page }) => {
    await page.goto('/design-system');
    const pages = page.getByRole('navigation', { name: 'Example list: pages' });

    await pages.getByRole('link', { name: 'Next' }).click();

    await expect(page).toHaveURL(/\/design-system\?page=2#pagination$/);
    await expect(pages.locator('[aria-current="page"]')).toHaveText('Page 2');
  });

  test('the back-office menu opens and its links work', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);
    await page.goto('/admin');
    if (isPhone()) await page.getByText('Back office menu', { exact: true }).click();
    const menu = page.getByRole('navigation', {
      name: isPhone() ? 'Back office menu' : 'Back office',
      exact: true,
    });

    await menu.getByRole('link', { name: 'Audit log' }).click();

    await expect(page).toHaveURL(/\/admin\/audit$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Audit log');
  });

  test('an order is paid for through the simulator with ordinary forms and links', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    // A shop, a buyer and an order of this test's own: no sample product is ordered.
    const shop = await openShop({ stock: 2 });
    let orderId: string | undefined;
    try {
      await createSignedInAccount(page);
      await addAddress(page.request, addressAt(shop.pincode));
      await addToCart(page.request, shop.product.sku, 1);
      const order = await placeOrder(page.request);
      orderId = order.id;

      await page.goto(`/checkout/order/${order.id}`);
      await page.getByRole('button', { name: 'Pay now' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Payment simulator');
      await page
        .getByTestId('simulator-outcomes')
        .getByRole('button', { name: 'Payment succeeds', exact: true })
        .click();
      await expect(page).not.toHaveURL(/\/sandbox\/payment\//);

      // Without scripts the page does not ask again by itself: the buyer follows "Check again"
      // until the server has heard from the provider.
      await expect
        .poll(
          async () => {
            const again = page.getByRole('link', { name: 'Check again' });
            if ((await again.count()) > 0) await again.click();
            return new URL(page.url()).pathname;
          },
          { message: 'the order comes to be confirmed', timeout: 30_000, intervals: [1_000] },
        )
        .toBe(`/order-confirmation/${order.id}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        `Order ${order.orderNumber} is confirmed`,
      );
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await closeShop(shop);
    }
  });

  test('a page that does not exist still gets the full "Page not found" page', async ({ page }) => {
    const response = await page.goto('/no-such-page');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    await expect(
      page.getByRole('contentinfo').getByRole('list', { name: 'Categories' }).getByRole('link'),
    ).toHaveCount(CATEGORIES.length);
  });
});
