import { Module } from '@nestjs/common';
import { DeliveryModule } from '../delivery/index.js';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';

/**
 * The cart: what a visitor or a signed-in buyer means to buy, priced by the server each
 * time it is read. The orders module reads an account's cart through `CartService` when a
 * checkout is shown and when an order is placed.
 */
@Module({
  imports: [DeliveryModule],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
