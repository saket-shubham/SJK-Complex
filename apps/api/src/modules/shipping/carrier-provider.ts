import type { CarrierProviderCode } from '@app/contracts';

/** What the store asks a carrier to carry. It names no person and no address. */
export interface BookingRequest {
  /** The shipment's id here. A carrier is given it so that booking twice books once. */
  shipmentId: string;
  orderNumber: string;
  /** 1 for the first consignment of a shipment, 2 when it is sent again, and so on. */
  attempt: number;
  /** What staff typed, where the adapter leaves the carrier to them. */
  carrier: string | null;
  trackingRef: string | null;
}

export interface Booking {
  /** Who carries it, as it is shown to staff and to the buyer. */
  carrier: string;
  /** The consignment's reference at the carrier, if it has one. */
  trackingRef: string | null;
  /** True when nothing was really booked: the carrier and the reference are sample data. */
  demo: boolean;
}

/**
 * One carrier adapter (ADR 0023), in the manner of `PaymentProvider`. The rest of the
 * application knows only this interface: a real carrier is a new class here and a new
 * value of `CARRIER_PROVIDER`, and nothing in orders changes.
 *
 * An adapter books a consignment. It never says where a consignment is in answer to a
 * request of ours: what happened to a shipment is recorded as tracking events, by staff
 * or, for a real carrier one day, from the carrier's own signed messages.
 */
export interface CarrierProvider {
  readonly code: CarrierProviderCode;
  /** How the adapter is named to staff. */
  readonly label: string;
  /** True for an adapter that contacts nobody. Production refuses to start with one. */
  readonly sandbox: boolean;
  /**
   * Books a consignment. Asked twice for the same shipment and attempt, it answers the
   * same, so that a request that is repeated books once.
   */
  book(request: BookingRequest): Promise<Booking>;
}

/**
 * What a tracking event says its source is: `staff` for an adapter that leaves everything
 * to people, otherwise the adapter's own code.
 */
export function trackingSourceOf(provider: string): string {
  return provider === 'manual' ? 'staff' : provider;
}
