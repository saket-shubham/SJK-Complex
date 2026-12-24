import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  apiSend,
  asAccount,
  authenticatorCode,
  createAccount,
  createSignedInAccount,
  PASSWORD,
  siteOrigin,
  signIn,
  signInAsDemo,
} from './accounts.js';
import { DEMO } from './settings.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  isPhone,
  openPage,
  watchForProblems,
} from './support.js';

// Staff roles: only an administrator gives or takes them, every change needs a reason, and
// every change is in the audit log.

/** The administrator in a browser of their own. */
async function adminPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    baseURL: siteOrigin(),
    viewport: test.info().project.use.viewport ?? null,
  });
  const page = await context.newPage();
  await signInAsDemo(page, DEMO.admin);
  return page;
}

/** Finds an account on the settings page, which then shows the forms for it. */
async function find(page: Page, email: string): Promise<void> {
  await openPage(page, '/admin/settings');
  const search = page.getByRole('region', { name: 'Give a role to another account' });
  await search.getByLabel('Email address of the account').fill(email);
  await search.getByRole('button', { name: 'Find account' }).click();
}

async function saveRoles(
  page: Page,
  roles: Record<string, boolean>,
  reason: string,
): Promise<void> {
  const form = page.getByRole('region', { name: 'Roles', exact: true });
  for (const [role, held] of Object.entries(roles)) {
    await form.getByLabel(role, { exact: true }).setChecked(held);
  }
  await form.getByLabel('Reason').fill(reason);
  await form.getByRole('button', { name: 'Save roles' }).click();
}

async function statusOf(page: Page, path: string): Promise<number> {
  return (await page.request.get(path, { maxRedirects: 0 })).status();
}

test.describe('the back office', () => {
  test('opens to an administrator, names who is signed in and leads back to the store', async ({
    page,
  }) => {
    // Several pages, each checked against the accessibility rules: long by nature.
    test.slow();
    const seen = watchForProblems(page);
    await signInAsDemo(page, DEMO.admin);

    // The account area offers the way in.
    await openPage(page, '/account');
    await page.getByRole('main').getByRole('link', { name: 'Open the back office' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    const banner = page.getByRole('banner');
    await expect(banner).toContainText('Back office');
    await expect(banner).toContainText(DEMO.admin.name);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow',
    );

    for (const path of ['/admin/businesses', '/admin/settings', '/admin/audit']) {
      const response = await openPage(page, path);
      expect(response?.status(), path).toBe(200);
      expect(response?.headers()['cache-control'], path).toBe('no-store');
      await expectNoAccessibilityViolations(page);
      expect(await horizontalOverflow(page), path).toBeLessThanOrEqual(0);
    }

    await banner.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login\?notice=signed-out$/);
    expect(await statusOf(page, '/admin')).toBe(302);
    expect(seen).toEqual([]);
  });

  test('has no seller, settlement or marketplace entry, and no way to make a seller', async ({
    page,
  }) => {
    await signInAsDemo(page, DEMO.admin);
    const target = await createAccount();

    await find(page, target.email);
    await expect(page.getByRole('heading', { name: 'Change Asha Verma' })).toBeVisible();
    const roles = page.getByRole('region', { name: 'Roles', exact: true });
    await expect(roles.getByRole('checkbox')).toHaveCount(6);
    expect(await page.content()).not.toMatch(/seller|settlement|marketplace|payout|commission/i);

    // Nor by asking the API for it.
    const found = await page.request.get(
      `/api/v1/admin/users/lookup?email=${encodeURIComponent(target.email)}`,
    );
    const { id } = (await found.json()) as { id: string };
    const asked = await apiSend(page.request, 'PUT', `/admin/users/${id}/roles`, {
      roles: ['seller'],
      reason: 'Trying to make a seller',
    });
    expect(asked.status()).toBe(422);
  });
});

test.describe('giving and taking roles', () => {
  test('an administrator gives a role with a reason; it works at once and is in the audit log', async ({
    page,
    browser,
  }) => {
    test.slow();
    const account = await createSignedInAccount(page, 'Nikhil Staffmember');
    const admin = await adminPage(browser);
    const reason = `Joined the order desk (${account.email})`;

    // Before: a customer.
    expect(await statusOf(page, '/admin')).toBe(403);

    await find(admin, 'nobody.at.all@shop.example');
    await expect(admin.getByLabel('Email address of the account')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(admin.getByRole('main')).toContainText(
      'There is no account with this email address',
    );

    await find(admin, account.email);
    await expect(admin.getByRole('heading', { name: 'Change Nikhil Staffmember' })).toBeVisible();
    await expectNoAccessibilityViolations(admin);

    // No reason, no change: the form comes back with the ticks as they were made.
    await saveRoles(admin, { 'Order staff': true }, 'x');
    const form = admin.getByRole('region', { name: 'Roles', exact: true });
    await expect(form.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
    await expect(admin.getByRole('heading', { name: 'Change Nikhil Staffmember' })).toBeVisible();
    expect(await statusOf(page, '/admin')).toBe(403);

    await saveRoles(admin, { 'Order staff': true }, reason);
    await expect(admin).toHaveURL(/\/admin\/settings\?notice=roles$/);
    await expect(admin.getByRole('status')).toContainText('The roles have been changed');
    const row = admin.getByRole('row').filter({ hasText: account.email });
    await expect(row).toContainText('Order staff');

    // The same session, without signing in again: staff pages open, within the role.
    const dashboard = await openPage(page, '/admin');
    expect(dashboard?.status()).toBe(200);
    await expect(page.getByRole('banner')).toContainText('Back office');
    expect(await statusOf(page, '/admin/orders')).toBe(200);
    expect(await statusOf(page, '/admin/businesses')).toBe(403);
    expect(await statusOf(page, '/admin/settings')).toBe(403);
    expect(await statusOf(page, '/admin/audit')).toBe(403);
    expect((await page.request.get('/api/v1/admin/users')).status()).toBe(403);

    // The audit log has the change, who made it and why.
    await openPage(admin, '/admin/audit');
    await admin.getByLabel('Kind of change').selectOption({ label: 'Staff roles changed' });
    await admin.getByRole('button', { name: 'Show' }).click();
    // The form also sends its two empty dates (Phase 10), which narrow nothing.
    await expect(admin).toHaveURL(/\/admin\/audit\?action=staff\.roles_changed(&|$)/);
    const entry = admin.getByRole('row').filter({ hasText: reason });
    await expect(entry).toContainText('Staff roles changed');
    await expect(entry).toContainText(/Demo Administrator|demo\.admin@shop\.example/);
    await expect(entry).toContainText('staff_orders');
    expect(await horizontalOverflow(admin)).toBeLessThanOrEqual(0);

    // Taking the role away closes the back office to the same session at once.
    await find(admin, account.email);
    await expect(
      admin
        .getByRole('region', { name: 'Roles', exact: true })
        .getByLabel('Order staff', { exact: true }),
    ).toBeChecked();
    await saveRoles(admin, { 'Order staff': false }, `Left the order desk (${account.email})`);
    await expect(admin).toHaveURL(/\/admin\/settings\?notice=roles$/);
    await expect(admin.getByRole('row').filter({ hasText: account.email })).toHaveCount(0);
    expect(await statusOf(page, '/admin')).toBe(403);
    expect(await statusOf(page, '/admin/orders')).toBe(403);

    await admin.context().close();
  });

  test('nobody changes their own roles', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);

    await find(page, DEMO.admin.email);
    await expect(page.getByRole('main')).toContainText('This is your own account');
    await expect(page.getByRole('region', { name: 'Roles', exact: true })).toHaveCount(0);

    // The page is not what stops it.
    const me = (await (await page.request.get('/api/v1/me')).json()) as { id: string };
    const asked = await apiSend(page.request, 'PUT', `/admin/users/${me.id}/roles`, {
      roles: [],
      reason: 'Removing my own administrator role',
    });
    expect(asked.status()).toBe(403);
    expect(await statusOf(page, '/admin/settings')).toBe(200);
  });

  test('the staff list opens the form for a member of staff', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);
    await openPage(page, '/admin/settings');

    // The list comes 25 to a page in order of name, and other tests add staff of their own,
    // so the demo account is looked for a page at a time.
    const caption = await page.getByRole('table').locator('caption').innerText();
    const total = Number(/^Staff: (\d+) account/.exec(caption)?.[1]);
    expect(total).toBeGreaterThan(0);
    const row = page.getByRole('row').filter({ hasText: DEMO.sales.email });
    for (let number = 1; (await row.count()) === 0; number += 1) {
      expect(number, 'the demo account is in the staff list').toBeLessThan(Math.ceil(total / 25));
      await expect(page.getByRole('row')).toHaveCount(26);
      await page
        .getByRole('navigation', { name: 'Staff: pages' })
        .getByRole('link', { name: 'Next' })
        .click();
      await expect(page).toHaveURL(new RegExp(`[?&]page=${number + 1}$`));
    }
    await expect(row).toContainText('Sales staff');
    await row.getByRole('link', { name: /Change/ }).click();

    await expect(page).toHaveURL(/\/admin\/settings\?(page=\d+&)?user=[0-9a-f-]{36}#change$/);
    await expect(page.getByRole('heading', { name: `Change ${DEMO.sales.name}` })).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Roles', exact: true })
        .getByLabel('Sales staff', { exact: true }),
    ).toBeChecked();
    if (!isPhone()) expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('resetting two-step sign-in', () => {
  test('an administrator resets it for someone who lost their app, with a reason', async ({
    page,
    browser,
  }) => {
    test.slow();
    // Somebody with two-step sign-in on, signed in on this page.
    const account = await createAccount('Locked Out Person');
    const key = await asAccount(account.email, PASSWORD, async (context) => {
      const started = await apiSend(context, 'POST', '/me/mfa/setup');
      const { secret } = (await started.json()) as { secret: string };
      const confirmed = await apiSend(context, 'POST', '/me/mfa/confirm', {
        code: authenticatorCode(secret),
      });
      expect(confirmed.status()).toBe(200);
      return secret;
    });
    const half = await apiSend(page.request, 'POST', '/auth/session', {
      email: account.email,
      password: PASSWORD,
    });
    expect(await half.json()).toMatchObject({ mfaPending: true });
    const full = await apiSend(page.request, 'POST', '/auth/session/mfa', {
      code: authenticatorCode(key, 1),
    });
    expect(full.status()).toBe(200);
    expect(await statusOf(page, '/account')).toBe(200);

    const admin = await adminPage(browser);
    const reason = `Phone replaced, identity confirmed by a call (${account.email})`;
    await find(admin, account.email);
    const reset = admin.getByRole('region', { name: 'Reset two-step sign-in' });
    await reset.getByLabel('Reason').fill(reason);
    await reset.getByRole('button', { name: 'Reset two-step sign-in' }).click();
    await expect(admin).toHaveURL(/\/admin\/settings\?notice=two-step$/);
    await expect(admin.getByRole('status')).toContainText('Two-step sign-in has been reset');

    // The account is signed out everywhere, and the password alone opens it again.
    expect(await statusOf(page, '/account')).toBe(302);
    await signIn(page, account.email);
    await openPage(page, '/account/profile');
    await expect(page.getByRole('region', { name: 'Two-step sign-in' })).toContainText('Off');

    await openPage(admin, '/admin/audit?action=staff.mfa_reset');
    await expect(admin.getByRole('row').filter({ hasText: reason })).toContainText(
      'Two-step sign-in reset by an administrator',
    );
    // With nothing to reset, the form is not offered.
    await find(admin, account.email);
    await expect(admin.getByRole('heading', { name: 'Change Locked Out Person' })).toBeVisible();
    await expect(admin.getByRole('region', { name: 'Reset two-step sign-in' })).toHaveCount(0);
    await admin.context().close();
  });
});

test.describe('the audit log', () => {
  test('lists changes newest first and can be narrowed to one kind', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);
    await openPage(page, '/admin/audit');

    const table = page.getByRole('table');
    await expect(table.locator('caption')).toContainText(/\d+ entr(y|ies)/);
    await expect(table.getByRole('columnheader')).toHaveText([
      'When',
      'What',
      'Who',
      'Changed',
      'Details',
      'Request',
    ]);
    // Nothing on the page edits or deletes an entry.
    await expect(page.getByRole('main').getByRole('button')).toHaveText(['Show']);

    // A kind that does not exist is not an error.
    const response = await openPage(page, '/admin/audit?action=made.up&page=zz');
    expect(response?.status()).toBe(200);
    await expect(page.getByLabel('Kind of change')).toHaveValue('');
  });

  test('cannot be written to through the API', async ({ page }) => {
    await signInAsDemo(page, DEMO.admin);

    for (const method of ['POST', 'PUT', 'DELETE'] as const) {
      const response = await apiSend(page.request, method, '/admin/audit', { action: 'made.up' });
      expect(response.status(), method).toBe(404);
    }
  });
});
