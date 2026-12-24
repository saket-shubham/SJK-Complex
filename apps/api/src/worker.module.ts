import { Module, type DynamicModule } from '@nestjs/common';
import { BusinessModule } from './modules/business/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { InventoryModule } from './modules/inventory/index.js';
import { OrdersModule } from './modules/orders/index.js';
import { OutboxModule } from './modules/outbox/index.js';
import { QuotesModule } from './modules/quotes/index.js';
import { AppConfig } from './platform/config/app-config.js';
import { ConfigModule } from './platform/config/config.module.js';
import { DatabaseModule } from './platform/database/index.js';
import { LoggingModule } from './platform/logging/logging.module.js';
import { SecurityModule } from './platform/security/security.module.js';

/**
 * The background worker: the same codebase as the API, started without an HTTP server.
 * Modules that own outbox handlers are added to `imports` here as they are built, so their
 * handlers register with the worker.
 */
@Module({})
export class WorkerModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.register(config),
        LoggingModule.forService('worker'),
        DatabaseModule,
        SecurityModule,
        OutboxModule,
        // Each of these registers the handlers for its own events when it starts. Their
        // controllers are loaded too, and do nothing here: the worker has no HTTP server.
        IdentityModule,
        BusinessModule,
        // Not for an outbox handler: the worker runs this module's sweep, which gives back
        // stock whose hold has run out of time.
        InventoryModule,
        // Likewise: the worker lapses orders that were not paid for in time.
        OrdersModule,
        // Quotations: the emails to the buyer, and the sweep that expires a quotation whose
        // date has passed.
        QuotesModule,
      ],
    };
  }
}
