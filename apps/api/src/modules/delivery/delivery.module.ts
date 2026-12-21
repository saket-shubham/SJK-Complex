import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { AdminDeliveryController } from './admin-delivery.controller.js';
import { DeliveryAdminService } from './delivery-admin.service.js';
import { DeliveryController } from './delivery.controller.js';
import { DeliveryService } from './delivery.service.js';

/**
 * Delivery: the PIN codes the store serves, the methods it delivers by and their charges,
 * the staff routes that configure all three, and the public check that answers from them.
 */
@Module({
  imports: [AuditModule],
  controllers: [DeliveryController, AdminDeliveryController],
  providers: [DeliveryService, DeliveryAdminService],
  // The cart and checkout ask what delivering a basket costs.
  exports: [DeliveryService],
})
export class DeliveryModule {}
