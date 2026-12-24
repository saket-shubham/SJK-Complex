import {
  RECORDABLE_TRACKING_KINDS,
  type AdminTrackingEvent,
  type RecordableTrackingKind,
  type ShipmentExceptionReason,
  type TrackingEvent,
  type TrackingEventKind,
} from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';

type Db = Prisma.TransactionClient;

/** The order tracking events are read in: as they happened. */
export const TRACKING_EVENT_ORDER = [
  { occurredAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.ShipmentEventOrderByWithRelationInput[];

/** A shipment with what happened to it, as every view of a shipment reads it. */
export const SHIPMENT_VIEW = {
  events: { orderBy: TRACKING_EVENT_ORDER },
} satisfies Prisma.ShipmentInclude;

export interface TrackingEventRow {
  id: string;
  kind: TrackingEventKind;
  exceptionReason: ShipmentExceptionReason | null;
  source: string;
  isDemo: boolean;
  note: string | null;
  actorId: string | null;
  occurredAt: Date;
}

/** How far along its way a consignment is. Only these two steps have an order. */
const PROGRESS: Partial<Record<TrackingEventKind, number>> = {
  in_transit: 1,
  out_for_delivery: 2,
};

/**
 * The events that may be recorded for a shipment now.
 *
 * Nothing unless the order is on its way and the shipment is not under review. A
 * consignment only moves forwards: once it is out for delivery it is not "on its way"
 * again. Sending a shipment again books a new consignment, which starts from the
 * beginning. A shipment that was sent before tracking existed has no event at all and
 * counts as just booked.
 */
export function recordableKinds(
  orderStatus: string,
  shipmentState: string | null,
  events: readonly { kind: string }[],
): RecordableTrackingKind[] {
  if (orderStatus !== 'shipped' || shipmentState !== 'shipped') return [];
  let reached = 0;
  for (const event of events) {
    if (event.kind === 'booked') reached = 0;
    else reached = Math.max(reached, PROGRESS[event.kind as TrackingEventKind] ?? 0);
  }
  return RECORDABLE_TRACKING_KINDS.filter((kind) => (PROGRESS[kind] ?? 3) > reached);
}

/** Why a shipment waits for a decision: the problem reported last, while it is under review. */
export function problemOf(
  shipmentState: string,
  events: readonly { kind: string; exceptionReason: ShipmentExceptionReason | null }[],
): ShipmentExceptionReason | null {
  if (shipmentState !== 'exception') return null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event?.kind === 'exception') return event.exceptionReason;
  }
  return null;
}

/** How many consignments were booked for a shipment so far. */
export function bookingsOf(events: readonly { kind: string }[]): number {
  return events.filter((event) => event.kind === 'booked').length;
}

/** An event as the buyer of the order sees it: what happened and when. Nothing else. */
export function toTrackingEvent(row: TrackingEventRow): TrackingEvent {
  return { kind: row.kind, at: row.occurredAt.toISOString(), demo: row.isDemo };
}

/** An event as staff see it, with who recorded it. */
export function toAdminTrackingEvent(
  row: TrackingEventRow,
  nameOf: ReadonlyMap<string, string>,
): AdminTrackingEvent {
  return {
    ...toTrackingEvent(row),
    id: row.id,
    source: row.source,
    exceptionReason: row.exceptionReason,
    note: row.note,
    recordedBy: row.actorId === null ? null : (nameOf.get(row.actorId) ?? null),
  };
}

/**
 * Writes one tracking event in the caller's transaction. The table is append-only, and
 * the database refuses an event for a shipment that has not been handed over.
 */
export async function writeTrackingEvent(
  transaction: Db,
  event: {
    shipmentId: string;
    kind: TrackingEventKind;
    exceptionReason?: ShipmentExceptionReason | null;
    source: string;
    isDemo: boolean;
    note?: string | null;
    actorId: string | null;
    at: Date;
  },
): Promise<void> {
  await transaction.shipmentEvent.create({
    data: {
      shipmentId: event.shipmentId,
      kind: event.kind,
      exceptionReason: event.exceptionReason ?? null,
      source: event.source,
      isDemo: event.isDemo,
      note: event.note ?? null,
      actorId: event.actorId,
      occurredAt: event.at,
    },
  });
}
