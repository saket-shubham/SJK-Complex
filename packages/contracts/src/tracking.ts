import { z } from 'zod';
import { reasonSchema } from './identity.js';

// Dispatch and tracking (Phase 10).
//
// A shipment is booked with a carrier when its order is handed over, and from then on it
// collects tracking events: what the carrier reported, and when. The store states no
// delivery time and no estimate: an event says only what has happened.
//
// Who books is the carrier adapter in use (`CARRIER_PROVIDER`). There are two:
//
//   manual     staff type the carrier's name and its reference, and record each event by hand
//   simulator  a stand-in that contacts nobody; it makes up a reference, and staff press a
//              button for each step. Everything it books and reports is marked as demo.
//              Production refuses to start with it.
//
// A real carrier is a third adapter and needs the owner's approval first.

export const CARRIER_PROVIDERS = ['manual', 'simulator'] as const;
export const carrierProviderSchema = z.enum(CARRIER_PROVIDERS);
export type CarrierProviderCode = z.infer<typeof carrierProviderSchema>;

export const CARRIER_PROVIDER_LABELS: Record<CarrierProviderCode, string> = {
  manual: 'Entered by staff',
  simulator: 'Carrier simulator (contacts nobody)',
};

/** The carrier adapter in use, as the staff pages name it. */
export const dispatchInfoSchema = z.object({
  provider: carrierProviderSchema,
  label: z.string(),
  /**
   * True for the simulator: handing over asks for no carrier and no reference, and what is
   * booked and reported is sample data. A page that offers it says that it is a demonstration.
   */
  sandbox: z.boolean(),
});
export type DispatchInfo = z.infer<typeof dispatchInfoSchema>;

// --- Tracking events ----------------------------------------------------------------------

/**
 *   booked            a consignment was booked: the order was handed over, or sent again
 *   in_transit        on its way
 *   out_for_delivery  with the person who delivers it
 *   delivered         it reached the buyer
 *   exception         the carrier could not deliver it, damaged it or brought it back
 */
export const TRACKING_EVENT_KINDS = [
  'booked',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'exception',
] as const;
export const trackingEventKindSchema = z.enum(TRACKING_EVENT_KINDS);
export type TrackingEventKind = z.infer<typeof trackingEventKindSchema>;

/** Plain words for an event, for the buyer and for staff. None states or implies a time. */
export const TRACKING_EVENT_LABELS: Record<TrackingEventKind, string> = {
  booked: 'Handed to the carrier',
  in_transit: 'On its way',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  exception: 'The carrier reported a problem',
};

export const SHIPMENT_EXCEPTION_REASONS = [
  'delivery_failed',
  'damaged',
  'returned_to_store',
] as const;
export const shipmentExceptionReasonSchema = z.enum(SHIPMENT_EXCEPTION_REASONS);
export type ShipmentExceptionReason = z.infer<typeof shipmentExceptionReasonSchema>;

export const SHIPMENT_EXCEPTION_REASON_LABELS: Record<ShipmentExceptionReason, string> = {
  delivery_failed: 'Could not be delivered',
  damaged: 'Damaged on the way',
  returned_to_store: 'Came back to the store',
};

/** The word that stands for staff in `source`: the event was typed in by a person. */
export const TRACKING_SOURCE_STAFF = 'staff';

/** One tracking event, as the buyer of the order sees it. */
export const trackingEventSchema = z.object({
  kind: trackingEventKindSchema,
  at: z.iso.datetime(),
  /** True for an event the carrier simulator reported: nothing was really carried. */
  demo: z.boolean(),
});
export type TrackingEvent = z.infer<typeof trackingEventSchema>;

/** One tracking event, as staff see it. */
export const adminTrackingEventSchema = trackingEventSchema.extend({
  id: z.uuid(),
  /** `staff` for an event recorded by hand, otherwise the code of the carrier adapter. */
  source: z.string(),
  /** Which problem. Set exactly for an `exception`. */
  exceptionReason: shipmentExceptionReasonSchema.nullable(),
  /** What staff wrote. Never shown or sent to the buyer. */
  note: z.string().nullable(),
  /** The member of staff who recorded it, or pressed the simulator's button. */
  recordedBy: z.string().nullable(),
});
export type AdminTrackingEvent = z.infer<typeof adminTrackingEventSchema>;

/**
 * What staff may record, by hand or through the simulator. `booked` is not among them:
 * handing an order over, and sending it again, write it.
 */
export const RECORDABLE_TRACKING_KINDS = [
  'in_transit',
  'out_for_delivery',
  'delivered',
  'exception',
] as const;
export const recordableTrackingKindSchema = z.enum(RECORDABLE_TRACKING_KINDS);
export type RecordableTrackingKind = z.infer<typeof recordableTrackingKindSchema>;

const staffNote = z
  .string()
  .trim()
  .max(500, 'Use at most 500 characters')
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .default(null);

/**
 * `POST /admin/orders/:id/tracking`: records what happened to the order's shipment.
 *
 * It names an event and never a state or a time: the server decides whether the shipment
 * can take it and stamps it. `delivered` is the same step as "Mark as delivered".
 */
export const recordTrackingRequestSchema = z
  .object({
    kind: recordableTrackingKindSchema,
    /** Which problem. Needed for an `exception`, and for nothing else. */
    exceptionReason: shipmentExceptionReasonSchema.nullable().default(null),
    /** For other staff. Never shown or sent to the buyer. */
    note: staffNote,
  })
  .superRefine((value, context) => {
    if (value.kind === 'exception' && value.exceptionReason === null) {
      context.addIssue({
        code: 'custom',
        path: ['exceptionReason'],
        message: 'Say what the problem is',
      });
    }
    if (value.kind !== 'exception' && value.exceptionReason !== null) {
      context.addIssue({
        code: 'custom',
        path: ['exceptionReason'],
        message: 'Only a problem has a reason',
      });
    }
  });
export type RecordTrackingRequest = z.infer<typeof recordTrackingRequestSchema>;

// --- A shipment under review --------------------------------------------------------------

/**
 * What staff decide about a shipment the carrier reported a problem with.
 *
 *   send_again         a new consignment is booked and the shipment is on its way again
 *   cancel_and_refund  the shipment is given up: its order is cancelled and what was paid
 *                      is refunded in full. The request names no amount.
 */
export const SHIPMENT_RESOLUTIONS = ['send_again', 'cancel_and_refund'] as const;
export const shipmentResolutionSchema = z.enum(SHIPMENT_RESOLUTIONS);
export type ShipmentResolution = z.infer<typeof shipmentResolutionSchema>;

export const SHIPMENT_RESOLUTION_LABELS: Record<ShipmentResolution, string> = {
  send_again: 'Send it again',
  cancel_and_refund: 'Cancel the order and refund it',
};

/** `POST /admin/orders/:id/tracking/resolve` */
export const resolveShipmentRequestSchema = z.object({
  resolution: shipmentResolutionSchema,
  /** Why. Kept with the shipment and in the audit log; never shown to the buyer. */
  note: reasonSchema,
  /**
   * With `send_again` where staff enter the carrier by hand: the carrier of the new
   * consignment. Left out, the shipment keeps the one it has. The simulator takes no notice.
   */
  carrier: z
    .string()
    .trim()
    .max(80, 'Use at most 80 characters')
    .refine((value) => value === '' || value.length >= 2, 'Name the carrier')
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null),
  /**
   * With `send_again`: the new consignment's reference. Left out, the old one is kept,
   * unless another carrier is named: a reference belongs to the carrier that gave it.
   */
  trackingRef: z
    .string()
    .trim()
    .max(80, 'Use at most 80 characters')
    .regex(/^[A-Za-z0-9 _/-]*$/, 'Use letters, digits, spaces, hyphens and slashes only')
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null),
});
export type ResolveShipmentRequest = z.infer<typeof resolveShipmentRequestSchema>;
