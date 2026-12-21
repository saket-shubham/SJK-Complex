import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { IdentityModule } from '../identity/index.js';
import { AdminInventoryController } from './inventory.controller.js';
import { InventoryAdminService } from './inventory-admin.service.js';
import { StockService } from './stock.service.js';
import { StockSweeper } from './stock.sweeper.js';

/**
 * Stock: warehouses, the stock of each size in each warehouse, the history of every change,
 * and holding stock back for something that is not yet paid for.
 *
 * `StockService` is what other modules use: checkout and orders hold, release and sell
 * stock through it and never write the stock tables themselves. The worker runs
 * `StockSweeper`.
 */
@Module({
  imports: [AuditModule, IdentityModule],
  controllers: [AdminInventoryController],
  providers: [StockService, InventoryAdminService, StockSweeper],
  exports: [StockService, StockSweeper],
})
export class InventoryModule {}
