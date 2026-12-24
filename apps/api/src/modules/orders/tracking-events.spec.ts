import { describe, expect, it } from 'vitest';
import { bookingsOf, problemOf, recordableKinds } from './tracking-events.js';

const events = (...kinds: string[]) => kinds.map((kind) => ({ kind }));

describe('recordableKinds', () => {
  it('offers nothing unless the order and its shipment are on their way', () => {
    expect(recordableKinds('processing', 'preparing', [])).toEqual([]);
    expect(recordableKinds('delivered', 'delivered', events('booked', 'delivered'))).toEqual([]);
    expect(recordableKinds('shipped', 'exception', events('booked', 'exception'))).toEqual([]);
    expect(recordableKinds('cancelled', 'undelivered', events('booked', 'exception'))).toEqual([]);
    expect(recordableKinds('shipped', null, [])).toEqual([]);
  });

  it('offers every step after a consignment is booked', () => {
    expect(recordableKinds('shipped', 'shipped', events('booked'))).toEqual([
      'in_transit',
      'out_for_delivery',
      'delivered',
      'exception',
    ]);
  });

  it('only moves forwards', () => {
    expect(recordableKinds('shipped', 'shipped', events('booked', 'in_transit'))).toEqual([
      'out_for_delivery',
      'delivered',
      'exception',
    ]);
    expect(
      recordableKinds('shipped', 'shipped', events('booked', 'in_transit', 'out_for_delivery')),
    ).toEqual(['delivered', 'exception']);
    // A step that was skipped cannot be recorded afterwards.
    expect(recordableKinds('shipped', 'shipped', events('booked', 'out_for_delivery'))).toEqual([
      'delivered',
      'exception',
    ]);
  });

  it('starts again when the shipment is sent again', () => {
    expect(
      recordableKinds(
        'shipped',
        'shipped',
        events('booked', 'in_transit', 'out_for_delivery', 'exception', 'booked'),
      ),
    ).toEqual(['in_transit', 'out_for_delivery', 'delivered', 'exception']);
  });

  it('counts a shipment sent before tracking existed as just booked', () => {
    expect(recordableKinds('shipped', 'shipped', [])).toEqual([
      'in_transit',
      'out_for_delivery',
      'delivered',
      'exception',
    ]);
  });
});

describe('problemOf', () => {
  const problem = (kind: string, exceptionReason: 'damaged' | 'delivery_failed' | null = null) => ({
    kind,
    exceptionReason,
  });

  it('is the problem reported last, while the shipment is under review', () => {
    expect(
      problemOf('exception', [
        problem('booked'),
        problem('exception', 'delivery_failed'),
        problem('booked'),
        problem('exception', 'damaged'),
      ]),
    ).toBe('damaged');
  });

  it('is nothing once the shipment is no longer under review', () => {
    const past = [problem('booked'), problem('exception', 'damaged'), problem('booked')];
    expect(problemOf('shipped', past)).toBeNull();
    expect(problemOf('undelivered', past)).toBeNull();
    expect(problemOf('exception', [problem('booked')])).toBeNull();
  });
});

describe('bookingsOf', () => {
  it('counts the consignments booked so far', () => {
    expect(bookingsOf([])).toBe(0);
    expect(bookingsOf(events('booked', 'in_transit', 'exception', 'booked'))).toBe(2);
  });
});
