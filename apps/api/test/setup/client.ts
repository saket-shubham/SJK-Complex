import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { problemDetailsSchema, type ProblemDetails, type SessionResponse } from '@app/contracts';
import { hashPassword } from '../../src/platform/security/password.js';
import type { TestApp } from './test-app.js';

/** The site the test browser's pages come from. It is on the API's allow-list in tests. */
export const SITE_ORIGIN = 'http://localhost:5173';

export interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string>;
  /**
   * `auto` (the default) does what the site's pages do: fetches a form token first and sends
   * it. `none` sends no token. Any other text is sent as the token.
   */
  csrf?: 'auto' | 'none' | (string & {});
  /** The `Origin` header. `null` sends none, as a non-browser client would. */
  origin?: string | null;
}

/**
 * A stand-in for one browser: it keeps the cookies the API sets and sends them back, and it
 * sends the form token and `Origin` header with requests that change something.
 */
export class TestBrowser {
  readonly cookies = new Map<string, string>();

  constructor(private readonly baseUrl: string) {}

  private remember(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const separator = pair.indexOf('=');
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      if (value === '' || /max-age=0/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  private cookieHeader(): Record<string, string> {
    if (this.cookies.size === 0) return {};
    return { Cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ') };
  }

  /** A form token for this browser as it is now. */
  async csrfToken(): Promise<string> {
    const response = await fetch(`${this.baseUrl}/api/v1/auth/csrf`, {
      headers: this.cookieHeader(),
    });
    this.remember(response);
    return ((await response.json()) as { csrfToken: string }).csrfToken;
  }

  async request(method: string, path: string, options: RequestOptions = {}): Promise<Response> {
    const unsafe = !['GET', 'HEAD'].includes(method);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (unsafe) {
      const origin = options.origin === undefined ? SITE_ORIGIN : options.origin;
      if (origin !== null) headers.Origin = origin;
      const csrf = options.csrf ?? 'auto';
      if (csrf === 'auto') headers['X-CSRF-Token'] = await this.csrfToken();
      else if (csrf !== 'none') headers['X-CSRF-Token'] = csrf;
    }
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';

    const response = await fetch(`${this.baseUrl}/api/v1${path}`, {
      method,
      headers: { ...headers, ...this.cookieHeader(), ...options.headers },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
    this.remember(response);
    return response;
  }

  get = (path: string, options?: RequestOptions): Promise<Response> =>
    this.request('GET', path, options);
  post = (path: string, body?: unknown, options?: RequestOptions): Promise<Response> =>
    this.request('POST', path, { ...options, body });
  put = (path: string, body?: unknown, options?: RequestOptions): Promise<Response> =>
    this.request('PUT', path, { ...options, body });
  patch = (path: string, body?: unknown, options?: RequestOptions): Promise<Response> =>
    this.request('PATCH', path, { ...options, body });
  delete = (path: string, options?: RequestOptions): Promise<Response> =>
    this.request('DELETE', path, options);

  async session(): Promise<SessionResponse> {
    return (await (await this.get('/auth/session')).json()) as SessionResponse;
  }

  /** Signs in and fails the test if that does not work. */
  async signIn(email: string, password: string): Promise<SessionResponse> {
    const response = await this.post('/auth/session', { email, password });
    expect(response.status, 'sign-in').toBe(200);
    return (await response.json()) as SessionResponse;
  }
}

/** Reads an error answer and checks that it is a well-formed problem document. */
export async function problemOf(response: Response): Promise<ProblemDetails> {
  expect(response.headers.get('content-type')).toBe('application/problem+json; charset=utf-8');
  const problem = problemDetailsSchema.parse(await response.json());
  expect(problem.status).toBe(response.status);
  return problem;
}

/** Asserts the status and code of an error answer. */
export async function expectProblem(
  response: Response,
  status: number,
  code: string,
): Promise<ProblemDetails> {
  const problem = await problemOf(response);
  expect({ status: problem.status, code: problem.code }).toEqual({ status, code });
  return problem;
}

export const TEST_PASSWORD = 'integration-test-password';

let passwordHash: Promise<string> | undefined;

export interface TestUser {
  id: string;
  email: string;
  password: string;
}

/** An email address no other test uses. `.example` is reserved: mail to it reaches nobody. */
export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}.${randomUUID().slice(0, 13)}@test.example`;
}

/**
 * Writes an account straight into the database, for tests that are about something other
 * than registration. The password hash is made once and shared, to keep the tests quick.
 */
export async function createUser(
  testApp: TestApp,
  options: {
    roles?: readonly string[];
    verified?: boolean;
    fullName?: string;
    prefix?: string;
  } = {},
): Promise<TestUser> {
  passwordHash ??= hashPassword(TEST_PASSWORD);
  const email = uniqueEmail(options.prefix);
  const user = await testApp.prisma.user.create({
    data: {
      email,
      fullName: options.fullName ?? 'Test Person',
      passwordHash: await passwordHash,
      emailVerifiedAt: options.verified === false ? null : new Date(),
      roles: {
        create: (options.roles ?? []).map((role) => ({ role: role as 'admin' })),
      },
    },
    select: { id: true },
  });
  return { id: user.id, email, password: TEST_PASSWORD };
}

/** A new browser, signed in as a new account. */
export async function signedIn(
  testApp: TestApp,
  options: Parameters<typeof createUser>[1] = {},
): Promise<{ browser: TestBrowser; user: TestUser }> {
  const user = await createUser(testApp, options);
  const browser = new TestBrowser(testApp.url);
  await browser.signIn(user.email, user.password);
  return { browser, user };
}

/** The secret in the link of the newest email sent to `address`. */
export function linkTokenFrom(testApp: TestApp, address: string): string {
  const message = testApp.mailbox.findLast((mail) => mail.to === address);
  if (message === undefined) throw new Error(`No email was sent to ${address}`);
  const token = /[?&]token=([A-Za-z0-9_-]+)/.exec(message.text)?.[1];
  if (token === undefined) throw new Error(`The email to ${address} has no link`);
  return token;
}
