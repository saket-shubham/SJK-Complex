import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AdminBusiness,
  AdminBusinessPage,
  Business,
  MyBusinessResponse,
} from '@app/contracts';
import { BusinessService } from '../src/modules/business/index.js';
import { TestBrowser, createUser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

const APPLICATION = {
  legalName: 'Rao Interiors LLP',
  tradeName: 'Rao Interiors',
  businessType: 'llp',
  contactPhone: '9876543210',
};

describe('business accounts', () => {
  let testApp: TestApp;
  let sales: TestBrowser;
  let salesUser: TestUser;

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: sales, user: salesUser } = await signedIn(testApp, { roles: ['staff_sales'] }));
  });

  beforeEach(async () => {
    await testApp.prisma.outboxEvent.deleteMany();
    testApp.mailbox.length = 0;
  });

  afterAll(async () => {
    await testApp.close();
  });

  const mine = async (browser: TestBrowser): Promise<MyBusinessResponse> =>
    (await (await browser.get('/me/business')).json()) as MyBusinessResponse;

  /** A new customer who has just applied. */
  async function applicant(overrides: Record<string, unknown> = {}) {
    const { browser, user } = await signedIn(testApp);
    const response = await browser.post('/business-applications', { ...APPLICATION, ...overrides });
    expect(response.status).toBe(201);
    return { browser, user, business: (await response.json()) as Business };
  }

  const review = (
    id: string,
    decision: string,
    note = 'Checked against the registration',
  ): Promise<Response> => sales.post(`/admin/businesses/${id}/review`, { decision, note });

  describe('applying', () => {
    it('creates a business that is waiting for review, owned by the applicant', async () => {
      const { browser, user, business } = await applicant();

      expect(business).toMatchObject({
        legalName: 'Rao Interiors LLP',
        tradeName: 'Rao Interiors',
        businessType: 'llp',
        gstin: null,
        contactPhone: '+919876543210',
        status: 'submitted',
        reviewedAt: null,
        reviewNote: null,
      });
      expect(await mine(browser)).toMatchObject({
        business: { id: business.id, status: 'submitted' },
        membershipRole: 'owner',
        pricingAudience: 'all',
      });
      const audit = await testApp.prisma.auditEvent.findMany({ where: { targetId: business.id } });
      expect(audit.map((entry) => [entry.action, entry.actorId])).toEqual([
        ['business.submitted', user.id],
      ]);
    });

    it('cannot approve itself: a status in the application is ignored', async () => {
      const { browser, business } = await applicant({
        status: 'approved',
        reviewedAt: new Date().toISOString(),
        reviewNote: 'Approved by myself',
        pricingAudience: 'business',
      });

      expect(business.status).toBe('submitted');
      expect((await mine(browser)).pricingAudience).toBe('all');
    });

    it('allows one business per account', async () => {
      const { browser } = await applicant();
      await expectProblem(
        await browser.post('/business-applications', APPLICATION),
        409,
        'CONFLICT',
      );
    });

    it('lets only one of two simultaneous applications through', async () => {
      const { browser } = await signedIn(testApp);
      // Tokens first, so that the two requests really do overlap.
      const tokens = [await browser.csrfToken(), await browser.csrfToken()];

      const responses = await Promise.all(
        tokens.map((csrf) => browser.post('/business-applications', APPLICATION, { csrf })),
      );

      expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    });

    it('refuses a tax number that another business already holds', async () => {
      // Checked against the published format only. The database is the test one.
      await applicant({ gstin: '27AAPFU0939F1ZV' });
      const { browser } = await signedIn(testApp);

      const problem = await expectProblem(
        await browser.post('/business-applications', { ...APPLICATION, gstin: '27aapfu0939f1zv' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors?.[0]).toMatchObject({ path: 'gstin', code: 'ALREADY_REGISTERED' });
      expect((await mine(browser)).business).toBeNull();

      await testApp.prisma.business.updateMany({
        where: { gstin: '27AAPFU0939F1ZV' },
        data: { gstin: null },
      });
    });

    it('validates the application', async () => {
      const { browser } = await signedIn(testApp);

      const problem = await expectProblem(
        await browser.post('/business-applications', {
          legalName: '',
          businessType: 'cartel',
          gstin: 'NOT-A-GSTIN',
          contactPhone: '1',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors?.map((error) => error.path).sort()).toEqual([
        'businessType',
        'contactPhone',
        'gstin',
        'legalName',
      ]);
    });
  });

  describe('what a business entitles its members to', () => {
    it('is nothing until staff approve it, and nothing again once it is suspended', async () => {
      const { browser, business } = await applicant();
      const service = testApp.app.get(BusinessService);
      const userId = (
        await testApp.prisma.membership.findFirstOrThrow({ where: { businessId: business.id } })
      ).userId;

      expect((await mine(browser)).pricingAudience).toBe('all');
      expect(await service.pricingAudienceFor(userId)).toBe('all');

      expect((await review(business.id, 'approve')).status).toBe(200);
      expect((await mine(browser)).pricingAudience).toBe('business');
      expect(await service.pricingAudienceFor(userId)).toBe('business');

      expect((await review(business.id, 'suspend', 'Payment dispute')).status).toBe(200);
      expect((await mine(browser)).pricingAudience).toBe('all');
      expect(await service.pricingAudienceFor(userId)).toBe('all');

      expect((await review(business.id, 'reinstate', 'Dispute settled')).status).toBe(200);
      expect((await mine(browser)).pricingAudience).toBe('business');
    });

    it('is nothing for a rejected application', async () => {
      const { browser, business } = await applicant();
      await review(business.id, 'reject', 'The registration could not be found');

      expect(await mine(browser)).toMatchObject({
        business: { status: 'rejected', reviewNote: 'The registration could not be found' },
        pricingAudience: 'all',
      });
    });

    it('is nothing for a visitor, a customer without a business, or an account that does not exist', async () => {
      const service = testApp.app.get(BusinessService);
      const { browser, user } = await signedIn(testApp);

      expect(await service.pricingAudienceFor(undefined)).toBe('all');
      expect(await service.pricingAudienceFor(user.id)).toBe('all');
      expect(await service.pricingAudienceFor('0193a5b0-0000-7000-8000-000000000000')).toBe('all');
      expect(await mine(browser)).toEqual({
        business: null,
        membershipRole: null,
        pricingAudience: 'all',
      });
    });

    it('cannot be claimed by anything the browser sends', async () => {
      const { browser } = await applicant();

      const response = await browser.get('/me/business?pricingAudience=business&status=approved', {
        headers: {
          'X-Pricing-Audience': 'business',
          Cookie: `${[...browser.cookies].map(([n, v]) => `${n}=${v}`).join('; ')}; pricingAudience=business`,
        },
      });

      expect(((await response.json()) as MyBusinessResponse).pricingAudience).toBe('all');
    });

    it('ends for a buyer the moment they are removed from the business', async () => {
      const { business } = await applicant();
      await review(business.id, 'approve');
      const { browser: buyer, user: buyerUser } = await signedIn(testApp);

      expect(
        (await sales.post(`/admin/businesses/${business.id}/members`, { email: buyerUser.email }))
          .status,
      ).toBe(200);
      expect(await mine(buyer)).toMatchObject({
        membershipRole: 'buyer',
        pricingAudience: 'business',
      });

      expect(
        (await sales.delete(`/admin/businesses/${business.id}/members/${buyerUser.id}`)).status,
      ).toBe(200);
      expect(await mine(buyer)).toEqual({
        business: null,
        membershipRole: null,
        pricingAudience: 'all',
      });
    });
  });

  describe('correcting an application', () => {
    it('lets the owner change the details while it is waiting', async () => {
      const { browser } = await applicant();

      const response = await browser.put('/me/business', {
        ...APPLICATION,
        legalName: 'Rao Interiors and Fit-Outs LLP',
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        legalName: 'Rao Interiors and Fit-Outs LLP',
        status: 'submitted',
      });
    });

    it('puts a rejected application back into the queue when it is corrected', async () => {
      const { browser, user, business } = await applicant();
      await review(business.id, 'reject', 'The registered name does not match');

      const response = await browser.put('/me/business', {
        ...APPLICATION,
        legalName: 'Rao Interiors Private Limited',
      });

      expect(await response.json()).toMatchObject({
        status: 'submitted',
        legalName: 'Rao Interiors Private Limited',
      });
      expect((await mine(browser)).pricingAudience).toBe('all');
      const audit = await testApp.prisma.auditEvent.findMany({
        where: { targetId: business.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(audit.map((entry) => [entry.action, entry.actorId])).toEqual([
        ['business.submitted', user.id],
        ['business.rejected', salesUser.id],
        ['business.resubmitted', user.id],
      ]);
    });

    it('does not let the owner change details that staff have verified', async () => {
      const { browser, business } = await applicant();
      await review(business.id, 'approve');

      await expectProblem(
        await browser.put('/me/business', { ...APPLICATION, legalName: 'A Different Company Ltd' }),
        409,
        'CONFLICT',
      );
      expect((await mine(browser)).business?.legalName).toBe('Rao Interiors LLP');
    });

    it('does not let a buyer change the business they belong to', async () => {
      const { business } = await applicant();
      const { browser: buyer, user: buyerUser } = await signedIn(testApp);
      await sales.post(`/admin/businesses/${business.id}/members`, { email: buyerUser.email });

      await expectProblem(await buyer.put('/me/business', APPLICATION), 403, 'FORBIDDEN');
    });

    it('answers "not found" to someone with no business', async () => {
      const { browser } = await signedIn(testApp);
      await expectProblem(await browser.put('/me/business', APPLICATION), 404, 'NOT_FOUND');
    });
  });

  describe("one customer and another customer's business", () => {
    it('sees only their own, and has no address at which to ask for another', async () => {
      const { business } = await applicant({ legalName: 'Private Company One' });
      const { browser: other } = await signedIn(testApp);

      expect((await mine(other)).business).toBeNull();
      await expectProblem(await other.get(`/admin/businesses/${business.id}`), 403, 'FORBIDDEN');
      expect((await other.get(`/me/business/${business.id}`)).status).toBe(404);
      expect((await other.get(`/businesses/${business.id}`)).status).toBe(404);
    });

    it("cannot correct another applicant's application: the request only ever reaches their own", async () => {
      const { browser: first } = await applicant({ legalName: 'Private Company One' });
      const { browser: second, business: secondBusiness } = await applicant({
        legalName: 'Private Company Two',
      });

      await second.put('/me/business', {
        ...APPLICATION,
        legalName: 'Renamed By Second',
        id: (await mine(first)).business?.id,
      });

      expect((await mine(first)).business?.legalName).toBe('Private Company One');
      expect((await mine(second)).business).toMatchObject({
        id: secondBusiness.id,
        legalName: 'Renamed By Second',
      });
    });

    it('cannot review a business, their own included', async () => {
      const { browser, business } = await applicant();

      await expectProblem(
        await browser.post(`/admin/businesses/${business.id}/review`, {
          decision: 'approve',
          note: 'Approving myself',
        }),
        403,
        'FORBIDDEN',
      );
      expect((await mine(browser)).business?.status).toBe('submitted');
    });
  });

  describe('review by staff', () => {
    it('lists applications, longest-waiting first, with the people behind them', async () => {
      const { user, business } = await applicant({ legalName: 'Listed Company LLP' });

      // The newest application is the last in the list, and this database is shared with
      // earlier runs, so the list can be many pages long: walk it to the page that holds it.
      let page: AdminBusinessPage;
      for (let number = 1; ; number += 1) {
        page = (await (
          await sales.get(`/admin/businesses?status=submitted&pageSize=100&page=${number}`)
        ).json()) as AdminBusinessPage;
        if (page.items.length === 0 || page.items.some((item) => item.id === business.id)) break;
      }
      const listed = page.items.find((item) => item.id === business.id);

      expect(listed).toMatchObject({
        legalName: 'Listed Company LLP',
        status: 'submitted',
        members: [{ userId: user.id, email: user.email, role: 'owner' }],
      });
      expect(page.items.every((item) => item.status === 'submitted')).toBe(true);
      const times = page.items.map((item) => item.submittedAt);
      expect(times).toEqual([...times].sort());
    });

    it('records who decided, when and why, and tells the owner by email', async () => {
      const { user, business } = await applicant();

      const response = await review(business.id, 'approve', 'GST certificate checked');
      const approved = (await response.json()) as AdminBusiness;

      expect(approved).toMatchObject({ status: 'approved', reviewNote: 'GST certificate checked' });
      expect(approved.reviewedAt).not.toBeNull();
      const row = await testApp.prisma.business.findUniqueOrThrow({ where: { id: business.id } });
      expect(row.reviewedBy).toBe(salesUser.id);

      const audit = await testApp.prisma.auditEvent.findFirstOrThrow({
        where: { targetId: business.id, action: 'business.approved' },
      });
      expect(audit).toMatchObject({
        actorId: salesUser.id,
        targetType: 'business',
        data: { from: 'submitted', to: 'approved', note: 'GST certificate checked' },
      });
      expect(audit.requestId).toBe(response.headers.get('x-request-id'));

      await testApp.deliverOutbox();
      expect(testApp.mailbox).toHaveLength(1);
      expect(testApp.mailbox[0]).toMatchObject({ to: user.email });
      expect(testApp.mailbox[0]?.subject).toContain('verified');
      expect(testApp.mailbox[0]?.text).toContain('GST certificate checked');
    });

    it('allows each decision from one status only', async () => {
      const { business } = await applicant();

      // Not yet approved: it can be neither suspended nor reinstated.
      await expectProblem(await review(business.id, 'suspend'), 409, 'CONFLICT');
      await expectProblem(await review(business.id, 'reinstate'), 409, 'CONFLICT');

      expect((await review(business.id, 'reject')).status).toBe(200);
      // A rejected application cannot be approved by replaying the form: it must be sent again.
      await expectProblem(await review(business.id, 'approve'), 409, 'CONFLICT');
      await expectProblem(await review(business.id, 'reject'), 409, 'CONFLICT');
    });

    it('lets only one of two members of staff decide', async () => {
      const { business } = await applicant();
      const { browser: otherSales } = await signedIn(testApp, { roles: ['staff_sales'] });
      const tokens = [await sales.csrfToken(), await otherSales.csrfToken()];

      const responses = await Promise.all([
        sales.post(
          `/admin/businesses/${business.id}/review`,
          { decision: 'approve', note: 'Looks right to me' },
          { csrf: tokens[0] as string },
        ),
        otherSales.post(
          `/admin/businesses/${business.id}/review`,
          { decision: 'reject', note: 'Looks wrong to me' },
          { csrf: tokens[1] as string },
        ),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      const decisions = await testApp.prisma.auditEvent.count({
        where: {
          targetId: business.id,
          action: { in: ['business.approved', 'business.rejected'] },
        },
      });
      expect(decisions).toBe(1);
    });

    it('needs a note, and answers "not found" for a business that does not exist', async () => {
      const { business } = await applicant();

      await expectProblem(
        await sales.post(`/admin/businesses/${business.id}/review`, {
          decision: 'approve',
          note: '',
        }),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        await review('0193a5b0-0000-7000-8000-000000000000', 'approve'),
        404,
        'NOT_FOUND',
      );
    });

    it('adds only confirmed accounts, and only people who buy for no other business', async () => {
      const { business } = await applicant();
      const { user: otherOwner } = await applicant({ legalName: 'Another Company' });
      const unconfirmed = await createUser(testApp, { verified: false });

      const noAccount = await expectProblem(
        await sales.post(`/admin/businesses/${business.id}/members`, {
          email: 'nobody.at.all@test.example',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(noAccount.errors?.[0]?.path).toBe('email');
      await expectProblem(
        await sales.post(`/admin/businesses/${business.id}/members`, { email: unconfirmed.email }),
        422,
        'VALIDATION_FAILED',
      );
      await expectProblem(
        await sales.post(`/admin/businesses/${business.id}/members`, { email: otherOwner.email }),
        409,
        'CONFLICT',
      );
    });

    it('cannot remove the owner, and records the members it adds and removes', async () => {
      const { user: owner, business } = await applicant();
      const buyer = await createUser(testApp);

      await sales.post(`/admin/businesses/${business.id}/members`, { email: buyer.email });
      await expectProblem(
        await sales.delete(`/admin/businesses/${business.id}/members/${owner.id}`),
        409,
        'CONFLICT',
      );
      await sales.delete(`/admin/businesses/${business.id}/members/${buyer.id}`);
      await expectProblem(
        await sales.delete(`/admin/businesses/${business.id}/members/${buyer.id}`),
        404,
        'NOT_FOUND',
      );

      const audit = await testApp.prisma.auditEvent.findMany({
        where: { targetId: business.id, action: { startsWith: 'business.member_' } },
        orderBy: { occurredAt: 'asc' },
      });
      expect(audit.map((entry) => [entry.action, entry.data])).toEqual([
        ['business.member_added', { userId: buyer.id, role: 'buyer' }],
        ['business.member_removed', { userId: buyer.id }],
      ]);
      // The log holds identifiers, never the person's name or address.
      expect(JSON.stringify(audit)).not.toContain(buyer.email);
    });

    it('does not announce a decision that has since been overturned', async () => {
      const { business } = await applicant();
      await review(business.id, 'approve');
      await review(business.id, 'suspend', 'Approved by mistake');

      await testApp.deliverOutbox();

      expect(testApp.mailbox.map((mail) => mail.subject.includes('suspended'))).toEqual([true]);
    });
  });
});
