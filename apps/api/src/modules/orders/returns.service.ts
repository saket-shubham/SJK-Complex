import { Injectable } from '@nestjs/common';
import type {
  AdminReturn,
  AdminReturnListQuery,
  AdminReturnPage,
  FieldError,
  Return,
  ReturnListQuery,
  ReturnPage,
  ReturnRequest,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { AuditService } from '../audit/index.js';
import { OutboxService } from '../outbox/index.js';
import { PaymentsService } from '../payments/index.js';
import { OrderTransitions, type StaffActor } from './order-transitions.js';
import { inr, returnWindowEnd, returnedQuantity } from './order-view.js';
import { ORDER_EVENTS } from './order.events.js';

const NO_SUCH_ORDER = 'There is no such order in your account.';
const NO_SUCH_RETURN = 'There is no such return.';

const RETURN_VIEW = {
  order: {
    select: {
      orderNumber: true,
      buyer: { select: { id: true, fullName: true } },
    },
  },
  items: { include: { orderItem: true } },
  refund: { select: { status: true, amountMinor: true } },
} satisfies Prisma.ReturnInclude;
type ReturnRow = Prisma.ReturnGetPayload<{ include: typeof RETURN_VIEW }>;

/** What the goods of a return cost when they were ordered. The delivery charge is not part of it. */
function goodsValueOf(row: {
  items: readonly { quantity: number; orderItem: { unitPriceMinor: bigint } }[];
}): bigint {
  return row.items.reduce(
    (total, item) => total + item.orderItem.unitPriceMinor * BigInt(item.quantity),
    0n,
  );
}

function toReturn(row: ReturnRow): Return {
  const lines = [...row.items].sort((a, b) => a.orderItem.lineNo - b.orderItem.lineNo);
  return {
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.order.orderNumber,
    state: row.state,
    reason: row.reason,
    note: row.note,
    lines: lines.map(({ orderItem, quantity }) => ({
      lineNo: orderItem.lineNo,
      sku: orderItem.sku,
      title: orderItem.title,
      variantName: orderItem.variantName,
      pack: { quantity: orderItem.packQuantity, unit: orderItem.packUnit },
      demo: orderItem.isDemo,
      quantity,
      unitPrice: inr(orderItem.unitPriceMinor),
      amount: inr(orderItem.unitPriceMinor * BigInt(quantity)),
    })),
    goodsValue: inr(goodsValueOf(row)),
    decisionNote: row.decisionNote,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    receivedAt: row.receivedAt?.toISOString() ?? null,
    refund:
      row.refund === null
        ? null
        : { status: row.refund.status, amount: inr(row.refund.amountMinor) },
  };
}

/**
 * Returns.
 *
 * A buyer may ask to return lines of an order of their own that was delivered, within
 * `RETURN_WINDOW_DAYS` of delivery, and never more packs of a line than were ordered,
 * counting every return of the order that was not refused. The request names lines and
 * numbers of packs and no amount.
 *
 * Staff accept or refuse a request. When the goods have come back, staff record it, and
 * that refunds their value, as the order priced them, from the order's payment. The
 * refund is bounded by what was received (`PaymentsService`). The return becomes
 * `refunded` when the provider confirms the refund. Putting the goods back into stock is
 * a stock adjustment of its own, made by whoever looked at them.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly transitions: OrderTransitions,
    private readonly payments: PaymentsService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  // --- The buyer -----------------------------------------------------------------------

  async request(userId: string, orderId: string, body: ReturnRequest): Promise<Return> {
    const returnId = await this.prisma.$transaction(async (transaction) => {
      // The order's row is locked, so two requests for one order are counted one after
      // the other. The database counts again besides (trigger `return_items_within_order`).
      const locked = await this.transitions.lock(transaction, orderId, userId);
      if (locked === undefined) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
      const order = await transaction.order.findUniqueOrThrow({
        where: { id: orderId },
        select: {
          status: true,
          closedAt: true,
          items: {
            select: {
              id: true,
              lineNo: true,
              quantity: true,
              returnItems: { select: { quantity: true, returned: { select: { state: true } } } },
            },
          },
        },
      });
      if (order.status !== 'delivered') {
        throw new AppException('CONFLICT', {
          detail: 'A return can be asked for once the order has been delivered.',
        });
      }
      const windowEnd = returnWindowEnd(order, this.config.orders.returnWindowDays);
      if (windowEnd === null || windowEnd <= new Date()) {
        throw new AppException('CONFLICT', {
          detail: 'The time in which this order could be returned is over.',
        });
      }

      const errors: FieldError[] = [];
      const chosen = body.lines.flatMap((line, index) => {
        const item = order.items.find((one) => one.lineNo === line.lineNo);
        if (item === undefined) {
          errors.push({
            path: `lines.${index}.lineNo`,
            code: 'INVALID',
            message: 'The order has no such line.',
          });
          return [];
        }
        if (line.quantity > item.quantity - returnedQuantity(item)) {
          errors.push({
            path: `lines.${index}.quantity`,
            code: 'TOO_BIG',
            message: 'This is more than can still be returned of this line.',
          });
          return [];
        }
        return [{ orderItemId: item.id, quantity: line.quantity }];
      });
      if (errors.length > 0) throw new AppException('VALIDATION_FAILED', { errors });

      const created = await transaction.return.create({
        data: {
          orderId,
          requestedBy: userId,
          reason: body.reason,
          note: body.note,
          items: { create: chosen },
        },
        select: { id: true },
      });
      return created.id;
    });
    return this.getOwn(userId, returnId);
  }

  async listOwn(userId: string, query: ReturnListQuery): Promise<ReturnPage> {
    const where = { requestedBy: userId, order: { buyerId: userId } };
    const [rows, total] = await Promise.all([
      this.prisma.return.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: RETURN_VIEW,
      }),
      this.prisma.return.count({ where }),
    ]);
    return { items: rows.map(toReturn), page: query.page, pageSize: query.pageSize, total };
  }

  /** One of the buyer's own returns. Another account's is "not found". */
  async getOwn(userId: string, returnId: string): Promise<Return> {
    const row = await this.prisma.return.findFirst({
      where: { id: returnId, order: { buyerId: userId } },
      include: RETURN_VIEW,
    });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_RETURN });
    return toReturn(row);
  }

  // --- Staff ---------------------------------------------------------------------------

  /** Returns for staff, the oldest request first. */
  async list(query: AdminReturnListQuery): Promise<AdminReturnPage> {
    const where = {
      ...(query.state === undefined ? {} : { state: query.state }),
      ...(query.buyerId === undefined ? {} : { requestedBy: query.buyerId }),
      ...(query.q === undefined
        ? {}
        : { order: { orderNumber: { contains: query.q, mode: 'insensitive' as const } } }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.return.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: RETURN_VIEW,
      }),
      this.prisma.return.count({ where }),
    ]);
    const names = await this.namesOf(rows);
    return {
      items: rows.map((row) => toStaffReturn(row, names)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(returnId: string): Promise<AdminReturn> {
    const row = await this.prisma.return.findUnique({
      where: { id: returnId },
      include: RETURN_VIEW,
    });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_RETURN });
    return toStaffReturn(row, await this.namesOf([row]));
  }

  /** Staff agree to a return. The note is shown to the buyer. */
  accept(returnId: string, note: string | null, staff: StaffActor): Promise<AdminReturn> {
    return this.decide(returnId, 'accepted', note, staff);
  }

  /** Staff refuse a return. The reason is shown to the buyer. */
  reject(returnId: string, reason: string, staff: StaffActor): Promise<AdminReturn> {
    return this.decide(returnId, 'rejected', reason, staff);
  }

  /**
   * The goods came back. Their value is refunded from the order's payment, in the same
   * transaction: either the return is received and its refund exists, or neither.
   */
  async receive(returnId: string, staff: StaffActor): Promise<AdminReturn> {
    await this.prisma.$transaction(async (transaction) => {
      const found = await transaction.return.findUnique({
        where: { id: returnId },
        select: { orderId: true },
      });
      if (found === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_RETURN });
      const order = await this.transitions.lock(transaction, found.orderId);
      if (order === undefined) throw new Error('A return names an order that does not exist');

      const { count } = await transaction.return.updateMany({
        where: { id: returnId, state: 'accepted' },
        data: { state: 'received', receivedAt: new Date() },
      });
      if (count === 0) {
        throw new AppException('CONFLICT', {
          detail: 'Only a return that was accepted, and not yet received, can be received.',
        });
      }
      const row = await transaction.return.findUniqueOrThrow({
        where: { id: returnId },
        select: { items: { select: { quantity: true, orderItem: true } } },
      });
      const amountMinor = goodsValueOf(row);
      const refundId = await this.payments.refundReturn(transaction, {
        orderId: found.orderId,
        returnId,
        amountMinor,
        requestedBy: staff.actorId,
      });
      await this.audit.record(transaction, {
        actorId: staff.actorId,
        action: 'return.received',
        targetType: 'return',
        targetId: returnId,
        requestId: staff.requestId,
        data: {
          orderId: found.orderId,
          orderNumber: order.orderNumber,
          refundId,
          refundMinor: Number(amountMinor),
        },
      });
    });
    return this.get(returnId);
  }

  private async decide(
    returnId: string,
    to: 'accepted' | 'rejected',
    note: string | null,
    staff: StaffActor,
  ): Promise<AdminReturn> {
    await this.prisma.$transaction(async (transaction) => {
      const found = await transaction.return.findUnique({
        where: { id: returnId },
        select: { orderId: true, order: { select: { orderNumber: true } } },
      });
      if (found === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_RETURN });
      // Decided once: the update changes only a request that still waits.
      const { count } = await transaction.return.updateMany({
        where: { id: returnId, state: 'requested' },
        data: { state: to, decisionNote: note, decidedBy: staff.actorId, decidedAt: new Date() },
      });
      if (count === 0) {
        throw new AppException('CONFLICT', { detail: 'This return has already been decided.' });
      }
      await this.audit.record(transaction, {
        actorId: staff.actorId,
        action: to === 'accepted' ? 'return.accepted' : 'return.rejected',
        targetType: 'return',
        targetId: returnId,
        requestId: staff.requestId,
        data: {
          orderId: found.orderId,
          orderNumber: found.order.orderNumber,
          ...(to === 'rejected' ? { reason: note } : {}),
        },
      });
      await this.outbox.enqueue(transaction, {
        type: ORDER_EVENTS.returnDecided,
        payload: { returnId },
      });
    });
    return this.get(returnId);
  }

  private async namesOf(rows: readonly ReturnRow[]): Promise<Map<string, string>> {
    const ids = [
      ...new Set(rows.flatMap((row) => (row.decidedBy === null ? [] : [row.decidedBy]))),
    ];
    if (ids.length === 0) return new Map();
    const staff = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true },
    });
    return new Map(staff.map((one) => [one.id, one.fullName]));
  }
}

function toStaffReturn(row: ReturnRow, names: ReadonlyMap<string, string>): AdminReturn {
  return {
    ...toReturn(row),
    buyer: row.order.buyer,
    decidedBy: row.decidedBy === null ? null : (names.get(row.decidedBy) ?? null),
    actions: { decide: row.state === 'requested', receive: row.state === 'accepted' },
    demo: row.items.some((item) => item.orderItem.isDemo),
  };
}
