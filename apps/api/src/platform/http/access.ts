import {
  SetMetadata,
  createParamDecorator,
  type CustomDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { StaffRole } from '@app/contracts';
import { AppException } from '../errors/app-exception.js';

// Who may call a route. Every route declares one of the rules below; a route that declares
// none is refused to everyone, so forgetting the decorator can never open something up.
// The rules are only labels. The guard that enforces them is in `modules/identity`.

export type AccessRule =
  /** Anyone, signed in or not. */
  | { kind: 'public' }
  /** Any signed-in account. `allowMfaPending` lets in a session that still owes its code. */
  | { kind: 'user'; allowMfaPending: boolean }
  /** Staff holding one of `roles`, or any staff role when the list is empty. Admin always passes. */
  | { kind: 'staff'; roles: readonly StaffRole[] };

export const ACCESS_RULE_KEY = 'app:access-rule';
export const SKIP_CSRF_KEY = 'app:skip-csrf';
export const AUTH_RATE_LIMIT_KEY = 'app:auth-rate-limit';

/** Open to everyone. */
export const Public = (): CustomDecorator =>
  SetMetadata(ACCESS_RULE_KEY, { kind: 'public' } satisfies AccessRule);

/** Needs a signed-in account. */
export const RequireUser = (options: { allowMfaPending?: boolean } = {}): CustomDecorator =>
  SetMetadata(ACCESS_RULE_KEY, {
    kind: 'user',
    allowMfaPending: options.allowMfaPending ?? false,
  } satisfies AccessRule);

/**
 * Needs a member of staff. With roles listed, one of them (or `admin`); with none, any
 * staff role.
 */
export const RequireStaff = (...roles: StaffRole[]): CustomDecorator =>
  SetMetadata(ACCESS_RULE_KEY, { kind: 'staff', roles } satisfies AccessRule);

/**
 * Exempts a route from the form-token check. Only for a route that changes nothing on behalf
 * of a signed-in browser, such as a webhook that proves its origin with a signature.
 */
export const SkipCsrf = (): CustomDecorator => SetMetadata(SKIP_CSRF_KEY, true);

/** Puts the route under the stricter limit for sign-in, registration and emailed links. */
export const AuthRateLimited = (): CustomDecorator => SetMetadata(AUTH_RATE_LIMIT_KEY, true);

/** True when the route asked for the stricter limit. Read by the rate limiter. */
export function isAuthRateLimited(context: ExecutionContext): boolean {
  return Reflect.getMetadata(AUTH_RATE_LIMIT_KEY, context.getHandler()) === true;
}

/** The caller, as far as authorisation is concerned: identifiers and roles, nothing personal. */
export interface Principal {
  userId: string;
  sessionId: string;
  /** Staff roles held now, read from the database for this request. */
  roles: readonly StaffRole[];
  isStaff: boolean;
  /** Two-step sign-in is switched on for the account. */
  mfaEnabled: boolean;
  /** The password was right and the authenticator code is still owed. */
  mfaPending: boolean;
  /** The second step was completed in this session. */
  mfaVerified: boolean;
}

/** What the access guard learnt about a request. */
export interface RequestAuth {
  principal: Principal | undefined;
  /**
   *   none     no session cookie, or one that matches nothing
   *   active   a live session
   *   ended    a session that existed and has timed out or been signed out
   */
  session: 'none' | 'active' | 'ended';
}

const AUTH = Symbol('request-auth');
type RequestWithAuth = Request & { [AUTH]?: RequestAuth };

export function setRequestAuth(request: Request, auth: RequestAuth): void {
  (request as RequestWithAuth)[AUTH] = auth;
}

export function requestAuthOf(request: Request): RequestAuth {
  return (request as RequestWithAuth)[AUTH] ?? { principal: undefined, session: 'none' };
}

/** True when the caller may act as one of `roles`. `admin` may act as any role. */
export function hasAnyRole(principal: Principal, roles: readonly StaffRole[]): boolean {
  if (!principal.isStaff) return false;
  if (principal.roles.includes('admin')) return true;
  return roles.length === 0 || roles.some((role) => principal.roles.includes(role));
}

/**
 * The signed-in caller, as a handler parameter. On a route that is not `@Public()` the guard
 * has already refused everyone else, so the check here only protects against a mistake.
 */
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { principal } = requestAuthOf(context.switchToHttp().getRequest<Request>());
  if (principal === undefined) throw new AppException('UNAUTHENTICATED');
  return principal;
});

/** The caller if signed in, for a public route that answers differently when it knows them. */
export const OptionalUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): Principal | undefined =>
    requestAuthOf(context.switchToHttp().getRequest<Request>()).principal,
);
