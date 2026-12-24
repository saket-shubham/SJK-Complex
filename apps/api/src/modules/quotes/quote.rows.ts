import {
  orderAddressSchema,
  packPriceFor,
  type AdminQuoteLineNow,
  type Money,
  type OrderActor,
  type PriceBand,
  type QuoteAcceptBlock,
  type QuoteAcceptance,
  type QuoteAccepted,
  type QuoteItem,
  type QuoteLineNow,
  type QuoteOutcome,
  type QuoteRevision,
  type QuoteRevisionLine,
  type QuoteTotals,
} from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';
import type { Holdable, StockForAvailability } from '../inventory/index.js';
import { availabilityOf, holdableOf } from '../inventory/index.js';
import {
  indiaDateOf,
  orderBlockOf,
  outcomeOf,
  revisionProblem,
  type AcceptanceFacts,
  type RevisionFacts,
} from './quote.pricing.js';
import { storedSentences, termsOf } from './quote.terms.js';

// A quotation as it is read from the database, and as it is told to its buyer. Staff's
// view (quotes-admin.service.ts) is built from the same rows.

/** Everything of a quotation that a view is made from. */
export const QUOTE_VIEW = {
  items: { orderBy: { lineNo: 'asc' } },
  revisions: {
    orderBy: { revisionNo: 'desc' },
    include: { items: { orderBy: { lineNo: 'asc' } } },
  },
  events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  business: { select: { id: true, legalName: true, status: true } },
  order: { select: { id: true, orderNumber: true, status: true, expiresAt: true } },
  requester: { select: { id: true, fullName: true, email: true } },
} satisfies Prisma.QuoteInclude;
export type QuoteRow = Prisma.QuoteGetPayload<{ include: typeof QUOTE_VIEW }>;
export type RevisionRow = QuoteRow['revisions'][number];
export type RevisionItemRow = RevisionRow['items'][number];
export type ItemRow = QuoteRow['items'][number];

export const inr = (amountMinor: bigint | number): Money => ({
  amountMinor: Number(amountMinor),
  currency: 'INR',
});

/** What the store knows now of the size an offer sells. */
export interface OfferNow {
  offerId: string;
  productId: string;
  /** The product's page, when the public may see the product now. */
  slug: string | null;
  /** True when the size is on sale to the public now, by this very offer. */
  sellable: boolean;
  /** True when it can also be put in a cart: sold directly, not on quotation only. */
  direct: boolean;
  /** What one pack of the size holds now. Staff can change it after a quotation was sent. */
  pack: { unit: ItemRow['packUnit']; quantity: number };
  stock: readonly StockForAvailability[];
  basePriceMinor: number;
  bands: readonly PriceBand[];
  businessBands: readonly PriceBand[];
}
export type OffersNow = ReadonlyMap<string, OfferNow>;

/** A line's size as its buyer is told of it now: a word about stock, never a number. */
export function lineNowOf(offerId: string | null, offers: OffersNow): QuoteLineNow | null {
  if (offerId === null) return null;
  const now = offers.get(offerId);
  if (now === undefined) return { saleMode: 'quote_only', availability: 'unavailable', slug: null };
  return {
    saleMode: now.direct ? 'buy' : 'quote_only',
    availability: now.sellable ? availabilityOf(now.stock) : 'unavailable',
    slug: now.slug,
  };
}

/**
 * The same for staff, with what one pack costs at the line's quantity: for every buyer and,
 * where there is such a price, for a verified business. No supplier's cost is read.
 */
export function adminLineNowOf(
  offerId: string | null,
  quantity: number,
  offers: OffersNow,
): AdminQuoteLineNow | null {
  const now = offerId === null ? undefined : offers.get(offerId);
  const told = lineNowOf(offerId, offers);
  if (now === undefined || told === null) return null;
  const ordinary = packPriceFor(now.basePriceMinor, now.bands, quantity);
  const business = now.businessBands.some(
    (band) =>
      quantity >= band.minQuantity && (band.maxQuantity === null || quantity <= band.maxQuantity),
  )
    ? packPriceFor(now.basePriceMinor, now.businessBands, quantity)
    : null;
  return {
    ...told,
    productId: now.productId,
    ordinaryPrice: ordinary > 0 ? inr(ordinary) : null,
    businessPrice: business === null ? null : inr(business),
  };
}

function kindOf(row: { offerId: string | null }): 'catalogue' | 'described' {
  return row.offerId === null ? 'described' : 'catalogue';
}

function packOf(row: {
  packUnit: ItemRow['packUnit'];
  packQuantity: number | null;
}): QuoteItem['pack'] {
  return row.packUnit === null || row.packQuantity === null
    ? null
    : { quantity: row.packQuantity, unit: row.packUnit };
}

/** A line of the request, as it was asked for. */
export function toItem(row: ItemRow, offers: OffersNow): QuoteItem {
  return {
    lineNo: row.lineNo,
    kind: kindOf(row),
    sku: row.sku,
    title: row.title,
    variantName: row.variantName,
    pack: packOf(row),
    demo: row.isDemo,
    description: row.description,
    quantity: row.quantity,
    note: row.note,
    now: lineNowOf(row.offerId, offers),
  };
}

export function toRevisionLine(row: RevisionItemRow, offers: OffersNow): QuoteRevisionLine {
  return {
    lineNo: row.lineNo,
    requestLineNo: row.requestLineNo,
    kind: kindOf(row),
    sku: row.sku,
    title: row.title,
    variantName: row.variantName,
    pack: packOf(row),
    demo: row.isDemo,
    description: row.description,
    quantity: row.quantity,
    unitPrice: inr(row.unitPriceMinor),
    lineTotal: inr(row.lineTotalMinor),
    note: row.note,
    now: lineNowOf(row.offerId, offers),
  };
}

export function totalsOfRow(
  row: Pick<RevisionRow, 'subtotalMinor' | 'deliveryMinor' | 'taxMinor' | 'totalMinor'>,
): QuoteTotals {
  return {
    subtotal: inr(row.subtotalMinor),
    delivery: row.deliveryMinor === null ? null : inr(row.deliveryMinor),
    tax: { status: 'not_configured', amount: inr(row.taxMinor) },
    total: inr(row.totalMinor),
  };
}

export function deliveryOfRow(
  row: Pick<RevisionRow, 'deliveryMethodCode' | 'deliveryMethodName' | 'deliveryIsDemo'>,
): QuoteRevision['delivery'] {
  return row.deliveryMethodCode === null || row.deliveryMethodName === null
    ? null
    : { code: row.deliveryMethodCode, name: row.deliveryMethodName, demo: row.deliveryIsDemo };
}

/** True when a line of the revision or its delivery method is sample data. */
export function isDemoRevision(row: RevisionRow): boolean {
  return row.deliveryIsDemo || row.items.some((item) => item.isDemo);
}

/** A revision that was published, as its buyer sees it. `null` for a draft. */
export function toRevision(row: RevisionRow, offers: OffersNow, now: Date): QuoteRevision | null {
  if (
    row.state === 'draft' ||
    row.validUntil === null ||
    row.publishedAt === null ||
    row.contentHash === null
  ) {
    return null;
  }
  return {
    revisionNo: row.revisionNo,
    state: row.state,
    publishedAt: row.publishedAt.toISOString(),
    validUntil: row.validUntil.toISOString(),
    validUntilDate: indiaDateOf(row.validUntil),
    expired: row.validUntil <= now,
    lines: row.items.map((item) => toRevisionLine(item, offers)),
    totals: totalsOfRow(row),
    delivery: deliveryOfRow(row),
    terms: termsOf(row.termsVersion, storedSentences(row.terms)),
    noteToBuyer: row.noteToBuyer,
    contentHash: row.contentHash,
    demo: isDemoRevision(row),
  };
}

/** The stored figures of a revision, as the hash and the check of them read them. */
export function revisionFactsOf(quoteId: string, row: RevisionRow): RevisionFacts {
  return {
    quoteId,
    revisionNo: row.revisionNo,
    validUntil: row.validUntil?.toISOString() ?? '',
    subtotalMinor: Number(row.subtotalMinor),
    deliveryMinor: row.deliveryMinor === null ? null : Number(row.deliveryMinor),
    taxMinor: Number(row.taxMinor),
    totalMinor: Number(row.totalMinor),
    deliveryMethodCode: row.deliveryMethodCode,
    deliveryMethodName: row.deliveryMethodName,
    termsVersion: row.termsVersion,
    terms: storedSentences(row.terms),
    noteToBuyer: row.noteToBuyer,
    lines: row.items.map((item) => ({
      lineNo: item.lineNo,
      requestLineNo: item.requestLineNo,
      offerId: item.offerId,
      sellerId: item.sellerId,
      sku: item.sku,
      title: item.title,
      variantName: item.variantName,
      packUnit: item.packUnit,
      packQuantity: item.packQuantity,
      description: item.description,
      quantity: item.quantity,
      unitPriceMinor: Number(item.unitPriceMinor),
      lineTotalMinor: Number(item.lineTotalMinor),
      note: item.note,
    })),
  };
}

/** The revision in force: the one the quotation names, when it is published. */
export function currentRevisionOf(row: QuoteRow): RevisionRow | null {
  if (row.currentRevisionNo === null) return null;
  return (
    row.revisions.find(
      (revision) => revision.revisionNo === row.currentRevisionNo && revision.state !== 'draft',
    ) ?? null
  );
}

/** What to call a line in a sentence. */
function labelOf(item: RevisionItemRow): string {
  if (item.sku === null) return item.description ?? 'described item';
  return item.title === null ? item.sku : `${item.sku}, ${item.title}`;
}

/** What the store knows now that decides what accepting a revision leads to. */
export function acceptanceFactsOf(
  revision: RevisionRow,
  offers: OffersNow,
  delivery: { methodActive: boolean; pincodeServed: boolean },
): AcceptanceFacts {
  return {
    lines: revision.items.map((item) => {
      const now = item.offerId === null ? undefined : offers.get(item.offerId);
      const holdable: Holdable | null =
        item.offerId === null ? null : holdableOf(now?.stock ?? [], item.quantity);
      return {
        lineNo: item.lineNo,
        label: labelOf(item),
        catalogue: item.offerId !== null,
        sellable: now?.sellable ?? false,
        // An order holds and sends packs of the size as it is now, so the pack the buyer
        // was quoted for has to be the pack the size still has.
        packAsQuoted:
          now === undefined ||
          (now.pack.unit === item.packUnit && now.pack.quantity === item.packQuantity),
        holdable,
      };
    }),
    deliveryQuoted: revision.deliveryMethodCode !== null && revision.deliveryMinor !== null,
    methodActive: delivery.methodActive,
    pincodeServed: delivery.pincodeServed,
  };
}

/** What accepting the revision in force would lead to now, and what stands in its way. */
export interface Assessment {
  revision: RevisionRow;
  outcome: QuoteOutcome;
  assistedReasons: string[];
  /** The stored figures no longer add up to what was published: why, for the log. */
  invalid: string | null;
  blocked: { code: QuoteAcceptBlock; message: string; lineNo?: number } | null;
}

export const COMPANY_ACCESS_MESSAGE =
  'This quotation was made for a business that you can no longer act for, or that is no longer verified.';
export const INVALID_MESSAGE =
  'The figures of this quotation do not add up, so it cannot be accepted. The store has to send a new revision.';

/**
 * Whether the revision in force could be accepted now, and with what result. The same
 * function answers a page that asks and decides an acceptance, so the two cannot differ.
 */
export function assess(
  row: QuoteRow,
  revision: RevisionRow,
  offers: OffersNow,
  facts: { methodActive: boolean; pincodeServed: boolean; companyAccess: boolean },
): Assessment {
  const acceptance = acceptanceFactsOf(revision, offers, facts);
  const { outcome, reasons } = outcomeOf(acceptance);
  const invalid = revisionProblem(revisionFactsOf(row.id, revision), revision.contentHash);
  let blocked: Assessment['blocked'] = null;
  if (!facts.companyAccess) {
    blocked = { code: 'QUOTE_COMPANY_ACCESS', message: COMPANY_ACCESS_MESSAGE };
  } else if (invalid !== null) {
    blocked = { code: 'QUOTE_INVALID', message: INVALID_MESSAGE };
  } else if (outcome === 'order') {
    blocked = orderBlockOf(acceptance);
  }
  return { revision, outcome, assistedReasons: reasons, invalid, blocked };
}

/** The part of a buyer's view that says whether and how the quotation can be accepted. */
export function toAcceptance(row: QuoteRow, assessment: Assessment | null): QuoteAcceptance {
  const current = currentRevisionOf(row);
  if (assessment === null || row.status !== 'quoted') {
    return {
      canAccept: false,
      revisionNo: current?.revisionNo ?? null,
      contentHash: current?.contentHash ?? null,
      expectedOutcome: null,
      assistedReasons: [],
      blocked: null,
    };
  }
  return {
    canAccept: assessment.blocked === null,
    revisionNo: assessment.revision.revisionNo,
    contentHash: assessment.revision.contentHash,
    expectedOutcome: assessment.outcome,
    assistedReasons: assessment.outcome === 'assisted_review' ? assessment.assistedReasons : [],
    blocked:
      assessment.blocked === null
        ? null
        : { code: assessment.blocked.code, message: assessment.blocked.message },
  };
}

/** What an acceptance recorded. `null` unless the quotation is accepted. */
export function toAccepted(row: QuoteRow): QuoteAccepted | null {
  if (
    row.status !== 'accepted' ||
    row.acceptedRevisionNo === null ||
    row.outcome === null ||
    row.acceptedAt === null
  ) {
    return null;
  }
  return {
    revisionNo: row.acceptedRevisionNo,
    outcome: row.outcome,
    acceptedAt: row.acceptedAt.toISOString(),
    poReference: row.poReference,
    order:
      row.order === null
        ? null
        : { id: row.order.id, orderNumber: row.order.orderNumber, status: row.order.status },
    shipTo: row.shipTo === null ? null : orderAddressSchema.parse(row.shipTo),
    reviewHandled: row.reviewHandledAt !== null,
  };
}

/** Who took a step, as far as the buyer is told: themselves, the store, or nobody. */
export function actorOf(actorId: string | null, requesterId: string): OrderActor {
  if (actorId === null) return 'system';
  return actorId === requesterId ? 'buyer' : 'store';
}

/** True when a line of the request, or the revision in force, is sample data. */
export function isDemoQuote(row: QuoteRow): boolean {
  const current = currentRevisionOf(row);
  return row.items.some((item) => item.isDemo) || (current !== null && isDemoRevision(current));
}

/** The name or the description of the first line of a request, for a list. */
export function firstLineTitleOf(item: {
  title: string | null;
  description: string | null;
}): string {
  return item.title ?? item.description ?? '';
}
