import { Injectable } from '@nestjs/common';
import type { PaymentProviderName } from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';

type Db = Prisma.TransactionClient;

/** Outbox events this module writes and delivers. */
export const PAYMENT_EVENTS = {
  /** Payload `{ refundId }`: ask the provider to send the money back. */
  refundRequested: 'payment.refund_requested',
  /** Payload: a simulator message. The worker signs it and hands it in like any webhook. */
  simulatorMessage: 'payment_simulator.message',
} as const;

/** What became of an order when a payment of the right amount arrived for it. */
export type CaptureResult =
  /** The order was waiting, its goods are still held: it is now confirmed. */
  | 'confirmed'
  /** The order had been cancelled or had lapsed. */
  | 'order_closed'
  /** The order had already been paid for. */
  | 'already_paid';

export interface CapturedPayment {
  orderId: string;
  attemptId: string;
  at: Date;
  provider: { name: PaymentProviderName; label: string; sandbox: boolean };
}

export interface SettledRefund {
  refundId: string;
  orderId: string;
  returnId: string | null;
  amountMinor: bigint;
  status: 'processed' | 'failed';
}

/**
 * Whoever owns orders. Both calls run inside the transaction that processes the provider's
 * message, with the order's row locked, so the order and its payment change together.
 */
export interface PaymentListener {
  captured(transaction: Db, payment: CapturedPayment): Promise<CaptureResult>;
  refundSettled(transaction: Db, refund: SettledRefund): Promise<void>;
}

/**
 * Where the orders module says that it wants to hear about payments. Payments do not
 * import orders (orders import payments), so the call goes through here.
 */
@Injectable()
export class PaymentEvents {
  private listener: PaymentListener | undefined;

  listen(listener: PaymentListener): void {
    if (this.listener !== undefined) throw new Error('Payments already have a listener.');
    this.listener = listener;
  }

  get current(): PaymentListener {
    if (this.listener === undefined) throw new Error('Nobody listens for payments.');
    return this.listener;
  }
}
