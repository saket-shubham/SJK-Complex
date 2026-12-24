import { Injectable } from '@nestjs/common';
import { CARRIER_PROVIDER_LABELS } from '@app/contracts';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Booking, BookingRequest, CarrierProvider } from './carrier-provider.js';

/**
 * No adapter at all: a person hands the parcel to a carrier and types who it was and, if
 * there is one, the carrier's reference. It contacts nobody and makes nothing up.
 */
@Injectable()
export class ManualCarrier implements CarrierProvider {
  readonly code = 'manual' as const;
  readonly label = CARRIER_PROVIDER_LABELS.manual;
  readonly sandbox = false;

  book(request: BookingRequest): Promise<Booking> {
    if (request.carrier === null) {
      return Promise.reject(
        new AppException('VALIDATION_FAILED', {
          errors: [{ path: 'carrier', code: 'REQUIRED', message: 'Name the carrier' }],
        }),
      );
    }
    return Promise.resolve({
      carrier: request.carrier,
      trackingRef: request.trackingRef,
      demo: false,
    });
  }
}
