// Sample stock for development, tests and demonstrations.
//
// The store has no real stock figures yet (decision D4 in docs/PROJECT_PLAN.md). Until it
// does, one made-up warehouse holds made-up quantities of the sample products, so that the
// staff screens and the "in stock" wording have something to show. The warehouse is stored
// with `isDemo`, the quantities belong to products that are themselves marked as demo, and
// none of it is seeded where demo data is not allowed.

export const DEMO_WAREHOUSE = {
  code: 'DEMO-WH',
  name: 'Demo warehouse',
  pincode: '560001',
} as const;

/** The level at which a sample stock record counts as low. */
export const DEMO_LOW_STOCK_THRESHOLD = 10;

/** Sample sizes that have a stock record with nothing in it: shown as out of stock. */
export const DEMO_OUT_OF_STOCK_SKUS: readonly string[] = ['DEMO-FF-5004-M10', 'DEMO-SS-7005'];

/** Sample sizes with a few packs left: low for staff, still in stock for a visitor. */
export const DEMO_LOW_STOCK_SKUS: readonly string[] = ['DEMO-FF-5004-M8', 'DEMO-DW-1002'];

/** Sample sizes left without a stock record, to show what the store says when it has none. */
export const DEMO_UNTRACKED_SKUS: readonly string[] = ['DEMO-PF-4005', 'DEMO-CF-2005-P100'];

/**
 * The made-up opening quantity of a sample size. `null` for one that gets no record.
 * `index` is the size's place among the sample sizes, by product code; it only spreads the
 * numbers out.
 */
export function demoOpeningQuantity(sku: string, index: number): number | null {
  if (DEMO_UNTRACKED_SKUS.includes(sku)) return null;
  if (DEMO_OUT_OF_STOCK_SKUS.includes(sku)) return 0;
  if (DEMO_LOW_STOCK_SKUS.includes(sku)) return 6;
  return 40 + ((index * 37) % 160);
}
