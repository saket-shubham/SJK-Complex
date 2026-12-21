import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { OutboxModule } from '../outbox/index.js';
import { PaymentEvents } from './payments.events.js';
import { PaymentsService } from './payments.service.js';
import { PaymentsWorker } from './payments.worker.js';
import { SimulatorController } from './simulator.controller.js';
import { SimulatorProvider } from './simulator.provider.js';
import { SimulatorService } from './simulator.service.js';
import { PaymentWebhookController } from './webhook.controller.js';

/**
 * Payments: the provider adapter, the provider's messages, refunds, and the simulator.
 * It knows an order only by its id; the orders module listens through `PaymentEvents`.
 */
@Module({
  imports: [AuditModule, OutboxModule],
  controllers: [PaymentWebhookController, SimulatorController],
  providers: [PaymentEvents, PaymentsService, PaymentsWorker, SimulatorProvider, SimulatorService],
  exports: [PaymentEvents, PaymentsService, SimulatorProvider],
})
export class PaymentsModule {}
