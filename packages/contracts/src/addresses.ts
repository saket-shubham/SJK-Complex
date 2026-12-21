import { z } from 'zod';
import { fullNameSchema, phoneSchema } from './identity.js';

// Addresses saved to an account. The store delivers within India only, so the country is
// fixed and the state is one of the list below.

/** States and union territories of India, with their ISO 3166-2:IN codes. */
export const INDIAN_STATES = [
  { code: 'AN', name: 'Andaman and Nicobar Islands' },
  { code: 'AP', name: 'Andhra Pradesh' },
  { code: 'AR', name: 'Arunachal Pradesh' },
  { code: 'AS', name: 'Assam' },
  { code: 'BR', name: 'Bihar' },
  { code: 'CH', name: 'Chandigarh' },
  { code: 'CG', name: 'Chhattisgarh' },
  { code: 'DH', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: 'DL', name: 'Delhi' },
  { code: 'GA', name: 'Goa' },
  { code: 'GJ', name: 'Gujarat' },
  { code: 'HR', name: 'Haryana' },
  { code: 'HP', name: 'Himachal Pradesh' },
  { code: 'JK', name: 'Jammu and Kashmir' },
  { code: 'JH', name: 'Jharkhand' },
  { code: 'KA', name: 'Karnataka' },
  { code: 'KL', name: 'Kerala' },
  { code: 'LA', name: 'Ladakh' },
  { code: 'LD', name: 'Lakshadweep' },
  { code: 'MP', name: 'Madhya Pradesh' },
  { code: 'MH', name: 'Maharashtra' },
  { code: 'MN', name: 'Manipur' },
  { code: 'ML', name: 'Meghalaya' },
  { code: 'MZ', name: 'Mizoram' },
  { code: 'NL', name: 'Nagaland' },
  { code: 'OD', name: 'Odisha' },
  { code: 'PY', name: 'Puducherry' },
  { code: 'PB', name: 'Punjab' },
  { code: 'RJ', name: 'Rajasthan' },
  { code: 'SK', name: 'Sikkim' },
  { code: 'TN', name: 'Tamil Nadu' },
  { code: 'TS', name: 'Telangana' },
  { code: 'TR', name: 'Tripura' },
  { code: 'UP', name: 'Uttar Pradesh' },
  { code: 'UK', name: 'Uttarakhand' },
  { code: 'WB', name: 'West Bengal' },
] as const;

export type IndianStateCode = (typeof INDIAN_STATES)[number]['code'];

const STATE_CODES = INDIAN_STATES.map((state) => state.code) as [
  IndianStateCode,
  ...IndianStateCode[],
];

export const stateCodeSchema = z.enum(STATE_CODES, 'Choose a state or union territory');

/** The name of a state, for display. */
export function stateName(code: string): string {
  return INDIAN_STATES.find((state) => state.code === code)?.name ?? code;
}

/** An Indian PIN code: six digits, the first never zero. */
export const pinCodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');

/** Turns an empty or missing optional text into `null`, and trims the rest. */
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .nullish()
    .transform((value) => (value === undefined || value === null || value === '' ? null : value));
}

/** How many addresses one account may keep. */
export const MAX_ADDRESSES = 20;

/** `POST /me/addresses` and `PUT /me/addresses/:id` */
export const addressInputSchema = z.object({
  /** The customer's own name for the address: "Home", "Site office". */
  label: optionalText(40),
  /** Who receives the delivery. */
  fullName: fullNameSchema,
  phone: phoneSchema,
  line1: z
    .string()
    .trim()
    .min(3, 'Enter the building and street')
    .max(120, 'Use at most 120 characters'),
  line2: optionalText(120),
  landmark: optionalText(80),
  city: z.string().trim().min(2, 'Enter the city or town').max(80, 'Use at most 80 characters'),
  state: stateCodeSchema,
  pinCode: pinCodeSchema,
  /** Makes this the address offered first for deliveries. The previous default loses the mark. */
  isDefaultShipping: z.boolean().default(false),
  isDefaultBilling: z.boolean().default(false),
});
export type AddressInput = z.infer<typeof addressInputSchema>;

export const addressSchema = z.object({
  id: z.uuid(),
  label: z.string().nullable(),
  fullName: z.string(),
  phone: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  landmark: z.string().nullable(),
  city: z.string(),
  state: stateCodeSchema,
  pinCode: z.string(),
  country: z.literal('IN'),
  isDefaultShipping: z.boolean(),
  isDefaultBilling: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Address = z.infer<typeof addressSchema>;

/** `GET /me/addresses` */
export const addressListResponseSchema = z.object({ items: z.array(addressSchema) });
export type AddressListResponse = z.infer<typeof addressListResponseSchema>;
