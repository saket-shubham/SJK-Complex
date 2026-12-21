import { Injectable, Logger } from '@nestjs/common';
import {
  orderAddressSchema,
  type Order,
  type OrderCreate,
  type OrderListQuery,
  type OrderPage,
  type OrderSummaryDocument,
  type PaymentStart,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { sha256Hex } from '../../platform/security/tokens.js';
import { CartService } from '../cart/index.js';
import { StockService } from '../inventory/index.js';
import { PaymentsService } from '../payments/index.js';
import { CheckoutService } from './checkout.service.js';
import { newOrderNumber } from './order-number.js';
import { OrderTransitions, stockReferenceOf } from './order-transitions.js';
import { ORDER_VIEW, inr, isDemoOrder, toLine, toOrder, totalsOf } from './order-view.js';

type Db = Prisma.TransactionClient;

/** What an attempt to place an order is filed under in `idempotency_keys`. */
const PLACE_ORDER = 'order.create';

/**
 * Stock is held a little longer than the order waits for payment, so that the order
 * lapses and gives its stock back itself, with its history written, before the stock
 * sweep would take the hold away from under it.
 */
export const HOLD_GRACE_SECONDS = 120;

/** The most orders one sweep lapses. */
export const ORDER_EXPIRY_BATCH_SIZE = 100;

/** How long the record of an attempt is kept. */
const ATTEMPT_RETENTION_MS = 7 * 86_400_000;

const NO_SUCH_ORDER = 'There is no such order in your account.';

export interface PlacedOrder {
  order: Order;
  /** True when this attempt had already placed the order: nothing was done again. */
  replayed: boolean;
}

/**
 * Orders (docs/adr/0020-cart-checkout-and-orders-as-built.md).
 *
 * Placing an order is one transaction that:
 *
 * 1. files the attempt under the key its sender made up, so that the same attempt sent
 *    twice, one after the other or at the same moment, places one order;
 * 2. locks the buyer's cart and works the whole order out again from what the store holds
 *    now: prices, the address, the delivery charge;
 * 3. refuses unless that order is the one the buyer was shown (its hash is the one they
 *    sent back), so nobody is charged a price they did not see;
 * 4. writes the order with a copy of everything it was placed with;
 * 5. holds its stock through `StockService`, in the same transaction.
 *
 * Either all of it happens or none of it: there is no order without its stock held and no
 * stock held for an order that does not exist.
 *
 * An order waits for payment until `expires_at`. Until then its buyer may pay for it,
 * cancel it, or let it lapse; cancelling and lapsing give its stock back exactly once.
 * No route and no field here can mark an order as paid: that happens in
 * `OrderTransitions.captured`, when the payment provider's verified message arrives.
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly carts: CartService,
    private readonly checkout: CheckoutService,
    private readonly stock: StockService,
    private readonly payments: PaymentsService,
    private readonly transitions: OrderTransitions,
  ) {}

  /** Places the order the buyer was shown. `key` names the attempt. */
  async place(userId: string, key: string, body: OrderCreate): Promise<PlacedOrder> {
    const requestHash = sha256Hex(JSON.stringify(['order.create/1', body.pricingHash]));

    const result = await this.prisma.$transaction(async (transaction) => {
      // 1. The attempt. If another request with this key is still running, this statement
      // waits for it to finish and then finds its row.
      const filed = await transaction.$queryRaw<{ id: string }[]>(Prisma.sql`
        INSERT INTO idempotency_keys (id, scope, user_id, key, request_hash)
        VALUES (uuidv7(), ${PLACE_ORDER}, ${userId}::uuid, ${key}, ${requestHash})
        ON CONFLICT (scope, user_id, key) DO NOTHING
        RETURNING id`);
      const [attempt] = filed;
      if (attempt === undefined) {
        const earlier = await transaction.idempotencyKey.findUnique({
          where: { scope_userId_key: { scope: PLACE_ORDER, userId, key } },
          select: { requestHash: true, responseRef: true },
        });
        if (earlier?.requestHash !== requestHash || earlier.responseRef === null) {
          throw new AppException('CONFLICT', {
            detail: 'This attempt was already used for a different order. Open the checkout again.',
          });
        }
        return { orderId: earlier.responseRef, replayed: true };
      }

      // 2. An order of this buyer whose time is up must not stand in the way of a new one.
      const now = new Date();
      await this.lapseDueOf(transaction, userId, now);
      const state = await this.checkout.state(transaction, userId, { lock: true });

      // 3. Is it still the order the buyer was shown?
      if (state.cart.openOrder !== null) {
        throw new AppException('ORDER_OPEN', {
          detail: `Your order ${state.cart.openOrder.orderNumber} is waiting for payment. Cancel it, or wait until its time is up, before placing another.`,
        });
      }
      if (state.ready === null || state.cart.cartId === null) {
        throw new AppException('CHECKOUT_NOT_READY', {
          errors: state.issues.map((issue) => ({
            path: 'checkout',
            code: issue.code,
            message: issue.message,
          })),
        });
      }
      const { ready } = state;
      if (ready.pricingHash !== body.pricingHash) throw new AppException('CHECKOUT_CHANGED');

      // 4. The order, with a copy of everything it is placed with.
      const windowSeconds = this.config.orders.paymentWindowSeconds;
      const order = await transaction.order.create({
        data: {
          orderNumber: await this.unusedNumber(transaction),
          buyerId: userId,
          cartId: state.cart.cartId,
          status: 'pending_payment',
          subtotalMinor: BigInt(ready.amounts.subtotalMinor),
          deliveryMinor: BigInt(ready.amounts.deliveryMinor),
          taxMinor: BigInt(ready.amounts.taxMinor),
          totalMinor: BigInt(ready.amounts.totalMinor),
          shipTo: ready.shipTo,
          billTo: ready.billTo,
          deliveryMethodCode: ready.method.code,
          deliveryMethodName: ready.method.name,
          deliveryIsDemo: ready.deliveryIsDemo,
          pricingHash: ready.pricingHash,
          termsAcceptedAt: now,
          placedAt: now,
          expiresAt: new Date(now.getTime() + windowSeconds * 1000),
          items: {
            create: state.cart.lines.map((line, index) => {
              const { source } = line;
              // `ready` is only set when every line can be ordered, so each has a price.
              const unitPriceMinor = line.unitPriceMinor ?? 0;
              return {
                lineNo: index + 1,
                offerId: source.offerId,
                sellerId: source.sellerId,
                sku: source.sku,
                title: source.title,
                variantName: source.variantName,
                packUnit: source.packUnit,
                packQuantity: source.packQuantity,
                isDemo: source.demo,
                quantity: source.quantity,
                unitPriceMinor: BigInt(unitPriceMinor),
                lineTotalMinor: BigInt(unitPriceMinor * source.quantity),
                variantSnapshot: {
                  slug: source.slug,
                  attributes: source.attributes as Prisma.InputJsonValue,
                  shippingWeightG: source.weightG,
                  shippingLengthMm: source.lengthMm,
                  ordinaryPriceMinor: source.basePriceMinor,
                  minQuantity: source.minQuantity,
                  quantityStep: source.quantityStep,
                },
              };
            }),
          },
          history: {
            create: { fromStatus: null, toStatus: 'pending_payment', actorId: userId },
          },
        },
        select: { id: true },
      });

      // 5. Its stock. A refusal here undoes everything above.
      await this.stock.reserve(
        {
          reference: stockReferenceOf(order.id),
          lines: state.cart.lines.map((line) => ({
            sku: line.source.sku,
            quantity: line.source.quantity,
          })),
          ttlSeconds: windowSeconds + HOLD_GRACE_SECONDS,
        },
        transaction,
      );

      // The buyer has now confirmed these prices: stop telling them that one changed.
      await this.carts.markPricesSeen(transaction, state.cart.lines);
      await transaction.idempotencyKey.update({
        where: { id: attempt.id },
        data: { responseRef: order.id },
      });
      return { orderId: order.id, replayed: false };
    });

    if (!result.replayed) this.logger.log({ orderId: result.orderId }, 'Order placed');
    return { order: await this.get(userId, result.orderId), replayed: result.replayed };
  }

  /** One of the buyer's own orders. Another account's is "not found". */
  async get(userId: string, orderId: string): Promise<Order> {
    const now = new Date();
    let row = await this.prisma.order.findFirst({
      where: { id: orderId, buyerId: userId },
      include: ORDER_VIEW,
    });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
    // An order whose time is up has lapsed, whether or not the worker has reached it yet.
    if (row.status === 'pending_payment' && row.expiresAt <= now) {
      await this.prisma.$transaction((transaction) =>
        this.transitions.closeUnpaid(transaction, orderId, 'expired', null, now),
      );
      row = await this.prisma.order.findFirst({
        where: { id: orderId, buyerId: userId },
        include: ORDER_VIEW,
      });
      if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
    }
    const money = await this.payments.forOrder(this.prisma, row, now);
    return toOrder(row, money, this.config.orders.returnWindowDays, now);
  }

  /** The buyer's own orders, newest first. */
  async list(userId: string, query: OrderListQuery): Promise<OrderPage> {
    const now = new Date();
    const due = await this.prisma.order.count({
      where: { buyerId: userId, status: 'pending_payment', expiresAt: { lte: now } },
    });
    if (due > 0) {
      await this.prisma.$transaction((transaction) => this.lapseDueOf(transaction, userId, now));
    }
    const where = { buyerId: userId } satisfies Prisma.OrderWhereInput;
    const [rows, total] = await Promise.all([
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
          deliveryIsDemo: true,
          items: { orderBy: { lineNo: 'asc' }, select: { title: true, isDemo: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        orderNumber: row.orderNumber,
        status: row.status,
        placedAt: row.placedAt.toISOString(),
        total: inr(row.totalMinor),
        lineCount: row.items.length,
        firstLineTitle: row.items[0]?.title ?? '',
        demo: isDemoOrder(row),
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /**
   * Cancels an order: one that waits for payment, or one that was paid for and that
   * nobody has begun to pack, which is refunded in full. Either way its stock is given
   * back. Cancelling one that is already cancelled answers as the first time did.
   */
  async cancel(userId: string, orderId: string): Promise<Order> {
    await this.prisma.$transaction(async (transaction) => {
      const order = await this.transitions.lock(transaction, orderId, userId);
      if (order === undefined) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
      const now = new Date();
      if (order.status === 'pending_payment') {
        await this.transitions.closeUnpaid(transaction, orderId, 'cancelled', userId, now);
      } else if (order.status === 'confirmed') {
        await this.transitions.cancelPaid(
          transaction,
          order,
          { actorId: userId, staff: null, reason: null },
          now,
        );
      } else if (order.status !== 'cancelled') {
        throw new AppException('CONFLICT', {
          detail:
            order.status === 'expired'
              ? 'This order has lapsed, so there is nothing to cancel.'
              : 'This order is already being packed or has been sent, so it can no longer be cancelled here.',
        });
      }
    });
    return this.get(userId, orderId);
  }

  /**
   * Begins paying for an order that waits for payment: answers with the provider's page
   * to send the buyer to. Asking again answers with the same page. It takes nothing from
   * the request but the order's id: the amount is the order's own total.
   */
  async startPayment(userId: string, orderId: string): Promise<PaymentStart> {
    return this.prisma.$transaction(async (transaction) => {
      const locked = await this.transitions.lock(transaction, orderId, userId);
      if (locked === undefined) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
      const order = await transaction.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { orderNumber: true, totalMinor: true, currency: true, expiresAt: true },
      });
      if (locked.status !== 'pending_payment' || order.expiresAt <= new Date()) {
        throw new AppException('CONFLICT', {
          detail: 'This order is no longer waiting for payment.',
        });
      }
      return this.payments.start(transaction, { id: orderId, ...order });
    });
  }

  /**
   * The order summary: the document written when the order was paid for. An order that
   * was never paid for has none. Everything in it is the order's own copy.
   */
  async summary(userId: string, orderId: string): Promise<OrderSummaryDocument> {
    const row = await this.prisma.order.findFirst({
      where: { id: orderId, buyerId: userId },
      include: { ...ORDER_VIEW, document: true },
    });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ORDER });
    const { document } = row;
    if (document === null) {
      throw new AppException('NOT_FOUND', {
        detail: 'This order has no summary: it was not paid for.',
      });
    }
    return {
      kind: 'order_summary',
      number: document.number,
      issuedAt: document.issuedAt.toISOString(),
      sellerName: document.sellerName,
      orderNumber: row.orderNumber,
      placedAt: row.placedAt.toISOString(),
      paidAt: document.paidAt.toISOString(),
      paidWith: document.paidWith,
      sandbox: document.sandbox,
      lines: row.items.map(toLine),
      shipTo: orderAddressSchema.parse(row.shipTo),
      billTo: orderAddressSchema.parse(row.billTo),
      delivery: { name: row.deliveryMethodName, demo: row.deliveryIsDemo },
      totals: totalsOf(row),
      demo: isDemoOrder(row),
    };
  }

  /**
   * Lapses orders whose wait for payment is over, at most `ORDER_EXPIRY_BATCH_SIZE`, and
   * gives their stock back. Each order is closed in a transaction of its own, so one that
   * cannot be closed does not keep the others waiting. Safe to run from several workers.
   */
  async expireDue(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.order.findMany({
      where: { status: 'pending_payment', expiresAt: { lte: now } },
      orderBy: { expiresAt: 'asc' },
      take: ORDER_EXPIRY_BATCH_SIZE,
      select: { id: true },
    });
    let lapsed = 0;
    for (const { id } of due) {
      try {
        const closed = await this.prisma.$transaction((transaction) =>
          this.transitions.closeUnpaid(transaction, id, 'expired', null, now),
        );
        if (closed) lapsed += 1;
      } catch (error) {
        this.logger.error({ err: error, orderId: id }, 'An order could not be lapsed');
      }
    }
    return lapsed;
  }

  /** Forgets attempts that are too old to be sent again. Returns how many. */
  async forgetOldAttempts(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.idempotencyKey.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - ATTEMPT_RETENTION_MS) } },
    });
    return count;
  }

  private async lapseDueOf(transaction: Db, userId: string, now: Date): Promise<void> {
    const due = await transaction.order.findMany({
      where: { buyerId: userId, status: 'pending_payment', expiresAt: { lte: now } },
      select: { id: true },
    });
    for (const { id } of due)
      await this.transitions.closeUnpaid(transaction, id, 'expired', null, now);
  }

  private async unusedNumber(transaction: Db): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const orderNumber = newOrderNumber();
      const taken = await transaction.order.findUnique({
        where: { orderNumber },
        select: { id: true },
      });
      if (taken === null) return orderNumber;
    }
    throw new Error('No unused order number was found in five tries');
  }
}
