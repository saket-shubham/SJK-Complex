import type { Seeder } from '../../platform/database/index.js';
import { DEMO_LOW_STOCK_THRESHOLD, DEMO_WAREHOUSE, demoOpeningQuantity } from './demo-stock.js';

/**
 * The sample warehouse and its made-up stock of the sample products.
 *
 * A size that already has a record in the warehouse is left as it is, so running the seed
 * again never undoes an adjustment someone made while trying the staff screens. Each new
 * record gets its opening quantity as its first movement, as a record made by hand does,
 * so the history adds up.
 */
export const demoStockSeeder: Seeder = {
  name: 'demo stock',
  kind: 'demo',
  async run({ prisma, log }) {
    const warehouse = await prisma.warehouse.upsert({
      where: { code: DEMO_WAREHOUSE.code },
      create: { ...DEMO_WAREHOUSE, isDemo: true },
      update: {},
      select: { id: true },
    });

    const variants = await prisma.variant.findMany({
      where: { product: { isDemo: true }, canonicalSku: { startsWith: 'DEMO-' } },
      orderBy: { canonicalSku: 'asc' },
      select: {
        canonicalSku: true,
        offers: {
          where: { seller: { type: 'platform' } },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { id: true, inventory: { where: { warehouseId: warehouse.id } } },
        },
      },
    });

    let created = 0;
    for (const [index, variant] of variants.entries()) {
      const [offer] = variant.offers;
      if (offer === undefined || offer.inventory.length > 0) continue;
      const quantity = demoOpeningQuantity(variant.canonicalSku, index);
      if (quantity === null) continue;

      await prisma.$transaction(async (transaction) => {
        const record = await transaction.inventory.create({
          data: {
            warehouseId: warehouse.id,
            offerId: offer.id,
            onHand: quantity,
            lowStockThreshold: DEMO_LOW_STOCK_THRESHOLD,
          },
          select: { id: true },
        });
        if (quantity > 0) {
          await transaction.stockMovement.create({
            data: {
              inventoryId: record.id,
              deltaOnHand: quantity,
              deltaReserved: 0,
              reason: 'opening',
              note: 'Demo stock created by the seed',
            },
          });
        }
      });
      created += 1;
    }
    if (created > 0) log(`Demo stock: ${String(created)} stock records created.`);
  },
};
