import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../platform/database/index.js';

type Db = Prisma.TransactionClient;

/** An order that left "waiting for payment" without having been paid for. */
export interface UnpaidOrderClosed {
  orderId: string;
  /** `cancelled`: its buyer cancelled it. `expired`: it was not paid for in time. */
  to: 'cancelled' | 'expired';
  at: Date;
}

/**
 * Whoever wants to hear that an order was closed unpaid. The call runs inside the
 * transaction that closed the order, after its stock was given back, so what the listener
 * writes happens with the closing or not at all. A listener must be safe to call for an
 * order it knows nothing about.
 */
export interface UnpaidOrderListener {
  closedUnpaid(transaction: Db, order: UnpaidOrderClosed): Promise<void>;
}

/**
 * Where another module says that it wants to hear about orders (Phase 9). The quotations
 * module opens a quotation again when the order made from it is closed unpaid; orders do
 * not import quotations (quotations import orders), so the call goes through here, as
 * payments reach orders through `PaymentEvents`.
 */
@Injectable()
export class OrderHooks {
  private readonly unpaidListeners: UnpaidOrderListener[] = [];

  onClosedUnpaid(listener: UnpaidOrderListener): void {
    this.unpaidListeners.push(listener);
  }

  async closedUnpaid(transaction: Db, order: UnpaidOrderClosed): Promise<void> {
    for (const listener of this.unpaidListeners) {
      await listener.closedUnpaid(transaction, order);
    }
  }
}
