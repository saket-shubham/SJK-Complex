import { z } from 'zod';
import { publicPriceTierSchema } from './catalogue.js';
import { emailSchema, phoneSchema } from './identity.js';

// Business accounts: a company applies, a member of staff verifies it, and only then do its
// members count as business buyers.

/**
 *   submitted   waiting for a member of staff to look at it
 *   approved    verified; its active members are business buyers
 *   rejected    not verified; the applicant can correct the details and send them again
 *   suspended   was approved and has been switched off by staff
 */
export const BUSINESS_STATUSES = ['submitted', 'approved', 'rejected', 'suspended'] as const;
export const businessStatusSchema = z.enum(BUSINESS_STATUSES);
export type BusinessStatus = z.infer<typeof businessStatusSchema>;

export const BUSINESS_STATUS_LABELS: Record<BusinessStatus, string> = {
  submitted: 'Waiting for review',
  approved: 'Verified',
  rejected: 'Changes needed',
  suspended: 'Suspended',
};

export const BUSINESS_TYPES = [
  'proprietorship',
  'partnership',
  'llp',
  'private_limited',
  'public_limited',
  'trust_or_society',
  'government',
  'other',
] as const;
export const businessTypeSchema = z.enum(BUSINESS_TYPES, 'Choose the kind of organisation');
export type BusinessType = z.infer<typeof businessTypeSchema>;

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  proprietorship: 'Sole proprietorship',
  partnership: 'Partnership',
  llp: 'Limited liability partnership (LLP)',
  private_limited: 'Private limited company',
  public_limited: 'Public limited company',
  trust_or_society: 'Trust or society',
  government: 'Government body',
  other: 'Other',
};

const GSTIN_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The check character a GSTIN must end with, worked out from its first fourteen characters. */
export function gstinCheckCharacter(firstFourteen: string): string {
  let sum = 0;
  for (let index = 0; index < 14; index += 1) {
    const value = GSTIN_ALPHABET.indexOf(firstFourteen.charAt(index));
    const product = value * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_ALPHABET.charAt((36 - (sum % 36)) % 36);
}

/**
 * True when the text has the shape of a GSTIN and its check character is right. This catches
 * typing mistakes. It does not show that the number is registered or belongs to the applicant:
 * that is what the review by staff is for.
 */
export function isWellFormedGstin(value: string): boolean {
  return GSTIN_PATTERN.test(value) && gstinCheckCharacter(value.slice(0, 14)) === value.charAt(14);
}

/** A GST identification number, in upper case without spaces. */
export const gstinSchema = z
  .string()
  .transform((value) => value.replace(/\s/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .refine(isWellFormedGstin, 'Enter the 15-character GSTIN exactly as on the certificate'),
  );

/** `POST /business-applications` and `PUT /me/business` */
export const businessApplicationSchema = z.object({
  /** The registered name, as on the GST certificate or other registration. */
  legalName: z
    .string()
    .trim()
    .min(2, 'Enter the registered name of the business')
    .max(160, 'Use at most 160 characters'),
  /** The name the business trades under, when it differs. */
  tradeName: z
    .string()
    .trim()
    .max(160, 'Use at most 160 characters')
    .nullish()
    .transform((value) => (value === undefined || value === null || value === '' ? null : value)),
  businessType: businessTypeSchema,
  /** Optional: a business below the GST threshold has none. */
  gstin: z
    .union([z.literal(''), z.null(), gstinSchema])
    .optional()
    .transform((value) => (value === undefined || value === null || value === '' ? null : value)),
  contactPhone: phoneSchema,
});
export type BusinessApplication = z.infer<typeof businessApplicationSchema>;

export const businessSchema = z.object({
  id: z.uuid(),
  legalName: z.string(),
  tradeName: z.string().nullable(),
  businessType: businessTypeSchema,
  gstin: z.string().nullable(),
  contactPhone: z.string(),
  status: businessStatusSchema,
  submittedAt: z.iso.datetime(),
  reviewedAt: z.iso.datetime().nullable(),
  /** What staff wrote when they last decided. Shown to the applicant. */
  reviewNote: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Business = z.infer<typeof businessSchema>;

export const membershipRoleSchema = z.enum(['owner', 'buyer']);
export type MembershipRole = z.infer<typeof membershipRoleSchema>;

/**
 * Which prices and catalogue entries a person may see.
 *
 *   all       what every visitor sees
 *   business  also what is reserved for verified businesses
 *
 * The server works this out on every request from the database. It is `business` only for an
 * active member of a business whose status is `approved`; applying is not enough.
 */
export const pricingAudienceSchema = z.enum(['all', 'business']);
export type PricingAudience = z.infer<typeof pricingAudienceSchema>;

/** A business by its reference and its registered name. */
export const businessRefSchema = z.object({ id: z.uuid(), name: z.string() });
export type BusinessRef = z.infer<typeof businessRefSchema>;

/**
 * For whom a cart or a checkout was priced (Phase 9). `business` with the verified business
 * the buyer is an active member of: the prices kept for verified businesses were applied
 * where they are lower, and an order would be placed for that business. Otherwise `all`
 * and no business.
 */
export const buyingAsSchema = z.object({
  audience: pricingAudienceSchema,
  business: businessRefSchema.nullable(),
});
export type BuyingAs = z.infer<typeof buyingAsSchema>;

/**
 * `GET /catalogue/products/:slug/business-prices`: the quantity prices kept for verified
 * businesses, of each size of a product that is sold directly. Sent only to a signed-in,
 * active member of an approved business; anybody else is told `audience: 'all'` and gets no
 * price at all.
 */
export const businessPricesSchema = z.object({
  audience: pricingAudienceSchema,
  business: businessRefSchema.nullable(),
  /** Only the sizes that have such a price. Empty for anybody who is not a business buyer. */
  sizes: z.array(
    z.object({
      sku: z.string(),
      /** From which quantity each price of one pack applies, lowest quantity first. */
      priceTiers: z.array(publicPriceTierSchema).min(1),
    }),
  ),
});
export type BusinessPrices = z.infer<typeof businessPricesSchema>;

/** `GET /me/business` */
export const myBusinessResponseSchema = z.object({
  business: businessSchema.nullable(),
  membershipRole: membershipRoleSchema.nullable(),
  pricingAudience: pricingAudienceSchema,
});
export type MyBusinessResponse = z.infer<typeof myBusinessResponseSchema>;

// --- Staff ---------------------------------------------------------------------------------

const pageNumber = z.coerce.number().int().min(1).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(25);

/** Query of `GET /admin/businesses`. */
export const adminBusinessListQuerySchema = z.object({
  status: businessStatusSchema.optional(),
  /** Part of the legal name or of the trading name, in any case, or a whole GSTIN. */
  q: z.string().trim().min(1).max(160).optional(),
  page: pageNumber,
  pageSize,
});
export type AdminBusinessListQuery = z.infer<typeof adminBusinessListQuerySchema>;

export const businessMemberSchema = z.object({
  userId: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  role: membershipRoleSchema,
  since: z.iso.datetime(),
});
export type BusinessMember = z.infer<typeof businessMemberSchema>;

export const adminBusinessSchema = businessSchema.extend({
  members: z.array(businessMemberSchema),
});
export type AdminBusiness = z.infer<typeof adminBusinessSchema>;

/** `GET /admin/businesses` */
export const adminBusinessPageSchema = z.object({
  items: z.array(adminBusinessSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type AdminBusinessPage = z.infer<typeof adminBusinessPageSchema>;

/**
 * What staff may decide, and from which status:
 *
 *   approve    submitted -> approved
 *   reject     submitted -> rejected
 *   suspend    approved  -> suspended
 *   reinstate  suspended -> approved
 */
export const BUSINESS_DECISIONS = ['approve', 'reject', 'suspend', 'reinstate'] as const;
export const businessDecisionSchema = z.enum(BUSINESS_DECISIONS);
export type BusinessDecision = z.infer<typeof businessDecisionSchema>;

/** `POST /admin/businesses/:id/review` */
export const businessReviewRequestSchema = z.object({
  decision: businessDecisionSchema,
  /** Shown to the applicant and kept in the audit log. */
  note: z
    .string()
    .trim()
    .min(5, 'Write a note of at least 5 characters')
    .max(500, 'Use at most 500 characters'),
});
export type BusinessReviewRequest = z.infer<typeof businessReviewRequestSchema>;

/** `POST /admin/businesses/:id/members`: add an existing account as a buyer. */
export const addBusinessMemberRequestSchema = z.object({ email: emailSchema });
export type AddBusinessMemberRequest = z.infer<typeof addBusinessMemberRequestSchema>;
