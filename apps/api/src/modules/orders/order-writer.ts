import { Injectable } from '@nestjs/common';
import type { OrderAddress, PackUnit } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import type { Prisma } from '../../platform/database/index.js';
import { StockService } from '../inventory/index.js';
import type { OrderAmounts } from './checkout.pricing.js';
import { newOrderNumber } from './order-number.js';
import { stockReferenceOf } from './order-transitions.js';

type Db = Prisma.TransactionClient;

/**
 * Stock is held a little longer than the order waits for payment, so that the order
 * lapses and gives its stock back itself, with its history written, before the stock
 * sweep would take the hold away from under it.
 */
export const HOLD_GRACE_SECONDS = 120;

/** One line of an order that is about to be written: a copy of everything it keeps. */
export interface NewOrderLine {
  offerId: string;
  sellerId: string;
  sku: string;
  title: string;
  variantName: string | null;
  packUnit: PackUnit;
  packQuantity: number;
  isDemo: boolean;
  /** Packs. */
  quantity: number;
  /** The price of one pack, in paise. The line's total is worked out here. */
  unitPriceMinor: number;
  /** What the size was when the order was placed (see `order_items.variant_snapshot`). */
  variantSnapshot: Prisma.InputJsonValue;
}

/** An order that is about to be written. Every amount was worked out by the server. */
export interface NewOrder {
  buyerId: string;
  /** The cart it was placed from. `null` for an order made from a quotation. */
  cartId: string | null;
  /** The verified business it is placed for. `null`: for the buyer alone. */
  businessId: string | null;
  amounts: OrderAmounts;
  shipTo: OrderAddress;
  billTo: OrderAddress;
  method: { code: string; name: string };
  deliveryIsDemo: boolean;
  /** The hash of what the buyer agreed to. */
  pricingHash: string;
  lines: readonly NewOrderLine[];
  /** The quotation it was made from, the revision accepted and the buyer's PO reference. */
  quote: { id: string; revisionNo: number; poReference: string | null } | null;
  /** When the buyer placed it and accepted the terms. */
  now: Date;
}

/**
 * Writes an order: the one piece of code that does (Phase 9).
 *
 * An order placed from a cart and an order made by accepting a quotation are the same
 * thing from here on: a row with a copy of everything it was placed with, its lines, the
 * first row of its history, and its stock held through `StockService`, all in the
 * caller's transaction. A refusal of the stock (`INSUFFICIENT_STOCK`) is thrown, which
 * undoes the caller's transaction: there is no order without its stock held.
 *
 * Deciding what the order holds and what it costs is the caller's business; nothing here
 * reads a price.
 */
@Injectable()
export class OrderWriter {
  constructor(
    private readonly config: AppConfig,
    private readonly stock: StockService,
  ) {}

  async write(transaction: Db, order: NewOrder): Promise<{ id: string; orderNumber: string }> {
    const windowSeconds = this.config.orders.paymentWindowSeconds;
    const { amounts, now } = order;
    const written = await transaction.order.create({
      data: {
        orderNumber: await this.unusedNumber(transaction),
        buyerId: order.buyerId,
        cartId: order.cartId,
        businessId: order.businessId,
        status: 'pending_payment',
        subtotalMinor: BigInt(amounts.subtotalMinor),
        deliveryMinor: BigInt(amounts.deliveryMinor),
        taxMinor: BigInt(amounts.taxMinor),
        totalMinor: BigInt(amounts.totalMinor),
        shipTo: order.shipTo,
        billTo: order.billTo,
        deliveryMethodCode: order.method.code,
        deliveryMethodName: order.method.name,
        deliveryIsDemo: order.deliveryIsDemo,
        pricingHash: order.pricingHash,
        termsAcceptedAt: now,
        placedAt: now,
        expiresAt: new Date(now.getTime() + windowSeconds * 1000),
        quoteId: order.quote?.id ?? null,
        quoteRevisionNo: order.quote?.revisionNo ?? null,
        poReference: order.quote?.poReference ?? null,
        items: {
          create: order.lines.map((line, index) => ({
            lineNo: index + 1,
            offerId: line.offerId,
            sellerId: line.sellerId,
            sku: line.sku,
            title: line.title,
            variantName: line.variantName,
            packUnit: line.packUnit,
            packQuantity: line.packQuantity,
            isDemo: line.isDemo,
            quantity: line.quantity,
            unitPriceMinor: BigInt(line.unitPriceMinor),
            lineTotalMinor: BigInt(line.unitPriceMinor * line.quantity),
            variantSnapshot: line.variantSnapshot,
          })),
        },
        history: {
          create: { fromStatus: null, toStatus: 'pending_payment', actorId: order.buyerId },
        },
      },
      select: { id: true, orderNumber: true },
    });

    // Its stock. A refusal here undoes everything the caller's transaction did.
    await this.stock.reserve(
      {
        reference: stockReferenceOf(written.id),
        lines: order.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
        ttlSeconds: windowSeconds + HOLD_GRACE_SECONDS,
      },
      transaction,
    );
    return written;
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
