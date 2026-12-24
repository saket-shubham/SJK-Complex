// Server only: who is signed in, asked of the API on every request.
//
// The page server keeps no sessions and makes no decisions about them. It passes the
// visitor's cookies to the API and acts on the answer. Hiding a link is never the protection:
// every page of the account area and the back office calls `requireUser` or `requireStaff`
// before it reads or changes anything, and the API checks again when it is asked.
import {
  SESSION_COOKIE_NAMES,
  sessionResponseSchema,
  type Account,
  type SessionResponse,
  type StaffRole,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import { ADMIN_ROOT, AFTER_SIGN_IN, TWO_STEP_SETUP } from '~/site/navigation';
import { forbidden, goTo, unavailable } from './answers';
import type { ApiResult } from './api-result';
import { apiGet } from './api.server';
import type { Viewer } from './viewer';

/**
 * Who is signed in, and the token that forms on the page must carry. Asked once per request,
 * however many loaders need it. For a browser that has no `csrf` cookie yet the API sets one
 * with this answer, which is why every page that shows a form asks, signed in or not.
 */
export function getSession(server: ServerContext): Promise<ApiResult<SessionResponse>> {
  return apiGet(server, '/auth/session', sessionResponseSchema);
}

function hasSessionCookie(server: ServerContext): boolean {
  const { cookies } = server.browser;
  return cookies.has(SESSION_COOKIE_NAMES.http) || cookies.has(SESSION_COOKIE_NAMES.https);
}

/**
 * The signed-in person, for the header. A browser without a session cookie is not asked
 * about at all, so a visitor who is only browsing costs the API nothing extra. When the API
 * cannot say, the header shows "Sign in": a page that needs to know says so itself.
 */
export async function getViewer(server: ServerContext): Promise<Viewer | null> {
  if (!hasSessionCookie(server)) return null;
  const session = await getSession(server);
  if (session.status !== 'ok' || session.data.user === null) return null;
  const { user, csrfToken } = session.data;
  return { name: user.fullName, isStaff: user.isStaff, roles: user.roles, csrfToken };
}

/**
 * Checks an address that arrived in a link (`?next=`) before the site sends anyone to it.
 *
 * Only a path on this site is accepted. Anything else, such as a full address, `//host`
 * (which a browser reads as another site) or a path with a backslash, gives the fallback.
 * Without this the sign-in page could be used to bounce a visitor to someone else's site.
 */
export function safeNext(value: string | null | undefined, fallback = AFTER_SIGN_IN): string {
  if (value === null || value === undefined) return fallback;
  if (!/^\/(?![/\\])[\x21-\x7e]*$/.test(value) || value.includes('\\')) return fallback;

  // A dummy origin: if the browser would read the text as another site, the origin changes.
  const base = 'http://site.invalid';
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  // Back to a sign-in step or to "sign out" would be a loop, not a destination.
  if (/^\/(login|logout)(\/|$)/.test(url.pathname)) return fallback;
  return `${url.pathname}${url.search}`;
}

/**
 * The address of the page this request is for, to come back to after signing in.
 *
 * When the site's own scripts ask for a page (a link followed or a form sent without a full
 * reload), the request goes to the page's address with `.data` added, and may name the
 * parts of the page it wants. Coming back to that address would show raw data, so both are
 * taken off again here.
 */
export function addressOf(request: Request): string {
  const url = new URL(request.url);
  let path = url.pathname;
  if (path === '/_root.data') path = '/';
  else if (path.endsWith('.data')) path = path.slice(0, -'.data'.length);

  if (!url.searchParams.has('_routes')) return `${path}${url.search}`;
  url.searchParams.delete('_routes');
  const query = url.searchParams.toString();
  return query === '' ? path : `${path}?${query}`;
}

function withNext(page: string, request: Request): string {
  const next = safeNext(addressOf(request), '');
  return next === '' ? page : `${page}?next=${encodeURIComponent(next)}`;
}

export interface SignedIn {
  user: Account;
  csrfToken: string;
}

/**
 * Sends a visitor who is not signed in to the sign-in page, and one who still owes the
 * authenticator code to the page that asks for it. Does nothing in every other case,
 * including when the API cannot be reached: the page's own check reports that.
 *
 * This is the route middleware of the account area and the back office. It runs before any
 * loader or action below them, for a page with or without data of its own.
 */
export async function redirectUnlessSignedIn(
  server: ServerContext,
  request: Request,
): Promise<void> {
  const session = await getSession(server);
  if (session.status !== 'ok') return;
  if (!session.data.authenticated) goTo(withNext('/login', request));
  if (session.data.mfaPending) goTo(withNext('/login/code', request));
}

/**
 * The signed-in person, or no page at all: a visitor who is not signed in is sent to sign
 * in and comes back afterwards, and when the API cannot say who is asking the page answers
 * 503. Call it first in every loader and action of a page that belongs to one person.
 */
export async function requireUser(server: ServerContext, request: Request): Promise<SignedIn> {
  const session = await getSession(server);
  if (session.status !== 'ok') unavailable(server.requestId);
  await redirectUnlessSignedIn(server, request);

  const { user, csrfToken } = session.data;
  // Unreachable: signed in and past the code means the API sent the account.
  if (user === null) unavailable(server.requestId);
  return { user, csrfToken };
}

/**
 * The signed-in member of staff, or no page at all. With roles listed, the person must hold
 * one of them; an administrator passes every check. A customer gets 403, not a redirect:
 * signing in again would not help.
 *
 * A member of staff who has to switch on two-step sign-in first is sent to do that.
 */
export async function requireStaff(
  server: ServerContext,
  request: Request,
  ...roles: StaffRole[]
): Promise<SignedIn> {
  const signedIn = await requireUser(server, request);
  const { user } = signedIn;
  if (!user.isStaff) forbidden();
  if (user.mfaEnrolmentRequired) goTo(TWO_STEP_SETUP);

  const allowed =
    roles.length === 0 ||
    user.roles.includes('admin') ||
    roles.some((role) => user.roles.includes(role));
  if (!allowed) forbidden();
  return signedIn;
}

/**
 * The session, for a page that shows a form to someone who may not be signed in (sign in,
 * register, the emailed links). Such a page cannot work without the form token, so when the
 * API cannot be reached it answers 503.
 */
export async function requireSession(server: ServerContext): Promise<SessionResponse> {
  const session = await getSession(server);
  if (session.status !== 'ok') unavailable(server.requestId);
  return session.data;
}

/** Where the visitor was on their way to when they were asked to sign in. */
export function nextOf(request: Request): string {
  return safeNext(new URL(request.url).searchParams.get('next'));
}

/**
 * Where to send somebody who has just finished signing in: the page they were on their way
 * to, or else the start page of their work. That is the dashboard for a member of staff and
 * the account for everybody else, including staff who have yet to switch on two-step
 * sign-in: the account says what they have to do first.
 */
export function landingFor(request: Request, user: Account | null): string {
  const asked = safeNext(new URL(request.url).searchParams.get('next'), '');
  if (asked !== '') return asked;
  return user?.isStaff === true && !user.mfaEnrolmentRequired
    ? (ADMIN_ROOT.to ?? AFTER_SIGN_IN)
    : AFTER_SIGN_IN;
}

/** `page` with the destination carried along, for the next step of signing in. */
export function carryNext(page: string, next: string): string {
  return next === AFTER_SIGN_IN ? page : `${page}?next=${encodeURIComponent(next)}`;
}
