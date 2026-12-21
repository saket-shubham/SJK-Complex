import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  applyForBusiness,
  asAccount,
  createAccount,
  createSignedInAccount,
  PASSWORD,
  siteOrigin,
  signIn,
  signInAsDemo,
  uniqueBusinessName,
  waitForMail,
} from './accounts.js';
import { DEMO } from './settings.js';
import { expectNoAccessibilityViolations, horizontalOverflow, openPage } from './support.js';

// A business account from application to decision: the customer applies, a member of staff
// decides, and only an approved business makes its members business buyers.

/** A member of staff in a browser of their own, beside the customer's. */
async function staffPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    baseURL: siteOrigin(),
    viewport: test.info().project.use.viewport ?? null,
  });
  const page = await context.newPage();
  await signInAsDemo(page, DEMO.sales);
  return page;
}

/** What the API says about the business of the account signed in on this page. */
async function myBusiness(page: Page): Promise<{
  pricingAudience: string;
  membershipRole: string | null;
  business: { id: string; status: string } | null;
}> {
  const response = await page.request.get('/api/v1/me/business');
  expect(response.status()).toBe(200);
  return (await response.json()) as Awaited<ReturnType<typeof myBusiness>>;
}

/**
 * Opens a business from the staff list, as a member of staff would. The list is a queue,
 * oldest first, so a new application is on its last page (or the one before, when other
 * tests are adding theirs).
 */
async function openFromList(page: Page, name: string): Promise<void> {
  await openPage(page, '/admin/businesses?status=submitted');
  const caption = await page.getByRole('table').locator('caption').innerText();
  const total = Number(/^(\d+) business/.exec(caption)?.[1]);
  expect(total).toBeGreaterThan(0);

  for (let number = Math.ceil(total / 25); number >= 1; number -= 1) {
    await openPage(
      page,
      `/admin/businesses?status=submitted${number > 1 ? `&page=${number}` : ''}`,
    );
    const link = page.getByRole('link', { name, exact: true });
    if ((await link.count()) > 0) {
      await link.click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      return;
    }
  }
  throw new Error(`"${name}" is not in the list of applications waiting for review`);
}

async function decide(page: Page, button: string, note: string): Promise<void> {
  const decision = page.getByRole('region', { name: 'Decision' });
  await decision.getByLabel('Note').fill(note);
  await decision.getByRole('button', { name: button, exact: true }).click();
}

test.describe('applying', () => {
  test('a visitor who is not signed in reads how it works and is offered sign-in', async ({
    page,
  }) => {
    const response = await openPage(page, '/business/apply');

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Apply for a business account',
    );
    await expect(page.getByRole('main')).toContainText('Nothing is approved automatically');
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?next=%2Fbusiness%2Fapply',
    );
    await expectNoAccessibilityViolations(page);
  });

  test('the form checks the GSTIN, and a sent application waits for review', async ({ page }) => {
    await createSignedInAccount(page);
    const name = uniqueBusinessName();

    await openPage(page, '/account');
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Apply for a business account' })
      .click();
    await expect(page).toHaveURL(/\/business\/apply$/);

    await page.getByLabel('Registered name of the business').fill(name);
    await page.getByLabel('Kind of organisation').selectOption({ label: 'Partnership' });
    await page.getByLabel('Contact mobile number').fill('9876543210');
    // The right length and shape, with a wrong check character.
    await page.getByLabel('GSTIN').fill('27AAPFU0939F1ZX');
    await page.getByRole('button', { name: 'Send application' }).click();
    await expect(page.getByLabel('GSTIN')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('GSTIN')).toHaveAccessibleDescription(
      /exactly as on the certificate/,
    );
    await expect(page.getByLabel('Registered name of the business')).toHaveValue(name);
    await expectNoAccessibilityViolations(page);

    await page.getByLabel('GSTIN').fill('');
    await page.getByRole('button', { name: 'Send application' }).click();

    await expect(page).toHaveURL(/\/account\/business\?notice=sent$/);
    await expect(page.getByRole('status')).toContainText('Your application has been sent');
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 2, name })).toBeVisible();
    await expect(main).toContainText('Waiting for review');
    await expect(main).toContainText('Owner: you applied for this business');
    await expect(main).toContainText('Do not apply to your account');
    expect(await myBusiness(page)).toMatchObject({
      pricingAudience: 'all',
      membershipRole: 'owner',
      business: { status: 'submitted' },
    });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    // One account, one business: the form is gone.
    await page.goto('/business/apply');
    await expect(page).toHaveURL(/\/account\/business$/);
    // The account overview shows it too.
    await openPage(page, '/account');
    await expect(page.getByRole('main')).toContainText(name);
  });
});

test.describe('the decision', () => {
  test('staff approve an application, and its owner becomes a business buyer', async ({
    page,
    browser,
  }) => {
    test.slow();
    const account = await createSignedInAccount(page, 'Kavita Rao');
    const name = uniqueBusinessName();
    await applyForBusiness(page.request, name);
    const staff = await staffPage(browser);

    await openFromList(staff, name);
    await expect(staff.getByRole('main')).toContainText('Waiting for review');
    await expect(staff.getByRole('main')).toContainText('Kavita Rao');
    await expect(staff.getByRole('main')).toContainText(account.email);
    await expectNoAccessibilityViolations(staff);
    expect(await horizontalOverflow(staff)).toBeLessThanOrEqual(0);

    // A decision needs a note.
    await decide(staff, 'Approve', 'ok');
    await expect(
      staff.getByRole('region', { name: 'Decision' }).getByLabel('Note'),
    ).toHaveAttribute('aria-invalid', 'true');
    expect((await myBusiness(page)).business?.status).toBe('submitted');

    await decide(staff, 'Approve', 'Registration certificate checked by phone.');
    await expect(staff.getByRole('status')).toContainText('The business has been approved');
    await expect(staff.getByRole('main')).toContainText('Verified');
    // What can be decided next follows from the new status.
    const decision = staff.getByRole('region', { name: 'Decision' });
    await expect(decision.getByRole('button', { name: 'Suspend' })).toBeVisible();
    await expect(decision.getByRole('button', { name: 'Approve' })).toHaveCount(0);

    // The customer sees it, with the note, and is told by email.
    await openPage(page, '/account/business');
    const main = page.getByRole('main');
    await expect(main).toContainText('Verified');
    await expect(main).toContainText('Registration certificate checked by phone.');
    await expect(main).toContainText('Apply to your account');
    await expect(main).not.toContainText('Do not apply to your account');
    // A decided business is not edited by its owner.
    await expect(main.getByRole('button', { name: /Save/ })).toHaveCount(0);
    expect((await myBusiness(page)).pricingAudience).toBe('business');
    const mail = await waitForMail(account.email, /\/account\/business/);
    expect(mail.subject).toContain('Your business account is verified');
    expect(mail.text).toContain('Registration certificate checked by phone.');

    // Suspending takes the terms away again, at once.
    await decide(staff, 'Suspend', 'Registration could not be confirmed after all.');
    await expect(staff.getByRole('status')).toContainText('The business has been suspended');
    expect(await myBusiness(page)).toMatchObject({
      pricingAudience: 'all',
      business: { status: 'suspended' },
    });
    await openPage(page, '/account/business');
    await expect(main).toContainText('Suspended');
    await expect(main).toContainText('Do not apply to your account');

    await staff.context().close();
  });

  test('an application sent back can be corrected and sent again', async ({ page, browser }) => {
    test.slow();
    await createSignedInAccount(page);
    const name = uniqueBusinessName();
    const id = await applyForBusiness(page.request, name);
    const staff = await staffPage(browser);

    await openPage(staff, `/admin/businesses/${id}`);
    await decide(staff, 'Send back for changes', 'Please give the full registered name.');
    await expect(staff.getByRole('status')).toContainText('The application has been sent back');
    await expect(staff.getByRole('main')).toContainText('Changes needed');
    // Nothing to decide until the applicant sends it again.
    await expect(staff.getByRole('region', { name: 'Decision' }).getByRole('button')).toHaveCount(
      0,
    );

    await openPage(page, '/account/business');
    const main = page.getByRole('main');
    await expect(main).toContainText('Changes needed');
    await expect(main).toContainText('Please give the full registered name.');
    await expect(main).toContainText('Do not apply to your account');
    const corrected = `${name} Private Limited`;
    await page.getByLabel('Registered name of the business').fill(corrected);
    await page.getByRole('button', { name: 'Save and send again' }).click();

    await expect(page).toHaveURL(/\/account\/business\?notice=saved$/);
    await expect(main).toContainText('Waiting for review');
    await expect(main.getByRole('heading', { level: 2, name: corrected })).toBeVisible();
    expect(await myBusiness(page)).toMatchObject({
      pricingAudience: 'all',
      business: { status: 'submitted' },
    });

    // Back in the queue, under its new name.
    await staff.reload();
    await expect(staff.getByRole('heading', { level: 1 })).toHaveText(corrected);
    await expect(
      staff.getByRole('region', { name: 'Decision' }).getByRole('button', { name: 'Approve' }),
    ).toBeVisible();
    await staff.context().close();
  });
});

test.describe('members', () => {
  test('staff add a buyer, who is a business buyer only while the business is verified', async ({
    page,
    browser,
  }) => {
    test.slow();
    const owner = await createAccount('Owner Person');
    const name = uniqueBusinessName();
    const id = await asAccount(owner.email, PASSWORD, (context) => applyForBusiness(context, name));
    const buyer = await createSignedInAccount(page, 'Buyer Person');
    const staff = await staffPage(browser);
    await openPage(staff, `/admin/businesses/${id}`);
    const members = staff.getByRole('region', { name: 'Members' });

    // An address with no account is refused without saying more than that.
    await members.getByLabel('Email address of the account').fill('nobody.at.all@shop.example');
    await members.getByRole('button', { name: 'Add as buyer' }).click();
    await expect(members.getByLabel('Email address of the account')).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    await members.getByLabel('Email address of the account').fill(buyer.email);
    await members.getByRole('button', { name: 'Add as buyer' }).click();
    await expect(members.getByRole('status')).toContainText('has been added as a buyer');
    await expect(members.getByRole('row').filter({ hasText: buyer.email })).toContainText('Buyer');
    await expect(members.getByRole('row').filter({ hasText: owner.email })).toContainText(
      'Cannot be removed',
    );

    // A member of a business that is still waiting is not a business buyer.
    expect(await myBusiness(page)).toMatchObject({
      pricingAudience: 'all',
      membershipRole: 'buyer',
      business: { status: 'submitted' },
    });
    await openPage(page, '/account/business');
    await expect(page.getByRole('main')).toContainText('Buyer');
    await expect(page.getByRole('main')).toContainText(
      'Only the person who applied for the business can change its details.',
    );
    await expect(page.getByRole('main').getByRole('button', { name: /Save/ })).toHaveCount(0);

    await decide(staff, 'Approve', 'Checked against the registration.');
    await expect(staff.getByRole('status')).toContainText('The business has been approved');
    expect((await myBusiness(page)).pricingAudience).toBe('business');

    // Removed from the business, the account is a personal account again.
    await members
      .getByRole('row')
      .filter({ hasText: buyer.email })
      .getByRole('button', { name: /Remove/ })
      .click();
    await expect(members.getByRole('status')).toContainText('has been removed');
    await expect(members.getByRole('row').filter({ hasText: buyer.email })).toHaveCount(0);
    expect(await myBusiness(page)).toMatchObject({ pricingAudience: 'all', business: null });

    // Signing in again changes nothing about that.
    await page.context().clearCookies();
    await signIn(page, buyer.email);
    expect((await myBusiness(page)).pricingAudience).toBe('all');
    await staff.context().close();
  });
});

test.describe('the staff list', () => {
  test('filters by status and says how many there are', async ({ page }) => {
    await signInAsDemo(page, DEMO.sales);
    await openPage(page, '/admin/businesses');
    const filter = page.getByRole('navigation', { name: 'Filter by status' });
    await expect(filter.getByRole('link')).toHaveText([
      'All',
      'Waiting for review',
      'Verified',
      'Changes needed',
      'Suspended',
    ]);
    await expect(filter.locator('[aria-current="page"]')).toHaveText('All');

    await filter.getByRole('link', { name: 'Verified' }).click();
    await expect(page).toHaveURL(/\/admin\/businesses\?status=approved$/);
    await expect(filter.locator('[aria-current="page"]')).toHaveText('Verified');
    await expect(page.getByRole('table').locator('caption')).toContainText(
      /\d+ business(es)?: Verified/,
    );
    // The seeded demo business is verified, and every row on this page is.
    const rows = page.getByRole('table').locator('tbody tr');
    expect(await rows.count()).toBeGreaterThan(0);
    for (const row of await rows.all()) {
      await expect(row).toContainText('Verified');
    }

    // A status that does not exist is not an error: the list is shown unfiltered.
    const response = await openPage(page, '/admin/businesses?status=made-up&page=abc');
    expect(response?.status()).toBe(200);
    await expect(filter.locator('[aria-current="page"]')).toHaveText('All');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await expectNoAccessibilityViolations(page);
  });
});
