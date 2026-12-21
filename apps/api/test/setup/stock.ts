import type { AdminProduct, AdminStockRecord, AdminWarehouse } from '@app/contracts';
import { makePublished, ok, tag } from './catalogue.js';
import type { TestBrowser } from './client.js';
import type { TestApp } from './test-app.js';

// Helpers for the stock tests.
//
// Like the catalogue helpers, these never count on being alone in the database: every test
// makes a warehouse and products of its own, each with a code no other test has. What a
// test learns about stock it learns from its own records, by their ids.

/** A warehouse of the test's own, in use. Its code starts with `T`, as nothing real does. */
export async function makeWarehouse(staff: TestBrowser): Promise<AdminWarehouse> {
  const code = `T${tag()}`;
  return ok<AdminWarehouse>(
    await staff.post('/admin/warehouses', {
      code,
      name: `Test warehouse ${code}`,
      pincode: '560001',
    }),
  );
}

export interface Stocked {
  product: AdminProduct;
  sku: string;
  record: AdminStockRecord;
}

/** A published product of the test's own with `quantity` packs of its one size on hand. */
export async function makeStocked(
  staff: TestBrowser,
  categoryId: string,
  warehouseId: string,
  quantity: number,
  lowStockThreshold = 0,
): Promise<Stocked> {
  const product = await makePublished(staff, categoryId);
  const sku = product.variants[0]?.sku ?? '';
  const record = await ok<AdminStockRecord>(
    await staff.post('/admin/inventory', {
      sku,
      warehouseId,
      openingQuantity: quantity,
      lowStockThreshold,
    }),
  );
  return { product, sku, record };
}

/** Takes the warehouses tests made out of use, this run's and any an earlier run left. */
export async function retireTestWarehouses(testApp: TestApp): Promise<void> {
  await testApp.prisma.warehouse.updateMany({
    where: { isDemo: false, name: { startsWith: 'Test warehouse' } },
    data: { status: 'inactive' },
  });
}

/** A reference no other test has used. */
export const reference = (type = 'test'): { type: string; id: string } => ({ type, id: tag() });
