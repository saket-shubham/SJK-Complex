import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MfaSetupResponse, SessionResponse } from '@app/contracts';
import { totpCode, totpStep } from '../src/platform/security/totp.js';
import {
  TEST_PASSWORD,
  TestBrowser,
  createUser,
  expectProblem,
  linkTokenFrom,
  signedIn,
  uniqueEmail,
} from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('registration, sign-in and recovery', () => {
  let testApp: TestApp;
  const browser = (): TestBrowser => new TestBrowser(testApp.url);

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await testApp.prisma.outboxEvent.deleteMany();
    testApp.mailbox.length = 0;
  });

  afterAll(async () => {
    await testApp.close();
  });

  /** Registers an address and returns the secret from the confirmation email. */
  async function register(email: string, password = TEST_PASSWORD): Promise<string> {
    const response = await browser().post('/auth/register', {
      fullName: 'Asha Rao',
      email,
      password,
    });
    expect(response.status).toBe(202);
    await testApp.deliverOutbox();
    return linkTokenFrom(testApp, email);
  }

  describe('registration and email confirmation', () => {
    it('creates an unconfirmed account and emails a link to confirm it', async () => {
      const email = uniqueEmail('register');
      const response = await browser().post('/auth/register', {
        fullName: '  Asha Rao ',
        email: email.toUpperCase(),
        password: TEST_PASSWORD,
      });

      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ status: 'accepted' });

      const user = await testApp.prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user.fullName).toBe('Asha Rao');
      expect(user.emailVerifiedAt).toBeNull();
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.passwordHash).not.toContain(TEST_PASSWORD);

      // Nothing is sent by the request itself: the email waits in the outbox for the worker.
      expect(testApp.mailbox).toEqual([]);
      await testApp.deliverOutbox();
      expect(testApp.mailbox).toHaveLength(1);
      expect(testApp.mailbox[0]?.to).toBe(email);
      expect(testApp.mailbox[0]?.text).toContain(
        `${testApp.config.http.publicOrigin}/verify-email?token=`,
      );
    });

    it('stores the link so that the stored form cannot be used', async () => {
      const email = uniqueEmail('register');
      const secret = await register(email);

      const token = await testApp.prisma.authToken.findFirstOrThrow({ where: { user: { email } } });
      expect(token.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(token.tokenHash).not.toBe(secret);
      expect(token.sentAt).not.toBeNull();
      // And the outbox holds an identifier, not the secret or the address.
      const events = await testApp.prisma.outboxEvent.findMany();
      expect(JSON.stringify(events.map((event) => event.payload))).not.toContain(secret);
      expect(JSON.stringify(events.map((event) => event.payload))).not.toContain(email);
    });

    it('refuses sign-in until the address is confirmed, then allows it', async () => {
      const email = uniqueEmail('register');
      const secret = await register(email);
      const visitor = browser();

      await expectProblem(
        await visitor.post('/auth/session', { email, password: TEST_PASSWORD }),
        403,
        'EMAIL_NOT_VERIFIED',
      );

      const confirmed = await visitor.post('/auth/verify-email', { token: secret });
      expect(confirmed.status).toBe(200);

      const session = await visitor.signIn(email, TEST_PASSWORD);
      expect(session.user?.email).toBe(email);
    });

    it('accepts a confirmation link once only', async () => {
      const email = uniqueEmail('register');
      const secret = await register(email);

      expect((await browser().post('/auth/verify-email', { token: secret })).status).toBe(200);
      await expectProblem(
        await browser().post('/auth/verify-email', { token: secret }),
        410,
        'LINK_EXPIRED',
      );
    });

    it('lets exactly one of two simultaneous uses of a link succeed', async () => {
      const email = uniqueEmail('register');
      const secret = await register(email);

      const responses = await Promise.all(
        [browser(), browser(), browser()].map((visitor) =>
          visitor.post('/auth/verify-email', { token: secret }),
        ),
      );
      expect(responses.map((response) => response.status).sort()).toEqual([200, 410, 410]);
    });

    it('refuses an expired link and a link that was never issued, with one answer', async () => {
      const email = uniqueEmail('register');
      const secret = await register(email);
      await testApp.prisma.authToken.updateMany({
        where: { user: { email } },
        data: {
          createdAt: new Date(Date.now() - 25 * HOUR),
          expiresAt: new Date(Date.now() - HOUR),
        },
      });

      const expired = await expectProblem(
        await browser().post('/auth/verify-email', { token: secret }),
        410,
        'LINK_EXPIRED',
      );
      const invented = await expectProblem(
        await browser().post('/auth/verify-email', { token: 'A'.repeat(43) }),
        410,
        'LINK_EXPIRED',
      );
      expect(expired.detail).toBe(invented.detail);
    });

    it('does not accept a password link as a confirmation link', async () => {
      const user = await createUser(testApp, { verified: false });
      await browser().post('/auth/password/forgot', { email: user.email });
      await testApp.deliverOutbox();
      const resetSecret = linkTokenFrom(testApp, user.email);

      await expectProblem(
        await browser().post('/auth/verify-email', { token: resetSecret }),
        410,
        'LINK_EXPIRED',
      );
    });

    it('answers the same for an address that already has an account, and changes nothing about it', async () => {
      const existing = await createUser(testApp, { fullName: 'Real Owner' });
      const before = await testApp.prisma.user.findUniqueOrThrow({ where: { id: existing.id } });

      const response = await browser().post('/auth/register', {
        fullName: 'Someone Else',
        email: existing.email,
        password: 'a-different-password',
      });

      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ status: 'accepted' });
      const after = await testApp.prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
      expect(after.fullName).toBe('Real Owner');
      expect(after.passwordHash).toBe(before.passwordHash);

      // The owner is told, by email, and the email carries no link that could confirm anything.
      await testApp.deliverOutbox();
      expect(testApp.mailbox).toHaveLength(1);
      expect(testApp.mailbox[0]?.subject).toContain('already have');
      expect(testApp.mailbox[0]?.text).not.toContain('token=');
    });

    it('sends the link again for an unconfirmed address, and the older link stops working', async () => {
      const email = uniqueEmail('register');
      const first = await register(email);
      // Make the first link old enough that asking again is not treated as a repeat click.
      await testApp.prisma.authToken.updateMany({
        where: { user: { email } },
        data: { createdAt: new Date(Date.now() - 2 * MINUTE) },
      });

      const response = await browser().post('/auth/resend-verification', { email });
      expect(response.status).toBe(202);
      await testApp.deliverOutbox();
      const second = linkTokenFrom(testApp, email);

      expect(second).not.toBe(first);
      await expectProblem(
        await browser().post('/auth/verify-email', { token: first }),
        410,
        'LINK_EXPIRED',
      );
      expect((await browser().post('/auth/verify-email', { token: second })).status).toBe(200);
    });

    it('does not send a second email when asked twice within a minute', async () => {
      const email = uniqueEmail('register');
      await register(email);
      testApp.mailbox.length = 0;

      await browser().post('/auth/resend-verification', { email });
      await browser().post('/auth/register', {
        fullName: 'Asha Rao',
        email,
        password: TEST_PASSWORD,
      });
      await testApp.deliverOutbox();

      expect(testApp.mailbox).toEqual([]);
    });

    it('answers "accepted" and sends nothing for an address with no account', async () => {
      const response = await browser().post('/auth/resend-verification', {
        email: uniqueEmail('nobody'),
      });
      expect(response.status).toBe(202);
      await testApp.deliverOutbox();
      expect(testApp.mailbox).toEqual([]);
    });

    it('validates the form and says which field is wrong', async () => {
      const response = await browser().post('/auth/register', {
        fullName: '',
        email: 'not-an-address',
        password: 'short',
      });

      const problem = await expectProblem(response, 422, 'VALIDATION_FAILED');
      expect(problem.errors?.map((error) => error.path).sort()).toEqual([
        'email',
        'fullName',
        'password',
      ]);
    });

    it('sends each email once, however often the worker delivers the event', async () => {
      const email = uniqueEmail('register');
      await register(email);
      expect(testApp.mailbox).toHaveLength(1);

      // The outbox delivers at least once: put the finished event back and deliver again.
      await testApp.prisma.$executeRaw`
        UPDATE outbox_events SET state = 'pending', processed_at = NULL, next_attempt_at = now()`;
      await testApp.deliverOutbox();

      expect(testApp.mailbox).toHaveLength(1);
    });
  });

  describe('sign-in', () => {
    it('signs in with the right password and sets an HttpOnly, SameSite cookie', async () => {
      const user = await createUser(testApp);
      const visitor = browser();

      const response = await visitor.post('/auth/session', {
        email: user.email,
        password: user.password,
      });

      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      const cookie = response.headers.getSetCookie().find((line) => line.startsWith('session='));
      expect(cookie).toMatch(
        /^session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+$/,
      );

      const body = (await response.json()) as SessionResponse;
      expect(body).toMatchObject({
        authenticated: true,
        mfaPending: false,
        user: { id: user.id, email: user.email, roles: [], isStaff: false },
      });
      // Nothing secret comes back in the body.
      expect(JSON.stringify(body)).not.toMatch(/password|hash|secret/i);
    });

    it('stores only a hash of the session token', async () => {
      const { browser: visitor, user } = await signedIn(testApp);
      const token = visitor.cookies.get('session') ?? '';

      const sessions = await testApp.prisma.session.findMany({ where: { userId: user.id } });
      expect(sessions).toHaveLength(1);
      expect(sessions[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(sessions[0]?.tokenHash).not.toBe(token);
      expect(JSON.stringify(sessions)).not.toContain(token);
    });

    it('gives a wrong password and an unknown address exactly the same answer', async () => {
      const user = await createUser(testApp);

      const wrongPassword = await expectProblem(
        await browser().post('/auth/session', { email: user.email, password: 'not-the-password' }),
        401,
        'INVALID_CREDENTIALS',
      );
      const unknownAddress = await expectProblem(
        await browser().post('/auth/session', {
          email: uniqueEmail('nobody'),
          password: 'not-the-password',
        }),
        401,
        'INVALID_CREDENTIALS',
      );

      expect({ ...wrongPassword, requestId: '' }).toEqual({ ...unknownAddress, requestId: '' });
    });

    it('sets no cookie when sign-in fails', async () => {
      const user = await createUser(testApp);
      const visitor = browser();

      await visitor.post('/auth/session', { email: user.email, password: 'not-the-password' });

      expect(visitor.cookies.has('session')).toBe(false);
      expect((await visitor.session()).authenticated).toBe(false);
    });

    it('finds the account however the address is capitalised', async () => {
      const user = await createUser(testApp);
      const session = await browser().signIn(`  ${user.email.toUpperCase()} `, user.password);
      expect(session.user?.id).toBe(user.id);
    });

    it('locks sign-in after five wrong passwords, silently, and records it', async () => {
      const user = await createUser(testApp);
      const visitor = browser();

      for (let attempt = 0; attempt < 5; attempt += 1) {
        await expectProblem(
          await visitor.post('/auth/session', { email: user.email, password: 'not-the-password' }),
          401,
          'INVALID_CREDENTIALS',
        );
      }
      // Now even the right password is refused, with the same answer as a wrong one.
      await expectProblem(
        await visitor.post('/auth/session', { email: user.email, password: user.password }),
        401,
        'INVALID_CREDENTIALS',
      );

      const locked = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(locked.lockedUntil?.getTime()).toBeGreaterThan(Date.now() + 14 * MINUTE);
      const audit = await testApp.prisma.auditEvent.findMany({ where: { targetId: user.id } });
      expect(audit.map((entry) => entry.action)).toEqual(['account.locked']);

      // When the lock has passed, the right password works again.
      await testApp.prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      await visitor.signIn(user.email, user.password);
    });

    it('forgets earlier wrong passwords after a right one', async () => {
      const user = await createUser(testApp);
      const visitor = browser();
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await visitor.post('/auth/session', { email: user.email, password: 'not-the-password' });
      }
      await visitor.signIn(user.email, user.password);

      const row = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.failedLoginCount).toBe(0);
    });

    it('refuses a suspended account, but only to someone who knows its password', async () => {
      const user = await createUser(testApp);
      await testApp.prisma.user.update({ where: { id: user.id }, data: { status: 'suspended' } });

      await expectProblem(
        await browser().post('/auth/session', { email: user.email, password: user.password }),
        403,
        'ACCOUNT_SUSPENDED',
      );
      await expectProblem(
        await browser().post('/auth/session', { email: user.email, password: 'not-the-password' }),
        401,
        'INVALID_CREDENTIALS',
      );
    });

    it('starts a new session at every sign-in: a token from before is never reused', async () => {
      const user = await createUser(testApp);
      const visitor = browser();
      await visitor.signIn(user.email, user.password);
      const first = visitor.cookies.get('session');
      await visitor.signIn(user.email, user.password);

      expect(visitor.cookies.get('session')).not.toBe(first);
    });

    it('ignores a session cookie the server did not issue', async () => {
      const visitor = browser();
      visitor.cookies.set('session', 'A'.repeat(43));

      expect((await visitor.session()).authenticated).toBe(false);
      await expectProblem(await visitor.get('/me'), 401, 'UNAUTHENTICATED');
    });
  });

  describe('sign-out', () => {
    it('ends the session on the server, not just in the browser', async () => {
      const { browser: visitor } = await signedIn(testApp);
      const token = visitor.cookies.get('session') ?? '';

      const response = await visitor.delete('/auth/session');
      expect(response.status).toBe(200);
      expect(response.headers.getSetCookie().join('\n')).toContain(
        'session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      );
      expect(visitor.cookies.has('session')).toBe(false);

      // Someone who kept a copy of the cookie gets nowhere with it.
      const thief = browser();
      thief.cookies.set('session', token);
      await expectProblem(await thief.get('/me'), 401, 'SESSION_EXPIRED');
    });

    it('succeeds when nobody is signed in', async () => {
      expect((await browser().delete('/auth/session')).status).toBe(200);
    });
  });

  describe('session expiry', () => {
    async function sessionOf(userId: string) {
      return testApp.prisma.session.findFirstOrThrow({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      });
    }

    it('ends a customer session after a day without a request', async () => {
      const { browser: visitor, user } = await signedIn(testApp);
      const session = await sessionOf(user.id);

      await testApp.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(Date.now() - 23 * HOUR) },
      });
      expect((await visitor.get('/me')).status).toBe(200);

      await testApp.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(Date.now() - 25 * HOUR) },
      });
      const response = await visitor.get('/me');
      await expectProblem(response, 401, 'SESSION_EXPIRED');
      // The browser is told to forget the cookie.
      expect(response.headers.getSetCookie().join('\n')).toContain('session=; Path=/');
      expect((await visitor.session()).authenticated).toBe(false);
    });

    it('ends a customer session thirty days after sign-in even if it is in use', async () => {
      const { browser: visitor, user } = await signedIn(testApp);
      const session = await sessionOf(user.id);
      const started = new Date(Date.now() - 31 * 24 * HOUR);

      await testApp.prisma.session.update({
        where: { id: session.id },
        data: {
          createdAt: started,
          expiresAt: new Date(started.getTime() + 30 * 24 * HOUR),
          lastSeenAt: new Date(),
        },
      });

      await expectProblem(await visitor.get('/me'), 401, 'SESSION_EXPIRED');
    });

    it('gives staff an hour of idle time and twelve hours in all', async () => {
      const { browser: idle, user: idleUser } = await signedIn(testApp, {
        roles: ['staff_support'],
      });
      const idleSession = await sessionOf(idleUser.id);
      await testApp.prisma.session.update({
        where: { id: idleSession.id },
        data: { lastSeenAt: new Date(Date.now() - 61 * MINUTE) },
      });
      await expectProblem(await idle.get('/me'), 401, 'SESSION_EXPIRED');

      const { browser: long, user: longUser } = await signedIn(testApp, {
        roles: ['staff_support'],
      });
      const longSession = await sessionOf(longUser.id);
      const started = new Date(Date.now() - 13 * HOUR);
      await testApp.prisma.session.update({
        where: { id: longSession.id },
        data: {
          createdAt: started,
          expiresAt: new Date(started.getTime() + 12 * HOUR),
          lastSeenAt: new Date(),
        },
      });
      await expectProblem(await long.get('/me'), 401, 'SESSION_EXPIRED');
    });

    it('applies the staff limits to a session that began before the account became staff', async () => {
      const { browser: visitor, user } = await signedIn(testApp);
      const session = await sessionOf(user.id);
      await testApp.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(Date.now() - 2 * HOUR) },
      });
      expect((await visitor.get('/me')).status).toBe(200);

      await testApp.prisma.userRole.create({ data: { userId: user.id, role: 'staff_orders' } });
      await testApp.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(Date.now() - 2 * HOUR) },
      });

      await expectProblem(await visitor.get('/me'), 401, 'SESSION_EXPIRED');
    });

    it('keeps a session alive while it is used, writing at most about once a minute', async () => {
      const { browser: visitor, user } = await signedIn(testApp);
      const session = await sessionOf(user.id);
      const anHourAgo = new Date(Date.now() - HOUR);
      await testApp.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: anHourAgo },
      });

      await visitor.get('/me');
      const touched = await sessionOf(user.id);
      expect(touched.lastSeenAt.getTime()).toBeGreaterThan(Date.now() - MINUTE);

      await visitor.get('/me');
      expect((await sessionOf(user.id)).lastSeenAt.getTime()).toBe(touched.lastSeenAt.getTime());
    });

    it('ends the sessions of an account as soon as it is suspended', async () => {
      const { browser: visitor, user } = await signedIn(testApp);
      await testApp.prisma.user.update({ where: { id: user.id }, data: { status: 'suspended' } });

      await expectProblem(await visitor.get('/me'), 401, 'SESSION_EXPIRED');
    });
  });

  describe('password recovery', () => {
    it('emails a link that sets a new password, once, and signs every browser out', async () => {
      const { browser: oldBrowser, user } = await signedIn(testApp);
      const visitor = browser();

      const asked = await visitor.post('/auth/password/forgot', { email: user.email });
      expect(asked.status).toBe(202);
      await testApp.deliverOutbox();
      expect(testApp.mailbox[0]?.text).toContain(
        `${testApp.config.http.publicOrigin}/reset-password?token=`,
      );
      const secret = linkTokenFrom(testApp, user.email);

      const reset = await visitor.post('/auth/password/reset', {
        token: secret,
        password: 'a-brand-new-password',
      });
      expect(reset.status).toBe(200);
      // Choosing a password does not sign anyone in.
      expect(visitor.cookies.has('session')).toBe(false);

      await expectProblem(await oldBrowser.get('/me'), 401, 'SESSION_EXPIRED');
      await expectProblem(
        await visitor.post('/auth/session', { email: user.email, password: user.password }),
        401,
        'INVALID_CREDENTIALS',
      );
      await visitor.signIn(user.email, 'a-brand-new-password');

      // The link cannot be replayed to change the password again.
      await expectProblem(
        await browser().post('/auth/password/reset', {
          token: secret,
          password: 'yet-another-password',
        }),
        410,
        'LINK_EXPIRED',
      );
      const audit = await testApp.prisma.auditEvent.findMany({ where: { targetId: user.id } });
      expect(audit.map((entry) => entry.action)).toEqual(['account.password_reset']);
    });

    it('refuses a link that is older than half an hour', async () => {
      const user = await createUser(testApp);
      await browser().post('/auth/password/forgot', { email: user.email });
      await testApp.deliverOutbox();
      const secret = linkTokenFrom(testApp, user.email);
      await testApp.prisma.authToken.updateMany({
        where: { userId: user.id },
        data: { createdAt: new Date(Date.now() - HOUR), expiresAt: new Date(Date.now() - MINUTE) },
      });

      await expectProblem(
        await browser().post('/auth/password/reset', {
          token: secret,
          password: 'a-brand-new-password',
        }),
        410,
        'LINK_EXPIRED',
      );
    });

    it('answers "accepted" and sends nothing for an address with no account', async () => {
      const response = await browser().post('/auth/password/forgot', {
        email: uniqueEmail('nobody'),
      });

      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ status: 'accepted' });
      await testApp.deliverOutbox();
      expect(testApp.mailbox).toEqual([]);
    });

    it('does not accept a confirmation link as a password link', async () => {
      const email = uniqueEmail('register');
      const verifySecret = await register(email);

      await expectProblem(
        await browser().post('/auth/password/reset', {
          token: verifySecret,
          password: 'a-brand-new-password',
        }),
        410,
        'LINK_EXPIRED',
      );
    });

    it('lifts a lock and confirms the address, since the link proves both', async () => {
      const user = await createUser(testApp, { verified: false });
      await testApp.prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(Date.now() + 10 * MINUTE), failedLoginCount: 3 },
      });
      await browser().post('/auth/password/forgot', { email: user.email });
      await testApp.deliverOutbox();

      await browser().post('/auth/password/reset', {
        token: linkTokenFrom(testApp, user.email),
        password: 'a-brand-new-password',
      });

      await browser().signIn(user.email, 'a-brand-new-password');
    });

    it('rejects a new password that is too short, and leaves the link usable', async () => {
      const user = await createUser(testApp);
      await browser().post('/auth/password/forgot', { email: user.email });
      await testApp.deliverOutbox();
      const secret = linkTokenFrom(testApp, user.email);

      await expectProblem(
        await browser().post('/auth/password/reset', { token: secret, password: 'short' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(
        (
          await browser().post('/auth/password/reset', {
            token: secret,
            password: 'long-enough-this-time',
          })
        ).status,
      ).toBe(200);
    });
  });

  describe('two-step sign-in', () => {
    const codeFor = (secret: string, offset = 0n): string =>
      totpCode(secret, totpStep(new Date()) + offset);

    /** Switches two-step sign-in on for a new account and returns its key. */
    async function enrolled(): Promise<{
      user: Awaited<ReturnType<typeof createUser>>;
      secret: string;
    }> {
      const { browser: visitor, user } = await signedIn(testApp);
      const setup = (await (await visitor.post('/me/mfa/setup')).json()) as MfaSetupResponse;
      const confirmed = await visitor.post('/me/mfa/confirm', { code: codeFor(setup.secret) });
      expect(confirmed.status).toBe(200);
      // Let the next test use a fresh code: forget which step this one used.
      await testApp.prisma.user.update({ where: { id: user.id }, data: { mfaLastStep: null } });
      return { user, secret: setup.secret };
    }

    it('gives out the key once and stores it encrypted', async () => {
      const { browser: visitor, user } = await signedIn(testApp);

      const response = await visitor.post('/me/mfa/setup');
      const setup = (await response.json()) as MfaSetupResponse;

      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(setup.otpauthUri).toContain(`secret=${setup.secret}`);
      const row = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.mfaSecret).not.toContain(setup.secret);
      expect(row.mfaSecret?.startsWith('v1.')).toBe(true);
      // Not on until a code has been given.
      expect(row.mfaEnabledAt).toBeNull();
      expect((await visitor.session()).user?.mfaEnabled).toBe(false);
    });

    it('is not switched on by a wrong code', async () => {
      const { browser: visitor } = await signedIn(testApp);
      await visitor.post('/me/mfa/setup');

      await expectProblem(
        await visitor.post('/me/mfa/confirm', { code: '000000' }),
        403,
        'MFA_CODE_INVALID',
      );
      expect((await visitor.session()).user?.mfaEnabled).toBe(false);
    });

    it('asks for the code after the password, and tells nothing about the account until it is given', async () => {
      const { user, secret } = await enrolled();
      const visitor = browser();

      const first = await visitor.signIn(user.email, user.password);
      expect(first).toMatchObject({ authenticated: true, mfaPending: true, user: null });
      await expectProblem(await visitor.get('/me'), 401, 'MFA_REQUIRED');
      await expectProblem(await visitor.get('/me/addresses'), 401, 'MFA_REQUIRED');

      const tokenBefore = visitor.cookies.get('session');
      const response = await visitor.post('/auth/session/mfa', { code: codeFor(secret) });
      expect(response.status).toBe(200);
      expect(((await response.json()) as SessionResponse).user?.id).toBe(user.id);

      // The session token is replaced when the second step is passed.
      expect(visitor.cookies.get('session')).not.toBe(tokenBefore);
      expect((await visitor.get('/me')).status).toBe(200);
      const stale = browser();
      stale.cookies.set('session', tokenBefore ?? '');
      await expectProblem(await stale.get('/me'), 401, 'UNAUTHENTICATED');
    });

    it('refuses a wrong code', async () => {
      const { user } = await enrolled();
      const visitor = browser();
      await visitor.signIn(user.email, user.password);

      await expectProblem(
        await visitor.post('/auth/session/mfa', { code: '000000' }),
        403,
        'MFA_CODE_INVALID',
      );
      await expectProblem(await visitor.get('/me'), 401, 'MFA_REQUIRED');
    });

    it('refuses a code that has already been used, even in another browser', async () => {
      const { user, secret } = await enrolled();
      const code = codeFor(secret);

      const first = browser();
      await first.signIn(user.email, user.password);
      expect((await first.post('/auth/session/mfa', { code })).status).toBe(200);

      const second = browser();
      await second.signIn(user.email, user.password);
      await expectProblem(
        await second.post('/auth/session/mfa', { code }),
        403,
        'MFA_CODE_INVALID',
      );
    });

    it('ends the half-finished session after five wrong codes', async () => {
      const { user } = await enrolled();
      const visitor = browser();
      await visitor.signIn(user.email, user.password);
      // Taken now, so that the last request below is refused for its session and for nothing else.
      const formToken = await visitor.csrfToken();

      for (let attempt = 0; attempt < 5; attempt += 1) {
        await expectProblem(
          await visitor.post('/auth/session/mfa', { code: '000000' }),
          403,
          'MFA_CODE_INVALID',
        );
      }

      await expectProblem(
        await visitor.post('/auth/session/mfa', { code: '000000' }, { csrf: formToken }),
        401,
        'SESSION_EXPIRED',
      );
      await expectProblem(
        await browser().post('/auth/session', { email: user.email, password: user.password }),
        401,
        'INVALID_CREDENTIALS',
      );
    });

    it('needs the password to switch it off, and records both changes', async () => {
      const { user, secret } = await enrolled();
      const visitor = browser();
      await visitor.signIn(user.email, user.password);
      await visitor.post('/auth/session/mfa', { code: codeFor(secret) });

      const wrong = await expectProblem(
        await visitor.post('/me/mfa/disable', { password: 'not-the-password' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(wrong.errors?.[0]?.path).toBe('password');

      expect((await visitor.post('/me/mfa/disable', { password: user.password })).status).toBe(200);
      const row = await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row).toMatchObject({ mfaSecret: null, mfaEnabledAt: null, mfaLastStep: null });

      const audit = await testApp.prisma.auditEvent.findMany({
        where: { targetId: user.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(audit.map((entry) => entry.action)).toEqual([
        'account.mfa_enabled',
        'account.mfa_disabled',
      ]);
    });

    it("signs out the account's other browsers when it is switched on", async () => {
      const user = await createUser(testApp);
      const other = browser();
      await other.signIn(user.email, user.password);
      const visitor = browser();
      await visitor.signIn(user.email, user.password);

      const setup = (await (await visitor.post('/me/mfa/setup')).json()) as MfaSetupResponse;
      await visitor.post('/me/mfa/confirm', { code: codeFor(setup.secret) });

      expect((await visitor.get('/me')).status).toBe(200);
      await expectProblem(await other.get('/me'), 401, 'SESSION_EXPIRED');
    });
  });
});

describe('the stricter limit on sign-in', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({
      env: { AUTH_RATE_LIMIT_MAX_REQUESTS: '3', AUTH_RATE_LIMIT_WINDOW_SECONDS: '30' },
    });
  });

  afterAll(async () => {
    await testApp.close();
  });

  it('answers 429 with Retry-After after three attempts, without touching other routes', async () => {
    const visitor = new TestBrowser(testApp.url);
    const attempt = (): Promise<Response> =>
      visitor.post('/auth/session', { email: uniqueEmail('nobody'), password: 'not-the-password' });

    for (let count = 0; count < 3; count += 1) expect((await attempt()).status).toBe(401);

    const limited = await attempt();
    await expectProblem(limited, 429, 'RATE_LIMITED');
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(Number(limited.headers.get('retry-after'))).toBeLessThanOrEqual(30);

    // Registration and recovery count against the same limit.
    expect(
      (await visitor.post('/auth/password/forgot', { email: uniqueEmail('nobody') })).status,
    ).toBe(429);
    // Everything else is on the ordinary limit.
    expect((await visitor.get('/auth/session')).status).toBe(200);
    expect((await visitor.get('/categories')).status).toBe(200);
  });
});
