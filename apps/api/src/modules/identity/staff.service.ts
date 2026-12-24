import { Injectable } from '@nestjs/common';
import type { StaffListQuery, StaffListResponse, StaffMember, StaffRole } from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { SessionService, toStaffRoles } from './session.service.js';

const STAFF_SELECT = {
  id: true,
  email: true,
  fullName: true,
  status: true,
  mfaEnabledAt: true,
  emailVerifiedAt: true,
  roles: { select: { role: true } },
} satisfies Prisma.UserSelect;

type StaffRow = Prisma.UserGetPayload<{ select: typeof STAFF_SELECT }>;

function toStaffMember(row: StaffRow): StaffMember {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    roles: toStaffRoles(row.roles.map((entry) => entry.role)),
    mfaEnabled: row.mfaEnabledAt !== null,
    suspended: row.status !== 'active',
  };
}

/**
 * Who is staff, and with which roles.
 *
 * The rules: only an administrator changes roles; nobody changes their own, not even an
 * administrator; every change says why and is written to the audit log in the same
 * transaction. Because nobody can remove their own role, the store can never be left
 * without an administrator.
 */
/**
 * Why `npm run admin:create` did nothing. The message is written for the person running the
 * command, who is shown it by itself: it is an answer, not a fault.
 */
export class AdminCommandRefused extends Error {
  override readonly name = 'AdminCommandRefused';
}

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  /** Everyone who holds a staff role, or those of them a search or a role picks out. */
  async list(query: StaffListQuery): Promise<StaffListResponse> {
    const where = {
      roles: { some: query.role === undefined ? {} : { role: query.role } },
      ...(query.q === undefined
        ? {}
        : {
            OR: [
              { fullName: { contains: query.q, mode: 'insensitive' as const } },
              { email: { contains: query.q.toLowerCase() } },
            ],
          }),
    } satisfies Prisma.UserWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: STAFF_SELECT,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items: rows.map(toStaffMember), page: query.page, pageSize: query.pageSize, total };
  }

  /** One account by its exact email address, whether or not it is staff yet. */
  async lookup(email: string): Promise<StaffMember> {
    const row = await this.prisma.user.findUnique({ where: { email }, select: STAFF_SELECT });
    if (row === null) {
      throw new AppException('NOT_FOUND', {
        detail: 'There is no account with this email address.',
      });
    }
    return toStaffMember(row);
  }

  /** Replaces the roles an account holds with exactly `roles`. */
  async setRoles(
    actor: Principal,
    userId: string,
    roles: readonly StaffRole[],
    reason: string,
    requestId: string,
  ): Promise<StaffMember> {
    if (actor.userId === userId) {
      throw new AppException('FORBIDDEN', {
        detail: 'You cannot change your own roles. Ask another administrator.',
      });
    }

    return this.prisma.$transaction(async (transaction) => {
      const target = await transaction.user.findUnique({
        where: { id: userId },
        select: STAFF_SELECT,
      });
      if (target === null) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such account.' });
      }
      if (target.emailVerifiedAt === null && roles.length > 0) {
        throw new AppException('CONFLICT', {
          detail: 'This account has not confirmed its email address, so it cannot be given a role.',
        });
      }

      const before = toStaffRoles(target.roles.map((entry) => entry.role));
      const added = roles.filter((role) => !before.includes(role));
      const removed = before.filter((role) => !roles.includes(role));
      if (added.length === 0 && removed.length === 0) return toStaffMember(target);

      if (removed.length > 0) {
        await transaction.userRole.deleteMany({ where: { userId, role: { in: removed } } });
      }
      if (added.length > 0) {
        await transaction.userRole.createMany({
          data: added.map((role) => ({ userId, role, grantedBy: actor.userId })),
        });
      }
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'staff.roles_changed',
        targetType: 'user',
        targetId: userId,
        requestId,
        data: { before, after: toStaffRoles(roles), reason },
      });

      const updated = await transaction.user.findUniqueOrThrow({
        where: { id: userId },
        select: STAFF_SELECT,
      });
      return toStaffMember(updated);
    });
  }

  /**
   * Switches two-step sign-in off for someone who has lost their authenticator, and signs
   * them out everywhere. They set it up again at their next sign-in.
   */
  async resetMfa(
    actor: Principal,
    userId: string,
    reason: string,
    requestId: string,
  ): Promise<void> {
    if (actor.userId === userId) {
      throw new AppException('FORBIDDEN', {
        detail: 'You cannot reset your own two-step sign-in. Ask another administrator.',
      });
    }
    await this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.user.updateMany({
        where: { id: userId },
        data: { mfaEnabledAt: null, mfaSecret: null, mfaLastStep: null },
      });
      if (changed.count === 0) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such account.' });
      }
      const ended = await this.sessions.revokeAllForUser(transaction, userId, 'mfa_reset');
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'staff.mfa_reset',
        targetType: 'user',
        targetId: userId,
        requestId,
        data: { reason, sessionsEnded: ended },
      });
    });
  }

  /**
   * Suspends a customer's account, or lifts the suspension. A suspended account cannot
   * sign in, and suspending it ends every session it has.
   *
   * Only for an account that holds no staff role: a member of staff is dealt with by
   * taking the roles away, which keeps the rule that the store always has an
   * administrator in one place. Nobody suspends their own account.
   */
  async setAccountStatus(
    actor: Principal,
    userId: string,
    to: 'suspended' | 'active',
    reason: string,
    requestId: string,
  ): Promise<void> {
    if (actor.userId === userId) {
      throw new AppException('CONFLICT', {
        detail: 'You cannot suspend or reinstate your own account.',
      });
    }
    await this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.findUnique({
        where: { id: userId },
        select: { status: true, roles: { select: { role: true } } },
      });
      if (user === null) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such account.' });
      }
      if (user.roles.length > 0) {
        throw new AppException('CONFLICT', {
          detail: 'This account holds a staff role. Take its roles away on the staff page first.',
        });
      }
      // Once: of two requests for the same change, one finds nothing to do.
      const changed = await transaction.user.updateMany({
        where: { id: userId, status: to === 'suspended' ? 'active' : 'suspended' },
        data: { status: to },
      });
      if (changed.count === 0) {
        throw new AppException('CONFLICT', {
          detail:
            to === 'suspended'
              ? 'This account is already suspended.'
              : 'This account is not suspended.',
        });
      }
      const ended =
        to === 'suspended'
          ? await this.sessions.revokeAllForUser(transaction, userId, 'suspended')
          : 0;
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: to === 'suspended' ? 'account.suspended' : 'account.reinstated',
        targetType: 'user',
        targetId: userId,
        requestId,
        data: { reason, sessionsEnded: ended },
      });
    });
  }

  /**
   * Makes the store's first administrator. Run from the command line on the server
   * (`npm run admin:create`), because before there is an administrator nobody can be given a
   * role through the site. It refuses once an administrator exists.
   */
  async bootstrapAdmin(email: string): Promise<{ userId: string }> {
    return this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.userRole.count({ where: { role: 'admin' } });
      if (existing > 0) {
        throw new AdminCommandRefused(
          'An administrator already exists. Roles are now given in the back office, under Settings.',
        );
      }
      const user = await transaction.user.findUnique({
        where: { email },
        select: { id: true, emailVerifiedAt: true, status: true },
      });
      if (user === null) {
        throw new AdminCommandRefused(
          'No account has this email address. Register on the site first.',
        );
      }
      if (user.emailVerifiedAt === null || user.status !== 'active') {
        throw new AdminCommandRefused(
          'This account has not confirmed its email address, or is suspended.',
        );
      }
      await transaction.userRole.create({
        data: { userId: user.id, role: 'admin', grantedBy: null },
      });
      await this.audit.record(transaction, {
        actorId: null,
        action: 'staff.admin_bootstrapped',
        targetType: 'user',
        targetId: user.id,
        data: { via: 'command line' },
      });
      return { userId: user.id };
    });
  }
}
