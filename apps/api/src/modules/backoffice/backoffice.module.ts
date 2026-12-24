import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { IdentityModule } from '../identity/index.js';
import { PaymentsModule } from '../payments/index.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { ExportsController } from './exports.controller.js';
import { ExportsService } from './exports.service.js';
import { OrderNotesController } from './order-notes.controller.js';
import { SupportNotesService } from './support-notes.service.js';

/**
 * The back office that lies across the domains (Phase 10): the staff dashboard, customers
 * and support notes, and the reports.
 *
 * It owns one table, `support_notes`. Everything else it shows is read from the records
 * the other modules own, and it changes none of them: the one change it offers, suspending
 * an account, is the identity module's.
 */
@Module({
  imports: [AuditModule, IdentityModule, PaymentsModule],
  controllers: [DashboardController, CustomersController, OrderNotesController, ExportsController],
  providers: [DashboardService, CustomersService, SupportNotesService, ExportsService],
})
export class BackofficeModule {}
