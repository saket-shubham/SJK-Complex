import { describe, expect, it } from 'vitest';
import { OutboxRegistry, assertValidEventType } from './outbox.registry.js';
import { describeError, retryDelaySeconds } from './outbox.worker.js';

describe('retryDelaySeconds', () => {
  const noJitter = (): number => 0.5;

  it('doubles with each attempt', () => {
    const delays = [1, 2, 3, 4, 5].map((attempt) => retryDelaySeconds(attempt, 5, 900, noJitter));
    expect(delays).toEqual([5, 10, 20, 40, 80]);
  });

  it('never exceeds the cap', () => {
    expect(retryDelaySeconds(20, 5, 900, noJitter)).toBe(900);
    expect(retryDelaySeconds(20, 5, 900, () => 1)).toBe(900);
  });

  it('spreads retries by 20% either way', () => {
    expect(retryDelaySeconds(3, 5, 900, () => 0)).toBeCloseTo(16);
    expect(retryDelaySeconds(3, 5, 900, () => 1)).toBeCloseTo(24);
  });

  it('treats an attempt below one as the first', () => {
    expect(retryDelaySeconds(0, 5, 900, noJitter)).toBe(5);
  });
});

describe('describeError', () => {
  it('records the error name and message', () => {
    expect(describeError(new TypeError('fetch failed'))).toBe('TypeError: fetch failed');
    expect(describeError('plain text')).toBe('plain text');
  });

  it('truncates long messages so a noisy failure cannot bloat the table', () => {
    const described = describeError(new Error('x'.repeat(2000)));
    expect(described).toHaveLength(500);
    expect(described.endsWith('…')).toBe(true);
  });
});

describe('event types', () => {
  it.each(['order.confirmed', 'account.email_verification.requested', 'quote.revision_published'])(
    'accepts %s',
    (type) => {
      expect(() => assertValidEventType(type)).not.toThrow();
    },
  );

  it.each([
    'order',
    'Order.Confirmed',
    'order confirmed',
    'order..confirmed',
    '.order',
    'order.',
    'order.9lives',
    `a.${'b'.repeat(120)}`,
  ])('rejects %s', (type) => {
    expect(() => assertValidEventType(type)).toThrow(/Invalid outbox event type/);
  });
});

describe('OutboxRegistry', () => {
  it('finds a registered handler and lists types in order', () => {
    const registry = new OutboxRegistry();
    const handler = (): Promise<void> => Promise.resolve();
    registry.register('order.confirmed', handler);
    registry.register('account.registered', handler);

    expect(registry.find('order.confirmed')).toBe(handler);
    expect(registry.find('order.cancelled')).toBeUndefined();
    expect(registry.types).toEqual(['account.registered', 'order.confirmed']);
  });

  it('refuses a second handler for the same type', () => {
    const registry = new OutboxRegistry();
    registry.register('order.confirmed', () => Promise.resolve());

    expect(() => registry.register('order.confirmed', () => Promise.resolve())).toThrow(
      /already registered/,
    );
  });
});
