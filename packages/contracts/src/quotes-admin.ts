import { z } from 'zod';
import { businessStatusSchema } from './business.js';
import { moneySchema, saleModeSchema, skuSchema } from './catalogue.js';
import { MAX_PRICE_MINOR } from './catalogue-admin.js';
import { orderActorSchema } from './checkout.js';
import { MAX_DELIVERY_CHARGE_MINOR, pincodeSchema } from './delivery.js';
import { reasonSchema, type StaffRole } from './identity.js';
import {
  MAX_QUOTE_LINES,
  MAX_QUOTE_LINE_TEXT_LENGTH,
  MAX_QUOTE_NOTE_LENGTH,
  codeOrDescription,
  quoteAcceptBlockSchema,
  quoteAcceptedSchema,
  quoteDeliverySchema,
  quoteEventKindSchema,
  quoteItemSchema,
  quoteLineAvailabilitySchema,
  quoteOutcomeSchema,
  quoteQuantitySchema,
  quoteRevisionLineSchema,
  quoteRevisionStateSchema,
  quoteStatusSchema,
  quoteTermsSchema,
  quoteTotalsSchema,
} from './quotes.js';

// Quotations as staff see them.
//
// Sales staff and administrators write quotations; order and support staff read them. A
// revision is a draft until it is published, and from then on it cannot be changed: a
// correction is a new revision. Staff type the price of one pack and the delivery charge;
// every total is worked out by the server. Closing a request and recording that an
// acceptance was followed up take a reason or a note, and every change writes an audit entry.

/** Who may read quotations in the back office. */
export const QUOTE_READ_ROLES = [
  'staff_sales',
  'staff_orders',
  'staff_support',
  'admin',
] as const satisfies readonly StaffRole[];
/** Who may write, publish and close quotations (decision D31). */
export const QUOTE_WRITE_ROLES = ['staff_sales', 'admin'] as const satisfies readonly StaffRole[];

// --- The queue -----------------------------------------------------------------------------

/**
 * Narrows the accepted quotations:
 *
 *   to_follow_up  accepted without an order, and staff have not yet recorded a follow-up
 *   with_order    accepted with an order
 */
export const ACCEPTED_QUOTE_VIEWS = ['to_follow_up', 'with_order'] as const;
export const acceptedQuoteViewSchema = z.enum(ACCEPTED_QUOTE_VIEWS);
export type AcceptedQuoteView = z.infer<typeof acceptedQuoteViewSchema>;

export const ACCEPTED_QUOTE_VIEW_LABELS: Record<AcceptedQuoteView, string> = {
  to_follow_up: 'Accepted, to follow up',
  with_order: 'Accepted, with an order',
};

/** Query of `GET /admin/quotes`. */
export const adminQuoteListQuerySchema = z.object({
  status: quoteStatusSchema.optional(),
  /** Only accepted quotations of this kind. It takes the place of `status`. */
  accepted: acceptedQuoteViewSchema.optional(),
  /** Part of a quotation reference. */
  q: z.string().trim().min(1).max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminQuoteListQuery = z.infer<typeof adminQuoteListQuerySchema>;

export const adminQuoteListItemSchema = z.object({
  id: z.uuid(),
  quoteNumber: z.string(),
  status: quoteStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  requesterName: z.string(),
  businessName: z.string().nullable(),
  deliveryPincode: pincodeSchema,
  lineCount: z.int().positive(),
  /** The revision in force, its total and its date. `null` until one is published. */
  revisionNo: z.int().positive().nullable(),
  total: moneySchema.nullable(),
  validUntil: z.iso.datetime().nullable(),
  /** True while a draft waits to be published. */
  hasDraft: z.boolean(),
  /** Set while the quotation is `accepted`. */
  outcome: quoteOutcomeSchema.nullable(),
  /** True for an acceptance without an order that staff have not yet followed up. */
  toFollowUp: z.boolean(),
  demo: z.boolean(),
});
export type AdminQuoteListItem = z.infer<typeof adminQuoteListItemSchema>;

/** `GET /admin/quotes`, the oldest request that still waits first. */
export const adminQuotePageSchema = z.object({
  items: z.array(adminQuoteListItemSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
  /** How many quotations stand where staff have something to do, whatever the filter. */
  counts: z.object({
    submitted: z.int().nonnegative(),
    changesRequested: z.int().nonnegative(),
    toFollowUp: z.int().nonnegative(),
  }),
});
export type AdminQuotePage = z.infer<typeof adminQuotePageSchema>;

// --- One quotation -------------------------------------------------------------------------

/**
 * What the store knows now of a size a line names, for the member of staff who prices it.
 * The prices are for the line's quantity. A supplier's cost is never part of this.
 */
export const adminQuoteLineNowSchema = z.object({
  saleMode: saleModeSchema,
  availability: quoteLineAvailabilitySchema,
  slug: z.string().nullable(),
  /** The product, for a link to its page in the back office. */
  productId: z.uuid(),
  /** The price of one pack for every buyer at this quantity. `null`: the size has no price. */
  ordinaryPrice: moneySchema.nullable(),
  /** The price of one pack kept for verified businesses at this quantity, if there is one. */
  businessPrice: moneySchema.nullable(),
});
export type AdminQuoteLineNow = z.infer<typeof adminQuoteLineNowSchema>;

export const adminQuoteItemSchema = quoteItemSchema.extend({
  now: adminQuoteLineNowSchema.nullable(),
});
export type AdminQuoteItem = z.infer<typeof adminQuoteItemSchema>;

export const adminQuoteRevisionLineSchema = quoteRevisionLineSchema.extend({
  now: adminQuoteLineNowSchema.nullable(),
});
export type AdminQuoteRevisionLine = z.infer<typeof adminQuoteRevisionLineSchema>;

/** A revision as staff see it: a draft as well. */
export const adminQuoteRevisionSchema = z.object({
  revisionNo: z.int().positive(),
  state: quoteRevisionStateSchema,
  /** `null` only for a draft that has no date yet. */
  validUntil: z.iso.datetime().nullable(),
  validUntilDate: z.iso.date().nullable(),
  expired: z.boolean(),
  /** A draft may have no line yet. */
  lines: z.array(adminQuoteRevisionLineSchema),
  totals: quoteTotalsSchema,
  delivery: quoteDeliverySchema.nullable(),
  terms: quoteTermsSchema,
  noteToBuyer: z.string().nullable(),
  /** The member of staff who wrote it, and who published it. */
  preparedBy: z.string().nullable(),
  preparedAt: z.iso.datetime(),
  publishedBy: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  contentHash: z.string().nullable(),
  /**
   * When it was last saved. Publishing a draft presents this, so that a draft somebody
   * changed in between is not published unseen.
   */
  updatedAt: z.iso.datetime(),
  demo: z.boolean(),
});
export type AdminQuoteRevision = z.infer<typeof adminQuoteRevisionSchema>;

export const adminQuoteHistoryEntrySchema = z.object({
  kind: quoteEventKindSchema,
  at: z.iso.datetime(),
  by: orderActorSchema,
  /** The member of staff, for a step staff took. */
  actorName: z.string().nullable(),
  revisionNo: z.int().positive().nullable(),
  note: z.string().nullable(),
});
export type AdminQuoteHistoryEntry = z.infer<typeof adminQuoteHistoryEntrySchema>;

/** `GET /admin/quotes/:id` and the answer of every staff action on a quotation. */
export const adminQuoteSchema = z.object({
  id: z.uuid(),
  quoteNumber: z.string(),
  status: quoteStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deliveryPincode: pincodeSchema,
  note: z.string().nullable(),
  /** The account that asked. */
  requester: z.object({ id: z.uuid(), fullName: z.string(), email: z.string() }),
  /**
   * The business the request was made for, and whether the requester may still act for it
   * (an active member of a business that is approved). An acceptance is refused otherwise.
   */
  business: z
    .object({
      id: z.uuid(),
      name: z.string(),
      status: businessStatusSchema,
      requesterMayAct: z.boolean(),
    })
    .nullable(),
  /** Where the goods are to go, as far as the store's list of PIN codes says. */
  deliveryArea: z.object({
    /** True only for a PIN code that is on the store's list and switched on. */
    serviceable: z.boolean(),
    city: z.string().nullable(),
    state: z.string().nullable(),
    demo: z.boolean(),
  }),
  items: z.array(adminQuoteItemSchema).min(1),
  /** Every revision, the draft included, newest first. */
  revisions: z.array(adminQuoteRevisionSchema),
  /** Oldest first. */
  history: z.array(adminQuoteHistoryEntrySchema).min(1),
  accepted: quoteAcceptedSchema
    .extend({
      reviewHandledAt: z.iso.datetime().nullable(),
      reviewHandledBy: z.string().nullable(),
      reviewNote: z.string().nullable(),
    })
    .nullable(),
  /**
   * What would happen if the buyer accepted the revision in force now. `null` unless the
   * quotation is `quoted`.
   */
  acceptancePreview: z
    .object({
      expectedOutcome: quoteOutcomeSchema,
      /** For `assisted_review`: why the store's checkout cannot take it, in words. */
      assistedReasons: z.array(z.string()),
      /** Why the buyer could not accept it now, if anything stands in the way. */
      blocked: z.object({ code: quoteAcceptBlockSchema, message: z.string().min(1) }).nullable(),
    })
    .nullable(),
  /**
   * True when the figures of the revision in force no longer add up to what was published.
   * It cannot be accepted: publish a new revision.
   */
  needsNewRevision: z.boolean(),
  /** The delivery methods a draft may name: those that are switched on. */
  deliveryMethods: z.array(quoteDeliverySchema),
  rules: z.object({
    maxLines: z.int().positive(),
    maxQuantity: z.int().positive(),
    /** The most days from today a quotation may stay valid. */
    maxValidityDays: z.int().positive(),
    /** The first and the last day a draft may name, as `YYYY-MM-DD` (India). */
    earliestValidUntilDate: z.iso.date(),
    latestValidUntilDate: z.iso.date(),
  }),
  /** The terms a revision published now would carry. */
  terms: quoteTermsSchema,
  /** What may be done to the quotation as it stands. The server decides again when asked. */
  actions: z.object({
    saveDraft: z.boolean(),
    publish: z.boolean(),
    close: z.boolean(),
    markReviewHandled: z.boolean(),
  }),
  demo: z.boolean(),
});
export type AdminQuote = z.infer<typeof adminQuoteSchema>;

// --- Writing a quotation -------------------------------------------------------------------

function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .nullish()
    .transform((value) => (value === undefined || value === null || value === '' ? null : value));
}

/** The price of one pack on a quotation: whole paise, above zero. */
export const quoteUnitPriceMinorSchema = z
  .int('must be a whole number of paise')
  .min(1, 'Enter a price above zero')
  .max(MAX_PRICE_MINOR, 'is more than the store accepts for one pack');

/** One line of `PUT /admin/quotes/:id/draft`. */
export const quoteDraftItemSchema = z
  .object({
    /** The line of the request this answers, if it answers one. */
    requestLineNo: z
      .int()
      .positive()
      .nullish()
      .transform((value) => value ?? null),
    /** A size of the store by its product code (one sold on quotation only included). */
    sku: z
      .union([z.literal(''), z.null(), skuSchema])
      .optional()
      .transform((value) => (value === undefined || value === null || value === '' ? null : value)),
    /** An item that is not in the catalogue, in words. */
    description: z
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
      .transform((value) => (value === undefined || value === null || value === '' ? null : value)),
    /** Packs. */
    quantity: quoteQuantitySchema,
    /** The quoted price of one pack, in paise. */
    unitPriceMinor: quoteUnitPriceMinorSchema,
    note: optionalText(MAX_QUOTE_LINE_TEXT_LENGTH),
  })
  .superRefine(codeOrDescription);
export type QuoteDraftItem = z.infer<typeof quoteDraftItemSchema>;

/**
 * `PUT /admin/quotes/:id/draft`: writes the draft of the next revision, replacing the one
 * that was there. Nothing reaches the buyer until it is published. The request names the
 * price of one pack and the delivery charge; the line totals and the total are worked out
 * by the server.
 */
export const quoteDraftSchema = z.object({
  /** The last day on which the quotation can be accepted, as `YYYY-MM-DD` (India). */
  validUntil: z.iso.date('Choose the last day the quotation can be accepted'),
  noteToBuyer: optionalText(MAX_QUOTE_NOTE_LENGTH),
  /**
   * A delivery method that is switched on, and what delivery costs. `null`: delivery is to
   * be arranged, and an acceptance then goes to staff instead of making an order.
   */
  delivery: z
    .object({
      methodCode: z.string().min(1, 'Choose a delivery method').max(30),
      chargeMinor: z
        .int('must be a whole number of paise')
        .min(0, 'A charge cannot be below zero')
        .max(MAX_DELIVERY_CHARGE_MINOR, 'is more than the store accepts for a delivery'),
    })
    .nullable(),
  /** A draft may be saved without a line; it is published with at least one. */
  items: z
    .array(quoteDraftItemSchema)
    .max(MAX_QUOTE_LINES, `A quotation has at most ${MAX_QUOTE_LINES} lines`),
});
export type QuoteDraft = z.infer<typeof quoteDraftSchema>;

/** `POST /admin/quotes/:id/publish` */
export const quotePublishSchema = z.object({
  /** The number of the draft. */
  revisionNo: z.int().positive(),
  /** `updatedAt` of the draft the member of staff was shown. */
  draftUpdatedAt: z.iso.datetime(),
});
export type QuotePublish = z.infer<typeof quotePublishSchema>;

/** `POST /admin/quotes/:id/close`. The reason is sent to the buyer. */
export const quoteCloseSchema = z.object({ reason: reasonSchema });
export type QuoteClose = z.infer<typeof quoteCloseSchema>;

/**
 * `POST /admin/quotes/:id/review-handled`: records that an acceptance without an order was
 * followed up. The note is for staff and is not shown to the buyer.
 */
export const quoteReviewHandledSchema = z.object({
  note: z
    .string()
    .trim()
    .min(5, 'Write a note of at least 5 characters')
    .max(500, 'Use at most 500 characters'),
});
export type QuoteReviewHandled = z.infer<typeof quoteReviewHandledSchema>;
