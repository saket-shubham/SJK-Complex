import { Injectable, Logger } from '@nestjs/common';
import {
  paymentProviderSchema,
  type AdminPaymentAttempt,
  type AdminRefund,
  type Money,
  type OrderPayment,
  type OrderStatus,
  type PaymentReviewReason,
  type PaymentStart,
  type Refund,
  type RefundReason,
  type WebhookAck,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { AuditService } from '../audit/index.js';
import { OutboxService } from '../outbox/index.js';
import type { PaymentProvider, ProviderMessage } from './payment-provider.js';
import { orderPaymentOf } from './payment-state.js';
import { PAYMENT_EVENTS, PaymentEvents } from './payments.events.js';
import { SimulatorProvider } from './simulator.provider.js';

type Db = Prisma.TransactionClient;
type Reader = PrismaService | Db;

const inr = (amountMinor: bigint): Money => ({ amountMinor: Number(amountMinor), currency: 'INR' });

/** An order as far as paying for it is concerned. The caller holds its row locked. */
export interface PayableOrder {
  id: string;
  orderNumber: string;
  totalMinor: bigint;
  currency: string;
  expiresAt: Date;
}

/** A refund as staff see it, with the id of who asked for it instead of a name. */
export type RefundRecord = Omit<AdminRefund, 'requestedBy'> & { requestedById: string | null };

type Outcome = 'applied' | 'ignored' | 'flagged' | 'unmatched';
interface Applied {
  outcome: Outcome;
  attemptId: string | null;
}

interface LockedAttempt {
  id: string;
  orderId: string;
  status: string;
  amountMinor: bigint;
  currency: string;
}

const REFUND_ROW = {
  id: true,
  attemptId: true,
  returnId: true,
  amountMinor: true,
  status: true,
  reason: true,
  note: true,
  providerRef: true,
  requestedBy: true,
  createdAt: true,
  processedAt: true,
} satisfies Prisma.RefundSelect;
type RefundRow = Prisma.RefundGetPayload<{ select: typeof REFUND_ROW }>;

function toRefund(row: RefundRow): Refund {
  return {
    id: row.id,
    amount: inr(row.amountMinor),
    status: row.status,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    processedAt: row.processedAt?.toISOString() ?? null,
  };
}

/**
 * Payments and refunds (docs/adr/0021-payments-and-order-lifecycle-as-built.md).
 *
 * The rules that keep money and orders in step:
 *
 * - Nothing a browser sends marks a payment as received. Only a provider's message does,
 *   after its signature and its age were checked (`PaymentProvider.verify`).
 * - A message is processed once. Its id at the provider is stored with a unique index in
 *   the transaction that processes it; the same message arriving again, at once or a day
 *   later, finds its id there and changes nothing.
 * - A payment confirms an order only when its amount and currency are the order's. One
 *   that does not match, that arrives for an order already closed, or for an order
 *   already paid for, is kept and marked for staff, who refund it. It is never dropped.
 * - What is refunded of a payment can never exceed what was received: the figure is
 *   raised by a conditional update, and the database has a CHECK besides.
 * - No request names an amount: a refund is what remains of a payment, or the value of
 *   returned goods worked out by the caller on the server.
 * - Locks are taken in one order everywhere: the order's row, then the payment's.
 *
 * Only references and amounts are stored. There is nothing about a card here.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly provider: PaymentProvider | null;

  constructor(
    private readonly prisma: PrismaService,
    config: AppConfig,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly events: PaymentEvents,
    simulator: SimulatorProvider,
  ) {
    this.provider = config.payments.provider === 'simulator' ? simulator : null;
  }

  /** The provider in use, as pages name it. `null`: nothing can be paid for. */
  providerInfo(): OrderPayment['provider'] {
    const { provider } = this;
    return provider === null
      ? null
      : { name: provider.name, label: provider.label, sandbox: provider.sandbox };
  }

  // --- Paying --------------------------------------------------------------------------

  /**
   * Opens a payment for an order that is waiting for one, or answers with the one already
   * open: an order has one open payment at a time. The caller has locked the order's row
   * and checked that it still waits.
   */
  async start(transaction: Db, order: PayableOrder): Promise<PaymentStart> {
    const { provider } = this;
    if (provider === null) throw new AppException('PAYMENT_UNAVAILABLE');

    const attempts = await transaction.paymentAttempt.findMany({
      where: { orderId: order.id, status: { in: ['initiated', 'captured'] } },
      select: { status: true, checkoutUrl: true },
    });
    if (attempts.some((attempt) => attempt.status === 'captured')) {
      throw new AppException('CONFLICT', {
        detail:
          'A payment for this order has been received and is being checked. Nothing more can be paid for it.',
      });
    }
    const [open] = attempts;
    if (open !== undefined) return { redirectTo: open.checkoutUrl };
    if (order.totalMinor <= 0n) {
      throw new AppException('CONFLICT', { detail: 'This order has nothing to pay.' });
    }

    const session = await provider.createCheckout({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amountMinor: order.totalMinor,
      currency: order.currency,
      expiresAt: order.expiresAt,
    });
    const attempt = await transaction.paymentAttempt.create({
      data: {
        orderId: order.id,
        provider: provider.name,
        providerRef: session.providerRef,
        checkoutUrl: session.checkoutUrl,
        amountMinor: order.totalMinor,
        currency: order.currency,
        expiresAt: order.expiresAt,
      },
      select: { id: true },
    });
    this.logger.log({ orderId: order.id, paymentId: attempt.id }, 'Payment started');
    return { redirectTo: session.checkoutUrl };
  }

  // --- Messages from the provider ------------------------------------------------------

  /**
   * Takes in a provider's message: checks it, files it, and applies it, in one
   * transaction. A message that was taken in before answers `duplicate` and does nothing.
   * If applying it fails, nothing of it is kept, and the provider's next try starts afresh.
   */
  async receive(
    providerName: string,
    rawBody: unknown,
    signature: string | undefined,
  ): Promise<WebhookAck> {
    const { provider } = this;
    if (provider === null || provider.name !== providerName) throw new AppException('NOT_FOUND');
    // Without the bytes that were signed there is nothing to check a signature against.
    if (!Buffer.isBuffer(rawBody)) throw new AppException('WEBHOOK_SIGNATURE_INVALID');
    const message = provider.verify(rawBody, signature, new Date());

    const applied = await this.prisma.$transaction(async (transaction) => {
      // If the same message is being processed at this moment, this statement waits for
      // that transaction and then finds its row.
      const filed = await transaction.$queryRaw<{ id: string }[]>(Prisma.sql`
        INSERT INTO provider_events (id, provider, event_id, type, payload)
        VALUES (uuidv7(), ${provider.name}, ${message.eventId}, ${message.type},
                ${JSON.stringify(message.payload)}::jsonb)
        ON CONFLICT (provider, event_id) DO NOTHING
        RETURNING id`);
      const [event] = filed;
      if (event === undefined) return null;

      const result = message.type.startsWith('refund.')
        ? await this.applyRefund(transaction, provider, message)
        : await this.applyPayment(transaction, provider, message);
      await transaction.providerEvent.update({
        where: { id: event.id },
        data: { outcome: result.outcome, attemptId: result.attemptId },
      });
      return result;
    });

    this.logger.log(
      {
        provider: provider.name,
        type: message.type,
        outcome: applied?.outcome ?? 'duplicate',
        paymentId: applied?.attemptId ?? null,
      },
      'Provider message received',
    );
    return { received: true, duplicate: applied === null };
  }

  private async applyPayment(
    transaction: Db,
    provider: PaymentProvider,
    message: ProviderMessage,
  ): Promise<Applied> {
    const found = await transaction.paymentAttempt.findUnique({
      where: { provider_providerRef: { provider: provider.name, providerRef: message.paymentRef } },
      select: { id: true, orderId: true },
    });
    if (found === null) return { outcome: 'unmatched', attemptId: null };
    const attempt = await this.lock(transaction, found.orderId, found.id);
    const now = new Date();

    if (message.type !== 'payment.captured') {
      // A failure or an expiry says something only about a payment still open. One that
      // was received stays received.
      if (attempt.status !== 'initiated') return { outcome: 'ignored', attemptId: attempt.id };
      await transaction.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: message.type === 'payment.failed' ? 'failed' : 'expired',
          failureCode: message.type === 'payment.failed' ? message.failureCode : null,
        },
      });
      return { outcome: 'applied', attemptId: attempt.id };
    }

    // The provider is the one who knows whether money was taken: a payment we had thought
    // failed or unfinished can still turn out to have been received. One that is already
    // recorded as received is not received twice.
    if (attempt.status === 'captured') return { outcome: 'ignored', attemptId: attempt.id };

    let review: PaymentReviewReason | null;
    if (
      BigInt(message.amountMinor) !== attempt.amountMinor ||
      message.currency !== attempt.currency
    ) {
      review = 'amount_mismatch';
    } else {
      const became = await this.events.current.captured(transaction, {
        orderId: attempt.orderId,
        attemptId: attempt.id,
        at: now,
        provider: { name: provider.name, label: provider.label, sandbox: provider.sandbox },
      });
      review =
        became === 'confirmed'
          ? null
          : became === 'order_closed'
            ? 'late_capture'
            : 'duplicate_capture';
    }
    await transaction.paymentAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'captured',
        capturedMinor: BigInt(message.amountMinor),
        capturedAt: now,
        review,
        failureCode: null,
      },
    });
    if (review === null) return { outcome: 'applied', attemptId: attempt.id };

    await this.audit.record(transaction, {
      actorId: null,
      action: 'payment.held_for_review',
      targetType: 'payment',
      targetId: attempt.id,
      data: {
        orderId: attempt.orderId,
        review,
        provider: provider.name,
        expectedMinor: Number(attempt.amountMinor),
        receivedMinor: message.amountMinor,
        receivedCurrency: message.currency,
      },
    });
    return { outcome: 'flagged', attemptId: attempt.id };
  }

  private async applyRefund(
    transaction: Db,
    provider: PaymentProvider,
    message: ProviderMessage,
  ): Promise<Applied> {
    if (message.refundRef === null) return { outcome: 'unmatched', attemptId: null };
    const refund = await transaction.refund.findUnique({
      where: { provider_providerRef: { provider: provider.name, providerRef: message.refundRef } },
      select: { id: true, orderId: true, attemptId: true, returnId: true, amountMinor: true },
    });
    if (refund === null) return { outcome: 'unmatched', attemptId: null };
    await this.lock(transaction, refund.orderId, refund.attemptId);

    // A confirmation for another amount than was asked for is not a confirmation of this
    // refund. It is kept, and the refund stays as it is for a person to look at.
    if (BigInt(message.amountMinor) !== refund.amountMinor) {
      this.logger.warn({ refundId: refund.id }, 'A refund message names another amount');
      return { outcome: 'flagged', attemptId: refund.attemptId };
    }

    const status = message.type === 'refund.processed' ? 'processed' : 'failed';
    const { count } = await transaction.refund.updateMany({
      where: { id: refund.id, status: 'pending' },
      data: { status, processedAt: status === 'processed' ? new Date() : null },
    });
    if (count === 0) return { outcome: 'ignored', attemptId: refund.attemptId };
    if (status === 'failed') {
      // The money did not go back, so it no longer counts as refunded.
      await transaction.$executeRaw`
        UPDATE payment_attempts
        SET refunded_minor = refunded_minor - ${refund.amountMinor}::bigint, updated_at = now()
        WHERE id = ${refund.attemptId}::uuid`;
    }
    await this.events.current.refundSettled(transaction, {
      refundId: refund.id,
      orderId: refund.orderId,
      returnId: refund.returnId,
      amountMinor: refund.amountMinor,
      status,
    });
    return { outcome: 'applied', attemptId: refund.attemptId };
  }

  /** Locks the order's row and then the payment's: the one order of locks used everywhere. */
  private async lock(transaction: Db, orderId: string, attemptId: string): Promise<LockedAttempt> {
    // The one statement of this module that touches the orders table: it reads nothing
    // from it, and only makes whoever else changes the order wait.
    await transaction.$queryRaw`SELECT 1 FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const [attempt] = await transaction.$queryRaw<LockedAttempt[]>`
      SELECT id,
             order_id AS "orderId",
             status::text AS status,
             amount_minor AS "amountMinor",
             currency::text AS currency
      FROM payment_attempts
      WHERE id = ${attemptId}::uuid
      FOR UPDATE`;
    if (attempt === undefined) throw new Error('A payment vanished while it was being locked');
    return attempt;
  }

  // --- Refunds -------------------------------------------------------------------------

  /**
   * Refunds everything that remains of the payment that confirmed an order, when the
   * order is cancelled. Answers `null` when the order was never paid for or nothing
   * remains. The caller holds the order's row locked.
   */
  async refundPaid(
    transaction: Db,
    input: { orderId: string; requestedBy: string | null; note: string | null },
  ): Promise<{ refundId: string; amountMinor: bigint } | null> {
    const attempt = await transaction.paymentAttempt.findFirst({
      where: { orderId: input.orderId, status: 'captured', review: null },
      select: { id: true, provider: true, capturedMinor: true, refundedMinor: true },
    });
    if (attempt === null) return null;
    const remaining = (attempt.capturedMinor ?? 0n) - attempt.refundedMinor;
    if (remaining <= 0n) return null;
    const refundId = await this.createRefund(transaction, {
      attemptId: attempt.id,
      provider: attempt.provider,
      orderId: input.orderId,
      amountMinor: remaining,
      reason: 'order_cancelled',
      returnId: null,
      note: input.note,
      requestedBy: input.requestedBy,
    });
    return { refundId, amountMinor: remaining };
  }

  /**
   * Refunds the value of returned goods from the payment that confirmed their order.
   * Refused when it would refund more than was received. The caller holds the order's
   * row locked and worked the amount out from the order's own lines.
   */
  async refundReturn(
    transaction: Db,
    input: { orderId: string; returnId: string; amountMinor: bigint; requestedBy: string },
  ): Promise<string> {
    const attempt = await transaction.paymentAttempt.findFirst({
      where: { orderId: input.orderId, status: 'captured', review: null },
      select: { id: true, provider: true },
    });
    if (attempt === null) throw new AppException('REFUND_EXCEEDS_PAYMENT');
    return this.createRefund(transaction, {
      attemptId: attempt.id,
      provider: attempt.provider,
      orderId: input.orderId,
      amountMinor: input.amountMinor,
      reason: 'return',
      returnId: input.returnId,
      note: null,
      requestedBy: input.requestedBy,
    });
  }

  /**
   * Staff refund what remains of a payment that is not paying for anything: one that was
   * held for review, or one of an order that was cancelled and whose refund failed. A
   * payment that paid for an order still standing is refunded by cancelling the order or
   * by a return, never here. Answers with the order's id.
   */
  async refundHeld(
    paymentId: string,
    input: { reason: string; actorId: string; requestId: string },
  ): Promise<string> {
    return this.prisma.$transaction(async (transaction) => {
      const found = await transaction.paymentAttempt.findUnique({
        where: { id: paymentId },
        select: { orderId: true },
      });
      if (found === null) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such payment.' });
      }
      await this.lock(transaction, found.orderId, paymentId);
      const attempt = await transaction.paymentAttempt.findUniqueOrThrow({
        where: { id: paymentId },
        select: {
          provider: true,
          status: true,
          review: true,
          capturedMinor: true,
          refundedMinor: true,
          order: { select: { status: true } },
        },
      });
      if (attempt.status !== 'captured') {
        throw new AppException('CONFLICT', {
          detail: 'Nothing was received for this payment, so there is nothing to refund.',
        });
      }
      if (attempt.review === null && attempt.order.status !== 'cancelled') {
        throw new AppException('CONFLICT', {
          detail:
            'This payment paid for its order. It is refunded by cancelling the order or by a return.',
        });
      }
      const remaining = (attempt.capturedMinor ?? 0n) - attempt.refundedMinor;
      if (remaining <= 0n) {
        throw new AppException('CONFLICT', {
          detail: 'Nothing is left to refund of this payment.',
        });
      }
      const reason: RefundReason =
        attempt.review === null ? 'order_cancelled' : 'payment_not_matched';
      const refundId = await this.createRefund(transaction, {
        attemptId: paymentId,
        provider: attempt.provider,
        orderId: found.orderId,
        amountMinor: remaining,
        reason,
        returnId: null,
        note: input.reason,
        requestedBy: input.actorId,
      });
      await this.audit.record(transaction, {
        actorId: input.actorId,
        action: 'payment.refund_requested',
        targetType: 'payment',
        targetId: paymentId,
        requestId: input.requestId,
        data: {
          orderId: found.orderId,
          refundId,
          amountMinor: Number(remaining),
          refundReason: reason,
          reason: input.reason,
        },
      });
      return found.orderId;
    });
  }

  /**
   * Writes a refund and raises what its payment has refunded, or refuses. The update
   * changes the row only while the new figure stays within what was received, so two
   * refunds asked for at the same moment cannot together exceed it.
   */
  private async createRefund(
    transaction: Db,
    input: {
      attemptId: string;
      provider: string;
      orderId: string;
      amountMinor: bigint;
      reason: RefundReason;
      returnId: string | null;
      note: string | null;
      requestedBy: string | null;
    },
  ): Promise<string> {
    if (input.amountMinor <= 0n) throw new AppException('REFUND_EXCEEDS_PAYMENT');
    const changed = await transaction.$executeRaw`
      UPDATE payment_attempts
      SET refunded_minor = refunded_minor + ${input.amountMinor}::bigint, updated_at = now()
      WHERE id = ${input.attemptId}::uuid
        AND status = 'captured'
        AND refunded_minor + ${input.amountMinor}::bigint <= captured_minor`;
    if (changed === 0) throw new AppException('REFUND_EXCEEDS_PAYMENT');
    const refund = await transaction.refund.create({
      data: {
        attemptId: input.attemptId,
        orderId: input.orderId,
        returnId: input.returnId,
        amountMinor: input.amountMinor,
        reason: input.reason,
        note: input.note,
        provider: input.provider,
        requestedBy: input.requestedBy,
      },
      select: { id: true },
    });
    await this.outbox.enqueue(transaction, {
      type: PAYMENT_EVENTS.refundRequested,
      payload: { refundId: refund.id },
    });
    return refund.id;
  }

  /**
   * The worker's part in a refund: asks the provider, and keeps the reference it answers
   * with. Safe to run twice: a refund that already has its reference is left alone, and
   * the provider is given the refund's id so that it, too, refunds once.
   */
  async sendRefund(refundId: string): Promise<void> {
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
      select: {
        status: true,
        provider: true,
        providerRef: true,
        amountMinor: true,
        currency: true,
        attempt: { select: { providerRef: true } },
      },
    });
    if (refund === null || refund.status !== 'pending' || refund.providerRef !== null) return;
    const { provider } = this;
    if (provider === null || provider.name !== refund.provider) {
      throw new Error('The provider of a refund is not set up; the refund waits');
    }
    await this.prisma.$transaction(async (transaction) => {
      const { providerRef } = await provider.requestRefund(
        {
          refundId,
          paymentRef: refund.attempt.providerRef,
          amountMinor: refund.amountMinor,
          currency: refund.currency,
        },
        transaction,
      );
      await transaction.refund.updateMany({
        where: { id: refundId, providerRef: null },
        data: { providerRef },
      });
    });
  }

  // --- Reading -------------------------------------------------------------------------

  /** Where paying for an order stands, and its refunds, for its buyer. */
  async forOrder(
    reader: Reader,
    order: { id: string; status: OrderStatus; expiresAt: Date },
    now: Date = new Date(),
  ): Promise<{ payment: OrderPayment; refunds: Refund[] }> {
    const attempts = await reader.paymentAttempt.findMany({
      where: { orderId: order.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { status: true, review: true, capturedMinor: true, capturedAt: true },
    });
    const refunds = await reader.refund.findMany({
      where: { orderId: order.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: REFUND_ROW,
    });
    return {
      payment: orderPaymentOf({
        attempts,
        refunds,
        order,
        provider: this.providerInfo(),
        now,
      }),
      refunds: refunds.map(toRefund),
    };
  }

  /** Every payment and refund of an order, for staff. */
  async forStaff(
    reader: Reader,
    orderId: string,
  ): Promise<{ payments: AdminPaymentAttempt[]; refunds: RefundRecord[] }> {
    const attempts = await reader.paymentAttempt.findMany({
      where: { orderId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const refunds = await reader.refund.findMany({
      where: { orderId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: REFUND_ROW,
    });
    return {
      payments: attempts.map((attempt) => ({
        id: attempt.id,
        provider: paymentProviderSchema.parse(attempt.provider),
        providerRef: attempt.providerRef,
        status: attempt.status,
        amount: inr(attempt.amountMinor),
        captured: attempt.capturedMinor === null ? null : inr(attempt.capturedMinor),
        refunded: inr(attempt.refundedMinor),
        refundable: inr(
          attempt.status === 'captured'
            ? (attempt.capturedMinor ?? 0n) - attempt.refundedMinor
            : 0n,
        ),
        review: attempt.review,
        createdAt: attempt.createdAt.toISOString(),
        capturedAt: attempt.capturedAt?.toISOString() ?? null,
      })),
      refunds: refunds.map((row) => ({
        ...toRefund(row),
        paymentId: row.attemptId,
        providerRef: row.providerRef,
        requestedById: row.requestedBy,
        note: row.note,
        returnId: row.returnId,
      })),
    };
  }

  /**
   * The orders with money that staff must send back: a payment that was received and not
   * used for its order, or one of a cancelled order, of which something remains.
   */
  async ordersNeedingAttention(reader: Reader): Promise<string[]> {
    const rows = await reader.$queryRaw<{ orderId: string }[]>`
      SELECT DISTINCT a.order_id AS "orderId"
      FROM payment_attempts a
      JOIN orders o ON o.id = a.order_id
      WHERE a.status = 'captured'
        AND a.refunded_minor < a.captured_minor
        AND (a.review IS NOT NULL OR o.status = 'cancelled')`;
    return rows.map((row) => row.orderId);
  }

  /**
   * The orders with a refund the provider refused that nothing has made good: no later
   * refund of the same payment for the same purpose (the same return, or the order
   * itself) that was not refused as well.
   */
  async ordersWithRefusedRefund(reader: Reader): Promise<string[]> {
    const rows = await reader.$queryRaw<{ orderId: string }[]>`
      SELECT DISTINCT r.order_id AS "orderId"
      FROM refunds r
      WHERE r.status = 'failed'
        AND NOT EXISTS (
          SELECT 1
          FROM refunds later
          WHERE later.attempt_id = r.attempt_id
            AND later.return_id IS NOT DISTINCT FROM r.return_id
            AND later.status <> 'failed'
            AND (later.created_at, later.id) > (r.created_at, r.id)
        )`;
    return rows.map((row) => row.orderId);
  }
}
