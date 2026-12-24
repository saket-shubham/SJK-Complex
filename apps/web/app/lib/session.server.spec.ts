// @vitest-environment node
import type { Account, SessionResponse } from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import {
  addressOf,
  getViewer,
  landingFor,
  redirectUnlessSignedIn,
  requireSession,
  requireStaff,
  requireUser,
  safeNext,
} from './session.server';

const ACCOUNT: Account = {
  id: '0198c1f0-0000-7000-8000-000000000001',
  email: 'buyer@shop.example',
  fullName: 'Asha Buyer',
  phone: null,
  roles: [],
  isStaff: false,
  mfaEnabled: false,
  mfaEnrolmentRequired: false,
  createdAt: '2026-12-01T10:00:00.000Z',
};

const signedOut: SessionResponse = {
  authenticated: false,
  mfaPending: false,
  user: null,
  csrfToken: 'token-anon',
};
const pending: SessionResponse = { ...signedOut, authenticated: true, mfaPending: true };
const signedInAs = (user: Partial<Account> = {}): SessionResponse => ({
  authenticated: true,
  mfaPending: false,
  user: { ...ACCOUNT, ...user },
  csrfToken: 'token-user',
});

/** Makes the API answer `GET /auth/session` with this session, or fail when given `null`. */
function stubSession(session: SessionResponse | null) {
  const mock = vi.fn(() =>
    Promise.resolve(
      session === null
        ? new Response('down', { status: 500 })
        : new Response(JSON.stringify(session), {
            headers: { 'Content-Type': 'application/json' },
          }),
    ),
  );
  vi.stubGlobal('fetch', mock);
  return mock;
}

const request = (path: string, method = 'GET') =>
  new Request(`http://127.0.0.1:5173${path}`, { method });

/** What a loader helper threw: a redirect (a Response) or a status (React Router's `data`). */
async function thrownBy(
  promise: Promise<unknown>,
): Promise<{ status: number; location: string | null }> {
  try {
    await promise;
  } catch (thrown) {
    if (thrown instanceof Response) {
      return { status: thrown.status, location: thrown.headers.get('Location') };
    }
    const init = (thrown as { init?: { status?: number } | null }).init;
    return { status: init?.status ?? 0, location: null };
  }
  throw new Error('Nothing was thrown');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('safeNext', () => {
  it.each([
    ['/account', '/account'],
    ['/account/addresses?notice=added', '/account/addresses?notice=added'],
    [
      '/admin/businesses/0198c1f0-0000-7000-8000-000000000001',
      '/admin/businesses/0198c1f0-0000-7000-8000-000000000001',
    ],
    ['/', '/'],
  ])('keeps a path on this site: %s', (value, expected) => {
    expect(safeNext(value, '/fallback')).toBe(expected);
  });

  it.each([
    ['another site', 'https://evil.example/'],
    ['a scheme-relative address', '//evil.example/account'],
    ['a backslash that browsers read as a slash', '/\\evil.example'],
    ['a backslash further in', '/account\\..\\evil'],
    ['no leading slash', 'account'],
    ['a script address', 'javascript:alert(1)'],
    ['a line break', '/account\n/evil'],
    ['a space', '/account /evil'],
    ['nothing', ''],
    ['a missing value', null],
    ['the sign-in page itself', '/login?next=/account'],
    ['the code step', '/login/code'],
    ['signing out', '/logout'],
  ])('refuses %s', (_name, value) => {
    expect(safeNext(value, '/fallback')).toBe('/fallback');
  });

  it('goes to the account by default', () => {
    expect(safeNext(undefined)).toBe('/account');
  });
});

describe('getViewer', () => {
  it('does not ask the API at all for a browser without a session cookie', async () => {
    const fetchMock = stubSession(signedOut);
    const { server } = testServer({}, { csrf: 'browser-1' });

    await expect(getViewer(server)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['session', '__Host-session'])('asks when the browser has a %s cookie', async (name) => {
    stubSession(signedInAs({ isStaff: true, roles: ['admin'] }));
    const { server } = testServer({}, { [name]: 'token' });

    await expect(getViewer(server)).resolves.toEqual({
      name: 'Asha Buyer',
      isStaff: true,
      roles: ['admin'],
      csrfToken: 'token-user',
    });
  });

  it.each([
    ['the session has ended', signedOut],
    ['the code is still owed', pending],
    ['the API cannot say', null],
  ])('shows nobody when %s', async (_name, session) => {
    stubSession(session);
    const { server } = testServer({}, { session: 'token' });

    await expect(getViewer(server)).resolves.toBeNull();
  });
});

describe('requireUser', () => {
  it('returns the signed-in person and the form token', async () => {
    stubSession(signedInAs());
    const { server } = testServer({}, { session: 'token' });

    const signedIn = await requireUser(server, request('/account'));

    expect(signedIn.user.email).toBe('buyer@shop.example');
    expect(signedIn.csrfToken).toBe('token-user');
  });

  it('asks the API once per request, however often it is called', async () => {
    const fetchMock = stubSession(signedInAs());
    const { server } = testServer({}, { session: 'token' });

    await Promise.all([
      requireUser(server, request('/account')),
      requireUser(server, request('/account')),
      getViewer(server),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends a visitor who is not signed in to sign in, and remembers where they were going', async () => {
    stubSession(signedOut);
    const { server } = testServer();

    await expect(
      thrownBy(requireUser(server, request('/account/addresses?notice=added'))),
    ).resolves.toEqual({
      status: 302,
      location: '/login?next=%2Faccount%2Faddresses%3Fnotice%3Dadded',
    });
  });

  it('sends a visitor who still owes the code to the code step', async () => {
    stubSession(pending);
    const { server } = testServer({}, { session: 'token' });

    await expect(thrownBy(requireUser(server, request('/account')))).resolves.toEqual({
      status: 302,
      location: '/login/code?next=%2Faccount',
    });
  });

  it('answers 503 when the API cannot say who is asking', async () => {
    stubSession(null);
    const { server } = testServer({}, { session: 'token' });

    await expect(thrownBy(requireUser(server, request('/account')))).resolves.toEqual({
      status: 503,
      location: null,
    });
  });
});

describe('redirectUnlessSignedIn', () => {
  it('lets a signed-in person through', async () => {
    stubSession(signedInAs());
    const { server } = testServer({}, { session: 'token' });

    await expect(redirectUnlessSignedIn(server, request('/account'))).resolves.toBeUndefined();
  });

  it('redirects a visitor who is not signed in, for a form post as for a page', async () => {
    stubSession(signedOut);
    const { server } = testServer();

    await expect(
      thrownBy(redirectUnlessSignedIn(server, request('/account/profile', 'POST'))),
    ).resolves.toEqual({ status: 302, location: '/login?next=%2Faccount%2Fprofile' });
  });

  it('leaves it to the page to report that the API is down', async () => {
    stubSession(null);
    const { server } = testServer({}, { session: 'token' });

    await expect(redirectUnlessSignedIn(server, request('/account'))).resolves.toBeUndefined();
  });

  it("comes back to the page, not to the data address the site's scripts asked for", async () => {
    stubSession(signedOut);
    const { server } = testServer();

    await expect(
      thrownBy(redirectUnlessSignedIn(server, request('/account/profile.data', 'POST'))),
    ).resolves.toEqual({ status: 302, location: '/login?next=%2Faccount%2Fprofile' });
  });
});

describe('addressOf', () => {
  it.each([
    ['/account/addresses', '/account/addresses'],
    [
      '/admin/audit?action=staff.roles_changed&page=2',
      '/admin/audit?action=staff.roles_changed&page=2',
    ],
    // What the router's own requests look like.
    ['/account/addresses.data', '/account/addresses'],
    ['/_root.data', '/'],
    ['/admin/audit.data?page=2&_routes=routes%2Fadmin-audit', '/admin/audit?page=2'],
    ['/account.data?_routes=routes%2Faccount', '/account'],
  ])('reads %s as %s', (asked, expected) => {
    expect(addressOf(request(asked))).toBe(expected);
  });
});

describe('requireStaff', () => {
  it('answers 403 to a signed-in customer', async () => {
    stubSession(signedInAs());
    const { server } = testServer({}, { session: 'token' });

    await expect(thrownBy(requireStaff(server, request('/admin')))).resolves.toEqual({
      status: 403,
      location: null,
    });
  });

  it('sends a visitor who is not signed in to sign in, not to a 403', async () => {
    stubSession(signedOut);
    const { server } = testServer();

    await expect(thrownBy(requireStaff(server, request('/admin/audit'), 'admin'))).resolves.toEqual(
      { status: 302, location: '/login?next=%2Fadmin%2Faudit' },
    );
  });

  it('lets any member of staff into a page that names no role', async () => {
    stubSession(signedInAs({ isStaff: true, roles: ['staff_support'] }));
    const { server } = testServer({}, { session: 'token' });

    await expect(requireStaff(server, request('/admin'))).resolves.toMatchObject({
      csrfToken: 'token-user',
    });
  });

  it('answers 403 to staff who hold another role than the page needs', async () => {
    stubSession(signedInAs({ isStaff: true, roles: ['staff_catalogue', 'staff_orders'] }));
    const { server } = testServer({}, { session: 'token' });

    await expect(
      thrownBy(requireStaff(server, request('/admin/businesses'), 'staff_sales')),
    ).resolves.toEqual({ status: 403, location: null });
  });

  it('lets in staff who hold one of the roles the page names', async () => {
    stubSession(signedInAs({ isStaff: true, roles: ['staff_sales'] }));
    const { server } = testServer({}, { session: 'token' });

    await expect(
      requireStaff(server, request('/admin/businesses'), 'staff_orders', 'staff_sales'),
    ).resolves.toBeDefined();
  });

  it('lets an administrator into every page', async () => {
    stubSession(signedInAs({ isStaff: true, roles: ['admin'] }));
    const { server } = testServer({}, { session: 'token' });

    await expect(
      requireStaff(server, request('/admin/businesses'), 'staff_sales'),
    ).resolves.toBeDefined();
  });

  it('sends staff who must switch on two-step sign-in to their profile first', async () => {
    stubSession(signedInAs({ isStaff: true, roles: ['admin'], mfaEnrolmentRequired: true }));
    const { server } = testServer({}, { session: 'token' });

    await expect(thrownBy(requireStaff(server, request('/admin/audit'), 'admin'))).resolves.toEqual(
      { status: 302, location: '/account/profile#two-step' },
    );
  });
});

describe('landingFor', () => {
  const at = (query: string) => request(`/login${query}`);
  const staff = signedInAs({ isStaff: true, roles: ['staff_orders'] }).user;

  it('sends a member of staff to the dashboard and a customer to the account', () => {
    expect(landingFor(at(''), staff)).toBe('/admin');
    expect(landingFor(at(''), signedInAs().user)).toBe('/account');
    expect(landingFor(at(''), null)).toBe('/account');
  });

  it('goes to the page the person was on their way to, whoever they are', () => {
    expect(landingFor(at('?next=%2Fcart'), staff)).toBe('/cart');
    expect(landingFor(at('?next=%2Faccount'), staff)).toBe('/account');
    expect(landingFor(at('?next=%2F%2Fevil.example'), staff)).toBe('/admin');
  });

  it('leaves staff who have yet to switch on two-step sign-in with their account', () => {
    const owing = signedInAs({ isStaff: true, roles: ['admin'], mfaEnrolmentRequired: true }).user;
    expect(landingFor(at(''), owing)).toBe('/account');
  });
});

describe('requireSession', () => {
  it('gives a visitor who is not signed in a form token all the same', async () => {
    stubSession(signedOut);
    const { server } = testServer();

    await expect(requireSession(server)).resolves.toMatchObject({
      authenticated: false,
      csrfToken: 'token-anon',
    });
  });

  it('answers 503 when the API is down: a form without a token cannot be sent', async () => {
    stubSession(null);
    const { server } = testServer();

    await expect(thrownBy(requireSession(server))).resolves.toEqual({
      status: 503,
      location: null,
    });
  });
});
