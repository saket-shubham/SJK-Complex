import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { BusinessModule } from '../business/index.js';
import { IdentityModule } from '../identity/index.js';
import { MailModule } from '../mail/index.js';
import { OrdersModule } from '../orders/index.js';
import { OutboxModule } from '../outbox/index.js';
import { QuoteMailer } from './quote.mailer.js';
import { QuoteStore } from './quote.store.js';
import { QuotesAdminController } from './quotes-admin.controller.js';
import { QuotesAdminService } from './quotes-admin.service.js';
import { QuoteCatalogueController, QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';
import { QuoteSweeper } from './quotes.sweeper.js';

/**
 * Quotations (Phase 9): a buyer asks, sales staff answer with revisions, the buyer accepts
 * one, and the acceptance becomes an order or goes to staff. Also the one route that sends
 * a verified business buyer the prices kept for businesses.
 *
 * This module imports orders: an accepted quotation is written as an order by the orders
 * module's own `OrderWriter`, and `OrderHooks` tells this module when such an order was
 * closed unpaid. Orders know nothing of quotations. The worker runs `QuoteSweeper` and
 * delivers the emails of `QuoteMailer`.
 */
@Module({
  imports: [AuditModule, BusinessModule, IdentityModule, MailModule, OrdersModule, OutboxModule],
  controllers: [QuoteCatalogueController, QuotesController, QuotesAdminController],
  providers: [QuoteStore, QuotesService, QuotesAdminService, QuoteMailer, QuoteSweeper],
  exports: [QuotesService, QuotesAdminService, QuoteSweeper],
})
export class QuotesModule {}
