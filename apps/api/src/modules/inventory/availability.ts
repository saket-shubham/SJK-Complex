import type { Availability } from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';

// What the public is told about stock: whether a size can be had, and never how many.
// The catalogue reads an offer's stock records with `STOCK_FOR_AVAILABILITY` and turns them
// into one word with `availabilityOf`; it learns nothing else about stock.

/** The stock records of an offer, as far as availability needs them. */
export const STOCK_FOR_AVAILABILITY = {
  select: { onHand: true, reserved: true, warehouse: { select: { status: true } } },
} satisfies Prisma.Offer$inventoryArgs;

export interface StockForAvailability {
  onHand: number;
  reserved: number;
  warehouse: { status: 'active' | 'inactive' };
}

/**
 * `not_tracked` for a size that has no stock record anywhere: the store then knows nothing
 * and says nothing. Otherwise `in_stock` when a warehouse in use has at least one pack that
 * is not held back, and `out_of_stock` when none has.
 */
export function availabilityOf(records: readonly StockForAvailability[]): Availability {
  if (records.length === 0) return 'not_tracked';
  const sellable = records.some(
    (record) => record.warehouse.status === 'active' && record.onHand - record.reserved > 0,
  );
  return sellable ? 'in_stock' : 'out_of_stock';
}

/**
 * Whether so many packs of a size could be held now.
 *
 *   yes          a warehouse in use has that many that are not held back
 *   not_enough   some can be had, but no one warehouse has that many
 *   none         none can be had at present
 *   not_tracked  the store keeps no stock record of the size
 *
 * It follows the rule `StockService.reserve` holds by: a line is filled from one warehouse.
 * It is a reading, not a promise: only `reserve` holds anything, and it checks again under
 * a lock. Like `availabilityOf` it gives a word and never a number.
 */
export type Holdable = 'yes' | 'not_enough' | 'none' | 'not_tracked';

export function holdableOf(records: readonly StockForAvailability[], quantity: number): Holdable {
  if (records.length === 0) return 'not_tracked';
  let most = 0;
  for (const record of records) {
    if (record.warehouse.status !== 'active') continue;
    most = Math.max(most, record.onHand - record.reserved);
  }
  if (most <= 0) return 'none';
  return most >= quantity ? 'yes' : 'not_enough';
}
