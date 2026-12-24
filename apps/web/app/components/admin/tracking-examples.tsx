import type { AdminOrderShipment, AdminTrackingEvent } from '@app/contracts';
import { TrackingEvents } from '~/components/checkout/tracking-events';
import { ListSearch } from './lists';
import { ShipmentReviewNotice, StaffTrackingEvents } from './tracking';

// Working examples of the tracking of a shipment and of a staff list's search, for
// /design-system. Everything here is made up: no carrier carried anything.

const EVENT = { exceptionReason: null, note: null, recordedBy: 'Example Member of Staff' };

const EXAMPLE_EVENTS: readonly AdminTrackingEvent[] = [
  {
    ...EVENT,
    id: '0193e7a0-0000-7000-8000-0000000000d1',
    kind: 'booked',
    at: '2026-12-15T06:15:00.000Z',
    demo: true,
    source: 'simulator',
  },
  {
    ...EVENT,
    id: '0193e7a0-0000-7000-8000-0000000000d2',
    kind: 'in_transit',
    at: '2026-12-15T13:40:00.000Z',
    demo: true,
    source: 'simulator',
  },
  {
    ...EVENT,
    id: '0193e7a0-0000-7000-8000-0000000000d3',
    kind: 'exception',
    at: '2026-12-17T08:45:00.000Z',
    demo: true,
    source: 'simulator',
    exceptionReason: 'delivery_failed',
    note: 'Nobody was at the address.',
  },
];

const EXAMPLE_SHIPMENT: AdminOrderShipment = {
  state: 'exception',
  carrier: 'Example Carriers',
  trackingRef: 'EXAMPLE-12345',
  createdAt: '2026-12-14T09:00:00.000Z',
  shippedAt: '2026-12-15T06:15:00.000Z',
  deliveredAt: null,
  simulated: true,
  provider: 'simulator',
  problem: 'delivery_failed',
  events: [...EXAMPLE_EVENTS],
};

/** The same events as staff and as the buyer see them, and a shipment that needs a decision. */
export function ExampleTracking() {
  return (
    <div className="max-w-4xl space-y-6">
      <ShipmentReviewNotice shipment={EXAMPLE_SHIPMENT} />
      <div className="grid gap-6 md:grid-cols-2">
        <StaffTrackingEvents events={EXAMPLE_EVENTS} />
        <TrackingEvents events={EXAMPLE_EVENTS} />
      </div>
      <p className="max-w-prose text-sm text-ink-muted">
        On the left as staff see it, with the problem, the note and who recorded it; on the right as
        the buyer sees it, who is told none of the three. Only what has happened is listed.
      </p>
    </div>
  );
}

/** The search form above a staff list. */
export function ExampleListSearch() {
  return (
    <ListSearch
      label="Find by part of a reference"
      q=""
      maxLength={40}
      current="/design-system#orders"
    />
  );
}
