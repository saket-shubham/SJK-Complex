import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { IdentityModule } from '../identity/index.js';
import { AdminSuppliersController } from './suppliers.controller.js';
import { SuppliersService } from './suppliers.service.js';

/**
 * Suppliers: the store's records of the firms it buys from. An internal buying record,
 * not a seller (docs/adr/0010-marketplace-boundaries.md).
 */
@Module({
  imports: [AuditModule, IdentityModule],
  controllers: [AdminSuppliersController],
  providers: [SuppliersService],
})
export class SuppliersModule {}
