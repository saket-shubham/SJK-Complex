import { describe, expect, it } from 'vitest';
import {
  MAX_STOCK_QUANTITY,
  STOCK_ADJUSTMENT_REASONS,
  STOCK_MOVEMENT_REASON_LABELS,
  STOCK_MOVEMENT_REASONS,
  adminStockListQuerySchema,
  adminStockRecordSchema,
  stockAdjustSchema,
  stockStateOf,
  stockTrackSchema,
  warehouseCodeSchema,
  warehouseCreateSchema,
} from './inventory.js';

describe('stockStateOf', () => {
  it.each([
    ['nothing on hand', { onHand: 0, reserved: 0, lowStockThreshold: 0 }, 'out'],
    ['everything held back', { onHand: 5, reserved: 5, lowStockThreshold: 0 }, 'out'],
    ['at the level staff set', { onHand: 10, reserved: 0, lowStockThreshold: 10 }, 'low'],
    ['below the level because of holds', { onHand: 12, reserved: 5, lowStockThreshold: 10 }, 'low'],
    ['one above the level', { onHand: 11, reserved: 0, lowStockThreshold: 10 }, 'in_stock'],
    ['no level set', { onHand: 1, reserved: 0, lowStockThreshold: 0 }, 'in_stock'],
  ] as const)('is right for %s', (_name, record, state) => {
    expect(stockStateOf(record)).toBe(state);
  });
});

describe('warehouseCodeSchema', () => {
  it.each(['MAIN', 'BLR-1', 'W2'])('accepts %s', (code) => {
    expect(warehouseCodeSchema.safeParse(code).success).toBe(true);
  });

  it.each(['main', 'A', 'BLR--1', '-BLR', 'BLR 1', 'BLR_1'])('rejects %s', (code) => {
    expect(warehouseCodeSchema.safeParse(code).success).toBe(false);
  });

  it('is part of a new warehouse, with a name and a PIN code', () => {
    const body = { code: 'MAIN', name: ' Main warehouse ', pincode: '560001' };
    expect(warehouseCreateSchema.parse(body)).toEqual({ ...body, name: 'Main warehouse' });
    expect(warehouseCreateSchema.safeParse({ ...body, pincode: '56001' }).success).toBe(false);
  });
});

describe('stockTrackSchema', () => {
  const body = { sku: 'DEMO-BOLT-M8', warehouseId: '0190a0b0-0000-7000-8000-000000000001' };

  it('starts from zero unless told otherwise', () => {
    expect(stockTrackSchema.parse(body)).toEqual({
      ...body,
      openingQuantity: 0,
      lowStockThreshold: 0,
    });
  });

  it('refuses a quantity that is negative, a fraction or beyond the limit', () => {
    for (const openingQuantity of [-1, 1.5, MAX_STOCK_QUANTITY + 1]) {
      expect(stockTrackSchema.safeParse({ ...body, openingQuantity }).success).toBe(false);
    }
  });
});

describe('stockAdjustSchema', () => {
  const body = { kind: 'add', quantity: 5, reason: 'received', note: 'Delivery note 114' };

  it('accepts a change with a reason and a note', () => {
    expect(stockAdjustSchema.parse(body)).toEqual(body);
  });

  it('needs at least one pack to add or to take off, and lets a count be zero', () => {
    expect(stockAdjustSchema.safeParse({ ...body, quantity: 0 }).success).toBe(false);
    expect(stockAdjustSchema.safeParse({ ...body, kind: 'remove', quantity: 0 }).success).toBe(
      false,
    );
    expect(stockAdjustSchema.safeParse({ ...body, kind: 'set', quantity: 0 }).success).toBe(true);
  });

  it('refuses a change without a note, and a negative or fractional number', () => {
    expect(stockAdjustSchema.safeParse({ ...body, note: 'ok' }).success).toBe(false);
    expect(stockAdjustSchema.safeParse({ ...body, note: 'x'.repeat(301) }).success).toBe(false);
    expect(stockAdjustSchema.safeParse({ ...body, quantity: -2 }).success).toBe(false);
    expect(stockAdjustSchema.safeParse({ ...body, quantity: 2.5 }).success).toBe(false);
  });

  it('takes only the reasons staff may give, never one the system uses for itself', () => {
    for (const reason of STOCK_ADJUSTMENT_REASONS) {
      expect(stockAdjustSchema.safeParse({ ...body, reason }).success).toBe(true);
    }
    for (const reason of ['opening', 'sale', 'reservation_made', 'reservation_released']) {
      expect(stockAdjustSchema.safeParse({ ...body, reason }).success).toBe(false);
    }
  });
});

describe('movement reasons', () => {
  it('have a label each', () => {
    expect(Object.keys(STOCK_MOVEMENT_REASON_LABELS).sort()).toEqual(
      [...STOCK_MOVEMENT_REASONS].sort(),
    );
  });
});

describe('adminStockListQuerySchema', () => {
  it('reads numbers from the address and has defaults', () => {
    expect(adminStockListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(adminStockListQuerySchema.parse({ page: '3', state: 'low' })).toEqual({
      page: 3,
      pageSize: 25,
      state: 'low',
    });
    expect(adminStockListQuerySchema.safeParse({ state: 'in_stock' }).success).toBe(false);
  });
});

describe('adminStockRecordSchema', () => {
  it('refuses a record with more held back than can be: a negative number available', () => {
    const record = {
      id: '0190a0b0-0000-7000-8000-000000000001',
      warehouse: {
        id: '0190a0b0-0000-7000-8000-000000000002',
        code: 'MAIN',
        name: 'Main warehouse',
        status: 'active',
      },
      item: {
        sku: 'DEMO-BOLT-M8',
        productId: '0190a0b0-0000-7000-8000-000000000003',
        productTitle: 'Hex bolt',
        variantName: 'M8',
        demo: true,
        publicationState: 'published',
      },
      onHand: 4,
      reserved: 1,
      available: 3,
      lowStockThreshold: 0,
      state: 'in_stock',
      updatedAt: '2026-12-19T10:00:00.000Z',
    };
    expect(adminStockRecordSchema.safeParse(record).success).toBe(true);
    expect(adminStockRecordSchema.safeParse({ ...record, available: -1 }).success).toBe(false);
  });
});
