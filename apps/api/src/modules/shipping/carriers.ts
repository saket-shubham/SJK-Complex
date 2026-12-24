import { Injectable } from '@nestjs/common';
import type { DispatchInfo } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import type { CarrierProvider } from './carrier-provider.js';
import { ManualCarrier } from './manual.carrier.js';
import { SimulatorCarrier } from './simulator.carrier.js';

/** The carrier adapter in use, as `CARRIER_PROVIDER` chose it. */
@Injectable()
export class Carriers {
  private readonly chosen: CarrierProvider;

  constructor(config: AppConfig, manual: ManualCarrier, simulator: SimulatorCarrier) {
    this.chosen = config.shipping.provider === 'simulator' ? simulator : manual;
  }

  /** The adapter that books a consignment now. */
  current(): CarrierProvider {
    return this.chosen;
  }

  /** The adapter in use, as the staff pages name it. */
  info(): DispatchInfo {
    return { provider: this.chosen.code, label: this.chosen.label, sandbox: this.chosen.sandbox };
  }
}
