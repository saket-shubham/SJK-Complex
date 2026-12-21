import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { apiSend, asAccount, signInAsDemo, siteOrigin } from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  openPage,
  screenshot,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Phase 6 gate, as staff and customers meet it: stock by warehouse with its history,
// suppliers that an administrator approves, and the PIN codes, methods and charges of
// delivery. What several buyers at once can and cannot do to stock is shown against the
// database itself (apps/api/test/inventory.int-spec.ts); nothing in a browser can order yet.
//
// The store's own tests run beside these and read the sample stock, suppliers, PIN codes
// and delivery methods. So nothing here touches a sample record: each test makes its own
// product, warehouse, supplier, PIN codes and method, and switches off what it made.

const CATEGORY = 'Storage and shelving';

// Long tests, each over several staff pages with pictures and the accessibility rules. They
// run one after another, as the catalogue's do, in place of several at once.
test.describe.configure({ mode: 'default' });

/** A few letters and digits that no other test, and no earlier run, has used. */
function tag(): string {
  return randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
}

const asCatalogueStaff = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.catalogue.email, DEMO_PASSWORD, work);
const asInventoryStaff = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.inventory.email, DEMO_PASSWORD, work);

/** Sends a change through the API and reads the answer, or says what was refused. */
async function sent<T>(
  context: APIRequestContext,
  method: 'POST' | 'PUT' | 'DELETE' | 'PATCH',
  path: string,
  data?: unknown,
): Promise<T> {
  const origin = siteOrigin();
  let response;
  if (method === 'PATCH') {
    const issued = await context.get(`${origin}/api/v1/auth/csrf`);
    const { csrfToken } = (await issued.json()) as { csrfToken: string };
    response = await context.fetch(`${origin}/api/v1${path}`, {
      method,
      headers: { Origin: origin, 'X-CSRF-Token': csrfToken },
      data,
    });
  } else {
    response = await apiSend(context, method, path, data);
  }
  if (response.status() !== 200) {
    throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

async function read<T>(context: APIRequestContext, path: string): Promise<T> {
  const response = await context.get(`${siteOrigin()}/api/v1${path}`);
  if (response.status() !== 200) {
    throw new Error(`GET ${path}: ${response.status()} ${await response.text()}`);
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
 * A product in the store, made through the API: sample data with a DEMO- code, as every
 * product a browser test publishes is. `takeOut` takes it out again.
 */
async function makePublished(): Promise<MadeProduct> {
  const id = tag();
  const title = `Zzq bin ${id}`;
  const sku = `DEMO-E2E-${id}`;
  return asCatalogueStaff(async (context) => {
    const { items } = await read<{ items: { id: string; name: string }[] }>(
      context,
      '/admin/categories',
    );
    const categoryId = items.find((category) => category.name === CATEGORY)?.id;
    if (categoryId === undefined) throw new Error(`No category "${CATEGORY}"`);

    const product = await sent<{ id: string; slug: string }>(
      context,
      'POST',
      '/admin/catalogue/products',
      { title, categoryId, demo: true },
    );
    await sent(context, 'PATCH', `/admin/catalogue/products/${product.id}`, {
      title,
      categoryId,
      demo: true,
      description: 'A made-up storage bin that exists only while a browser test runs.',
      attributes: { material: 'Plastic' },
    });
    await sent(context, 'POST', `/admin/catalogue/products/${product.id}/variants`, {
      sku,
      packQuantity: 1,
      packUnit: 'piece',
      priceMinor: 21_000,
    });
    for (const transition of ['submit', 'publish']) {
      await sent(context, 'POST', `/admin/catalogue/products/${product.id}/transition`, {
        transition,
      });
    }
    return { id: product.id, slug: product.slug, title, sku };
  });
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

/** Marks a warehouse a test made as not in use, so that its stock counts for nothing. */
async function retireWarehouse(code: string): Promise<void> {
  await asInventoryStaff(async (context) => {
    const { items } = await read<{
      items: { id: string; code: string; name: string; pincode: string; status: string }[];
    }>(context, '/admin/warehouses');
    const warehouse = items.find((entry) => entry.code === code);
    if (warehouse === undefined || warehouse.status === 'inactive') return;
    await sent(context, 'PATCH', `/admin/warehouses/${warehouse.id}`, {
      name: warehouse.name,
      pincode: warehouse.pincode,
      status: 'inactive',
    });
  });
}

async function expectPageIsSound(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
}

async function expectRefusedPage(page: Page, path: string): Promise<void> {
  const response = await openPage(page, path);
  expect(response?.status(), path).toBe(403);
  await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(
    'This page is not available to your account',
  );
  // Refused inside the back office: this is a member of staff.
  await expect(page.getByRole('banner'), path).toContainText('Back office');
}

const region = (page: Page, name: string): Locator =>
  page.getByRole('region', { name, exact: true });

/** The value beside a label in a list of details. */
const detail = (within: Locator, label: string): Locator =>
  within
    .locator('dl > div')
    .filter({ has: within.page().locator('dt', { hasText: new RegExp(`^${label}$`) }) })
    .locator('dd');

/** What a product page says about the stock of the size it shows. */
async function availabilityLine(page: Page, slug: string): Promise<string> {
  const response = await page.request.get(`/p/${slug}`);
  expect(response.status(), slug).toBe(200);
  const html = await response.text();
  const line = /data-testid="chosen-availability"[^>]*>(.*?)<\/dd>/s.exec(html)?.[1] ?? '';
  return line
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

test.describe('stock of a size', () => {
  test('is opened with a count, changed only with a reason, and told to the store', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const id = tag();
    const code = `E2E-${id}`;
    const warehouseName = `Browser test store ${id}`;
    const product = await makePublished();

    try {
      // Before any stock is kept the store says only that the size is on sale.
      expect(await availabilityLine(page, product.slug)).toContain('On sale.');
      expect(await availabilityLine(page, product.slug)).toContain('keeps no stock record');

      await signInAsDemo(page, DEMO.inventory);

      // A warehouse of the test's own.
      await openPage(page, '/admin/inventory/warehouses');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Warehouses');
      const add = region(page, 'Add a warehouse');
      await add.getByLabel('Code', { exact: true }).fill(code.toLowerCase());
      await add.getByLabel('Name', { exact: true }).fill(warehouseName);
      await add.getByLabel('PIN code').fill('56005');
      await add.getByRole('button', { name: 'Add warehouse' }).click();
      await expect(add.getByLabel('PIN code')).toHaveAttribute('aria-invalid', 'true');
      await add.getByLabel('PIN code').fill('560058');
      await add.getByRole('button', { name: 'Add warehouse' }).click();
      await expect(page.getByRole('status')).toContainText(`Warehouse ${code} has been added.`);
      const warehouseRow = page.getByRole('row').filter({ hasText: code });
      await expect(warehouseRow).toContainText('In use');
      await expect(warehouseRow).toContainText(warehouseName);
      await expectPageIsSound(page);
      await screenshot(page, 'staff-warehouse-added');

      // The same code again is refused beside its field.
      await add.getByLabel('Code', { exact: true }).fill(code);
      await add.getByLabel('Name', { exact: true }).fill('Another store');
      await add.getByLabel('PIN code').fill('560058');
      await add.getByRole('button', { name: 'Add warehouse' }).click();
      await expect(add).toContainText('There is already a warehouse with this code');

      // The new size is among the sizes on sale without stock, and stock is opened from there.
      await openPage(page, '/admin/inventory/untracked');
      await page.getByLabel('Find by product code').fill(product.sku);
      await page.getByRole('button', { name: 'Find', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`q=${product.sku}`));
      const untracked = page.getByRole('row').filter({ hasText: product.sku });
      await expect(untracked).toContainText(product.title);
      await expect(untracked).toContainText('Demo product');
      await untracked.getByRole('link', { name: /Start keeping stock/ }).click();
      await expect(page).toHaveURL(new RegExp(`sku=${product.sku}`));

      const track = region(page, 'Start keeping stock of a size');
      await expect(track.getByLabel('Product code')).toHaveValue(product.sku);
      await track
        .getByLabel('Warehouse', { exact: true })
        .selectOption({ label: `${code}: ${warehouseName}` });
      await track.getByLabel('Packs in the warehouse now').fill('12');
      await track.getByLabel('Low-stock level').fill('5');
      await expectPageIsSound(page);
      await track.getByRole('button', { name: 'Start keeping stock' }).click();

      await expect(page).toHaveURL(/\/admin\/inventory\/[0-9a-f-]{36}\?notice=tracked$/);
      const recordUrl = new URL(page.url()).pathname;
      await expect(page.getByRole('heading', { level: 1 })).toContainText(product.title);
      await expect(page.getByRole('status')).toContainText('Stock is now kept of this size.');
      await expect(page.getByRole('main').getByText('Demo product', { exact: true })).toBeVisible();

      const figures = region(page, 'Figures');
      await expect(detail(figures, 'Product code')).toHaveText(product.sku);
      await expect(detail(figures, 'In the warehouse')).toHaveText('12');
      await expect(detail(figures, 'Held back for orders')).toHaveText('0');
      await expect(detail(figures, 'Can be sold')).toHaveText('12');
      await expect(detail(figures, 'Low-stock level')).toHaveText('5');
      await expect(figures).toContainText('The history below adds up to these figures.');
      expect(await availabilityLine(page, product.slug)).toContain('In stock.');

      // The same size cannot be opened twice in one warehouse.
      const again = await apiSend(page.request, 'POST', '/admin/inventory', {
        sku: product.sku,
        warehouseId: (
          await read<{ items: { id: string; code: string }[] }>(page.request, '/admin/warehouses')
        ).items.find((entry) => entry.code === code)?.id,
        openingQuantity: 99,
      });
      expect(again.status()).toBe(422);
      expect(await again.text()).toContain('ALREADY_TRACKED');

      // A change needs a number, a reason and a note. More cannot be taken off than is there.
      const adjust = region(page, 'Change the packs in the warehouse');
      await adjust.getByLabel('What to do').selectOption('remove');
      await adjust.getByLabel('Packs', { exact: true }).fill('4');
      await adjust.getByLabel('Reason').selectOption('damaged');
      await adjust.getByRole('button', { name: 'Change the stock' }).click();
      await expect(adjust).toContainText('Say what happened, in at least 5 characters');
      await expect(detail(figures, 'In the warehouse')).toHaveText('12');

      await adjust.getByLabel('Packs', { exact: true }).fill('13');
      await adjust.getByLabel('What happened').fill('Crushed under a pallet');
      await adjust.getByRole('button', { name: 'Change the stock' }).click();
      await expect(adjust).toContainText('There are only 12 on hand');
      await expect(adjust.getByLabel('Packs', { exact: true })).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      await expect(detail(figures, 'In the warehouse')).toHaveText('12');

      await adjust.getByLabel('Packs', { exact: true }).fill('4');
      await adjust.getByRole('button', { name: 'Change the stock' }).click();
      await expect(adjust.getByRole('status')).toContainText('The record now holds 8 packs.');
      await expect(detail(figures, 'In the warehouse')).toHaveText('8');
      await expect(detail(figures, 'Can be sold')).toHaveText('8');
      // The form is empty again, ready for the next change.
      await expect(adjust.getByLabel('What happened')).toHaveValue('');

      // A count: the number that is there, whatever the record said.
      await adjust.getByLabel('What to do').selectOption('set');
      await adjust.getByLabel('Packs', { exact: true }).fill('5');
      await adjust.getByLabel('Reason').selectOption('count_correction');
      await adjust.getByLabel('What happened').fill('Counted on the shelf, three short');
      await adjust.getByRole('button', { name: 'Change the stock' }).click();
      await expect(adjust.getByRole('status')).toContainText('The record now holds 5 packs.');
      // Five can be sold and the level is five: the record is low. The store still says in stock.
      await expect(page.getByRole('main').getByText('Low', { exact: true })).toBeVisible();
      expect(await availabilityLine(page, product.slug)).toContain('In stock.');

      // The history: every change with its reason, its note and who made it, newest first.
      const history = region(page, 'History');
      await expect(history.getByRole('region', { name: '3 changes' })).toBeVisible();
      const lines = history.getByRole('row');
      await expect(lines.nth(1)).toContainText('−3');
      await expect(lines.nth(1)).toContainText('Corrected after a count');
      await expect(lines.nth(1)).toContainText('Counted on the shelf, three short');
      await expect(lines.nth(1)).toContainText(DEMO.inventory.email);
      await expect(lines.nth(2)).toContainText('−4');
      await expect(lines.nth(2)).toContainText('Damaged');
      await expect(lines.nth(3)).toContainText('+12');
      await expect(lines.nth(3)).toContainText('Opening quantity');
      await expect(figures).toContainText('The history below adds up to these figures.');
      await expect(region(page, 'Held back for orders')).toContainText('Nothing is held back.');
      await expectPageIsSound(page);
      await screenshot(page, 'staff-stock-record-low');

      // It is found among the records that are low, by its code.
      await openPage(page, `/admin/inventory?state=low&q=${product.sku}`);
      const listed = page.getByRole('row').filter({ hasText: product.sku });
      await expect(listed).toContainText(code);
      await expect(listed).toContainText('Low');
      await expect(listed).toContainText('Demo product');
      await page
        .getByRole('navigation', { name: 'Filter by state' })
        .getByRole('link', { name: /^None available/ })
        .click();
      await expect(page).toHaveURL(/state=out/);
      await expect(page.getByRole('main')).toContainText('No stock record matches');

      // The level is changed by itself, and the box shows what was saved.
      await openPage(page, recordUrl);
      const level = region(page, 'Low-stock level');
      await level.getByLabel('Low-stock level').fill('0');
      await level.getByRole('button', { name: 'Save the level' }).click();
      await expect(level.getByRole('status')).toContainText('The low-stock level has been saved.');
      await expect(level.getByLabel('Low-stock level')).toHaveValue('0');
      await expect(detail(figures, 'Low-stock level')).toHaveText('Never marked low');
      await expect(page.getByRole('main').getByText('Available', { exact: true })).toBeVisible();

      // Counted down to nothing: the store says out of stock, and still lists the size.
      await adjust.getByLabel('What to do').selectOption('set');
      await adjust.getByLabel('Packs', { exact: true }).fill('0');
      await adjust.getByLabel('Reason').selectOption('lost');
      await adjust.getByLabel('What happened').fill('The last five cannot be found');
      await adjust.getByRole('button', { name: 'Change the stock' }).click();
      await expect(adjust.getByRole('status')).toContainText('The record now holds 0 packs.');
      await expect(
        page.getByRole('main').getByText('None available', { exact: true }),
      ).toBeVisible();
      expect(await availabilityLine(page, product.slug)).toContain('Out of stock.');
      expect((await page.request.get(`/p/${product.slug}`)).status()).toBe(200);
      const found = await page.request.get(`/api/v1/search?q=${product.sku}`);
      expect(((await found.json()) as { products: { total: number } }).products.total).toBe(1);

      // Three packs arrive, and the store says in stock again.
      await openPage(page, recordUrl);
      await adjust.getByLabel('What to do').selectOption('add');
      await adjust.getByLabel('Packs', { exact: true }).fill('3');
      await adjust.getByLabel('Reason').selectOption('received');
      await adjust.getByLabel('What happened').fill('Delivery note 4412, three packs');
      await adjust.getByRole('button', { name: 'Change the stock' }).click();
      await expect(adjust.getByRole('status')).toContainText('The record now holds 3 packs.');
      expect(await availabilityLine(page, product.slug)).toContain('In stock.');

      // The stock of a warehouse that is taken out of use is kept and is not offered: the
      // store knows of the size's stock, and none of it can be had.
      await openPage(page, '/admin/inventory/warehouses');
      await page
        .getByRole('row')
        .filter({ hasText: code })
        .getByRole('link', { name: /Change/ })
        .click();
      const edit = region(page, `Change warehouse ${code}`);
      await edit.getByLabel('Status').selectOption('inactive');
      await edit.getByRole('button', { name: 'Save warehouse' }).click();
      await expect(page.getByRole('status')).toContainText(`Warehouse ${code} has been saved.`);
      await expect(page.getByRole('row').filter({ hasText: code })).toContainText('Not in use');
      expect(await availabilityLine(page, product.slug)).toContain('Out of stock.');
    } finally {
      await takeOut(product.id);
      await retireWarehouse(code);
    }
    // The browser notes each change the server refused (422) in its console; those were meant.
    expect(problems.filter((problem) => !problem.includes('status of 422'))).toEqual([]);
  });

  test('is for inventory staff: other staff are refused the pages and the API', async ({
    page,
  }) => {
    // Catalogue staff edit products, not stock.
    await signInAsDemo(page, DEMO.catalogue);
    for (const path of [
      '/admin/inventory',
      '/admin/inventory/untracked',
      '/admin/inventory/warehouses',
      '/admin/suppliers',
      '/admin/delivery',
      '/admin/delivery/methods',
    ]) {
      await expectRefusedPage(page, path);
    }
    for (const path of [
      '/admin/inventory',
      '/admin/warehouses',
      '/admin/inventory/reconciliation',
      '/admin/suppliers',
      '/admin/delivery/pincodes',
      '/admin/delivery/methods',
    ]) {
      const response = await page.request.get(`/api/v1${path}`);
      expect(response.status(), path).toBe(403);
    }
    const record = randomUUID();
    const attempts = [
      apiSend(page.request, 'POST', `/admin/inventory/${record}/adjust`, {
        kind: 'add',
        quantity: 1000,
        reason: 'received',
        note: 'Catalogue staff adding stock',
      }),
      apiSend(page.request, 'POST', '/admin/warehouses', {
        code: `NO-${tag()}`,
        name: 'Not allowed',
        pincode: '560001',
      }),
      apiSend(page.request, 'POST', '/admin/delivery/pincodes', {
        pincodes: ['560999'],
        city: 'Bengaluru',
        state: 'Karnataka',
        zone: 'demo-city',
      }),
    ];
    for (const attempt of attempts) expect((await attempt).status()).toBe(403);

    // A form posted straight to the page is refused the same way.
    await openPage(page, '/admin/catalogue');
    const token = await page.request.get('/api/v1/auth/csrf');
    const { csrfToken } = (await token.json()) as { csrfToken: string };
    const posted = await page.request.post('/admin/inventory/warehouses', {
      headers: { Origin: siteOrigin() },
      form: {
        _csrf: csrfToken,
        _intent: 'add',
        code: `NO-${tag()}`,
        name: 'No',
        pincode: '560001',
      },
    });
    expect(posted.status()).toBe(403);
  });

  test('inventory staff reach stock, suppliers and delivery, and nothing else', async ({
    page,
  }) => {
    await signInAsDemo(page, DEMO.inventory);

    for (const [path, heading] of [
      ['/admin/inventory', 'Inventory'],
      ['/admin/inventory/untracked', 'Sizes without stock'],
      ['/admin/inventory/warehouses', 'Warehouses'],
      ['/admin/suppliers', 'Suppliers'],
      ['/admin/delivery', 'Delivery areas'],
      ['/admin/delivery/methods', 'Delivery methods and charges'],
    ] as const) {
      const response = await openPage(page, path);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(heading);
      // A back-office page says nothing to a search engine.
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        'noindex, nofollow',
      );
    }
    for (const path of [
      '/admin/catalogue',
      '/admin/audit',
      '/admin/settings',
      '/admin/businesses',
    ]) {
      await expectRefusedPage(page, path);
    }
    // A record that does not exist is "not found", and so is text that is not an id.
    for (const path of [
      `/admin/inventory/${randomUUID()}`,
      `/admin/suppliers/${randomUUID()}`,
      `/admin/delivery/methods/${randomUUID()}`,
      '/admin/suppliers/not-an-id',
    ]) {
      const response = await openPage(page, path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    }
  });

  test('the sample stock is listed with its states, and every sample product says it is one', async ({
    page,
  }) => {
    await signInAsDemo(page, DEMO.inventory);
    await openPage(page, '/admin/inventory?q=DEMO-FF-5004');

    const rows = page.getByRole('row').filter({ hasText: 'DEMO-FF-5004' });
    await expect(rows.filter({ hasText: 'DEMO-FF-5004-M6' })).toContainText('Available');
    await expect(rows.filter({ hasText: 'DEMO-FF-5004-M8' })).toContainText('Low');
    await expect(rows.filter({ hasText: 'DEMO-FF-5004-M10' })).toContainText('None available');
    for (const row of await rows.all()) await expect(row).toContainText('Demo product');

    // The filters carry counts taken from the records, and keep what was searched for.
    const filters = page.getByRole('navigation', { name: 'Filter by state' });
    await expect(filters.getByRole('link', { name: /^Low \(\d+\)$/ })).toBeVisible();
    await filters.getByRole('link', { name: /^None available \(\d+\)$/ }).click();
    await expect(page).toHaveURL(/state=out&q=DEMO-FF-5004/);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('DEMO-FF-5004-M10');

    // The sizes the sample data leaves without stock are listed as such.
    await openPage(page, '/admin/inventory/untracked?q=DEMO-PF-4005');
    await expect(page.getByRole('row').filter({ hasText: 'DEMO-PF-4005' })).toContainText(
      'Demo product',
    );
  });
});

test.describe('a supplier', () => {
  test('is added by inventory staff, approved by an administrator, and seen by no customer', async ({
    page,
    browser,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const id = tag();
    const name = `Zzq Supplies ${id}`;
    const sku = 'DEMO-DW-1002';
    await signInAsDemo(page, DEMO.inventory);

    await openPage(page, '/admin/suppliers');
    const add = region(page, 'Add a supplier');
    await add.getByLabel('Name of the firm').fill(name);
    await add.getByLabel('Their email address').fill('not-an-address');
    await add.getByRole('button', { name: 'Add supplier' }).click();
    await expect(add.getByLabel('Their email address')).toHaveAttribute('aria-invalid', 'true');
    await add.getByLabel('Their email address').fill(`orders-${id.toLowerCase()}@supplies.example`);
    await add.getByLabel('Their mobile number').fill('98765 43210');
    await add.getByLabel('Notes').fill('Bins and crates, by the pallet.');
    await add.getByRole('button', { name: 'Add supplier' }).click();

    await expect(page).toHaveURL(/\/admin\/suppliers\/[0-9a-f-]{36}\?notice=created$/);
    const supplierUrl = new URL(page.url()).pathname;
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByRole('status')).toContainText('waits for an administrator');
    const approval = region(page, 'Approval');
    const supplies = region(page, 'What it supplies');
    await expect(approval).toContainText('Waiting for approval');
    // Inventory staff keep the record. They are not offered the decision, and the API
    // refuses it to them.
    await expect(approval).toContainText('Only an administrator can approve or suspend');
    await expect(approval.getByRole('button')).toHaveCount(0);
    const tried = await apiSend(page.request, 'POST', `${supplierUrl}/decision`, {
      decision: 'approve',
      reason: 'Approving my own supplier',
    });
    expect(tried.status()).toBe(403);
    // Nothing can be put on the record of a supplier that is not approved.
    await expect(supplies).toContainText('once an administrator has approved the supplier');
    await expect(supplies.getByRole('button')).toHaveCount(0);
    await expectPageIsSound(page);
    await screenshot(page, 'staff-supplier-waiting');

    // The administrator, in a browser of their own: a reason, then the approval.
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    try {
      await signInAsDemo(adminPage, DEMO.admin);
      await openPage(adminPage, supplierUrl);
      const decision = region(adminPage, 'Approval');
      await decision.getByRole('button', { name: 'Approve' }).click();
      await expect(decision).toContainText('Give a reason of at least 5 characters');
      await expect(decision).toContainText('Waiting for approval');
      await decision.getByLabel('Reason').fill('Checked the firm and its price list');
      await decision.getByRole('button', { name: 'Approve' }).click();
      await expect(decision.getByRole('status')).toContainText('The supplier has been approved');
      await expect(decision).toContainText(DEMO.admin.email);
      await expect(decision.getByRole('button', { name: 'Suspend' })).toBeVisible();
      await expect(decision.getByRole('button', { name: 'Approve' })).toHaveCount(0);

      // Back with inventory staff: a size goes on the record with its terms.
      await openPage(page, supplierUrl);
      await expect(page.getByRole('main').getByText('Approved').first()).toBeVisible();
      await supplies.getByLabel('Product code').fill('nope-0001');
      await supplies.getByRole('button', { name: 'Put on the record' }).click();
      await expect(supplies.getByLabel('Product code')).toHaveAttribute('aria-invalid', 'true');

      await supplies.getByLabel('Product code').fill(sku.toLowerCase());
      await supplies.getByLabel("The supplier's own code for it").fill('ZZ-TB-150');
      await supplies.getByLabel('Days the supplier usually needs').fill('5');
      await supplies.getByLabel('What the store pays for one pack, in rupees').fill('95.50');
      await supplies.getByRole('button', { name: 'Put on the record' }).click();
      await expect(supplies.getByRole('status')).toContainText(
        `${sku} is on the supplier's record.`,
      );
      const line = supplies.getByRole('row').filter({ hasText: sku });
      await expect(line).toContainText('Tower bolt');
      await expect(line).toContainText('Demo product');
      await expect(line).toContainText('ZZ-TB-150');
      await expect(line).toContainText('₹95.50');

      // Its terms are changed from the same form, filled with what is stored.
      await line.getByRole('link', { name: /Change/ }).click();
      await expect(page).toHaveURL(/\?edit=[0-9a-f-]{36}#item$/);
      await expect(
        supplies.getByRole('heading', { name: `Change the terms of ${sku}` }),
      ).toBeVisible();
      const cost = supplies.getByLabel('What the store pays for one pack, in rupees');
      await expect(cost).toHaveValue('95.50');
      await expect(supplies.getByLabel('Days the supplier usually needs')).toHaveValue('5');
      await cost.fill('99');
      await supplies.getByRole('button', { name: 'Save the terms' }).click();
      await expect(supplies.getByRole('status')).toContainText(
        `${sku} is on the supplier's record.`,
      );
      await expect(line).toContainText('₹99');
      await expect(supplies.getByRole('row').filter({ hasText: sku })).toHaveCount(1);
      await expectPageIsSound(page);
      await screenshot(page, 'staff-supplier-approved');

      // The audit log names the code as well, and says there too that it is a sample product.
      await openPage(adminPage, '/admin/audit?action=supplier.item_set');
      await expect(
        adminPage
          .getByRole('row')
          .filter({ hasText: `sku: ${sku}` })
          .first(),
      ).toContainText('Demo product');

      // No customer is told any of it: not the supplier, not the cost, not the days.
      const publicPage = (await (await page.request.get('/p/tower-bolt-150mm-satin')).text())
        // What a person reads, not the scripts the page carries.
        .replace(/<script\b[\s\S]*?<\/script>/g, ' ');
      expect(publicPage).not.toMatch(/Zzq Supplies|ZZ-TB-150|supplier/i);
      const publicApi = await (
        await page.request.get('/api/v1/products/tower-bolt-150mm-satin')
      ).text();
      expect(publicApi).not.toMatch(/supplier|cost|ZZ-TB-150|leadTime/i);

      // Taken off again, with a button that is a form of its own.
      await line.getByRole('button', { name: /Remove/ }).click();
      await expect(supplies.getByRole('status')).toContainText('taken off the supplier');
      await expect(supplies).toContainText('Nothing is on this supplier');

      // It is found in the list by its name, where it stands.
      await openPage(page, '/admin/suppliers?status=approved');
      await page.getByLabel('Find by name').fill(`zzq supplies ${id.toLowerCase()}`);
      await page.getByRole('button', { name: 'Find', exact: true }).click();
      await expect(page).toHaveURL(/status=approved&q=/);
      await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Approved');
    } finally {
      // Suspended at the end: nothing made here stays approved.
      await openPage(adminPage, supplierUrl);
      const decision = region(adminPage, 'Approval');
      if ((await decision.getByRole('button', { name: 'Suspend' }).count()) > 0) {
        await decision.getByLabel('Reason').fill('The browser test is over');
        await decision.getByRole('button', { name: 'Suspend' }).click();
        await expect(decision.getByRole('status')).toContainText('has been suspended');
      }
      await adminContext.close();
    }

    await openPage(page, supplierUrl);
    await expect(approval).toContainText('Suspended');
    await expect(supplies).toContainText('once an administrator has approved the supplier');
    // The one refusal on the way (a product code the store does not have) is the browser's
    // own note of the answer, not a fault of the page.
    expect(problems.filter((problem) => !problem.includes('status of 422'))).toEqual([]);
  });

  test('has no account, no sign-in and no place in the store', async ({ page, request }) => {
    await signInAsDemo(page, DEMO.inventory);
    await openPage(page, '/admin/suppliers');

    // The page says what a supplier is, and offers nothing a marketplace would.
    await expect(page.getByRole('main')).toContainText('it has no account');
    expect(await page.getByRole('main').innerText()).not.toMatch(
      /seller|marketplace|commission|payout|settlement|storefront|password/i,
    );
    // The sample suppliers say that they are sample data.
    await expect(
      page.getByRole('row').filter({ hasText: 'Demo supplier: Southern Fasteners' }),
    ).toContainText('Approved');
    // There is nowhere for a supplier to register or sign in.
    for (const path of ['/supplier', '/suppliers', '/supplier/register', '/seller/register']) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });
});

test.describe('delivery areas, methods and charges', () => {
  test('are set by staff, and the store answers from them and from nothing else', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const id = tag();
    const zone = `e2e-${id.toLowerCase()}`;
    const first = String(randomInt(700_000, 799_998));
    const second = String(Number(first) + 1);
    const methodCode = `E2E-${id}`;
    const methodName = `Zzq van ${id}`;
    // A rack of 18 kg, which the sample data gives a packed weight.
    const heavy = '/p/slotted-angle-rack-4-shelf';
    let methodId: string | undefined;

    /** What the store answers about the first PIN code, on the page of the heavy rack. */
    const answerFor = async (pin: string): Promise<Locator> => {
      await openPage(page, `${heavy}?pin=${pin}`);
      return page.getByTestId('delivery-answer');
    };

    try {
      // A PIN code that nobody has listed is refused.
      await expect(await answerFor(first)).toContainText(`We do not deliver to ${first} yet`);

      await signInAsDemo(page, DEMO.inventory);
      await openPage(page, '/admin/delivery');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Delivery areas');
      const add = region(page, 'Add PIN codes');
      await add.getByLabel('PIN codes').fill(`${first}, 12345 ${second}`);
      await add.getByLabel('City or town').fill('Mysuru');
      await add.getByLabel('State').fill('Karnataka');
      await add.getByLabel('Area', { exact: true }).fill(zone);
      await add.getByRole('button', { name: 'Add PIN codes' }).click();
      await expect(add).toContainText('Not a six-digit PIN code: 12345');

      await add.getByLabel('PIN codes').fill(`${first}\n${second}, ${first}`);
      await add.getByRole('button', { name: 'Add PIN codes' }).click();
      await expect(page.getByRole('status')).toContainText('2 PIN codes have been added.');

      // Added again, they are left as they are.
      await add.getByLabel('PIN codes').fill(`${first} ${second}`);
      await add.getByLabel('City or town').fill('Somewhere else');
      await add.getByLabel('State').fill('Kerala');
      await add.getByLabel('Area', { exact: true }).fill(zone);
      await add.getByRole('button', { name: 'Add PIN codes' }).click();
      await expect(page.getByRole('status')).toContainText('No PIN code was added.');
      await expect(page.getByRole('status')).toContainText('2 were on the list already');

      // The list is filtered by area, and the new ones are in it, switched on.
      await page
        .getByRole('navigation', { name: 'Filter by area' })
        .getByRole('link', { name: `${zone} (2)` })
        .click();
      await expect(page).toHaveURL(new RegExp(`zone=${zone}`));
      const listed = page.getByRole('row').filter({ hasText: first });
      await expect(listed).toContainText('Mysuru, Karnataka');
      await expect(listed).toContainText('Delivered to');
      await expect(listed.getByText('Demo', { exact: true })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'staff-delivery-area');

      // The store now delivers there. No charge is set for the area, so none is shown; the
      // sample methods belong to another area and are not offered here.
      const answer = await answerFor(first);
      await expect(answer.getByRole('status')).toContainText(`We deliver to ${first}`);
      await expect(answer).toContainText('Mysuru, Karnataka.');
      await expect(answer).toContainText('No delivery charge is set for this area yet');
      await expect(answer).not.toContainText('Parcel carrier');
      await expect(answer.getByText('Demo', { exact: true })).toHaveCount(0);

      // A method with a weight limit, and what it charges in the area.
      await openPage(page, '/admin/delivery/methods');
      const addMethod = region(page, 'Add a delivery method');
      await addMethod.getByLabel('Code', { exact: true }).fill(methodCode.toLowerCase());
      await addMethod.getByLabel('Name customers see').fill(methodName);
      await addMethod.getByLabel('Heaviest parcel it takes, in kilograms').fill('2 kg');
      await addMethod.getByRole('button', { name: 'Add method' }).click();
      await expect(addMethod).toContainText('Enter a weight in kilograms, such as 20 or 2.5');
      await addMethod.getByLabel('Heaviest parcel it takes, in kilograms').fill('2.5');
      await addMethod.getByLabel('Position in the list').fill('50');
      await addMethod.getByRole('button', { name: 'Add method' }).click();

      await expect(page).toHaveURL(/\/admin\/delivery\/methods\/[0-9a-f-]{36}\?notice=created$/);
      const methodUrl = new URL(page.url()).pathname;
      methodId = methodUrl.split('/').at(-1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(methodName);
      const method = region(page, 'Method');
      const charges = region(page, 'Charges');
      await expect(detail(method, 'Parcel limits')).toHaveText(/Up to 2\.5\skg/);
      await expect(method.getByLabel('Heaviest parcel it takes, in kilograms')).toHaveValue('2.5');
      await expect(charges).toContainText('No charge is set: this method is offered nowhere.');
      // Offered, yet with no charge it reaches nobody.
      await expect(await answerFor(first)).toContainText(
        'No delivery charge is set for this area yet',
      );

      await openPage(page, methodUrl);
      await charges.getByLabel('Area', { exact: true }).selectOption(zone);
      await charges.getByLabel('Delivery charge, in rupees').fill('120');
      await charges.getByRole('button', { name: 'Set the charge' }).click();
      await expect(charges.getByRole('status')).toContainText(
        `The charge for area ${zone} has been set.`,
      );
      await charges.getByLabel('Area', { exact: true }).selectOption(zone);
      await charges.getByLabel('For orders worth this much or more, in rupees').fill('5000');
      await charges.getByLabel('Delivery charge, in rupees').fill('0');
      await charges.getByRole('button', { name: 'Set the charge' }).click();
      await expect(charges.getByRole('region', { name: '2 charges' })).toBeVisible();
      const rates = charges.getByRole('row').filter({ hasText: zone });
      await expect(rates.nth(0)).toContainText('Any amount');
      await expect(rates.nth(0)).toContainText('₹120');
      await expect(rates.nth(1)).toContainText('₹5,000 or more');
      await expect(rates.nth(1)).toContainText('No charge');
      await expectPageIsSound(page);
      await screenshot(page, 'staff-delivery-method');

      // The store shows exactly that: the method, its charges by order value, and that the
      // rack is too heavy for it. Nothing is called free and no time is stated.
      const priced = await answerFor(first);
      const offered = priced.getByTestId('delivery-methods').locator('> li');
      await expect(offered).toHaveCount(1);
      await expect(offered).toContainText(methodName);
      await expect(offered).toContainText('Orders under ₹5,000: ₹120');
      await expect(offered).toContainText('Orders of ₹5,000 or more: no delivery charge');
      await expect(offered).toContainText('One pack of this size is too heavy for this method.');
      await expect(priced.getByText('Demo', { exact: true })).toHaveCount(0);
      await expect(priced).toContainText('The store states no delivery time');
      const said = await priced.innerText();
      expect(unfoundedClaimsIn(said)).toEqual([]);
      expect(said).not.toMatch(/\b\d+ (working |business )?(days?|hours?|weeks?)\b/i);
      await screenshot(page, 'product-delivery-own-method');
      // The other PIN code of the area gets the same answer; one outside it does not.
      await expect((await answerFor(second)).getByTestId('delivery-methods')).toContainText(
        methodName,
      );
      await expect(await answerFor('560001')).not.toContainText(methodName);

      // The same area and order value again replaces the charge. One is removed.
      await openPage(page, methodUrl);
      await charges.getByLabel('Area', { exact: true }).selectOption(zone);
      await charges.getByLabel('Delivery charge, in rupees').fill('150');
      await charges.getByRole('button', { name: 'Set the charge' }).click();
      await expect(charges.getByRole('region', { name: '2 charges' })).toBeVisible();
      await expect(rates.nth(0)).toContainText('₹150');
      await rates
        .nth(1)
        .getByRole('button', { name: /Remove/ })
        .click();
      await expect(charges.getByRole('status')).toContainText('The charge has been removed.');
      await expect(charges.getByRole('region', { name: '1 charge' })).toBeVisible();
      await expect(await answerFor(first)).toContainText('An order of any value: ₹150');

      // A method that is no longer offered is shown to nobody, whatever charges it has.
      await openPage(page, methodUrl);
      await method.getByLabel('Status').selectOption('inactive');
      await method.getByRole('button', { name: 'Save method' }).click();
      await expect(method.getByRole('status')).toContainText('The delivery method has been saved.');
      await expect(method.getByText('Not offered').first()).toBeVisible();
      await expect(await answerFor(first)).toContainText(
        'No delivery charge is set for this area yet',
      );

      // A PIN code is switched off, and the store stops delivering there at once.
      await openPage(page, `/admin/delivery?edit=${first}#edit`);
      const edit = region(page, `Change PIN code ${first}`);
      await expect(edit.getByLabel('City or town')).toHaveValue('Mysuru');
      await edit.getByLabel('The store delivers to this PIN code').uncheck();
      await edit.getByRole('button', { name: 'Save PIN code' }).click();
      await expect(page.getByRole('status')).toContainText(`PIN code ${first} has been saved.`);
      await openPage(page, `/admin/delivery?q=${first}`);
      await expect(page.getByRole('row').filter({ hasText: first })).toContainText('Switched off');
      await expect(await answerFor(first)).toContainText(`We do not deliver to ${first} yet`);
      await expect(await answerFor(first)).not.toContainText('Mysuru');
    } finally {
      // Whatever happened, nothing made here is left delivering.
      await asInventoryStaff(async (context) => {
        for (const pincode of [first, second]) {
          const response = await context.get(
            `${siteOrigin()}/api/v1/admin/delivery/pincodes?q=${pincode}`,
          );
          const { items } = (await response.json()) as { items: { pincode: string }[] };
          if (items.some((entry) => entry.pincode === pincode)) {
            await sent(context, 'PATCH', `/admin/delivery/pincodes/${pincode}`, {
              city: 'Mysuru',
              state: 'Karnataka',
              zone,
              active: false,
            });
          }
        }
        if (methodId !== undefined) {
          await sent(context, 'PATCH', `/admin/delivery/methods/${methodId}`, {
            name: methodName,
            maxWeightG: 2500,
            maxLengthMm: null,
            sortOrder: 50,
            status: 'inactive',
          });
        }
      });
    }
    expect(problems).toEqual([]);
  });

  test('the sample area, methods and charges all say that they are sample data', async ({
    page,
  }) => {
    await signInAsDemo(page, DEMO.inventory);

    await openPage(page, '/admin/delivery?zone=demo-city');
    const rows = page.getByRole('row').filter({ hasText: /^\s*5600\d\d/ });
    await expect(rows.first()).toBeVisible();
    for (const row of await rows.all()) {
      await expect(row.getByText('Demo', { exact: true })).toBeVisible();
    }

    await openPage(page, '/admin/delivery/methods');
    for (const name of ['Parcel carrier', 'Goods carrier']) {
      const row = page.getByRole('row').filter({ hasText: name });
      await expect(row.getByText('Demo', { exact: true })).toBeVisible();
      await expect(row).toContainText('Offered');
    }
    await expect(page.getByRole('row').filter({ hasText: 'Parcel carrier' })).toContainText(
      /Up to 20\skg, up to 1\.2\sm long/,
    );
    await expect(page.getByRole('row').filter({ hasText: 'Goods carrier' })).toContainText(
      'No limits',
    );

    await page.getByRole('link', { name: 'Parcel carrier' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Parcel carrier');
    await expect(page.getByRole('main')).toContainText('A sample method with sample charges');
    const charges = region(page, 'Charges');
    await expect(charges.getByRole('row').filter({ hasText: 'demo-city' })).toHaveCount(2);
    // No page of delivery states a time.
    expect(await page.getByRole('main').innerText()).not.toMatch(
      /\b\d+ (working |business )?(days?|hours?|weeks?)\b/i,
    );
  });
});
