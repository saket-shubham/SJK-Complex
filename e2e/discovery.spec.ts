import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  isPhone,
  openPage,
  PRODUCT,
  screenshot,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Phase 5 gate: finding a product. Filters that fit each category, sorting, pages of a list,
// suggestions while typing, tolerant search, and a product page whose price, pack and code
// follow the chosen size.
//
// These read the demo catalogue and change nothing. The categories used here are ones no
// other browser test adds products to, so the numbers in them stay as the seeder left them.

const FASTENERS = '/c/fasteners-fixings';
const PLUMBING = '/c/plumbing-fittings';
/** A product with three sizes on sale and one that is shown as unavailable. */
const NUT = { path: '/p/hex-nut-zinc-plated', code: 'DEMO-FF-5004' } as const;

/** The header's search box. There are two copies; only the one that fits the width is shown. */
function headerSearchBox(page: Page): Locator {
  return page.getByRole('banner').getByRole('combobox').locator('visible=true');
}

function suggestions(page: Page): Locator {
  return page.getByRole('banner').getByRole('option');
}

/**
 * The filter panel: beside the list on a wide screen, folded behind one line on a phone,
 * where this opens it first.
 */
async function filterPanel(page: Page): Promise<Locator> {
  const main = page.getByRole('main');
  if (!isPhone()) return main.getByRole('region', { name: 'Filters' });
  const folded = main.locator('details').filter({ has: page.locator('summary') });
  if ((await folded.getAttribute('open')) === null) await folded.locator('summary').click();
  return folded;
}

const summary = (page: Page): Locator => page.getByTestId('listing-summary');
const cards = (page: Page): Locator => page.getByRole('main').getByRole('article');

/** The product names of the list, in the order shown. */
async function titles(page: Page): Promise<string[]> {
  const shown = await cards(page).getByRole('heading').allTextContents();
  // A measure and its unit are kept together by a no-break space.
  return shown.map((title) => title.replaceAll('\u00a0', ' '));
}

/**
 * Waits until the list shows exactly these products in this order. The address changes a
 * moment before the list is drawn again, so a list is never read straight after a click.
 */
async function expectTitles(page: Page, expected: readonly string[]): Promise<void> {
  await expect.poll(() => titles(page)).toEqual(expected);
}

async function sortBy(page: Page, order: string): Promise<void> {
  const main = page.getByRole('main');
  await main.getByRole('combobox', { name: 'Order' }).selectOption({ label: order });
  await main.getByRole('button', { name: 'Sort' }).click();
}

test.describe('category filters', () => {
  test('each category offers the filters of its own specifications', async ({ page }) => {
    await openPage(page, FASTENERS);
    let panel = await filterPanel(page);
    await expect(panel.getByRole('group')).toHaveText([
      /^Material/,
      /^Finish/,
      /^Thread size/,
      /^Length/,
      /^Price of one pack/,
    ]);
    // A value carries its unit, and the number of products it would leave.
    await expect(
      panel.getByRole('group', { name: 'Length' }).getByRole('checkbox', {
        name: '40 mm 1 product',
      }),
    ).toBeVisible();
    await expect(
      panel.getByRole('group', { name: 'Material' }).getByRole('checkbox', {
        name: 'Mild steel 3 products',
      }),
    ).toBeVisible();

    await openPage(page, PLUMBING);
    panel = await filterPanel(page);
    await expect(panel.getByRole('group')).toHaveText([
      /^Material/,
      /^Nominal size/,
      /^Connection/,
      /^Price of one pack/,
    ]);
    // Nothing of the other category's is offered here.
    await expect(panel.getByRole('group', { name: 'Thread size' })).toHaveCount(0);
    await expect(panel.getByRole('checkbox', { name: /CPVC/ })).toBeVisible();
    await expect(panel.getByRole('checkbox', { name: /Mild steel/ })).toHaveCount(0);
  });

  test('values of one filter widen the list, another filter narrows it, and each can be taken off', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    await openPage(page, FASTENERS);
    await expect(summary(page)).toHaveText('5 products');

    let panel = await filterPanel(page);
    await panel.getByRole('checkbox', { name: /Mild steel/ }).check();
    await panel.getByRole('button', { name: 'Apply filters' }).click();

    await expect(page).toHaveURL(/[?&]attr=material%3AMild\+steel/);
    await expect(summary(page)).toHaveText('3 products with these filters');
    await expect(cards(page)).toHaveCount(3);
    // The list is what changed, so that is where focus goes.
    await expect(page.getByRole('main')).toBeFocused();

    // A second value of the same filter adds its products.
    panel = await filterPanel(page);
    await expect(panel.getByRole('checkbox', { name: /Mild steel/ })).toBeChecked();
    await panel.getByRole('checkbox', { name: /Stainless steel/ }).check();
    await panel.getByRole('button', { name: 'Apply filters' }).click();
    await expect(summary(page)).toHaveText('4 products with these filters');

    // A value of another filter takes products away.
    panel = await filterPanel(page);
    await panel.getByRole('checkbox', { name: /^M8/ }).check();
    await panel.getByRole('button', { name: 'Apply filters' }).click();
    await expect(summary(page)).toHaveText('3 products with these filters');
    await expectTitles(page, [
      'Hex bolt M8 × 40 mm, zinc plated',
      'Hex nut, zinc plated',
      'Flat washer, stainless steel',
    ]);

    // Every filter that is on is named, and is a link that takes it off.
    const main = page.getByRole('main');
    const chips = main.getByRole('link', { name: /^Remove filter/ });
    await expect(chips).toHaveText([
      /Material: Mild steel/,
      /Material: Stainless steel/,
      /Thread size: M8/,
    ]);
    await expectNoAccessibilityViolations(page);
    await screenshot(page, 'category-filtered');

    await main.getByRole('link', { name: 'Remove filter Thread size: M8' }).click();
    await expect(summary(page)).toHaveText('4 products with these filters');
    await expect(page).not.toHaveURL(/thread_size/);

    await main.getByRole('link', { name: 'Clear filters' }).first().click();
    await expect(page).toHaveURL(new RegExp(`${FASTENERS}$`));
    await expect(summary(page)).toHaveText('5 products');
    panel = await filterPanel(page);
    await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('narrows by the price of one pack, in whole rupees', async ({ page }) => {
    await openPage(page, FASTENERS);
    let panel = await filterPanel(page);
    await expect(panel).toContainText('Prices here run from ₹70 to ₹240.');

    await panel.getByRole('textbox', { name: /From ₹/ }).fill('100');
    await panel.getByRole('textbox', { name: /To ₹/ }).fill('200');
    await panel.getByRole('button', { name: 'Apply filters' }).click();

    await expect(page).toHaveURL(/price_min=100&price_max=200/);
    await expect(summary(page)).toHaveText('1 product with these filters');
    await expectTitles(page, ['Wall plug with screw, 6 × 35 mm']);
    await expect(page.getByRole('main').getByRole('link', { name: /^Remove filter/ })).toHaveText([
      /From ₹100/,
      /Up to ₹200/,
    ]);
    panel = await filterPanel(page);
    await expect(panel.getByRole('textbox', { name: /From ₹/ })).toHaveValue('100');
  });

  test('says so when no product has what was asked for, and offers the way back', async ({
    page,
  }) => {
    const response = await openPage(
      page,
      `${FASTENERS}?attr=material%3ANylon&attr=thread_size%3AM10`,
    );
    const main = page.getByRole('main');

    expect(response?.status()).toBe(200);
    await expect(summary(page)).toHaveText('No products with these filters');
    await expect(
      main.getByRole('heading', { name: 'No products match these filters' }),
    ).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);

    await main.getByRole('link', { name: 'Clear filters' }).last().click();
    await expect(summary(page)).toHaveText('5 products');
  });

  test('ignores what makes no sense in the address, without an error', async ({ page }) => {
    const problems = watchForProblems(page);
    const response = await openPage(
      page,
      `${FASTENERS}?sort=cheapest&brand=..%2F..&attr=%3Cscript%3E&price_min=-5&price_max=lots&page=abc`,
    );

    expect(response?.status()).toBe(200);
    await expect(summary(page)).toHaveText('5 products');
    await expect(page.getByRole('main').getByRole('link', { name: /^Remove filter/ })).toHaveCount(
      0,
    );
    expect(problems).toEqual([]);
  });

  test('a filtered list is the same list when the address is opened afresh or without scripts', async ({
    page,
    request,
  }) => {
    const address = `${FASTENERS}?attr=material%3AMild+steel&attr=thread_size%3AM8&sort=price_asc`;
    const html = await (await request.get(address)).text();

    // The server drew the list: nothing here waits for a script.
    expect(html).toMatch(/2 products(<!-- -->)? with these filters/);
    expect(html.indexOf('Hex nut, zinc plated')).toBeLessThan(html.indexOf('Hex bolt M8'));
    expect(html).toMatch(/<form\b[^>]*action="\/c\/fasteners-fixings"/);

    await openPage(page, address);
    await expect(summary(page)).toHaveText('2 products with these filters');
    await expectTitles(page, ['Hex nut, zinc plated', 'Hex bolt M8 × 40 mm, zinc plated']);
  });
});

test.describe('order of a list', () => {
  test('sorts by price and by name, and keeps the filters that are on', async ({ page }) => {
    await openPage(page, FASTENERS);
    const main = page.getByRole('main');
    await expect(main.getByRole('combobox', { name: 'Order' })).toHaveValue('relevance');
    await expect(main.getByRole('combobox', { name: 'Order' }).getByRole('option')).toHaveText([
      'Store order',
      'Name, A to Z',
      'Price, low to high',
      'Price, high to low',
      'Newest first',
    ]);

    await sortBy(page, 'Price, low to high');
    await expect(page).toHaveURL(/[?&]sort=price_asc$/);
    await expect(main.getByRole('combobox', { name: 'Order' })).toHaveValue('price_asc');
    await expectTitles(page, [
      'Flat washer, stainless steel',
      'Hex nut, zinc plated',
      'Pan head self-tapping screw, 4.2 mm',
      'Wall plug with screw, 6 × 35 mm',
      'Hex bolt M8 × 40 mm, zinc plated',
    ]);

    await sortBy(page, 'Price, high to low');
    await expect(page).toHaveURL(/[?&]sort=price_desc$/);
    await expectTitles(page, [
      'Hex bolt M8 × 40 mm, zinc plated',
      'Wall plug with screw, 6 × 35 mm',
      'Pan head self-tapping screw, 4.2 mm',
      'Hex nut, zinc plated',
      'Flat washer, stainless steel',
    ]);

    const panel = await filterPanel(page);
    await panel.getByRole('checkbox', { name: /Mild steel/ }).check();
    await panel.getByRole('button', { name: 'Apply filters' }).click();
    await expect(summary(page)).toHaveText('3 products with these filters');
    await expect(page).toHaveURL(/sort=price_desc/);

    await sortBy(page, 'Name, A to Z');
    await expect(page).toHaveURL(/sort=name/);
    await expect(page).toHaveURL(/attr=material%3AMild\+steel/);
    await expectTitles(page, [
      'Hex bolt M8 × 40 mm, zinc plated',
      'Hex nut, zinc plated',
      'Pan head self-tapping screw, 4.2 mm',
    ]);

    // The store's own order needs no parameter.
    await sortBy(page, 'Store order');
    await expect(page).not.toHaveURL(/sort=/);
    await expect(page).toHaveURL(/attr=material%3AMild\+steel$/);
  });
});

test.describe('back and forward', () => {
  test('bring back the list as it was, filters, order and ticks', async ({ page }) => {
    await openPage(page, FASTENERS);
    let panel = await filterPanel(page);
    await panel.getByRole('checkbox', { name: /Mild steel/ }).check();
    await panel.getByRole('button', { name: 'Apply filters' }).click();
    await expect(summary(page)).toHaveText('3 products with these filters');
    await sortBy(page, 'Price, low to high');
    await expect(page).toHaveURL(/sort=price_asc/);
    await expectTitles(page, [
      'Hex nut, zinc plated',
      'Pan head self-tapping screw, 4.2 mm',
      'Hex bolt M8 × 40 mm, zinc plated',
    ]);
    const filtered = page.url();

    // On to a product, and back to the list it was chosen from.
    await cards(page).first().getByRole('link').click();
    await expect(page).toHaveURL(new RegExp(`${NUT.path}$`));
    await page.goBack();
    await expect(page).toHaveURL(filtered);
    await expect(summary(page)).toHaveText('3 products with these filters');
    await expect(cards(page).first()).toContainText('Hex nut, zinc plated');
    panel = await filterPanel(page);
    await expect(panel.getByRole('checkbox', { name: /Mild steel/ })).toBeChecked();

    // One step further back undoes the order, the next the filter.
    await page.goBack();
    await expect(page).not.toHaveURL(/sort=/);
    await expect(summary(page)).toHaveText('3 products with these filters');
    await expect(cards(page).first()).toContainText('Hex bolt M8');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${FASTENERS}$`));
    await expect(summary(page)).toHaveText('5 products');
    panel = await filterPanel(page);
    await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(0);

    await page.goForward();
    await expect(summary(page)).toHaveText('3 products with these filters');
    panel = await filterPanel(page);
    await expect(panel.getByRole('checkbox', { name: /Mild steel/ })).toBeChecked();
  });
});

test.describe('pages of a list', () => {
  // Every sample code starts with "DEMO", so this finds the whole sample catalogue.
  const EVERYTHING = '/search?q=demo';

  test('a long list comes a page at a time, and each page has an address', async ({ page }) => {
    await openPage(page, EVERYTHING);
    const pages = page.getByRole('navigation', { name: 'Search results: pages' });

    await expect(summary(page)).toHaveText(/^Showing 1 to 24 of \d+ products$/);
    await expect(cards(page)).toHaveCount(24);
    const first = await titles(page);

    await pages.getByRole('link', { name: 'Next' }).click();
    await expect(page).toHaveURL(/\/search\?q=demo&page=2$/);
    await expect(summary(page)).toHaveText(/^Showing 25 to \d+ of \d+ products$/);
    await expect(pages.locator('[aria-current="page"]')).toHaveText('Page 2');
    await expect(cards(page)).not.toHaveCount(24);
    const second = await titles(page);
    expect(second.length).toBeGreaterThan(0);
    // No product is on both pages.
    expect(second.filter((title) => first.includes(title))).toEqual([]);

    // A new order starts again from the first page.
    await sortBy(page, 'Name, A to Z');
    await expect(page).toHaveURL(/\/search\?q=demo&sort=name$/);
    await expect(cards(page)).toHaveCount(24);
    await expect(page.getByRole('main').getByRole('combobox', { name: 'Order' })).toHaveValue(
      'name',
    );
    const byName = await titles(page);
    expect(byName).toEqual(
      [...byName].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })),
    );
  });

  test('a page past the end says so and leads back to the first', async ({ page }) => {
    const response = await openPage(page, `${EVERYTHING}&page=40`);
    const main = page.getByRole('main');

    expect(response?.status()).toBe(200);
    await expect(
      main.getByRole('heading', { name: 'There is no page 40 of these results' }),
    ).toBeVisible();
    await main.getByRole('link', { name: 'Go to the first page' }).click();
    await expect(page).toHaveURL(/\/search\?q=demo$/);
    await expect(cards(page)).toHaveCount(24);

    await openPage(page, `${FASTENERS}?page=3`);
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'There is no page 3 of this list' }),
    ).toBeVisible();
    await expect(page.getByRole('main')).toContainText('The list has 1 page.');
  });
});

test.describe('search suggestions', () => {
  test('list categories and products while typing, each product with its code and label', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/');
    const box = headerSearchBox(page);
    await expect(box).toHaveAttribute('aria-expanded', 'false');

    // One letter is not asked about.
    await box.pressSequentially('h');
    await expect(suggestions(page)).toHaveCount(0);

    await box.pressSequentially('in');
    await expect(suggestions(page)).toHaveText([
      /^Door and window fittings\s*Category$/,
      /^Cabinet and furniture hardware\s*Category$/,
      /^Stainless steel butt hinge, 100.mm\s*Code DEMO-DW-1001\s*Demo$/,
      /^Soft-close concealed hinge, full overlay\s*Code DEMO-CF-2001\s*Demo$/,
    ]);
    await expect(box).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('banner').getByRole('listbox')).toBeVisible();
    // The list lies over the page and does not push it sideways.
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await expectNoAccessibilityViolations(page);
    await screenshot(page, 'search-suggestions');
    expect(problems).toEqual([]);
  });

  test('follow the arrow keys, open on Enter and close on Escape', async ({ page }) => {
    await openPage(page, '/help');
    const box = headerSearchBox(page);
    await box.pressSequentially('hin');
    await expect(suggestions(page)).toHaveCount(4);

    await box.press('ArrowDown');
    await expect(suggestions(page).nth(0)).toHaveAttribute('aria-selected', 'true');
    await box.press('ArrowDown');
    await box.press('ArrowDown');
    const third = suggestions(page).nth(2);
    await expect(third).toHaveAttribute('aria-selected', 'true');
    await expect(box).toHaveAttribute(
      'aria-activedescendant',
      (await third.getAttribute('id')) ?? '',
    );
    // Focus never leaves the box: what was typed can still be changed.
    await expect(box).toBeFocused();

    // Escape closes the list and keeps the text.
    await box.press('Escape');
    await expect(suggestions(page)).toHaveCount(0);
    await expect(box).toHaveValue('hin');
    await expect(page).toHaveURL(/\/help$/);

    // An arrow key opens it again; Enter goes to what is marked.
    await box.press('ArrowDown');
    await box.press('ArrowDown');
    await box.press('ArrowDown');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/p\/stainless-steel-butt-hinge-100mm$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Stainless steel butt hinge/);
    await expect(suggestions(page)).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('can be picked with a click or a tap, and Enter alone still searches', async ({ page }) => {
    await openPage(page, '/');
    const box = headerSearchBox(page);
    await box.pressSequentially('hin');
    await suggestions(page).filter({ hasText: 'Cabinet and furniture hardware' }).click();
    await expect(page).toHaveURL(/\/c\/cabinet-furniture-hardware$/);
    // The new page takes the focus a moment after the address changes. Typing waits for that,
    // as a person does: text typed in between would lose the focus, and the list with it.
    await expect(page.getByRole('main')).toBeFocused();

    await box.fill('towel');
    await expect(suggestions(page)).not.toHaveCount(0);
    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=towel$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search results for “towel”');
    await expect(suggestions(page)).toHaveCount(0);
  });

  test('do without when the answer does not come, and the search still works', async ({ page }) => {
    await page.route('**/api/v1/search/suggest*', (route) => route.abort());
    await openPage(page, '/');
    const box = headerSearchBox(page);

    await box.pressSequentially('hinge');
    await page.waitForTimeout(600);
    await expect(suggestions(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);

    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=hinge$/);
    await expect(cards(page)).toHaveCount(2);
  });
});

test.describe('search', () => {
  test('finds a product by code, by a part of its code, and by the code of a size', async ({
    page,
  }) => {
    for (const typed of [NUT.code, 'demo-ff-5004', 'DEMO-FF-5004-M10', 'DEMO-FF-5004-M12']) {
      await openPage(page, `/search?q=${typed}`);
      await expectTitles(page, ['Hex nut, zinc plated']);
    }
  });

  test('finds by a specification value, a brand, another word for the same thing, and a plural', async ({
    page,
  }) => {
    const cases = [
      { typed: 'cpvc', finds: 'CPVC elbow' },
      { typed: 'kestrel', finds: 'Soft-close concealed hinge' },
      { typed: 'caster', finds: 'Chair castor wheel' },
      { typed: 'teflon tape', finds: 'Thread seal tape' },
      { typed: 'hinges', finds: 'Stainless steel butt hinge' },
    ];
    for (const { typed, finds } of cases) {
      await openPage(page, `/search?q=${encodeURIComponent(typed)}`);
      expect((await titles(page)).join(' | '), typed).toContain(finds);
      // What was found is what was asked for: no other spelling was tried.
      await expect(page.getByRole('main').getByRole('status'), typed).toHaveCount(0);
    }
  });

  test('tries the nearest spelling when nothing matches, and says that it did', async ({
    page,
  }) => {
    await openPage(page, '/search?q=hinje');
    const main = page.getByRole('main');

    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Search results for “hinje”');
    const notice = main.getByRole('status').filter({ hasText: 'Showing results for' });
    await expect(notice).toContainText('Showing results for “hinge”');
    await expect(notice).toContainText('Nothing matched “hinje” as it was typed');
    await expect(cards(page)).toHaveCount(2);
    await expectNoAccessibilityViolations(page);

    // A word with nothing near it is not bent into something else.
    await openPage(page, '/search?q=qqqzzzx');
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'No results for “qqqzzzx”' }),
    ).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('Showing results for');
  });

  test('narrows results by category, then by that category’s own specifications', async ({
    page,
  }) => {
    await openPage(page, '/search?q=steel');
    const everywhere = Number((await summary(page).innerText()).match(/of (\d+) products/)?.[1]);
    expect(everywhere).toBeGreaterThan(24);

    let panel = await filterPanel(page);
    const category = panel.getByRole('group', { name: 'Category' });
    await expect(category.getByRole('radio', { name: 'All categories' })).toBeChecked();
    // Specifications are offered once the results are of one category.
    await expect(panel.getByRole('group', { name: 'Thread size' })).toHaveCount(0);

    await category.getByRole('radio', { name: /Fasteners and fixings/ }).check();
    await panel.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page).toHaveURL(/\/search\?q=steel&category=fasteners-fixings$/);
    await expect(summary(page)).toHaveText('4 products with these filters');
    await expect(
      page
        .getByRole('main')
        .getByRole('link', { name: 'Remove filter Category: Fasteners and fixings' }),
    ).toBeVisible();

    panel = await filterPanel(page);
    await panel.getByRole('checkbox', { name: /^M6/ }).check();
    await panel.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page).toHaveURL(/category=fasteners-fixings&attr=thread_size%3AM6$/);
    await expect(summary(page)).toHaveText('2 products with these filters');
    await screenshot(page, 'search-filtered');

    // Taking the category off takes its specifications with it, and keeps the search.
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Remove filter Category: Fasteners and fixings' })
      .click();
    await expect(page).toHaveURL(/\/search\?q=steel$/);
    await expect(summary(page)).toHaveText(new RegExp(`of ${String(everywhere)} products$`));
  });

  test('orders results by best match unless asked otherwise', async ({ page }) => {
    await openPage(page, '/search?q=bolt');
    const main = page.getByRole('main');
    await expect(main.getByRole('combobox', { name: 'Order' })).toHaveValue('relevance');
    await expect(
      main.getByRole('combobox', { name: 'Order' }).getByRole('option').first(),
    ).toHaveText('Best match');
    const best = await titles(page);
    // A name that has the word comes before a product that only mentions it elsewhere.
    expect(best[0]).toMatch(/bolt/i);

    await sortBy(page, 'Price, high to low');
    await expect(page).toHaveURL(/\/search\?q=bolt&sort=price_desc$/);
    await expect(main.getByRole('combobox', { name: 'Order' })).toHaveValue('price_desc');
    // The same products, in another order.
    await expect.poll(async () => [...(await titles(page))].sort()).toEqual([...best].sort());
  });
});

test.describe('product page: sizes and packs', () => {
  test('the chosen size sets the code, the price and the pack', async ({ page }) => {
    const problems = watchForProblems(page);
    await openPage(page, `/p/${PRODUCT.slug}`);
    const main = page.getByRole('main');
    const chooser = main.getByRole('region', { name: 'Choose a size or pack' });

    await expect(chooser.getByRole('link')).toHaveText([
      /Pack.of.50\s*₹240, demo price/,
      /Pack.of.200\s*₹880, demo price/,
    ]);
    await expect(chooser.getByRole('link').first()).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('chosen-code')).toHaveText(PRODUCT.sku);
    await expect(page.getByTestId('chosen-price')).toHaveText('₹240 per pack of 50, demo price');
    await expect(page.getByTestId('chosen-pack')).toHaveText('Pack of 50');
    // The lower prices for more packs are those of this size.
    const bands = main.getByRole('region', { name: 'Prices for larger quantities' });
    await expect(bands.getByRole('row')).toHaveText([
      /Packs in one order\s*Price of one pack/,
      /1 to 3 packs\s*₹240/,
      /4 to 9 packs\s*₹225/,
      /10 packs or more\s*₹210/,
    ]);
    // All of this table is in sight, on a phone too: the price column is not scrolled away.
    expect(
      await bands.getByRole('region').evaluate((frame) => frame.scrollWidth - frame.clientWidth),
    ).toBeLessThanOrEqual(0);

    await chooser.getByRole('link', { name: /Pack.of.200/ }).click();

    await expect(page).toHaveURL(new RegExp(`/p/${PRODUCT.slug}\\?variant=DEMO-FF-5001-P200$`));
    await expect(page.getByTestId('chosen-code')).toHaveText('DEMO-FF-5001-P200');
    await expect(page.getByTestId('chosen-price')).toHaveText('₹880 per pack of 200, demo price');
    await expect(page.getByTestId('chosen-pack')).toHaveText('Pack of 200');
    await expect(chooser.getByRole('link', { name: /Pack.of.200/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(chooser.getByRole('link', { name: /Pack.of.50/ })).not.toHaveAttribute(
      'aria-current',
    );
    // This size has one price whatever the quantity, so the table is not shown for it.
    await expect(bands).toHaveCount(0);
    // A screen reader is told, and the keyboard stays where it was.
    await expect(chooser.getByRole('status')).toHaveText(
      'Pack of 200 chosen: product code DEMO-FF-5001-P200, ₹880, demo price.',
    );
    await expect(chooser.getByRole('link', { name: /Pack.of.200/ })).toBeFocused();
    expect(problems).toEqual([]);
  });

  test('a chosen size has an address that shows the same size again, with or without scripts', async ({
    page,
    request,
  }) => {
    const address = `/p/${PRODUCT.slug}?variant=DEMO-FF-5001-P200`;
    const html = await (await request.get(address)).text();
    // The server put the price there: the browser works nothing out.
    expect(html).toContain('₹880');
    expect(html).toMatch(/data-testid="chosen-code">DEMO-FF-5001-P200</);

    await openPage(page, address);
    await expect(page.getByTestId('chosen-code')).toHaveText('DEMO-FF-5001-P200');
    await expect(page.getByTestId('chosen-pack')).toHaveText('Pack of 200');

    // A size the product does not have is not an error: the page shows its first size.
    for (const variant of ['DEMO-DW-1001', 'nothing', '%3Cscript%3E', '']) {
      const response = await openPage(page, `/p/${PRODUCT.slug}?variant=${variant}`);
      expect(response?.status(), variant).toBe(200);
      await expect(page.getByTestId('chosen-code'), variant).toHaveText(PRODUCT.sku);
    }
  });

  test('choosing sizes does not fill the history: back leaves the product', async ({ page }) => {
    await openPage(page, FASTENERS);
    await page
      .getByRole('main')
      .getByRole('link', { name: /Hex nut/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`${NUT.path}$`));
    const chooser = page.getByRole('main').getByRole('region', { name: 'Choose a size or pack' });

    await chooser.getByRole('link', { name: /^M8/ }).click();
    await expect(page.getByTestId('chosen-code')).toHaveText('DEMO-FF-5004-M8');
    await expect(page.getByTestId('chosen-price')).toContainText('₹130');
    await chooser.getByRole('link', { name: /^M10/ }).click();
    await expect(page.getByTestId('chosen-code')).toHaveText('DEMO-FF-5004-M10');
    await expect(page.getByTestId('chosen-price')).toContainText('₹190');
    // The specifications shown are those of the chosen size.
    const specifications = page.getByRole('main').getByRole('region', { name: 'Specifications' });
    await expect(specifications.getByRole('row', { name: /Thread size/ })).toContainText('M10');

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${FASTENERS}$`));
  });

  test('a size that cannot be ordered is listed, says so, and shows no price', async ({ page }) => {
    await openPage(page, NUT.path);
    const main = page.getByRole('main');
    const chooser = main.getByRole('region', { name: 'Choose a size or pack' });
    await expect(chooser.getByRole('link')).toHaveText([
      /M6\s*₹90, demo price/,
      /M8\s*₹130, demo price/,
      /M10\s*₹190, demo price/,
      /M12\s*Unavailable/,
    ]);

    await chooser.getByRole('link', { name: /^M12/ }).click();
    await expect(page.getByTestId('chosen-code')).toHaveText('DEMO-FF-5004-M12');
    await expect(page.getByTestId('chosen-price')).toHaveText('Not available to order');
    const details = main.getByRole('region', { name: 'The size you chose' });
    await expect(details).toContainText('Unavailable. This size cannot be ordered at present');
    await expect(details).not.toContainText('₹');
    await expect(main.getByRole('region', { name: 'Prices for larger quantities' })).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
    await screenshot(page, 'product-unavailable-size');
  });

  test('a specification the category asks for and the product lacks reads "Not specified"', async ({
    page,
  }) => {
    await openPage(page, NUT.path);
    const specifications = page.getByRole('main').getByRole('region', { name: 'Specifications' });

    await expect(specifications.getByRole('row')).toHaveText([
      /Material\s*Mild steel/,
      /Finish\s*Zinc plated/,
      /Thread size\s*M6/,
      /Length\s*Not specified/,
    ]);
    await expect(specifications).toContainText(
      '“Not specified” means the store has no value on record.',
    );
  });

  test('shows related products of the same category, by rule and not by invention', async ({
    page,
  }) => {
    await openPage(page, NUT.path);
    const related = page.getByRole('main').getByRole('region', { name: 'Related products' });

    await expect(related).toContainText('Other products of Fasteners and fixings');
    const shown = related.getByRole('article');
    await expect(shown).toHaveCount(4);
    for (const card of await shown.all()) {
      await expect(card).toContainText('Fasteners and fixings');
      await expect(card.getByText('Demo', { exact: true })).toBeVisible();
    }
    // The product itself is not among them, and the nearest in specification comes first.
    await expect(related).not.toContainText('Hex nut, zinc plated');
    await expect(shown.first()).toContainText('Hex bolt M8');

    await shown.first().getByRole('link').click();
    await expect(page).toHaveURL(new RegExp(`/p/${PRODUCT.slug}$`));
  });

  test('offers one way to order, a form for the cart, and claims nothing the store does not know', async ({
    page,
  }) => {
    for (const path of [
      NUT.path,
      `${NUT.path}?variant=DEMO-FF-5004-M12`,
      `${NUT.path}?pin=560001`,
      `${NUT.path}?pin=110001`,
    ]) {
      await openPage(page, path);
      const main = page.getByRole('main');

      // A size on sale and in stock has one form: a number of packs and "Add to cart". A size
      // shown as unavailable has a sentence in its place, and no control.
      const order = main.getByTestId('add-to-cart');
      const unavailable = path.includes('DEMO-FF-5004-M12');
      if (unavailable) {
        await expect(order).toContainText('This size cannot be ordered at present.');
        await expect(order.getByRole('button')).toHaveCount(0);
        await expect(main.getByRole('spinbutton')).toHaveCount(0);
      } else {
        await expect(order.getByRole('button')).toHaveText([/^Add to cart/]);
        await expect(order.getByRole('spinbutton')).toHaveCount(1);
        await expect(order.getByRole('spinbutton', { name: 'Packs' })).toBeVisible();
        await expect(order).toContainText('No payment is taken');
      }
      // The only other button of the page checks a PIN code. Nothing buys or pays.
      await expect(main.getByRole('button')).toHaveCount(unavailable ? 1 : 2);
      await expect(main.getByRole('button', { name: 'Check' })).toBeVisible();
      await expect(main.getByRole('link', { name: /add to cart|buy now/i })).toHaveCount(0);
      await expect(main.getByRole('button', { name: /buy now|pay/i })).toHaveCount(0);
      // Whether the size is in stock is something the store knows; a figure never is shown.
      expect(unfoundedClaimsIn(await main.innerText(), { stockStated: true }), path).toEqual([]);
    }
  });
});

test.describe('availability of the chosen size', () => {
  /** What the API says of each size of a product, by product code. */
  async function availabilityOf(
    request: APIRequestContext,
    slug: string,
  ): Promise<Record<string, string>> {
    const response = await request.get(`/api/v1/products/${slug}`);
    expect(response.status(), slug).toBe(200);
    const { variants } = (await response.json()) as {
      variants: { sku: string; availability: string }[];
    };
    return Object.fromEntries(variants.map((size) => [size.sku, size.availability]));
  }

  test('says in stock or out of stock as the store’s records say, and never how many', async ({
    page,
    request,
  }) => {
    const known = await availabilityOf(request, 'hex-nut-zinc-plated');
    // The sample stock: M8 is running low, which a visitor is told as "in stock"; M10 has none.
    expect(known).toMatchObject({
      'DEMO-FF-5004-M8': 'in_stock',
      'DEMO-FF-5004-M10': 'out_of_stock',
    });

    const chosen = page.getByTestId('chosen-availability');
    await openPage(page, `${NUT.path}?variant=DEMO-FF-5004-M8`);
    await expect(chosen).toContainText('In stock.');
    await expect(chosen).toContainText('does not show how many');
    // The stock of a sample product is sample stock, and the page says so.
    await expect(chosen).toContainText('demo stock');

    // Choosing another size changes the line with it; the page is drawn again by the server.
    await page
      .getByRole('main')
      .getByRole('region', { name: 'Choose a size or pack' })
      .getByRole('link', { name: /^M10/ })
      .click();
    await expect(page).toHaveURL(/variant=DEMO-FF-5004-M10/);
    await expect(chosen).toContainText('Out of stock.');
    await expect(chosen).not.toContainText('In stock');
    // Out of stock is said, not hidden: the size is still listed with its price.
    await expect(page.getByTestId('chosen-code')).toHaveText('DEMO-FF-5004-M10');
    await expect(page.getByTestId('chosen-price')).toContainText('₹');
    await screenshot(page, 'product-out-of-stock-size');

    for (const path of [
      `${NUT.path}?variant=DEMO-FF-5004-M8`,
      `${NUT.path}?variant=DEMO-FF-5004-M10`,
    ]) {
      // What a person reads on the page, not its source: class names are full of numbers.
      await openPage(page, path);
      const text = await page.locator('body').innerText();
      expect(text, path).not.toMatch(/\b\d+ (packs? )?(in stock|available|left|on hand)\b/i);
    }
  });

  test('says nothing about the stock of a size the store keeps no record of', async ({
    page,
    request,
  }) => {
    expect(await availabilityOf(request, 'thread-seal-tape-12mm')).toEqual({
      'DEMO-PF-4005': 'not_tracked',
    });

    await openPage(page, '/p/thread-seal-tape-12mm');
    const chosen = page.getByTestId('chosen-availability');
    await expect(chosen).toContainText('On sale.');
    await expect(chosen).toContainText('keeps no stock record of this size');
    const main = await page.getByRole('main').innerText();
    expect(main).not.toMatch(/\bIn stock\b|\bOut of stock\b/);
  });

  test('a size that cannot be ordered says so, whatever its stock', async ({ page }) => {
    await openPage(page, `${NUT.path}?variant=DEMO-FF-5004-M12`);
    const chosen = page.getByTestId('chosen-availability');
    await expect(chosen).toContainText('Unavailable.');
    await expect(chosen).not.toContainText(/In stock|Out of stock/);
  });

  test('is on the product page only: no card, list or search result says it', async ({
    request,
  }) => {
    for (const path of ['/', FASTENERS, '/search?q=nut', '/categories']) {
      const html = await (await request.get(path)).text();
      expect(html, path).not.toMatch(/\bin stock\b|\bout of stock\b/i);
    }
    // Nor does the API send it with a list: only the page of one product carries it.
    const list = await (await request.get('/api/v1/products?category=fasteners-fixings')).text();
    expect(list).not.toContain('availability');
  });
});

test.describe('delivery check', () => {
  test('says whether the store delivers to a PIN code, and nothing it does not know', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    await openPage(page, `${NUT.path}?variant=DEMO-FF-5004-M8`);
    const main = page.getByRole('main');
    const delivery = main.getByRole('region', { name: 'Delivery to your PIN code' });
    const answer = page.getByTestId('delivery-answer');
    await expect(answer).toBeEmpty();

    await delivery.getByRole('textbox', { name: 'PIN code' }).fill('560001');
    await delivery.getByRole('button', { name: 'Check' }).click();

    await expect(answer.getByRole('status')).toContainText('We deliver to 560001');
    await expect(answer).toContainText('Bengaluru, Karnataka.');
    // The list of PIN codes is sample data, and the answer says so.
    await expect(answer.getByText('Demo', { exact: true }).first()).toBeVisible();
    await expect(answer).toContainText('The list of PIN codes is sample data');

    // The methods staff have set a charge for in that area, with those charges. They are
    // sample data too, and each says so.
    const methods = answer.getByTestId('delivery-methods').locator('> li');
    await expect(methods).toHaveCount(2);
    await expect(methods.nth(0)).toContainText('Parcel carrier');
    await expect(methods.nth(0).getByText('Demo', { exact: true })).toBeVisible();
    await expect(methods.nth(0)).toContainText('Orders under ₹2,000: ₹80');
    await expect(methods.nth(0)).toContainText('Orders of ₹2,000 or more: ₹40');
    await expect(methods.nth(0)).toContainText('One pack of this size can be sent this way.');
    await expect(methods.nth(1)).toContainText('Goods carrier');
    await expect(methods.nth(1).getByText('Demo', { exact: true })).toBeVisible();
    await expect(methods.nth(1)).toContainText('An order of any value: ₹450');
    await expect(answer).toContainText('Methods and charges marked Demo are sample data');

    // A charge is what staff set. A time is set nowhere, so none is stated.
    await expect(answer).toContainText('The store states no delivery time');
    const said = await answer.innerText();
    expect(said).not.toMatch(/\b\d+ (working |business )?(days?|hours?|weeks?)\b/i);
    expect(said).not.toMatch(/\b(today|tomorrow|express|fast)\b/i);
    expect(unfoundedClaimsIn(said)).toEqual([]);
    // The size that was chosen is still chosen.
    await expect(page).toHaveURL(/\?variant=DEMO-FF-5004-M8&pin=560001$/);
    await expect(page.getByTestId('chosen-code')).toHaveText('DEMO-FF-5004-M8');
    await expectNoAccessibilityViolations(page);
    await screenshot(page, 'product-delivery-check');

    // A PIN code that is not on the list, and one the store has paused.
    for (const pin of ['110001', '560100']) {
      await delivery.getByRole('textbox', { name: 'PIN code' }).fill(pin);
      await delivery.getByRole('button', { name: 'Check' }).click();
      await expect(answer.getByRole('status')).toContainText(`We do not deliver to ${pin} yet`);
      await expect(answer).not.toContainText('Bengaluru');
    }
    expect(problems).toEqual([]);
  });

  test('says whether the chosen size can be sent by each method, when the store knows', async ({
    page,
  }) => {
    // A rack 1.6 m long: too long for the parcel carrier, which takes 1.2 m.
    await openPage(page, '/p/slotted-angle-rack-4-shelf?pin=560001');
    const methods = page.getByTestId('delivery-methods').locator('> li');
    await expect(methods.nth(0)).toContainText('Parcel carrier');
    await expect(methods.nth(0)).toContainText(
      'One pack of this size is too long for this method.',
    );
    await expect(methods.nth(1)).toContainText('Goods carrier');
    await expect(methods.nth(1)).toContainText('One pack of this size can be sent this way.');
    await screenshot(page, 'product-delivery-too-long');

    // A size nobody has weighed: the store says that it does not know, for the method that
    // has limits. The one without limits takes anything.
    await openPage(page, '/p/sign-standoff-fixing-19mm?pin=560001');
    await expect(methods.nth(0)).toContainText('has not recorded the packed weight or length');
    await expect(methods.nth(1)).toContainText('can be sent this way');

    // A size that cannot be ordered is asked about as a place only.
    await openPage(page, `${NUT.path}?variant=DEMO-FF-5004-M12&pin=560001`);
    await expect(methods).toHaveCount(2);
    await expect(page.getByTestId('delivery-methods')).not.toContainText(
      /sent this way|too heavy|too long|has not recorded/,
    );
  });

  test('asks again for something that is not a PIN code', async ({ page }) => {
    for (const typed of ['12345', '012345', 'abcdef', '5600011']) {
      const response = await openPage(page, `${NUT.path}?pin=${typed}`);
      const delivery = page
        .getByRole('main')
        .getByRole('region', { name: 'Delivery to your PIN code' });

      expect(response?.status(), typed).toBe(200);
      await expect(delivery, typed).toContainText('Enter a six-digit PIN code, such as 560001.');
      await expect(delivery.getByRole('textbox', { name: 'PIN code' }), typed).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      await expect(page.getByTestId('delivery-answer'), typed).toBeEmpty();
    }
    // The browser itself stops a wrong one from being sent, where it can.
    await openPage(page, NUT.path);
    const box = page.getByRole('main').getByRole('textbox', { name: 'PIN code' });
    await box.fill('12');
    await page.getByRole('main').getByRole('button', { name: 'Check' }).click();
    await expect(page).toHaveURL(new RegExp(`${NUT.path}$`));
  });

  test('answers without scripts too', async ({ request }) => {
    const html = await (await request.get(`${NUT.path}?pin=560001`)).text();
    expect(html).toContain('We deliver to 560001');
    expect(html).toMatch(/<form\b[^>]*action="\/p\/hex-nut-zinc-plated"/);
  });
});

test.describe('what the public is sent', () => {
  test('carries no price for businesses, no cost and no stock figure', async ({ request }) => {
    for (const path of [
      `/api/v1/products/${PRODUCT.slug}`,
      `/api/v1/products/${PRODUCT.slug}/related`,
      '/api/v1/products?category=fasteners-fixings&sort=price_asc',
      '/api/v1/categories/fasteners-fixings/filters',
      '/api/v1/search?q=bolt',
      '/api/v1/search/suggest?q=bolt',
    ]) {
      const response = await request.get(path);
      const body = await response.text();

      expect(response.status(), path).toBe(200);
      expect(body, path).not.toMatch(/"audience"|"pricingAudience"|"cost|"stock|"seller/);
      expect(body, path).not.toMatch(/"(publicationState|isDemo|createdBy|status)"/);
    }
    // The delivery check gives a yes or a no, the place, and the methods with the charges
    // staff set for the area. It carries no time, and nothing about a warehouse or a zone.
    const money = (amountMinor: number) => ({ amountMinor, currency: 'INR' });
    const delivery = await request.get('/api/v1/delivery/check?pincode=560001');
    expect(await delivery.json()).toEqual({
      pincode: '560001',
      serviceable: true,
      area: { city: 'Bengaluru', state: 'Karnataka' },
      demo: true,
      methods: [
        {
          code: 'DEMO-PARCEL',
          name: 'Parcel carrier',
          demo: true,
          fits: null,
          charges: [
            { fromOrderValue: money(0), charge: money(8000) },
            { fromOrderValue: money(200_000), charge: money(4000) },
          ],
        },
        {
          code: 'DEMO-GOODS',
          name: 'Goods carrier',
          demo: true,
          fits: null,
          charges: [{ fromOrderValue: money(0), charge: money(45_000) }],
        },
      ],
    });
    const refused = await request.get('/api/v1/delivery/check?pincode=110001');
    expect(await refused.json()).toEqual({
      pincode: '110001',
      serviceable: false,
      area: null,
      demo: false,
      methods: [],
    });
  });
});
