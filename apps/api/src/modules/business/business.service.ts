import { Injectable } from '@nestjs/common';
import type {
  AdminBusiness,
  AdminBusinessListQuery,
  AdminBusinessPage,
  AuditAction,
  Business,
  BusinessApplication,
  BusinessDecision,
  BusinessStatus,
  BuyingAs,
  MyBusinessResponse,
  PricingAudience,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { UserDirectory } from '../identity/index.js';
import { OutboxService } from '../outbox/index.js';
import { BUSINESS_EVENTS } from './business.events.js';

type BusinessRow = Prisma.BusinessGetPayload<object>;

function toBusiness(row: BusinessRow): Business {
  return {
    id: row.id,
    legalName: row.legalName,
    tradeName: row.tradeName,
    businessType: row.businessType,
    gstin: row.gstin,
    contactPhone: row.contactPhone,
    status: row.status,
    submittedAt: row.submittedAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewNote: row.reviewNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** What each decision needs the business to be, and what it makes it. */
const DECISIONS: Record<
  BusinessDecision,
  { from: BusinessStatus; to: BusinessStatus; action: AuditAction }
> = {
  approve: { from: 'submitted', to: 'approved', action: 'business.approved' },
  reject: { from: 'submitted', to: 'rejected', action: 'business.rejected' },
  suspend: { from: 'approved', to: 'suspended', action: 'business.suspended' },
  reinstate: { from: 'suspended', to: 'approved', action: 'business.reinstated' },
};

const GSTIN_TAKEN = new AppException('VALIDATION_FAILED', {
  errors: [
    {
      path: 'gstin',
      code: 'ALREADY_REGISTERED',
      message: 'A business with this GSTIN has already applied. Contact us if it is yours.',
    },
  ],
});

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}

/**
 * Business accounts.
 *
 * The one fact that matters to the rest of the store is `pricingAudienceFor`: whether a
 * person buys as a verified business. It is `business` only for an active member of a
 * business that staff have approved, and it is read from the database whenever it is asked.
 * Applying, being rejected, being suspended or having been a member once all leave a person
 * with what every visitor sees. Nothing a browser sends can change the answer.
 */
@Injectable()
export class BusinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly directory: UserDirectory,
  ) {}

  // --- The applicant -------------------------------------------------------------------------

  private activeMembership(userId: string) {
    return this.prisma.membership.findFirst({
      where: { userId, status: 'active' },
      select: { role: true, business: true },
    });
  }

  async pricingAudienceFor(userId: string | undefined): Promise<PricingAudience> {
    if (userId === undefined) return 'all';
    const approved = await this.prisma.membership.count({
      where: { userId, status: 'active', business: { status: 'approved' } },
    });
    return approved > 0 ? 'business' : 'all';
  }

  /**
   * For whom a person buys (Phase 9): the approved business they are an active member of,
   * or nobody but themselves. The same condition as `pricingAudienceFor`, with the business
   * named, so that a cart can say whose prices it shows and an order can record whom it
   * was placed for. Read with the caller's transaction where there is one.
   */
  async buyerStanding(
    userId: string | undefined,
    reader: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<BuyingAs> {
    if (userId === undefined) return { audience: 'all', business: null };
    const membership = await reader.membership.findFirst({
      where: { userId, status: 'active', business: { status: 'approved' } },
      select: { business: { select: { id: true, legalName: true } } },
    });
    return membership === null
      ? { audience: 'all', business: null }
      : {
          audience: 'business',
          business: { id: membership.business.id, name: membership.business.legalName },
        };
  }

  async mine(userId: string): Promise<MyBusinessResponse> {
    const membership = await this.activeMembership(userId);
    if (membership === null) {
      return { business: null, membershipRole: null, pricingAudience: 'all' };
    }
    return {
      business: toBusiness(membership.business),
      membershipRole: membership.role,
      pricingAudience: membership.business.status === 'approved' ? 'business' : 'all',
    };
  }

  /** Sends an application. The applicant becomes the owner of the new, unverified business. */
  async apply(
    principal: Principal,
    input: BusinessApplication,
    requestId: string,
  ): Promise<Business> {
    try {
      const row = await this.prisma.$transaction(async (transaction) => {
        const existing = await transaction.membership.count({
          where: { userId: principal.userId, status: 'active' },
        });
        if (existing > 0) {
          throw new AppException('CONFLICT', {
            detail: 'Your account already belongs to a business.',
          });
        }
        const business = await transaction.business.create({ data: { ...input } });
        await transaction.membership.create({
          data: { businessId: business.id, userId: principal.userId, role: 'owner' },
        });
        await this.audit.record(transaction, {
          actorId: principal.userId,
          action: 'business.submitted',
          targetType: 'business',
          targetId: business.id,
          requestId,
        });
        return business;
      });
      return toBusiness(row);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw await this.explainConflict(principal.userId);
    }
  }

  /**
   * A unique index refused the write. Either the tax number belongs to another business, or
   * the same person sent two applications at once and the other one won.
   */
  private async explainConflict(userId: string): Promise<AppException> {
    const member = await this.prisma.membership.count({ where: { userId, status: 'active' } });
    return member > 0
      ? new AppException('CONFLICT', { detail: 'Your account already belongs to a business.' })
      : GSTIN_TAKEN;
  }

  /**
   * Corrects the details of an application that is waiting or was rejected. A rejected one
   * goes back into the queue. Once a business is verified its details are what staff
   * checked, so only staff can change them.
   */
  async update(
    principal: Principal,
    input: BusinessApplication,
    requestId: string,
  ): Promise<Business> {
    const membership = await this.activeMembership(principal.userId);
    if (membership === null) {
      throw new AppException('NOT_FOUND', { detail: 'Your account has no business.' });
    }
    if (membership.role !== 'owner') {
      throw new AppException('FORBIDDEN', {
        detail: 'Only the person who applied can change the business details.',
      });
    }
    const { business } = membership;
    if (business.status !== 'submitted' && business.status !== 'rejected') {
      throw new AppException('CONFLICT', {
        detail: 'These details have been verified. Contact us to have them changed.',
      });
    }

    try {
      const row = await this.prisma.$transaction(async (transaction) => {
        const resubmitted = business.status === 'rejected';
        const changed = await transaction.business.updateMany({
          // Conditional on the status read above: a decision made meanwhile wins.
          where: { id: business.id, status: business.status },
          data: {
            ...input,
            ...(resubmitted ? { status: 'submitted', submittedAt: new Date() } : {}),
          },
        });
        if (changed.count !== 1) {
          throw new AppException('CONFLICT', {
            detail: 'This application has just been reviewed. Reload the page.',
          });
        }
        if (resubmitted) {
          await this.audit.record(transaction, {
            actorId: principal.userId,
            action: 'business.resubmitted',
            targetType: 'business',
            targetId: business.id,
            requestId,
          });
        }
        return transaction.business.findUniqueOrThrow({ where: { id: business.id } });
      });
      return toBusiness(row);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw GSTIN_TAKEN;
    }
  }

  // --- Staff ---------------------------------------------------------------------------------

  private async withMembers(rows: readonly BusinessRow[]): Promise<AdminBusiness[]> {
    const memberships = await this.prisma.membership.findMany({
      where: { businessId: { in: rows.map((row) => row.id) }, status: 'active' },
      select: { businessId: true, userId: true, role: true, createdAt: true },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
    const people = await this.directory.findByIds(memberships.map((entry) => entry.userId));
    return rows.map((row) => ({
      ...toBusiness(row),
      members: memberships
        .filter((entry) => entry.businessId === row.id)
        .flatMap((entry) => {
          const person = people.get(entry.userId);
          return person === undefined
            ? []
            : [
                {
                  userId: entry.userId,
                  fullName: person.fullName,
                  email: person.email,
                  role: entry.role,
                  since: entry.createdAt.toISOString(),
                },
              ];
        }),
    }));
  }

  /** Applications and businesses, the longest-waiting first. */
  async list(query: AdminBusinessListQuery): Promise<AdminBusinessPage> {
    const where = {
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.q === undefined
        ? {}
        : {
            OR: [
              { legalName: { contains: query.q, mode: 'insensitive' as const } },
              { tradeName: { contains: query.q, mode: 'insensitive' as const } },
              { gstin: query.q.toUpperCase() },
            ],
          }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.business.findMany({
        where,
        orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.business.count({ where }),
    ]);
    return {
      items: await this.withMembers(rows),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(id: string): Promise<AdminBusiness> {
    const row = await this.prisma.business.findUnique({ where: { id } });
    if (row === null) throw new AppException('NOT_FOUND', { detail: 'There is no such business.' });
    const [business] = await this.withMembers([row]);
    return business as AdminBusiness;
  }

  /** Records a decision by a member of staff. Each decision is possible from one status only. */
  async review(
    actor: Principal,
    id: string,
    decision: BusinessDecision,
    note: string,
    requestId: string,
  ): Promise<AdminBusiness> {
    const { from, to, action } = DECISIONS[decision];
    await this.prisma.$transaction(async (transaction) => {
      const exists = await transaction.business.count({ where: { id } });
      if (exists === 0)
        throw new AppException('NOT_FOUND', { detail: 'There is no such business.' });

      // Conditional on the status the decision starts from, so two members of staff deciding
      // at once cannot both succeed, and "approve" can never be applied to a rejected or
      // suspended business by replaying an old form.
      const changed = await transaction.business.updateMany({
        where: { id, status: from },
        data: { status: to, reviewedAt: new Date(), reviewedBy: actor.userId, reviewNote: note },
      });
      if (changed.count !== 1) {
        throw new AppException('CONFLICT', {
          detail: `This can only be done while the business is "${from}". Reload the page.`,
        });
      }
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action,
        targetType: 'business',
        targetId: id,
        requestId,
        data: { from, to, note },
      });
      await this.outbox.enqueue(transaction, {
        type: BUSINESS_EVENTS.decided,
        payload: { businessId: id, status: to },
      });
    });
    return this.get(id);
  }

  /** Adds an existing, confirmed account to a business as a buyer. */
  async addMember(
    actor: Principal,
    id: string,
    email: string,
    requestId: string,
  ): Promise<AdminBusiness> {
    const person = await this.directory.findByEmail(email);
    if (person === undefined || !person.emailVerified || !person.active) {
      throw new AppException('VALIDATION_FAILED', {
        errors: [
          {
            path: 'email',
            code: 'NO_ACCOUNT',
            message: 'No confirmed account has this email address. Ask them to register first.',
          },
        ],
      });
    }
    try {
      await this.prisma.$transaction(async (transaction) => {
        const exists = await transaction.business.count({ where: { id } });
        if (exists === 0)
          throw new AppException('NOT_FOUND', { detail: 'There is no such business.' });
        await transaction.membership.create({
          data: { businessId: id, userId: person.id, role: 'buyer' },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'business.member_added',
          targetType: 'business',
          targetId: id,
          requestId,
          data: { userId: person.id, role: 'buyer' },
        });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new AppException('CONFLICT', {
        detail:
          'This account already belongs to a business. A person buys for one business at a time.',
      });
    }
    return this.get(id);
  }

  /** Takes a buyer out of a business. The owner cannot be removed. */
  async removeMember(
    actor: Principal,
    id: string,
    userId: string,
    requestId: string,
  ): Promise<AdminBusiness> {
    await this.prisma.$transaction(async (transaction) => {
      const membership = await transaction.membership.findFirst({
        where: { businessId: id, userId, status: 'active' },
        select: { id: true, role: true },
      });
      if (membership === null) {
        throw new AppException('NOT_FOUND', {
          detail: 'This person is not a member of the business.',
        });
      }
      if (membership.role === 'owner') {
        throw new AppException('CONFLICT', {
          detail: 'The owner cannot be removed. Suspend the business instead.',
        });
      }
      await transaction.membership.update({
        where: { id: membership.id },
        data: { status: 'removed', removedAt: new Date() },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'business.member_removed',
        targetType: 'business',
        targetId: id,
        requestId,
        data: { userId },
      });
    });
    return this.get(id);
  }
}
