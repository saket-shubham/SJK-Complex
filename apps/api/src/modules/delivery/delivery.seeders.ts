import type { Seeder } from '../../platform/database/index.js';
import { DEMO_DELIVERY_METHODS } from './demo-methods.js';
import { DEMO_PAUSED_PINCODE, DEMO_PINCODES } from './demo-pincodes.js';

/**
 * The sample delivery area. Adds the PIN codes that are missing and changes none that
 * exist, so running the seed again never undoes what someone changed.
 */
export const demoPincodesSeeder: Seeder = {
  name: 'demo delivery area',
  kind: 'demo',
  async run({ prisma, log }) {
    const { city, state, zone } = DEMO_PINCODES;
    const added = await prisma.serviceablePincode.createMany({
      data: [
        ...DEMO_PINCODES.pincodes.map((pincode) => ({ pincode, city, state, zone, isDemo: true })),
        { pincode: DEMO_PAUSED_PINCODE, city, state, zone, isDemo: true, isActive: false },
      ],
      skipDuplicates: true,
    });
    if (added.count > 0) log(`Demo delivery area: ${String(added.count)} PIN codes added.`);
  },
};

/**
 * The sample delivery methods and their made-up charges for the sample area. A method whose
 * code already exists is left as it is, charges included.
 */
export const demoDeliveryMethodsSeeder: Seeder = {
  name: 'demo delivery methods',
  kind: 'demo',
  async run({ prisma, log }) {
    let created = 0;
    for (const [index, demo] of DEMO_DELIVERY_METHODS.entries()) {
      const existing = await prisma.deliveryMethod.findUnique({
        where: { code: demo.code },
        select: { id: true },
      });
      if (existing !== null) continue;
      await prisma.deliveryMethod.create({
        data: {
          code: demo.code,
          name: demo.name,
          maxWeightG: demo.maxWeightG,
          maxLengthMm: demo.maxLengthMm,
          isDemo: true,
          sortOrder: index,
          rates: {
            create: demo.charges.map((charge) => ({
              zone: DEMO_PINCODES.zone,
              minOrderMinor: BigInt(charge.fromOrderValueMinor),
              chargeMinor: BigInt(charge.chargeMinor),
            })),
          },
        },
      });
      created += 1;
    }
    if (created > 0) log(`Demo delivery methods: ${String(created)} created.`);
  },
};
