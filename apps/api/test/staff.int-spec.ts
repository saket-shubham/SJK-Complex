import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuditPage, MfaSetupResponse, StaffListResponse, StaffMember } from '@app/contracts';
import { demoBusinessesSeeder } from '../src/modules/business/index.js';
import {
  AdminCommandRefused,
  DEMO_USERS,
  StaffService,
  demoUsersSeeder,
} from '../src/modules/identity/index.js';
import { loadConfig } from '../src/platform/config/app-config.js';
import { runSeeders } from '../src/platform/database/index.js';
import { totpCode, totpStep } from '../src/platform/security/totp.js';
import { TestBrowser, createUser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

describe('staff roles and the audit log', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let adminUser: TestUser;

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin, user: adminUser } = await signedIn(testApp, { roles: ['admin'] }));
  });

  afterAll(async () => {
    await testApp.close();
  });

  const setRoles = (
    browser: TestBrowser,
    userId: string,
    roles: string[],
    reason = 'Joined the team',
  ): Promise<Response> => browser.put(`/admin/users/${userId}/roles`, { roles, reason });

  const auditFor = (targetId: string) =>
    testApp.prisma.auditEvent.findMany({
      where: { targetId },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    });

  describe('changing roles', () => {
    it('gives and takes away roles, with a reason, and records each change', async () => {
      const user = await createUser(testApp);

      const granted = await setRoles(
        admin,
        user.id,
        ['staff_orders', 'staff_support'],
        'Covering the order desk',
      );
      expect(granted.status).toBe(200);
      expect(((await granted.json()) as StaffMember).roles).toEqual([
        'staff_orders',
        'staff_support',
      ]);

      const changed = await setRoles(admin, user.id, ['staff_support'], 'Order desk cover ended');
      expect(((await changed.json()) as StaffMember).roles).toEqual(['staff_support']);

      const rows = await testApp.prisma.userRole.findMany({ where: { userId: user.id } });
      expect(rows.map((row) => [row.role, row.grantedBy])).toEqual([
        ['staff_support', adminUser.id],
      ]);

      const audit = await auditFor(user.id);
      expect(audit.map((entry) => [entry.action, entry.actorId, entry.data])).toEqual([
        [
          'staff.roles_changed',
          adminUser.id,
          {
            before: [],
            after: ['staff_orders', 'staff_support'],
            reason: 'Covering the order desk',
          },
        ],
        [
          'staff.roles_changed',
          adminUser.id,
          {
            before: ['staff_orders', 'staff_support'],
            after: ['staff_support'],
            reason: 'Order desk cover ended',
          },
        ],
      ]);
      expect(audit[0]?.requestId).toBe(granted.headers.get('x-request-id'));
    });

    it('takes effect at once: the new member of staff needs no new sign-in', async () => {
      const { browser, user } = await signedIn(testApp);
      await expectProblem(await browser.get('/admin/businesses'), 403, 'FORBIDDEN');

      await setRoles(admin, user.id, ['staff_sales']);
      expect((await browser.get('/admin/businesses')).status).toBe(200);

      await setRoles(admin, user.id, [], 'Left the company');
      await expectProblem(await browser.get('/admin/businesses'), 403, 'FORBIDDEN');
    });

    it('lets nobody change their own roles, not even an administrator', async () => {
      const problem = await expectProblem(
        await setRoles(admin, adminUser.id, []),
        403,
        'FORBIDDEN',
      );
      expect(problem.detail).toContain('your own roles');

      await expectProblem(
        await setRoles(admin, adminUser.id, ['admin', 'staff_sales']),
        403,
        'FORBIDDEN',
      );
      expect(await testApp.prisma.userRole.count({ where: { userId: adminUser.id } })).toBe(1);
      expect(await auditFor(adminUser.id)).toEqual([]);
    });

    it('lets nobody but an administrator change roles', async () => {
      const target = await createUser(testApp);
      const { browser: customer, user: customerUser } = await signedIn(testApp);
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });

      await expectProblem(await setRoles(customer, target.id, ['admin']), 403, 'FORBIDDEN');
      await expectProblem(await setRoles(customer, customerUser.id, ['admin']), 403, 'FORBIDDEN');
      await expectProblem(await setRoles(sales, target.id, ['staff_sales']), 403, 'FORBIDDEN');
      await expectProblem(
        await setRoles(new TestBrowser(testApp.url), target.id, ['admin']),
        401,
        'UNAUTHENTICATED',
      );

      expect(
        await testApp.prisma.userRole.count({
          where: { userId: { in: [target.id, customerUser.id] } },
        }),
      ).toBe(0);
    });

    it('needs a reason, and refuses the reserved seller role and roles that do not exist', async () => {
      const user = await createUser(testApp);

      await expectProblem(
        await admin.put(`/admin/users/${user.id}/roles`, { roles: ['staff_sales'] }),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        await setRoles(admin, user.id, ['staff_sales'], 'no'),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(await setRoles(admin, user.id, ['seller']), 422, 'VALIDATION_FAILED');
      await expectProblem(await setRoles(admin, user.id, ['superuser']), 422, 'VALIDATION_FAILED');
      expect(await testApp.prisma.userRole.count({ where: { userId: user.id } })).toBe(0);
    });

    it('does not give a role to an account that has not confirmed its address', async () => {
      const user = await createUser(testApp, { verified: false });
      await expectProblem(await setRoles(admin, user.id, ['staff_sales']), 409, 'CONFLICT');
    });

    it('writes nothing to the log when nothing changed', async () => {
      const user = await createUser(testApp, { roles: ['staff_sales'] });

      expect((await setRoles(admin, user.id, ['staff_sales'])).status).toBe(200);
      expect(await auditFor(user.id)).toEqual([]);
    });

    it('answers "not found" for an account that does not exist', async () => {
      await expectProblem(
        await setRoles(admin, '0193a5b0-0000-7000-8000-000000000000', ['staff_sales']),
        404,
        'NOT_FOUND',
      );
    });

    it('lists the staff and finds one account by its address', async () => {
      const staff = await createUser(testApp, {
        roles: ['staff_inventory'],
        fullName: 'Stock Keeper',
      });
      const customer = await createUser(testApp, { fullName: 'Just A Customer' });

      // The list comes a page at a time, and this database is shared with earlier runs, so
      // it can be many pages long: read all of it.
      const everyone: StaffListResponse['items'] = [];
      let total: number;
      for (let number = 1; ; number += 1) {
        const page = (await (
          await admin.get(`/admin/users?pageSize=100&page=${number}`)
        ).json()) as StaffListResponse;
        expect(page).toMatchObject({ page: number, pageSize: 100 });
        total = page.total;
        everyone.push(...page.items);
        if (page.items.length < 100) break;
      }
      expect(everyone).toHaveLength(total);
      expect(new Set(everyone.map((item) => item.id)).size).toBe(total);
      expect(everyone.find((item) => item.id === staff.id)).toMatchObject({
        fullName: 'Stock Keeper',
        roles: ['staff_inventory'],
        mfaEnabled: false,
        suspended: false,
      });
      // Customers are not in the list of staff.
      expect(everyone.some((item) => item.id === customer.id)).toBe(false);

      // Without a page size it is 25 to a page, in the same order; a page past the end is
      // empty, and a page size that makes no sense is refused.
      const first = (await (await admin.get('/admin/users')).json()) as StaffListResponse;
      expect(first).toMatchObject({ page: 1, pageSize: 25, total });
      expect(first.items).toEqual(everyone.slice(0, 25));
      const beyond = (await (
        await admin.get(`/admin/users?page=${Math.ceil(total / 25) + 1}`)
      ).json()) as StaffListResponse;
      expect(beyond.items).toEqual([]);
      await expectProblem(await admin.get('/admin/users?pageSize=1000'), 422, 'VALIDATION_FAILED');

      const found = await admin.get(
        `/admin/users/lookup?email=${encodeURIComponent(customer.email.toUpperCase())}`,
      );
      expect(await found.json()).toMatchObject({ id: customer.id, roles: [] });
      await expectProblem(
        await admin.get('/admin/users/lookup?email=nobody.at.all@test.example'),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('resetting two-step sign-in', () => {
    it('switches it off, signs the person out everywhere, and is recorded', async () => {
      const { browser, user } = await signedIn(testApp, { roles: ['staff_orders'] });
      const setup = (await (await browser.post('/me/mfa/setup')).json()) as MfaSetupResponse;
      await browser.post('/me/mfa/confirm', { code: totpCode(setup.secret, totpStep(new Date())) });

      const response = await admin.post(`/admin/users/${user.id}/mfa/reset`, {
        reason: 'Lost their phone',
      });

      expect(response.status).toBe(200);
      await expectProblem(await browser.get('/me'), 401, 'SESSION_EXPIRED');
      const row = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row).toMatchObject({ mfaSecret: null, mfaEnabledAt: null });
      const audit = await auditFor(user.id);
      expect(audit.at(-1)).toMatchObject({
        action: 'staff.mfa_reset',
        actorId: adminUser.id,
        data: { reason: 'Lost their phone', sessionsEnded: 1 },
      });
    });

    it('cannot be done to oneself', async () => {
      await expectProblem(
        await admin.post(`/admin/users/${adminUser.id}/mfa/reset`, {
          reason: 'Locking myself out',
        }),
        403,
        'FORBIDDEN',
      );
    });
  });

  describe('the audit log', () => {
    it('can be read by administrators only, newest first, with who did what', async () => {
      const user = await createUser(testApp);
      await setRoles(admin, user.id, ['staff_catalogue'], 'Catalogue project');
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });

      await expectProblem(await sales.get('/admin/audit'), 403, 'FORBIDDEN');

      const response = await admin.get('/admin/audit?action=staff.roles_changed&pageSize=5');
      const page = (await response.json()) as AuditPage;

      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(page.items[0]).toMatchObject({
        action: 'staff.roles_changed',
        actor: { id: adminUser.id, label: adminUser.email },
        targetType: 'user',
        targetId: user.id,
        data: { before: [], after: ['staff_catalogue'], reason: 'Catalogue project' },
      });
      expect(page.items.every((item) => item.action === 'staff.roles_changed')).toBe(true);
      const times = page.items.map((item) => item.occurredAt);
      expect(times).toEqual([...times].sort().reverse());
      expect(page.total).toBeGreaterThanOrEqual(page.items.length);
    });

    it('has no endpoint that changes or removes an entry', async () => {
      const user = await createUser(testApp);
      await setRoles(admin, user.id, ['staff_catalogue']);
      const [entry] = await auditFor(user.id);

      for (const method of ['PUT', 'PATCH', 'DELETE', 'POST']) {
        const response = await admin.request(method, `/admin/audit/${entry?.id}`, {
          body: { action: 'x.y' },
        });
        expect(response.status, method).toBe(404);
      }
      expect((await admin.request('DELETE', '/admin/audit')).status).toBe(404);
    });

    it('cannot be changed in the database either: the table refuses update, delete and truncate', async () => {
      const user = await createUser(testApp);
      await setRoles(admin, user.id, ['staff_catalogue']);
      const [entry] = await auditFor(user.id);
      const id = entry?.id ?? '';

      await expect(
        testApp.prisma.auditEvent.update({
          where: { id },
          data: { action: 'staff.nothing_happened' },
        }),
      ).rejects.toThrow(/append-only/);
      await expect(testApp.prisma.auditEvent.delete({ where: { id } })).rejects.toThrow(
        /append-only/,
      );
      await expect(
        testApp.prisma.auditEvent.deleteMany({ where: { targetId: user.id } }),
      ).rejects.toThrow(/append-only/);
      await expect(testApp.prisma.$executeRaw`TRUNCATE "audit_events"`).rejects.toThrow(
        /append-only/,
      );

      expect(await auditFor(user.id)).toHaveLength(1);
    });

    it('is written in the same transaction as the change: no change, no entry', async () => {
      const user = await createUser(testApp);
      const before = await testApp.prisma.auditEvent.count();

      // The reserved role is refused by the database, after the audit row was written.
      await expect(
        testApp.prisma.$transaction(async (transaction) => {
          await transaction.auditEvent.create({
            data: { action: 'staff.roles_changed', targetType: 'user', targetId: user.id },
          });
          await transaction.userRole.create({ data: { userId: user.id, role: 'seller' } });
        }),
      ).rejects.toThrow();

      expect(await auditFor(user.id)).toEqual([]);
      expect(await testApp.prisma.auditEvent.count()).toBe(before);
    });
  });

  describe('rules the database enforces by itself', () => {
    it('never stores the seller role', async () => {
      const user = await createUser(testApp);
      await expect(
        testApp.prisma.userRole.create({ data: { userId: user.id, role: 'seller' } }),
      ).rejects.toThrow(/user_roles_seller_reserved_check/);
    });

    it('never stores a role someone gave themselves', async () => {
      const user = await createUser(testApp);
      await expect(
        testApp.prisma.userRole.create({
          data: { userId: user.id, role: 'admin', grantedBy: user.id },
        }),
      ).rejects.toThrow(/user_roles_not_self_granted_check/);
    });

    it('stores an email address in lower case only, and once only', async () => {
      const user = await createUser(testApp);
      const row = { fullName: 'Second Spelling', passwordHash: 'x' };

      await expect(
        testApp.prisma.user.create({ data: { ...row, email: user.email.toUpperCase() } }),
      ).rejects.toThrow(/users_email_lowercase_check/);
      await expect(
        testApp.prisma.user.create({ data: { ...row, email: user.email } }),
      ).rejects.toThrow(/Unique constraint/);
    });

    it('allows one active membership per person and one owner per business', async () => {
      const first = await createUser(testApp);
      const second = await createUser(testApp);
      const business = (name: string) =>
        testApp.prisma.business.create({
          data: { legalName: name, businessType: 'other', contactPhone: '+919876543210' },
        });
      const [one, two] = [
        await business('Constraint Test One'),
        await business('Constraint Test Two'),
      ];
      await testApp.prisma.membership.create({
        data: { businessId: one.id, userId: first.id, role: 'owner' },
      });

      await expect(
        testApp.prisma.membership.create({
          data: { businessId: two.id, userId: first.id, role: 'buyer' },
        }),
      ).rejects.toThrow(/Unique constraint/);
      await expect(
        testApp.prisma.membership.create({
          data: { businessId: one.id, userId: second.id, role: 'owner' },
        }),
      ).rejects.toThrow(/Unique constraint/);
    });

    it('does not let a business be approved without a recorded decision', async () => {
      await expect(
        testApp.prisma.business.create({
          data: {
            legalName: 'Skipped The Review',
            businessType: 'other',
            contactPhone: '+919876543210',
            status: 'approved',
          },
        }),
      ).rejects.toThrow(/businesses_review_check/);
    });

    it('gives an address exactly one owner and a well-formed PIN code', async () => {
      const user = await createUser(testApp);
      const address = {
        fullName: 'Asha Rao',
        phone: '+919876543210',
        line1: '14 MG Road',
        city: 'Bengaluru',
        state: 'KA',
        pinCode: '560001',
      };

      await expect(testApp.prisma.address.create({ data: address })).rejects.toThrow(
        /addresses_one_owner_check/,
      );
      await expect(
        testApp.prisma.address.create({ data: { ...address, userId: user.id, pinCode: '012345' } }),
      ).rejects.toThrow(/addresses_pin_code_format_check/);
      await expect(
        testApp.prisma.address.create({ data: { ...address, userId: user.id, country: 'US' } }),
      ).rejects.toThrow(/addresses_country_check/);
    });

    it("removes a person's sessions, links and addresses with the account", async () => {
      const { browser, user } = await signedIn(testApp);
      await browser.post('/me/addresses', {
        fullName: 'Asha Rao',
        phone: '9876543210',
        line1: '14 MG Road',
        city: 'Bengaluru',
        state: 'KA',
        pinCode: '560001',
      });

      await testApp.prisma.user.delete({ where: { id: user.id } });

      expect(await testApp.prisma.session.count({ where: { userId: user.id } })).toBe(0);
      expect(await testApp.prisma.address.count({ where: { userId: user.id } })).toBe(0);
    });
  });
});

describe('the first administrator and the demo accounts', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp.close();
  });

  it('refuses to make an administrator from the command line once one exists', async () => {
    await createUser(testApp, { roles: ['admin'] });
    const user = await createUser(testApp);

    const refusal = testApp.app.get(StaffService).bootstrapAdmin(user.email);
    await expect(refusal).rejects.toThrow(/An administrator already exists/);
    // The command prints a refusal by itself, and a fault with its trace: this is a refusal.
    await expect(refusal).rejects.toBeInstanceOf(AdminCommandRefused);
    expect(await testApp.prisma.userRole.count({ where: { userId: user.id } })).toBe(0);
  });

  describe('seeding', () => {
    const DEMO_PASSWORD = 'integration-demo-password';
    const seed = (env: Record<string, string>) =>
      runSeeders([demoUsersSeeder, demoBusinessesSeeder], {
        prisma: testApp.prisma,
        config: loadConfig({ ...process.env, ...env }),
        log: () => undefined,
      });

    // The browser tests use this database too and leave their own accounts at the same
    // domain, so only the demo accounts are looked at.
    const DEMO_ACCOUNTS = { email: { startsWith: 'demo.', endsWith: '@shop.example' } };

    it('creates the demo accounts, labelled as demo, and is safe to run twice', async () => {
      expect(await seed({ DEMO_USER_PASSWORD: DEMO_PASSWORD })).toEqual([
        'demo accounts',
        'demo businesses',
      ]);
      const first = await testApp.prisma.user.findMany({
        where: DEMO_ACCOUNTS,
        select: { id: true, email: true, fullName: true, roles: { select: { role: true } } },
        orderBy: { email: 'asc' },
      });
      await seed({ DEMO_USER_PASSWORD: DEMO_PASSWORD });
      const second = await testApp.prisma.user.findMany({
        where: DEMO_ACCOUNTS,
        select: { id: true, email: true, fullName: true, roles: { select: { role: true } } },
        orderBy: { email: 'asc' },
      });

      expect(second).toEqual(first);
      expect(first.map((user) => user.email)).toEqual(
        Object.values(DEMO_USERS)
          .map((user) => user.email)
          .sort(),
      );
      for (const user of first) expect(user.fullName).toMatch(/^Demo /);
      expect(
        await testApp.prisma.business.count({ where: { legalName: { endsWith: '(demo)' } } }),
      ).toBe(2);

      const browser = new TestBrowser(testApp.url);
      const session = await browser.signIn(DEMO_USERS.admin.email, DEMO_PASSWORD);
      expect(session.user?.roles).toEqual(['admin']);
    });

    it('gives the verified demo business its entitlement and the waiting one none', async () => {
      await seed({ DEMO_USER_PASSWORD: DEMO_PASSWORD });

      const verified = new TestBrowser(testApp.url);
      await verified.signIn(DEMO_USERS.businessOwner.email, DEMO_PASSWORD);
      expect(await (await verified.get('/me/business')).json()).toMatchObject({
        pricingAudience: 'business',
      });

      const waiting = new TestBrowser(testApp.url);
      await waiting.signIn(DEMO_USERS.applicant.email, DEMO_PASSWORD);
      expect(await (await waiting.get('/me/business')).json()).toMatchObject({
        business: { status: 'submitted' },
        pricingAudience: 'all',
      });
    });

    it('creates nothing without a password to give them', async () => {
      const messages: string[] = [];
      const config = loadConfig({ ...process.env, DEMO_USER_PASSWORD: '' });
      const before = await testApp.prisma.user.count();

      await demoUsersSeeder.run({
        prisma: testApp.prisma,
        config,
        log: (message) => messages.push(message),
      });

      expect(messages).toEqual(['DEMO_USER_PASSWORD is not set: demo accounts were not created.']);
      expect(await testApp.prisma.user.count()).toBe(before);
    });

    it('never runs demo seeders in staging or production', async () => {
      const deployed = {
        NODE_ENV: 'production',
        CORS_ALLOWED_ORIGINS: 'https://shop.test.example',
        PUBLIC_ORIGIN: 'https://shop.test.example',
        APP_SECRET: 'integration-test-only-secret-0123456789-abcdefgh',
        STAFF_MFA_REQUIRED: 'true',
        LOG_PRETTY: 'false',
        DEMO_USER_PASSWORD: '',
        // A deployed site has no payment simulator: production refuses to start with it.
        PAYMENT_PROVIDER: 'none',
      };

      expect(await seed({ ...deployed, APP_ENV: 'staging' })).toEqual([]);
      expect(await seed({ ...deployed, APP_ENV: 'production', OPENAPI_ENABLED: 'false' })).toEqual(
        [],
      );
    });
  });
});
