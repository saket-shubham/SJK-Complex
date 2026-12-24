import { expect } from 'vitest';
import {
  IDEMPOTENCY_HEADER,
  adminQuoteSchema,
  quoteSchema,
  type AdminQuote,
  type Business,
  type Quote,
} from '@app/contracts';
import { ok } from './catalogue.js';
import { attemptKey } from './checkout.js';
import { signedIn, type TestBrowser, type TestUser } from './client.js';
import type { TestApp } from './test-app.js';

// Helpers for the quotation and business-price tests.
//
// As everywhere, a test makes what it needs: its own buyers and businesses, its own
// products, stock and delivery area (the helpers of `checkout.ts`), and its own quotations.
// A quotation cannot be deleted, so a test leaves it closed where that matters to another
// test; an order made from one is cancelled by the test that made it.

/** The day `days` from today as the calendar in India has it, `YYYY-MM-DD`. */
export function indiaDay(days = 0, from: Date = new Date()): string {
  const shifted = new Date(from.getTime() + 330 * 60_000 + days * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

export interface BusinessBuyer {
  browser: TestBrowser;
  user: TestUser;
  business: Business;
}

/** A new customer whose business staff have approved. */
export async function approvedBusiness(
  testApp: TestApp,
  sales: TestBrowser,
  legalName = 'Quote Test Traders LLP',
): Promise<BusinessBuyer> {
  const { browser, user } = await signedIn(testApp);
  const applied = await browser.post('/business-applications', {
    legalName,
    tradeName: null,
    businessType: 'llp',
    contactPhone: '9876543210',
  });
  expect(applied.status, 'business application').toBe(201);
  const business = (await applied.json()) as Business;
  await reviewBusiness(sales, business.id, 'approve');
  return { browser, user, business };
}

/** A decision of staff about a business, which must succeed. */
export async function reviewBusiness(
  sales: TestBrowser,
  businessId: string,
  decision: 'approve' | 'suspend' | 'reinstate' | 'reject',
  note = 'Decided by an integration test',
): Promise<void> {
  const response = await sales.post(`/admin/businesses/${businessId}/review`, { decision, note });
  expect(response.status, `review: ${decision}`).toBe(200);
}

/** A price for verified businesses on a size, from `minQuantity` packs. */
export async function makeBusinessPrice(
  staff: TestBrowser,
  variantId: string,
  priceMinor: number,
  minQuantity = 2,
): Promise<void> {
  await ok(
    await staff.post(`/admin/catalogue/variants/${variantId}/price-tiers`, {
      audience: 'business',
      minQuantity,
      priceMinor,
    }),
  );
}

export interface RequestLine {
  sku?: string;
  description?: string;
  quantity: number;
  note?: string;
}

/** Asks for a quotation, which must be taken. */
export async function requestQuote(
  browser: TestBrowser,
  deliveryPincode: string,
  items: RequestLine[],
  note: string | null = null,
): Promise<Quote> {
  const response = await browser.post('/quotes', { deliveryPincode, note, items });
  const text = await response.text();
  expect(response.status, text).toBe(201);
  return quoteSchema.parse(JSON.parse(text));
}

export async function quoteOf(browser: TestBrowser, quoteId: string): Promise<Quote> {
  return quoteSchema.parse(await ok(await browser.get(`/me/quotes/${quoteId}`)));
}

export async function staffQuoteOf(staff: TestBrowser, quoteId: string): Promise<AdminQuote> {
  return adminQuoteSchema.parse(await ok(await staff.get(`/admin/quotes/${quoteId}`)));
}

export interface DraftLine {
  requestLineNo?: number;
  sku?: string;
  description?: string;
  quantity: number;
  unitPriceMinor: number;
  note?: string;
}

export interface DraftBody {
  validUntil?: string;
  noteToBuyer?: string | null;
  delivery?: { methodCode: string; chargeMinor: number } | null;
  items: DraftLine[];
}

/** What `PUT /admin/quotes/:id/draft` is sent: valid for five days unless the test says. */
export function draftBody(draft: DraftBody): Record<string, unknown> {
  return {
    validUntil: draft.validUntil ?? indiaDay(5),
    noteToBuyer: draft.noteToBuyer ?? null,
    delivery: draft.delivery ?? null,
    items: draft.items,
  };
}

/** Saves the draft of a quotation, which must be taken. */
export async function saveDraft(
  staff: TestBrowser,
  quoteId: string,
  draft: DraftBody,
): Promise<AdminQuote> {
  const response = await staff.put(`/admin/quotes/${quoteId}/draft`, draftBody(draft));
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return adminQuoteSchema.parse(JSON.parse(text));
}

/** Publishes the draft a quotation has now. The answer is returned as it came. */
export async function sendPublish(staff: TestBrowser, quoteId: string): Promise<Response> {
  const quote = await staffQuoteOf(staff, quoteId);
  const draft = quote.revisions.find((revision) => revision.state === 'draft');
  if (draft === undefined) throw new Error('The quotation has no draft to publish');
  return staff.post(`/admin/quotes/${quoteId}/publish`, {
    revisionNo: draft.revisionNo,
    draftUpdatedAt: draft.updatedAt,
  });
}

/** Saves a draft and publishes it: the quotation is quoted with a new revision. */
export async function publishRevision(
  staff: TestBrowser,
  quoteId: string,
  draft: DraftBody,
): Promise<AdminQuote> {
  await saveDraft(staff, quoteId, draft);
  const response = await sendPublish(staff, quoteId);
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return adminQuoteSchema.parse(JSON.parse(text));
}

export interface AcceptanceBody {
  revisionNo?: number | null;
  contentHash?: string | null;
  expectedOutcome?: string | null;
  shipToAddressId: string;
  billToAddressId?: string | null;
  poReference?: string | null;
  acceptTerms?: boolean;
}

/**
 * Sends an acceptance of a quotation as the buyer's page would: with the revision, the hash
 * and the outcome the quotation states now, unless the test says otherwise. The answer is
 * returned as it came, for the test to judge.
 */
export function sendAcceptance(
  browser: TestBrowser,
  quote: Quote,
  body: AcceptanceBody,
  key: string = attemptKey(),
  csrf?: string,
): Promise<Response> {
  return browser.post(
    `/me/quotes/${quote.id}/accept`,
    {
      revisionNo: quote.acceptance.revisionNo,
      contentHash: quote.acceptance.contentHash,
      expectedOutcome: quote.acceptance.expectedOutcome,
      poReference: null,
      acceptTerms: true,
      ...body,
    },
    { headers: { [IDEMPOTENCY_HEADER]: key }, ...(csrf === undefined ? {} : { csrf }) },
  );
}

/** Accepts the revision in force, and fails the test if that is refused. */
export async function acceptQuote(
  browser: TestBrowser,
  quote: Quote,
  body: AcceptanceBody,
): Promise<Quote> {
  const response = await sendAcceptance(browser, quote, body);
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return quoteSchema.parse(JSON.parse(text));
}

/**
 * Closes every quotation this run left open, so that none waits in a staff queue or is
 * swept by another test. A quotation is never deleted.
 */
export async function closeOpenQuotes(testApp: TestApp, requesterIds: string[]): Promise<void> {
  if (requesterIds.length === 0) return;
  await testApp.prisma.quote.updateMany({
    where: {
      requesterId: { in: requesterIds },
      status: { in: ['submitted', 'quoted', 'changes_requested'] },
    },
    data: { status: 'closed' },
  });
}
