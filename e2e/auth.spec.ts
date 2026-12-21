import { expect, test, type Page } from '@playwright/test';
import {
  apiSend,
  asAccount,
  createAccount,
  createSignedInAccount,
  emailedLink,
  mailCount,
  PASSWORD,
  registerAccount,
  signIn,
  uniqueEmail,
  waitForMail,
} from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import { expectNoAccessibilityViolations, openPage, watchForProblems } from './support.js';

// Creating an account, confirming the email address, signing in and out, and getting back in
// after forgetting the password: in a real browser, against the real API, with the emails the
// worker really sent.

async function fillSignIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** The box at the top of a form that lists what was wrong with it. */
function problems(page: Page) {
  return page.getByRole('main').getByRole('alert');
}

test.describe('creating an account', () => {
  test('register, confirm the address from the email, then sign in', async ({ page }) => {
    const seen = watchForProblems(page);
    const email = uniqueEmail('register');

    await openPage(page, '/register');
    await page.getByLabel('Full name').fill('Meera Nair');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email');
    await expect(page.getByRole('status')).toContainText('Open the link in it within 24 hours');

    // Until the address is confirmed the account cannot be used.
    await openPage(page, '/login');
    await fillSignIn(page, email, PASSWORD);
    await expect(problems(page)).toContainText('Confirm your email address');
    await expect(page).toHaveURL(/\/login$/);

    // The link in the email opens a page with a button; opening it alone confirms nothing.
    const link = await emailedLink(email, '/verify-email');
    await openPage(page, link);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Confirm your email address');
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    await page.getByRole('button', { name: 'Confirm email address' }).click();

    await expect(page).toHaveURL(/\/login\?notice=verified$/);
    await expect(page.getByRole('status')).toContainText('Your email address is confirmed');

    await fillSignIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your account');
    await expect(page.getByRole('main')).toContainText('Hello, Meera.');
    await expect(page.getByRole('main')).toContainText(email);
    // The header now offers the account, not sign-in.
    await expect(page.getByRole('banner').getByRole('link', { name: 'Account' })).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toHaveCount(0);

    // The one refusal on the way (signing in before confirming) is the browser's own note
    // of a 403; nothing else went wrong.
    expect(seen.filter((problem) => !problem.includes('status of 403'))).toEqual([]);
  });

  test('a confirmation link works once', async ({ page }) => {
    const account = await registerAccount();
    const link = await emailedLink(account.email, '/verify-email');

    await openPage(page, link);
    await page.getByRole('button', { name: 'Confirm email address' }).click();
    await expect(page).toHaveURL(/\/login\?notice=verified$/);

    await openPage(page, link);
    await page.getByRole('button', { name: 'Confirm email address' }).click();
    await expect(page.getByRole('alert')).toContainText('This link could not be used');
    // The way forward is on the same page.
    await expect(page.getByRole('heading', { name: 'Send the link again' })).toBeVisible();
  });

  test('a link that is cut short or made up confirms nothing', async ({ page }) => {
    await openPage(page, '/verify-email?token=not-a-real-token');
    await expect(page.getByRole('button', { name: 'Confirm email address' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Send the link again' })).toBeVisible();

    await openPage(page, `/verify-email?token=${'A'.repeat(43)}`);
    await page.getByRole('button', { name: 'Confirm email address' }).click();
    await expect(page.getByRole('alert')).toContainText('This link could not be used');
  });

  test('asking for the link again at once sends no second email', async ({ page }) => {
    // Otherwise the form could be used to fill somebody's inbox. (That a later request
    // sends a new link and ends the old one is tested in the API, which can move the clock.)
    const account = await registerAccount();
    const first = await emailedLink(account.email, '/verify-email');

    await openPage(page, '/verify-email');
    await page.getByLabel('Email address').fill(account.email);
    await page.getByRole('button', { name: 'Send a new link' }).click();
    await expect(page.getByRole('status')).toContainText('If one was sent in the last minute');
    // The same answer for an address nobody registered.
    const answer = await page.getByRole('status').innerText();
    await openPage(page, '/verify-email');
    await page.getByLabel('Email address').fill(uniqueEmail('nobody'));
    await page.getByRole('button', { name: 'Send a new link' }).click();
    expect(await page.getByRole('status').innerText()).toBe(answer);

    // Long enough for the worker to have sent a second one, had there been one to send.
    await page.waitForTimeout(1500);
    expect(await mailCount(account.email)).toBe(1);
    // The link already sent still works.
    await openPage(page, first);
    await page.getByRole('button', { name: 'Confirm email address' }).click();
    await expect(page).toHaveURL(/\/login\?notice=verified$/);
  });

  test('the form says what is wrong before anything is sent', async ({ page }) => {
    await openPage(page, '/register');
    let posts = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST') posts += 1;
    });

    await page.getByLabel('Full name').fill('M');
    await page.getByLabel('Email address').fill('not-an-address');
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();

    const email = page.getByLabel('Email address');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveAccessibleDescription(/Enter an email address/i);
    await expect(page.getByLabel('Password', { exact: true })).toHaveAccessibleDescription(
      /Use at least 12 characters/,
    );
    expect(posts).toBe(0);
    await expectNoAccessibilityViolations(page);
  });

  test('registering an address that has an account says nothing different', async ({ page }) => {
    const account = await createAccount();
    const before = await mailCount(account.email);

    await openPage(page, '/register');
    await page.getByLabel('Full name').fill('Somebody Else');
    await page.getByLabel('Email address').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill('another-long-password');
    await page.getByRole('button', { name: 'Create account' }).click();

    // Word for word what a new address gets.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email');
    await expect(page.getByRole('status')).toContainText('Open the link in it within 24 hours');
    // The owner of the address is told by email instead, and the account is unchanged.
    await expect.poll(() => mailCount(account.email)).toBe(before + 1);
    await waitForMail(account.email, /which already has one/);
    await signIn(page, account.email, PASSWORD);
  });
});

test.describe('signing in', () => {
  test('a wrong password and an unknown address get the same answer', async ({ page }) => {
    const account = await createAccount();

    await openPage(page, '/login');
    await fillSignIn(page, account.email, 'not-the-right-password');
    await expect(problems(page)).toBeVisible();
    const wrongPassword = await problems(page).innerText();
    // What was typed is still there, except the password.
    await expect(page.getByLabel('Email address')).toHaveValue(account.email);
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    await expect(page).toHaveURL(/\/login$/);

    await openPage(page, '/login');
    await fillSignIn(page, uniqueEmail('nobody'), 'not-the-right-password');
    await expect(problems(page)).toBeVisible();
    expect(await problems(page).innerText()).toBe(wrongPassword);

    // Still signed out.
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  });

  test('empty fields are caught in the browser, with the problem tied to the field', async ({
    page,
  }) => {
    await openPage(page, '/login');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expectNoAccessibilityViolations(page);
  });

  test('five wrong passwords lock the account for a while, even for the right one', async ({
    page,
  }) => {
    const account = await createAccount();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await apiSend(page.request, 'POST', '/auth/session', {
        email: account.email,
        password: `wrong-password-number-${attempt}`,
      });
      expect(response.status()).toBe(401);
    }

    await openPage(page, '/login');
    await fillSignIn(page, account.email, PASSWORD);
    // The same words as for a wrong password: the page does not say that the account exists.
    await expect(problems(page)).toBeVisible();
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  });

  test('comes back to the page that asked for sign-in', async ({ page }) => {
    const account = await createAccount();

    await page.goto('/account/addresses');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Faddresses$/);
    await page.locator('html[data-hydrated="true"]').waitFor();
    await fillSignIn(page, account.email, PASSWORD);

    await expect(page).toHaveURL(/\/account\/addresses$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Addresses');
  });

  test('never sends anyone to another site after sign-in', async ({ page }) => {
    const account = await createAccount();

    for (const next of [
      'https://elsewhere.example/steal',
      '//elsewhere.example',
      '/\\elsewhere.example',
      '/logout',
    ]) {
      await page.context().clearCookies();
      await openPage(page, `/login?next=${encodeURIComponent(next)}`);
      await fillSignIn(page, account.email, PASSWORD);
      await expect(page, next).toHaveURL(/127\.0\.0\.1:\d+\/account$/);
    }
  });

  test('someone who is signed in has no sign-in or registration page', async ({ page }) => {
    await createSignedInAccount(page);

    await page.goto('/login');
    await expect(page).toHaveURL(/\/account$/);
    await page.goto('/register');
    await expect(page).toHaveURL(/\/account$/);
  });

  test('the pages pass the accessibility rules', async ({ page }) => {
    // Several pages, each checked against the accessibility rules: long by nature.
    test.slow();
    for (const path of ['/login', '/register', '/forgot-password', '/verify-email']) {
      await openPage(page, path);
      await expectNoAccessibilityViolations(page);
    }
    // And with a refusal on the page.
    await openPage(page, '/login');
    await fillSignIn(page, uniqueEmail('nobody'), 'not-the-right-password');
    await expect(problems(page)).toBeVisible();
    await expect(problems(page).locator('..')).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
});

test.describe('signing out and sessions that end', () => {
  test('signing out ends the session in the browser and on the server', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account');
    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name === 'session');
    expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });

    await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login\?notice=signed-out$/);
    await expect(page.getByRole('status')).toContainText('You have signed out');
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();

    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);

    // A copy of the old cookie is worth nothing: the server ended the session itself.
    if (session === undefined) throw new Error('no session cookie');
    await page.context().addCookies([session]);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
    expect((await page.request.get('/api/v1/me')).status()).toBe(401);
  });

  test('opening the sign-out address signs nobody out', async ({ page }) => {
    await createSignedInAccount(page);

    await openPage(page, '/logout');
    await expect(page.getByRole('main')).toContainText('Sign out of this device?');
    await page.goto('/account');
    await expect(page).toHaveURL(/\/account$/);
  });

  test('a session that was ended elsewhere sends the visitor to sign in and back', async ({
    page,
  }) => {
    const account = await createSignedInAccount(page);
    await openPage(page, '/account/profile');

    // Changing the password on another device ends every other session.
    const newPassword = 'a-new-browser-test-password';
    await asAccount(account.email, PASSWORD, async (other) => {
      const changed = await apiSend(other, 'POST', '/me/password', {
        currentPassword: PASSWORD,
        newPassword,
      });
      expect(changed.status()).toBe(200);
    });

    // A form sent from the page that is still open is not applied.
    await page.getByLabel('Full name').fill('Changed After The Session Ended');
    await page.getByRole('button', { name: 'Save details' }).click();
    // The visitor is asked to sign in, and comes back to the page they were on.
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fprofile$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    await fillSignIn(page, account.email, newPassword);
    await expect(page).toHaveURL(/\/account\/profile$/);
    await expect(page.getByLabel('Full name')).toHaveValue('Asha Verma');
  });

  test('a form whose token is not this browser’s changes nothing', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account/profile');

    // The token of some other browser, put where this form keeps its own.
    const stranger = await asAccount(DEMO.customer.email, DEMO_PASSWORD, async (other) => {
      const issued = await other.get(`${new URL(page.url()).origin}/api/v1/auth/csrf`);
      return ((await issued.json()) as { csrfToken: string }).csrfToken;
    });
    for (const field of await page.locator('input[name="_csrf"]').all()) {
      await field.evaluate((input, value) => {
        (input as HTMLInputElement).value = value;
      }, stranger);
    }

    await page.getByLabel('Full name').fill('Forged Name');
    await page.getByRole('button', { name: 'Save details' }).click();

    await expect(page.getByRole('main').getByRole('alert').first()).toContainText(
      'Nothing was changed',
    );
    await openPage(page, '/account/profile');
    await expect(page.getByLabel('Full name')).toHaveValue('Asha Verma');
  });
});

test.describe('forgotten password', () => {
  test('the emailed link sets a new password, once, and signs every device out', async ({
    page,
  }) => {
    const account = await createAccount();

    await openPage(page, '/login');
    await page.getByRole('link', { name: 'Forgotten your password?' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Forgotten password');
    await page.getByLabel('Email address').fill(account.email);
    await page.getByRole('button', { name: 'Send the link' }).click();
    await expect(page.getByRole('status')).toContainText('The link works for 30 minutes');

    const link = await emailedLink(account.email, '/reset-password');
    await openPage(page, link);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a new password');

    // Too short is caught before anything is sent, and the link is still good afterwards.
    await page.getByLabel('New password').fill('short');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByLabel('New password')).toHaveAttribute('aria-invalid', 'true');

    const newPassword = 'chosen-after-forgetting-1';
    await page.getByLabel('New password').fill(newPassword);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page).toHaveURL(/\/login\?notice=password-changed$/);
    await expect(page.getByRole('status')).toContainText('Your password has been changed');

    // The old password is dead, the new one works.
    await fillSignIn(page, account.email, PASSWORD);
    await expect(problems(page)).toBeVisible();
    await fillSignIn(page, account.email, newPassword);
    await expect(page).toHaveURL(/\/account$/);

    // The link cannot be used a second time.
    await page.context().clearCookies();
    await openPage(page, link);
    await page.getByLabel('New password').fill('a-third-password-entirely');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('alert')).toContainText('This link could not be used');
    await expect(page.getByRole('link', { name: 'Ask for a new link' })).toBeVisible();
  });

  test('resetting the password signs out a device that was signed in', async ({ page }) => {
    const account = await createSignedInAccount(page);
    await openPage(page, '/account');

    // Somebody (the owner, on another device) asks for a link and uses it.
    await asAccount(account.email, PASSWORD, async (other) => {
      expect(
        (await apiSend(other, 'POST', '/auth/password/forgot', { email: account.email })).status(),
      ).toBe(202);
      const link = await emailedLink(account.email, '/reset-password');
      const token = new URL(link, 'http://site.example').searchParams.get('token');
      const reset = await apiSend(other, 'POST', '/auth/password/reset', {
        token,
        password: 'reset-from-another-device-1',
      });
      expect(reset.status()).toBe(200);
    });

    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  });

  test('the answer is the same for an address nobody registered, and no email is sent', async ({
    page,
  }) => {
    const stranger = uniqueEmail('nobody');

    await openPage(page, '/forgot-password');
    await page.getByLabel('Email address').fill(stranger);
    await page.getByRole('button', { name: 'Send the link' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email');
    await expect(page.getByRole('status')).toContainText('If that address has an account');
    // Long enough for the worker to have sent it, had there been anything to send.
    await page.waitForTimeout(1500);
    expect(await mailCount(stranger)).toBe(0);
  });

  test('a link that is not complete shows how to get a new one', async ({ page }) => {
    await openPage(page, '/reset-password');
    await expect(page.getByRole('alert')).toContainText('This link could not be used');
    await expect(page.getByLabel('New password')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('signing in, a refused form and signing out all work as plain forms', async ({ page }) => {
    const account = await createAccount();

    await page.goto('/login?next=%2Faccount%2Fprofile');
    await fillSignIn(page, account.email, 'not-the-right-password');
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Email address')).toHaveValue(account.email);

    await fillSignIn(page, account.email, PASSWORD);
    await expect(page).toHaveURL(/\/account\/profile$/);

    // The server checks what the browser's scripts would have checked.
    await page.getByLabel('Mobile number').fill('12345');
    await page.getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByLabel('Mobile number')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Mobile number')).toHaveValue('12345');
    await expect(page.getByRole('main').getByRole('alert').first()).toContainText('Mobile number');

    await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login\?notice=signed-out$/);
  });
});
