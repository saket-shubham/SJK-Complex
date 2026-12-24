import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../../platform/config/app-config.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { trackingSourceOf } from './carrier-provider.js';
import { Carriers } from './carriers.js';
import { ManualCarrier } from './manual.carrier.js';
import {
  SIMULATED_CARRIER_NAME,
  SimulatorCarrier,
  simulatedTrackingRef,
} from './simulator.carrier.js';

const SHIPMENT = '0193e7a0-1111-7000-8000-00000000abcd';
const request = { shipmentId: SHIPMENT, orderNumber: 'ORD-TEST-1', attempt: 1 };

const carriersFor = (provider: 'manual' | 'simulator'): Carriers =>
  new Carriers(
    { shipping: { provider } } as AppConfig,
    new ManualCarrier(),
    new SimulatorCarrier(),
  );

describe('the carrier adapters', () => {
  it('is the one the setting chose', () => {
    expect(carriersFor('manual').current().code).toBe('manual');
    expect(carriersFor('manual').info()).toEqual({
      provider: 'manual',
      label: 'Entered by staff',
      sandbox: false,
    });
    expect(carriersFor('simulator').info()).toEqual({
      provider: 'simulator',
      label: 'Carrier simulator (contacts nobody)',
      sandbox: true,
    });
  });

  it('by hand: books what staff typed and makes nothing up', async () => {
    const manual = new ManualCarrier();

    await expect(
      manual.book({ ...request, carrier: 'Northline Carriers', trackingRef: 'NL-4471' }),
    ).resolves.toEqual({ carrier: 'Northline Carriers', trackingRef: 'NL-4471', demo: false });
    await expect(
      manual.book({ ...request, carrier: 'Northline Carriers', trackingRef: null }),
    ).resolves.toEqual({ carrier: 'Northline Carriers', trackingRef: null, demo: false });
  });

  it('by hand: refuses a consignment without a carrier, on the field', async () => {
    const refused = await new ManualCarrier()
      .book({ ...request, carrier: null, trackingRef: 'NL-4471' })
      .catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(AppException);
    expect((refused as AppException).code).toBe('VALIDATION_FAILED');
    expect((refused as AppException).errors).toEqual([
      { path: 'carrier', code: 'REQUIRED', message: 'Name the carrier' },
    ]);
  });

  it('the simulator: marks everything as demo and ignores what was typed', async () => {
    const booking = await new SimulatorCarrier().book({
      ...request,
      carrier: 'A real carrier',
      trackingRef: 'REAL-1',
    });

    expect(booking).toEqual({
      carrier: SIMULATED_CARRIER_NAME,
      trackingRef: 'DEMO-00000000ABCD-1',
      demo: true,
    });
    expect(booking.carrier).toContain('demo');
  });

  it('the simulator: answers the same when asked twice, and anew for another attempt', () => {
    expect(simulatedTrackingRef(SHIPMENT, 1)).toBe(simulatedTrackingRef(SHIPMENT, 1));
    expect(simulatedTrackingRef(SHIPMENT, 2)).not.toBe(simulatedTrackingRef(SHIPMENT, 1));
    expect(simulatedTrackingRef(SHIPMENT, 2)).toMatch(/^DEMO-[0-9A-F]{12}-2$/);
    // What the ship form accepts as a reference.
    expect(simulatedTrackingRef(SHIPMENT, 12)).toMatch(/^[A-Za-z0-9 _/-]*$/);
  });

  it('names the source of a tracking event', () => {
    expect(trackingSourceOf('manual')).toBe('staff');
    expect(trackingSourceOf('simulator')).toBe('simulator');
  });
});
