import { describe, expect, it } from 'vitest';
import { MAX_LINE_QUANTITY, PURCHASE_LIST_LINE_STATE_TEXT } from '@app/contracts';
import { AppException } from '../../platform/errors/app-exception.js';
import {
  addedLine,
  lineState,
  refusalOf,
  refusedLine,
  toListLine,
  type LineTerms,
  type SizeOnSale,
} from './list-lines.js';

const stock = (onHand: number, reserved = 0, status: 'active' | 'inactive' = 'active') => ({
  onHand,
  reserved,
  warehouse: { status },
});

const terms = (more: Partial<LineTerms> = {}): LineTerms => ({
  saleMode: 'buy',
  minQuantity: 2,
  quantityStep: 2,
  stock: [stock(10)],
  ...more,
});

describe('lineState', () => {
  it('says a size is no longer sold when the catalogue has nothing on sale for it', () => {
    expect(lineState(1, undefined)).toEqual({
      state: 'no_longer_sold',
      message: PURCHASE_LIST_LINE_STATE_TEXT.no_longer_sold,
    });
  });

  it('checks in the order the cart does: price, then quantity, then stock', () => {
    // Sold on quotation only: nothing else about it matters.
    expect(lineState(3, terms({ saleMode: 'quote_only', stock: [] })).state).toBe('quote_only');
    // A quantity the size is not sold in, although there is no stock either.
    expect(lineState(3, terms({ stock: [stock(0)] })).state).toBe('quantity_not_sold');
    expect(lineState(4, terms({ stock: [stock(0)] })).state).toBe('out_of_stock');
  });

  it('names the rule a quantity breaks, and no number of packs in stock', () => {
    const below = lineState(1, terms());
    expect(below.state).toBe('quantity_not_sold');
    expect(below.message).toMatch(/2/);
    expect(below.message.endsWith('.')).toBe(true);
    expect(lineState(3, terms()).state).toBe('quantity_not_sold');
    const above = lineState(
      MAX_LINE_QUANTITY + 2 - (MAX_LINE_QUANTITY % 2),
      terms({ stock: [stock(100_000)] }),
    );
    expect(above).toEqual({
      state: 'quantity_not_sold',
      message: `One line holds at most ${MAX_LINE_QUANTITY.toLocaleString('en-IN')} packs.`,
    });
    for (const quantity of [4, 12]) {
      const { message } = lineState(quantity, terms({ stock: [stock(7, 1)] }));
      expect(message).not.toMatch(/\b[67]\b/);
    }
  });

  it('reads stock as the cart does: what one warehouse in use can supply', () => {
    expect(lineState(4, terms()).state).toBe('can_buy');
    expect(lineState(10, terms()).state).toBe('can_buy');
    expect(lineState(12, terms()).state).toBe('not_enough_stock');
    // Held back for other orders.
    expect(lineState(4, terms({ stock: [stock(10, 8)] })).state).toBe('not_enough_stock');
    expect(lineState(4, terms({ stock: [stock(10, 10)] })).state).toBe('out_of_stock');
    // Two warehouses are not added together, and one that is switched off counts for nothing.
    expect(lineState(8, terms({ stock: [stock(6), stock(6)] })).state).toBe('not_enough_stock');
    expect(lineState(4, terms({ stock: [stock(10, 0, 'inactive')] })).state).toBe('out_of_stock');
    expect(lineState(4, terms({ stock: [] })).state).toBe('no_stock_record');
  });
});

describe('toListLine', () => {
  const size: SizeOnSale = {
    id: '0198c5a0-0000-7000-8000-000000000001',
    productId: '0198c5a0-0000-7000-8000-000000000002',
    canonicalSku: 'DEMO-FF-5001-M8',
    name: 'M8 × 40 mm',
    packUnit: 'piece',
    packQuantity: 25,
    sortOrder: 0,
    product: { slug: 'hex-bolt', title: 'Hex bolt', isDemo: true },
    offers: [
      {
        unitPriceMinor: 18_500n,
        saleMode: 'buy',
        minQty: 1,
        qtyStep: 1,
        inventory: [stock(3)],
      },
    ],
  } as unknown as SizeOnSale;
  const stored = {
    id: '0198c5a0-0000-7000-8000-000000000003',
    quantity: 2,
    sku: 'DEMO-FF-5001-M8',
  };

  it('shows what the catalogue says now, and the price as it is today', () => {
    expect(toListLine(stored, size)).toEqual({
      id: stored.id,
      sku: 'DEMO-FF-5001-M8',
      quantity: 2,
      product: { slug: 'hex-bolt', title: 'Hex bolt', demo: true },
      size: {
        name: 'M8 × 40 mm',
        pack: { quantity: 25, unit: 'piece' },
        price: { amountMinor: 18_500, currency: 'INR' },
        saleMode: 'buy',
        minQuantity: 1,
        quantityStep: 1,
      },
      state: 'can_buy',
      message: PURCHASE_LIST_LINE_STATE_TEXT.can_buy,
    });
  });

  it('keeps the code and the quantity of a size that is gone, and nothing else', () => {
    const gone = {
      id: stored.id,
      sku: stored.sku,
      quantity: 2,
      product: null,
      size: null,
      state: 'no_longer_sold',
      message: PURCHASE_LIST_LINE_STATE_TEXT.no_longer_sold,
    };
    expect(toListLine(stored, undefined)).toEqual(gone);
    // On sale, but with no offer to sell it by.
    expect(toListLine(stored, { ...size, offers: [] })).toEqual(gone);
  });
});

describe('refusalOf', () => {
  it('turns each refusal of the cart into a reason, in the cart’s words', () => {
    expect(refusalOf(new AppException('NOT_FOUND', { detail: 'There is no such size.' }))).toEqual({
      reason: 'NO_LONGER_SOLD',
      message: PURCHASE_LIST_LINE_STATE_TEXT.no_longer_sold,
    });
    expect(
      refusalOf(
        new AppException('VALIDATION_FAILED', {
          errors: [{ path: 'quantity', code: 'OFF_STEP', message: 'Sold in steps of 2 packs.' }],
        }),
      ),
    ).toEqual({ reason: 'QUANTITY_NOT_SOLD', message: 'Sold in steps of 2 packs.' });
    expect(
      refusalOf(
        new AppException('INSUFFICIENT_STOCK', {
          detail: 'Some of the cart cannot be supplied.',
          errors: [
            { path: 'quantity', code: 'INSUFFICIENT_STOCK', message: 'This size is out of stock.' },
          ],
        }),
      ),
    ).toEqual({ reason: 'NOT_ENOUGH_STOCK', message: 'This size is out of stock.' });
    expect(
      refusalOf(new AppException('INSUFFICIENT_STOCK', { detail: 'This size is out of stock.' })),
    ).toEqual({ reason: 'NOT_ENOUGH_STOCK', message: 'This size is out of stock.' });
    expect(
      refusalOf(new AppException('CONFLICT', { detail: 'This size is sold on quotation only.' })),
    ).toEqual({ reason: 'CANNOT_BE_ORDERED', message: 'This size is sold on quotation only.' });
  });

  it('does not take any other error for a refusal', () => {
    expect(refusalOf(new AppException('FORBIDDEN'))).toBeUndefined();
    expect(refusalOf(new AppException('UNAUTHENTICATED'))).toBeUndefined();
    expect(refusalOf(new Error('The database went away'))).toBeUndefined();
    expect(refusalOf(undefined)).toBeUndefined();
  });
});

describe('the lines of an answer', () => {
  const naming = {
    sku: 'DEMO-FF-5001-M8',
    quantity: 2,
    title: 'Hex bolt',
    variantName: 'M8 × 40 mm',
    demo: true,
  };

  it('says how many packs the cart holds of a line that was added', () => {
    expect(addedLine(naming, 6)).toMatchObject({
      ...naming,
      added: true,
      reason: null,
      cartQuantity: 6,
    });
  });

  it('says why a line was not added, and no quantity in the cart', () => {
    expect(
      refusedLine(naming, { reason: 'NOT_ENOUGH_STOCK', message: 'This size is out of stock.' }),
    ).toEqual({
      ...naming,
      added: false,
      reason: 'NOT_ENOUGH_STOCK',
      message: 'This size is out of stock.',
      cartQuantity: null,
    });
  });
});
