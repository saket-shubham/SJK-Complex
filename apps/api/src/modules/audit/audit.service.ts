import { Injectable } from '@nestjs/common';
import {
  endOfUtcDay,
  startOfUtcDay,
  type AuditAction,
  type AuditListQuery,
  type AuditPage,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';

export interface AuditEntry {
  /** The user who made the change. Null for the system or a command run on the server. */
  actorId: string | null;
  action: AuditAction;
  targetType:
    | 'user'
    | 'business'
    | 'product'
    | 'category'
    | 'brand'
    | 'collection'
    | 'import'
    | 'warehouse'
    | 'inventory'
    | 'supplier'
    | 'pincode'
    | 'delivery_method'
    | 'quote'
    | 'order'
    | 'payment'
    | 'return'
    | 'report';
  targetId: string | null;
  /** Reference of the request, to find its log lines. */
  requestId?: string | null | undefined;
  /**
   * Details of the change: identifiers, statuses, the reason given. Never names, addresses,
   * email addresses or anything else that identifies a person; the log cannot be edited, so
   * personal data written here could never be corrected or erased.
   */
  data?: Prisma.InputJsonObject;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes an entry as part of the caller's transaction, so the record and the change it
   * describes are saved together or not at all.
   */
  async record(transaction: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
    await transaction.auditEvent.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        requestId: entry.requestId ?? null,
        data: entry.data ?? {},
      },
    });
  }

  /** One page of the log, newest first. */
  async list(query: AuditListQuery): Promise<AuditPage> {
    const where = {
      ...(query.action === undefined ? {} : { action: query.action }),
      ...(query.targetType === undefined ? {} : { targetType: query.targetType }),
      ...(query.targetId === undefined ? {} : { targetId: query.targetId }),
      ...(query.from === undefined && query.to === undefined
        ? {}
        : {
            occurredAt: {
              ...(query.from === undefined ? {} : { gte: startOfUtcDay(query.from) }),
              ...(query.to === undefined ? {} : { lt: endOfUtcDay(query.to) }),
            },
          }),
    } satisfies Prisma.AuditEventWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.auditEvent.count({ where }),
    ]);

    // The log stores only the actor's id. Their current email address is looked up when the
    // log is read, for the people still on record; it is the one read this module makes of
    // another module's table.
    const actorIds = [
      ...new Set(rows.flatMap((row) => (row.actorId === null ? [] : [row.actorId]))),
    ];
    const actors = await this.prisma.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, email: true },
    });
    const emailById = new Map(actors.map((actor) => [actor.id, actor.email]));

    return {
      items: rows.map((row) => ({
        id: row.id,
        occurredAt: row.occurredAt.toISOString(),
        actor:
          row.actorId === null
            ? null
            : { id: row.actorId, label: emailById.get(row.actorId) ?? 'Account no longer exists' },
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        requestId: row.requestId,
        data: (row.data ?? {}) as Record<string, unknown>,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }
}
