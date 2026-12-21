import type { Seeder } from '../../platform/database/index.js';
import { DEMO_SUPPLIERS } from './demo-suppliers.js';

/**
 * The sample suppliers and what the approved one supplies.
 *
 * A supplier that is already there is left as it is, whatever was changed on it since, and
 * so is a size already on its record: running the seed again undoes nothing someone did
 * while trying the staff screens.
 */
export const demoSuppliersSeeder: Seeder = {
  name: 'demo suppliers',
  kind: 'demo',
  async run({ prisma, log }) {
    let created = 0;
    for (const sample of DEMO_SUPPLIERS) {
      const existing = await prisma.supplier.findFirst({
        where: { name: { equals: sample.name, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existing !== null) continue;

      const offers = await prisma.offer.findMany({
        where: {
          seller: { type: 'platform' },
          variant: { canonicalSku: { in: sample.items.map((item) => item.sku) } },
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, variant: { select: { canonicalSku: true } } },
      });
      const offerOf = new Map<string, string>();
      for (const offer of offers) {
        if (!offerOf.has(offer.variant.canonicalSku)) {
          offerOf.set(offer.variant.canonicalSku, offer.id);
        }
      }

      await prisma.supplier.create({
        data: {
          name: sample.name,
          notes: sample.notes,
          status: sample.status,
          // Decided by the seed, not by a person: there is a time and nobody's name.
          decidedAt: sample.status === 'approved' ? new Date() : null,
          items: {
            create: sample.items.flatMap((item) => {
              const offerId = offerOf.get(item.sku);
              return offerId === undefined
                ? []
                : [
                    {
                      offerId,
                      supplierSku: item.supplierSku,
                      leadTimeDays: item.leadTimeDays,
                      costMinor: BigInt(item.costMinor),
                    },
                  ];
            }),
          },
        },
      });
      created += 1;
    }
    if (created > 0) log(`Demo suppliers: ${String(created)} created.`);
  },
};
