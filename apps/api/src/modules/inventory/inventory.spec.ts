import { describe, expect, it } from 'vitest';
import { availabilityOf, holdableOf } from './availability.js';
import {
  DEMO_LOW_STOCK_SKUS,
  DEMO_LOW_STOCK_THRESHOLD,
  DEMO_OUT_OF_STOCK_SKUS,
  DEMO_UNTRACKED_SKUS,
  demoOpeningQuantity,
} from './demo-stock.js';

const inUse = { status: 'active' } as const;
const closed = { status: 'inactive' } as const;

describe('availabilityOf', () => {
  it('says nothing for a size without a stock record', () => {
    expect(availabilityOf([])).toBe('not_tracked');
  });

  it.each([
    ['one pack that is not held', [{ onHand: 1, reserved: 0, warehouse: inUse }], 'in_stock'],
    ['everything held back', [{ onHand: 4, reserved: 4, warehouse: inUse }], 'out_of_stock'],
    ['nothing on hand', [{ onHand: 0, reserved: 0, warehouse: inUse }], 'out_of_stock'],
    [
      'stock only in a warehouse that is not in use',
      [{ onHand: 9, reserved: 0, warehouse: closed }],
      'out_of_stock',
    ],
    [
      'none in one warehouse, some in another',
      [
        { onHand: 0, reserved: 0, warehouse: inUse },
        { onHand: 3, reserved: 1, warehouse: inUse },
      ],
      'in_stock',
    ],
    [
      'some only where the warehouse is closed',
      [
        { onHand: 2, reserved: 2, warehouse: inUse },
        { onHand: 5, reserved: 0, warehouse: closed },
      ],
      'out_of_stock',
    ],
  ] as const)('answers for %s', (_name, records, availability) => {
    expect(availabilityOf(records)).toBe(availability);
  });
});

describe('holdableOf', () => {
  it('knows nothing of a size without a stock record', () => {
    expect(holdableOf([], 1)).toBe('not_tracked');
  });

  it.each([
    ['as many as are free', [{ onHand: 5, reserved: 2, warehouse: inUse }], 3, 'yes'],
    ['one more than are free', [{ onHand: 5, reserved: 2, warehouse: inUse }], 4, 'not_enough'],
    ['everything held back', [{ onHand: 5, reserved: 5, warehouse: inUse }], 1, 'none'],
    [
      'stock only where the warehouse is closed',
      [{ onHand: 9, reserved: 0, warehouse: closed }],
      1,
      'none',
    ],
    [
      'enough only across two warehouses: a line is filled from one',
      [
        { onHand: 3, reserved: 0, warehouse: inUse },
        { onHand: 3, reserved: 0, warehouse: inUse },
      ],
      5,
      'not_enough',
    ],
    [
      'enough in the second warehouse',
      [
        { onHand: 1, reserved: 1, warehouse: inUse },
        { onHand: 8, reserved: 2, warehouse: inUse },
      ],
      6,
      'yes',
    ],
  ] as const)('answers for %s', (_name, records, quantity, answer) => {
    expect(holdableOf(records, quantity)).toBe(answer);
  });
});

describe('sample stock', () => {
  it('leaves the named sizes without a record, empties others and keeps a few low', () => {
    for (const sku of DEMO_UNTRACKED_SKUS) expect(demoOpeningQuantity(sku, 3)).toBeNull();
    for (const sku of DEMO_OUT_OF_STOCK_SKUS) expect(demoOpeningQuantity(sku, 3)).toBe(0);
    for (const sku of DEMO_LOW_STOCK_SKUS) {
      const quantity = demoOpeningQuantity(sku, 3) ?? 0;
      expect(quantity).toBeGreaterThan(0);
      expect(quantity).toBeLessThanOrEqual(DEMO_LOW_STOCK_THRESHOLD);
    }
  });

  it('gives every other size a quantity above the low-stock level', () => {
    for (let index = 0; index < 200; index += 1) {
      const quantity = demoOpeningQuantity(`DEMO-XX-${String(index)}`, index) ?? 0;
      expect(quantity).toBeGreaterThan(DEMO_LOW_STOCK_THRESHOLD);
      expect(quantity).toBeLessThan(1_000);
    }
  });

  it('names each sample size in at most one of its lists', () => {
    const named = [...DEMO_UNTRACKED_SKUS, ...DEMO_OUT_OF_STOCK_SKUS, ...DEMO_LOW_STOCK_SKUS];
    expect(new Set(named).size).toBe(named.length);
    expect(named.every((sku) => sku.startsWith('DEMO-'))).toBe(true);
  });
});
