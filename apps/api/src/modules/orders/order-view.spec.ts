import { describe, expect, it } from 'vitest';
import { rupees } from './order-mailer.js';
import {
  DOCUMENT_NUMBER_PATTERN,
  ORDER_NUMBER_PATTERN,
  newDocumentNumber,
} from './order-number.js';
import { actorOf, isDemoOrder, returnWindowEnd, returnedQuantity } from './order-view.js';

describe('the number of an order summary', () => {
  it('is OS, five characters, five characters, and is no order number', () => {
    for (let index = 0; index < 200; index += 1) {
      const number = newDocumentNumber();
      expect(number).toMatch(DOCUMENT_NUMBER_PATTERN);
      expect(number).not.toMatch(ORDER_NUMBER_PATTERN);
    }
    expect(newDocumentNumber(() => 0)).toBe('OS-00000-00000');
    expect(newDocumentNumber(() => 31)).toBe('OS-ZZZZZ-ZZZZZ');
  });
});

describe('the time for returns', () => {
  const closedAt = new Date('2026-12-20T10:00:00.000Z');

  it('runs for so many days from delivery', () => {
    expect(returnWindowEnd({ status: 'delivered', closedAt }, 7)?.toISOString()).toBe(
      '2026-12-27T10:00:00.000Z',
    );
    expect(returnWindowEnd({ status: 'delivered', closedAt }, 1)?.toISOString()).toBe(
      '2026-12-21T10:00:00.000Z',
    );
  });

  it('does not exist for an order that was not delivered, or where no returns are taken', () => {
    for (const status of ['pending_payment', 'confirmed', 'processing', 'shipped', 'cancelled']) {
      expect(returnWindowEnd({ status, closedAt }, 7), status).toBeNull();
    }
    expect(returnWindowEnd({ status: 'delivered', closedAt: null }, 7)).toBeNull();
    expect(returnWindowEnd({ status: 'delivered', closedAt }, 0)).toBeNull();
  });
});

describe('what was already asked back of a line', () => {
  const part = (quantity: number, state: 'requested' | 'accepted' | 'rejected' | 'refunded') => ({
    quantity,
    returned: { state },
  });

  it('counts every return but the ones that were refused', () => {
    expect(returnedQuantity({ returnItems: [] })).toBe(0);
    expect(
      returnedQuantity({
        returnItems: [
          part(1, 'requested'),
          part(2, 'accepted'),
          part(4, 'rejected'),
          part(3, 'refunded'),
        ],
      }),
    ).toBe(6);
  });
});

describe('who took a step of an order', () => {
  it('is the buyer, the store, or nobody', () => {
    expect(actorOf(null, 'buyer-id')).toBe('system');
    expect(actorOf('buyer-id', 'buyer-id')).toBe('buyer');
    expect(actorOf('staff-id', 'buyer-id')).toBe('store');
  });
});

describe('an order with sample data', () => {
  it('is marked when a line or its delivery charge was a sample', () => {
    expect(isDemoOrder({ deliveryIsDemo: false, items: [{ isDemo: false }] })).toBe(false);
    expect(isDemoOrder({ deliveryIsDemo: true, items: [{ isDemo: false }] })).toBe(true);
    expect(
      isDemoOrder({ deliveryIsDemo: false, items: [{ isDemo: false }, { isDemo: true }] }),
    ).toBe(true);
  });
});

describe('an amount in an email', () => {
  it('is rupees with two decimals, grouped the Indian way', () => {
    expect(rupees(0)).toBe('₹0.00');
    expect(rupees(4_900)).toBe('₹49.00');
    expect(rupees(125_050n)).toBe('₹1,250.50');
    expect(rupees(12_345_678_900n)).toBe('₹12,34,56,789.00');
  });
});
