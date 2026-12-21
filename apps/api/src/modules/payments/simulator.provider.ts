import { Injectable } from '@nestjs/common';
import { simulatorEventSchema, type SimulatorEvent } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import type { Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { AppKeys } from '../../platform/security/app-keys.js';
import { randomToken } from '../../platform/security/tokens.js';
import { OutboxService } from '../outbox/index.js';
import type {
  CheckoutSession,
  PaymentProvider,
  ProviderMessage,
  RefundInstruction,
} from './payment-provider.js';
import { PAYMENT_EVENTS } from './payments.events.js';
import { signSimulatorBody, simulatorSignatureIsValid } from './simulator.signature.js';

type Db = Prisma.TransactionClient;

/** Where the simulator's page for a payment is, on this site. */
export function simulatorPagePath(ref: string): string {
  return `/sandbox/payment/${ref}`;
}

/**
 * A payment provider that moves no money. It behaves as a real one does where it matters:
 * the buyer is sent to a page that is not the store's checkout, and the store learns what
 * happened only from a signed message, which may come twice, late, or with a figure that
 * is not the order's. Production refuses to start with it (`env.schema.ts`).
 */
@Injectable()
export class SimulatorProvider implements PaymentProvider {
  readonly name = 'simulator' as const;
  readonly label = 'Payment simulator (no money moves)';
  readonly sandbox = true;

  constructor(
    private readonly config: AppConfig,
    private readonly keys: AppKeys,
    private readonly outbox: OutboxService,
  ) {}

  createCheckout(): Promise<CheckoutSession> {
    // 24 random bytes: the reference is the only thing that opens the simulator's page.
    const providerRef = randomToken(24);
    return Promise.resolve({ providerRef, checkoutUrl: simulatorPagePath(providerRef) });
  }

  /** The header a message with this body carries when it is signed now. */
  sign(body: string, at: Date = new Date()): string {
    return signSimulatorBody(
      this.keys.paymentSimulatorWebhook,
      body,
      Math.floor(at.getTime() / 1000),
    );
  }

  verify(rawBody: Buffer, signature: string | undefined, now: Date): ProviderMessage {
    const body = rawBody.toString('utf8');
    const valid = simulatorSignatureIsValid(
      this.keys.paymentSimulatorWebhook,
      body,
      signature,
      Math.floor(now.getTime() / 1000),
      this.config.payments.webhookToleranceSeconds,
    );
    if (!valid) throw new AppException('WEBHOOK_SIGNATURE_INVALID');

    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = undefined;
    }
    const event = simulatorEventSchema.safeParse(parsed);
    if (!event.success) {
      throw new AppException('VALIDATION_FAILED', {
        detail: 'The message is signed but is not one this store understands.',
      });
    }
    const { data } = event;
    return {
      eventId: data.id,
      type: data.type,
      paymentRef: data.paymentRef,
      refundRef: data.refundRef,
      amountMinor: data.amountMinor,
      currency: data.currency,
      failureCode: data.failureCode,
      payload: { ...data },
    };
  }

  /**
   * The simulated provider accepts every refund and confirms it with a message, as a real
   * one would some time later. The message's id comes from the refund's id, so asking
   * twice confirms once.
   */
  async requestRefund(
    refund: RefundInstruction,
    transaction: Db,
  ): Promise<{ providerRef: string }> {
    const providerRef = `simrf_${refund.refundId}`;
    const message: SimulatorEvent = {
      id: `simev_rf_${refund.refundId}`,
      type: 'refund.processed',
      paymentRef: refund.paymentRef,
      refundRef: providerRef,
      amountMinor: Number(refund.amountMinor),
      currency: refund.currency,
      failureCode: null,
      occurredAt: new Date().toISOString(),
    };
    await this.outbox.enqueue(transaction, {
      type: PAYMENT_EVENTS.simulatorMessage,
      payload: { ...message },
    });
    return { providerRef };
  }
}
