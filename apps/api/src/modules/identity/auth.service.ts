import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type {
  Account,
  ChangePasswordRequest,
  MfaSetupResponse,
  RegisterRequest,
  ResetPasswordRequest,
  SignInRequest,
  UpdateProfileRequest,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AppKeys } from '../../platform/security/app-keys.js';
import {
  hashPassword,
  passwordNeedsRehash,
  verifyAgainstDecoy,
  verifyPassword,
} from '../../platform/security/password.js';
import { seal, unseal } from '../../platform/security/sealed.js';
import { hmacBase64Url, randomToken, sha256Hex } from '../../platform/security/tokens.js';
import { generateTotpSecret, otpauthUri, verifyTotp } from '../../platform/security/totp.js';
import { AuditService } from '../audit/index.js';
import { OutboxService } from '../outbox/index.js';
import { IDENTITY_EVENTS } from './identity.events.js';
import { SessionService, toStaffRoles, type NewSession } from './session.service.js';

/** Wrong passwords (or codes) in a row before sign-in is locked. */
export const MAX_FAILED_SIGN_INS = 5;
export const LOCK_MINUTES = 15;
export const VERIFY_EMAIL_TOKEN_HOURS = 24;
export const RESET_PASSWORD_TOKEN_MINUTES = 30;
/** A new email of the same kind is not sent to one account more often than this. */
const MAIL_COOLDOWN_MS = 60_000;

type Purpose = 'verify_email' | 'reset_password';

const ACCOUNT_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  mfaEnabledAt: true,
  createdAt: true,
  roles: { select: { role: true } },
} satisfies Prisma.UserSelect;

type AccountRow = Prisma.UserGetPayload<{ select: typeof ACCOUNT_SELECT }>;

export type SignInResult = NewSession & { userId: string; mfaPending: boolean; isStaff: boolean };

/**
 * Registration, sign-in, email confirmation, password recovery and two-step sign-in.
 *
 * Three rules run through all of it:
 *
 *   - An answer never says whether an email address has an account. Registration, "send the
 *     link again" and "forgotten password" answer the same way for every address, and a wrong
 *     password, an unknown address and a locked account are one error.
 *   - Secrets are stored so that the stored form cannot be used: passwords as Argon2id hashes,
 *     emailed links and sessions as SHA-256 hashes, authenticator keys encrypted.
 *   - A side effect (an email, an audit entry) is written in the transaction of the change
 *     that caused it.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly keys: AppKeys,
    private readonly sessions: SessionService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  // --- Emailed links -----------------------------------------------------------------------

  /**
   * The secret that goes into a link. It is worked out from the token's id with a key only
   * the API holds, so the worker can rebuild it when it writes the email and it never has to
   * be stored or put into the outbox.
   */
  linkSecret(tokenId: string): string {
    return hmacBase64Url(this.keys.mailToken, tokenId);
  }

  private async createLink(
    transaction: Prisma.TransactionClient,
    userId: string,
    purpose: Purpose,
  ): Promise<string> {
    // An older unused link of the same kind stops working when a newer one is sent.
    await transaction.authToken.deleteMany({ where: { userId, purpose, usedAt: null } });

    const lifetimeMs =
      purpose === 'verify_email'
        ? VERIFY_EMAIL_TOKEN_HOURS * 3_600_000
        : RESET_PASSWORD_TOKEN_MINUTES * 60_000;
    const now = new Date();
    // The secret depends on the row's id, which the database layer makes. So the row is
    // written first with a random hash that matches nothing, then given its real one.
    const { id } = await transaction.authToken.create({
      data: {
        userId,
        purpose,
        tokenHash: sha256Hex(randomToken()),
        createdAt: now,
        expiresAt: new Date(now.getTime() + lifetimeMs),
      },
      select: { id: true },
    });
    await transaction.authToken.update({
      where: { id },
      data: { tokenHash: sha256Hex(this.linkSecret(id)) },
    });
    await this.outbox.enqueue(transaction, {
      type:
        purpose === 'verify_email'
          ? IDENTITY_EVENTS.verificationRequested
          : IDENTITY_EVENTS.passwordResetRequested,
      payload: { tokenId: id },
    });
    return id;
  }

  /** True when a link of this kind was sent to the account moments ago. */
  private async sentRecently(userId: string, purpose: Purpose): Promise<boolean> {
    const recent = await this.prisma.authToken.findFirst({
      where: { userId, purpose, createdAt: { gt: new Date(Date.now() - MAIL_COOLDOWN_MS) } },
      select: { id: true },
    });
    return recent !== null;
  }

  /**
   * Uses a link up. Returns the account it belongs to, or throws the one error there is for
   * a link that is wrong, expired or already used. The update is conditional, so of two
   * requests with the same link exactly one succeeds.
   */
  private async consumeLink(
    transaction: Prisma.TransactionClient,
    secret: string,
    purpose: Purpose,
  ): Promise<string> {
    const token = await transaction.authToken.findUnique({
      where: { tokenHash: sha256Hex(secret) },
      select: { id: true, userId: true, purpose: true },
    });
    if (token === null || token.purpose !== purpose) throw new AppException('LINK_EXPIRED');

    const now = new Date();
    const used = await transaction.authToken.updateMany({
      where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (used.count !== 1) throw new AppException('LINK_EXPIRED');
    return token.userId;
  }

  // --- Registration and email confirmation ---------------------------------------------------

  async register(input: RegisterRequest): Promise<void> {
    // Hashed before the lookup, so the answer takes as long for an address that already has
    // an account as for one that does not.
    const passwordHash = await hashPassword(input.password);

    const existing = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, emailVerifiedAt: true },
    });

    if (existing === null) {
      try {
        await this.prisma.$transaction(async (transaction) => {
          const user = await transaction.user.create({
            data: { email: input.email, fullName: input.fullName, passwordHash },
            select: { id: true },
          });
          await this.createLink(transaction, user.id, 'verify_email');
        });
      } catch (error) {
        // Two registrations for one address at the same moment: the other one won, and its
        // email is on the way. This one has nothing to add.
        if (!isUniqueViolation(error)) throw error;
      }
      return;
    }

    if (existing.emailVerifiedAt !== null) {
      // The address belongs to a working account. Its owner is told that someone tried, and
      // nothing about the account changes: not the name, and certainly not the password.
      await this.prisma.$transaction((transaction) =>
        this.outbox.enqueue(transaction, {
          type: IDENTITY_EVENTS.registrationRepeated,
          payload: { userId: existing.id },
        }),
      );
      return;
    }

    // Registered but never confirmed: send the link again. The details given the first time
    // stay, because whoever is asking now has not shown that the address is theirs.
    if (await this.sentRecently(existing.id, 'verify_email')) return;
    await this.prisma.$transaction((transaction) =>
      this.createLink(transaction, existing.id, 'verify_email'),
    );
  }

  async verifyEmail(secret: string): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const userId = await this.consumeLink(transaction, secret, 'verify_email');
      await transaction.user.updateMany({
        where: { id: userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date() },
      });
    });
  }

  async resendVerification(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, emailVerifiedAt: true },
    });
    if (user === null || user.emailVerifiedAt !== null) return;
    if (await this.sentRecently(user.id, 'verify_email')) return;
    await this.prisma.$transaction((transaction) =>
      this.createLink(transaction, user.id, 'verify_email'),
    );
  }

  // --- Sign-in -------------------------------------------------------------------------------

  /**
   * Counts a wrong password or code. The fifth in a row locks sign-in for a quarter of an
   * hour, which makes guessing a password online hopeless. The lock is silent: while it lasts
   * every attempt gets the same answer as a wrong password.
   */
  private async recordFailure(userId: string, requestId: string): Promise<boolean> {
    return this.prisma.$transaction(async (transaction) => {
      const { failedLoginCount } = await transaction.user.update({
        where: { id: userId },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      if (failedLoginCount < MAX_FAILED_SIGN_INS) return false;

      await transaction.user.update({
        where: { id: userId },
        data: {
          failedLoginCount: 0,
          lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000),
        },
      });
      await this.audit.record(transaction, {
        actorId: null,
        action: 'account.locked',
        targetType: 'user',
        targetId: userId,
        requestId,
        data: { minutes: LOCK_MINUTES, afterFailures: MAX_FAILED_SIGN_INS },
      });
      return true;
    });
  }

  async signIn(input: SignInRequest, request: Request, requestId: string): Promise<SignInResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        passwordHash: true,
        status: true,
        emailVerifiedAt: true,
        lockedUntil: true,
        mfaEnabledAt: true,
        roles: { select: { role: true } },
      },
    });

    if (user === null || (user.lockedUntil !== null && user.lockedUntil > new Date())) {
      await verifyAgainstDecoy(input.password);
      throw new AppException('INVALID_CREDENTIALS');
    }
    if (!(await verifyPassword(user.passwordHash, input.password))) {
      await this.recordFailure(user.id, requestId);
      throw new AppException('INVALID_CREDENTIALS');
    }

    // From here on the caller has shown that they know the password, so they may be told
    // what else stands in the way.
    if (user.status !== 'active') throw new AppException('ACCOUNT_SUSPENDED');
    if (user.emailVerifiedAt === null) throw new AppException('EMAIL_NOT_VERIFIED');

    const rehash = passwordNeedsRehash(user.passwordHash)
      ? await hashPassword(input.password)
      : undefined;
    const isStaff = toStaffRoles(user.roles.map((entry) => entry.role)).length > 0;
    const mfaPending = user.mfaEnabledAt !== null;

    const session = await this.prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          ...(rehash !== undefined ? { passwordHash: rehash } : {}),
        },
      });
      // Always a new session with a new token: nothing a browser held before sign-in is
      // trusted after it.
      return this.sessions.create(transaction, { userId: user.id, isStaff, mfaPending, request });
    });
    return { ...session, userId: user.id, mfaPending, isStaff };
  }

  /** The second step of sign-in. Returns the new token that replaces the session's cookie. */
  async completeMfaSignIn(
    principal: Principal,
    code: string,
    requestId: string,
  ): Promise<{ token: string; maxAgeSeconds: number }> {
    if (!principal.mfaPending)
      throw new AppException('CONFLICT', { detail: 'You are already signed in.' });

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: principal.userId },
      select: { id: true, mfaSecret: true, mfaEnabledAt: true, mfaLastStep: true },
    });
    const step = this.matchCode(
      user.mfaEnabledAt !== null ? user.mfaSecret : null,
      code,
      user.mfaLastStep,
    );
    if (step === undefined) {
      const locked = await this.recordFailure(user.id, requestId);
      // After too many wrong codes the half-finished session is ended as well: the next try
      // starts again from the password, once the lock has passed.
      if (locked) await this.sessions.revoke(this.prisma, principal.sessionId, 'mfa_failed');
      throw new AppException('MFA_CODE_INVALID');
    }

    const token = await this.prisma.$transaction(async (transaction) => {
      // Conditional on the step, so the same code cannot finish two sign-ins.
      const claimed = await transaction.user.updateMany({
        where: {
          id: user.id,
          OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }],
        },
        data: { mfaLastStep: step, failedLoginCount: 0 },
      });
      if (claimed.count !== 1) throw new AppException('MFA_CODE_INVALID');
      return this.sessions.completeMfa(transaction, principal.sessionId);
    });
    return { token, maxAgeSeconds: this.sessions.cookieMaxAgeSeconds(principal.isStaff) };
  }

  private matchCode(
    sealedSecret: string | null,
    code: string,
    lastStep: bigint | null,
  ): bigint | undefined {
    if (sealedSecret === null) return undefined;
    const secret = unseal(this.keys.mfaSecret, sealedSecret);
    if (secret === undefined) return undefined;
    return verifyTotp(secret, code, { now: new Date(), lastStep });
  }

  async signOut(sessionId: string): Promise<void> {
    await this.sessions.revoke(this.prisma, sessionId, 'sign_out');
  }

  // --- Password recovery -----------------------------------------------------------------------

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, status: true },
    });
    if (user === null || user.status !== 'active') return;
    if (await this.sentRecently(user.id, 'reset_password')) return;
    await this.prisma.$transaction((transaction) =>
      this.createLink(transaction, user.id, 'reset_password'),
    );
  }

  async resetPassword(input: ResetPasswordRequest, requestId: string): Promise<void> {
    const passwordHash = await hashPassword(input.password);
    await this.prisma.$transaction(async (transaction) => {
      const userId = await this.consumeLink(transaction, input.token, 'reset_password');
      const now = new Date();
      const user = await transaction.user.findUniqueOrThrow({
        where: { id: userId },
        select: { emailVerifiedAt: true },
      });
      await transaction.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangedAt: now,
          failedLoginCount: 0,
          lockedUntil: null,
          // Using a link sent to the address shows that the address is theirs.
          emailVerifiedAt: user.emailVerifiedAt ?? now,
        },
      });
      // Whoever knew the old password is signed out everywhere.
      const ended = await this.sessions.revokeAllForUser(transaction, userId, 'password_reset');
      await this.audit.record(transaction, {
        actorId: userId,
        action: 'account.password_reset',
        targetType: 'user',
        targetId: userId,
        requestId,
        data: { sessionsEnded: ended },
      });
    });
  }

  // --- The signed-in account -------------------------------------------------------------------

  private toAccount(row: AccountRow): Account {
    const roles = toStaffRoles(row.roles.map((entry) => entry.role));
    const isStaff = roles.length > 0;
    const mfaEnabled = row.mfaEnabledAt !== null;
    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      phone: row.phone,
      roles,
      isStaff,
      mfaEnabled,
      mfaEnrolmentRequired: isStaff && this.config.auth.staffMfaRequired && !mfaEnabled,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async account(userId: string): Promise<Account> {
    const row = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: ACCOUNT_SELECT,
    });
    return this.toAccount(row);
  }

  async updateProfile(userId: string, input: UpdateProfileRequest): Promise<Account> {
    const row = await this.prisma.user.update({
      where: { id: userId },
      data: { fullName: input.fullName, phone: input.phone },
      select: ACCOUNT_SELECT,
    });
    return this.toAccount(row);
  }

  private async requirePassword(userId: string, password: string, field: string): Promise<void> {
    const { passwordHash } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!(await verifyPassword(passwordHash, password))) {
      throw new AppException('VALIDATION_FAILED', {
        errors: [{ path: field, code: 'INCORRECT', message: 'This is not your current password' }],
      });
    }
  }

  async changePassword(
    principal: Principal,
    input: ChangePasswordRequest,
    requestId: string,
  ): Promise<void> {
    await this.requirePassword(principal.userId, input.currentPassword, 'currentPassword');
    const passwordHash = await hashPassword(input.newPassword);
    await this.prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: principal.userId },
        data: { passwordHash, passwordChangedAt: new Date() },
      });
      // Every other browser is signed out. This one stays.
      const ended = await this.sessions.revokeAllForUser(
        transaction,
        principal.userId,
        'password_changed',
        principal.sessionId,
      );
      await this.audit.record(transaction, {
        actorId: principal.userId,
        action: 'account.password_changed',
        targetType: 'user',
        targetId: principal.userId,
        requestId,
        data: { otherSessionsEnded: ended },
      });
    });
  }

  // --- Two-step sign-in ------------------------------------------------------------------------

  /**
   * Makes a new authenticator key and returns it for the one and only time. Nothing is
   * switched on until `confirmMfa` has seen a code made with it.
   */
  async startMfaSetup(principal: Principal): Promise<MfaSetupResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: principal.userId },
      select: { email: true, mfaEnabledAt: true },
    });
    if (user.mfaEnabledAt !== null) {
      throw new AppException('CONFLICT', { detail: 'Two-step sign-in is already switched on.' });
    }
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: principal.userId },
      data: { mfaSecret: seal(this.keys.mfaSecret, secret), mfaLastStep: null },
    });
    return {
      secret,
      otpauthUri: otpauthUri({ secret, account: user.email, issuer: this.config.site.name }),
    };
  }

  async confirmMfa(principal: Principal, code: string, requestId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: principal.userId },
      select: { mfaSecret: true, mfaEnabledAt: true },
    });
    if (user.mfaEnabledAt !== null) {
      throw new AppException('CONFLICT', { detail: 'Two-step sign-in is already switched on.' });
    }
    const step = this.matchCode(user.mfaSecret, code, null);
    if (step === undefined) throw new AppException('MFA_CODE_INVALID');

    await this.prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: principal.userId },
        data: { mfaEnabledAt: new Date(), mfaLastStep: step },
      });
      // The code just given is the proof this session needs. Every other session of the
      // account has to sign in again, with the code.
      await this.sessions.markMfaVerified(transaction, principal.sessionId);
      await this.sessions.revokeAllForUser(
        transaction,
        principal.userId,
        'mfa_enabled',
        principal.sessionId,
      );
      await this.audit.record(transaction, {
        actorId: principal.userId,
        action: 'account.mfa_enabled',
        targetType: 'user',
        targetId: principal.userId,
        requestId,
      });
    });
  }

  async disableMfa(principal: Principal, password: string, requestId: string): Promise<void> {
    if (principal.isStaff && this.config.auth.staffMfaRequired) {
      throw new AppException('FORBIDDEN', {
        detail: 'Staff accounts must keep two-step sign-in switched on.',
      });
    }
    await this.requirePassword(principal.userId, password, 'password');
    await this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.user.updateMany({
        where: { id: principal.userId, mfaEnabledAt: { not: null } },
        data: { mfaEnabledAt: null, mfaSecret: null, mfaLastStep: null },
      });
      if (changed.count === 0) return;
      await this.audit.record(transaction, {
        actorId: principal.userId,
        action: 'account.mfa_disabled',
        targetType: 'user',
        targetId: principal.userId,
        requestId,
      });
    });
  }
}

/** True for the database's "that value already exists" error (Prisma P2002). */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}
