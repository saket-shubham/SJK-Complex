import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { OutboxRegistry } from '../outbox/index.js';
import { PAYMENT_EVENTS } from './payments.events.js';
import { PaymentsService } from './payments.service.js';

const refundPayload = z.object({ refundId: z.uuid() });

/** Delivers this module's outbox events: a refund is asked of the provider by the worker. */
@Injectable()
export class PaymentsWorker implements OnModuleInit {
  constructor(
    private readonly registry: OutboxRegistry,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(PAYMENT_EVENTS.refundRequested, (event) =>
      this.payments.sendRefund(refundPayload.parse(event.payload).refundId),
    );
  }
}
