import { expect, test, type Page } from '@playwright/test';
import {
  addAddress,
  authenticatorCode,
  createSignedInAccount,
  PASSWORD,
  signIn,
} from './accounts.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  openPage,
  watchForProblems,
} from './support.js';

// What a signed-in customer does with their own account: details, password, addresses and
// two-step sign-in.

async function fillAddress(page: Page, address: Record<string, string>): Promise<void> {
  for (const [label, value] of Object.entries(address)) {
    await page.getByLabel(label).fill(value);
  }
}

test.describe('account overview', () => {
  test('greets the person and leads to each part of the account', async ({ page }) => {
    const seen = watchForProblems(page);
    const account = await createSignedInAccount(page, 'Rohan Mehta');

    await openPage(page, '/account');
    const main = page.getByRole('main');
    await expect(main).toContainText('Hello, Rohan.');
    await expect(main).toContainText(account.email);
    await expect(main).toContainText('Two-step sign-in is off.');
    await expect(main.getByRole('link', { name: 'Apply for a business account' })).toBeVisible();

    await main
      .getByRole('link', { name: /^Addresses/ })
      .last()
      .click();
    await expect(page).toHaveURL(/\/account\/addresses$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Addresses');

    await page
      .getByRole('navigation', { name: 'Account' })
      .getByRole('link', { name: 'Profile', exact: true })
      .click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    await expect(page.getByRole('main')).toBeFocused();

    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(seen).toEqual([]);
  });

  test('the pages of the account pass the accessibility rules', async ({ page }) => {
    // Several pages, each checked against the accessibility rules: long by nature.
    test.slow();
    await createSignedInAccount(page);
    await addAddress(page.request);

    for (const path of [
      '/account',
      '/account/profile',
      '/account/addresses',
      '/account/addresses/new',
      '/account/business',
      '/business/apply',
    ]) {
      await openPage(page, path);
      await expectNoAccessibilityViolations(page);
      expect(await horizontalOverflow(page), path).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('profile', () => {
  test('saves a name and phone number, and shows the saved values', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account/profile');

    await page.getByLabel('Full name').fill('Asha V. Verma');
    await page.getByLabel('Mobile number').fill('98765 43210');
    await page.getByRole('button', { name: 'Save details' }).click();

    await expect(page.getByRole('status')).toContainText('saved');
    await expect(page.getByRole('main')).toContainText('+91 98765 43210');
    await page.reload();
    await expect(page.getByLabel('Full name')).toHaveValue('Asha V. Verma');

    // An empty phone number removes it.
    await page.locator('html[data-hydrated="true"]').waitFor();
    await page.getByLabel('Mobile number').fill('');
    await page.getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByRole('status')).toContainText('saved');
    await expect(page.getByRole('main')).not.toContainText('+91 98765 43210');
  });

  test('a phone number that is not one is refused, with what was typed kept', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account/profile');

    await page.getByLabel('Mobile number').fill('12345');
    await page.getByRole('button', { name: 'Save details' }).click();

    const phone = page.getByLabel('Mobile number');
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    await expect(phone).toHaveAccessibleDescription(/10-digit Indian mobile number/);
    await expect(phone).toHaveValue('12345');
    await expectNoAccessibilityViolations(page);
  });

  test('changing the password needs the current one, and the new one then works', async ({
    page,
  }) => {
    const account = await createSignedInAccount(page);
    await openPage(page, '/account/profile');
    const newPassword = 'changed-in-the-profile-1';

    await page.getByLabel('Current password').fill('not-my-password-at-all');
    await page.getByLabel('New password').fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByLabel('Current password')).toHaveAttribute('aria-invalid', 'true');
    // A refused form never shows a password again.
    await expect(page.getByLabel('New password')).toHaveValue('');

    await page.getByLabel('Current password').fill(PASSWORD);
    await page.getByLabel('New password').fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('status')).toContainText('password has been changed');
    await expect(page.getByLabel('Current password')).toHaveValue('');
    await expect(page.getByLabel('New password')).toHaveValue('');

    // This device stays signed in; the old password no longer opens the account.
    await page.goto('/account');
    await expect(page).toHaveURL(/\/account$/);
    await page.context().clearCookies();
    await openPage(page, '/login');
    await page.getByLabel('Email address').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await signIn(page, account.email, newPassword);
  });
});

test.describe('addresses', () => {
  test('add, make default, change and delete', async ({ page }) => {
    test.slow();
    const seen = watchForProblems(page);
    await createSignedInAccount(page);

    await openPage(page, '/account/addresses');
    await expect(page.getByRole('main')).toContainText('No addresses yet');
    await page.getByRole('link', { name: 'Add an address' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Add an address');
    // The form starts with the person's own name.
    await expect(page.getByLabel('Full name of the recipient')).toHaveValue('Asha Verma');

    await fillAddress(page, {
      'Name for this address': 'Home',
      'Mobile number': '9876543210',
      'Building and street': '22 Lake View Apartments',
      'City or town': 'Bengaluru',
      'PIN code': '560001',
    });
    await page.getByLabel('State or union territory').selectOption({ label: 'Karnataka' });
    await page.getByLabel('For deliveries').check();
    await page.getByRole('button', { name: 'Save address' }).click();

    await expect(page).toHaveURL(/\/account\/addresses\?notice=added$/);
    await expect(page.getByRole('status')).toContainText('The address has been added.');
    const home = page.getByRole('listitem').filter({ hasText: '22 Lake View Apartments' });
    await expect(home).toContainText('Bengaluru');
    await expect(home).toContainText('Karnataka');
    await expect(home).toContainText('560001');
    await expect(home).toContainText('Default for deliveries');

    // A second address; making it the default takes the mark from the first.
    await addAddress(page.request, { label: 'Site office', line1: '5 Ring Road' });
    await openPage(page, '/account/addresses');
    const office = page.getByRole('listitem').filter({ hasText: '5 Ring Road' });
    await office.getByRole('button', { name: /Use for deliveries/ }).click();
    await expect(page).toHaveURL(/notice=default$/);
    await expect(office).toContainText('Default for deliveries');
    await expect(home).not.toContainText('Default for deliveries');

    // Change it.
    await home.getByRole('link', { name: /Change/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Change an address');
    await expect(page.getByLabel('Building and street')).toHaveValue('22 Lake View Apartments');
    await page.getByLabel('Building and street').fill('23 Lake View Apartments');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/notice=saved$/);
    await expect(page.getByRole('main')).toContainText('23 Lake View Apartments');

    // Delete it.
    await page
      .getByRole('listitem')
      .filter({ hasText: '23 Lake View Apartments' })
      .getByRole('link', { name: /Change/ })
      .click();
    await page.getByRole('button', { name: 'Delete address' }).click();
    await expect(page).toHaveURL(/notice=deleted$/);
    await expect(page.getByRole('status')).toContainText('The address has been deleted.');
    await expect(page.getByRole('main')).not.toContainText('23 Lake View Apartments');
    await expect(page.getByRole('main')).toContainText('5 Ring Road');

    expect(seen).toEqual([]);
  });

  test('says what is wrong with an address, field by field', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account/addresses/new');

    await fillAddress(page, {
      'Mobile number': '12345',
      'Building and street': 'x',
      'City or town': 'Pune',
      'PIN code': '4110',
    });
    await page.getByRole('button', { name: 'Save address' }).click();

    for (const label of ['Mobile number', 'Building and street', 'PIN code']) {
      await expect(page.getByLabel(label, { exact: true }), label).toHaveAttribute(
        'aria-invalid',
        'true',
      );
    }
    await expect(page.getByLabel('State or union territory')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(page.getByLabel('City or town')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/account\/addresses\/new$/);
    await expectNoAccessibilityViolations(page);
  });

  test('an address that does not exist is "not found", not an error', async ({ page }) => {
    await createSignedInAccount(page);

    for (const path of [
      '/account/addresses/0199d1c0-0000-7000-8000-000000000000',
      '/account/addresses/not-an-id',
    ]) {
      const response = await openPage(page, path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    }
  });
});

test.describe('two-step sign-in', () => {
  test('switch on with a code from the key, sign in with a code, switch off', async ({ page }) => {
    test.slow();
    const account = await createSignedInAccount(page);
    await openPage(page, '/account/profile');
    const section = page.getByRole('region', { name: 'Two-step sign-in' });
    await expect(section).toContainText('Off');

    await section.getByRole('button', { name: 'Set up two-step sign-in' }).click();
    const key = (await section.locator('p.font-mono').innerText()).replace(/\s/g, '');
    expect(key).toMatch(/^[A-Z2-7]{32}$/);
    await expect(section.getByRole('link', { name: 'Open the key in the app' })).toHaveAttribute(
      'href',
      /^otpauth:\/\/totp\//,
    );

    // A wrong code switches nothing on, and asks again.
    await section.getByLabel('Code from the app').fill('000000');
    await section.getByRole('button', { name: 'Switch on' }).click();
    await expect(section.getByRole('alert')).toContainText('That code is not right');
    await expect(section).toContainText('Off');

    await section.getByLabel('Code from the app').fill(authenticatorCode(key));
    await section.getByRole('button', { name: 'Switch on' }).click();
    await expect(section.getByRole('status')).toContainText('Two-step sign-in is on.');
    await expect(section).toContainText('On');
    // The key is shown once and never again.
    await page.reload();
    expect(await page.content()).not.toContain(key);

    // Signing in now takes two steps.
    await page.context().clearCookies();
    await openPage(page, '/login?next=%2Faccount%2Faddresses');
    await page.getByLabel('Email address').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login\/code\?next=%2Faccount%2Faddresses$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Enter your sign-in code');
    await expectNoAccessibilityViolations(page);

    // With the password alone the account is still closed, by page and by API.
    const half = await page.request.get('/account/profile', { maxRedirects: 0 });
    expect(half.status()).toBe(302);
    expect(half.headers().location).toContain('/login/code');
    expect((await page.request.get('/api/v1/me')).status()).toBe(401);

    await page.getByLabel('Code').fill('000000');
    await page.getByRole('button', { name: 'Finish signing in' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('That code is not right');

    // The code that switched it on was used up; the app's next one works.
    await page.getByLabel('Code').fill(authenticatorCode(key, 1));
    await page.getByRole('button', { name: 'Finish signing in' }).click();
    await expect(page).toHaveURL(/\/account\/addresses$/);

    // Switching it off needs the password.
    await openPage(page, '/account/profile');
    await section.getByLabel('Your password').fill('not-my-password-at-all');
    await section.getByRole('button', { name: 'Switch off two-step sign-in' }).click();
    await expect(section.getByLabel('Your password')).toHaveAttribute('aria-invalid', 'true');
    await section.getByLabel('Your password').fill(PASSWORD);
    await section.getByRole('button', { name: 'Switch off two-step sign-in' }).click();
    await expect(section.getByRole('status')).toContainText('Two-step sign-in is off.');
    await expect(section.getByRole('button', { name: 'Set up two-step sign-in' })).toBeVisible();
  });

  test('a code cannot be used twice', async ({ page }) => {
    const account = await createSignedInAccount(page);
    await openPage(page, '/account/profile');
    const section = page.getByRole('region', { name: 'Two-step sign-in' });
    await section.getByRole('button', { name: 'Set up two-step sign-in' }).click();
    const key = (await section.locator('p.font-mono').innerText()).replace(/\s/g, '');
    const code = authenticatorCode(key);
    await section.getByLabel('Code from the app').fill(code);
    await section.getByRole('button', { name: 'Switch on' }).click();
    await expect(section).toContainText('On');

    // Somebody who watched that code being typed, and has the password, tries it at once.
    await page.context().clearCookies();
    await openPage(page, '/login');
    await page.getByLabel('Email address').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login\/code$/);
    await page.getByLabel('Code').fill(code);
    await page.getByRole('button', { name: 'Finish signing in' }).click();

    await expect(page.getByRole('main').getByRole('alert')).toContainText('has already been used');
    await expect(page).toHaveURL(/\/login\/code$/);

    // Giving up is one button, and leaves nobody half signed in.
    await page.getByRole('button', { name: 'Cancel signing in' }).click();
    await expect(page).toHaveURL(/\/login\?notice=signed-out$/);
  });
});
