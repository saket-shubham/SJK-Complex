import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  CUSTOMER_READ_ROLES,
  DASHBOARD_FIGURES,
  DASHBOARD_FIGURE_KEYS,
  EXPORT_REPORT_INFO,
  EXPORT_REPORTS,
  ORDER_READ_ROLES,
  QUOTE_READ_ROLES,
  REPORT_PAGE_ROLES,
  dashboardFigureRoles,
  exportReportRoles,
  type DashboardFigureKey,
  type StaffRole,
} from '@app/contracts';
import { expect, test, type Page } from '@playwright/test';
import {
  apiSend,
  createAccount,
  createSignedInAccount,
  PASSWORD,
  registerAccount,
  siteOrigin,
  signIn,
  signInAsDemo,
} from './accounts.js';
import {
  apiListOf,
  apiToken,
  asStaff,
  BUYER_NAME,
  callRoute,
  codeOf,
  formToken,
  handOver,
  idsOf,
  paidOrder,
  postForm,
  reportProblem,
  rowsOf,
  STAFF,
  STAFF_API,
  staffCancel,
  staffPage,
  totalOnPage,
  unexpected,
  type StaffName,
} from './backoffice.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import { closeShop, openShop, read, send, sent, tag } from './shop.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  isPhone,
  openPage,
  screenshot,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Phase 10 gate, as staff meet it in the back office: who may open and change what, a
// dashboard whose figures are the lists' own totals, customers and the notes about them,
// reports that are taken away and recorded, lists that are searched and paged, and no control
// that does nothing. What happens to an order after it is handed over is in dispatch.spec.ts.
//
// The demo staff act here and are not changed. Customers, orders and products are made for
// each test; an order is cancelled when its test ends, unless it was sent.

const REFUSED = 'This page is not available to your account';

async function expectSound(page: Page, options: { stockStated?: boolean } = {}): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
  expect(unfoundedClaimsIn(await page.getByRole('main').innerText(), options)).toEqual([]);
}

const done = (page: Page, text: string) =>
  page.getByRole('main').getByRole('status').filter({ hasText: text });

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

// --- The role matrix -------------------------------------------------------------------------

const EVERYBODY: readonly StaffRole[] = STAFF.map(({ role }) => role);
const CATALOGUE: readonly StaffRole[] = ['staff_catalogue', 'admin'];
const INVENTORY: readonly StaffRole[] = ['staff_inventory', 'admin'];
const SALES: readonly StaffRole[] = ['staff_sales', 'admin'];
const ADMIN: readonly StaffRole[] = ['admin'];

/** Every staff page that is not of one record, who may open it, and its name in the menu. */
const PAGES: readonly { path: string; roles: readonly StaffRole[]; menu?: string }[] = [
  { path: '/admin', roles: EVERYBODY, menu: 'Dashboard' },
  { path: '/admin/orders', roles: ORDER_READ_ROLES, menu: 'Orders' },
  { path: '/admin/shipments', roles: ORDER_READ_ROLES, menu: 'Shipments' },
  { path: '/admin/returns', roles: ORDER_READ_ROLES, menu: 'Returns' },
  { path: '/admin/quotes', roles: QUOTE_READ_ROLES, menu: 'Quotes' },
  { path: '/admin/catalogue', roles: CATALOGUE, menu: 'Products' },
  { path: '/admin/categories', roles: CATALOGUE, menu: 'Categories' },
  { path: '/admin/brands', roles: CATALOGUE, menu: 'Brands' },
  { path: '/admin/collections', roles: CATALOGUE, menu: 'Collections' },
  { path: '/admin/inventory', roles: INVENTORY, menu: 'Inventory' },
  { path: '/admin/suppliers', roles: INVENTORY, menu: 'Suppliers' },
  { path: '/admin/delivery', roles: INVENTORY, menu: 'Delivery areas' },
  { path: '/admin/customers', roles: CUSTOMER_READ_ROLES, menu: 'Customers' },
  { path: '/admin/businesses', roles: SALES, menu: 'Businesses' },
  { path: '/admin/settings', roles: ADMIN, menu: 'Settings' },
  { path: '/admin/reports', roles: REPORT_PAGE_ROLES, menu: 'Reports' },
  { path: '/admin/audit', roles: ADMIN, menu: 'Audit log' },
  { path: '/admin/catalogue/new', roles: CATALOGUE },
  { path: '/admin/catalogue/import', roles: CATALOGUE },
  { path: '/admin/inventory/untracked', roles: INVENTORY },
  { path: '/admin/inventory/warehouses', roles: INVENTORY },
  { path: '/admin/delivery/methods', roles: INVENTORY },
];

test.describe('gate: the staff role matrix is enforced by the server', () => {
  for (const { who, role } of STAFF) {
    test(`${who} staff: the menu, the pages and every route of the API`, async ({ page }) => {
      test.setTimeout(120_000);
      await signInAsDemo(page, DEMO[who]);

      // The menu offers the pages the role may open and no other.
      await openPage(page, '/admin');
      if (isPhone()) await page.getByText('Back office menu', { exact: true }).click();
      const menu = page.getByRole('navigation', {
        name: isPhone() ? 'Back office menu' : 'Back office',
        exact: true,
      });
      await expect(menu.getByRole('link')).toHaveText(
        PAGES.filter(({ menu: name, roles }) => name !== undefined && roles.includes(role)).map(
          ({ menu: name }) => name ?? '',
        ),
      );

      // Every address, typed in: the page, or the designed refusal.
      for (const { path, roles } of PAGES) {
        const response = await page.request.get(path, { maxRedirects: 0 });
        expect(response.status(), path).toBe(roles.includes(role) ? 200 : 403);
        expect((await response.text()).includes(REFUSED), path).toBe(!roles.includes(role));
      }
      const refused = PAGES.find(({ roles }) => !roles.includes(role));
      if (refused !== undefined) {
        expect((await openPage(page, refused.path))?.status()).toBe(403);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(REFUSED);
        await expect(page.getByRole('banner')).toContainText('Back office');
      }

      // Every route of the API, asked directly with a good form token.
      const token = await apiToken(page.request);
      for (const route of STAFF_API) {
        const allowed = route.roles.includes(role);
        if (!allowed) {
          const response = await callRoute(page.request, route, token);
          expect(response.status(), route.key).toBe(403);
          expect(await codeOf(response), route.key).toBe('FORBIDDEN');
        } else if (route.method === 'GET') {
          // Only counted: a report that is made is recorded.
          const address = `${route.address}${route.address.includes('/exports/') ? '?check=1' : ''}`;
          const response = await callRoute(page.request, { ...route, address }, token);
          expect([200, 404, 422], `${route.key}: ${response.status()}`).toContain(
            response.status(),
          );
        } else {
          // A change the role may make is refused all the same without the form token.
          const response = await callRoute(page.request, route, null);
          expect(response.status(), route.key).toBe(403);
          expect(await codeOf(response), route.key).toBe('CSRF_FAILED');
        }
      }
    });
  }

  test('a customer and a visitor get nothing from any staff route', async ({ page, request }) => {
    await createSignedInAccount(page);
    const token = await apiToken(page.request);
    const visitorToken = await apiToken(request);
    for (const route of STAFF_API) {
      const customer = await callRoute(page.request, route, token);
      expect(customer.status(), route.key).toBe(403);
      expect(await codeOf(customer), route.key).toBe('FORBIDDEN');
      const visitor = await callRoute(request, route, visitorToken);
      expect(visitor.status(), route.key).toBe(401);
    }
    // The file of a report is an address of the site, and as closed.
    const file = '/admin/reports/orders/file.csv';
    expect((await page.request.get(file, { maxRedirects: 0 })).status()).toBe(403);
    const sentAway = await request.get(file, { maxRedirects: 0 });
    expect(sentAway.status()).toBe(302);
    expect(sentAway.headers().location).toBe(`/login?next=${encodeURIComponent(file)}`);
  });

  test('who may only read a record sees no control, and a form posted past the page is refused', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const shop = await openShop();
    const { customerId, order } = await paidOrder(page, shop);
    const pages: Page[] = [];
    const as = async (who: StaffName) => {
      const opened = await staffPage(browser, who);
      pages.push(opened);
      return opened;
    };
    const orderPath = `/admin/orders/${order.id}`;
    const customerPath = `/admin/customers/${customerId}`;
    const orderStatus = () =>
      asStaff('admin', (context) => read<{ status: string }>(context, orderPath)).then(
        ({ status }) => status,
      );

    try {
      // Support staff read an order and write notes about it. That is all.
      const support = await as('support');
      expect((await openPage(support, orderPath))?.status()).toBe(200);
      const main = support.getByRole('main');
      await expect(main).toContainText('Only order staff and administrators can move an order on');
      await expect(main.getByRole('button')).toHaveText(['Add the note']);

      const supportToken = await formToken(support);
      for (const intent of [
        'start-packing',
        'ship',
        'deliver',
        'cancel',
        'refund',
        'hand-to-simulator',
        'advance-simulated',
        'give-up-shipment',
      ]) {
        const response = await postForm(support, orderPath, intent, supportToken, {
          reason: 'Posted past the page',
          note: 'Posted past the page',
          kind: 'in_transit',
        });
        expect(response.status(), intent).toBe(403);
      }
      expect(await orderStatus()).toBe('confirmed');

      // Order and sales staff read a customer; only an administrator suspends one.
      for (const who of ['orders', 'sales'] as const) {
        const reader = await as(who);
        expect((await openPage(reader, customerPath))?.status()).toBe(200);
        await expect(reader.getByRole('main').getByRole('button')).toHaveText(['Add the note']);
        const token = await formToken(reader);
        const response = await postForm(reader, customerPath, 'suspend', token, {
          reason: 'Posted past the page',
        });
        expect(response.status(), who).toBe(403);
      }
      expect((await page.request.get('/account', { maxRedirects: 0 })).status()).toBe(200);

      // Sales staff may not open the order at all, by page or by posting to it.
      const sales = pages.at(-1) as Page;
      expect((await sales.request.get(orderPath)).status()).toBe(403);
      const salesToken = await formToken(sales);
      expect((await postForm(sales, orderPath, 'start-packing', salesToken)).status()).toBe(403);

      // Order staff may pack it, but not with a form that has no token or a made-up one.
      const orders = await as('orders');
      for (const token of ['', 'made-up']) {
        const response = await postForm(orders, orderPath, 'start-packing', token);
        expect(response.status()).toBeGreaterThanOrEqual(400);
        expect(response.status()).toBeLessThan(500);
      }
      expect(await orderStatus()).toBe('confirmed');
      const good = await postForm(orders, orderPath, 'start-packing', await formToken(orders));
      expect(good.status()).toBe(200);
      expect(await orderStatus()).toBe('processing');
    } finally {
      for (const opened of pages) await opened.context().close();
      await staffCancel(order.id);
      await closeShop(shop);
    }
  });
});

// --- The dashboard ---------------------------------------------------------------------------

/** What the dashboard on this page says for one figure. */
async function figureOn(page: Page, key: DashboardFigureKey): Promise<number> {
  const tile = page.getByTestId(`figure-${key}`);
  const name = (await tile.getByRole('link').innerText()).replace(/\s+/g, ' ').trim();
  const { label } = DASHBOARD_FIGURES[key];
  expect(name.endsWith(label), `${name} / ${label}`).toBe(true);
  return Number(name.slice(0, -label.length).trim());
}

/**
 * The figure on the dashboard together with the orders it counts. Other tests place and move
 * orders meanwhile, so it is read between two readings of the list until those agree.
 */
async function reconciled(page: Page, key: DashboardFigureKey) {
  const list = apiListOf(DASHBOARD_FIGURES[key].href);
  let settled: { figure: number; ids: string[] } | undefined;
  await expect(async () => {
    const before = await idsOf(page.request, list);
    await openPage(page, '/admin');
    const figure = await figureOn(page, key);
    const after = await idsOf(page.request, list);
    expect(after).toEqual(before);
    expect(figure).toBe(before.length);
    settled = { figure, ids: before };
  }).toPass({ timeout: 45_000 });
  if (settled === undefined) throw new Error('unreachable');
  return settled;
}

test.describe('gate: the dashboard reconciles with the database', () => {
  test('every figure is the total of the list it leads to', async ({ page }) => {
    test.setTimeout(180_000);
    const problems = watchForProblems(page);
    await signInAsDemo(page, DEMO.admin);
    await openPage(page, '/admin');
    const main = page.getByRole('main');
    await expect(main.locator('[data-testid^="figure-"]')).toHaveCount(
      DASHBOARD_FIGURE_KEYS.length,
    );
    // Numbers of records only: no chart, no money, no percentage, and each says what it counts.
    await expect(main.locator('canvas, img, svg[role="img"]')).toHaveCount(0);
    expect(await main.innerText()).not.toMatch(/₹|%|\btoday\b|\bthis (week|month)\b/i);
    await expect(main).toContainText('Counted on');
    for (const key of DASHBOARD_FIGURE_KEYS) {
      await expect(page.getByTestId(`figure-${key}`)).toContainText(DASHBOARD_FIGURES[key].counts);
    }
    await expectSound(page);
    await screenshot(page, 'staff-dashboard-figures');

    for (const key of DASHBOARD_FIGURE_KEYS) {
      const { href } = DASHBOARD_FIGURES[key];
      await expect(async () => {
        await openPage(page, '/admin');
        const figure = await figureOn(page, key);
        await page.getByTestId(`figure-${key}`).getByRole('link').click();
        await expect(page).toHaveURL(`${siteOrigin()}${href}`);
        expect(await totalOnPage(page), `the page ${href}`).toBe(figure);
        const { total } = await read<{ total: number }>(page.request, apiListOf(href));
        expect(total, `the API's list for ${href}`).toBe(figure);
      }, key).toPass({ timeout: 45_000 });
    }
    expect(unexpected(problems)).toEqual([]);
  });

  test('an order moves the figures by exactly one as it is paid for, packed and cancelled', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const staff = await staffPage(browser, 'orders');
    const shop = await openShop();
    let orderId: string | undefined;
    try {
      const { order } = await paidOrder(page, shop);
      orderId = order.id;
      const without = (ids: readonly string[]) => ids.filter((id) => id !== order.id).length;

      // Paid for: one of the orders to pack is this one, and the figure would be one less
      // without it.
      const paid = await reconciled(staff, 'orders_to_pack');
      expect(paid.ids).toContain(order.id);
      expect(paid.figure - without(paid.ids)).toBe(1);
      // The order holds a sample product, and the figure says that it counts sample data.
      await expect(staff.getByTestId('figure-orders_to_pack')).toContainText('Includes demo data');
      expect((await reconciled(staff, 'orders_packing')).ids).not.toContain(order.id);

      await openPage(staff, `/admin/orders/${order.id}`);
      await staff.getByRole('button', { name: 'Start packing' }).click();
      await expect(done(staff, 'Packing has started.')).toBeVisible();
      expect((await reconciled(staff, 'orders_to_pack')).ids).not.toContain(order.id);
      const packing = await reconciled(staff, 'orders_packing');
      expect(packing.ids).toContain(order.id);
      expect(packing.figure - without(packing.ids)).toBe(1);

      await staffCancel(order.id);
      expect((await reconciled(staff, 'orders_packing')).ids).not.toContain(order.id);
    } finally {
      if (orderId !== undefined) await staffCancel(orderId);
      await staff.context().close();
      await closeShop(shop);
    }
  });

  test('each role is shown the figures whose lists it may open, and no other', async ({
    browser,
  }) => {
    for (const { who, role } of STAFF) {
      const page = await staffPage(browser, who);
      await openPage(page, '/admin');
      const shown = await page
        .getByRole('main')
        .locator('[data-testid^="figure-"]')
        .evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-testid')));
      expect(shown, who).toEqual(
        DASHBOARD_FIGURE_KEYS.filter((key) => dashboardFigureRoles(key).includes(role)).map(
          (key) => `figure-${key}`,
        ),
      );
      await page.context().close();
    }
  });
});

// --- Customers and support notes -------------------------------------------------------------

test.describe('customers', () => {
  test('are found by name, email address and order number, a page at a time', async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watchForProblems(page);
    // Twenty-six accounts with a name of their own: one more than a page holds.
    const name = `Pagetest ${tag()}`;
    const accounts = [];
    for (let made = 0; made < 26; made += 1) accounts.push(await registerAccount(name));

    await signInAsDemo(page, DEMO.support);
    await openPage(page, '/admin/customers');
    await expect(
      page.getByRole('heading', { name: 'Nobody has been looked up yet' }),
    ).toBeVisible();
    const search = page.getByRole('search', { name: 'Customers' });
    const box = search.getByLabel('Find a customer');
    const find = search.getByRole('button', { name: 'Find' });

    await box.fill('z');
    await find.click();
    await expect(box).toHaveAttribute('aria-invalid', 'true');
    await expect(search).toContainText('Type at least 2 characters');

    await box.fill(name.toLowerCase());
    await search.getByLabel('Account').selectOption('active');
    await find.click();
    await expect(page).toHaveURL(/\/admin\/customers\?q=pagetest\+[0-9a-f]{8}&status=active$/);
    await expect(page.getByRole('table').locator('caption')).toHaveText(
      `26 accounts: Active, matching "${name.toLowerCase()}"`,
    );
    await expect(page.getByRole('row')).toHaveCount(26);
    await expect(page.getByRole('row').nth(1)).toContainText('Not confirmed yet');
    await expectSound(page);

    await page
      .getByRole('navigation', { name: 'Customers: pages' })
      .getByRole('link', { name: 'Next' })
      .click();
    await expect(page).toHaveURL(/status=active&page=2$/);
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(box).toHaveValue(name.toLowerCase());

    // Past the last page, and nobody at all.
    await openPage(page, `/admin/customers?q=${encodeURIComponent(name)}&page=9`);
    await expect(
      page.getByRole('heading', { name: 'This page of the list is empty' }),
    ).toBeVisible();
    await openPage(page, `/admin/customers?q=${encodeURIComponent(name)}&status=suspended`);
    await expect(page.getByRole('heading', { name: 'No customer matches' })).toBeVisible();
    await page.getByRole('link', { name: 'Start a new search' }).click();
    await expect(page).toHaveURL(/\/admin\/customers$/);

    // One account by its email address, and on to its page.
    const { email } = accounts[0] ?? { email: '' };
    await box.fill(email);
    await find.click();
    await page.getByRole('link', { name }).click();
    await expect(page).toHaveURL(/\/admin\/customers\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    expect(unexpected(problems)).toEqual([]);
  });

  test('are shown as far as the reader’s role goes, and nothing private to anybody', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const shop = await openShop();
    const { email, customerId, order } = await paidOrder(page, shop);
    const path = `/admin/customers/${customerId}`;
    const support = await staffPage(browser, 'support');
    const sales = await staffPage(browser, 'sales');
    try {
      const { orderNumber } = order;
      // Support staff find the buyer by the order number, and see the order.
      await openPage(support, `/admin/customers?q=${orderNumber}`);
      await support.getByRole('link', { name: BUYER_NAME }).click();
      await expect(support).toHaveURL(new RegExp(`${path}$`));
      await expect(region(support, 'Account')).toContainText(email);
      const orders = region(support, 'Orders');
      await expect(orders.getByRole('row').filter({ hasText: orderNumber })).toContainText('Demo');
      await expect(region(support, 'Returns')).toContainText('has asked for no return');
      await expect(region(support, 'Quotations')).toContainText('has asked for no quotation');
      await orders.getByRole('link', { name: "Open this customer's orders as a list" }).click();
      await expect(support).toHaveURL(new RegExp(`/admin/orders\\?buyerId=${customerId}$`));
      await expect(support.getByRole('main')).toContainText(
        `Only the orders of ${BUYER_NAME} are listed`,
      );
      expect(await totalOnPage(support)).toBe(1);
      await support.getByRole('link', { name: 'Open the customer' }).click();
      await expect(support).toHaveURL(new RegExp(`${path}$`));

      // Sales staff do not read orders: no section, and an order number finds nobody.
      await openPage(sales, `/admin/customers?q=${orderNumber}`);
      await expect(sales.getByRole('heading', { name: 'No customer matches' })).toBeVisible();
      await openPage(sales, path);
      await expect(region(sales, 'Account')).toContainText(email);
      await expect(region(sales, 'Business')).toBeVisible();
      for (const name of ['Orders', 'Returns']) await expect(region(sales, name)).toHaveCount(0);
      expect(await sales.content()).not.toContain(orderNumber);

      // The street, the phone number and how the account signs in are on nobody's page.
      for (const reader of [support, sales]) {
        await openPage(reader, path);
        expect(await reader.content()).not.toMatch(
          /9876543210|14 Mill Road|Cartpur|two-step|password (hash|was)|last signed in/i,
        );
        await expectSound(reader);
      }

      // Nobody else may look customers up; an id nobody has is not found.
      for (const who of ['catalogue', 'inventory'] as const) {
        await asStaff(who, async (context) => {
          expect((await context.get(`${siteOrigin()}${path}`)).status(), who).toBe(403);
        });
      }
      for (const unknown of [`/admin/customers/${randomUUID()}`, '/admin/customers/not-an-id']) {
        expect((await openPage(support, unknown))?.status()).toBe(404);
        await expect(support.getByRole('heading', { level: 1 })).toHaveText('Page not found');
      }
    } finally {
      await support.context().close();
      await sales.context().close();
      await staffCancel(order.id);
      await closeShop(shop);
    }
  });

  test('support notes are kept in order with their author, never changed, and never reach the customer or the audit log', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const shop = await openShop();
    const { email, customerId, order } = await paidOrder(page, shop);
    const support = await staffPage(browser, 'support');
    const problems = watchForProblems(support);
    const secret = `Marigold ${tag()}`;
    const first = `${secret}: rang about the lid.\n<b>Wants a call</b> before noon.`;
    try {
      for (const record of [`/admin/customers/${customerId}`, `/admin/orders/${order.id}`]) {
        await openPage(support, record);
        const notes = region(support, 'Support notes');
        await expect(notes).toContainText('Nobody has written a note');
        await expect(notes).toContainText('never shown or sent to the customer');
        const box = notes.getByLabel('New note');

        await box.fill('ab');
        await notes.getByRole('button', { name: 'Add the note' }).click();
        await expect(box).toHaveAttribute('aria-invalid', 'true');
        await expect(notes).toContainText('Write at least 3 characters');

        await box.fill(first);
        await notes.getByRole('button', { name: 'Add the note' }).click();
        await expect(done(support, 'The note has been added.')).toBeVisible();
        await expect(box).toHaveValue('');
        await expect(notes).toContainText('1 note');

        // A colleague adds another: the newest is on top, each with its author.
        await asStaff('orders', (context) =>
          sent(context, 'POST', `${record}/notes`, { body: `${secret}: sorted out` }),
        );
        await openPage(support, record);
        const items = notes.getByRole('listitem');
        await expect(items).toHaveCount(2);
        await expect(items.nth(0)).toContainText(DEMO.orders.name);
        await expect(items.nth(0)).toContainText('sorted out');
        await expect(items.nth(1)).toContainText(DEMO.support.name);
        // Plain text: the tags are read as they were typed.
        await expect(items.nth(1)).toContainText('<b>Wants a call</b> before noon.');
        await expect(items.nth(1).locator('b')).toHaveCount(0);

        // Nothing changes or removes a note, on the page or behind it.
        await expect(items.getByRole('button')).toHaveCount(0);
        await expect(items.getByRole('link')).toHaveCount(0);
        await expect(notes.getByRole('button')).toHaveText(['Add the note']);
        const { items: stored } = await read<{ items: { id: string }[] }>(
          support.request,
          `${record}/notes`,
        );
        for (const method of ['PUT', 'PATCH', 'DELETE'] as const) {
          const path = `${record}/notes/${stored[0]?.id}`;
          expect((await send(support.request, method, path, { body: 'Changed' })).status()).toBe(
            404,
          );
        }
      }
      await expectSound(support);

      // More notes than a page holds are paged.
      await asStaff('support', async (context) => {
        for (let number = 1; number <= 19; number += 1) {
          await sent(context, 'POST', `/admin/customers/${customerId}/notes`, {
            body: `Further note ${number}`,
          });
        }
      });
      await openPage(support, `/admin/customers/${customerId}`);
      const notes = region(support, 'Support notes');
      await expect(notes.getByText('21 notes')).toBeVisible();
      await notes.getByRole('link', { name: 'Next' }).click();
      await expect(support).toHaveURL(/\?notes=2#notes$/);
      await expect(notes).toContainText('rang about the lid');

      // The customer is told of none of it.
      for (const path of ['/account', `/account/orders/${order.id}`, '/account/profile']) {
        expect(await (await page.request.get(path)).text(), path).not.toContain('Marigold');
      }
      for (const path of ['/me', `/me/orders/${order.id}`]) {
        expect(JSON.stringify(await read(page.request, path)), path).not.toContain('Marigold');
      }
      // A note is its own record of who wrote it; the audit log holds nothing of its text.
      const log = await asStaff('admin', (context) =>
        read<{ items: unknown[] }>(context, '/admin/audit?pageSize=100'),
      );
      expect(JSON.stringify(log.items)).not.toMatch(new RegExp(`Marigold|${email}`));
      expect(unexpected(problems)).toEqual([]);
    } finally {
      await support.context().close();
      await staffCancel(order.id);
      await closeShop(shop);
    }
  });

  test('an administrator suspends an account and reinstates it, each with a reason in the audit log', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const account = await createSignedInAccount(page, 'Paused Person');
    const { id } = await read<{ id: string }>(page.request, '/me');
    const path = `/admin/customers/${id}`;
    const admin = await staffPage(browser, 'admin');
    const stale = await staffPage(browser, 'admin');
    const mark = tag();
    try {
      await openPage(admin, path);
      await openPage(stale, path);
      const suspend = region(admin, 'Suspend the account');
      await suspend.getByRole('button', { name: 'Suspend the account' }).click();
      await expect(suspend.getByLabel('Reason for suspending')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      await suspend.getByLabel('Reason for suspending').fill(`Disputed orders ${mark}`);
      await suspend.getByRole('button', { name: 'Suspend the account' }).click();
      await expect(done(admin, 'The account has been suspended.')).toBeVisible();
      await expect(region(admin, 'Account')).toContainText('Suspended: cannot sign in');

      // Signed out at once, and the password no longer opens the account.
      expect((await page.request.get('/account', { maxRedirects: 0 })).status()).toBe(302);
      const attempt = await apiSend(page.request, 'POST', '/auth/session', {
        email: account.email,
        password: PASSWORD,
      });
      expect(attempt.status()).toBeGreaterThanOrEqual(400);

      // A colleague whose page is out of date is told, and sees the account as it is.
      const late = region(stale, 'Suspend the account');
      await late.getByLabel('Reason for suspending').fill('Also decided this');
      await late.getByRole('button', { name: 'Suspend the account' }).click();
      await expect(stale.getByRole('main')).toContainText('This account is already suspended.');
      await expect(region(stale, 'Reinstate the account')).toBeVisible();

      const reinstate = region(admin, 'Reinstate the account');
      await reinstate.getByLabel('Reason for reinstating').fill(`Settled by a call ${mark}`);
      await reinstate.getByRole('button', { name: 'Reinstate the account' }).click();
      await expect(done(admin, 'The account has been reinstated.')).toBeVisible();
      await signIn(page, account.email);
      expect((await page.request.get('/account', { maxRedirects: 0 })).status()).toBe(200);

      await openPage(admin, `/admin/audit?targetId=${id}&targetType=user`);
      const rows = admin.getByRole('row');
      await expect(rows.filter({ hasText: `Disputed orders ${mark}` })).toContainText(
        'Account suspended by an administrator',
      );
      await expect(rows.filter({ hasText: `Settled by a call ${mark}` })).toContainText(
        'Account reinstated by an administrator',
      );
      expect(await admin.getByRole('table').innerText()).not.toMatch(
        new RegExp(`${account.email}|Paused Person`),
      );

      // An account with a staff role is dealt with on the staff page.
      await openPage(admin, `/admin/customers?q=${DEMO.sales.email}`);
      await expect(admin.getByRole('row').nth(1)).toContainText('Also staff');
      await admin.getByRole('link', { name: DEMO.sales.name }).click();
      const section = region(admin, 'Suspend the account');
      await expect(section).toContainText('This account holds a staff role');
      await expect(section.getByRole('button')).toHaveCount(0);
      const staffId = new URL(admin.url()).pathname.split('/').pop();
      const refused = await send(
        admin.request,
        'POST',
        `/admin/customers/${String(staffId)}/suspend`,
        { reason: 'Posted past the page' },
      );
      expect(refused.status()).toBe(409);
    } finally {
      await admin.context().close();
      await stale.context().close();
    }
  });
});

// --- Reports ---------------------------------------------------------------------------------

const today = () => new Date().toISOString().slice(0, 10);

test.describe('gate: exports are authorised', () => {
  test('each role is offered its own reports, and every other file is refused at its address', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    for (const { who, role } of STAFF) {
      const page = await staffPage(browser, who);
      const mine = EXPORT_REPORTS.filter((report) => exportReportRoles(report).includes(role));
      const response = await openPage(page, '/admin/reports');
      expect(response?.status(), who).toBe(mine.length === 0 ? 403 : 200);
      if (mine.length > 0) {
        await expect(page.getByRole('main').getByRole('heading', { level: 2 }), who).toHaveText(
          mine.map((report) => EXPORT_REPORT_INFO[report].label),
        );
        // Nothing to download before the rows were counted.
        await expect(page.getByRole('link', { name: /Download/ })).toHaveCount(0);
      }
      for (const report of EXPORT_REPORTS.filter((one) => !mine.includes(one))) {
        const file = await page.request.get(`/admin/reports/${report}/file.csv`);
        expect(file.status(), `${who}: ${report}`).toBe(403);
        expect(file.headers()['content-type'] ?? '', `${who}: ${report}`).not.toContain('csv');
        const direct = await page.request.get(`/api/v1/admin/exports/${report}`);
        expect(direct.status(), `${who}: ${report}`).toBe(403);
        // Asking the page for it is as if nothing was asked.
        if (mine.length > 0) {
          await openPage(page, `/admin/reports?report=${report}`);
          await expect(page.getByRole('main').getByRole('status')).toHaveCount(0);
        }
      }
      if (mine.length > 0) {
        expect((await page.request.get('/admin/reports/made-up/file.csv')).status()).toBe(404);
      }
      await page.context().close();
    }
  });

  test('a report is counted, taken away as a file, and recorded in the audit log', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const shop = await openShop();
    const { email, order } = await paidOrder(page, shop, 2);
    const staff = await staffPage(browser, 'orders');
    const problems = watchForProblems(staff);
    const admin = await staffPage(browser, 'admin');
    const entries = async () =>
      (
        await read<{ total: number }>(
          admin.request,
          '/admin/audit?action=report.exported&targetId=orders&targetType=report',
        )
      ).total;
    try {
      await openPage(staff, '/admin/reports');
      await expectSound(staff);
      const report = region(staff, 'Orders');
      const day = today();
      await report.getByLabel('First day').fill(day);
      await report.getByLabel('Last day').fill(day);
      await report.getByLabel('Order status').selectOption('confirmed');
      const before = await entries();
      await report.getByRole('button', { name: /^Count the rows/ }).click();
      await expect(staff).toHaveURL(
        `${siteOrigin()}/admin/reports?report=orders&from=${day}&to=${day}&status=confirmed#orders`,
      );
      await expect(report.getByRole('status')).toContainText(/The file would have \d+ rows?/);
      // Counting is not taking away.
      expect(await entries()).toBe(before);

      const [download] = await Promise.all([
        staff.waitForEvent('download'),
        report.getByRole('link', { name: /^Download the file/ }).click(),
      ]);
      expect(download.suggestedFilename()).toBe(`orders-confirmed-${day}-to-${day}.csv`);
      const text = await readFile(await download.path(), 'utf8');
      const [header, ...rows] = rowsOf(text);
      expect(header).toEqual(EXPORT_REPORT_INFO.orders.columns);
      for (const row of rows) {
        expect(row).toHaveLength(header?.length ?? 0);
        expect(row[2]).toBe('confirmed');
        expect(row[1]?.slice(0, 10)).toBe(day);
      }
      const mine = Object.fromEntries(
        (header ?? []).map((name, index) => [
          name,
          rows.find((row) => row[0] === order.orderNumber)?.[index],
        ]),
      );
      expect(mine).toMatchObject({
        order_number: order.orderNumber,
        lines: '1',
        packs: '2',
        subtotal_inr: '420.00',
        subtotal_paise: '42000',
        delivery_paise: '6000',
        total_inr: '480.00',
        total_paise: '48000',
        pin_code: shop.pincode,
        demo: 'yes',
      });
      // No name, email address, phone number or street of anybody.
      expect(text).not.toMatch(new RegExp(`${email}|@|Asha Verma|${BUYER_NAME}|9876543210|Mill`));

      // The log says who took what, with which choices and how many rows; never what was in it.
      expect(await entries()).toBeGreaterThan(before);
      await openPage(admin, '/admin/audit?action=report.exported');
      const entry = admin
        .getByRole('row')
        .filter({ hasText: DEMO.orders.email })
        .filter({ hasText: `from: ${day}` })
        .filter({ hasText: 'status: confirmed' })
        .first();
      await expect(entry).toContainText('Report taken away as a file');
      await expect(entry).toContainText('report: orders');
      await expect(entry).toContainText(/rows: \d+/);
      await expect(entry).not.toContainText(order.orderNumber);

      // The file is kept by no cache.
      const again = await staff.request.get(`/admin/reports/orders/file.csv?from=${day}&to=${day}`);
      expect(again.headers()).toMatchObject({
        'content-type': 'text/csv; charset=utf-8',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      });
      expect(unexpected(problems)).toEqual([]);
    } finally {
      await staff.context().close();
      await admin.context().close();
      await staffCancel(order.id);
      await closeShop(shop);
    }
  });

  test('the rejected rows of an import are a file with the same headers', async ({ page }) => {
    await signInAsDemo(page, DEMO.catalogue);
    await openPage(page, '/admin/catalogue/import');
    const check = region(page, 'Check a file');
    await check.getByLabel('CSV file').setInputFiles({
      name: `refused-${tag()}.csv`,
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'product_title,category,sku,variant_name,pack_quantity,pack_unit,price,demo',
          `Zzq priceless,storage-shelving,DEMO-E2E-${tag()},,1,piece,free,yes`,
        ].join('\n'),
      ),
    });
    await check.getByRole('button', { name: 'Check the file' }).click();
    // Nothing is imported: the one row is rejected.
    await expect(page).toHaveURL(/\/admin\/catalogue\/import\/[0-9a-f-]{36}$/);
    const file = await page.request.get(`${new URL(page.url()).pathname}/rejected.csv`);
    expect(file.status()).toBe(200);
    expect(file.headers()).toMatchObject({
      'content-type': 'text/csv; charset=utf-8',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
  });

  test('a choice that makes no sense is said beside its box, and no file is made of it', async ({
    page,
  }) => {
    await signInAsDemo(page, DEMO.orders);
    await openPage(page, '/admin/reports?report=orders&from=2026-05-02&to=2026-05-01');
    const report = region(page, 'Orders');
    await expect(report.getByLabel('Last day')).toHaveAttribute('aria-invalid', 'true');
    await expect(report).toContainText('The last day cannot be before the first');
    await expect(page.getByRole('link', { name: /Download/ })).toHaveCount(0);
    await expectSound(page);

    await openPage(page, '/admin/reports?report=returns&status=made-up');
    await expect(region(page, 'Returns')).toContainText('Choose one of the list');

    // The file's own address leads back to the page that says why.
    const file = await page.request.get(
      '/admin/reports/orders/file.csv?from=2026-05-02&to=2026-05-01',
      { maxRedirects: 0 },
    );
    expect(file.status()).toBe(302);
    expect(file.headers().location).toContain('/admin/reports?report=orders');

    // Days on which nothing was sold.
    await openPage(page, '/admin/reports?report=orders&from=2020-01-01&to=2020-01-02');
    await expect(report.getByRole('status')).toContainText('No row fits what is chosen');
    await expect(page.getByRole('link', { name: /Download/ })).toHaveCount(0);

    // The stock report is of this moment: it has no days to choose.
    await signInAsDemo(page, DEMO.inventory);
    await openPage(page, '/admin/reports');
    await expect(region(page, 'Stock').getByLabel('First day')).toHaveCount(0);
    await expect(region(page, 'Stock movements').getByLabel('First day')).toBeVisible();
  });

  test('a cell that a spreadsheet would run is disarmed, and a number stays a number', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const shop = await openShop({ stock: 5 });
    await signInAsDemo(page, DEMO.inventory);
    const file = async (report: string, query = '') => {
      const response = await page.request.get(`/admin/reports/${report}/file.csv${query}`);
      expect(response.status()).toBe(200);
      return rowsOf(await response.text());
    };
    try {
      for (const name of ['=1+1 store', '+91 store', '-5 store', '- store', '@SUM store']) {
        await sent(page.request, 'PATCH', `/admin/warehouses/${shop.warehouse.id}`, {
          name,
          pincode: '560058',
          status: 'active',
        });
        const [header = [], ...rows] = await file('stock');
        const row = rows.find((cells) => cells[0] === shop.product.sku);
        expect(row?.[header.indexOf('warehouse')]).toBe(`'${name}`);
        expect(row?.[header.indexOf('available')]).toBe('5');
      }
      await sent(page.request, 'POST', `/admin/inventory/${shop.stockRecordId}/adjust`, {
        kind: 'remove',
        quantity: 2,
        reason: 'damaged',
        note: 'Dropped by a browser test',
      });
      const day = today();
      const [header = [], ...rows] = await file('stock-movements', `?from=${day}&to=${day}`);
      const changes = rows
        .filter((cells) => cells[header.indexOf('product_code')] === shop.product.sku)
        .map((cells) => cells[header.indexOf('on_hand_change')]);
      expect(changes).toEqual(['5', '-2']);
    } finally {
      await closeShop(shop);
    }
  });
});

// --- The staff lists -------------------------------------------------------------------------

/** The lists of Phase 10, the staff who read them, and what each says when nothing matches. */
const LISTS: readonly {
  path: string;
  who: StaffName;
  box: string;
  noMatch: string;
  /** A choice beside the search box that is kept with it. */
  choice?: { label: string; name: string; value: string };
  pages: string;
}[] = [
  {
    path: '/admin/orders',
    who: 'support',
    box: 'Find by part of an order reference',
    noMatch: 'No order matches',
    choice: { label: 'Status', name: 'status', value: 'cancelled' },
    pages: 'Orders',
  },
  {
    path: '/admin/shipments',
    who: 'support',
    box: "Find by part of an order reference or of the carrier's reference",
    noMatch: 'No shipment matches',
    pages: 'Shipments',
  },
  {
    path: '/admin/returns',
    who: 'support',
    box: 'Find by part of an order reference',
    noMatch: 'No return matches',
    pages: 'Returns',
  },
  {
    path: '/admin/businesses',
    who: 'sales',
    box: 'Find by name or GSTIN',
    noMatch: 'No business matches',
    pages: 'Businesses',
  },
  {
    path: '/admin/catalogue',
    who: 'catalogue',
    box: 'Find by title or product code',
    noMatch: 'No product matches',
    pages: 'Products',
  },
  {
    path: '/admin/categories',
    who: 'catalogue',
    box: 'Find by name or address',
    noMatch: 'No category matches',
    choice: { label: 'In the store', name: 'status', value: 'active' },
    pages: 'Categories',
  },
  {
    path: '/admin/brands',
    who: 'catalogue',
    box: 'Find by name',
    noMatch: 'No brand matches',
    choice: { label: 'In use or not', name: 'status', value: 'active' },
    pages: 'Brands',
  },
  {
    path: '/admin/settings',
    who: 'admin',
    box: 'Find by name or email address',
    noMatch: 'No member of staff matches',
    choice: { label: 'Holds the role', name: 'role', value: 'staff_sales' },
    pages: 'Staff',
  },
];

test.describe('the staff lists', () => {
  for (const { path, who, box, noMatch, choice, pages } of LISTS) {
    test(`${path}: search, filter and pages are in the address and work without scripts`, async ({
      page,
      browser,
    }) => {
      const plain = await staffPage(browser, who, { javaScriptEnabled: false });
      try {
        // Without scripts: the form is an ordinary one, and the page follows the address.
        await plain.goto(path);
        const search = plain.getByRole('main').getByRole('search').first();
        await search.getByLabel(box).fill('Zzz nothing has this');
        if (choice !== undefined) await search.getByLabel(choice.label).selectOption(choice.value);
        await search.getByRole('button', { name: 'Find' }).click();
        const asked = new URL(plain.url());
        expect(asked.pathname).toBe(path);
        expect(asked.searchParams.get('q')).toBe('Zzz nothing has this');
        if (choice !== undefined) {
          expect(asked.searchParams.get(choice.name)).toBe(choice.value);
          await expect(search.getByLabel(choice.label)).toHaveValue(choice.value);
        }
        await expect(search.getByLabel(box)).toHaveValue('Zzz nothing has this');
        await expect(plain.getByRole('heading', { name: noMatch })).toBeVisible();
        await plain
          .getByRole('main')
          .getByRole('link', { name: /^Show (every|everybody)/ })
          .click();
        expect(new URL(plain.url()).search).toBe('');
      } finally {
        await plain.context().close();
      }

      // With scripts, and a value that makes no sense is dropped without a word.
      const problems = watchForProblems(page);
      await signInAsDemo(page, DEMO[who]);
      const odd = await openPage(page, `${path}?status=made-up&state=made-up&page=zz`);
      expect(odd?.status()).toBe(200);
      await openPage(page, path);
      const total = await totalOnPage(page);
      const next = page
        .getByRole('navigation', { name: `${pages}: pages` })
        .getByRole('link', { name: 'Next' });
      if (path !== '/admin/categories' && total > 25) {
        await expect(page.getByRole('main').getByRole('row')).toHaveCount(26);
        await next.click();
        await expect(page).toHaveURL(new RegExp(`${path}\\?page=2$`));
        await expect(page.getByRole('main').locator('table')).toBeVisible();
      } else {
        await expect(next).toHaveCount(0);
      }
      if (path !== '/admin/categories' && total > 0) {
        await openPage(page, `${path}?page=9999`);
        await expect(
          page.getByRole('heading', { name: 'This page of the list is empty' }),
        ).toBeVisible();
      }
      expect(unexpected(problems)).toEqual([]);
    });
  }

  test('find what they hold: orders, shipments, returns, businesses, products, brands and staff', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const shop = await openShop();
    const { order } = await paidOrder(page, shop);
    const only = async (path: string, text: string) => {
      await openPage(page, path);
      expect(await totalOnPage(page), path).toBe(1);
      await expect(page.getByRole('main').getByRole('row').nth(1), path).toContainText(text);
    };
    try {
      await handOver(order.id);
      await reportProblem(order.id);
      await signInAsDemo(page, DEMO.orders);
      const part = order.orderNumber.slice(3).toLowerCase();
      await only(`/admin/orders?q=${part}`, order.orderNumber);
      await only(`/admin/orders?q=${part}&status=shipped`, order.orderNumber);
      await only(`/admin/shipments?q=${part}`, order.orderNumber);
      // The needs-review shortcut keeps the search.
      await page.getByRole('link', { name: 'Needs review' }).click();
      await expect(page).toHaveURL(/state=exception/);
      expect(new URL(page.url()).searchParams.get('q')).toBe(part);
      expect(await totalOnPage(page)).toBe(1);
      await expect(page.getByRole('main').getByRole('row').nth(1)).toContainText(
        'Could not be delivered',
      );
      await openPage(page, `/admin/returns?q=${part}`);
      await expect(page.getByRole('heading', { name: 'No return matches' })).toBeVisible();

      await signInAsDemo(page, DEMO.catalogue);
      await only(`/admin/catalogue?q=${shop.product.sku}&state=published`, 'Demo product');
      const { items } = await read<{ items: { id: string; name: string }[] }>(
        page.request,
        '/admin/categories?q=storage',
      );
      const category = items.find(({ name }) => name === 'Storage and shelving');
      await openPage(page, `/admin/catalogue?q=${shop.product.sku}`);
      await page.getByLabel('In the category').selectOption(category?.id ?? '');
      await page.getByRole('button', { name: 'Find' }).click();
      await expect(page).toHaveURL(new RegExp(`categoryId=${category?.id}`));
      expect(await totalOnPage(page)).toBe(1);
      const brand = `Zzq brand ${tag()}`;
      await sent(page.request, 'POST', '/admin/brands', { name: brand });
      await only(`/admin/brands?q=${encodeURIComponent(brand)}&status=active`, brand);

      await signInAsDemo(page, DEMO.admin);
      await openPage(page, '/admin/settings?q=demo.sales&role=staff_sales');
      await expect(page.getByRole('row').filter({ hasText: DEMO.sales.email })).toHaveCount(1);
      await openPage(page, '/admin/settings?q=demo.sales&role=staff_catalogue');
      await expect(page.getByRole('heading', { name: 'No member of staff matches' })).toBeVisible();
    } finally {
      await asStaff('orders', (context) =>
        send(context, 'POST', `/admin/orders/${order.id}/tracking/resolve`, {
          resolution: 'cancel_and_refund',
          note: 'End of the browser test',
        }),
      );
      await closeShop(shop);
    }
  });

  test('the audit log is narrowed to days and to one record, without scripts too', async ({
    page,
    browser,
  }) => {
    const shop = await openShop();
    const plain = await staffPage(browser, 'admin', { javaScriptEnabled: false });
    try {
      const { order } = await paidOrder(page, shop);
      await staffCancel(order.id);
      const about = `/admin/audit?targetType=order&targetId=${order.id}`;
      await plain.goto(about);
      const main = plain.getByRole('main');
      await expect(main).toContainText('Only the entries about one thing are listed');
      expect(await totalOnPage(plain)).toBe(1);
      const day = today();
      await plain.getByLabel('First day').fill(day);
      await plain.getByLabel('Last day').fill(day);
      await plain.getByRole('button', { name: 'Show' }).click();
      const asked = new URL(plain.url()).searchParams;
      expect(Object.fromEntries(asked)).toMatchObject({
        targetType: 'order',
        targetId: order.id,
        from: day,
        to: day,
      });
      expect(await totalOnPage(plain)).toBe(1);
      await expect(main.getByRole('row').nth(1)).toContainText('Paid order cancelled by staff');

      await plain.goto(`${about}&to=2020-01-01`);
      await expect(plain.getByRole('heading', { name: 'No entry matches' })).toBeVisible();
      await main.getByRole('link', { name: 'Show the entries about everything' }).click();
      expect(new URL(plain.url()).search).toBe('?to=2020-01-01');
    } finally {
      await plain.context().close();
      await closeShop(shop);
    }
  });
});

// --- No unused controls ----------------------------------------------------------------------

test.describe('gate: no unused controls', () => {
  test('on every staff page each control does something and each link leads somewhere', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000);
    const shop = await openShop();
    const { customerId, order } = await paidOrder(page, shop);
    const admin = await staffPage(browser, 'admin');
    const followed = new Map<string, number>();
    try {
      const records = [
        `/admin/orders/${order.id}`,
        `/admin/customers/${customerId}`,
        `/admin/catalogue/${shop.product.id}`,
        `/admin/inventory/${shop.stockRecordId}`,
        `/admin/delivery/methods/${shop.method.id}`,
        `/admin/orders?buyerId=${customerId}`,
        '/admin/customers?status=active',
        '/admin/reports?report=orders',
      ];
      for (const path of [...PAGES.map((entry) => entry.path), ...records]) {
        expect((await openPage(admin, path))?.status(), path).toBe(200);
        const found = await admin.evaluate(() => {
          const shown = (element: Element) => element.checkVisibility();
          const nameOf = (element: Element) =>
            element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
          const buttons = [...document.querySelectorAll('button')].filter(shown);
          return {
            disabled: [...document.querySelectorAll(':disabled, [aria-disabled="true"]')]
              .filter(shown)
              .map(nameOf),
            nameless: buttons.filter((button) => nameOf(button) === '').length,
            // A button here sends a form; there is nothing else for one to do.
            idle: buttons
              .filter((button) => button.form === null || button.type !== 'submit')
              .map(nameOf),
            poor: [...document.querySelectorAll('select')]
              .filter((select) => select.options.length < 2)
              .map((select) => select.name),
            unsent: [...document.querySelectorAll('main input, main select, main textarea')]
              .filter((field) => (field.getAttribute('name') ?? '') === '')
              .map((field) => field.outerHTML.slice(0, 80)),
            links: [...document.querySelectorAll('a')].map(
              (link) => link.getAttribute('href') ?? '',
            ),
          };
        });
        expect(found, path).toMatchObject({
          disabled: [],
          nameless: 0,
          idle: [],
          poor: [],
          unsent: [],
        });
        // Every kind of link is followed; of the same link to many records, three on a page.
        const kinds = new Map<string, number>();
        for (const href of new Set(found.links)) {
          expect(href, path).toMatch(/^(\/|#)/);
          const address = href.split('#')[0] ?? '';
          // Taking a report away is for the tests of the reports.
          if (address === '' || address.endsWith('file.csv') || address.includes('file.csv?')) {
            continue;
          }
          const kind = address.replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}|=[^&]+/g, '*');
          const seen = kinds.get(kind) ?? 0;
          kinds.set(kind, seen + 1);
          if (seen >= 3 || followed.has(address)) continue;
          const response = await admin.request.get(address);
          followed.set(address, response.status());
          expect(response.status(), `${address}, linked from ${path}`).toBe(200);
        }
      }
      expect(followed.size).toBeGreaterThan(PAGES.length);
    } finally {
      await admin.context().close();
      await staffCancel(order.id);
      await closeShop(shop);
    }
  });
});

test('signing in through the form takes staff to the dashboard and a customer to the account', async ({
  page,
}) => {
  const customer = await createAccount();
  for (const [email, password, landing] of [
    [DEMO.support.email, DEMO_PASSWORD, /\/admin$/],
    [customer.email, PASSWORD, /\/account$/],
  ] as const) {
    await page.context().clearCookies();
    await openPage(page, '/login');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('main').getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(landing);
  }
});
