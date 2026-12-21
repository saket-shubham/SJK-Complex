import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Account, Address, AddressListResponse } from '@app/contracts';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

const HOME = {
  label: 'Home',
  fullName: 'Asha Rao',
  phone: '98765 43210',
  line1: '14 MG Road',
  line2: 'Flat 3B',
  city: 'Bengaluru',
  state: 'KA',
  pinCode: '560001',
};

describe("a customer's own account", () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp.close();
  });

  async function addAddress(
    browser: TestBrowser,
    overrides: Record<string, unknown> = {},
  ): Promise<Address> {
    const response = await browser.post('/me/addresses', { ...HOME, ...overrides });
    expect(response.status).toBe(201);
    return (await response.json()) as Address;
  }

  const listAddresses = async (browser: TestBrowser): Promise<Address[]> =>
    ((await (await browser.get('/me/addresses')).json()) as AddressListResponse).items;

  describe('profile', () => {
    it('shows the caller their own details and nothing that should stay on the server', async () => {
      const { browser, user } = await signedIn(testApp, { fullName: 'Asha Rao' });

      const response = await browser.get('/me');
      const account = (await response.json()) as Account;

      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(account).toMatchObject({
        id: user.id,
        email: user.email,
        fullName: 'Asha Rao',
        phone: null,
        roles: [],
        isStaff: false,
        mfaEnabled: false,
      });
      expect(Object.keys(account).sort()).toEqual(
        [
          'createdAt',
          'email',
          'fullName',
          'id',
          'isStaff',
          'mfaEnabled',
          'mfaEnrolmentRequired',
          'phone',
          'roles',
        ].sort(),
      );
    });

    it('changes the name and phone number, and only those', async () => {
      const { browser, user } = await signedIn(testApp);

      const response = await browser.patch('/me', {
        fullName: '  Asha R. Rao ',
        phone: '098765 43210',
        email: 'someone.else@test.example',
        emailVerifiedAt: null,
        status: 'suspended',
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        fullName: 'Asha R. Rao',
        phone: '+919876543210',
        email: user.email,
      });
      const row = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row).toMatchObject({ email: user.email, status: 'active' });
      expect(row.emailVerifiedAt).not.toBeNull();
    });

    it('removes the phone number when asked', async () => {
      const { browser } = await signedIn(testApp);
      await browser.patch('/me', { fullName: 'Asha Rao', phone: '9876543210' });

      const response = await browser.patch('/me', { fullName: 'Asha Rao', phone: null });
      expect(((await response.json()) as Account).phone).toBeNull();
    });

    it('says which field is wrong', async () => {
      const { browser } = await signedIn(testApp);

      const problem = await expectProblem(
        await browser.patch('/me', { fullName: 'A', phone: '12345' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors?.map((error) => error.path).sort()).toEqual(['fullName', 'phone']);
    });
  });

  describe('changing the password', () => {
    it('needs the current password', async () => {
      const { browser, user } = await signedIn(testApp);

      const problem = await expectProblem(
        await browser.post('/me/password', {
          currentPassword: 'not-the-password',
          newPassword: 'a-brand-new-password',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors).toEqual([
        {
          path: 'currentPassword',
          code: 'INCORRECT',
          message: 'This is not your current password',
        },
      ]);
      await new TestBrowser(testApp.url).signIn(user.email, user.password);
    });

    it('signs every other browser out, keeps this one, and is recorded', async () => {
      const { browser, user } = await signedIn(testApp);
      const other = new TestBrowser(testApp.url);
      await other.signIn(user.email, user.password);

      const response = await browser.post('/me/password', {
        currentPassword: user.password,
        newPassword: 'a-brand-new-password',
      });

      expect(response.status).toBe(200);
      expect((await browser.get('/me')).status).toBe(200);
      await expectProblem(await other.get('/me'), 401, 'SESSION_EXPIRED');
      await new TestBrowser(testApp.url).signIn(user.email, 'a-brand-new-password');
      await expectProblem(
        await new TestBrowser(testApp.url).post('/auth/session', {
          email: user.email,
          password: user.password,
        }),
        401,
        'INVALID_CREDENTIALS',
      );

      const audit = await testApp.prisma.auditEvent.findMany({ where: { targetId: user.id } });
      expect(audit.map((entry) => [entry.action, entry.actorId])).toEqual([
        ['account.password_changed', user.id],
      ]);
      // The log records that it happened, never the password.
      expect(JSON.stringify(audit)).not.toContain('a-brand-new-password');
    });

    it('rejects a new password that is too short', async () => {
      const { browser, user } = await signedIn(testApp);
      await expectProblem(
        await browser.post('/me/password', {
          currentPassword: user.password,
          newPassword: 'short',
        }),
        422,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('addresses', () => {
    it('starts empty', async () => {
      const { browser } = await signedIn(testApp);
      expect(await listAddresses(browser)).toEqual([]);
    });

    it('saves an address and makes the first one the default for both uses', async () => {
      const { browser } = await signedIn(testApp);

      const address = await addAddress(browser);

      expect(address).toMatchObject({
        label: 'Home',
        fullName: 'Asha Rao',
        phone: '+919876543210',
        line1: '14 MG Road',
        line2: 'Flat 3B',
        landmark: null,
        city: 'Bengaluru',
        state: 'KA',
        pinCode: '560001',
        country: 'IN',
        isDefaultShipping: true,
        isDefaultBilling: true,
      });
      expect(await listAddresses(browser)).toEqual([address]);
    });

    it('moves the default mark when another address is given it', async () => {
      const { browser } = await signedIn(testApp);
      const home = await addAddress(browser);
      const office = await addAddress(browser, { label: 'Office', isDefaultShipping: true });

      const addresses = await listAddresses(browser);
      const byId = new Map(addresses.map((address) => [address.id, address]));

      expect(byId.get(office.id)).toMatchObject({
        isDefaultShipping: true,
        isDefaultBilling: false,
      });
      expect(byId.get(home.id)).toMatchObject({ isDefaultShipping: false, isDefaultBilling: true });
      // The default delivery address is listed first.
      expect(addresses[0]?.id).toBe(office.id);
    });

    it('replaces an address', async () => {
      const { browser } = await signedIn(testApp);
      const home = await addAddress(browser);

      const response = await browser.put(`/me/addresses/${home.id}`, {
        ...HOME,
        line1: '22 Residency Road',
        line2: '',
        pinCode: '560025',
        isDefaultShipping: true,
        isDefaultBilling: true,
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        id: home.id,
        line1: '22 Residency Road',
        line2: null,
        pinCode: '560025',
      });
    });

    it('removes an address', async () => {
      const { browser } = await signedIn(testApp);
      const home = await addAddress(browser);

      expect((await browser.delete(`/me/addresses/${home.id}`)).status).toBe(200);
      expect(await listAddresses(browser)).toEqual([]);
      await expectProblem(await browser.delete(`/me/addresses/${home.id}`), 404, 'NOT_FOUND');
    });

    it('validates the address and says which fields are wrong', async () => {
      const { browser } = await signedIn(testApp);

      const problem = await expectProblem(
        await browser.post('/me/addresses', {
          ...HOME,
          pinCode: '012345',
          state: 'XX',
          phone: '123',
          city: '',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors?.map((error) => error.path).sort()).toEqual([
        'city',
        'phone',
        'pinCode',
        'state',
      ]);
    });

    it('rejects an id that is not an id as a validation error, not a server error', async () => {
      const { browser } = await signedIn(testApp);
      await expectProblem(
        await browser.get("/me/addresses/1' OR '1'='1"),
        422,
        'VALIDATION_FAILED',
      );
    });

    it('keeps at most twenty', async () => {
      const { browser, user } = await signedIn(testApp);
      await testApp.prisma.address.createMany({
        data: Array.from({ length: 20 }, (_, index) => ({
          userId: user.id,
          fullName: 'Asha Rao',
          phone: '+919876543210',
          line1: `${index + 1} MG Road`,
          city: 'Bengaluru',
          state: 'KA',
          pinCode: '560001',
        })),
      });

      await expectProblem(await browser.post('/me/addresses', HOME), 409, 'CONFLICT');
    });
  });

  describe("one customer and another customer's data", () => {
    it('cannot read, change or remove an address that is not theirs, and cannot tell that it exists', async () => {
      const { browser: owner } = await signedIn(testApp);
      const { browser: other } = await signedIn(testApp);
      const address = await addAddress(owner);
      const missing = '0193a5b0-0000-7000-8000-000000000000';

      const attempts = [
        await other.get(`/me/addresses/${address.id}`),
        await other.put(`/me/addresses/${address.id}`, { ...HOME, line1: 'Taken Over' }),
        await other.delete(`/me/addresses/${address.id}`),
      ];
      const nonexistent = await expectProblem(
        await other.get(`/me/addresses/${missing}`),
        404,
        'NOT_FOUND',
      );
      for (const response of attempts) {
        const problem = await expectProblem(response, 404, 'NOT_FOUND');
        // Exactly the answer given for an address that does not exist at all.
        expect(problem.detail).toBe(nonexistent.detail);
      }

      expect(await listAddresses(other)).toEqual([]);
      expect(await listAddresses(owner)).toEqual([address]);
    });

    it("cannot move another customer's default mark by setting their own", async () => {
      const { browser: owner } = await signedIn(testApp);
      const { browser: other } = await signedIn(testApp);
      const ownersAddress = await addAddress(owner);

      await addAddress(other, { isDefaultShipping: true, isDefaultBilling: true });

      expect((await listAddresses(owner))[0]).toMatchObject({
        id: ownersAddress.id,
        isDefaultShipping: true,
        isDefaultBilling: true,
      });
    });

    it('cannot save an address into another account by naming it in the request', async () => {
      const { browser: owner, user: ownerUser } = await signedIn(testApp);
      const { browser: other, user: otherUser } = await signedIn(testApp);

      const response = await other.post('/me/addresses', {
        ...HOME,
        userId: ownerUser.id,
        user_id: ownerUser.id,
      });

      expect(response.status).toBe(201);
      expect(await listAddresses(owner)).toEqual([]);
      expect(await testApp.prisma.address.count({ where: { userId: otherUser.id } })).toBe(1);
    });

    it('sees only their own profile, whoever else exists', async () => {
      const { user: first } = await signedIn(testApp, { fullName: 'First Person' });
      const { browser: second } = await signedIn(testApp, { fullName: 'Second Person' });

      const account = (await (await second.get('/me')).json()) as Account;
      expect(account.fullName).toBe('Second Person');
      expect(JSON.stringify(account)).not.toContain(first.email);
      // There is no address at which one account can ask for another.
      expect((await second.get(`/me/${first.id}`)).status).toBe(404);
      expect((await second.get(`/users/${first.id}`)).status).toBe(404);
    });
  });
});
