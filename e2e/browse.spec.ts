import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { apiSend, asAccount, createSignedInAccount, signInAsDemo } from './accounts.js';
import {
  giveBrand,
  makeCollection,
  postForm,
  sampleCodes,
  setCollectionStatus,
  type MadeCollection,
} from './saved.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import { closeShop, openShop, read, tag } from './shop.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  openPage,
  PRODUCT,
  screenshot,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Phase 11 gate, "comparison attributes correct": the comparison, and the other new ways
// into the catalogue: brand pages, collections (for visitors and in the back office) and the
// order of search results. The sample catalogue is only read; a collection made here is
// sample data, stands last among the others and is hidden again when its test ends.

test.describe.configure({ mode: 'default' });

const main = (page: Page): Locator => page.getByRole('main');
const cards = (page: Page): Locator => main(page).getByRole('article');

/**
 * The name of a control that says what it is for after its word: "Compare: DEMO-FF-5001".
 * The second part is for screen readers, and a browser may put a space before it.
 */
const named = (word: string, what: string): RegExp => new RegExp(`^${word} ?: ${what}$`);

/** A refused form is answered with 409 or 422, which the browser notes on its console. */
const expected = (problems: string[]): string[] =>
  problems.filter(
    (problem) => !problem.includes('status of 422') && !problem.includes('status of 409'),
  );

async function expectPageIsSound(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
  const text = await main(page).innerText();
  expect(unfoundedClaimsIn(text)).toEqual([]);
  // Nothing is ranked by anything the store does not know.
  expect(text).not.toMatch(/recommended|popular|best (choice|buy|value)|top rated/i);
}

// --- Comparison ------------------------------------------------------------------------------

interface Value {
  code: string;
  label: string;
  unit: string | null;
  value: string;
}

interface ProductAnswer {
  title: string;
  sku: string;
  specifications: Value[];
  specificationFields: Omit<Value, 'value'>[];
  variants: { specifications: Value[] }[];
}

const NOT_SPECIFIED = 'Not specified';
const heading = (field: Omit<Value, 'value'>): string =>
  field.unit === null ? field.label : `${field.label} (${field.unit})`;

/**
 * What the table has to say, worked out from the products' own answers and not from the
 * comparison's: a row for each specification a category asks for, and in it the product's
 * value, then those of its sizes on sale, each once.
 */
async function expectedRows(
  request: APIRequestContext,
  slugs: readonly string[],
): Promise<Map<string, string[]>> {
  const products: ProductAnswer[] = [];
  for (const slug of slugs) products.push(await read(request, `/products/${slug}`));
  const rows = new Map<string, string[]>();
  for (const product of products) {
    for (const field of product.specificationFields) rows.set(heading(field), []);
  }
  for (const [name, cells] of rows) {
    for (const product of products) {
      const field = product.specificationFields.find((entry) => heading(entry) === name);
      const values = [product, ...product.variants]
        .flatMap((source) => source.specifications)
        .filter((entry) => entry.code === field?.code)
        .map((entry) => entry.value);
      cells.push(values.length === 0 ? NOT_SPECIFIED : [...new Set(values)].join(', '));
    }
  }
  return rows;
}

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The body of the comparison as the page shows it: the name of each row, and its cells. */
async function shownRows(page: Page): Promise<Map<string, string[]>> {
  const rows = await page
    .getByTestId('comparison')
    .locator('tbody tr')
    .evaluateAll((elements) =>
      elements.map((row) => ({
        name: row.querySelector('th')?.textContent ?? '',
        cells: [...row.querySelectorAll('td')].map((cell) => cell.textContent ?? ''),
      })),
    );
  return new Map(rows.map(({ name, cells }) => [tidy(name), cells.map(tidy)]));
}

/** The rows every comparison has, before those of the specifications. */
const FACTS = ['Price', 'Pack', 'Product code', 'Category', 'Brand'];

async function expectTableIsTrue(page: Page, slugs: readonly string[]): Promise<void> {
  const shown = await shownRows(page);
  expect([...shown.keys()].slice(0, FACTS.length)).toEqual(FACTS);
  for (const name of FACTS) expect(shown.get(name), name).toHaveLength(slugs.length);
  const specifications = new Map([...shown].filter(([name]) => !FACTS.includes(name)));
  const wanted = await expectedRows(page.request, slugs);
  expect(Object.fromEntries(specifications)).toEqual(Object.fromEntries(wanted));
}

const CHOSEN = [
  { slug: PRODUCT.slug, sku: PRODUCT.sku },
  { slug: 'lever-door-handle-on-rose', sku: 'DEMO-DW-1003-SA' },
  { slug: 'thread-seal-tape-12mm', sku: 'DEMO-PF-4005' },
  { slug: 'ball-bearing-drawer-slide', sku: 'DEMO-CF-2003-300' },
] as const;
const FIFTH = { slug: 'towel-rail-600mm-stainless', sku: 'DEMO-BA-6001' } as const;
const slugsOf = (products: readonly { slug: string }[]): string[] =>
  products.map((product) => product.slug);
const compareAddress = (slugs: readonly string[]): string =>
  `/compare?${slugs.map((slug) => `slug=${slug}`).join('&')}`;

test.describe('comparison', () => {
  test('comparison attributes are exactly those of the products, for up to four of any category', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const [bolt, handle, tape, slide] = CHOSEN;

    // The first from a list, the second from another category, with the comparison along.
    await openPage(page, `/c/${PRODUCT.category}`);
    await page.getByRole('link', { name: named('Compare', bolt.sku) }).click();
    await expect(page).toHaveURL(compareAddress([bolt.slug]));
    await expectTableIsTrue(page, [bolt.slug]);
    await main(page).getByRole('link', { name: 'Door and window fittings' }).click();
    await expect(page.getByTestId('comparison-under-way')).toContainText(
      'You are comparing 1 product.',
    );
    await page.getByRole('link', { name: named('Compare', handle.sku) }).click();
    await expect(page).toHaveURL(compareAddress([bolt.slug, handle.slug]));
    await expectTableIsTrue(page, [bolt.slug, handle.slug]);

    // The third from its own page, reached from a list; the fourth from a search.
    await main(page).getByRole('link', { name: 'Plumbing fittings' }).click();
    await cards(page)
      .getByRole('link', { name: /Thread seal tape/ })
      .click();
    await expect(page).toHaveURL(/\/p\/thread-seal-tape-12mm\?compare=/);
    await page
      .getByTestId('compare')
      .getByRole('link', { name: named('Compare', tape.sku) })
      .click();
    await expect(page).toHaveURL(compareAddress([bolt.slug, handle.slug, tape.slug]));
    await openPage(page, `/search?q=drawer+slide&compare=${slugsOf(CHOSEN.slice(0, 3)).join()}`);
    await page.getByRole('link', { name: named('Compare', slide.sku) }).click();
    await expect(page).toHaveURL(compareAddress(slugsOf(CHOSEN)));

    // Four products of four categories: every value, and every gap, is the catalogue's.
    await expectTableIsTrue(page, slugsOf(CHOSEN));
    const shown = await shownRows(page);
    expect(shown.get('Product code')).toEqual(CHOSEN.map((product) => product.sku));
    expect(shown.get('Finish')).toEqual([
      'Zinc plated',
      'Satin, Matt black',
      NOT_SPECIFIED,
      'Zinc plated',
    ]);
    const table = page.getByRole('region', { name: 'Products side by side' });
    await expect(table.getByText('Demo product')).toHaveCount(4);
    await expect(main(page)).toContainText('No more than 4 products fit side by side.');
    await expectPageIsSound(page);
    await screenshot(page, 'comparison-four');

    // Taking one out keeps the others in their order, and the back button undoes it.
    await table.getByRole('link', { name: named('Remove', handle.sku) }).click();
    await expect(page).toHaveURL(compareAddress([bolt.slug, tape.slug, slide.slug]));
    await expectTableIsTrue(page, [bolt.slug, tape.slug, slide.slug]);
    await page.goBack();
    await expect(page).toHaveURL(compareAddress(slugsOf(CHOSEN)));
    await expect(table.getByText('Demo product')).toHaveCount(4);
    expect(problems).toEqual([]);
  });

  test('a fifth product is refused in words, and so is one the store does not have', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    // On a list the links say that no more fit, and lead back to the comparison.
    await openPage(page, `/c/bathroom-accessories?compare=${slugsOf(CHOSEN).join()}`);
    await expect(page.getByTestId('comparison-under-way')).toContainText('No more fit');
    await expect(page.getByRole('link', { name: /^Compare ?:/ })).toHaveCount(0);
    await page.getByRole('link', { name: named('Comparison is full', FIFTH.sku) }).click();
    await expect(page).toHaveURL(compareAddress(slugsOf(CHOSEN)));

    // Typed into the address, it is left out and named.
    await openPage(page, compareAddress([...slugsOf(CHOSEN), FIFTH.slug, 'no-such-product']));
    await expect(main(page)).toContainText('Some of what you chose is not shown');
    await expect(main(page)).toContainText('Not sold in the store: “no-such-product”.');
    await expect(main(page)).toContainText(
      `at most 4 products are compared at once: “${FIFTH.slug}”.`,
    );
    await expectTableIsTrue(page, slugsOf(CHOSEN));

    // Text that can be no product, and the same product twice, change nothing.
    await openPage(page, `/compare?slug=%3Cb%3E&slug=${PRODUCT.slug}&slug=${PRODUCT.slug}`);
    await expectTableIsTrue(page, [PRODUCT.slug]);
    await openPage(page, '/compare');
    await expect(page.getByRole('heading', { name: 'Nothing to compare yet' })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('is in the address alone, and never for search engines', async ({ page, request }) => {
    await openPage(page, compareAddress(slugsOf(CHOSEN)));
    const here = await shownRows(page);

    // Somebody else, who opens the same address, sees the same comparison, as sent.
    const html = await (await request.get(compareAddress(slugsOf(CHOSEN)))).text();
    for (const cells of here.values()) expect(cells).toHaveLength(4);
    for (const { sku } of CHOSEN) expect(html).toContain(sku);
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>');
    expect(html).not.toContain('rel="canonical"');
  });
});

test.describe('comparison without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('is added to and taken from with plain links', async ({ page }) => {
    await page.goto(`/c/${PRODUCT.category}`);
    await page.getByRole('link', { name: named('Compare', PRODUCT.sku) }).click();
    await main(page).getByRole('link', { name: 'Cabinet and furniture hardware' }).click();
    await page.getByRole('link', { name: named('Compare', 'DEMO-CF-2003-300') }).click();
    await expect(page).toHaveURL(compareAddress([PRODUCT.slug, 'ball-bearing-drawer-slide']));
    await expect(page.getByTestId('comparison').locator('thead th')).toHaveCount(3);
    await page.getByRole('link', { name: named('Remove', PRODUCT.sku) }).click();
    await expect(page).toHaveURL(compareAddress(['ball-bearing-drawer-slide']));
    await expect(page.getByTestId('comparison').locator('thead th')).toHaveCount(2);
  });
});

// --- Brands ----------------------------------------------------------------------------------

test.describe('brand pages', () => {
  test('list a brand’s products, narrowed by category and then by its specifications', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/brands');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Brands');
    await expect(main(page)).toContainText('Brands marked "Demo" are samples');
    await expectPageIsSound(page);

    await main(page)
      .getByRole('link', { name: /Northfield/ })
      .click();
    await expect(page).toHaveURL(/\/brands\/northfield-demo$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Northfield (demo brand)');
    await expect(main(page)).toContainText(
      'A sample brand: its name and its products are made up.',
    );

    const { products } = await read<{ products: { total: number } }>(
      page.request,
      '/brands/northfield-demo',
    );
    await expect(cards(page)).toHaveCount(products.total);
    for (const card of await cards(page).all()) {
      await expect(card).toContainText('Northfield (demo brand)');
      await expect(card).toContainText('demo price');
    }
    await expectPageIsSound(page);
    await screenshot(page, 'brand');

    // A category, then a specification of that category.
    await openPage(page, `/brands/northfield-demo?category=${PRODUCT.category}`);
    await expect(page.getByTestId('listing-summary')).toContainText('with these filters');
    for (const card of await cards(page).all()) {
      await expect(card).toContainText('Fasteners and fixings');
    }
    await openPage(
      page,
      `/brands/northfield-demo?category=${PRODUCT.category}&attr=thread_size%3AM8&sort=price_desc`,
    );
    await expect(cards(page).first()).toContainText('Code DEMO-FF-');
    await main(page)
      .getByRole('link', { name: /Category: Fasteners and fixings/ })
      .click();
    await expect(page).toHaveURL(/\/brands\/northfield-demo\?sort=price_desc$/);
    await expect(cards(page)).toHaveCount(products.total);

    // Filters that leave nothing, and a page that is not there.
    await openPage(page, '/brands/northfield-demo?category=kitchen-organisers');
    await expect(
      page.getByRole('heading', { name: 'No products match these filters' }),
    ).toBeVisible();
    await main(page).getByRole('link', { name: 'Clear filters' }).click();
    await expect(cards(page)).toHaveCount(products.total);
    await openPage(page, '/brands/northfield-demo?page=9');
    await expect(
      page.getByRole('heading', { name: 'There is no page 9 of this list' }),
    ).toBeVisible();
    await main(page).getByRole('link', { name: 'Go to the first page' }).click();
    await expect(page).toHaveURL(/\/brands\/northfield-demo$/);
    expect(problems).toEqual([]);
  });

  test('a brand has a page only while the public can see a product of it', async ({ page }) => {
    test.slow();
    const shop = await openShop();
    try {
      // A product without a brand names none; one with a brand links to its page.
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(main(page).locator('a[href^="/brands/"]')).toHaveCount(0);
      const brand = await giveBrand(shop);
      await openPage(page, `/p/${shop.product.slug}`);
      await main(page).getByRole('link', { name: brand.name }).first().click();
      await expect(page).toHaveURL(new RegExp(`/brands/${brand.slug}$`));
      await expect(cards(page)).toHaveCount(1);
      await expect(cards(page)).toContainText(shop.product.title);

      await closeShop(shop);
      for (const path of [`/brands/${brand.slug}`, '/brands/no-such-brand']) {
        const response = await openPage(page, path);
        expect(response?.status(), path).toBe(404);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
      }
      await openPage(page, '/brands');
      await expect(main(page)).not.toContainText(brand.name);
    } finally {
      await closeShop(shop);
    }
  });
});

// --- Collections -----------------------------------------------------------------------------

const PUT_UP_SHELVES = 'put-up-shelves-demo';

test.describe('collections', () => {
  test('show what staff put together, in the order staff gave it, and say who chose', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/');
    const byJob = page.getByRole('region', { name: 'Shop by job' });
    await expect(byJob.getByRole('link', { name: 'Put up shelves' })).toBeVisible();
    await byJob.getByRole('link', { name: 'All collections' }).click();
    await expect(page).toHaveURL(/\/collections$/);
    await expect(main(page)).toContainText(
      'Those marked "Demo" are samples made of demo products.',
    );
    await expectPageIsSound(page);

    await main(page).getByRole('link', { name: 'Put up shelves' }).click();
    await expect(page).toHaveURL(new RegExp(`/collections/${PUT_UP_SHELVES}$`));
    await expect(page.getByTestId('chosen-by')).toHaveText(
      'The store’s staff chose the products shown here.',
    );
    const inOrder = async (query = '') => {
      const { products } = await read<{ products: { items: { slug: string; sku: string }[] } }>(
        page.request,
        `/collections/${PUT_UP_SHELVES}${query}`,
      );
      return products.items;
    };
    const chosen = await inOrder();
    expect(chosen.map((item) => item.slug)).toEqual([
      'shelf-bracket-200x250mm',
      'floating-wall-shelf',
      'hook-rail-5-hooks-450mm',
      'wall-plug-with-screw-6x35mm',
      'pan-head-self-tapping-screw-4-2mm',
    ]);
    await expect(cards(page)).toHaveCount(chosen.length);
    await expect(cards(page)).toContainText(chosen.map((item) => `Code ${item.sku}`));
    await expectPageIsSound(page);
    await screenshot(page, 'collection');

    // Another order, asked for with the page's own control.
    const cheapest = await inOrder('?sort=price_asc');
    expect(cheapest).not.toEqual(chosen);
    const order = main(page).getByRole('combobox', { name: 'Order' });
    await expect(order.getByRole('option').first()).toHaveText('Collection order');
    await order.selectOption({ label: 'Price, low to high' });
    await main(page).getByRole('button', { name: 'Sort' }).click();
    await expect(page).toHaveURL(/\?sort=price_asc$/);
    await expect(cards(page)).toContainText(cheapest.map((item) => `Code ${item.sku}`));
    expect(problems).toEqual([]);
  });

  test('catalogue staff put one together, only an administrator shows and hides it', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const title = `Zzq collection ${tag()}`;
    const shop = await openShop();
    let id: string | undefined;
    try {
      // Catalogue staff: made as sample data, it starts hidden.
      await signInAsDemo(page, DEMO.catalogue);
      await openPage(page, '/admin/collections');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Collections');
      await page.getByRole('button', { name: 'Add collection' }).click();
      await expect(page.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
      await page.getByLabel('Title').fill(title);
      await page.getByLabel('Summary').fill('Made by a browser test and hidden when it ends.');
      await page.getByLabel('Position').fill('999');
      await page.getByLabel('This is sample data').check();
      await page.getByRole('button', { name: 'Add collection' }).click();
      await expect(page).toHaveURL(/\/admin\/collections\/[0-9a-f-]{36}\?notice=created$/);
      const path = new URL(page.url()).pathname;
      id = path.split('/').at(-1) ?? '';
      await expect(main(page)).toContainText('It is hidden. Add its products below');
      const { slug } = await read<{ slug: string }>(page.request, `/admin/collections/${id}`);
      const address = `/collections/${slug}`;
      expect((await page.request.get(address)).status()).toBe(404);

      // Products by code, with what is refused said beside the box.
      const add = async (code: string) => {
        await page.getByLabel('Product code').fill(code);
        await page.getByRole('button', { name: 'Add product' }).click();
      };
      await add('DEMO-ZZ-0000');
      await expect(main(page)).toContainText('There is no product with this code.');
      await add('demo-ff-5001-p200');
      await expect(main(page)).toContainText('The product has been added at the end.');
      await add(PRODUCT.sku);
      await expect(main(page)).toContainText('This product is already in the collection.');
      await add('DEMO-SS-7001');
      await expect(main(page)).toContainText('2 of at most 60 products');
      await add(shop.product.sku);
      await expect(main(page)).toContainText('3 of at most 60 products');
      const rows = main(page).getByRole('table').getByRole('row');
      await expect(rows).toHaveCount(4);
      await expect(rows.nth(3)).toContainText('Demo product');

      // The order.
      await page.getByRole('button', { name: named('Move up', shop.product.title) }).click();
      await expect(main(page)).toContainText(`${shop.product.title} is now number 2.`);
      await expect(rows.nth(2)).toContainText(shop.product.sku);
      await page.getByRole('button', { name: /^Move down ?: Hex bolt/ }).click();
      await expect(rows.nth(1)).toContainText(shop.product.sku);

      // Showing it is not theirs: there is no form, and a forged one is refused.
      await expect(main(page)).toContainText(
        'Only an administrator can show or hide a collection.',
      );
      const forged = await postForm(page, path, {
        _intent: 'visibility',
        status: 'shown',
        reason: 'Trying it as catalogue staff',
      });
      expect(forged.status).toBe(403);
      expect((await page.request.get(address)).status()).toBe(404);
      await expectPageIsSound(page);
      await screenshot(page, 'staff-collection');

      // The administrator shows it, and has to say why.
      await signInAsDemo(page, DEMO.admin);
      await openPage(page, path);
      await page.getByRole('button', { name: 'Show this collection' }).click();
      await expect(page.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
      await page.getByLabel('Reason').fill('Agreed for a browser test');
      await page.getByRole('button', { name: 'Show this collection' }).click();
      await expect(main(page)).toContainText('The collection is now shown.');
      await expect(main(page)).toContainText('with 3 products that the public can see');

      await openPage(page, address);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(cards(page)).toHaveCount(3);
      await expect(cards(page)).toContainText([shop.product.sku, PRODUCT.sku, 'DEMO-SS-7001']);

      // A product that leaves the store stays in the collection and is not shown.
      await closeShop(shop);
      await openPage(page, address);
      await expect(cards(page)).toHaveCount(2);
      await expect(cards(page)).toContainText([PRODUCT.sku, 'DEMO-SS-7001']);
      expect(await page.content()).not.toContain(shop.product.title);
      await openPage(page, path);
      await expect(rows.nth(1)).toContainText('Not shown');
      await expect(main(page)).toContainText('with 2 products that the public can see');
      await page.getByRole('button', { name: named('Remove', shop.product.title) }).click();
      await expect(main(page)).toContainText('The product has been taken out of the collection.');
      await expect(rows).toHaveCount(3);

      // Hidden again, it is gone from the store.
      await page.getByLabel('Reason').fill('End of the browser test');
      await page.getByRole('button', { name: 'Hide this collection' }).click();
      await expect(main(page)).toContainText('The collection is now hidden.');
      const hidden = await openPage(page, address);
      expect(hidden?.status()).toBe(404);
      await openPage(page, '/collections');
      await expect(main(page)).not.toContainText(title);
      const unexpected = expected(problems).filter((problem) => !problem.includes('status of 404'));
      expect(unexpected).toEqual([]);
    } finally {
      if (id !== undefined && id !== '') await setCollectionStatus(id, 'hidden');
      await closeShop(shop);
    }
  });

  test('an order that changed meanwhile is refused and not overwritten', async ({ page }) => {
    const made = await makeCollection(`Zzq order ${tag()}`, ['DEMO-SS-7001', PRODUCT.sku]);
    await signInAsDemo(page, DEMO.catalogue);
    await openPage(page, `/admin/collections/${made.id}`);
    // Somebody else adds a product while this page is open.
    await asAccount(DEMO.catalogue.email, DEMO_PASSWORD, async (context) => {
      const added = await apiSend(context, 'POST', `/admin/collections/${made.id}/products`, {
        sku: 'DEMO-BA-6001',
      });
      expect(added.status()).toBe(200);
    });
    await page.getByRole('button', { name: /^Move up ?: Hex bolt/ }).click();
    await expect(main(page)).toContainText('The products of this collection have changed.');
    // The page has been read again and shows all three.
    await expect(main(page)).toContainText('3 of at most 60 products');
  });

  test('a long collection comes a page at a time', async ({ page }) => {
    test.slow();
    const codes = await sampleCodes(page.request, 26);
    let made: MadeCollection | undefined;
    try {
      made = await makeCollection(`Zzq long ${tag()}`, codes);
      await setCollectionStatus(made.id, 'shown');
      await openPage(page, `/collections/${made.slug}`);
      await expect(page.getByTestId('listing-summary')).toHaveText(
        'Showing 1 to 24 of 26 products',
      );
      await page
        .getByRole('navigation', { name: 'Products: pages' })
        .getByRole('link', { name: 'Next' })
        .click();
      await expect(page).toHaveURL(new RegExp(`/collections/${made.slug}\\?page=2$`));
      await expect(cards(page)).toContainText(codes.slice(24));
      await openPage(page, `/collections/${made.slug}?page=3`);
      await expect(
        page.getByRole('heading', { name: 'There is no page 3 of this list' }),
      ).toBeVisible();
    } finally {
      if (made !== undefined) await setCollectionStatus(made.id, 'hidden');
    }
  });

  test('the staff pages open to catalogue staff and administrators, and to nobody else', async ({
    page,
  }) => {
    test.slow();
    const { items } = await asAccount(DEMO.admin.email, DEMO_PASSWORD, (context) =>
      read<{ items: { id: string; slug: string }[] }>(context, '/admin/collections'),
    );
    const id = items.find((item) => item.slug === PUT_UP_SHELVES)?.id ?? '';
    const paths = ['/admin/collections', `/admin/collections/${id}`];
    for (const role of ['catalogue', 'admin'] as const) {
      await signInAsDemo(page, DEMO[role]);
      for (const path of paths) expect((await openPage(page, path))?.status(), path).toBe(200);
    }
    for (const role of ['sales', 'inventory', 'orders', 'support'] as const) {
      await signInAsDemo(page, DEMO[role]);
      for (const path of paths) {
        expect((await openPage(page, path))?.status(), `${role} ${path}`).toBe(403);
      }
      expect((await page.request.get('/api/v1/admin/collections')).status(), role).toBe(403);
    }
    await page.context().clearCookies();
    await createSignedInAccount(page);
    for (const path of paths) expect((await openPage(page, path))?.status(), path).toBe(403);

    await signInAsDemo(page, DEMO.catalogue);
    for (const path of ['/admin/collections/not-an-id', '/collections/no-such-collection']) {
      expect((await openPage(page, path))?.status(), path).toBe(404);
    }
  });
});

// --- Search ----------------------------------------------------------------------------------

test.describe('order of search results', () => {
  test('a product code finds its product first, with its hyphens, with spaces or without either', async ({
    page,
  }) => {
    for (const typed of ['DEMO-FF-5001', 'demo ff 5001', 'demoff5001', 'DEMOFF5001']) {
      await openPage(page, `/search?q=${encodeURIComponent(typed)}`);
      await expect(cards(page).first(), typed).toContainText(`Code ${PRODUCT.sku}`);
    }
    // The code of a larger pack leads to its product as well.
    await openPage(page, '/search?q=demoff5001p200');
    await expect(cards(page).first()).toContainText('Hex bolt M8');
  });

  test('a product whose name says it comes before one that only mentions it', async ({ page }) => {
    await openPage(page, '/search?q=steel');
    const titles = (await cards(page).getByRole('heading').allInnerTexts()).map((title) =>
      /steel/i.test(title),
    );
    const named = titles.filter(Boolean).length;
    // Both kinds are there, or the order proves nothing.
    expect(named).toBeGreaterThan(1);
    expect(titles.length).toBeGreaterThan(named);
    expect(titles).toEqual([
      ...Array.from({ length: named }, () => true),
      ...Array.from({ length: titles.length - named }, () => false),
    ]);

    // The words as they stand in a name come before the same words apart.
    await openPage(page, '/search?q=drawer+slide');
    await expect(cards(page).first()).toContainText('Ball-bearing drawer slide');
    await openPage(page, '/search?q=hex+nut');
    await expect(cards(page).first()).toContainText('Hex nut, zinc plated');
    await expect(main(page)).not.toContainText(/popular|recommended/i);
  });
});
