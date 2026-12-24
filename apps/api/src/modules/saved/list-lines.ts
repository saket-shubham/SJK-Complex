import {
  CART_ADDITION_ADDED_TEXT,
  MAX_LINE_QUANTITY,
  PURCHASE_LIST_LINE_STATE_TEXT,
  quantityProblem,
  quantityRuleText,
  type CartAdditionLine,
  type CartAdditionReason,
  type PurchaseListLine,
  type PurchaseListLineState,
} from '@app/contracts';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Prisma } from '../../platform/database/index.js';
import { ON_SALE_VARIANT, PUBLIC_PRODUCT, SELLING_OFFER } from '../catalogue/index.js';
import {
  STOCK_FOR_AVAILABILITY,
  holdableOf,
  type StockForAvailability,
} from '../inventory/index.js';

// What a line of a purchase list, or of an earlier order, is worth now. Nothing here stores
// or works out a price to charge: a line is read against the catalogue at the moment of the
// answer, with the catalogue's own conditions, and the cart decides what can be added to it.

/**
 * The sizes among `ids` that are on sale to the public now, with the facts a line shows.
 * The same three conditions the cart uses: the product is public, the size is on sale, and
 * the offer is the one the size is sold by.
 */
export function sizesOnSale(ids: readonly string[]) {
  return {
    where: { AND: [ON_SALE_VARIANT, { id: { in: [...ids] } }], product: PUBLIC_PRODUCT },
    select: SIZE_ON_SALE,
  } satisfies Prisma.VariantFindManyArgs;
}

/** The size with this product code, if it is on sale to the public now. */
export function sizeOnSaleByCode(sku: string) {
  return {
    where: { AND: [ON_SALE_VARIANT, { canonicalSku: sku }], product: PUBLIC_PRODUCT },
    select: SIZE_ON_SALE,
  } satisfies Prisma.VariantFindFirstArgs;
}

export const SIZE_ON_SALE = {
  id: true,
  productId: true,
  canonicalSku: true,
  name: true,
  packUnit: true,
  packQuantity: true,
  sortOrder: true,
  product: { select: { slug: true, title: true, isDemo: true } },
  offers: {
    ...SELLING_OFFER,
    select: {
      unitPriceMinor: true,
      saleMode: true,
      minQty: true,
      qtyStep: true,
      // Read for one word only: no stock figure goes into any answer.
      inventory: STOCK_FOR_AVAILABILITY,
    },
  },
} satisfies Prisma.VariantSelect;
export type SizeOnSale = Prisma.VariantGetPayload<{ select: typeof SIZE_ON_SALE }>;

/** The offer a size is sold by, or `undefined` for a size that has none. */
export function offerOf(size: SizeOnSale | undefined): SizeOnSale['offers'][number] | undefined {
  return size?.offers[0];
}

export interface LineTerms {
  saleMode: 'buy' | 'quote_only';
  minQuantity: number;
  quantityStep: number;
  stock: readonly StockForAvailability[];
}

/**
 * Whether `quantity` packs of a size could be ordered now, and the sentence that says so.
 * `undefined` terms: the size is no longer sold. The order of the checks is the cart's: is
 * it sold at a price, is the quantity one it is sold in, can the store supply it.
 */
export function lineState(
  quantity: number,
  terms: LineTerms | undefined,
): { state: PurchaseListLineState; message: string } {
  const say = (state: PurchaseListLineState, message = PURCHASE_LIST_LINE_STATE_TEXT[state]) => ({
    state,
    message,
  });
  if (terms === undefined) return say('no_longer_sold');
  if (terms.saleMode !== 'buy') return say('quote_only');
  const problem = quantityProblem(quantity, terms);
  if (problem !== null) {
    return say('quantity_not_sold', quantityRuleSentence(problem, terms));
  }
  switch (holdableOf(terms.stock, quantity)) {
    case 'yes':
      return say('can_buy');
    case 'not_tracked':
      return say('no_stock_record');
    case 'none':
      return say('out_of_stock');
    case 'not_enough':
      return say('not_enough_stock');
  }
}

/** The rule a quantity breaks, as a sentence for the buyer. */
export function quantityRuleSentence(
  problem: 'BELOW_MINIMUM' | 'OFF_STEP' | 'ABOVE_MAXIMUM',
  rule: { minQuantity: number; quantityStep: number },
): string {
  return problem === 'ABOVE_MAXIMUM'
    ? `One line holds at most ${MAX_LINE_QUANTITY.toLocaleString('en-IN')} packs.`
    : `${quantityRuleText(rule)}.`;
}

/** A line of a list as it is shown: the stored code and quantity, and what the catalogue says now. */
export function toListLine(
  line: { id: string; quantity: number; sku: string },
  size: SizeOnSale | undefined,
): PurchaseListLine {
  const offer = offerOf(size);
  if (size === undefined || offer === undefined) {
    return {
      id: line.id,
      sku: line.sku,
      quantity: line.quantity,
      product: null,
      size: null,
      ...lineState(line.quantity, undefined),
    };
  }
  return {
    id: line.id,
    sku: line.sku,
    quantity: line.quantity,
    product: { slug: size.product.slug, title: size.product.title, demo: size.product.isDemo },
    size: {
      name: size.name,
      pack: { quantity: size.packQuantity, unit: size.packUnit },
      price: { amountMinor: Number(offer.unitPriceMinor), currency: 'INR' },
      saleMode: offer.saleMode,
      minQuantity: offer.minQty,
      quantityStep: offer.qtyStep,
    },
    ...lineState(line.quantity, {
      saleMode: offer.saleMode,
      minQuantity: offer.minQty,
      quantityStep: offer.qtyStep,
      stock: offer.inventory,
    }),
  };
}

// --- What the cart said about a line ----------------------------------------------------------

/** What a line is called in the answer: the order's own copy, or the catalogue's wording now. */
export interface LineNaming {
  sku: string;
  quantity: number;
  title: string | null;
  variantName: string | null;
  demo: boolean;
}

export function addedLine(naming: LineNaming, cartQuantity: number): CartAdditionLine {
  return {
    ...naming,
    added: true,
    reason: null,
    message: CART_ADDITION_ADDED_TEXT,
    cartQuantity,
  };
}

/** The sentence for a size the cart did not find. The cart's own is written for one typed code. */
export const NO_LONGER_SOLD_TEXT = PURCHASE_LIST_LINE_STATE_TEXT.no_longer_sold;

/**
 * Why the cart refused a line, in the cart's own words. `undefined` for an error that is not
 * one of the cart's refusals, which the caller must not swallow.
 */
export function refusalOf(
  error: unknown,
): { reason: CartAdditionReason; message: string } | undefined {
  if (!(error instanceof AppException)) return undefined;
  switch (error.code) {
    case 'NOT_FOUND':
      return { reason: 'NO_LONGER_SOLD', message: NO_LONGER_SOLD_TEXT };
    case 'VALIDATION_FAILED':
      return {
        reason: 'QUANTITY_NOT_SOLD',
        message: error.errors?.[0]?.message ?? PURCHASE_LIST_LINE_STATE_TEXT.quantity_not_sold,
      };
    case 'INSUFFICIENT_STOCK':
      return {
        reason: 'NOT_ENOUGH_STOCK',
        message: error.errors?.[0]?.message ?? error.detail,
      };
    case 'CONFLICT':
      return { reason: 'CANNOT_BE_ORDERED', message: error.detail };
    default:
      return undefined;
  }
}

export function refusedLine(
  naming: LineNaming,
  refusal: { reason: CartAdditionReason; message: string },
): CartAdditionLine {
  return { ...naming, added: false, ...refusal, cartQuantity: null };
}
