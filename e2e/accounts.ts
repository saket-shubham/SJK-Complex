import { createHmac, randomUUID } from 'node:crypto';
import {
  expect,
  request as newRequest,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from '@playwright/test';
import { DEMO_PASSWORD, mailSettings } from './settings.js';

// Accounts for the browser tests.
//
// A test that changes anything works on an account made for it, so tests can run side by side
// (and at two screen sizes) without meeting each other. The account is made the way a visitor
// makes one: registered through the API as the site's own pages reach it, and confirmed with
// the link from the email the worker really sent.

/** The password of every account made here. */
export const PASSWORD = 'browser-test-password-1';

export interface TestAccount {
  email: string;
  fullName: string;
  password: string;
}

/** The address of the site under test in this project. */
export function siteOrigin(): string {
  const { baseURL } = test.info().project.use;
  if (baseURL === undefined) throw new Error('The project has no baseURL');
  return baseURL;
}

/** An email address no other test uses. `.example` is reserved: mail to it reaches nobody. */
export function uniqueEmail(prefix = 'browser'): string {
  return `${prefix}.${randomUUID().replaceAll('-', '').slice(0, 16)}@shop.example`;
}

// --- The API, as the pages reach it --------------------------------------------------------

/**
 * Sends a request that changes something, the way the site's own scripts would: through the
 * web server, with the form token and the site's own origin.
 */
export async function apiSend(
  context: APIRequestContext,
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<APIResponse> {
  const origin = siteOrigin();
  const issued = await context.get(`${origin}/api/v1/auth/csrf`);
  expect(issued.status(), 'form token').toBe(200);
  const { csrfToken } = (await issued.json()) as { csrfToken: string };

  return context.fetch(`${origin}/api/v1${path}`, {
    method,
    headers: { Origin: origin, 'X-CSRF-Token': csrfToken },
    ...(data === undefined ? {} : { data }),
  });
}

async function expectStatus(response: APIResponse, status: number, what: string): Promise<void> {
  if (response.status() !== status) {
    throw new Error(
      `${what}: expected ${status}, got ${response.status()} ${await response.text()}`,
    );
  }
}

// --- Mail ----------------------------------------------------------------------------------

interface CaughtMail {
  subject: string;
  text: string;
}

/** Every email the mail catcher holds for one address, newest first. */
async function mailTo(context: APIRequestContext, address: string): Promise<CaughtMail[]> {
  const { readOrigin } = mailSettings();
  const found = await context.get(`${readOrigin}/api/v1/search`, {
    params: { query: `to:"${address}"` },
  });
  expect(found.status(), 'mail catcher').toBe(200);
  const { messages } = (await found.json()) as { messages: { ID: string; Subject: string }[] };

  const mails: CaughtMail[] = [];
  for (const message of messages) {
    const opened = await context.get(`${readOrigin}/api/v1/message/${message.ID}`);
    const { Text } = (await opened.json()) as { Text: string };
    mails.push({ subject: message.Subject, text: Text });
  }
  return mails;
}

/**
 * Waits for an email to `address` whose text matches, and returns it. The worker sends mail a
 * moment after the request that caused it, so this asks until it is there.
 */
export async function waitForMail(address: string, containing: RegExp): Promise<CaughtMail> {
  const context = await newRequest.newContext();
  try {
    let found: CaughtMail | undefined;
    await expect
      .poll(
        async () => {
          found = (await mailTo(context, address)).find((mail) => containing.test(mail.text));
          return found !== undefined;
        },
        { message: `an email to ${address} matching ${String(containing)}`, timeout: 20_000 },
      )
      .toBe(true);
    if (found === undefined) throw new Error('unreachable');
    return found;
  } finally {
    await context.dispose();
  }
}

/** How many emails the mail catcher holds for an address. */
export async function mailCount(address: string): Promise<number> {
  const context = await newRequest.newContext();
  try {
    return (await mailTo(context, address)).length;
  } finally {
    await context.dispose();
  }
}

/**
 * The address inside the newest emailed link that leads to `path`, without the site's origin:
 * `/verify-email?token=...`.
 */
export async function emailedLink(address: string, path: string): Promise<string> {
  const pattern = new RegExp(`https?://[^\\s/]+(${path.replaceAll('/', '\\/')}\\?token=[\\w-]+)`);
  const mail = await waitForMail(address, pattern);
  const link = pattern.exec(mail.text)?.[1];
  if (link === undefined) throw new Error(`The email to ${address} has no link to ${path}`);
  return link;
}

// --- Accounts ------------------------------------------------------------------------------

/** Registers an account. Its email address is still to be confirmed. */
export async function registerAccount(fullName = 'Asha Verma'): Promise<TestAccount> {
  const account = { email: uniqueEmail(), fullName, password: PASSWORD };
  const context = await newRequest.newContext();
  try {
    await expectStatus(await apiSend(context, 'POST', '/auth/register', account), 202, 'register');
  } finally {
    await context.dispose();
  }
  return account;
}

/** An account that can sign in: registered, and confirmed with the emailed link. */
export async function createAccount(fullName = 'Asha Verma'): Promise<TestAccount> {
  const account = await registerAccount(fullName);
  const link = await emailedLink(account.email, '/verify-email');
  const token = new URL(link, siteOrigin()).searchParams.get('token');

  const context = await newRequest.newContext();
  try {
    await expectStatus(
      await apiSend(context, 'POST', '/auth/verify-email', { token }),
      200,
      'confirm email',
    );
  } finally {
    await context.dispose();
  }
  return account;
}

/**
 * Signs the page's browser in without going through the sign-in form, for tests that are
 * about something else. The cookies land where the browser keeps them.
 */
export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  const response = await apiSend(page.request, 'POST', '/auth/session', { email, password });
  await expectStatus(response, 200, `sign in as ${email}`);
  const session = (await response.json()) as { authenticated: boolean; mfaPending: boolean };
  expect(session, `sign in as ${email}`).toMatchObject({ authenticated: true, mfaPending: false });
}

/** Signs the page's browser in as one of the seeded demo accounts. */
export function signInAsDemo(page: Page, account: { email: string }): Promise<void> {
  return signIn(page, account.email, DEMO_PASSWORD);
}

/** A new account, signed in on this page. */
export async function createSignedInAccount(page: Page, fullName?: string): Promise<TestAccount> {
  const account = await createAccount(fullName);
  await signIn(page, account.email);
  return account;
}

/**
 * Does something as another person, in a browser of their own: the cookies of the page under
 * test are not touched.
 */
export async function asAccount<T>(
  email: string,
  password: string,
  work: (context: APIRequestContext) => Promise<T>,
): Promise<T> {
  const context = await newRequest.newContext();
  try {
    await expectStatus(
      await apiSend(context, 'POST', '/auth/session', { email, password }),
      200,
      `sign in as ${email}`,
    );
    return await work(context);
  } finally {
    await context.dispose();
  }
}

// --- Things an account can have ------------------------------------------------------------

export const SAMPLE_ADDRESS = {
  label: 'Workshop',
  fullName: 'Asha Verma',
  phone: '9876543210',
  line1: '14 Mill Road',
  line2: 'Industrial Area',
  city: 'Pune',
  state: 'MH',
  pinCode: '411001',
} as const;

/** Adds an address to the account signed in on `context`, and returns its id. */
export async function addAddress(
  context: APIRequestContext,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const response = await apiSend(context, 'POST', '/me/addresses', {
    ...SAMPLE_ADDRESS,
    ...overrides,
  });
  await expectStatus(response, 201, 'add address');
  return ((await response.json()) as { id: string }).id;
}

/** Sends a business application for the account signed in on `context`; returns its id. */
export async function applyForBusiness(
  context: APIRequestContext,
  legalName: string,
): Promise<string> {
  const response = await apiSend(context, 'POST', '/business-applications', {
    legalName,
    tradeName: null,
    businessType: 'partnership',
    gstin: null,
    contactPhone: '9876543210',
  });
  await expectStatus(response, 201, 'business application');
  return ((await response.json()) as { id: string }).id;
}

/** A name for a business that no other test uses. */
export function uniqueBusinessName(): string {
  return `Test Traders ${randomUUID().slice(0, 8)}`;
}

// --- Authenticator codes -------------------------------------------------------------------

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(text: string): Buffer {
  let bits = '';
  for (const character of text.replace(/\s/g, '').toUpperCase()) {
    const value = BASE32.indexOf(character);
    if (value === -1) throw new Error('Not a base32 value');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

/**
 * The code an authenticator app would show for this key (RFC 6238: HMAC-SHA-1, six digits,
 * 30 seconds). Written here on its own, so the test does not check the API against itself.
 *
 * `stepsAhead: 1` gives the code of the next half minute. The API accepts it (it allows for a
 * clock that is slightly out) and refuses a code it has accepted before, so a test that needs
 * two codes in a row asks for the next one instead of waiting 30 seconds.
 */
export function authenticatorCode(key: string, stepsAhead = 0): string {
  const step = BigInt(Math.floor(Date.now() / 1000 / 30) + stepsAhead);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(step);
  const digest = createHmac('sha1', base32Decode(key)).update(counter).digest();
  const offset = (digest.at(-1) ?? 0) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}
