import { Injectable } from '@nestjs/common';
import { CARRIER_PROVIDER_LABELS } from '@app/contracts';
import type { Booking, BookingRequest, CarrierProvider } from './carrier-provider.js';

/** The name a simulated consignment is carried under. It says what it is. */
export const SIMULATED_CARRIER_NAME = 'Carrier simulator (demo)';

/**
 * The reference of a simulated consignment: made from the shipment's id and the attempt,
 * so that the same booking asked twice gets the same reference. It begins with `DEMO-`,
 * as every made-up code in the store does.
 */
export function simulatedTrackingRef(shipmentId: string, attempt: number): string {
  const tail = shipmentId.replace(/-/g, '').slice(-12).toUpperCase();
  return `DEMO-${tail}-${String(attempt)}`;
}

/**
 * A stand-in for a carrier, for demonstrations and tests. It contacts nobody: it makes up
 * a reference, and from then on staff press a button for each step of the journey.
 * Everything it books is marked as demo, and production refuses to start with it.
 */
@Injectable()
export class SimulatorCarrier implements CarrierProvider {
  readonly code = 'simulator' as const;
  readonly label = CARRIER_PROVIDER_LABELS.simulator;
  readonly sandbox = true;

  book(request: BookingRequest): Promise<Booking> {
    return Promise.resolve({
      carrier: SIMULATED_CARRIER_NAME,
      trackingRef: simulatedTrackingRef(request.shipmentId, request.attempt),
      demo: true,
    });
  }
}
