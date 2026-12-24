import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { CartModule } from '../cart/index.js';
import { DeliveryModule } from '../delivery/index.js';
import { InventoryModule } from '../inventory/index.js';
import { MailModule } from '../mail/index.js';
import { OutboxModule } from '../outbox/index.js';
import { PaymentsModule } from '../payments/index.js';
import { ShippingModule } from '../shipping/index.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { OrderHooks } from './order-hooks.js';
import { OrderMailer } from './order-mailer.js';
import { OrderTransitions } from './order-transitions.js';
import { OrderWriter } from './order-writer.js';
import { OrdersAdminController } from './orders-admin.controller.js';
import { OrdersAdminService } from './orders-admin.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { OrderSweeper } from './orders.sweeper.js';
import { ReturnsService } from './returns.service.js';
import { ShipmentTracking } from './shipment-tracking.js';

/**
 * Checkout and orders: the buyer's cart as an order, placing it with its stock held,
 * paying for it, and everything that happens to it afterwards: packing, sending,
 * delivery, cancelling, returns. The worker runs `OrderSweeper` and delivers the emails
 * of `OrderMailer`.
 *
 * Payments are a module of their own, which knows nothing of orders; this module listens
 * to it (`OrderTransitions`).
 */
@Module({
  imports: [
    AuditModule,
    CartModule,
    DeliveryModule,
    InventoryModule,
    MailModule,
    OutboxModule,
    PaymentsModule,
    ShippingModule,
  ],
  controllers: [CheckoutController, OrdersController, OrdersAdminController],
  providers: [
    CheckoutService,
    OrderHooks,
    OrderWriter,
    OrderTransitions,
    ShipmentTracking,
    OrdersService,
    OrdersAdminService,
    ReturnsService,
    OrderMailer,
    OrderSweeper,
  ],
  exports: [
    OrderHooks,
    OrderWriter,
    OrdersService,
    OrdersAdminService,
    ReturnsService,
    OrderSweeper,
  ],
})
export class OrdersModule {}
