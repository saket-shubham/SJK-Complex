import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AddressesModule } from './modules/addresses/index.js';
import { AuditModule } from './modules/audit/index.js';
import { BackofficeModule } from './modules/backoffice/index.js';
import { BusinessModule } from './modules/business/index.js';
import { CartModule } from './modules/cart/index.js';
import { CatalogueModule } from './modules/catalogue/index.js';
import { DeliveryModule } from './modules/delivery/index.js';
import { HealthModule } from './modules/health/index.js';
import { AccessGuard, CsrfGuard, IdentityModule } from './modules/identity/index.js';
import { InventoryModule } from './modules/inventory/index.js';
import { MailModule } from './modules/mail/index.js';
import { OrdersModule } from './modules/orders/index.js';
import { OutboxModule } from './modules/outbox/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { QuotesModule } from './modules/quotes/index.js';
import { SavedModule } from './modules/saved/index.js';
import { SuppliersModule } from './modules/suppliers/index.js';
import { AppConfig } from './platform/config/app-config.js';
import { ConfigModule } from './platform/config/config.module.js';
import { DatabaseModule } from './platform/database/index.js';
import { ProblemFilter } from './platform/errors/problem.filter.js';
import { isAuthRateLimited } from './platform/http/access.js';
import { AUTH_THROTTLER, RateLimitGuard } from './platform/http/rate-limit.js';
import { createValidationPipe } from './platform/http/validation.js';
import { LoggingModule } from './platform/logging/logging.module.js';
import { SecurityModule } from './platform/security/security.module.js';

/**
 * The HTTP API.
 *
 * Layout (ADR 0001):
 *   platform/   shared kernel: configuration, database, logging, errors, HTTP and OpenAPI helpers
 *   modules/    one folder per domain, each exposing its public surface through `index.ts`
 *
 * A module may import from `platform/` and from another module's `index.ts`, and from nowhere
 * else. `test/architecture.spec.ts` enforces this.
 */
@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(config),
        LoggingModule.forService('api'),
        DatabaseModule,
        SecurityModule,
        // Two limits per client address. Counters live in this process's memory, which is
        // correct for a single API instance; running several instances needs a shared store.
        ThrottlerModule.forRoot([
          // Every route.
          {
            name: 'default',
            ttl: config.rateLimit.windowSeconds * 1000,
            limit: config.rateLimit.maxRequests,
          },
          // Only routes marked @AuthRateLimited(): those that take a password, a code or an
          // email address. Much lower, to slow down guessing and to stop mail being sent in bulk.
          {
            name: AUTH_THROTTLER,
            ttl: config.rateLimit.authWindowSeconds * 1000,
            limit: config.rateLimit.authMaxRequests,
            skipIf: (context) => !isAuthRateLimited(context),
            // One counter per caller for all of those routes together. The library's own key
            // counts each route separately, which would let a caller spread their attempts.
            generateKey: (_context, tracker) => `${AUTH_THROTTLER}:${tracker}`,
          },
        ]),
        HealthModule,
        OutboxModule,
        MailModule,
        AuditModule,
        IdentityModule,
        AddressesModule,
        BusinessModule,
        CatalogueModule,
        DeliveryModule,
        InventoryModule,
        SuppliersModule,
        CartModule,
        PaymentsModule,
        OrdersModule,
        BackofficeModule,
        QuotesModule,
        SavedModule,
      ],
      providers: [
        { provide: APP_FILTER, useClass: ProblemFilter },
        { provide: APP_PIPE, useFactory: createValidationPipe },
        // Guards run in this order for every request:
        //   1. the rate limit, which is the cheapest way to refuse;
        //   2. who is calling and whether the route is open to them;
        //   3. for a request that changes something, whether it came from our own pages.
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_GUARD, useExisting: AccessGuard },
        { provide: APP_GUARD, useExisting: CsrfGuard },
      ],
    };
  }
}
