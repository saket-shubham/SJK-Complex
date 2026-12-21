import type { PaymentProviderName, ProviderEventType } from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';

type Db = Prisma.TransactionClient;

/** What the store asks a provider to collect. */
export interface CheckoutRequest {
  orderId: string;
  orderNumber: string;
  amountMinor: bigint;
  currency: string;
  /** Until when the order waits for payment. */
  expiresAt: Date;
}

export interface CheckoutSession {
  /** The payment's reference at the provider. */
  providerRef: string;
  /** Where the buyer is sent to pay: the provider's own page. */
  checkoutUrl: string;
}

/**
 * A provider's message, after its signature was checked, in the store's own words.
 * `payload` is what is kept of it: references and amounts, never anything about a card,
 * a bank account or a person.
 */
export interface ProviderMessage {
  eventId: string;
  type: ProviderEventType;
  paymentRef: string;
  refundRef: string | null;
  amountMinor: number;
  currency: string;
  failureCode: string | null;
  payload: Prisma.InputJsonObject;
}

export interface RefundInstruction {
  /** The refund's id here. A provider is given it so that asking twice refunds once. */
  refundId: string;
  paymentRef: string;
  amountMinor: bigint;
  currency: string;
}

/**
 * One payment provider (ADR 0021). The rest of the application knows only this interface:
 * adding a real provider is a new class here and a new value of `PAYMENT_PROVIDER`, and
 * nothing in orders changes.
 *
 * A provider never says that an order is paid in answer to a request of ours. It says so
 * in a signed message of its own, which `verify` checks and `PaymentsService.receive`
 * processes once.
 */
export interface PaymentProvider {
  readonly name: PaymentProviderName;
  /** How the provider is named to a buyer. */
  readonly label: string;
  /** True for a provider that moves no real money. */
  readonly sandbox: boolean;

  /** Opens a payment at the provider for an order. */
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;

  /**
   * Checks that `rawBody` was signed by the provider, recently, and reads it. Throws
   * `WEBHOOK_SIGNATURE_INVALID` otherwise. The bytes are the ones that arrived: a body
   * that was parsed and written out again would not carry the same signature.
   */
  verify(rawBody: Buffer, signature: string | undefined, now: Date): ProviderMessage;

  /**
   * Asks the provider to send money back, and answers with the refund's reference there.
   * Called by the worker, never from a request. Whether the refund went through arrives
   * later, in a signed message.
   */
  requestRefund(refund: RefundInstruction, transaction: Db): Promise<{ providerRef: string }>;
}
