import type { StaffRole } from '@app/contracts';
import type { Seeder } from '../../platform/database/index.js';
import { hashPassword } from '../../platform/security/password.js';

/**
 * Accounts for trying the site out. They exist only where APP_ENV is `local` or `test`, all
 * share the password in DEMO_USER_PASSWORD, and every name says "Demo". The addresses end in
 * `.example`, a domain reserved for examples: no mail sent to them can reach anyone.
 */
export const DEMO_USERS = {
  customer: { email: 'demo.customer@shop.example', fullName: 'Demo Customer', roles: [] },
  businessOwner: {
    email: 'demo.business@shop.example',
    fullName: 'Demo Business Buyer',
    roles: [],
  },
  applicant: { email: 'demo.applicant@shop.example', fullName: 'Demo Applicant', roles: [] },
  sales: { email: 'demo.sales@shop.example', fullName: 'Demo Sales Staff', roles: ['staff_sales'] },
  catalogue: {
    email: 'demo.catalogue@shop.example',
    fullName: 'Demo Catalogue Staff',
    roles: ['staff_catalogue'],
  },
  inventory: {
    email: 'demo.inventory@shop.example',
    fullName: 'Demo Inventory Staff',
    roles: ['staff_inventory'],
  },
  orders: {
    email: 'demo.orders@shop.example',
    fullName: 'Demo Order Staff',
    roles: ['staff_orders'],
  },
  support: {
    email: 'demo.support@shop.example',
    fullName: 'Demo Support Staff',
    roles: ['staff_support'],
  },
  admin: { email: 'demo.admin@shop.example', fullName: 'Demo Administrator', roles: ['admin'] },
} as const satisfies Record<
  string,
  { email: string; fullName: string; roles: readonly StaffRole[] }
>;

export const demoUsersSeeder: Seeder = {
  name: 'demo accounts',
  kind: 'demo',
  async run({ prisma, config, log }) {
    const password = config.auth.demoUserPassword;
    if (password === undefined) {
      log('DEMO_USER_PASSWORD is not set: demo accounts were not created.');
      return;
    }
    const passwordHash = await hashPassword(password);
    const now = new Date();

    for (const demo of Object.values(DEMO_USERS)) {
      // Running the seed again puts a demo account back into a known state: its password,
      // an unlocked sign-in and no two-step sign-in.
      const known = {
        fullName: demo.fullName,
        passwordHash,
        status: 'active' as const,
        failedLoginCount: 0,
        lockedUntil: null,
        mfaSecret: null,
        mfaEnabledAt: null,
        mfaLastStep: null,
      };
      await prisma.$transaction(async (transaction) => {
        const user = await transaction.user.upsert({
          where: { email: demo.email },
          create: { email: demo.email, emailVerifiedAt: now, ...known },
          update: known,
          select: { id: true, emailVerifiedAt: true },
        });
        if (user.emailVerifiedAt === null) {
          await transaction.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } });
        }
        for (const role of demo.roles) {
          const held = await transaction.userRole.count({ where: { userId: user.id, role } });
          if (held > 0) continue;
          await transaction.userRole.create({ data: { userId: user.id, role, grantedBy: null } });
          await transaction.auditEvent.create({
            data: {
              actorId: null,
              action: 'staff.roles_changed',
              targetType: 'user',
              targetId: user.id,
              data: { before: [], after: [role], reason: 'Demo account created by the seed' },
            },
          });
        }
      });
    }
  },
};
