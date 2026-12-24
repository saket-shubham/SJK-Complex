import { Module } from '@nestjs/common';
import { Carriers } from './carriers.js';
import { ManualCarrier } from './manual.carrier.js';
import { SimulatorCarrier } from './simulator.carrier.js';

/**
 * Dispatch: the carrier adapter. It books a consignment and knows nothing of orders,
 * stock or money; the orders module asks it when an order is handed over.
 */
@Module({
  providers: [Carriers, ManualCarrier, SimulatorCarrier],
  exports: [Carriers],
})
export class ShippingModule {}
