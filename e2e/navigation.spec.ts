import { expect, test, type Page } from '@playwright/test';
import { signInAsDemo } from './accounts.js';
import { DEMO } from './settings.js';
import {
  CATEGORIES,
  expectNoAccessibilityViolations,
  focusRingOf,
  HOME_HEADING,
  horizontalOverflow,
  isPhone,
  openPage,
  openProducts,
  PRODUCT,
  screenshot,
  SITE_NAME,
} from './support.js';

// Phase 2 gate: usable navigation and keyboard access, at a desktop and at a phone width.
// From 1024 px the categories are under "Products"; below that they are in the menu drawer.

const SHORT_CATEGORY_NAMES = [
  'Door & window',
  'Cabinet & furniture',
  'Kitchen',
  'Plumbing',
  'Fasteners',
  'Bathroom',
  'Storage',
  'Office',
];

/** Marks the document, so a later check can tell whether the page was loaded afresh. */
async function markDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __sameDocument?: boolean }).__sameDocument = true;
  });
}

function isSameDocument(page: Page): Promise<boolean> {
  return page.evaluate(
    () => (window as unknown as { __sameDocument?: boolean }).__sameDocument === true,
  );
}

test.describe('header', () => {
  test('says on every page that this is a demonstration', async ({ page }) => {
    for (const path of ['/', '/categories', `/p/${PRODUCT.slug}`, '/login']) {
      await openPage(page, path);
      await expect(page.getByRole('banner')).toContainText(
        'Trial store. Payments are simulated: no money moves.',
      );
    }
  });

  test('the name leads home from anywhere', async ({ page }) => {
    await openPage(page, '/help');
    await page.getByRole('banner').getByRole('link', { name: 'KP' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
  });

  test('offers sign-in, and the cart, which is empty to begin with', async ({ page }) => {
    await openPage(page, '/');
    await page.getByRole('banner').getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');

    await page.getByRole('banner').getByRole('link', { name: 'Cart' }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cart');
    await expect(page.getByRole('main')).toContainText('Your cart is empty');
    await expect(page.getByRole('main')).not.toContainText('This page is not built yet');
  });

  // The count with lines in the cart is followed through a purchase in `e2e/cart.spec.ts`.
  test('shows no cart count while the cart is empty', async ({ page }) => {
    await openPage(page, '/');
    const cart = page.getByRole('banner').getByRole('link', { name: 'Cart' });
    await expect(cart).toHaveAccessibleName('Cart');
    await expect(cart).not.toContainText(/\d/);
  });

  test('has controls large enough for a finger', async ({ page }) => {
    await openPage(page, '/');
    const controls = page
      .getByRole('banner')
      .locator('a:visible, button:visible, input:visible, summary:visible');

    for (const control of await controls.all()) {
      const box = await control.boundingBox();
      const label = (await control.getAttribute('placeholder')) ?? (await control.innerText());
      // The demo strip's text links are the exception WCAG allows: links in a line of text.
      const inStrip = await control.evaluate((element) => element.closest('.bg-sunken') !== null);
      if (inStrip) continue;
      expect(box?.height, `${label} is at least 44 px tall`).toBeGreaterThanOrEqual(44);
      expect(box?.width, `${label} is at least 44 px wide`).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('menus of the header (desktop)', () => {
  test.beforeEach(() => {
    test.skip(isPhone(), 'Below 1024 px the categories are in the menu drawer.');
  });

  test('lists every category by its short name', async ({ page }) => {
    await openPage(page, '/');
    await expect(page.getByRole('navigation', { name: 'Categories' })).toBeHidden();
    const bar = await openProducts(page);

    await expect(bar.getByRole('link')).toHaveText([...SHORT_CATEGORY_NAMES, 'All categories']);
    await expect(bar.locator('.shelf-cell svg')).toHaveCount(SHORT_CATEGORY_NAMES.length);
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
    await expectNoAccessibilityViolations(page);
    await screenshot(page, 'header-products');
  });

  test('closes a menu with Escape, with a press elsewhere, and when another one opens', async ({
    page,
  }) => {
    await openPage(page, '/categories');
    const bar = await openProducts(page);
    await page.keyboard.press('Escape');
    await expect(bar).toBeHidden();
    await expect(page.getByRole('banner').locator('summary').first()).toBeFocused();

    await openProducts(page);
    // The wall beside the board: the panel covers the heading.
    await page.locator('.store-band').click({ position: { x: 4, y: 4 } });
    await expect(bar).toBeHidden();

    await openProducts(page);
    await page.getByRole('banner').locator('summary', { hasText: 'Shop by need' }).click();
    await expect(bar).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Shop by need' })).toBeVisible();
  });

  test('moves between categories without reloading, and marks the current one', async ({
    page,
  }) => {
    await openPage(page, '/');
    await markDocument(page);
    const bar = await openProducts(page);

    await bar.getByRole('link', { name: 'Fasteners' }).click();

    await expect(page).toHaveURL(/\/c\/fasteners-fixings$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fasteners and fixings');
    await expect(page).toHaveTitle(`Fasteners and fixings | ${SITE_NAME}`);
    await expect(bar).toBeHidden();
    await openProducts(page);
    await expect(bar.getByRole('link', { name: 'Fasteners' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
    expect(await isSameDocument(page)).toBe(true);

    await bar.getByRole('link', { name: 'All categories' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All categories');
    await openProducts(page);
    await expect(bar.getByRole('link', { name: 'All categories' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('"Shop by need" leads to the buyer types, and the strip to help', async ({ page }) => {
    await openPage(page, '/');
    const strip = page.getByRole('navigation', { name: 'Help', exact: true });
    await expect(strip.getByRole('link')).toHaveText(['Help', 'Contact']);

    await page.getByRole('banner').locator('summary', { hasText: 'Shop by need' }).click();
    const needs = page.getByRole('navigation', { name: 'Shop by need' });
    await expect(needs.getByRole('link')).toHaveText([
      /^For home/,
      /^For offices/,
      /^For business/,
      'Collections',
    ]);
    await needs.getByRole('link', { name: /^For offices/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Supplies for offices and facilities',
    );
  });

  test('the "Bulk quote" button leads to the quotation page', async ({ page }) => {
    await openPage(page, '/');
    await page.getByRole('banner').getByRole('link', { name: 'Bulk quote' }).click();
    await expect(page).toHaveURL(/\/bulk-quote$/);
  });
});

test.describe('menu drawer (phone)', () => {
  test.beforeEach(() => {
    test.skip(!isPhone(), 'From 1024 px the header has menus of its own.');
  });

  const menuButton = (page: Page) => page.getByRole('button', { name: 'Menu' });
  const drawer = (page: Page) => page.getByRole('dialog', { name: 'Menu' });

  test('is closed at first, and the categories are not shown', async ({ page }) => {
    await openPage(page, '/');

    await expect(menuButton(page)).toBeVisible();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Categories' })).toBeHidden();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Bulk quote' })).toBeHidden();
  });

  test('opens with every category, the buyer types, business links and help', async ({ page }) => {
    await openPage(page, '/');
    await menuButton(page).click();

    await expect(drawer(page)).toBeVisible();
    await expect(drawer(page).getByRole('heading', { level: 3 })).toHaveText([
      'Categories',
      'Shop by need',
      'Business buyers',
      'Your account',
      'Help',
    ]);
    const links = drawer(page).getByRole('link');
    await expect(links).toHaveText([
      'All categories',
      ...CATEGORIES.map((category) => category.name),
      'For home',
      'For offices',
      'For business',
      'Collections',
      'Brands',
      'Request a bulk quote',
      'Business purchasing',
      'Apply for a business account',
      'Sign in',
      'Create an account',
      'Help',
      'Contact',
      'Delivery information',
      'Returns and refunds',
    ]);
    for (const link of await links.all()) {
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    // The drawer leaves a strip of the page visible and does not make the page scroll sideways.
    const box = await drawer(page).boundingBox();
    expect(box?.x).toBe(0);
    expect(box?.width).toBeLessThan(360);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await expectNoAccessibilityViolations(page);
  });

  test('takes keyboard focus, keeps it, and gives it back when closed with Escape', async ({
    page,
  }) => {
    await openPage(page, '/');
    await menuButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(drawer(page)).toBeVisible();

    const focusIsInDrawer = () =>
      page.evaluate(() => document.activeElement?.closest('dialog') !== null);
    expect(await focusIsInDrawer()).toBe(true);

    // The page behind cannot be reached: after more Tab presses than the drawer has links,
    // focus has never left it for the page.
    const stops = (await drawer(page).getByRole('link').count()) + 3;
    for (let press = 0; press < stops; press += 1) {
      await page.keyboard.press('Tab');
      const where = await page.evaluate(() => {
        const element = document.activeElement;
        if (element === null || element === document.body) return 'outside the page';
        return element.closest('dialog') !== null ? 'drawer' : 'page behind';
      });
      expect(where).not.toBe('page behind');
    }

    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toBeFocused();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('closes with its close button', async ({ page }) => {
    await openPage(page, '/');
    await menuButton(page).click();

    await drawer(page).getByRole('button', { name: 'Close menu' }).click();

    await expect(drawer(page)).toBeHidden();
    await expect(menuButton(page)).toBeFocused();
  });

  test('closes with a tap on the page behind it', async ({ page }) => {
    await openPage(page, '/');
    await menuButton(page).click();
    await expect(drawer(page)).toBeVisible();

    // The strip of page to the right of the drawer.
    await page.mouse.click(352, 400);

    await expect(drawer(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test('follows a link, closes itself and puts focus on the new page', async ({ page }) => {
    await openPage(page, '/');
    await markDocument(page);
    await menuButton(page).click();

    await drawer(page).getByRole('link', { name: 'Plumbing fittings' }).click();

    await expect(page).toHaveURL(/\/c\/plumbing-fittings$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plumbing fittings');
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByRole('main')).toBeFocused();
    expect(await isSameDocument(page)).toBe(true);

    // It opens again on the new page.
    await menuButton(page).click();
    await expect(drawer(page)).toBeVisible();
  });

  test('keeps the search in reach, and opens it under the board', async ({ page }) => {
    await openPage(page, '/');
    const banner = page.getByRole('banner');
    const box = banner.getByRole('combobox');
    await expect(box).toHaveCount(1);

    // One row: 6 px of wall and the board.
    const band = await page.locator('.store-band').boundingBox();
    expect(band?.height).toBe(60);

    await box.click();
    await expect(box).toBeFocused();
    const open = await box.boundingBox();
    expect(open?.width).toBeGreaterThan(200);
    expect(open?.y).toBeGreaterThan((band?.y ?? 0) + 60);
    await expect(banner.getByText('Search products and categories')).toBeInViewport({ ratio: 1 });
    await box.fill('hinge');
    await expect(banner.getByRole('button', { name: 'Search' })).toBeInViewport({ ratio: 1 });
    await expect(banner.getByRole('link', { name: 'Cart' })).toBeInViewport({ ratio: 1 });
    await box.blur();
    await expect(banner.getByRole('button', { name: 'Search' })).toBeHidden();
    await expect(banner.getByRole('link', { name: 'KP' })).toBeInViewport({ ratio: 1 });
  });
});

test.describe('keyboard', () => {
  test('the first stop is a link that skips to the content', async ({ page }) => {
    await openPage(page, '/categories');

    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeInViewport();
    expect(await focusRingOf(page)).toBe('solid 2px');

    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
    // From there the next stop is inside the content, not back in the header.
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('main') !== null)).toBe(true);
  });

  test('every stop in the header shows a focus ring and can be seen', async ({ page }) => {
    await openPage(page, '/');
    const stops = await page
      .getByRole('banner')
      .locator('a:visible, button:visible, input:visible, summary:visible')
      .count();

    await page.keyboard.press('Tab'); // the skip link
    // One more than at rest: the search shows its button while it is in use.
    for (let stop = 0; stop < stops + 1; stop += 1) {
      await page.keyboard.press('Tab');
      const state = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (element === null) return { inHeader: false, ring: 'none', visible: false, label: '' };
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return {
          inHeader: element.closest('header') !== null,
          ring: `${style.outlineStyle} ${style.outlineWidth}`,
          visible: box.width > 0 && box.height > 0 && box.right > 0 && box.left < innerWidth,
          label: element.textContent?.trim() ?? element.tagName,
        };
      });
      expect(state.inHeader, `stop ${stop + 1} (${state.label}) is in the header`).toBe(true);
      expect(state.ring, `stop ${stop + 1} (${state.label}) shows a focus ring`).toBe('solid 2px');
      expect(state.visible, `stop ${stop + 1} (${state.label}) can be seen`).toBe(true);
    }

    // The stop after the header is in the page's content.
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('main') !== null)).toBe(true);
  });

  test('a card is one stop, and Enter follows it', async ({ page }) => {
    await openPage(page, '/categories');
    const firstCard = page.getByRole('main').getByRole('link', { name: CATEGORIES[0].name });

    await firstCard.focus();
    // The ring is drawn around the whole card, by the card, when its link has focus.
    const card = firstCard.locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');
    expect(
      await card.evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.outlineStyle} ${style.outlineWidth}`;
      }),
    ).toBe('solid 2px');

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/c/${CATEGORIES[0].slug}$`));
  });

  test('after moving to another page, focus is on its content and the title has changed', async ({
    page,
  }) => {
    await openPage(page, '/');
    await markDocument(page);

    await page.getByRole('contentinfo').getByRole('link', { name: 'Help', exact: true }).click();

    await expect(page).toHaveURL(/\/help$/);
    await expect(page).toHaveTitle(`Help | ${SITE_NAME}`);
    await expect(page.getByRole('main')).toBeFocused();
    expect(await isSameDocument(page)).toBe(true);
    // The new page starts at its top.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('the back button returns to the page before', async ({ page }) => {
    await openPage(page, '/categories');
    await page.getByRole('main').getByRole('link', { name: 'Kitchen organisers' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kitchen organisers');

    await page.goBack();

    await expect(page).toHaveURL(/\/categories$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All categories');
  });
});

test.describe('breadcrumb', () => {
  test('shows where a product sits and leads back up', async ({ page }) => {
    await openPage(page, `/p/${PRODUCT.slug}`);
    const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });

    await expect(breadcrumb.getByRole('link')).toHaveText([
      'Home',
      'Categories',
      'Fasteners and fixings',
    ]);
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText(
      'Hex bolt M8 × 40 mm, zinc plated',
    );

    await breadcrumb.getByRole('link', { name: 'Fasteners and fixings' }).click();
    await expect(page).toHaveURL(/\/c\/fasteners-fixings$/);
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Categories' })
      .click();
    await expect(page).toHaveURL(/\/categories$/);
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Home' })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
  });
});

test.describe('footer', () => {
  test('lists every public area of the site under headings', async ({ page }) => {
    await openPage(page, '/');
    const footer = page.getByRole('contentinfo');
    const nav = footer.getByRole('navigation', { name: 'Footer' });

    await expect(nav.getByRole('heading', { level: 2 })).toHaveText([
      'Categories',
      'Shop',
      'Business buyers',
      'Support',
      'About this site',
    ]);
    await expect(nav.getByRole('list', { name: 'Categories' }).getByRole('link')).toHaveText(
      CATEGORIES.map((category) => category.name),
    );
    await expect(nav.getByRole('list', { name: 'Support' }).getByRole('link')).toHaveText([
      'Help',
      'Contact',
      'Delivery information',
      'Returns and refunds',
    ]);
    await expect(footer).toContainText('KP stands for Krishna Ply');
    await expect(footer).toContainText(
      'Payments are simulated: no money moves and nothing is delivered.',
    );
  });

  test('its links work', async ({ page }) => {
    await openPage(page, '/');
    const footer = page.getByRole('contentinfo');

    await footer.getByRole('link', { name: 'Returns and refunds' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Returns and refunds');

    await page.getByRole('contentinfo').getByRole('link', { name: 'For business' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Hardware for contractors and businesses',
    );
  });

  test('serves the licences of its fonts', async ({ page }) => {
    await openPage(page, '/');
    const link = page.getByRole('contentinfo').getByRole('link', { name: 'Font licences' });
    await expect(link).toHaveAttribute('href', '/font-licences.txt');

    const response = await page.request.get('/font-licences.txt');
    const text = await response.text();
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/plain');
    // Four typefaces: Archivo is the store's, Inter and Barlow the back office's. Each is named in the list at
    // the top with the package it came from, and each brings its own copy of the licence.
    for (const font of [
      'Inter: body text and controls of the back office. @fontsource/inter',
      'Barlow Semi Condensed: headings of the back office. @fontsource/barlow-semi-condensed',
      'JetBrains Mono: product codes. @fontsource/jetbrains-mono',
      'Archivo: the store. @fontsource-variable/archivo',
    ]) {
      expect(text).toContain(font);
    }
    expect(text).toContain('Copyright 2020 The Archivo Project Authors');
    expect(text.match(/SIL OPEN FONT LICENSE Version 1\.1/g)).toHaveLength(4);
  });
});

test.describe('account area', () => {
  test('has the store frame, its own menu and says who is signed in', async ({ page }) => {
    await signInAsDemo(page, DEMO.customer);
    await openPage(page, '/account/orders');
    const menu = page.getByRole('navigation', { name: 'Account' });

    await expect(page.getByRole('banner').getByRole('search').first()).toBeAttached();
    await expect(menu.getByRole('link')).toHaveText([
      'Overview',
      'Orders',
      'Returns',
      'Quotes',
      'Addresses',
      'Profile',
      'Company profile',
      'Wishlist',
      'Purchase lists',
    ]);
    await expect(menu.getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(menu.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page.getByRole('main')).toContainText('Signed in as');
    await expect(page.getByRole('main')).toContainText(DEMO.customer.email);
    // The header leads to the account now, not to sign-in.
    await expect(page.getByRole('banner').getByRole('link', { name: 'Account' })).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toHaveCount(0);

    await menu.getByRole('link', { name: 'Addresses' }).click();
    await expect(page).toHaveURL(/\/account\/addresses$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Addresses');
    await expect(menu.getByRole('link', { name: 'Addresses' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('every page in its menu opens, and every one of them is built', async ({ page }) => {
    await signInAsDemo(page, DEMO.customer);
    await openPage(page, '/account');
    const hrefs = await page
      .getByRole('navigation', { name: 'Account' })
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));

    expect(hrefs).toHaveLength(9);
    // Quotes (Phase 9), the wish list and purchase lists (Phase 11) were the last three.
    for (const href of hrefs) {
      const response = await page.request.get(href);
      const html = await response.text();
      expect(response.status(), href).toBe(200);
      expect(html, href).not.toContain('This page is not built yet');
    }
  });
});

test.describe('back office', () => {
  test('has a frame of its own, clearly not the store', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);
    // Any staff page: the frame is the same around all of them.
    await openPage(page, '/admin/quotes');
    const banner = page.getByRole('banner');

    await expect(banner).toContainText('Back office');
    await expect(banner.getByRole('search')).toHaveCount(0);
    await expect(banner.getByRole('link', { name: 'Cart' })).toHaveCount(0);
    await expect(banner).toContainText(DEMO.admin.name);
    await expect(banner.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quotes');
    await expect(page.getByRole('main')).not.toContainText('This page is not built yet');
    // The frame says what kind of build this is, on every staff page.
    await expect(page.getByRole('contentinfo')).toContainText('Demonstration build');
    // Of payments only: whether a carrier is simulated depends on the server's settings, and
    // the page of a shipment says so where it is true.
    await expect(page.getByRole('contentinfo')).toContainText('payments are simulated');
    await expect(page.getByRole('contentinfo')).not.toContainText(/carriers? (is|are) simulated/);
    // Staff pages are never for search engines.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
  });

  test('its menu reaches every staff page, and the store is one link away', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);
    await openPage(page, '/admin');

    if (isPhone()) {
      // Below 1024 px the menu is a closed section above the page.
      const summary = page.getByText('Back office menu', { exact: true });
      await expect(page.getByRole('navigation', { name: 'Back office menu' })).toBeHidden();
      await summary.click();
    }
    const menu = page.getByRole('navigation', {
      name: isPhone() ? 'Back office menu' : 'Back office',
      exact: true,
    });
    await expect(menu).toBeVisible();
    // Every staff page an administrator may open, "Collections" (Phase 11) the newest.
    await expect(menu.getByRole('link')).toHaveCount(17);
    await expect(menu.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await menu.getByRole('link', { name: 'Inventory' }).click();
    await expect(page).toHaveURL(/\/admin\/inventory$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inventory');
    await expect(page.getByRole('main')).toBeFocused();

    await page.getByRole('banner').getByRole('link', { name: 'View store' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
    // Back in the store frame.
    await expect(page.getByRole('banner').getByRole('link', { name: 'Cart' })).toBeVisible();
  });

  test('has no seller, settlement or marketplace entry', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);
    await openPage(page, '/admin');
    const html = await page.content();
    expect(html).not.toMatch(/seller|settlement|marketplace|payout|commission/i);
  });
});
