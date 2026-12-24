import { randomUUID } from 'node:crypto';
import {
  test,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from '@playwright/test';
import {
  addAddress,
  applyForBusiness,
  asAccount,
  createSignedInAccount,
  siteOrigin,
  signInAsDemo,
  uniqueBusinessName,
  type TestAccount,
} from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import {
  addressAt,
  cancelOrder,
  closeShop,
  openShop,
  read,
  send,
  sent,
  type Shop,
} from './shop.js';

// What the browser tests of quotations and business prices need (Phase 9). Each function does
// what a person does through the pages, by the same requests the pages make, for the tests
// that are about something else. The demo staff act; no demo account's own details change.
//
// A quotation cannot be deleted. A test closes what it left open (`closeQuote`), so that it
// does not wait in the staff queue for ever.

const asSales = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.sales.email, DEMO_PASSWORD, work);
const asCatalogueStaff = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.catalogue.email, DEMO_PASSWORD, work);

/** The day `days` from today as the calendar in India has it, as a date field takes it. */
export function indiaDay(days: number): string {
  return new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);
}

// --- Businesses ------------------------------------------------------------------------------

/** What sales staff decide about a business. */
export async function reviewBusiness(
  id: string,
  decision: 'approve' | 'suspend' | 'reinstate',
): Promise<void> {
  await asSales((context) =>
    sent(context, 'POST', `/admin/businesses/${id}/review`, {
      decision,
      note: 'Decided by a browser test',
    }),
  );
}

export interface BusinessBuyer {
  account: TestAccount;
  business: { id: string; name: string };
}

/** A new account signed in on this page, whose business staff have approved. */
export async function createBusinessBuyer(page: Page): Promise<BusinessBuyer> {
  const account = await createSignedInAccount(page, 'Kavita Rao');
  const name = uniqueBusinessName();
  const id = await applyForBusiness(page.request, name);
  await reviewBusiness(id, 'approve');
  return { account, business: { id, name } };
}

// --- The shop's one size ---------------------------------------------------------------------

/** A price for verified businesses on the shop's size, from `minQuantity` packs. */
export async function setBusinessPrice(
  shop: Shop,
  priceMinor: number,
  minQuantity = 2,
): Promise<void> {
  await asCatalogueStaff((context) =>
    sent(context, 'POST', `/admin/catalogue/variants/${shop.product.variantId}/price-tiers`, {
      audience: 'business',
      minQuantity,
      priceMinor,
    }),
  );
}

/** From now on the shop's size is sold on quotation only. */
export async function sellOnQuotationOnly(shop: Shop): Promise<void> {
  await asCatalogueStaff(async (context) => {
    const { variants } = await read<{
      variants: {
        id: string;
        sku: string;
        name: string | null;
        attributes: unknown;
        pack: { quantity: number; unit: string };
        priceMinor: number;
        minQuantity: number;
        quantityStep: number;
        sortOrder: number;
        status: string;
      }[];
    }>(context, `/admin/catalogue/products/${shop.product.id}`);
    const variant = variants.find((entry) => entry.id === shop.product.variantId);
    if (variant === undefined) throw new Error('The test product has lost its size');
    const { pack, ...rest } = variant;
    await sent(context, 'PATCH', `/admin/catalogue/variants/${variant.id}`, {
      sku: rest.sku,
      name: rest.name,
      attributes: rest.attributes,
      packQuantity: pack.quantity,
      packUnit: pack.unit,
      priceMinor: rest.priceMinor,
      minQuantity: rest.minQuantity,
      quantityStep: rest.quantityStep,
      saleMode: 'quote_only',
      sortOrder: rest.sortOrder,
      status: rest.status,
    });
  });
}

/** Takes the shop's product out of the store, as catalogue staff would. */
export async function withdrawProduct(shop: Shop): Promise<void> {
  await asCatalogueStaff((context) =>
    sent(context, 'POST', `/admin/catalogue/products/${shop.product.id}/transition`, {
      transition: 'unpublish',
      note: 'Withdrawn by a browser test',
    }),
  );
}

/** Switches the shop's delivery method off, as inventory staff would. */
export async function stopDelivering(shop: Shop): Promise<void> {
  await asAccount(DEMO.inventory.email, DEMO_PASSWORD, (context) =>
    sent(context, 'PATCH', `/admin/delivery/methods/${shop.method.id}`, {
      name: shop.method.name,
      maxWeightG: null,
      maxLengthMm: null,
      sortOrder: 0,
      status: 'inactive',
    }),
  );
}

// --- Quotations ------------------------------------------------------------------------------

/** A quotation as its buyer's API answer gives it; only what the tests read. */
export interface QuoteAnswer {
  id: string;
  quoteNumber: string;
  status: string;
  acceptance: {
    canAccept: boolean;
    revisionNo: number | null;
    contentHash: string | null;
    expectedOutcome: string | null;
  };
  accepted: { outcome: string; order: { id: string; orderNumber: string } | null } | null;
}

export interface RequestLine {
  sku?: string;
  description?: string;
  quantity: number;
  note?: string;
}

/** Asks for a quotation as the buyer signed in on `context`. */
export function requestQuote(
  context: APIRequestContext,
  deliveryPincode: string,
  items: RequestLine[],
): Promise<QuoteAnswer> {
  return sent(context, 'POST', '/quotes', { deliveryPincode, note: null, items }, 201);
}

export function quoteOf(context: APIRequestContext, id: string): Promise<QuoteAnswer> {
  return read(context, `/me/quotes/${id}`);
}

export interface Draft {
  items: (RequestLine & { unitPriceMinor: number; requestLineNo?: number })[];
  /** `null`: to be arranged. */
  delivery: { methodCode: string; chargeMinor: number } | null;
  noteToBuyer?: string;
}

interface StaffQuote {
  revisions: { revisionNo: number; state: string; updatedAt: string }[];
}

/** Writes the draft of the next revision. The buyer is not sent it. */
export async function saveDraft(id: string, draft: Draft): Promise<void> {
  await asSales((context) =>
    sent(context, 'PUT', `/admin/quotes/${id}/draft`, {
      validUntil: indiaDay(5),
      noteToBuyer: draft.noteToBuyer ?? null,
      delivery: draft.delivery,
      items: draft.items,
    }),
  );
}

/** Writes a draft and publishes it, as sales staff. */
export async function publishRevision(id: string, draft: Draft): Promise<void> {
  await saveDraft(id, draft);
  await asSales(async (context) => {
    const { revisions } = await read<StaffQuote>(context, `/admin/quotes/${id}`);
    const saved = revisions.find((revision) => revision.state === 'draft');
    if (saved === undefined) throw new Error('The quotation has no draft');
    await sent(context, 'POST', `/admin/quotes/${id}/publish`, {
      revisionNo: saved.revisionNo,
      draftUpdatedAt: saved.updatedAt,
    });
  });
}

/** A draft that offers `packs` of the shop's size with its delivery: accepting it is an order. */
export function shopDraft(shop: Shop, packs: number, unitPriceMinor: number): Draft {
  return {
    items: [{ sku: shop.product.sku, quantity: packs, unitPriceMinor, requestLineNo: 1 }],
    delivery: { methodCode: shop.method.code, chargeMinor: shop.chargeMinor },
  };
}

/** Sends an acceptance of `quote` as it was read, and gives back the answer as it came. */
export function sendAcceptance(
  context: APIRequestContext,
  quote: QuoteAnswer,
  shipToAddressId: string,
  key: string = randomUUID(),
): Promise<APIResponse> {
  const { revisionNo, contentHash, expectedOutcome } = quote.acceptance;
  return send(
    context,
    'POST',
    `/me/quotes/${quote.id}/accept`,
    { revisionNo, contentHash, expectedOutcome, shipToAddressId, acceptTerms: true },
    { 'Idempotency-Key': key },
  );
}

/** Closes a quotation that is still open. For the end of a test, pass or fail. */
export async function closeQuote(id: string): Promise<void> {
  await asSales((context) =>
    send(context, 'POST', `/admin/quotes/${id}/close`, { reason: 'End of the browser test' }),
  );
}

export async function problemOf(response: APIResponse): Promise<{ status: number; code: unknown }> {
  const { code } = (await response.json()) as { code?: unknown };
  return { status: response.status(), code };
}

/**
 * A browser of somebody else's, as wide as the one under test: a member of staff, or another
 * new buyer.
 */
export async function otherBrowser(
  browser: Browser,
  signInAs?: { email: string },
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    baseURL: siteOrigin(),
    viewport: test.info().project.use.viewport ?? null,
  });
  const page = await context.newPage();
  if (signInAs !== undefined) await signInAsDemo(page, signInAs);
  else await createSignedInAccount(page, 'Bela Other');
  return { page, close: () => context.close() };
}

// --- For the layout pass ---------------------------------------------------------------------

const QUOTE_PREPARATIONS = [
  'quote-waiting',
  'quote-order',
  'quote-assisted',
  'quote-no-address',
  'quote-replaced',
  'quote-accepted-order',
  'quote-accepted-assisted',
  'business-product',
  'business-cart',
  'staff-quote-new',
  'staff-quote-draft',
  'staff-quote-published',
  'staff-quote-follow-up',
  'staff-quote-read-only',
] as const;
export type QuotePreparation = (typeof QUOTE_PREPARATIONS)[number];

/** True for what `prepareQuote` makes. */
export function isQuotePreparation(kind: string): kind is QuotePreparation {
  return (QUOTE_PREPARATIONS as readonly string[]).includes(kind);
}

/**
 * Takes a quotation of a new business buyer to the state a page of Phase 9 shows. `:id` in
 * the address is that quotation, `:slug` the product. For a staff page the browser is then
 * signed in as that member of staff. `undo` collects what must be taken back.
 */
export async function prepareQuote(
  page: Page,
  kind: QuotePreparation,
  path: string,
  undo: (() => Promise<void>)[],
): Promise<string> {
  const shop = await openShop({ stock: 60 });
  undo.push(() => closeShop(shop));
  await createBusinessBuyer(page);

  if (kind === 'business-product' || kind === 'business-cart') {
    await setBusinessPrice(shop, 17_500);
    await sent(page.request, 'POST', '/cart/items', { sku: shop.product.sku, quantity: 4 });
    return path.replace(':slug', shop.product.slug);
  }

  const addressId =
    kind === 'quote-no-address' ? '' : await addAddress(page.request, addressAt(shop.pincode));
  const quote = await requestQuote(page.request, shop.pincode, [
    { sku: shop.product.sku, quantity: 30, note: 'Stackable, if there is a choice' },
    { description: 'Galvanised corner brace, 75 mm, drilled for M6 screws', quantity: 12 },
  ]);
  undo.unshift(() => closeQuote(quote.id));
  const address = path.replace(':id', quote.id);
  const order = shopDraft(shop, 30, 18_250);
  const assisted: Draft = {
    items: [
      ...order.items,
      {
        description: 'Galvanised corner brace, 75 mm, drilled for M6 screws',
        quantity: 12,
        unitPriceMinor: 9_550,
        requestLineNo: 2,
      },
    ],
    delivery: null,
    noteToBuyer: 'The braces come from another supplier.\nWe arrange both deliveries with you.',
  };

  switch (kind) {
    case 'quote-waiting':
      return address;
    case 'staff-quote-new':
      await signInAsDemo(page, DEMO.sales);
      return address;
    case 'staff-quote-draft':
      await saveDraft(quote.id, assisted);
      await signInAsDemo(page, DEMO.sales);
      return address;
    case 'quote-assisted':
      await publishRevision(quote.id, assisted);
      return address;
    case 'quote-replaced':
    case 'staff-quote-published':
      await publishRevision(quote.id, assisted);
      await publishRevision(quote.id, order);
      if (kind === 'staff-quote-published') await signInAsDemo(page, DEMO.sales);
      return address;
    case 'quote-accepted-assisted':
    case 'staff-quote-follow-up':
      await publishRevision(quote.id, assisted);
      break;
    default:
      await publishRevision(quote.id, order);
  }
  if (kind === 'quote-order' || kind === 'quote-no-address') return address;
  if (kind === 'staff-quote-read-only') {
    await signInAsDemo(page, DEMO.support);
    return address;
  }

  const accepted = await sendAcceptance(
    page.request,
    await quoteOf(page.request, quote.id),
    addressId,
  );
  if (accepted.status() !== 200) throw new Error(`accept: ${await accepted.text()}`);
  const { accepted: result } = (await accepted.json()) as QuoteAnswer;
  const orderId = result?.order?.id;
  // The order of an accepted quotation waits for payment: its buyer cancels it.
  if (orderId !== undefined) undo.unshift(() => cancelOrder(page.request, orderId));
  if (kind === 'staff-quote-follow-up') await signInAsDemo(page, DEMO.sales);
  return address;
}
