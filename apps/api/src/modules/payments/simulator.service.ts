import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  simulatorEventSchema,
  type SimulatorEvent,
  type SimulatorOutcome,
  type SimulatorOutcomeResult,
  type SimulatorSession,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { randomToken } from '../../platform/security/tokens.js';
import { OutboxRegistry, OutboxService, type OutboxEvent } from '../outbox/index.js';
import { PAYMENT_EVENTS } from './payments.events.js';
import { PaymentsService } from './payments.service.js';
import { SimulatorProvider } from './simulator.provider.js';

const NO_SUCH_PAYMENT = 'There is no such simulated payment.';

/** What the amount reported by "a different amount" differs by: one rupee. */
const MISMATCH_MINOR = 100n;

/** Where the buyer goes back to after the simulator's page. */
export function paymentResultPath(orderId: string): string {
  return `/checkout/payment-result?order=${orderId}`;
}

/**
 * The simulated provider's side: its page for one payment, and the messages it sends.
 *
 * Choosing an outcome on the page changes nothing about the order. It only makes the
 * simulated provider send its message, through the outbox; the worker signs the message
 * and hands it to `PaymentsService.receive`, the same code that takes in a message
 * arriving over HTTP. So every outcome is processed exactly as a real provider's would be.
 */
@Injectable()
export class SimulatorService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly outbox: OutboxService,
    private readonly registry: OutboxRegistry,
    private readonly provider: SimulatorProvider,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(PAYMENT_EVENTS.simulatorMessage, (event) => this.deliver(event));
  }

  /** What the simulator's page shows for a payment. */
  async session(ref: string): Promise<SimulatorSession> {
    this.mustBeInUse();
    const attempt = await this.prisma.paymentAttempt.findUnique({
      where: { provider_providerRef: { provider: this.provider.name, providerRef: ref } },
      select: {
        orderId: true,
        amountMinor: true,
        status: true,
        handedOffAt: true,
        expiresAt: true,
        order: { select: { orderNumber: true } },
      },
    });
    if (attempt === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_PAYMENT });
    const open =
      attempt.status === 'initiated' &&
      attempt.handedOffAt === null &&
      attempt.expiresAt > new Date();
    return {
      ref,
      orderNumber: attempt.order.orderNumber,
      amount: { amountMinor: Number(attempt.amountMinor), currency: 'INR' },
      state: open ? 'open' : 'closed',
      expiresAt: attempt.expiresAt.toISOString(),
      lateSeconds: this.config.payments.simulatorLateSeconds,
      returnTo: paymentResultPath(attempt.orderId),
    };
  }

  /**
   * Makes the simulated provider report `outcome` for a payment. A page is used once: the
   * statement marks the payment as handed off only if it was not, so of two clicks one
   * finds nothing to do and is refused.
   */
  async choose(ref: string, outcome: SimulatorOutcome): Promise<SimulatorOutcomeResult> {
    this.mustBeInUse();
    const now = new Date();
    return this.prisma.$transaction(async (transaction) => {
      const [attempt] = await transaction.$queryRaw<
        { orderId: string; amountMinor: bigint; currency: string }[]
      >`
        UPDATE payment_attempts
        SET handed_off_at = ${now}::timestamptz, updated_at = now()
        WHERE provider = ${this.provider.name}
          AND provider_ref = ${ref}
          AND status = 'initiated'
          AND handed_off_at IS NULL
          AND expires_at > ${now}::timestamptz
        RETURNING order_id AS "orderId", amount_minor AS "amountMinor", currency::text AS currency`;
      if (attempt === undefined) {
        const known = await transaction.paymentAttempt.findUnique({
          where: { provider_providerRef: { provider: this.provider.name, providerRef: ref } },
          select: { id: true },
        });
        if (known === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_PAYMENT });
        throw new AppException('CONFLICT', {
          detail: 'This payment page has already been used, or its time is up.',
        });
      }

      const reported =
        outcome === 'amount_mismatch'
          ? attempt.amountMinor > MISMATCH_MINOR
            ? attempt.amountMinor - MISMATCH_MINOR
            : attempt.amountMinor + MISMATCH_MINOR
          : attempt.amountMinor;
      const message: SimulatorEvent = {
        id: `simev_${randomToken(12)}`,
        type:
          outcome === 'failure'
            ? 'payment.failed'
            : outcome === 'expiry'
              ? 'payment.expired'
              : 'payment.captured',
        paymentRef: ref,
        refundRef: null,
        amountMinor: Number(reported),
        currency: attempt.currency,
        failureCode: outcome === 'failure' ? 'declined' : null,
        occurredAt: now.toISOString(),
      };
      // "Twice" is the same message sent two times, with one id, as a provider does when
      // it did not hear our answer the first time.
      const copies = outcome === 'success_twice' ? 2 : 1;
      for (let copy = 0; copy < copies; copy += 1) {
        await this.outbox.enqueue(transaction, {
          type: PAYMENT_EVENTS.simulatorMessage,
          payload: { ...message },
          ...(outcome === 'success_late'
            ? {
                notBefore: new Date(
                  now.getTime() + this.config.payments.simulatorLateSeconds * 1000,
                ),
              }
            : {}),
        });
      }
      return { accepted: true, returnTo: paymentResultPath(attempt.orderId) };
    });
  }

  /** Signs a message as the simulated provider and hands it in. */
  private async deliver(event: OutboxEvent): Promise<void> {
    const message = simulatorEventSchema.parse(event.payload);
    const body = JSON.stringify(message);
    await this.payments.receive(
      this.provider.name,
      Buffer.from(body, 'utf8'),
      this.provider.sign(body),
    );
  }

  private mustBeInUse(): void {
    if (this.config.payments.provider !== this.provider.name) throw new AppException('NOT_FOUND');
  }
}
