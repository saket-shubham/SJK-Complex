import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { hasAnyRole, requestAuthOf, setRequestAuth, type Principal } from './access.js';
import { clearCookie, readCookie, setCookie } from './cookies.js';

function principal(overrides: Partial<Principal>): Principal {
  return {
    userId: 'user',
    sessionId: 'session',
    roles: [],
    isStaff: false,
    mfaEnabled: false,
    mfaPending: false,
    mfaVerified: false,
    ...overrides,
  };
}

describe('hasAnyRole', () => {
  it('never lets a customer in, whatever is asked for', () => {
    expect(hasAnyRole(principal({}), [])).toBe(false);
    expect(hasAnyRole(principal({}), ['staff_sales'])).toBe(false);
  });

  it('lets staff in where any staff role will do', () => {
    expect(hasAnyRole(principal({ isStaff: true, roles: ['staff_support'] }), [])).toBe(true);
  });

  it('needs one of the roles listed', () => {
    const sales = principal({ isStaff: true, roles: ['staff_sales'] });

    expect(hasAnyRole(sales, ['staff_sales'])).toBe(true);
    expect(hasAnyRole(sales, ['staff_catalogue', 'staff_sales'])).toBe(true);
    expect(hasAnyRole(sales, ['staff_catalogue'])).toBe(false);
    expect(hasAnyRole(sales, ['admin'])).toBe(false);
  });

  it('lets an administrator act as any role', () => {
    const admin = principal({ isStaff: true, roles: ['admin'] });
    expect(hasAnyRole(admin, ['staff_inventory'])).toBe(true);
    expect(hasAnyRole(admin, ['admin'])).toBe(true);
  });
});

describe('what the guard learnt about a request', () => {
  it('is "nobody" until the guard has run', () => {
    expect(requestAuthOf({} as Request)).toEqual({ principal: undefined, session: 'none' });
  });

  it('travels with the request', () => {
    const request = {} as Request;
    const who = principal({ userId: 'u1' });
    setRequestAuth(request, { principal: who, session: 'active' });

    expect(requestAuthOf(request).principal).toBe(who);
    // Not an ordinary property: nothing that serialises the request can write it to a log.
    expect(Object.keys(request)).toEqual([]);
  });
});

describe('cookies', () => {
  const withCookies = (cookie: string | undefined): Request => ({ headers: { cookie } }) as Request;

  it('reads one cookie out of several', () => {
    const request = withCookies('theme=dark; session=abc123; csrf=xyz');

    expect(readCookie(request, 'session')).toBe('abc123');
    expect(readCookie(request, 'csrf')).toBe('xyz');
    expect(readCookie(request, 'missing')).toBeUndefined();
    expect(readCookie(withCookies(undefined), 'session')).toBeUndefined();
    expect(readCookie(withCookies('session='), 'session')).toBeUndefined();
  });

  it('does not mistake a cookie whose name merely ends the same way', () => {
    expect(readCookie(withCookies('notsession=evil'), 'session')).toBeUndefined();
  });

  function capture(): { response: Response; set: string[] } {
    const set: string[] = [];
    const response = {
      append: (name: string, value: string) => {
        if (name === 'Set-Cookie') set.push(value);
      },
    } as unknown as Response;
    return { response, set };
  }

  it('sets cookies that scripts cannot read and other sites cannot send', () => {
    const { response, set } = capture();
    setCookie(response, '__Host-session', 'abc', { secure: true, maxAgeSeconds: 3600 });

    expect(set).toEqual([
      '__Host-session=abc; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=3600',
    ]);
  });

  it('leaves Secure off only for a site on plain http, and never sets a Domain', () => {
    const { response, set } = capture();
    setCookie(response, 'session', 'abc', { secure: false });

    expect(set).toEqual(['session=abc; Path=/; HttpOnly; SameSite=Lax']);
    expect(set[0]).not.toContain('Domain');
  });

  it('clears a cookie by expiring it at once', () => {
    const { response, set } = capture();
    clearCookie(response, 'session', { secure: false });

    expect(set).toEqual(['session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0']);
  });
});
