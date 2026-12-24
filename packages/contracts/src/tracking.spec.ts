import { describe, expect, it } from 'vitest';
import { handOverRequestSchema, shipOrderRequestSchema } from './fulfilment.js';
import {
  CARRIER_PROVIDERS,
  CARRIER_PROVIDER_LABELS,
  RECORDABLE_TRACKING_KINDS,
  SHIPMENT_EXCEPTION_REASONS,
  SHIPMENT_EXCEPTION_REASON_LABELS,
  SHIPMENT_RESOLUTIONS,
  SHIPMENT_RESOLUTION_LABELS,
  TRACKING_EVENT_KINDS,
  TRACKING_EVENT_LABELS,
  adminTrackingEventSchema,
  recordTrackingRequestSchema,
  resolveShipmentRequestSchema,
  trackingEventSchema,
} from './tracking.js';

const AT = '2027-01-05T06:30:00.000Z';
const ID = '0193a5b0-0000-7000-8000-000000000001';

describe('carriers', () => {
  it('are staff entering what a carrier said, or the simulator, which says what it is', () => {
    expect(CARRIER_PROVIDERS).toEqual(['manual', 'simulator']);
    expect(CARRIER_PROVIDER_LABELS.simulator).toContain('contacts nobody');
  });

  it('take a hand-over without a carrier, for the adapter to judge', () => {
    expect(handOverRequestSchema.parse({})).toEqual({ carrier: null, trackingRef: null });
    expect(handOverRequestSchema.parse({ carrier: 'Blue Carrier', trackingRef: 'BC-1' })).toEqual({
      carrier: 'Blue Carrier',
      trackingRef: 'BC-1',
    });
    // The form staff fill in by hand still asks for the carrier.
    expect(shipOrderRequestSchema.safeParse({ trackingRef: 'BC-1' }).success).toBe(false);
  });
});

describe('tracking events', () => {
  it('have a label for every kind and every problem', () => {
    for (const kind of TRACKING_EVENT_KINDS) expect(TRACKING_EVENT_LABELS[kind]).not.toBe('');
    for (const reason of SHIPMENT_EXCEPTION_REASONS) {
      expect(SHIPMENT_EXCEPTION_REASON_LABELS[reason]).not.toBe('');
    }
    for (const resolution of SHIPMENT_RESOLUTIONS) {
      expect(SHIPMENT_RESOLUTION_LABELS[resolution]).not.toBe('');
    }
  });

  it('promise no time of delivery in any label', () => {
    const words = [
      ...Object.values(TRACKING_EVENT_LABELS),
      ...Object.values(SHIPMENT_EXCEPTION_REASON_LABELS),
      ...Object.values(SHIPMENT_RESOLUTION_LABELS),
    ].join(' ');
    expect(words).not.toMatch(/\b(today|tomorrow|days?|hours?|by \w+day|expected|estimated)\b/i);
  });

  it('reach the buyer as a kind and a moment, without the notes of staff', () => {
    const forBuyer = trackingEventSchema.parse({
      kind: 'in_transit',
      at: AT,
      demo: false,
      note: 'The driver rang twice',
      recordedBy: { id: ID, fullName: 'A Clerk' },
      source: 'staff',
    });
    expect(forBuyer).toEqual({ kind: 'in_transit', at: AT, demo: false });

    expect(
      adminTrackingEventSchema.parse({
        id: ID,
        kind: 'exception',
        at: AT,
        demo: false,
        source: 'staff',
        exceptionReason: 'delivery_failed',
        note: 'Nobody at the address',
        recordedBy: 'A Clerk',
      }),
    ).toMatchObject({ exceptionReason: 'delivery_failed', note: 'Nobody at the address' });
  });

  it('can be recorded by staff only as what a carrier reports after the hand-over', () => {
    expect(RECORDABLE_TRACKING_KINDS).not.toContain('booked');
    expect(recordTrackingRequestSchema.safeParse({ kind: 'booked' }).success).toBe(false);
    expect(recordTrackingRequestSchema.parse({ kind: 'in_transit' })).toEqual({
      kind: 'in_transit',
      exceptionReason: null,
      note: null,
    });
  });

  it('need a reason for a problem, and take one for nothing else', () => {
    const without = recordTrackingRequestSchema.safeParse({ kind: 'exception' });
    expect(without.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['exceptionReason']);
    const beside = recordTrackingRequestSchema.safeParse({
      kind: 'delivered',
      exceptionReason: 'damaged',
    });
    expect(beside.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['exceptionReason']);
    expect(
      recordTrackingRequestSchema.safeParse({ kind: 'exception', exceptionReason: 'lost at sea' })
        .success,
    ).toBe(false);
    expect(
      recordTrackingRequestSchema.parse({ kind: 'exception', exceptionReason: 'damaged' })
        .exceptionReason,
    ).toBe('damaged');
  });
});

describe('deciding about a shipment under review', () => {
  it('takes a decision and why, and never an amount', () => {
    const parsed = resolveShipmentRequestSchema.parse({
      resolution: 'cancel_and_refund',
      note: 'The carrier lost the parcel',
      amountMinor: 5,
      refundMinor: 5,
    });
    expect(parsed).toEqual({
      resolution: 'cancel_and_refund',
      note: 'The carrier lost the parcel',
      carrier: null,
      trackingRef: null,
    });
  });

  it('needs the reason, and reads an empty carrier as none', () => {
    expect(resolveShipmentRequestSchema.safeParse({ resolution: 'send_again' }).success).toBe(
      false,
    );
    expect(
      resolveShipmentRequestSchema.safeParse({ resolution: 'send_again', note: 'no' }).success,
    ).toBe(false);
    expect(
      resolveShipmentRequestSchema.safeParse({
        resolution: 'give_up',
        note: 'A long enough reason',
      }).success,
    ).toBe(false);
    expect(
      resolveShipmentRequestSchema.parse({
        resolution: 'send_again',
        note: 'Sent with another carrier',
        carrier: '',
        trackingRef: '',
      }),
    ).toMatchObject({ carrier: null, trackingRef: null });
    expect(
      resolveShipmentRequestSchema.safeParse({
        resolution: 'send_again',
        note: 'Sent with another carrier',
        carrier: 'X',
      }).success,
    ).toBe(false);
  });
});
