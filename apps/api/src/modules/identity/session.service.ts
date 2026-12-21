import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SESSION_COOKIE_NAMES, STAFF_ROLES, type StaffRole } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import type { Principal } from '../../platform/http/access.js';
import { clearCookie, readCookie, setCookie } from '../../platform/http/cookies.js';
import { AppKeys } from '../../platform/security/app-keys.js';
import { hmacHex, randomToken, sha256Hex } from '../../platform/security/tokens.js';

/** Why a session was ended. Stored with it. */
export type RevocationReason =
  | 'sign_out'
  | 'password_changed'
  | 'password_reset'
  | 'mfa_failed'
  | 'mfa_enabled'
  | 'mfa_reset'
  | 'suspended';

/** `last_seen_at` is written at most this often, so reading a page does not write a row. */
const TOUCH_INTERVAL_MS = 60_000;

const MINUTE_MS = 60_000;

/** The roles in `values` that staff can hold. The reserved `seller` role is never one. */
export function toStaffRoles(values: readonly string[]): StaffRole[] {
  return STAFF_ROLES.filter((role) => values.includes(role));
}

export type ResolvedSession =
  { state: 'none' } | { state: 'ended' } | { state: 'active'; principal: Principal };

export interface NewSession {
  /** The secret for the cookie. It exists only here and in the browser. */
  token: string;
  sessionId: string;
  maxAgeSeconds: number;
}

/**
 * Server-side sessions (docs/adr/0004-authentication-sessions.md).
 *
 * The browser holds a random token in an HttpOnly cookie. The database holds the token's
 * SHA-256 hash, so reading the table does not let anyone sign in. A session ends when it is
 * signed out, when nothing has been asked with it for the idle limit, or at its absolute
 * limit, whichever comes first. Staff sessions have shorter limits, and the limits are
 * applied when the session is read: an account that becomes staff is on the shorter limits
 * from its next request.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly keys: AppKeys,
  ) {}

  /** `__Host-` ties the cookie to this exact host over https. Browsers refuse it on http. */
  get cookieName(): string {
    return this.config.auth.secureCookies ? SESSION_COOKIE_NAMES.https : SESSION_COOKIE_NAMES.http;
  }

  private limits(isStaff: boolean): { idleMs: number; absoluteMs: number } {
    const { auth } = this.config;
    return isStaff
      ? {
          idleMs: auth.staffSessionIdleMinutes * MINUTE_MS,
          absoluteMs: auth.staffSessionAbsoluteMinutes * MINUTE_MS,
        }
      : {
          idleMs: auth.sessionIdleMinutes * MINUTE_MS,
          absoluteMs: auth.sessionAbsoluteMinutes * MINUTE_MS,
        };
  }

  /** Starts a session inside the caller's transaction. */
  async create(
    transaction: Prisma.TransactionClient,
    input: { userId: string; isStaff: boolean; mfaPending: boolean; request: Request },
  ): Promise<NewSession> {
    const token = randomToken();
    const { absoluteMs } = this.limits(input.isStaff);
    const now = new Date();
    const userAgent = input.request.headers['user-agent'];
    const session = await transaction.session.create({
      data: {
        userId: input.userId,
        tokenHash: sha256Hex(token),
        createdAt: now,
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + absoluteMs),
        mfaPending: input.mfaPending,
        // A keyed hash: enough to tell two addresses apart, useless for finding out either.
        ipHash:
          input.request.ip !== undefined ? hmacHex(this.keys.addressHash, input.request.ip) : null,
        userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 200) : null,
      },
      select: { id: true },
    });
    return { token, sessionId: session.id, maxAgeSeconds: Math.floor(absoluteMs / 1000) };
  }

  /** Works out who a cookie belongs to. Roles are read from the database every time. */
  async resolve(token: string): Promise<ResolvedSession> {
    // A real token is 43 characters. Anything else cannot match and is not worth a query.
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { state: 'none' };

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256Hex(token) },
      select: {
        id: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
        revokedAt: true,
        mfaPending: true,
        mfaVerifiedAt: true,
        user: {
          select: {
            id: true,
            status: true,
            mfaEnabledAt: true,
            roles: { select: { role: true } },
          },
        },
      },
    });
    if (session === null) return { state: 'none' };

    const roles = toStaffRoles(session.user.roles.map((entry) => entry.role));
    const isStaff = roles.length > 0;
    const { idleMs, absoluteMs } = this.limits(isStaff);
    const now = Date.now();
    const absoluteEnd = Math.min(
      session.expiresAt.getTime(),
      session.createdAt.getTime() + absoluteMs,
    );
    const ended =
      session.revokedAt !== null ||
      session.user.status !== 'active' ||
      now >= absoluteEnd ||
      now >= session.lastSeenAt.getTime() + idleMs;
    if (ended) return { state: 'ended' };

    if (now - session.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
      await this.prisma.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { lastSeenAt: new Date(now) },
      });
    }

    return {
      state: 'active',
      principal: {
        userId: session.user.id,
        sessionId: session.id,
        roles,
        isStaff,
        mfaEnabled: session.user.mfaEnabledAt !== null,
        mfaPending: session.mfaPending,
        mfaVerified: session.mfaVerifiedAt !== null,
      },
    };
  }

  /**
   * Marks the second step as done and replaces the token, so a token seen before the code
   * was given is worth nothing afterwards.
   */
  async completeMfa(transaction: Prisma.TransactionClient, sessionId: string): Promise<string> {
    const token = randomToken();
    await transaction.session.update({
      where: { id: sessionId },
      data: { tokenHash: sha256Hex(token), mfaPending: false, mfaVerifiedAt: new Date() },
    });
    return token;
  }

  /** Records that the holder of this session proved they have the authenticator. */
  async markMfaVerified(transaction: Prisma.TransactionClient, sessionId: string): Promise<void> {
    await transaction.session.update({
      where: { id: sessionId },
      data: { mfaPending: false, mfaVerifiedAt: new Date() },
    });
  }

  async revoke(
    client: Prisma.TransactionClient,
    sessionId: string,
    reason: RevocationReason,
  ): Promise<void> {
    await client.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  /** Ends every session of a user, optionally keeping the one that asked. */
  async revokeAllForUser(
    client: Prisma.TransactionClient,
    userId: string,
    reason: RevocationReason,
    exceptSessionId?: string,
  ): Promise<number> {
    const result = await client.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId !== undefined ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }

  readToken(request: Request): string | undefined {
    return readCookie(request, this.cookieName);
  }

  writeCookie(response: Response, session: Pick<NewSession, 'token' | 'maxAgeSeconds'>): void {
    setCookie(response, this.cookieName, session.token, {
      secure: this.config.auth.secureCookies,
      maxAgeSeconds: session.maxAgeSeconds,
    });
  }

  removeCookie(response: Response): void {
    clearCookie(response, this.cookieName, { secure: this.config.auth.secureCookies });
  }

  /** How long the browser should keep the cookie: the absolute limit for that kind of account. */
  cookieMaxAgeSeconds(isStaff: boolean): number {
    return Math.floor(this.limits(isStaff).absoluteMs / 1000);
  }
}
