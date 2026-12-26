import { randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiSend, asAccount, createSignedInAccount, signInAsDemo, siteOrigin } from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  openPage,
  PRODUCT,
  screenshot,
  watchForProblems,
} from './support.js';

// The catalogue as staff manage it: a product's way from draft to the store and out again,
// what is refused, pictures, the import from a file, categories and brands.
//
// The store's own tests run beside these and count on a catalogue of demo products. So what
// is made here looks like one for the moment it is public: marked as sample data, with a
// code that starts DEMO-, filed under a launch category, and with a title no search of the
// other tests looks for. Nothing made here stays in the store.

const CATEGORY = 'Storage and shelving';

// These tests are long: each opens several long staff pages, takes pictures of them and runs
// the accessibility rules on them. They run one after another in one worker, in place of
// four at once beside the store's own tests, which they would starve of the processor.
test.describe.configure({ mode: 'default' });

/** A few letters and digits that no other test, and no earlier run, has used. */
function tag(): string {
  return randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
}

/** A small picture a browser can show: one colour, in PNG. The colour differs every time. */
function pngFile(width = 48, height = 36): Buffer {
  const chunk = (type: string, body: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(typed));
    return Buffer.concat([length, typed, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits a channel, red-green-blue
  const colour = randomUUID().replaceAll('-', '');
  const pixel = [0, 2, 4].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
  const row = Buffer.from([0, ...Array.from({ length: width }, () => pixel).flat()]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Does something through the API as the demo catalogue staff, in a browser of their own. */
function asCatalogueStaff<T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> {
  return asAccount(DEMO.catalogue.email, DEMO_PASSWORD, work);
}

async function sent<T>(
  context: APIRequestContext,
  method: 'POST' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await apiSend(context, method, path, data);
  if (response.status() !== 200) {
    throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

interface MadeProduct {
  id: string;
  slug: string;
  title: string;
  sku: string;
}

/**
 * A product made through the API: a draft with everything it needs to be published, unless
 * `complete` is false, in which case it is a bare draft.
 */
async function makeProduct(options: { complete?: boolean } = {}): Promise<MadeProduct> {
  const id = tag();
  const title = `Zzq crate ${id}`;
  const sku = `DEMO-E2E-${id}`;
  return asCatalogueStaff(async (context) => {
    const categories = await context.get(`${siteOrigin()}/api/v1/admin/categories`);
    const { items } = (await categories.json()) as { items: { id: string; name: string }[] };
    const categoryId = items.find((category) => category.name === CATEGORY)?.id;
    if (categoryId === undefined) throw new Error(`No category "${CATEGORY}"`);

    const product = await sent<{ id: string; slug: string }>(
      context,
      'POST',
      '/admin/catalogue/products',
      { title, categoryId, demo: true },
    );
    if (options.complete !== false) {
      const address = `${siteOrigin()}/api/v1/admin/catalogue/products/${product.id}`;
      const response = await context.fetch(address, {
        method: 'PATCH',
        headers: await changeHeaders(context),
        data: {
          title,
          categoryId,
          demo: true,
          description: 'A made-up crate that exists only while a browser test runs.',
          attributes: { material: 'Plastic' },
        },
      });
      expect(response.status(), 'complete the draft').toBe(200);
      await sent(context, 'POST', `/admin/catalogue/products/${product.id}/variants`, {
        sku,
        packQuantity: 1,
        packUnit: 'piece',
        priceMinor: 49_950,
      });
    }
    return { id: product.id, slug: product.slug, title, sku };
  });
}

/** The headers of a request that changes something, for the one method `apiSend` lacks. */
async function changeHeaders(context: APIRequestContext): Promise<Record<string, string>> {
  const origin = siteOrigin();
  const issued = await context.get(`${origin}/api/v1/auth/csrf`);
  const { csrfToken } = (await issued.json()) as { csrfToken: string };
  return { Origin: origin, 'X-CSRF-Token': csrfToken };
}

function transition(id: string, step: string, note?: string): Promise<unknown> {
  return asCatalogueStaff((context) =>
    sent(context, 'POST', `/admin/catalogue/products/${id}/transition`, {
      transition: step,
      ...(note === undefined ? {} : { note }),
    }),
  );
}

/** Takes a product out of the store if it is in it. For the end of a test, pass or fail. */
async function takeOut(id: string): Promise<void> {
  await asCatalogueStaff(async (context) => {
    await apiSend(context, 'POST', `/admin/catalogue/products/${id}/transition`, {
      transition: 'unpublish',
      note: 'End of the browser test',
    });
  });
}

const publication = (page: Page) => page.getByRole('region', { name: 'Publication' });
const details = (page: Page) => page.getByRole('region', { name: 'Details' });
const sizes = (page: Page) => page.getByRole('region', { name: 'Sizes and packs', exact: true });
const pictures = (page: Page) => page.getByRole('region', { name: 'Pictures' });

async function expectPageIsSound(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
}

test.describe('a product, from draft to the store and out again', () => {
  test('is drafted, completed, reviewed, published and taken out by catalogue staff', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const id = tag();
    const title = `Zzq crate ${id}`;
    const sku = `DEMO-E2E-${id}`;
    const address = `/p/zzq-crate-${id.toLowerCase()}`;
    await signInAsDemo(page, DEMO.catalogue);

    // A draft: a title, a category, and the "sample data" mark.
    await openPage(page, '/admin/catalogue');
    await page.getByRole('main').getByRole('link', { name: 'New product' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('New product');
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Category').selectOption({ label: CATEGORY });
    await page.getByLabel('This is sample data').check();
    await page.getByRole('button', { name: 'Create draft' }).click();

    await expect(page).toHaveURL(/\/admin\/catalogue\/[0-9a-f-]{36}\?notice=created$/);
    const productUrl = new URL(page.url()).pathname;
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByRole('status')).toContainText('The draft has been created');
    await expect(publication(page)).toContainText('Draft');
    await expect(publication(page)).toContainText('It cannot be published as it stands');
    await expect(publication(page)).toContainText('It needs a description of at least 20');
    await expect(publication(page)).toContainText('at least one variant that is on sale');
    await expect(details(page)).toContainText(address);
    await expectPageIsSound(page);
    await screenshot(page, 'staff-product-draft');

    // The public sees nothing of a draft.
    expect((await page.request.get(address)).status()).toBe(404);

    // Its details and the specifications its category asks for.
    await details(page).getByLabel('Description').fill('A made-up crate for a browser test.');
    await details(page).getByLabel('Material').selectOption('Plastic');
    await details(page).getByLabel('Size').fill('400 × 300 mm');
    await details(page).getByRole('button', { name: 'Save details' }).click();
    await expect(details(page).getByRole('status')).toContainText('The details have been saved');
    await expect(details(page).getByLabel('Material')).toHaveValue('Plastic');
    await expect(publication(page)).not.toContainText('It needs a description');

    // A size with its code and price.
    await sizes(page).getByRole('link', { name: 'Add a size or pack' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Add a size or pack');
    await page.getByLabel('Product code').fill(sku.toLowerCase());
    await page.getByLabel('Price of one pack, in rupees').fill('499.50');
    await expectPageIsSound(page);
    await page.getByRole('button', { name: 'Add size' }).click();

    await expect(page).toHaveURL(new RegExp(`${productUrl}\\?notice=size-added$`));
    await expect(sizes(page).getByRole('status')).toContainText('The size has been added');
    const row = sizes(page).getByRole('row').filter({ hasText: sku });
    await expect(row).toContainText('₹499.50');
    await expect(row).toContainText('On sale');
    await expect(publication(page)).not.toContainText('It cannot be published');

    // Review, then publication.
    await publication(page).getByRole('button', { name: 'Send for review' }).click();
    await expect(publication(page).getByRole('status')).toContainText('sent for review');
    await expect(publication(page)).toContainText('In review');
    expect((await page.request.get(address)).status()).toBe(404);

    await publication(page).getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(publication(page).getByRole('status')).toContainText('published');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);

    try {
      // In the store, with the label every sample product carries.
      await publication(page).getByRole('link', { name: 'See it in the store' }).click();
      await expect(page).toHaveURL(new RegExp(`${address}$`));
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(main.getByText('Demo product')).toBeVisible();
      await expect(main).toContainText('₹499.50');
      await expect(main).toContainText(sku);
      await expect(main).toContainText('Plastic');
      const found = await page.request.get(`/api/v1/search?q=${sku}`);
      expect(((await found.json()) as { products: { total: number } }).products.total).toBe(1);

      // Out of the store again, which needs a reason.
      await openPage(page, productUrl);
      // Once it has been in the store it is kept: there is nothing to delete it with.
      await expect(page.getByRole('region', { name: 'Delete this product' })).toHaveCount(0);
      await publication(page).getByRole('button', { name: 'Take out of the store' }).click();
      await expect(publication(page)).toContainText('Say why, in at least 5 characters');
      await expect(publication(page).getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
      expect((await page.request.get(address)).status()).toBe(200);

      await publication(page).getByLabel('Reason').fill('The browser test is over');
      await publication(page).getByRole('button', { name: 'Take out of the store' }).click();
      await expect(publication(page).getByRole('status')).toContainText('taken out of the store');
      await expect(publication(page)).toContainText('Unpublished');
      await expect(publication(page).getByRole('button', { name: 'Publish again' })).toBeVisible();
    } finally {
      await takeOut(productUrl.split('/').at(-1) ?? '');
    }

    expect((await page.request.get(address)).status()).toBe(404);
    const gone = await page.request.get(`/api/v1/search?q=${sku}`);
    expect(((await gone.json()) as { products: { total: number } }).products.total).toBe(0);
    expect(problems).toEqual([]);
  });

  test('is listed for staff in every state, and found by title or code', async ({ page }) => {
    const product = await makeProduct();
    await signInAsDemo(page, DEMO.catalogue);

    await openPage(page, '/admin/catalogue');
    await page.getByLabel('Find by title or product code').fill(product.sku);
    await page.getByRole('button', { name: 'Find' }).click();
    await expect(page).toHaveURL(new RegExp(`q=${product.sku}`));

    // Since Phase 10 every staff list words its caption the same way: the count, then what
    // narrows it.
    const table = page.getByRole('region', { name: /^1 product: matching/ });
    const row = table.getByRole('row').filter({ hasText: product.title });
    await expect(row).toContainText('Draft');
    await expect(row).toContainText('Demo');
    await expect(row).toContainText(product.sku);

    // The filter keeps the search, and a state the product is not in leaves the list empty.
    await page
      .getByRole('navigation', { name: 'Filter by state' })
      .getByRole('link', { name: 'Published', exact: true })
      .click();
    await expect(page).toHaveURL(/state=published/);
    await expect(page.getByRole('main')).toContainText('No product matches');

    await page
      .getByRole('navigation', { name: 'Filter by state' })
      .getByRole('link', { name: 'Draft', exact: true })
      .click();
    await page.getByRole('link', { name: product.title }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.title);
  });
});

test.describe('what the catalogue refuses', () => {
  test('a product that is incomplete cannot be published, and a draft can be deleted', async ({
    page,
  }) => {
    test.slow();
    const product = await makeProduct({ complete: false });
    await signInAsDemo(page, DEMO.catalogue);
    await openPage(page, `/admin/catalogue/${product.id}`);

    await publication(page).getByRole('button', { name: 'Send for review' }).click();
    await expect(publication(page)).toContainText('In review');
    await publication(page).getByRole('button', { name: 'Publish', exact: true }).click();

    await expect(publication(page).getByRole('alert')).toContainText(
      'This product cannot be published yet',
    );
    await expect(publication(page)).toContainText('In review');
    expect((await page.request.get(`/p/${product.slug}`)).status()).toBe(404);

    // Back to a draft, with the reason.
    await publication(page).getByLabel('Reason').fill('It has no size and no description');
    await publication(page).getByRole('button', { name: 'Send back to draft' }).click();
    await expect(publication(page).getByRole('status')).toContainText('a draft again');

    // Deleting asks to be confirmed.
    const removal = page.getByRole('region', { name: 'Delete this product' });
    await removal.getByRole('button', { name: 'Delete product' }).click();
    await expect(removal).toContainText('Tick the box to confirm');
    await removal.getByLabel('Yes, delete this product').check();
    await removal.getByRole('button', { name: 'Delete product' }).click();

    await expect(page).toHaveURL(/\/admin\/catalogue\?notice=deleted$/);
    await expect(page.getByRole('status')).toContainText('The product has been deleted');
    expect((await page.request.get(`/admin/catalogue/${product.id}`)).status()).toBe(404);
  });

  test('a title, a code, a price or a specification that cannot be right, beside its field', async ({
    page,
  }) => {
    test.slow();
    const product = await makeProduct({ complete: false });
    await signInAsDemo(page, DEMO.catalogue);

    // A title that is too short, checked before anything is sent.
    await openPage(page, '/admin/catalogue/new');
    await page.getByLabel('Title').fill('ab');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/admin\/catalogue\/new$/);

    // A code another item has, and a price that is not an amount.
    await openPage(page, `/admin/catalogue/${product.id}/variants/new`);
    await page.getByLabel('Product code').fill(PRODUCT.sku);
    await page.getByLabel('Price of one pack, in rupees').fill('Rs 240');
    await page.getByRole('button', { name: 'Add size' }).click();
    await expect(page.getByRole('main')).toContainText(
      'Enter an amount in rupees, such as 240 or 240.50, with no symbol',
    );

    await page.getByLabel('Price of one pack, in rupees').fill('240');
    await page.getByRole('button', { name: 'Add size' }).click();
    const refused = page.getByRole('alert').filter({ hasText: 'Product code' });
    await expect(refused).toContainText('Another item already has this code');
    await expect(page.getByLabel('Product code')).toHaveValue(PRODUCT.sku);
    await expect(page.getByLabel('Price of one pack, in rupees')).toHaveValue('240');

    // A quantity price must be lower than the price of one pack.
    await page.getByLabel('Product code').fill(product.sku);
    await page.getByRole('button', { name: 'Add size' }).click();
    await sizes(page).getByRole('link', { name: product.sku }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.sku);

    const tiers = page.getByRole('region', { name: 'Prices for larger quantities' });
    await tiers.getByLabel('From this many packs').fill('5');
    await tiers.getByLabel('Price of one pack, in rupees').fill('240');
    await tiers.getByRole('button', { name: 'Add quantity price' }).click();
    await expect(tiers.getByRole('alert')).toContainText(
      'A quantity price must be lower than the price of one pack',
    );

    await tiers.getByLabel('Price of one pack, in rupees').fill('220');
    await tiers.getByRole('button', { name: 'Add quantity price' }).click();
    await expect(tiers.getByRole('status')).toContainText('The quantity price has been added');
    await expect(tiers.getByRole('row').filter({ hasText: '5 or more' })).toContainText('₹220');
    await expectPageIsSound(page);
    await screenshot(page, 'staff-size');

    // The size itself: a pack of none is refused, a pack of ten is saved.
    const size = page.getByRole('region', { name: 'This size or pack' });
    await size.getByLabel('A pack holds').fill('0');
    await size.getByRole('button', { name: 'Save size' }).click();
    await expect(size.getByLabel('A pack holds')).toHaveAttribute('aria-invalid', 'true');
    await size.getByLabel('A pack holds').fill('10');
    await size.getByRole('button', { name: 'Save size' }).click();
    await expect(size.getByRole('status')).toContainText('The size has been saved');
    await expect(page.getByRole('main')).toContainText('pack of 10');

    await tiers.getByRole('button', { name: /^Remove/ }).click();
    await expect(tiers.getByRole('status')).toContainText('The quantity price has been removed');
  });
});

test.describe('pictures', () => {
  test('that are not the store’s own are marked wherever they are shown', async ({ page }) => {
    test.slow();
    const product = await makeProduct();
    await transition(product.id, 'submit');
    await transition(product.id, 'publish');
    try {
      await signInAsDemo(page, DEMO.catalogue);
      await openPage(page, `/admin/catalogue/${product.id}`);
      const section = pictures(page);
      await section.getByLabel('Picture file').setInputFiles({
        name: 'crate.png',
        mimeType: 'image/png',
        buffer: pngFile(),
      });
      await section.getByLabel('What the picture shows').fill('A grey plastic crate');
      await section.getByLabel('Where the picture comes from').fill('Drawn for this test');
      await section.getByLabel('Right to use it').selectOption('stand_in');
      await section.getByRole('button', { name: 'Add picture' }).click();
      await expect(section.getByRole('status')).toContainText('The picture has been added');
      await section.getByRole('button', { name: /^Approve/ }).click();
      await expect(section.getByRole('status')).toContainText('The picture has been approved');

      for (const path of [`/p/${product.slug}`, `/search?q=${product.sku}`]) {
        await openPage(page, path);
        await expect(
          page.getByRole('main').getByText('Sample picture', { exact: true }).first(),
        ).toBeVisible();
        await expectPageIsSound(page);
      }
    } finally {
      await takeOut(product.id);
    }
  });

  test('are checked, wait for approval, appear in the store and can be removed', async ({
    page,
  }) => {
    test.slow();
    const product = await makeProduct();
    await transition(product.id, 'submit');
    await transition(product.id, 'publish');

    try {
      await signInAsDemo(page, DEMO.catalogue);
      await openPage(page, `/admin/catalogue/${product.id}`);
      const section = pictures(page);
      await expect(section).toContainText('This product has no pictures');
      const words = async (): Promise<void> => {
        await section.getByLabel('What the picture shows').fill('A grey plastic crate');
        await section.getByLabel('Where the picture comes from').fill('Drawn for this test');
      };

      // A file that is not a picture, whatever its name says.
      await words();
      await section.getByLabel('Picture file').setInputFiles({
        name: 'crate.png',
        mimeType: 'image/png',
        buffer: Buffer.from('this is text, not a picture'),
      });
      await section.getByRole('button', { name: 'Add picture' }).click();
      await expect(section.getByRole('alert')).toContainText('Picture file');
      await expect(section).toContainText('This product has no pictures');

      // A kind of file the store does not take is stopped before it is sent.
      await section.getByLabel('Picture file').setInputFiles({
        name: 'crate.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      });
      await section.getByRole('button', { name: 'Add picture' }).click();
      await expect(section).toContainText(
        'Choose a file whose name ends in .png, .jpg, .jpeg, .webp',
      );

      // A real one.
      await section.getByLabel('Picture file').setInputFiles({
        name: 'crate.png',
        mimeType: 'image/png',
        buffer: pngFile(),
      });
      await section.getByRole('button', { name: 'Add picture' }).click();
      await expect(section.getByRole('status')).toContainText('The picture has been added');
      await expect(section).toContainText('Waiting for approval');
      await expect(section).toContainText('48 × 36 pixels');
      const preview = section.getByRole('img', { name: 'A grey plastic crate' });
      await expect(preview).toBeVisible();
      // Staff see it before it is approved: the file comes through the staff route.
      await expect
        .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBe(48);
      // The form is empty again, ready for the next picture.
      await expect(section.getByLabel('What the picture shows')).toHaveValue('');

      // Until it is approved the store shows the category's drawing.
      const before = await (await page.request.get(`/p/${product.slug}`)).text();
      expect(before).not.toContain('A grey plastic crate');
      expect(before).toContain('A drawing for the category');

      await section.getByRole('button', { name: /^Approve/ }).click();
      await expect(section.getByRole('status')).toContainText('The picture has been approved');
      await expect(section.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'staff-product-published');

      await openPage(page, `/p/${product.slug}`);
      const shown = page.getByRole('main').getByRole('img', { name: 'A grey plastic crate' });
      await expect(shown).toBeVisible();
      expect(
        await shown.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth),
      ).toBe(48);
      await expect(page.getByRole('main')).not.toContainText('A drawing for the category');
      await expectPageIsSound(page);

      // The card shows it too, in place of the drawing.
      await openPage(page, `/search?q=${product.sku}`);
      const photograph = page.getByRole('main').getByRole('article').locator('img').first();
      await expect(photograph).toBeVisible();
      await expect
        .poll(() => photograph.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBe(48);
      await expect(page.getByRole('main')).not.toContainText('Sample picture');
      await expectPageIsSound(page);

      await openPage(page, `/admin/catalogue/${product.id}`);
      await pictures(page)
        .getByRole('button', { name: /^Remove/ })
        .click();
      await expect(pictures(page).getByRole('status')).toContainText(
        'The picture has been removed',
      );
      await expect(pictures(page)).toContainText('This product has no pictures');
    } finally {
      await takeOut(product.id);
    }
  });
});

test.describe('importing products from a file', () => {
  test('checks the file, reports the rejected rows and creates only drafts', async ({ page }) => {
    test.slow();
    const problems = watchForProblems(page);
    const id = tag();
    const title = `Zzq bin ${id}`;
    const csv = [
      'product_title,category,sku,variant_name,pack_quantity,pack_unit,price,demo,attr:material',
      `${title},storage-shelving,DEMO-E2E-${id}-S,Small,1,piece,120,yes,Plastic`,
      `${title},storage-shelving,DEMO-E2E-${id}-L,Large,1,piece,180.50,yes,Plastic`,
      `Zzq copy ${id},storage-shelving,${PRODUCT.sku},,1,piece,90,yes,Plastic`,
      `Zzq priceless ${id},storage-shelving,DEMO-E2E-${id}-X,,1,piece,free,yes,Plastic`,
    ].join('\n');
    await signInAsDemo(page, DEMO.catalogue);

    await openPage(page, '/admin/catalogue/import');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Import products');
    const check = page.getByRole('region', { name: 'Check a file' });

    // Not a CSV file: stopped before it is sent.
    await check.getByLabel('CSV file').setInputFiles({
      name: 'products.xlsx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('not a spreadsheet either'),
    });
    await check.getByRole('button', { name: 'Check the file' }).click();
    await expect(check).toContainText('Choose a file whose name ends in .csv');

    // A file without the columns an import needs is refused whole.
    await check.getByLabel('CSV file').setInputFiles({
      name: 'products.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('product_title,price\nZzq,10\n'),
    });
    await check.getByRole('button', { name: 'Check the file' }).click();
    await expect(check.getByRole('alert')).toContainText('The heading row has no column');

    await check.getByLabel('CSV file').setInputFiles({
      name: `bins-${id}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    });
    await check.getByRole('button', { name: 'Check the file' }).click();

    // The preview: nothing exists yet.
    await expect(page).toHaveURL(/\/admin\/catalogue\/import\/[0-9a-f-]{36}$/);
    const jobUrl = new URL(page.url()).pathname;
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`bins-${id}.csv`);
    const result = page.getByRole('region', { name: 'Result of the check' });
    await expect(result).toContainText('2 rows were rejected');
    await expect(result.getByText('Ready to import').locator('xpath=..')).toContainText('2');
    const rows = page.getByRole('region', { name: /^4 rows/ });
    await expect(rows.getByRole('row').filter({ hasText: PRODUCT.sku })).toContainText(
      'is already in the catalogue',
    );
    await expect(rows.getByRole('row').filter({ hasText: `DEMO-E2E-${id}-X` })).toContainText(
      'Rejected',
    );
    await expect(rows.getByRole('row').filter({ hasText: `DEMO-E2E-${id}-S` })).toContainText(
      'Ready to import',
    );
    await expectPageIsSound(page);
    await screenshot(page, 'staff-import-preview');

    await page
      .getByRole('navigation', { name: 'Filter rows by result' })
      .getByRole('link', { name: 'Rejected' })
      .click();
    await expect(page.getByRole('region', { name: /^2 rows: Rejected/ })).toBeVisible();

    // The rejected rows as a file, each with its reason.
    const report = await page.request.get(`${jobUrl}/rejected.csv`);
    expect(report.status()).toBe(200);
    expect(report.headers()['content-type']).toContain('text/csv');
    expect(report.headers()['content-disposition']).toBe(
      `attachment; filename="bins-${id}-rejected.csv"`,
    );
    const reported = await report.text();
    expect(reported).toContain(PRODUCT.sku);
    expect(reported).toContain('is already in the catalogue');
    expect(reported).not.toContain(`DEMO-E2E-${id}-S`);

    // Importing creates the one product that passed, as a draft.
    await openPage(page, jobUrl);
    await result.getByRole('button', { name: 'Import 1 product as a draft' }).click();
    await expect(result.getByRole('status')).toContainText('1 product has been created as a draft');
    await expect(result.getByRole('button', { name: /^Import/ })).toHaveCount(0);
    await expect(
      page
        .getByRole('region', { name: /^4 rows/ })
        .getByRole('row')
        .filter({ hasText: '-S' }),
    ).toContainText('Imported');

    await openPage(page, `/admin/catalogue?q=${encodeURIComponent(title)}`);
    const listed = page.getByRole('row').filter({ hasText: title });
    await expect(listed).toContainText('Draft');
    await expect(listed).toContainText('Demo');
    await listed.getByRole('link', { name: title }).click();
    await expect(sizes(page).getByRole('row')).toHaveCount(3);
    await expect(details(page).getByLabel('Material')).toHaveValue('Plastic');

    // Nothing of it is public, and the rejected product does not exist at all.
    const store = await page.request.get(`/api/v1/search?q=${id}`);
    expect(((await store.json()) as { products: { total: number } }).products.total).toBe(0);
    await openPage(page, `/admin/catalogue?q=${encodeURIComponent(`Zzq priceless ${id}`)}`);
    await expect(page.getByRole('main')).toContainText('No product matches');

    // The same file again: every row is now a duplicate.
    await openPage(page, '/admin/catalogue/import');
    await page
      .getByRole('region', { name: 'Check a file' })
      .getByLabel('CSV file')
      .setInputFiles({ name: `bins-${id}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.getByRole('button', { name: 'Check the file' }).click();
    await expect(page.getByRole('region', { name: 'Result of the check' })).toContainText(
      'No row passed the checks',
    );
    await expect(page.getByRole('button', { name: /^Import/ })).toHaveCount(0);
    // The browser notes each refused form (422) in its console; those were meant.
    expect(problems.filter((problem) => !problem.includes('status of 422'))).toEqual([]);
  });
});

test.describe('categories and brands', () => {
  test('an administrator adds a category, which starts hidden, and gives it specifications', async ({
    page,
  }) => {
    test.slow();
    const id = tag();
    const name = `Zzq range ${id}`;
    await signInAsDemo(page, DEMO.admin);

    await openPage(page, '/admin/categories');
    const add = page.getByRole('region', { name: 'Add a category' });
    await add.getByLabel('Name', { exact: true }).fill(name);
    await add.getByLabel('Short name for menus').fill(`Zzq ${id}`);
    await add.getByLabel('Description').fill('A range that exists only for a browser test.');
    await add.getByLabel('What it includes').fill('Crates\nBins');
    await add.getByLabel('For business').check();
    await add.getByRole('button', { name: 'Add category' }).click();
    // Which goods the store sells is a decision that is written down.
    await expect(add.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
    await add.getByLabel('Reason').fill('Made by a browser test, never shown');
    await add.getByRole('button', { name: 'Add category' }).click();

    await expect(page).toHaveURL(/\/admin\/categories\/[0-9a-f-]{36}\?notice=created$/);
    const categoryUrl = new URL(page.url()).pathname;
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByRole('status')).toContainText('The category has been added');
    const shown = page.getByRole('region', { name: 'In the store' });
    await expect(shown).toContainText('Hidden');
    const slug = `zzq-range-${id.toLowerCase()}`;
    await expect(page.getByRole('main')).toContainText(`/c/${slug}`);
    expect((await page.request.get(`/c/${slug}`)).status()).toBe(404);

    // Its wording.
    const wording = page.getByRole('region', { name: 'Wording and place' });
    await expect(wording.getByLabel('For business')).toBeChecked();
    await expect(wording.getByLabel('For home')).not.toBeChecked();
    await wording.getByLabel('Description').fill('A range for a browser test, reworded.');
    await wording.getByRole('button', { name: 'Save category' }).click();
    await expect(wording.getByRole('status')).toContainText('The category has been saved');

    // A specification: added, changed, and removed.
    const specifications = page.getByRole('region', { name: 'Specifications', exact: true });
    const adding = page.getByRole('region', { name: 'Add a specification' });
    await adding.getByLabel('Code').fill('Load Class');
    await adding.getByLabel('Name').fill('Load class');
    await adding.getByLabel('Kind of value').selectOption({ label: 'One of a list' });
    await adding.getByRole('button', { name: 'Add specification' }).click();
    await expect(adding.getByLabel('Code')).toHaveAttribute('aria-invalid', 'true');

    await adding.getByLabel('Code').fill('load_class');
    await adding.getByRole('button', { name: 'Add specification' }).click();
    await expect(adding.getByRole('alert')).toContainText('Give at least one value to choose from');

    await adding.getByLabel('Values to choose from').fill('Light\nHeavy');
    await adding.getByLabel('A product needs it before it can be published').check();
    await adding.getByRole('button', { name: 'Add specification' }).click();
    await expect(specifications.getByRole('status').first()).toContainText(
      'The specification has been added',
    );
    const line = specifications.getByRole('row').filter({ hasText: 'load_class' });
    await expect(line).toContainText('One of: Light, Heavy');
    await expect(line).toContainText('Yes');

    await line.getByRole('link', { name: /^Change/ }).click();
    const editing = page.getByRole('region', { name: 'Change "Load class"' });
    await expect(editing.getByLabel('Values to choose from')).toHaveValue('Light\nHeavy');
    await editing.getByLabel('Values to choose from').fill('Light\nMedium\nHeavy');
    await editing.getByRole('button', { name: 'Save specification' }).click();
    await expect(specifications.getByRole('status').first()).toContainText(
      'The specification has been saved',
    );
    await expect(line).toContainText('One of: Light, Medium, Heavy');
    await expectPageIsSound(page);
    await screenshot(page, 'staff-category');

    await line.getByRole('button', { name: /^Remove/ }).click();
    await expect(specifications.getByRole('status').first()).toContainText(
      'The specification has been removed',
    );
    await expect(specifications).toContainText('asks for no specifications of its own');

    // Showing it needs a reason; it is hidden again before the test ends.
    await shown.getByLabel('Show or hide').selectOption({ label: 'Shown in the store' });
    await shown.getByRole('button', { name: 'Save' }).click();
    await expect(shown.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
    await expect(shown).toContainText('Hidden');

    // The list has it, marked hidden.
    await openPage(page, '/admin/categories');
    await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Hidden');
    await page.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`${categoryUrl}$`));
  });

  test('catalogue staff reword categories but cannot add, hide or restrict one', async ({
    page,
  }) => {
    await signInAsDemo(page, DEMO.catalogue);
    await openPage(page, '/admin/categories');

    const add = page.getByRole('region', { name: 'Add a category' });
    await expect(add).toContainText('Only an administrator can add a category');
    await expect(add.getByRole('button')).toHaveCount(0);
    await expect(add.getByRole('textbox')).toHaveCount(0);

    await page.getByRole('row').filter({ hasText: CATEGORY }).getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(CATEGORY);
    const shown = page.getByRole('region', { name: 'In the store' });
    await expect(shown).toContainText('Shown in the store');
    await expect(shown).toContainText('Only an administrator can show or hide a category');
    await expect(shown.getByRole('button')).toHaveCount(0);
    await expect(
      page.getByRole('region', { name: 'Wording and place' }).getByRole('button', {
        name: 'Save category',
      }),
    ).toBeVisible();

    // Sending the forms anyway is refused, by the page and by the API.
    const categoryId = new URL(page.url()).pathname.split('/').at(-1) ?? '';
    const added = await apiSend(page.request, 'POST', '/admin/categories', {
      name: 'Zzq sneaked in',
      navLabel: 'Zzq',
      description: 'A category that must not come to exist.',
      includes: [],
      segments: [],
      reason: 'Trying without the role',
    });
    expect(added.status()).toBe(403);
    const hidden = await apiSend(
      page.request,
      'POST',
      `/admin/categories/${categoryId}/availability`,
      { status: 'hidden', restricted: false, reason: 'Trying without the role' },
    );
    expect(hidden.status()).toBe(403);
    await openPage(page, `/admin/categories/${categoryId}`);
    await expect(page.getByRole('region', { name: 'In the store' })).toContainText(
      'Shown in the store',
    );
  });

  test('a brand is added once, renamed and marked as not in use', async ({ page }) => {
    const id = tag();
    const name = `Zzq works ${id} (demo brand)`;
    await signInAsDemo(page, DEMO.catalogue);
    await openPage(page, '/admin/brands');

    const add = page.getByRole('region', { name: 'Add a brand' });
    await add.getByLabel('Name').fill(name);
    await add.getByRole('button', { name: 'Add brand' }).click();
    await expect(page.getByRole('status')).toContainText(`${name} has been added`);
    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toContainText('In use');
    await expect(add.getByLabel('Name')).toHaveValue('');

    await add.getByLabel('Name').fill(name.toUpperCase());
    await add.getByRole('button', { name: 'Add brand' }).click();
    await expect(add.getByRole('alert')).toContainText('There is already a brand with this name');

    await row.getByRole('link', { name: /^Change/ }).click();
    const edit = page.getByRole('region', { name: `Change ${name}` });
    await edit.getByLabel('Status').selectOption({ label: 'Not in use' });
    await edit.getByRole('button', { name: 'Save brand' }).click();
    await expect(page.getByRole('status')).toContainText(`${name} has been saved`);
    await expect(row).toContainText('Not in use');
    await expectPageIsSound(page);
  });
});

test.describe('who may manage the catalogue', () => {
  const PAGES = [
    '/admin/catalogue',
    '/admin/catalogue/new',
    '/admin/catalogue/import',
    '/admin/categories',
    '/admin/brands',
  ];

  test('staff of another role get "not available", from the pages and from the API', async ({
    page,
  }) => {
    const product = await makeProduct({ complete: false });
    await signInAsDemo(page, DEMO.sales);

    for (const path of [
      ...PAGES,
      `/admin/catalogue/${product.id}`,
      `/admin/catalogue/${product.id}/variants/new`,
    ]) {
      const response = await page.request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(403);
      expect(await response.text(), path).not.toContain(product.title);
    }
    for (const path of ['/admin/catalogue/products', '/admin/categories', '/admin/imports']) {
      expect((await page.request.get(`/api/v1${path}`)).status(), path).toBe(403);
    }
    const created = await apiSend(page.request, 'POST', '/admin/catalogue/products', {
      title: 'Zzq sneaked in',
      categoryId: '0193e7a0-0000-7000-8000-0000000000aa',
    });
    expect(created.status()).toBe(403);
  });

  test('a customer gets "not available" as well, and a form sent anyway changes nothing', async ({
    page,
  }) => {
    const product = await makeProduct();
    await createSignedInAccount(page);

    for (const path of [...PAGES, `/admin/catalogue/${product.id}`]) {
      expect((await page.request.get(path, { maxRedirects: 0 })).status(), path).toBe(403);
    }
    const published = await apiSend(
      page.request,
      'POST',
      `/admin/catalogue/products/${product.id}/transition`,
      { transition: 'submit' },
    );
    expect(published.status()).toBe(403);
    // The staff's own picture address gives nothing away either.
    expect(
      (
        await page.request.get(
          '/api/v1/admin/catalogue/media/0193e7a0-0000-7000-8000-0000000000aa/file',
        )
      ).status(),
    ).toBe(403);
  });

  test('an address that names no product, size, import or category is "not found"', async ({
    page,
  }) => {
    await signInAsDemo(page, DEMO.catalogue);
    const nothing = '0193e7a0-0000-7000-8000-0000000000aa';

    for (const path of [
      `/admin/catalogue/${nothing}`,
      '/admin/catalogue/not-an-id',
      `/admin/catalogue/${nothing}/variants/${nothing}`,
      `/admin/catalogue/import/${nothing}`,
      `/admin/catalogue/import/${nothing}/rejected.csv`,
      `/admin/categories/${nothing}`,
    ]) {
      expect((await page.request.get(path)).status(), path).toBe(404);
    }
  });
});
