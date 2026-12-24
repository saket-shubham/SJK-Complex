import { z } from 'zod';
import { buyingAsSchema } from './business.js';
import { moneySchema, packSchema, skuSchema } from './catalogue.js';
import {
  deliveryOptionSchema,
  pincodeSchema,
  type DeliveryChargeStep,
  type ParcelFit,
} from './delivery.js';

// The cart: what a visitor means to buy. It holds product codes and quantities and nothing
// else. Every price in an answer is worked out by the server at the moment of the answer;
// a cart never stores a price to charge, and nothing a browser sends can set one.

/**
 * The cookie that names a visitor's cart before they sign in. Like the session cookie it
 * holds a random token of which the server stores only a hash, and scripts cannot read it.
 */
export const CART_COOKIE_NAMES = { http: 'cart', https: '__Host-cart' } as const;

/** How many different sizes one cart may hold. */
export const MAX_CART_LINES = 50;
/** The most packs of one size in one cart. */
export const MAX_LINE_QUANTITY = 9_999;

// --- The rules of a quantity ---------------------------------------------------------------

export const QUANTITY_PROBLEMS = ['BELOW_MINIMUM', 'OFF_STEP', 'ABOVE_MAXIMUM'] as const;
export type QuantityProblem = (typeof QUANTITY_PROBLEMS)[number];

export interface QuantityRule {
  /** Fewest packs in one order. */
  minQuantity: number;
  /** Packs are ordered in multiples of this, counted from the minimum. */
  quantityStep: number;
}

/**
 * What is wrong with ordering `quantity` packs of a size, or `null` when nothing is. Packs
 * are whole: a size sold from 10 in steps of 5 can be had as 10, 15, 20 and so on.
 */
export function quantityProblem(quantity: number, rule: QuantityRule): QuantityProblem | null {
  if (!Number.isInteger(quantity) || quantity < rule.minQuantity) return 'BELOW_MINIMUM';
  if (quantity > MAX_LINE_QUANTITY) return 'ABOVE_MAXIMUM';
  if ((quantity - rule.minQuantity) % rule.quantityStep !== 0) return 'OFF_STEP';
  return null;
}

/** The quantity that can be ordered nearest to `quantity`, never below the minimum. */
export function nearestQuantity(quantity: number, rule: QuantityRule): number {
  const whole = Number.isFinite(quantity) ? Math.round(quantity) : rule.minQuantity;
  if (whole <= rule.minQuantity) return rule.minQuantity;
  const steps = Math.round((whole - rule.minQuantity) / rule.quantityStep);
  const largestSteps = Math.floor((MAX_LINE_QUANTITY - rule.minQuantity) / rule.quantityStep);
  return rule.minQuantity + Math.max(0, Math.min(steps, largestSteps)) * rule.quantityStep;
}

/** The rule in words, for the message beside a quantity that breaks it. */
export function quantityRuleText(rule: QuantityRule): string {
  const from = `${rule.minQuantity} ${rule.minQuantity === 1 ? 'pack' : 'packs'}`;
  return rule.quantityStep > 1
    ? `This size is sold from ${from}, in steps of ${rule.quantityStep}`
    : `This size is sold from ${from}`;
}

export interface PriceBand {
  minQuantity: number;
  /** The last quantity of the band. `null`: no upper end. */
  maxQuantity: number | null;
  priceMinor: number;
}

/**
 * The price of one pack when `quantity` packs are ordered: that of the band the quantity
 * falls in, otherwise the ordinary price. Paise, whole numbers only.
 */
export function packPriceFor(
  basePriceMinor: number,
  bands: readonly PriceBand[],
  quantity: number,
): number {
  for (const band of bands) {
    if (
      quantity >= band.minQuantity &&
      (band.maxQuantity === null || quantity <= band.maxQuantity)
    ) {
      return band.priceMinor;
    }
  }
  return basePriceMinor;
}

// --- Changing a cart -----------------------------------------------------------------------

const quantitySchema = z
  .int('Enter a whole number of packs')
  .min(1, 'Enter at least 1')
  .max(MAX_LINE_QUANTITY, `Enter at most ${MAX_LINE_QUANTITY}`);

/** `POST /cart/items` */
export const cartItemAddSchema = z.object({
  /** The product code of the size, as its product page shows it. */
  sku: skuSchema,
  /** Packs. Added to what the cart already holds of the size. */
  quantity: quantitySchema,
});
export type CartItemAdd = z.infer<typeof cartItemAddSchema>;

/** `PATCH /cart/items/:id` */
export const cartItemUpdateSchema = z.object({
  /** Packs. Replaces the line's quantity. */
  quantity: quantitySchema,
});
export type CartItemUpdate = z.infer<typeof cartItemUpdateSchema>;

// --- What a cart answers with --------------------------------------------------------------

/**
 * Why a line cannot be ordered as it stands. A cart with such a line cannot be checked out
 * until the line is changed or removed.
 *
 *   NO_LONGER_SOLD      the size was taken out of the store, or is sold on quotation only
 *   QUANTITY_NOT_SOLD   the quantity breaks the size's minimum or step, which staff changed
 *   OUT_OF_STOCK        none can be had at present
 *   NOT_ENOUGH_STOCK    fewer can be had than the line asks for (how many is never said)
 *   NO_STOCK_RECORD     the store keeps no stock record of the size, so it cannot be ordered
 */
export const CART_LINE_ISSUES = [
  'NO_LONGER_SOLD',
  'QUANTITY_NOT_SOLD',
  'OUT_OF_STOCK',
  'NOT_ENOUGH_STOCK',
  'NO_STOCK_RECORD',
] as const;
export const cartLineIssueSchema = z.enum(CART_LINE_ISSUES);
export type CartLineIssue = z.infer<typeof cartLineIssueSchema>;

/** What each issue says to the buyer. No message states how many packs there are. */
export const CART_LINE_ISSUE_TEXT: Record<CartLineIssue, string> = {
  NO_LONGER_SOLD: 'This size is no longer sold in the store. Remove it to go on.',
  QUANTITY_NOT_SOLD: 'This size can no longer be ordered in this quantity. Change the quantity.',
  OUT_OF_STOCK: 'This size is out of stock. Remove it to go on.',
  NOT_ENOUGH_STOCK:
    'The store does not have this many packs at present. Lower the quantity, or remove the line.',
  NO_STOCK_RECORD:
    'The store keeps no stock record of this size, so it cannot be ordered yet. Remove it to go on.',
};

export const cartLineSchema = z.object({
  /** The line's own reference, for changing or removing it. */
  id: z.uuid(),
  sku: z.string().min(1).max(40),
  /** The product's name and page, as they are now. */
  title: z.string(),
  slug: z.string(),
  /** What tells the size from the product's others, for example "M8 × 40 mm". */
  variantName: z.string().nullable(),
  pack: packSchema,
  /** Sample data: the product and its price are made up. A page must label it. */
  demo: z.boolean(),
  /** Packs. */
  quantity: z.int().positive(),
  /** The size's order terms now. `null` for a size that is no longer sold. */
  minQuantity: z.int().positive().nullable(),
  quantityStep: z.int().positive().nullable(),
  /** The price of one pack at this quantity, now. `null` for a size that is no longer sold. */
  unitPrice: moneySchema.nullable(),
  /** `unitPrice` times `quantity`. */
  lineTotal: moneySchema.nullable(),
  /** True when the quantity earns a lower price than the size's ordinary one. */
  quantityPrice: z.boolean(),
  /**
   * True when `unitPrice` is a price kept for verified businesses (Phase 9): the buyer is a
   * business buyer and that price is lower than what every buyer pays at this quantity.
   */
  businessPrice: z.boolean(),
  /**
   * Set when the price of one pack is not what the buyer was last shown for this line: what
   * it was then. The buyer is told, and the line is charged at `unitPrice`.
   */
  priceWas: moneySchema.nullable(),
  issue: cartLineIssueSchema.nullable(),
});
export type CartLine = z.infer<typeof cartLineSchema>;

/** An order of the buyer's that is waiting for payment and holds its stock. */
export const openOrderSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  /** When the wait for payment ends and the stock is given back. */
  expiresAt: z.iso.datetime(),
});
export type OpenOrder = z.infer<typeof openOrderSchema>;

/** `GET /cart`, and the answer of every change to a cart. */
export const cartSchema = z.object({
  lines: z.array(cartLineSchema),
  /** The sum of the lines that can be ordered. Delivery is not part of it. */
  subtotal: moneySchema,
  /** True when there is at least one line and none has an issue. */
  canCheckOut: z.boolean(),
  /**
   * True for a signed-in buyer whose browser still carries a cart from before signing in
   * that has something in it. `POST /cart/merge` adds it to the account's cart.
   */
  guestCartWaiting: z.boolean(),
  /** The signed-in buyer's order that is waiting for payment, if there is one. */
  openOrder: openOrderSchema.nullable(),
  /**
   * For whom the cart was priced (Phase 9): a verified business the buyer is an active
   * member of, or everybody. Worked out by the server on every read.
   */
  buyingAs: buyingAsSchema,
});
export type Cart = z.infer<typeof cartSchema>;

/** `GET /cart/count`: how many lines the cart has, for the header. */
export const cartCountSchema = z.object({ lines: z.int().nonnegative() });
export type CartCount = z.infer<typeof cartCountSchema>;

/** `POST /cart/merge` */
export const cartMergeResponseSchema = z.object({
  /** Lines that the account's cart did not have and now has. */
  added: z.int().nonnegative(),
  /** Lines both carts had: the larger quantity was kept. */
  combined: z.int().nonnegative(),
  /** Lines left out because the account's cart is full. */
  skipped: z.int().nonnegative(),
  cart: cartSchema,
});
export type CartMergeResponse = z.infer<typeof cartMergeResponseSchema>;

// --- What delivering a basket costs --------------------------------------------------------

/**
 * A delivery method for a whole basket.
 *
 * `fits` compares the basket (the weight of all its packs together, and its longest pack)
 * with the method's limits. `charge` is the step of the method's charges that the basket's
 * value reaches, or `null` when it reaches none. A method can be chosen only when
 * `selectable` is true: the basket fits and a charge applies.
 */
export const basketDeliveryOptionSchema = deliveryOptionSchema.extend({
  charge: moneySchema.nullable(),
  selectable: z.boolean(),
});
export type BasketDeliveryOption = z.infer<typeof basketDeliveryOptionSchema>;

/** Why a method cannot be chosen for a basket, in words. `null` when it can. */
export function deliveryRefusalText(option: {
  fits: ParcelFit | null;
  charge: unknown;
  charges: readonly DeliveryChargeStep[];
}): string | null {
  if (option.fits === 'too_heavy') return 'This order is heavier than this method takes.';
  if (option.fits === 'too_long') return 'An item in this order is longer than this method takes.';
  if (option.fits === 'unknown') {
    return 'The store has no packed weight or length for an item in this order, so it cannot tell whether the order fits this method.';
  }
  if (option.charge === null) return 'No charge is set for an order of this value.';
  return null;
}

/** Query of `GET /cart/delivery`. */
export const cartDeliveryQuerySchema = z.object({ pincode: pincodeSchema });
export type CartDeliveryQuery = z.infer<typeof cartDeliveryQuerySchema>;

/** What delivering the basket to a PIN code would cost. No delivery time is given. */
export const basketDeliverySchema = z.object({
  pincode: pincodeSchema,
  /** True only for a PIN code that is on the store's list and switched on. */
  serviceable: z.boolean(),
  area: z.object({ city: z.string(), state: z.string() }).nullable(),
  /** The entry in the store's list is sample data. */
  demo: z.boolean(),
  /** Empty where the store does not deliver, and where it has set no charge yet. */
  methods: z.array(basketDeliveryOptionSchema),
});
export type BasketDelivery = z.infer<typeof basketDeliverySchema>;
