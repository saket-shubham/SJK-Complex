import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { HandOverRequest, OrderStatus } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import type { Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { AuditService } from '../audit/index.js';
import { CartService } from '../cart/index.js';
import { StockService, type StockReference } from '../inventory/index.js';
import { OutboxService } from '../outbox/index.js';
import {
  PaymentEvents,
  PaymentsService,
  type CaptureResult,
  type CapturedPayment,
  type PaymentListener,
  type SettledRefund,
} from '../payments/index.js';
import { Carriers, trackingSourceOf } from '../shipping/index.js';
import { OrderHooks } from './order-hooks.js';
import { newDocumentNumber } from './order-number.js';
import { ORDER_EVENTS } from './order.events.js';
import { writeTrackingEvent } from './tracking-events.js';

type Db = Prisma.TransactionClient;

/** The name of an order's hold on stock. */
export function stockReferenceOf(orderId: string): StockReference {
  return { type: 'order', id: orderId };
}

/** A member of staff acting on an order. */
export interface StaffActor {
  actorId: string;
  requestId: string;
}

export interface LockedOrder {
  id: string;
  status: OrderStatus;
  orderNumber: string;
  buyerId: string;
}

/** The longest reason the order's history keeps. The audit log keeps all of it. */
const HISTORY_REASON_LENGTH = 200;

/**
 * Every step an order takes after it is placed, each as one conditional update with its
 * history row, its stock change and its messages in the caller's transaction.
 *
 *   pending_payment  to confirmed (a payment was received), cancelled or expired
 *   confirmed        to processing (staff begin to pack) or cancelled
 *   processing       to shipped (handed to the carrier) or cancelled
 *   shipped          to delivered, or cancelled when it could not be delivered (Phase 10)
 *
 * The update of each step names the state it starts from, so of two requests for the same
 * step one finds nothing to do. The database refuses any other step besides (the trigger
 * `orders_keep_what_was_placed`).
 *
 * Stock follows the order: held with a time limit while it waits for payment, held
 * without one once it is paid for (`StockService.secure`), taken out of the warehouse
 * when it is sent (`commit`), and given back when it is cancelled or lapses (`release`).
 *
 * This class is also the one that hears about payments. An order becomes `confirmed`
 * here and nowhere else, and only when `PaymentsService` has processed a provider's
 * verified message for the order's own amount.
 */
@Injectable()
export class OrderTransitions implements OnModuleInit, PaymentListener {
  constructor(
    private readonly config: AppConfig,
    private readonly stock: StockService,
    private readonly carts: CartService,
    private readonly payments: PaymentsService,
    private readonly paymentEvents: PaymentEvents,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly carriers: Carriers,
    private readonly hooks: OrderHooks,
  ) {}

  onModuleInit(): void {
    this.paymentEvents.listen(this);
  }

  /** Locks an order's row until the transaction ends and reads where it stands. */
  async lock(transaction: Db, orderId: string, buyerId?: string): Promise<LockedOrder | undefined> {
    const rows = await transaction.$queryRaw<LockedOrder[]>`
      SELECT id,
             status::text AS status,
             order_number AS "orderNumber",
             buyer_id AS "buyerId"
      FROM orders
      WHERE id = ${orderId}::uuid
      FOR UPDATE`;
    const [order] = rows;
    // Another account's order is the same as none.
    if (order === undefined || (buyerId !== undefined && order.buyerId !== buyerId)) {
      return undefined;
    }
    return order;
  }

  // --- Before payment ------------------------------------------------------------------

  /**
   * Moves an order out of "waiting for payment" without its having been paid for, once.
   * The statement changes only an order that is still waiting, so of two requests to
   * close the same order one finds nothing to do: the history gets one row and the stock
   * is given back one time.
   */
  async closeUnpaid(
    transaction: Db,
    orderId: string,
    to: 'cancelled' | 'expired',
    actorId: string | null,
    now: Date,
  ): Promise<boolean> {
    const { count } = await transaction.order.updateMany({
      where: { id: orderId, status: 'pending_payment' },
      data: { status: to, closedAt: now },
    });
    if (count === 0) return false;
    await transaction.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus: 'pending_payment',
        toStatus: to,
        actorId,
        reason: to === 'cancelled' ? 'Cancelled by the buyer' : 'Not paid for in time',
      },
    });
    await this.stock.release(stockReferenceOf(orderId), transaction);
    // Whoever made the order is told in the same transaction: a quotation is opened again.
    await this.hooks.closedUnpaid(transaction, { orderId, to, at: now });
    return true;
  }

  // --- Payment -------------------------------------------------------------------------

  /**
   * A payment of the order's own amount was received. The order is confirmed if it is
   * still waiting and its goods are still held; then its goods are kept for it, its
   * summary is written, what was ordered leaves the cart, and the buyer is told.
   *
   * The caller (`PaymentsService`) holds the order's row locked.
   */
  async captured(transaction: Db, payment: CapturedPayment): Promise<CaptureResult> {
    const order = await transaction.order.findUnique({
      where: { id: payment.orderId },
      select: {
        status: true,
        confirmedAt: true,
        cartId: true,
        items: { select: { offerId: true, quantity: true } },
      },
    });
    if (order === null) throw new Error('A payment names an order that does not exist');
    if (order.status !== 'pending_payment') {
      return order.confirmedAt === null ? 'order_closed' : 'already_paid';
    }

    // An order is confirmed with all of its goods or not at all. If the hold has run out
    // (the payment came very late and the sweep was faster), the order lapses now and the
    // payment waits for staff to send it back.
    const kept = await this.stock.secure(stockReferenceOf(payment.orderId), transaction);
    if (kept === 0) {
      await this.closeUnpaid(transaction, payment.orderId, 'expired', null, payment.at);
      return 'order_closed';
    }

    const { count } = await transaction.order.updateMany({
      where: { id: payment.orderId, status: 'pending_payment' },
      data: { status: 'confirmed', confirmedAt: payment.at },
    });
    if (count === 0) throw new Error('An order changed while its row was locked');
    await transaction.orderStatusHistory.create({
      data: {
        orderId: payment.orderId,
        fromStatus: 'pending_payment',
        toStatus: 'confirmed',
        actorId: null,
        reason: 'Payment received',
      },
    });
    await transaction.orderDocument.create({
      data: {
        orderId: payment.orderId,
        number: await this.unusedDocumentNumber(transaction),
        kind: 'order_summary',
        sellerName: this.config.site.name,
        paidWith: payment.provider.label,
        sandbox: payment.provider.sandbox,
        paidAt: payment.at,
        issuedAt: payment.at,
      },
    });
    if (order.cartId !== null) {
      await this.carts.removeOrdered(transaction, order.cartId, order.items);
    }
    await this.outbox.enqueue(transaction, {
      type: ORDER_EVENTS.confirmed,
      payload: { orderId: payment.orderId },
    });
    return 'confirmed';
  }

  /** The provider confirmed or refused a refund. */
  async refundSettled(transaction: Db, refund: SettledRefund): Promise<void> {
    if (refund.status !== 'processed') return;
    if (refund.returnId !== null) {
      await transaction.return.updateMany({
        where: { id: refund.returnId, state: 'received' },
        data: { state: 'refunded' },
      });
    }
    await this.outbox.enqueue(transaction, {
      type: ORDER_EVENTS.refundProcessed,
      payload: { orderId: refund.orderId, refundId: refund.refundId },
    });
  }

  // --- After payment -------------------------------------------------------------------

  /**
   * Cancels an order that was paid for and not yet sent: its goods are given back and
   * what was paid is refunded in full. The buyer may do it until packing begins; staff
   * until the order is sent. The caller holds the order's row locked.
   */
  async cancelPaid(
    transaction: Db,
    order: LockedOrder,
    by: { actorId: string; staff: StaffActor | null; reason: string | null },
    now: Date,
  ): Promise<void> {
    const from: OrderStatus[] = by.staff === null ? ['confirmed'] : ['confirmed', 'processing'];
    const { count } = await transaction.order.updateMany({
      where: { id: order.id, status: { in: from } },
      data: { status: 'cancelled', closedAt: now },
    });
    if (count === 0) {
      throw new AppException('CONFLICT', {
        detail:
          by.staff === null
            ? 'This order is already being packed or has been sent, so it can no longer be cancelled here.'
            : 'This order cannot be cancelled as it stands.',
      });
    }
    await transaction.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'cancelled',
        actorId: by.actorId,
        reason:
          by.staff === null
            ? 'Cancelled by the buyer'
            : (by.reason ?? 'Cancelled by the store').slice(0, HISTORY_REASON_LENGTH),
      },
    });
    // Nothing was sent: a shipment that was only being prepared is no shipment.
    await transaction.shipment.deleteMany({ where: { orderId: order.id, state: 'preparing' } });
    await this.stock.release(stockReferenceOf(order.id), transaction);
    const refund = await this.payments.refundPaid(transaction, {
      orderId: order.id,
      requestedBy: by.staff === null ? null : by.actorId,
      note: by.reason,
    });
    await this.outbox.enqueue(transaction, {
      type: ORDER_EVENTS.cancelled,
      payload: { orderId: order.id, refundMinor: Number(refund?.amountMinor ?? 0n) },
    });
    if (by.staff !== null) {
      await this.audit.record(transaction, {
        actorId: by.actorId,
        action: 'order.cancelled_by_staff',
        targetType: 'order',
        targetId: order.id,
        requestId: by.staff.requestId,
        data: {
          orderNumber: order.orderNumber,
          from: order.status,
          reason: by.reason,
          refundId: refund?.refundId ?? null,
          refundMinor: Number(refund?.amountMinor ?? 0n),
        },
      });
    }
  }

  /** Staff begin to pack a paid order: its shipment begins. */
  async startPacking(
    transaction: Db,
    order: LockedOrder,
    staff: StaffActor,
    now: Date,
  ): Promise<void> {
    await this.step(transaction, order, 'confirmed', 'processing', staff.actorId, null, now);
    const item = await transaction.orderItem.findFirst({
      where: { orderId: order.id },
      orderBy: { lineNo: 'asc' },
      select: { sellerId: true },
    });
    if (item === null) throw new Error('An order has no lines');
    await transaction.shipment.create({
      data: { orderId: order.id, sellerId: item.sellerId, state: 'preparing', createdAt: now },
    });
    await this.audit.record(transaction, {
      actorId: staff.actorId,
      action: 'order.packing_started',
      targetType: 'order',
      targetId: order.id,
      requestId: staff.requestId,
      data: { orderNumber: order.orderNumber },
    });
  }

  /**
   * The order is handed to the carrier. This is when its goods leave the stock: the hold
   * becomes a sale. If nothing is held any more the step is refused and nothing changes.
   *
   * The carrier adapter books the consignment: by hand, staff name the carrier; the
   * simulator makes one up and marks it as demo. The first tracking event is written.
   */
  async ship(
    transaction: Db,
    order: LockedOrder,
    details: HandOverRequest,
    staff: StaffActor,
    now: Date,
  ): Promise<void> {
    await this.step(transaction, order, 'processing', 'shipped', staff.actorId, null, now);
    const shipment = await transaction.shipment.findUnique({
      where: { orderId: order.id },
      select: { id: true },
    });
    if (shipment === null) throw new Error('An order being packed has no shipment');
    const carrier = this.carriers.current();
    const booking = await carrier.book({
      shipmentId: shipment.id,
      orderNumber: order.orderNumber,
      attempt: 1,
      carrier: details.carrier,
      trackingRef: details.trackingRef,
    });
    const { count } = await transaction.shipment.updateMany({
      where: { id: shipment.id, state: 'preparing' },
      data: {
        state: 'shipped',
        carrier: booking.carrier,
        trackingRef: booking.trackingRef,
        provider: carrier.code,
        isDemo: booking.demo,
        shippedAt: now,
      },
    });
    if (count === 0) throw new Error('An order being packed has no shipment');
    await writeTrackingEvent(transaction, {
      shipmentId: shipment.id,
      kind: 'booked',
      source: trackingSourceOf(carrier.code),
      isDemo: booking.demo,
      actorId: staff.actorId,
      at: now,
    });
    const sold = await this.stock.commit(stockReferenceOf(order.id), transaction);
    if (sold.length === 0) {
      throw new AppException('CONFLICT', {
        detail:
          'The goods of this order are no longer held for it, so it cannot be sent. Check its stock.',
      });
    }
    await this.outbox.enqueue(transaction, {
      type: ORDER_EVENTS.shipped,
      payload: { orderId: order.id },
    });
    await this.audit.record(transaction, {
      actorId: staff.actorId,
      action: 'order.shipped',
      targetType: 'order',
      targetId: order.id,
      requestId: staff.requestId,
      data: {
        orderNumber: order.orderNumber,
        carrier: booking.carrier,
        trackingRef: booking.trackingRef,
      },
    });
  }

  /**
   * The order reached its buyer. From now a return may be asked for.
   *
   * Refused while the carrier's last word on the shipment is a problem: staff decide
   * first whether it is sent again or given up. The last tracking event is written.
   */
  async deliver(
    transaction: Db,
    order: LockedOrder,
    staff: StaffActor,
    now: Date,
    note: string | null = null,
  ): Promise<void> {
    const shipment = await transaction.shipment.findUnique({
      where: { orderId: order.id },
      select: { id: true, state: true, provider: true, isDemo: true },
    });
    if (shipment?.state === 'exception') {
      throw new AppException('CONFLICT', {
        detail:
          'The carrier reported a problem with this shipment. Decide first whether it is sent again or given up.',
      });
    }
    await this.step(transaction, order, 'shipped', 'delivered', staff.actorId, now, now);
    if (shipment === null) throw new Error('An order that was sent has no shipment');
    const { count } = await transaction.shipment.updateMany({
      where: { id: shipment.id, state: 'shipped' },
      data: { state: 'delivered', deliveredAt: now },
    });
    if (count === 0) throw new Error('An order that was sent has no shipment on its way');
    await writeTrackingEvent(transaction, {
      shipmentId: shipment.id,
      kind: 'delivered',
      source: trackingSourceOf(shipment.provider),
      isDemo: shipment.isDemo,
      note,
      actorId: staff.actorId,
      at: now,
    });
    await this.outbox.enqueue(transaction, {
      type: ORDER_EVENTS.delivered,
      payload: { orderId: order.id },
    });
    await this.audit.record(transaction, {
      actorId: staff.actorId,
      action: 'order.delivered',
      targetType: 'order',
      targetId: order.id,
      requestId: staff.requestId,
      data: { orderNumber: order.orderNumber },
    });
  }

  /**
   * Gives up a shipment the carrier could not deliver: the order is cancelled and what
   * was paid is refunded in full. Only while the shipment waits for a decision, and only
   * by staff, with a reason. The caller holds the order's row locked.
   *
   * The goods left the stock when the order was sent, and this step does not put them
   * back: nobody knows yet whether they will come back, or in what state. When they do,
   * a person records them with a stock adjustment.
   */
  async cancelUndelivered(
    transaction: Db,
    order: LockedOrder,
    staff: StaffActor,
    reason: string,
    now: Date,
  ): Promise<void> {
    const shipment = await transaction.shipment.findUnique({
      where: { orderId: order.id },
      select: { id: true, state: true },
    });
    if (shipment?.state !== 'exception') {
      throw new AppException('CONFLICT', {
        detail: 'This shipment does not wait for a decision.',
      });
    }
    // The order first: the database lets a shipment be given up only for a cancelled
    // order, and lets a sent order be cancelled only while its shipment is under review.
    const { count } = await transaction.order.updateMany({
      where: { id: order.id, status: 'shipped' },
      data: { status: 'cancelled', closedAt: now },
    });
    if (count === 0) {
      throw new AppException('CONFLICT', {
        detail: 'This order has moved on since the page was opened. Read it again.',
      });
    }
    await transaction.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: 'shipped',
        toStatus: 'cancelled',
        actorId: staff.actorId,
        reason: reason.slice(0, HISTORY_REASON_LENGTH),
        createdAt: now,
      },
    });
    const gaveUp = await transaction.shipment.updateMany({
      where: { id: shipment.id, state: 'exception' },
      data: { state: 'undelivered' },
    });
    if (gaveUp.count === 0) throw new Error('A shipment changed while its order was locked');
    const refund = await this.payments.refundPaid(transaction, {
      orderId: order.id,
      requestedBy: staff.actorId,
      note: reason,
    });
    await this.outbox.enqueue(transaction, {
      type: ORDER_EVENTS.cancelled,
      payload: { orderId: order.id, refundMinor: Number(refund?.amountMinor ?? 0n) },
    });
    await this.audit.record(transaction, {
      actorId: staff.actorId,
      action: 'order.cancelled_undelivered',
      targetType: 'order',
      targetId: order.id,
      requestId: staff.requestId,
      data: {
        orderNumber: order.orderNumber,
        from: 'shipped',
        shipmentId: shipment.id,
        reason,
        refundId: refund?.refundId ?? null,
        refundMinor: Number(refund?.amountMinor ?? 0n),
      },
    });
  }

  /** One step forwards, once, with its history row. */
  private async step(
    transaction: Db,
    order: LockedOrder,
    from: OrderStatus,
    to: OrderStatus,
    actorId: string,
    closedAt: Date | null,
    now: Date,
  ): Promise<void> {
    const { count } = await transaction.order.updateMany({
      where: { id: order.id, status: from },
      data: { status: to, ...(closedAt === null ? {} : { closedAt }) },
    });
    if (count === 0) {
      throw new AppException('CONFLICT', {
        detail: 'This order has moved on since the page was opened. Read it again.',
      });
    }
    await transaction.orderStatusHistory.create({
      data: { orderId: order.id, fromStatus: from, toStatus: to, actorId, createdAt: now },
    });
  }

  private async unusedDocumentNumber(transaction: Db): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const number = newDocumentNumber();
      const taken = await transaction.orderDocument.findUnique({
        where: { number },
        select: { id: true },
      });
      if (taken === null) return number;
    }
    throw new Error('No unused document number was found in five tries');
  }
}
