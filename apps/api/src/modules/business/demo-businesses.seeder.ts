import type { Seeder } from '../../platform/database/index.js';
import { DEMO_USERS } from '../identity/index.js';

/**
 * Two made-up companies for the demo accounts: one that staff have approved and one that is
 * waiting. Neither has a GSTIN, so no real tax number is ever written here.
 */
const DEMO_BUSINESSES = [
  {
    ownerEmail: DEMO_USERS.businessOwner.email,
    legalName: 'Demo Fit-Out Contractors (demo)',
    businessType: 'partnership',
    contactPhone: '+919000000001',
    status: 'approved',
  },
  {
    ownerEmail: DEMO_USERS.applicant.email,
    legalName: 'Demo Hardware Traders (demo)',
    businessType: 'proprietorship',
    contactPhone: '+919000000002',
    status: 'submitted',
  },
] as const;

export const demoBusinessesSeeder: Seeder = {
  name: 'demo businesses',
  kind: 'demo',
  async run({ prisma, log }) {
    for (const demo of DEMO_BUSINESSES) {
      const owner = await prisma.user.findUnique({
        where: { email: demo.ownerEmail },
        select: { id: true },
      });
      if (owner === null) {
        log(`Demo account ${demo.ownerEmail} does not exist: its business was not created.`);
        continue;
      }
      const member = await prisma.membership.count({
        where: { userId: owner.id, status: 'active' },
      });
      if (member > 0) continue;

      const now = new Date();
      await prisma.$transaction(async (transaction) => {
        const business = await transaction.business.create({
          data: {
            legalName: demo.legalName,
            businessType: demo.businessType,
            contactPhone: demo.contactPhone,
            status: demo.status,
            ...(demo.status === 'approved'
              ? { reviewedAt: now, reviewNote: 'Demo business created by the seed.' }
              : {}),
          },
          select: { id: true },
        });
        await transaction.membership.create({
          data: { businessId: business.id, userId: owner.id, role: 'owner' },
        });
        await transaction.auditEvent.create({
          data: {
            actorId: null,
            action: demo.status === 'approved' ? 'business.approved' : 'business.submitted',
            targetType: 'business',
            targetId: business.id,
            data: { via: 'demo seed' },
          },
        });
      });
    }
  },
};
