import type { OrderAddress, QuoteAcceptBlock, QuoteOutcome } from '@app/contracts';
import { sha256Hex } from '../../platform/security/tokens.js';
import type { Holdable } from '../inventory/index.js';

// What a revision of a quotation comes to, whether its stored figures still add up, and
// what accepting it would lead to. Nothing here reads a database or a clock: the same facts
// give the same answer, which is what lets the server show a quotation, be handed its hash
// back, and tell whether anything changed in between.

// --- Days in India -------------------------------------------------------------------------

/** India keeps one time all year: five and a half hours ahead of UTC. */
const INDIA_OFFSET_MS = 19_800_000;
const DAY_MS = 86_400_000;

/** The calendar day in India at a moment, as `YYYY-MM-DD`. */
export function indiaDateOf(moment: Date): string {
  return new Date(moment.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

/** The last millisecond of a calendar day in India. A quotation can be accepted until then. */
export function endOfIndiaDay(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - INDIA_OFFSET_MS + DAY_MS - 1);
}

/** The calendar day so many days after another. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The first and the last day a quotation written now may name as its last day: today, and
 * so many days from today.
 */
export function validityWindow(
  now: Date,
  maxValidityDays: number,
): { earliest: string; latest: string } {
  const earliest = indiaDateOf(now);
  return { earliest, latest: addDays(earliest, maxValidityDays) };
}

// --- What a revision comes to --------------------------------------------------------------

/** What staff typed for a line: packs and the price of one, in paise. */
export interface PricedInput {
  quantity: number;
  unitPriceMinor: number;
}

export interface RevisionTotals {
  lineTotalsMinor: number[];
  subtotalMinor: number;
  /** `null`: delivery is to be arranged and is no part of the total. */
  deliveryMinor: number | null;
  taxMinor: 0;
  totalMinor: number;
}

/** The totals of a revision, in whole paise. Tax is zero: no tax treatment is approved (D6). */
export function totalsOf(
  lines: readonly PricedInput[],
  deliveryMinor: number | null,
): RevisionTotals {
  const lineTotalsMinor = lines.map((line) => line.quantity * line.unitPriceMinor);
  const subtotalMinor = lineTotalsMinor.reduce((sum, one) => sum + one, 0);
  return {
    lineTotalsMinor,
    subtotalMinor,
    deliveryMinor,
    taxMinor: 0,
    totalMinor: subtotalMinor + (deliveryMinor ?? 0),
  };
}

/** One stored line of a revision, as far as its hash and its figures go. */
export interface RevisionLineFacts {
  lineNo: number;
  requestLineNo: number | null;
  offerId: string | null;
  sellerId: string | null;
  sku: string | null;
  title: string | null;
  variantName: string | null;
  packUnit: string | null;
  packQuantity: number | null;
  description: string | null;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  note: string | null;
}

/** A stored revision, as far as its hash and its figures go. */
export interface RevisionFacts {
  quoteId: string;
  revisionNo: number;
  /** The moment until which it can be accepted, as an ISO instant. */
  validUntil: string;
  subtotalMinor: number;
  deliveryMinor: number | null;
  taxMinor: number;
  totalMinor: number;
  deliveryMethodCode: string | null;
  deliveryMethodName: string | null;
  termsVersion: string;
  terms: readonly string[];
  noteToBuyer: string | null;
  lines: readonly RevisionLineFacts[];
}

/**
 * The hash of a revision: SHA-256 over everything a buyer agrees to by accepting it.
 * Arrays, in a fixed order, so that the same revision always gives the same text. It is
 * worked out when the revision is published and again whenever it is about to be accepted.
 */
export function revisionHashOf(revision: RevisionFacts): string {
  const canonical = [
    'quote-revision/1',
    revision.quoteId,
    revision.revisionNo,
    revision.validUntil,
    [...revision.lines]
      .sort((one, other) => one.lineNo - other.lineNo)
      .map((line) => [
        line.lineNo,
        line.requestLineNo,
        line.offerId,
        line.sellerId,
        line.sku,
        line.title,
        line.variantName,
        line.packQuantity,
        line.packUnit,
        line.description,
        line.quantity,
        line.unitPriceMinor,
        line.lineTotalMinor,
        line.note,
      ]),
    [revision.deliveryMethodCode, revision.deliveryMethodName, revision.deliveryMinor],
    [revision.subtotalMinor, revision.taxMinor, revision.totalMinor],
    [revision.termsVersion, [...revision.terms]],
    revision.noteToBuyer,
  ];
  return sha256Hex(JSON.stringify(canonical));
}

/**
 * What is wrong with a stored revision, or `null` when it still is what was published:
 * every price above zero and in whole paise, every line its quantity times its price, the
 * totals the sums of their parts, and the hash the one these figures give. A revision that
 * fails this was changed behind the service's back and must not be accepted.
 */
export function revisionProblem(revision: RevisionFacts, storedHash: string | null): string | null {
  if (revision.lines.length === 0) return 'The revision has no line.';
  for (const line of revision.lines) {
    if (!Number.isSafeInteger(line.unitPriceMinor) || line.unitPriceMinor <= 0) {
      return `The price of line ${line.lineNo} is not a whole number of paise above zero.`;
    }
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
      return `The quantity of line ${line.lineNo} is not a whole number above zero.`;
    }
    if (line.lineTotalMinor !== line.quantity * line.unitPriceMinor) {
      return `Line ${line.lineNo} does not come to its quantity times its price.`;
    }
  }
  const worked = totalsOf(revision.lines, revision.deliveryMinor);
  if (revision.deliveryMinor !== null && revision.deliveryMinor < 0) {
    return 'The delivery charge is below zero.';
  }
  if (revision.subtotalMinor !== worked.subtotalMinor) {
    return 'The subtotal is not the sum of the lines.';
  }
  if (revision.taxMinor !== 0) return 'A tax amount is stored although none is worked out.';
  if (revision.totalMinor !== worked.totalMinor) {
    return 'The total is not the sum of its parts.';
  }
  if (storedHash === null || storedHash !== revisionHashOf(revision)) {
    return 'The stored hash is not the hash of the stored figures.';
  }
  return null;
}

// --- What accepting leads to ---------------------------------------------------------------

/** What the store knows now of one line of the revision in force. */
export interface AcceptanceLine {
  lineNo: number;
  /** What to call the line in a sentence: its code and name, or its description. */
  label: string;
  /** False for an item described in words. */
  catalogue: boolean;
  /** True when the size is on sale to the public now, by the offer the line names. */
  sellable: boolean;
  /** False when one pack of the size no longer holds what the revision says it holds. */
  packAsQuoted: boolean;
  /** Whether the line's packs could be held now. `null` for a described item. */
  holdable: Holdable | null;
}

export interface AcceptanceFacts {
  lines: readonly AcceptanceLine[];
  /** A delivery method and its charge are quoted. */
  deliveryQuoted: boolean;
  /** The quoted method is still switched on. */
  methodActive: boolean;
  /** The store's list still has the PIN code, switched on. */
  pincodeServed: boolean;
}

/**
 * What accepting would lead to. An order, when the store's own checkout can take all of
 * it: every line is a size of the catalogue with a stock record, a delivery method and its
 * charge are quoted, the method is still offered and the PIN code is still delivered to.
 * Otherwise staff arrange it, and `reasons` says why, in words a page may show.
 */
export function outcomeOf(facts: AcceptanceFacts): { outcome: QuoteOutcome; reasons: string[] } {
  const reasons: string[] = [];
  if (facts.lines.some((line) => !line.catalogue)) {
    reasons.push('An item on this quotation is not in the store’s catalogue.');
  }
  if (facts.lines.some((line) => line.catalogue && line.holdable === 'not_tracked')) {
    reasons.push('The store keeps no stock record of an item on this quotation.');
  }
  if (!facts.deliveryQuoted) {
    reasons.push('Delivery is to be arranged.');
  } else if (!facts.methodActive) {
    reasons.push('The delivery method quoted is not offered at present.');
  }
  if (!facts.pincodeServed) {
    reasons.push('The store’s checkout does not deliver to this PIN code at present.');
  }
  return { outcome: reasons.length === 0 ? 'order' : 'assisted_review', reasons };
}

export interface AcceptanceBlock {
  code: Extract<QuoteAcceptBlock, 'QUOTE_LINE_UNAVAILABLE' | 'INSUFFICIENT_STOCK'>;
  message: string;
  lineNo: number;
}

/**
 * What keeps an order from being made of the revision as things stand: a size that can no
 * longer be ordered, or one the store cannot supply in full. It says which line and never
 * how many packs there are. Nothing blocks an acceptance that goes to staff.
 */
export function orderBlockOf(facts: AcceptanceFacts): AcceptanceBlock | null {
  const gone = facts.lines.find((line) => line.catalogue && !line.sellable);
  if (gone !== undefined) {
    return {
      code: 'QUOTE_LINE_UNAVAILABLE',
      lineNo: gone.lineNo,
      message: `Line ${gone.lineNo} (${gone.label}) can no longer be ordered. Ask for a change to the quotation.`,
    };
  }
  const repacked = facts.lines.find((line) => line.catalogue && !line.packAsQuoted);
  if (repacked !== undefined) {
    return {
      code: 'QUOTE_LINE_UNAVAILABLE',
      lineNo: repacked.lineNo,
      message: `Line ${repacked.lineNo} (${repacked.label}) is now sold in another pack than the one quoted. Ask for a change to the quotation.`,
    };
  }
  const short = facts.lines.find(
    (line) => line.holdable === 'none' || line.holdable === 'not_enough',
  );
  if (short !== undefined) {
    return {
      code: 'INSUFFICIENT_STOCK',
      lineNo: short.lineNo,
      message:
        short.holdable === 'none'
          ? `Line ${short.lineNo} (${short.label}) is out of stock at present.`
          : `The store does not have as many packs of line ${short.lineNo} (${short.label}) as the quotation names at present.`,
    };
  }
  return null;
}

/**
 * The hash an order made from a quotation keeps as its `pricing_hash`: what the buyer
 * agreed to (the revision's own hash), for whom, where to, and with which reference.
 */
export function quoteOrderHashOf(order: {
  buyerId: string;
  quoteId: string;
  revisionNo: number;
  contentHash: string;
  businessId: string | null;
  shipTo: OrderAddress;
  billTo: OrderAddress;
  poReference: string | null;
}): string {
  const address = (a: OrderAddress): unknown[] => [
    a.fullName,
    a.phone,
    a.line1,
    a.line2,
    a.landmark,
    a.city,
    a.state,
    a.pinCode,
    a.country,
  ];
  return sha256Hex(
    JSON.stringify([
      'quote-order/1',
      order.buyerId,
      order.quoteId,
      order.revisionNo,
      order.contentHash,
      order.businessId,
      address(order.shipTo),
      address(order.billTo),
      order.poReference,
    ]),
  );
}
