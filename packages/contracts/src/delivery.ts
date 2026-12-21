import { z } from 'zod';
import { moneySchema, skuSchema } from './catalogue.js';
import { MAX_PRICE_MINOR } from './catalogue-admin.js';

// Delivery: where the store delivers, by which methods, and what each method costs. All of
// it is configured by staff; the store answers from that configuration and from nothing
// else. It promises no delivery time anywhere: none is configured, so none is stated.

/** An Indian postal code: six digits, the first never zero. */
export const pincodeSchema = z.string().regex(/^[1-9][0-9]{5}$/, 'must be a six-digit PIN code');

/**
 * A group of PIN codes that share delivery charges: small letters and digits joined by
 * single hyphens, such as `bengaluru-city`.
 */
export const deliveryZoneSchema = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be small letters and digits joined by hyphens');

// --- What a visitor is told ---------------------------------------------------------------

/** Query of `GET /delivery/check`. */
export const deliveryCheckQuerySchema = z.object({
  pincode: pincodeSchema,
  /** The size being looked at. With it, the answer says whether its parcel fits each method. */
  sku: skuSchema.optional(),
  /** How many packs of it. One when left out. */
  quantity: z.coerce.number().int().min(1).max(100_000).optional(),
});
export type DeliveryCheckQuery = z.infer<typeof deliveryCheckQuerySchema>;

/**
 * Whether a parcel fits a method. `unknown` when the method has a limit and the store has
 * not recorded the weight or length it would be compared with.
 */
export const PARCEL_FITS = ['yes', 'too_heavy', 'too_long', 'unknown'] as const;
export const parcelFitSchema = z.enum(PARCEL_FITS);
export type ParcelFit = z.infer<typeof parcelFitSchema>;

/**
 * Compares a parcel with a method's limits. A limit that is broken wins over one that cannot
 * be checked; a method without limits takes anything.
 */
export function parcelFit(
  parcel: { weightG: number | null; lengthMm: number | null },
  limits: { maxWeightG: number | null; maxLengthMm: number | null },
): ParcelFit {
  if (limits.maxWeightG !== null && parcel.weightG !== null && parcel.weightG > limits.maxWeightG) {
    return 'too_heavy';
  }
  if (
    limits.maxLengthMm !== null &&
    parcel.lengthMm !== null &&
    parcel.lengthMm > limits.maxLengthMm
  ) {
    return 'too_long';
  }
  const weightUnknown = limits.maxWeightG !== null && parcel.weightG === null;
  const lengthUnknown = limits.maxLengthMm !== null && parcel.lengthMm === null;
  return weightUnknown || lengthUnknown ? 'unknown' : 'yes';
}

/** The charge for orders worth `fromOrderValue` or more, until the next step. */
export const deliveryChargeStepSchema = z.object({
  fromOrderValue: moneySchema,
  charge: moneySchema,
});
export type DeliveryChargeStep = z.infer<typeof deliveryChargeStepSchema>;

/**
 * The step that applies to an order of `orderValueMinor`: the one with the highest starting
 * value the order reaches. `null` when the order is below every step.
 */
export function chargeFor(
  steps: readonly { fromOrderValueMinor: number; chargeMinor: number }[],
  orderValueMinor: number,
): { fromOrderValueMinor: number; chargeMinor: number } | null {
  let best: { fromOrderValueMinor: number; chargeMinor: number } | null = null;
  for (const step of steps) {
    if (step.fromOrderValueMinor > orderValueMinor) continue;
    if (best === null || step.fromOrderValueMinor > best.fromOrderValueMinor) best = step;
  }
  return best;
}

/** One way the store delivers to the PIN code that was asked about. */
export const deliveryOptionSchema = z.object({
  code: z.string().min(1).max(30),
  name: z.string().min(1).max(80),
  /** Sample data: the method or its charges are not the store's real terms. */
  demo: z.boolean(),
  /** Whether the size asked about fits. `null` when the question named no size. */
  fits: parcelFitSchema.nullable(),
  /** The charges staff have set for the PIN code's area, lowest order value first. */
  charges: z.array(deliveryChargeStepSchema).min(1),
});
export type DeliveryOption = z.infer<typeof deliveryOptionSchema>;

/** `GET /delivery/check` */
export const deliveryCheckResponseSchema = z.object({
  pincode: pincodeSchema,
  /** True only for a PIN code that is on the store's list and switched on. */
  serviceable: z.boolean(),
  /** The place the store has on record for the PIN code. `null` when it is not on the list. */
  area: z.object({ city: z.string().min(1).max(80), state: z.string().min(1).max(80) }).nullable(),
  /**
   * True while the entry is sample data: the store has not yet decided where it delivers.
   * A page that shows the answer must label it.
   */
  demo: z.boolean(),
  /**
   * The methods that have a charge set for the PIN code's area. Empty when the store does
   * not deliver there, and when it does but has set no charge yet: a page then says that
   * the charge is not known, never that delivery is free.
   */
  methods: z.array(deliveryOptionSchema),
});
export type DeliveryCheckResponse = z.infer<typeof deliveryCheckResponseSchema>;

// --- PIN codes, for staff -----------------------------------------------------------------

export const adminPincodeSchema = z.object({
  pincode: pincodeSchema,
  city: z.string(),
  state: z.string(),
  zone: z.string().nullable(),
  /** Whether the store delivers there now. */
  active: z.boolean(),
  demo: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type AdminPincode = z.infer<typeof adminPincodeSchema>;

/** Query of `GET /admin/delivery/pincodes`. */
export const adminPincodeListQuerySchema = z.object({
  /** The first digits of a PIN code, or part of a city's name. */
  q: z.string().trim().min(1).max(80).optional(),
  zone: deliveryZoneSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminPincodeListQuery = z.infer<typeof adminPincodeListQuerySchema>;

/** One area and how many PIN codes are in it. */
export const deliveryZoneSummarySchema = z.object({
  zone: z.string(),
  pincodes: z.int().nonnegative(),
});
export type DeliveryZoneSummary = z.infer<typeof deliveryZoneSummarySchema>;

/** `GET /admin/delivery/pincodes`, by PIN code. */
export const adminPincodePageSchema = z.object({
  items: z.array(adminPincodeSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
  /** Every area in use, whatever the filter. */
  zones: z.array(deliveryZoneSummarySchema),
});
export type AdminPincodePage = z.infer<typeof adminPincodePageSchema>;

/** The most PIN codes one request may add. */
export const MAX_PINCODES_PER_REQUEST = 200;

const placeName = z.string().trim().min(2).max(80);

/** Body of `POST /admin/delivery/pincodes`: PIN codes of one place, added together. */
export const pincodesAddSchema = z.object({
  pincodes: z
    .array(pincodeSchema)
    .min(1, 'Enter at least one PIN code')
    .max(MAX_PINCODES_PER_REQUEST, `Add at most ${MAX_PINCODES_PER_REQUEST} PIN codes at a time`)
    .refine((list) => new Set(list).size === list.length, 'A PIN code is listed twice'),
  city: placeName,
  state: placeName,
  zone: deliveryZoneSchema,
});
export type PincodesAdd = z.infer<typeof pincodesAddSchema>;

/** Answer of `POST /admin/delivery/pincodes`. A PIN code already on the list is left alone. */
export const pincodesAddedSchema = z.object({
  added: z.array(pincodeSchema),
  alreadyListed: z.array(pincodeSchema),
});
export type PincodesAdded = z.infer<typeof pincodesAddedSchema>;

/** Body of `PATCH /admin/delivery/pincodes/:pincode`. */
export const pincodeUpdateSchema = z.object({
  city: placeName,
  state: placeName,
  zone: deliveryZoneSchema,
  active: z.boolean(),
});
export type PincodeUpdate = z.infer<typeof pincodeUpdateSchema>;

/**
 * Reads PIN codes as a person types or pastes them: separated by spaces, commas, semicolons
 * or new lines. Returns them in the order given, each once; `invalid` holds what is not a
 * PIN code.
 */
export function readPincodes(text: string): { pincodes: string[]; invalid: string[] } {
  const pincodes: string[] = [];
  const invalid: string[] = [];
  for (const piece of text.split(/[\s,;]+/)) {
    if (piece === '') continue;
    if (!pincodeSchema.safeParse(piece).success) {
      if (!invalid.includes(piece)) invalid.push(piece);
    } else if (!pincodes.includes(piece)) {
      pincodes.push(piece);
    }
  }
  return { pincodes, invalid };
}

// --- Methods and charges, for staff -------------------------------------------------------

export const DELIVERY_METHOD_STATUSES = ['active', 'inactive'] as const;
export const deliveryMethodStatusSchema = z.enum(DELIVERY_METHOD_STATUSES);
export type DeliveryMethodStatus = z.infer<typeof deliveryMethodStatusSchema>;

export const DELIVERY_METHOD_STATUS_LABELS: Record<DeliveryMethodStatus, string> = {
  active: 'Offered',
  inactive: 'Not offered',
};

/** A method's own short code: capitals and digits joined by single hyphens. */
export const deliveryMethodCodeSchema = z
  .string()
  .min(2)
  .max(30)
  .regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/, 'must be capitals and digits joined by single hyphens');

/** The heaviest parcel a method may be set to take: ten tonnes. */
export const MAX_PARCEL_WEIGHT_G = 10_000_000;
/** The longest parcel a method may be set to take: twenty metres. */
export const MAX_PARCEL_LENGTH_MM = 20_000;
/** The highest delivery charge the store accepts: one lakh rupees. */
export const MAX_DELIVERY_CHARGE_MINOR = 10_000_000;

export const adminDeliveryRateSchema = z.object({
  id: z.uuid(),
  zone: z.string(),
  /** Orders worth this much or more pay `chargeMinor`, until the next step. In paise. */
  minOrderMinor: z.int().nonnegative(),
  /** In paise. Zero is a deliberate "no charge". */
  chargeMinor: z.int().nonnegative(),
});
export type AdminDeliveryRate = z.infer<typeof adminDeliveryRateSchema>;

const methodFields = {
  id: z.uuid(),
  code: deliveryMethodCodeSchema,
  name: z.string(),
  /** The heaviest parcel it takes, in grams. `null` for no limit. */
  maxWeightG: z.int().positive().nullable(),
  /** The longest parcel it takes, in millimetres. `null` for no limit. */
  maxLengthMm: z.int().positive().nullable(),
  status: deliveryMethodStatusSchema,
  demo: z.boolean(),
  sortOrder: z.int(),
};

export const adminDeliveryMethodSchema = z.object({
  ...methodFields,
  /** How many charges are set for it, over every area. */
  rates: z.int().nonnegative(),
});
export type AdminDeliveryMethod = z.infer<typeof adminDeliveryMethodSchema>;

/** `GET /admin/delivery/methods`, in the order customers will see them. */
export const adminDeliveryMethodListSchema = z.object({
  items: z.array(adminDeliveryMethodSchema),
});
export type AdminDeliveryMethodList = z.infer<typeof adminDeliveryMethodListSchema>;

/** `GET /admin/delivery/methods/:id`: the method and its charges, by area and order value. */
export const adminDeliveryMethodDetailSchema = z.object({
  ...methodFields,
  rates: z.array(adminDeliveryRateSchema),
  /** Every area that has a PIN code, to choose from when setting a charge. */
  zones: z.array(deliveryZoneSummarySchema),
});
export type AdminDeliveryMethodDetail = z.infer<typeof adminDeliveryMethodDetailSchema>;

const methodWording = {
  name: z.string().trim().min(2).max(80),
  maxWeightG: z.int().min(1).max(MAX_PARCEL_WEIGHT_G).nullish(),
  maxLengthMm: z.int().min(1).max(MAX_PARCEL_LENGTH_MM).nullish(),
  sortOrder: z.int().min(0).max(999).default(0),
};

/** Body of `POST /admin/delivery/methods`. The code cannot be changed afterwards. */
export const deliveryMethodCreateSchema = z.object({
  code: deliveryMethodCodeSchema,
  ...methodWording,
});
export type DeliveryMethodCreate = z.infer<typeof deliveryMethodCreateSchema>;

/** Body of `PATCH /admin/delivery/methods/:id`. */
export const deliveryMethodUpdateSchema = z.object({
  ...methodWording,
  status: deliveryMethodStatusSchema,
});
export type DeliveryMethodUpdate = z.infer<typeof deliveryMethodUpdateSchema>;

/**
 * Body of `PUT /admin/delivery/methods/:id/rates`: the charge for one area from one order
 * value. Sending the same area and order value again replaces the charge.
 */
export const deliveryRateSetSchema = z.object({
  zone: deliveryZoneSchema,
  minOrderMinor: z.int().min(0).max(MAX_PRICE_MINOR).default(0),
  chargeMinor: z.int().min(0).max(MAX_DELIVERY_CHARGE_MINOR),
});
export type DeliveryRateSet = z.infer<typeof deliveryRateSetSchema>;
