import { Injectable } from '@nestjs/common';
import {
  orderAddressSchema,
  type AdminOrder,
  type AdminOrderListQuery,
  type AdminOrderPage,
  type AdminShipmentListQuery,
  type AdminShipmentPage,
  type ShipOrderRequest,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { PaymentsService } from '../payments/index.js';
import { OrderTransitions, type StaffActor } from './order-transitions.js';
import {
  ORDER_VIEW,
  actorOf,
  inr,
  isDemoOrder,
  toLine,
  toShipment,
  totalsOf,
} from './order-view.js';

type Db = Prisma.TransactionClient;

const NO_SUCH_ORDER = 'There is no such order.';

const STAFF_VIEW = {
  ...ORDER_VIEW,
  buyer: { select: { id: true, fullName: true } },
} satisfies Prisma.OrderInclude;

/**
 * Orders as staff work on them: the lists, one order with its payments and history, and
 * the steps that move it on. Each step is one transaction with the order's row locked;
 * what a step does is in `OrderTransitions`.
 *
 * Staff see who placed an order by name. An email address is not shown here, and no
 * personal data goes into the audit entries the steps write.
 */
@Injectable()
export class OrdersAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly transitions: OrderTransitions,
  ) {}

  async list(query: AdminOrderListQuery): Promise<AdminOrderPage> {
    const attention = await this.payments.ordersNeedingAttention(this.prisma);
    const flagged = new Set(attention);
    const where = {
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.attention === undefined ? {} : { id: { in: attention } }),
      ...(query.q === undefined
        ? {}
        : { orderNumber: { contains: query.q.toUpperCase(), mode: 'insensitive' as const } }),
    } satisfies Prisma.OrderWhereInput;
    const [rows, total, toPack, packing, shipped] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          placedAt: true,
          totalMinor: true,
          shipTo: true,
          deliveryIsDemo: true,
          items: { select: { isDemo: true } },
        },
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.count({ where: { status: 'confirmed' } }),
      this.prisma.order.count({ where: { status: 'processing' } }),
      this.prisma.order.count({ where: { status: 'shipped' } }),
    ]);
    return {
      items: rows.map((row) => {
        const shipTo = orderAddressSchema.parse(row.shipTo);
        return {
          id: row.id,
          orderNumber: row.orderNumber,
          status: row.status,
          placedAt: row.placedAt.toISOString(),
          total: inr(row.totalMinor),
          lineCount: row.items.length,
          recipient: shipTo.fullName,
          city: shipTo.city,
          pinCode: shipTo.pinCode,
          attention: flagged.has(row.id),
          demo: isDemoOrder(row),
        };
      }),
      page: query.page,
      pageSize: query.pageSize,
      total,
      counts: { toPack, packing, shipped, attention: attention.length },
    };
  }

  async get(orderId: string): Promise<AdminOrder> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: STAFF_VIEW,
    });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
    const money = await this.payments.forStaff(this.prisma, orderId);

    // Names of the members of staff who took a step or asked for a refund.
    const staffIds = new Set<string>();
    for (const step of row.history) {
      if (step.actorId !== null && step.actorId !== row.buyerId) staffIds.add(step.actorId);
    }
    for (const refund of money.refunds) {
      if (refund.requestedById !== null) staffIds.add(refund.requestedById);
    }
    const staff = await this.prisma.user.findMany({
      where: { id: { in: [...staffIds] } },
      select: { id: true, fullName: true },
    });
    const nameOf = new Map(staff.map((one) => [one.id, one.fullName]));

    return {
      id: row.id,
      orderNumber: row.orderNumber,
      status: row.status,
      placedAt: row.placedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      closedAt: row.closedAt?.toISOString() ?? null,
      buyer: row.buyer,
      lines: row.items.map(toLine),
      shipTo: orderAddressSchema.parse(row.shipTo),
      billTo: orderAddressSchema.parse(row.billTo),
      delivery: {
        code: row.deliveryMethodCode,
        name: row.deliveryMethodName,
        demo: row.deliveryIsDemo,
      },
      totals: totalsOf(row),
      payments: money.payments,
      refunds: money.refunds.map(({ requestedById, ...refund }) => ({
        ...refund,
        requestedBy: requestedById === null ? null : (nameOf.get(requestedById) ?? null),
      })),
      shipment: row.shipment === null ? null : toShipment(row.shipment),
      history: row.history.map((step) => {
        const by = actorOf(step.actorId, row.buyerId);
        return {
          from: step.fromStatus,
          status: step.toStatus,
          at: step.createdAt.toISOString(),
          by,
          actorName:
            by === 'store' && step.actorId !== null ? (nameOf.get(step.actorId) ?? null) : null,
          reason: step.reason,
        };
      }),
      returns: row.returns.map((one) => ({
        id: one.id,
        state: one.state,
        createdAt: one.createdAt.toISOString(),
      })),
      summaryNumber: row.document?.number ?? null,
      actions: {
        startPacking: row.status === 'confirmed',
        ship: row.status === 'processing',
        deliver: row.status === 'shipped',
        cancel: row.status === 'confirmed' || row.status === 'processing',
      },
      demo: isDemoOrder(row),
    };
  }

  startPacking(orderId: string, staff: StaffActor): Promise<AdminOrder> {
    return this.change(orderId, (transaction, order, now) =>
      this.transitions.startPacking(transaction, order, staff, now),
    );
  }

  ship(orderId: string, details: ShipOrderRequest, staff: StaffActor): Promise<AdminOrder> {
    return this.change(orderId, (transaction, order, now) =>
      this.transitions.ship(transaction, order, details, staff, now),
    );
  }

  deliver(orderId: string, staff: StaffActor): Promise<AdminOrder> {
    return this.change(orderId, (transaction, order, now) =>
      this.transitions.deliver(transaction, order, staff, now),
    );
  }

  /** Cancels a paid order that has not been sent. What was paid is refunded in full. */
  cancel(orderId: string, reason: string, staff: StaffActor): Promise<AdminOrder> {
    return this.change(orderId, (transaction, order, now) =>
      this.transitions.cancelPaid(
        transaction,
        order,
        { actorId: staff.actorId, staff, reason },
        now,
      ),
    );
  }

  /** Refunds what remains of a payment that is not paying for anything. */
  async refundPayment(paymentId: string, reason: string, staff: StaffActor): Promise<AdminOrder> {
    const orderId = await this.payments.refundHeld(paymentId, { reason, ...staff });
    return this.get(orderId);
  }

  /** Shipments, the ones that began to be packed first at the top. */
  async shipments(query: AdminShipmentListQuery): Promise<AdminShipmentPage> {
    const where = query.state === undefined ? {} : { state: query.state };
    const [rows, total] = await Promise.all([
      this.prisma.shipment.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          order: {
            select: {
              orderNumber: true,
              shipTo: true,
              deliveryMethodName: true,
              deliveryIsDemo: true,
              items: { select: { isDemo: true } },
            },
          },
        },
      }),
      this.prisma.shipment.count({ where }),
    ]);
    return {
      items: rows.map((row) => {
        const shipTo = orderAddressSchema.parse(row.order.shipTo);
        return {
          ...toShipment(row),
          orderId: row.orderId,
          orderNumber: row.order.orderNumber,
          recipient: shipTo.fullName,
          city: shipTo.city,
          pinCode: shipTo.pinCode,
          deliveryMethod: row.order.deliveryMethodName,
          demo: isDemoOrder(row.order),
        };
      }),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  private async change(
    orderId: string,
    step: (
      transaction: Db,
      order: NonNullable<Awaited<ReturnType<OrderTransitions['lock']>>>,
      now: Date,
    ) => Promise<void>,
  ): Promise<AdminOrder> {
    await this.prisma.$transaction(async (transaction) => {
      const order = await this.transitions.lock(transaction, orderId);
      if (order === undefined) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
      await step(transaction, order, new Date());
    });
    return this.get(orderId);
  }
}
