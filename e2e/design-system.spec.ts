import { expect, test, type Page } from '@playwright/test';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  isPhone,
  openPage,
  watchForProblems,
} from './support.js';

// Phase 2: the shared components, exercised on the /design-system reference page: form
// fields with errors, toasts, the dialog, tabs, pagination and the table.

const notifications = (page: Page) => page.getByRole('log', { name: 'Notifications' });

test.describe('design system page', () => {
  test('shows every group of tokens and components', async ({ page }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/design-system');

    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
      'Colour',
      'Type',
      'Spacing, corners and shadows',
      'Buttons',
      'Form fields',
      'Labels and messages',
      'Dialog and tabs',
      'Navigation',
      'Product lists and choices',
      // Phase 11. "Keep for later" and "What happened to each line" are the headings two
      // of its components bring with them, as they do on the pages that use them.
      'Brands and collections',
      'Comparing, keeping and ordering again',
      'Keep for later',
      'What happened to each line',
      // Phase 9, with the heading of the business-price table.
      'Quotations and business prices',
      'Business prices',
      'Cart and order',
      'Table',
      'Cards',
      'Drawings and icons',
      // Phase 15: parts of the home page's cabinet story, and its palette.
      'Cabinet story',
    ]);
    expect(problems).toEqual([]);
  });

  test('is for the people building the site, not for search engines', async ({ page }) => {
    await openPage(page, '/design-system');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );
  });
});

test.describe('form fields', () => {
  test('show an error in words next to the field, tied to it, and move focus there', async ({
    page,
  }) => {
    await openPage(page, '/design-system');
    const packs = page.getByRole('textbox', { name: 'Number of packs' });

    await expect(packs).toHaveAccessibleDescription('A whole number from 1 to 999.');
    await page.getByRole('button', { name: 'Check the form' }).click();

    await expect(packs).toHaveAttribute('aria-invalid', 'true');
    await expect(packs).toHaveAccessibleDescription(
      'A whole number from 1 to 999. Enter a whole number of packs from 1 to 999.',
    );
    await expect(page.getByText('Enter a whole number of packs from 1 to 999.')).toBeVisible();
    await expect(packs).toBeFocused();
    // The error is not shown by colour alone: it has an icon and a thicker border.
    expect(await packs.evaluate((input) => getComputedStyle(input).borderTopWidth)).toBe('2px');
    await expectNoAccessibilityViolations(page);
  });

  test('clear the error and confirm with a toast once the value is right', async ({ page }) => {
    await openPage(page, '/design-system');
    const packs = page.getByRole('textbox', { name: 'Number of packs' });
    await page.getByRole('button', { name: 'Check the form' }).click();
    await expect(packs).toHaveAttribute('aria-invalid', 'true');

    await packs.fill('12');
    await packs.press('Enter');

    await expect(packs).not.toHaveAttribute('aria-invalid');
    await expect(page.getByText('Enter a whole number of packs from 1 to 999.')).toBeHidden();
    await expect(notifications(page)).toContainText('12 packs checked. Nothing was saved.');
  });

  test('have a label each, say which are optional, and are finger-sized', async ({ page }) => {
    await openPage(page, '/design-system');

    const fields = [
      page.getByRole('textbox', { name: 'Number of packs' }),
      page.getByRole('combobox', { name: 'Finish' }),
      page.getByRole('textbox', { name: 'Note for the order (optional)' }),
    ];
    for (const field of fields) {
      await expect(field).toBeVisible();
      expect((await field.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(fields[2] as (typeof fields)[number]).not.toHaveAttribute('required');
    await page.getByRole('combobox', { name: 'Finish' }).selectOption('brass');
    await expect(page.getByRole('combobox', { name: 'Finish' })).toHaveValue('brass');
  });
});

test.describe('toasts', () => {
  test('appear without taking focus, and can be dismissed', async ({ page }) => {
    await openPage(page, '/design-system');
    const trigger = page.getByRole('button', { name: 'Show a confirmation' });

    await trigger.click();

    const toast = notifications(page).getByText('Saved. This is an example.');
    await expect(toast).toBeVisible();
    await expect(trigger).toBeFocused();
    await expect(toast).toBeInViewport();

    await notifications(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(toast).toBeHidden();
  });

  test('stack, and an error stays until it is dismissed', async ({ page }) => {
    await page.clock.install();
    await openPage(page, '/design-system');

    await page.getByRole('button', { name: 'Show a note' }).click();
    await page.getByRole('button', { name: 'Show an error' }).click();
    await expect(notifications(page).getByRole('button', { name: 'Dismiss' })).toHaveCount(2);

    // A note removes itself after six seconds; an error does not.
    await page.clock.fastForward(7_000);
    await expect(notifications(page).getByText('For your information.')).toBeHidden();
    await expect(notifications(page).getByText('That did not work.')).toBeVisible();

    await notifications(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(notifications(page).getByRole('button', { name: 'Dismiss' })).toHaveCount(0);
  });

  test('do not cover the page sideways on a narrow screen', async ({ page }) => {
    await openPage(page, '/design-system');
    await page.getByRole('button', { name: 'Show an error' }).click();
    await expect(notifications(page).getByText('That did not work.')).toBeVisible();

    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    const box = await notifications(page).getByText('That did not work.').boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  });
});

test.describe('dialog', () => {
  const opener = (page: Page) => page.getByRole('button', { name: 'Open the dialog' });
  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Remove this item?' });

  test('opens over the page, takes focus and fits the window', async ({ page }) => {
    await openPage(page, '/design-system');
    await opener(page).click();

    await expect(dialog(page)).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.closest('dialog') !== null)).toBe(
      true,
    );
    const box = await dialog(page).boundingBox();
    const viewport = page.viewportSize();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport?.width ?? 0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport?.height ?? 0);
    // It is a true modal: the browser makes the page behind it inert while it is open.
    expect(await dialog(page).evaluate((element) => element.matches(':modal'))).toBe(true);
    await expectNoAccessibilityViolations(page);
  });

  test('closes with Escape and gives focus back to what opened it', async ({ page }) => {
    await openPage(page, '/design-system');
    await opener(page).focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(dialog(page)).toBeHidden();
    await expect(opener(page)).toBeFocused();
    // It opens again: closing with Escape left nothing behind.
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
  });

  test('closes with its close button, with "Keep it" and with a click outside', async ({
    page,
  }) => {
    await openPage(page, '/design-system');

    await opener(page).click();
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await expect(dialog(page)).toBeHidden();

    await opener(page).click();
    await dialog(page).getByRole('button', { name: 'Keep it' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(notifications(page)).toBeEmpty();

    await opener(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.mouse.click(4, 4);
    await expect(dialog(page)).toBeHidden();
  });

  test('carries out its action and confirms it', async ({ page }) => {
    await openPage(page, '/design-system');
    await opener(page).click();

    await dialog(page).getByRole('button', { name: 'Remove' }).click();

    await expect(dialog(page)).toBeHidden();
    await expect(notifications(page)).toContainText('This is an example. Nothing was removed.');
  });

  test('keeps keyboard focus inside while it is open', async ({ page }) => {
    await openPage(page, '/design-system');
    await opener(page).click();
    await expect(dialog(page)).toBeVisible();

    for (let press = 0; press < 8; press += 1) {
      await page.keyboard.press('Tab');
      const where = await page.evaluate(() => {
        const element = document.activeElement;
        if (element === null || element === document.body) return 'outside the page';
        return element.closest('dialog') !== null ? 'dialog' : 'page behind';
      });
      expect(where).not.toBe('page behind');
    }
  });
});

test.describe('tabs', () => {
  test('show one panel at a time and follow the arrow keys', async ({ page }) => {
    await openPage(page, '/design-system');
    const tabs = page.getByRole('tablist', { name: 'Example product details' });
    const panel = page.getByRole('tabpanel');

    await expect(tabs.getByRole('tab')).toHaveText(['Description', 'Specifications', 'Delivery']);
    await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Description');
    await expect(panel).toHaveCount(1);
    await expect(panel).toContainText('The first panel.');

    await tabs.getByRole('tab', { name: 'Specifications' }).click();
    await expect(panel).toContainText('The second panel.');
    await expect(panel).toHaveCount(1);

    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Delivery');
    await expect(tabs.getByRole('tab', { name: 'Delivery' })).toBeFocused();
    await expect(panel).toContainText('The third panel.');

    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Description');
    await page.keyboard.press('End');
    await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Delivery');
    await page.keyboard.press('Home');
    await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Description');

    // Tab leaves the row of tabs for the open panel, not for the next tab.
    await page.keyboard.press('Tab');
    await expect(panel).toBeFocused();
  });
});

test.describe('pagination', () => {
  test('moves through the pages by ordinary links and marks the current one', async ({ page }) => {
    await openPage(page, '/design-system');
    const pages = page.getByRole('navigation', { name: 'Example list: pages' });

    await expect(pages.locator('[aria-current="page"]')).toHaveText('Page 1');
    await expect(pages.getByRole('link', { name: 'Previous' })).toHaveCount(0);
    await expect(pages.getByRole('link')).toHaveText(['Page 2', 'Page 12', 'Next']);

    await pages.getByRole('link', { name: 'Next' }).click();
    await expect(page).toHaveURL(/\/design-system\?page=2#pagination$/);
    await expect(pages.locator('[aria-current="page"]')).toHaveText('Page 2');
    await expect(pages.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/design-system?page=1#pagination',
    );

    await pages.getByRole('link', { name: 'Page 12' }).click();
    await expect(pages.locator('[aria-current="page"]')).toHaveText('Page 12');
    await expect(pages.getByRole('link', { name: 'Next' })).toHaveCount(0);
    await expect(pages.getByRole('link')).toHaveText(['Previous', 'Page 1', 'Page 11']);
  });

  test('ignores a page number that makes no sense', async ({ page }) => {
    for (const value of ['0', '13', '-4', 'abc', '2.5']) {
      await openPage(page, `/design-system?page=${value}`);
      await expect(
        page
          .getByRole('navigation', { name: 'Example list: pages' })
          .locator('[aria-current="page"]'),
      ).toHaveText('Page 1');
    }
  });
});

test.describe('table', () => {
  test('keeps its columns and scrolls inside its own frame on a narrow screen', async ({
    page,
  }) => {
    await openPage(page, '/design-system');
    const frame = page.getByRole('region', { name: /^Demo products/ });
    const table = frame.getByRole('table');

    await expect(table.getByRole('columnheader')).toHaveText([
      'Product',
      'Code',
      'Pack',
      'Demo price',
    ]);
    await expect(table.getByRole('row')).toHaveCount(4);
    await expect(table.getByRole('rowheader').first()).toBeVisible();

    // The caption says that the rows are made up, so all of it must be readable without
    // scrolling: its words stay inside the frame even when the table is wider than the frame.
    await expect(table.locator('caption')).toHaveText(
      'Demo products (made-up names, codes and prices)',
    );
    const captionWithinFrame = () =>
      frame.evaluate((element) => {
        const text = element.querySelector('caption span');
        if (text === null) return 'no caption text';
        const outer = element.getBoundingClientRect();
        const inner = text.getBoundingClientRect();
        const inside = inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
        return inside
          ? 'inside'
          : `caption ${inner.left} to ${inner.right}, frame ${outer.left} to ${outer.right}`;
      });
    expect(await captionWithinFrame()).toBe('inside');

    const { scrollWidth, clientWidth } = await frame.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    if (isPhone()) {
      // Wider than the phone: the frame scrolls, the page does not.
      expect(scrollWidth).toBeGreaterThan(clientWidth);
      await frame.focus();
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => frame.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
      // The columns have moved; the caption has not.
      expect(await captionWithinFrame()).toBe('inside');
    } else {
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    }
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    // A product code is never broken over two lines.
    const code = table.getByRole('cell', { name: /^DEMO-/ }).first();
    const lineHeight = await code.evaluate((cell) => parseFloat(getComputedStyle(cell).lineHeight));
    const height = await code
      .locator('span')
      .evaluate((span) => span.getBoundingClientRect().height);
    expect(height).toBeLessThan(lineHeight * 1.5);
  });
});

test.describe('motion', () => {
  test('is switched off for people who ask for reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPage(page, '/design-system');

    const durations = await page.evaluate(() =>
      [...document.querySelectorAll('.animate-pulse, .animate-spin, .animate-progress')].map(
        (element) => getComputedStyle(element).animationDuration,
      ),
    );
    expect(durations.length).toBeGreaterThan(0);
    for (const duration of durations) expect(parseFloat(duration)).toBeLessThan(0.001);
    expect(
      await page
        .getByRole('button', { name: 'Check the form' })
        .evaluate((button) => parseFloat(getComputedStyle(button).transitionDuration)),
    ).toBeLessThan(0.001);
  });

  test('runs normally otherwise', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openPage(page, '/design-system');

    const durations = await page.evaluate(() =>
      [...document.querySelectorAll('.animate-pulse')].map((element) =>
        parseFloat(getComputedStyle(element).animationDuration),
      ),
    );
    expect(durations.length).toBeGreaterThan(0);
    for (const duration of durations) expect(duration).toBeGreaterThan(0.5);
  });
});
