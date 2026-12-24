import { z } from 'zod';
import { businessRefSchema } from './business.js';
import { moneySchema, packSchema, saleModeSchema, skuSchema } from './catalogue.js';
import {
  orderActorSchema,
  orderAddressSchema,
  orderStatusSchema,
  taxSummarySchema,
} from './checkout.js';
import { pincodeSchema } from './delivery.js';

// Quotations (Phase 9).
//
// A signed-in customer asks for a quotation: sizes of the catalogue by their product code,
// or items described in words, each with a number of packs, and the PIN code the goods are
// to go to. Sales staff answer with a revision: lines with the price of one pack, a delivery
// charge or "to be arranged", terms, and a date until which it can be accepted. A revision
// that was published never changes; a newer one replaces it. The buyer accepts the revision
// in force, declines it, asks for changes or withdraws the request.
//
// No request of a buyer names a price, an amount or a status. Accepting presents the number
// and the hash of the revision the buyer was shown. The server works everything out again
// and either places an order at the quoted prices, which is then paid for like any order,
// or, where the store's own checkout cannot take it, hands the acceptance to staff. No
// credit is given and nothing is charged by accepting.

/**
 * The most lines any setting lets a request or a revision have. The store's own limit
 * (`QUOTE_MAX_LINES`, 50 unless changed) is `maxLines` of `GET /quotes/rules`, and that is
 * what a page offers.
 */
export const MAX_QUOTE_LINES = 200;
/** The most packs of one line. */
export const MAX_QUOTE_QUANTITY = 100_000;
/** The longest note of a request, of a revision and of a request for changes. */
export const MAX_QUOTE_NOTE_LENGTH = 1000;
/** The longest description of an item and the longest note of a line. */
export const MAX_QUOTE_LINE_TEXT_LENGTH = 300;
/** The longest purchase-order reference. */
export const MAX_PO_REFERENCE_LENGTH = 60;

// --- Where a quotation stands --------------------------------------------------------------

/**
 *   submitted          asked for; waits for staff to send a quotation
 *   quoted             a revision is in force and can be accepted until its date
 *   changes_requested  the buyer asked for changes; waits for a new revision
 *   accepted           the buyer accepted the revision in force (see the outcome)
 *   declined           the buyer declined it
 *   expired            its date passed before it was accepted
 *   withdrawn          the buyer withdrew the request
 *   closed             staff closed it, with a reason
 *
 * It moves only along these steps: submitted to quoted, withdrawn or closed; quoted to
 * changes_requested, accepted, declined, expired, withdrawn or closed (and it stays quoted
 * when a newer revision is published); changes_requested to quoted, withdrawn or closed;
 * accepted back to quoted only when the order it made was closed without being paid for.
 */
export const QUOTE_STATUSES = [
  'submitted',
  'quoted',
  'changes_requested',
  'accepted',
  'declined',
  'expired',
  'withdrawn',
  'closed',
] as const;
export const quoteStatusSchema = z.enum(QUOTE_STATUSES);
export type QuoteStatus = z.infer<typeof quoteStatusSchema>;

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  submitted: 'Waiting for a quotation',
  quoted: 'Quotation ready',
  changes_requested: 'Changes asked for',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
  closed: 'Closed by the store',
};

/** The states in which a quotation still waits for the buyer or for staff. */
export const OPEN_QUOTE_STATUSES: readonly QuoteStatus[] = [
  'submitted',
  'quoted',
  'changes_requested',
];

/**
 * What accepting a quotation leads to.
 *
 *   order            an order is placed at the quoted prices, its stock is held, and it is
 *                    paid for through the store's checkout like any other order
 *   assisted_review  no order is placed and nothing is charged or held: staff get in touch
 *                    to arrange it (an item that is not in the catalogue, delivery to be
 *                    arranged, a size the store keeps no stock record of)
 */
export const QUOTE_OUTCOMES = ['order', 'assisted_review'] as const;
export const quoteOutcomeSchema = z.enum(QUOTE_OUTCOMES);
export type QuoteOutcome = z.infer<typeof quoteOutcomeSchema>;

export const QUOTE_OUTCOME_LABELS: Record<QuoteOutcome, string> = {
  order: 'Order placed',
  assisted_review: 'To be arranged by our team',
};

/**
 *   draft       being written by staff; never sent to the buyer
 *   published   the revision in force
 *   superseded  replaced by a newer revision
 */
export const QUOTE_REVISION_STATES = ['draft', 'published', 'superseded'] as const;
export const quoteRevisionStateSchema = z.enum(QUOTE_REVISION_STATES);
export type QuoteRevisionState = z.infer<typeof quoteRevisionStateSchema>;

export const QUOTE_REVISION_STATE_LABELS: Record<QuoteRevisionState, string> = {
  draft: 'Draft',
  published: 'Latest',
  superseded: 'Replaced',
};

/** What happened to a quotation, in its history. */
export const QUOTE_EVENT_KINDS = [
  'requested',
  'revision_published',
  'changes_requested',
  'accepted',
  'declined',
  'withdrawn',
  'expired',
  'closed',
  'order_closed_unpaid',
  'review_handled',
] as const;
export const quoteEventKindSchema = z.enum(QUOTE_EVENT_KINDS);
export type QuoteEventKind = z.infer<typeof quoteEventKindSchema>;

export const QUOTE_EVENT_LABELS: Record<QuoteEventKind, string> = {
  requested: 'Quotation asked for',
  revision_published: 'Quotation sent',
  changes_requested: 'Changes asked for',
  accepted: 'Quotation accepted',
  declined: 'Quotation declined',
  withdrawn: 'Request withdrawn',
  expired: 'Quotation expired',
  closed: 'Closed by the store',
  order_closed_unpaid: 'Order closed without payment; the quotation is open again',
  review_handled: 'Followed up by the store',
};

// --- Terms ---------------------------------------------------------------------------------

/**
 * The heading a page puts above terms whose `approved` is false. The owner has not approved
 * terms for quotations (decisions D6, D26 and D30), so every quotation carries a draft.
 */
export const QUOTE_TERMS_DRAFT_HEADING = 'Draft terms, not yet approved by the business owner';

/** The terms a revision was published with: a copy, kept with the revision. */
export const quoteTermsSchema = z.object({
  /** For example `draft-1`. */
  version: z.string().min(1),
  /** False for a draft wording: a page then shows `QUOTE_TERMS_DRAFT_HEADING` above it. */
  approved: z.boolean(),
  sentences: z.array(z.string().min(1)).min(1),
});
export type QuoteTerms = z.infer<typeof quoteTermsSchema>;

/** `GET /quotes/rules`: what a request may hold, and the terms a quotation would carry. */
export const quoteRulesSchema = z.object({
  /** The most lines of one request (the store's setting). */
  maxLines: z.int().positive(),
  /** The most packs of one line. */
  maxQuantity: z.int().positive(),
  terms: quoteTermsSchema,
});
export type QuoteRules = z.infer<typeof quoteRulesSchema>;

// --- Asking for a quotation ----------------------------------------------------------------

function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .nullish()
    .transform((value) => (value === undefined || value === null || value === '' ? null : value));
}

const optionalSku = z
  .union([z.literal(''), z.null(), skuSchema])
  .optional()
  .transform((value) => (value === undefined || value === null || value === '' ? null : value));

const optionalDescription = z
  .union([
    z.literal(''),
    z.null(),
    z
      .string()
      .trim()
      .min(3, 'Describe the item in at least 3 characters')
      .max(MAX_QUOTE_LINE_TEXT_LENGTH, `Use at most ${MAX_QUOTE_LINE_TEXT_LENGTH} characters`),
  ])
  .optional()
  .transform((value) => (value === undefined || value === null || value === '' ? null : value));

/** A line names a size by its product code or describes an item: one or the other. */
export function codeOrDescription(
  item: { sku: string | null; description: string | null },
  context: z.RefinementCtx,
): void {
  if (item.sku !== null && item.description !== null) {
    context.addIssue({
      code: 'custom',
      path: ['description'],
      message: 'Give a product code or a description, not both',
    });
  } else if (item.sku === null && item.description === null) {
    context.addIssue({
      code: 'custom',
      path: ['sku'],
      message: 'Give a product code, or describe the item',
    });
  }
}

export const quoteQuantitySchema = z
  .int('Enter a whole number of packs')
  .min(1, 'Enter at least 1')
  .max(MAX_QUOTE_QUANTITY, `Enter at most ${MAX_QUOTE_QUANTITY}`);

/** One line of `POST /quotes`. */
export const quoteRequestItemSchema = z
  .object({
    /** The product code of a size, as its product page shows it. */
    sku: optionalSku,
    /** An item that is not in the catalogue, in the buyer's words. */
    description: optionalDescription,
    /** Packs. */
    quantity: quoteQuantitySchema,
    /** For example a pack size wanted, or where it is to be used. */
    note: optionalText(MAX_QUOTE_LINE_TEXT_LENGTH),
  })
  .superRefine(codeOrDescription);
export type QuoteRequestItem = z.infer<typeof quoteRequestItemSchema>;

/**
 * `POST /quotes`. It names no price and no status. A product code must be that of a size
 * the public may see (one sold on quotation only, out of stock or unavailable included);
 * an unknown code is refused with the line named, and so is the same code twice.
 */
export const quoteRequestSchema = z.object({
  /** Where the goods are to go. */
  deliveryPincode: pincodeSchema,
  note: optionalText(MAX_QUOTE_NOTE_LENGTH),
  items: z
    .array(quoteRequestItemSchema)
    .min(1, 'Add at least one item')
    .max(MAX_QUOTE_LINES, `A request has at most ${MAX_QUOTE_LINES} lines`),
});
export type QuoteRequest = z.infer<typeof quoteRequestSchema>;

// --- What a quotation answers with ---------------------------------------------------------

/**
 * Whether a size named on a quotation can be had now. The first three are the store's
 * stock answer for a size that is on sale (never a number); `unavailable` is a size that is
 * not on sale at present.
 */
export const QUOTE_LINE_AVAILABILITIES = [
  'in_stock',
  'out_of_stock',
  'not_tracked',
  'unavailable',
] as const;
export const quoteLineAvailabilitySchema = z.enum(QUOTE_LINE_AVAILABILITIES);
export type QuoteLineAvailability = z.infer<typeof quoteLineAvailabilitySchema>;

/** What the store knows now of a size that a line names. */
export const quoteLineNowSchema = z.object({
  /** `buy`: the size can be bought directly in the store now. `quote_only`: on quotation only. */
  saleMode: saleModeSchema,
  availability: quoteLineAvailabilitySchema,
  /** The product's page, when the public may see the product now. */
  slug: z.string().nullable(),
});
export type QuoteLineNow = z.infer<typeof quoteLineNowSchema>;

/** `catalogue`: a size of the store, with copies of its code and name. `described`: words. */
export const quoteLineKindSchema = z.enum(['catalogue', 'described']);
export type QuoteLineKind = z.infer<typeof quoteLineKindSchema>;

/** One line of a request, as it was asked for. */
export const quoteItemSchema = z.object({
  /** The line's number within its request, from 1. */
  lineNo: z.int().positive(),
  kind: quoteLineKindSchema,
  /** Copies taken when the request was made. `null` for a described item. */
  sku: z.string().nullable(),
  title: z.string().nullable(),
  variantName: z.string().nullable(),
  pack: packSchema.nullable(),
  /** Sample data: the product is made up. A page must label it. */
  demo: z.boolean(),
  /** The buyer's words. `null` for a size of the catalogue. */
  description: z.string().nullable(),
  /** Packs. */
  quantity: z.int().positive(),
  note: z.string().nullable(),
  /** `null` for a described item. */
  now: quoteLineNowSchema.nullable(),
});
export type QuoteItem = z.infer<typeof quoteItemSchema>;

/** One line of a revision: what the store offers. */
export const quoteRevisionLineSchema = z.object({
  lineNo: z.int().positive(),
  /** The line of the request this answers. `null` for a line staff added. */
  requestLineNo: z.int().positive().nullable(),
  kind: quoteLineKindSchema,
  sku: z.string().nullable(),
  title: z.string().nullable(),
  variantName: z.string().nullable(),
  pack: packSchema.nullable(),
  demo: z.boolean(),
  description: z.string().nullable(),
  /** Packs. */
  quantity: z.int().positive(),
  /** The quoted price of one pack. */
  unitPrice: moneySchema,
  /** `unitPrice` times `quantity`. */
  lineTotal: moneySchema,
  note: z.string().nullable(),
  now: quoteLineNowSchema.nullable(),
});
export type QuoteRevisionLine = z.infer<typeof quoteRevisionLineSchema>;

export const quoteTotalsSchema = z.object({
  subtotal: moneySchema,
  /** `null`: delivery is to be arranged and is not part of the total. */
  delivery: moneySchema.nullable(),
  tax: taxSummarySchema,
  total: moneySchema,
});
export type QuoteTotals = z.infer<typeof quoteTotalsSchema>;

export const quoteDeliverySchema = z.object({
  code: z.string(),
  name: z.string(),
  /** The method was sample data when the revision was published. */
  demo: z.boolean(),
});
export type QuoteDelivery = z.infer<typeof quoteDeliverySchema>;

/** A published revision, as the buyer sees it. A draft is never sent to a buyer. */
export const quoteRevisionSchema = z.object({
  revisionNo: z.int().positive(),
  state: z.enum(['published', 'superseded']),
  publishedAt: z.iso.datetime(),
  /** The moment until which it can be accepted: the end of `validUntilDate` in India. */
  validUntil: z.iso.datetime(),
  /** The last day on which it can be accepted, as `YYYY-MM-DD`. */
  validUntilDate: z.iso.date(),
  /** True when that moment has passed. */
  expired: z.boolean(),
  lines: z.array(quoteRevisionLineSchema).min(1),
  totals: quoteTotalsSchema,
  /** `null`: delivery is to be arranged. No delivery time is ever stated. */
  delivery: quoteDeliverySchema.nullable(),
  terms: quoteTermsSchema,
  noteToBuyer: z.string().nullable(),
  /** The hash of everything above that an acceptance agrees to. Accepting presents it. */
  contentHash: z.string(),
  /** True when a line or the delivery method is sample data. */
  demo: z.boolean(),
});
export type QuoteRevision = z.infer<typeof quoteRevisionSchema>;

/** One published revision in the list of a quotation's revisions. */
export const quoteRevisionSummarySchema = z.object({
  revisionNo: z.int().positive(),
  state: z.enum(['published', 'superseded']),
  publishedAt: z.iso.datetime(),
  validUntil: z.iso.datetime(),
  total: moneySchema,
});
export type QuoteRevisionSummary = z.infer<typeof quoteRevisionSummarySchema>;

/** One step of a quotation's history, as far as its buyer is told. */
export const quoteHistoryEntrySchema = z.object({
  kind: quoteEventKindSchema,
  at: z.iso.datetime(),
  by: orderActorSchema,
  /** The revision the step was about, where there was one. */
  revisionNo: z.int().positive().nullable(),
  /** What the buyer wrote, or the reason staff gave for closing. Notes for staff are left out. */
  note: z.string().nullable(),
});
export type QuoteHistoryEntry = z.infer<typeof quoteHistoryEntrySchema>;

/**
 * Why a quotation that is `quoted` cannot be accepted as things stand. The same codes are
 * the problem codes `POST /me/quotes/:id/accept` answers with.
 */
export const QUOTE_ACCEPT_BLOCKS = [
  'QUOTE_COMPANY_ACCESS',
  'QUOTE_INVALID',
  'QUOTE_LINE_UNAVAILABLE',
  'INSUFFICIENT_STOCK',
] as const;
export const quoteAcceptBlockSchema = z.enum(QUOTE_ACCEPT_BLOCKS);
export type QuoteAcceptBlock = z.infer<typeof quoteAcceptBlockSchema>;

/**
 * What a page needs to offer acceptance, worked out by the server from facts now. The
 * server decides again when the buyer accepts.
 */
export const quoteAcceptanceSchema = z.object({
  /** True when the revision in force could be accepted now. */
  canAccept: z.boolean(),
  /** The revision in force and its hash: `POST …/accept` presents both. `null` while there is none. */
  revisionNo: z.int().positive().nullable(),
  contentHash: z.string().nullable(),
  /** What accepting would lead to now. `null` unless the quotation is `quoted`. */
  expectedOutcome: quoteOutcomeSchema.nullable(),
  /** For `assisted_review`: why the store cannot take it as an order, in words. */
  assistedReasons: z.array(z.string()),
  /** Set when the quotation is `quoted` and cannot be accepted now: why, in words. */
  blocked: z.object({ code: quoteAcceptBlockSchema, message: z.string().min(1) }).nullable(),
});
export type QuoteAcceptance = z.infer<typeof quoteAcceptanceSchema>;

/** What an acceptance recorded. */
export const quoteAcceptedSchema = z.object({
  revisionNo: z.int().positive(),
  outcome: quoteOutcomeSchema,
  acceptedAt: z.iso.datetime(),
  /** The buyer's own purchase-order reference, if one was given. */
  poReference: z.string().nullable(),
  /** The order that was placed, for the outcome `order`. It is paid for like any order. */
  order: z.object({ id: z.uuid(), orderNumber: z.string(), status: orderStatusSchema }).nullable(),
  /** The delivery address given, for the outcome `assisted_review` (an order keeps its own). */
  shipTo: orderAddressSchema.nullable(),
  /** True once staff recorded that they followed an `assisted_review` up. */
  reviewHandled: z.boolean(),
});
export type QuoteAccepted = z.infer<typeof quoteAcceptedSchema>;

/**
 * `POST /quotes`, `GET /me/quotes/:id`, and the answer of accepting, declining, asking for
 * changes and withdrawing.
 */
export const quoteSchema = z.object({
  id: z.uuid(),
  /** The one reference of the quotation, of the form `QR-XXXXX-XXXXX`. */
  quoteNumber: z.string(),
  status: quoteStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deliveryPincode: pincodeSchema,
  note: z.string().nullable(),
  /** The verified business the request was made for. `null`: asked as a private customer. */
  business: businessRefSchema.nullable(),
  items: z.array(quoteItemSchema).min(1),
  /** The revision in force: the latest one published. `null` until staff publish one. */
  currentRevision: quoteRevisionSchema.nullable(),
  /** Every published revision, newest first. */
  revisions: z.array(quoteRevisionSummarySchema),
  /** Oldest first. */
  history: z.array(quoteHistoryEntrySchema).min(1),
  acceptance: quoteAcceptanceSchema,
  /** What the buyer may do now. `accept` is `acceptance.canAccept`. */
  actions: z.object({
    accept: z.boolean(),
    decline: z.boolean(),
    requestChanges: z.boolean(),
    withdraw: z.boolean(),
  }),
  /** Set while the quotation is `accepted`. */
  accepted: quoteAcceptedSchema.nullable(),
  /** True when a line, or the delivery method of the revision in force, is sample data. */
  demo: z.boolean(),
});
export type Quote = z.infer<typeof quoteSchema>;

/**
 * `GET /me/quotes/:id/revisions/:revisionNo`: one published revision in full, with what a
 * page needs to head it. A draft, and a revision of another account's quotation, is a 404.
 */
export const quoteRevisionDocumentSchema = z.object({
  quote: z.object({
    id: z.uuid(),
    quoteNumber: z.string(),
    status: quoteStatusSchema,
    createdAt: z.iso.datetime(),
    deliveryPincode: pincodeSchema,
    business: businessRefSchema.nullable(),
  }),
  /** True when this is the revision in force. */
  current: z.boolean(),
  revision: quoteRevisionSchema,
});
export type QuoteRevisionDocument = z.infer<typeof quoteRevisionDocumentSchema>;

/** Query of `GET /me/quotes`. */
export const quoteListQuerySchema = z.object({
  status: quoteStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
export type QuoteListQuery = z.infer<typeof quoteListQuerySchema>;

/** One quotation in a list. */
export const quoteListItemSchema = z.object({
  id: z.uuid(),
  quoteNumber: z.string(),
  status: quoteStatusSchema,
  createdAt: z.iso.datetime(),
  deliveryPincode: pincodeSchema,
  /** How many lines were asked for, and the name or description of the first. */
  lineCount: z.int().positive(),
  firstLineTitle: z.string(),
  businessName: z.string().nullable(),
  /** The revision in force, its total and its date. `null` until one is published. */
  revisionNo: z.int().positive().nullable(),
  total: moneySchema.nullable(),
  validUntil: z.iso.datetime().nullable(),
  /** Set while the quotation is `accepted`. */
  outcome: quoteOutcomeSchema.nullable(),
  demo: z.boolean(),
});
export type QuoteListItem = z.infer<typeof quoteListItemSchema>;

/** `GET /me/quotes`, newest first. */
export const quotePageSchema = z.object({
  items: z.array(quoteListItemSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(50),
  total: z.int().nonnegative(),
});
export type QuotePage = z.infer<typeof quotePageSchema>;

// --- What a buyer does with a quotation ----------------------------------------------------

const revisionNoSchema = z.int('Name the revision').positive('Name the revision');

/**
 * `POST /me/quotes/:id/accept`, sent with an `Idempotency-Key` header. It names no amount:
 * the revision and its hash say what the buyer agreed to, and `expectedOutcome` what the
 * buyer was told accepting would lead to. Sending it twice with one key accepts once.
 */
export const quoteAcceptSchema = z.object({
  revisionNo: revisionNoSchema,
  /** `acceptance.contentHash` of the quotation the buyer was shown. */
  contentHash: z.string().regex(/^[0-9a-f]{64}$/, 'is not a hash this server made'),
  /** `acceptance.expectedOutcome` of the quotation the buyer was shown. */
  expectedOutcome: quoteOutcomeSchema,
  /** One of the buyer's own addresses, in the PIN code the quotation was made for. */
  shipToAddressId: z.uuid('Choose a delivery address'),
  /** One of the buyer's own addresses, for the bill. `null`: the delivery address. */
  billToAddressId: z
    .union([z.literal(''), z.null(), z.uuid()])
    .optional()
    .transform((value) => (value === undefined || value === null || value === '' ? null : value)),
  /** The buyer's own purchase-order reference, kept with the order or the acceptance. */
  poReference: optionalText(MAX_PO_REFERENCE_LENGTH),
  /** The buyer ticked that they accept the terms shown with the quotation. */
  acceptTerms: z.literal(true, 'Accept the terms to accept the quotation'),
});
export type QuoteAccept = z.infer<typeof quoteAcceptSchema>;

/** `POST /me/quotes/:id/decline` */
export const quoteDeclineSchema = z.object({
  revisionNo: revisionNoSchema,
  /** Why, if the buyer wants to say. Staff read it. */
  reason: optionalText(500),
});
export type QuoteDecline = z.infer<typeof quoteDeclineSchema>;

/** `POST /me/quotes/:id/request-changes` */
export const quoteChangeRequestSchema = z.object({
  revisionNo: revisionNoSchema,
  /** What should change. Staff read it. */
  note: z
    .string()
    .trim()
    .min(5, 'Say what should change, in at least 5 characters')
    .max(MAX_QUOTE_NOTE_LENGTH, `Use at most ${MAX_QUOTE_NOTE_LENGTH} characters`),
});
export type QuoteChangeRequest = z.infer<typeof quoteChangeRequestSchema>;
