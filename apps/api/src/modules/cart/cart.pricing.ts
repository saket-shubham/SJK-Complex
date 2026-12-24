import {
  packPriceFor,
  quantityProblem,
  type BuyingAs,
  type Cart,
  type CartLine,
  type CartLineIssue,
  type Money,
  type OpenOrder,
  type PackUnit,
  type PriceBand,
} from '@app/contracts';
import { holdableOf, type StockForAvailability } from '../inventory/index.js';

// What a cart line costs and whether it can be ordered, worked out from what the store
// holds now. Nothing here reads a database or a clock: the same input gives the same answer,
// which is what lets an order be priced twice (when shown, when placed) and compared.

/** A cart line with everything the store knows now about what it names. */
export interface LineSource {
  id: string;
  offerId: string;
  /** Packs. */
  quantity: number;
  /** The price of one pack the buyer was last shown for the line, in paise. */
  seenPriceMinor: number;
  /**
   * True when the size is on sale to the public now, by this offer, to be bought (not on
   * quotation only). The caller decides it with the catalogue's own conditions.
   */
  sold: boolean;
  sellerId: string;
  /** The ordinary price of one pack, in paise. */
  basePriceMinor: number;
  minQuantity: number;
  quantityStep: number;
  /** The prices for larger quantities that anyone may have. */
  bands: readonly PriceBand[];
  /**
   * The prices for larger quantities kept for verified businesses (Phase 9). Empty unless
   * the buyer is a business buyer: the caller decides that, from the database, on every read.
   */
  businessBands: readonly PriceBand[];
  stock: readonly StockForAvailability[];
  sku: string;
  variantName: string | null;
  packUnit: PackUnit;
  packQuantity: number;
  /** Specifications of the size, as stored. Copied into an order. */
  attributes: unknown;
  /** What one packed pack weighs, in grams, and its longest side in millimetres. */
  weightG: number | null;
  lengthMm: number | null;
  title: string;
  slug: string;
  demo: boolean;
}

/** A line with its price and what stands in its way. Amounts are paise. */
export interface PricedLine {
  source: LineSource;
  /** `null` for a size that is no longer sold: the store states no price for it. */
  unitPriceMinor: number | null;
  lineTotalMinor: number | null;
  quantityPrice: boolean;
  /** True when the price is one kept for verified businesses, lower than what anyone pays. */
  businessPrice: boolean;
  /** What the buyer was last shown, when that is not the price now. */
  priceWasMinor: number | null;
  issue: CartLineIssue | null;
}

export interface PricingOptions {
  /**
   * False while an order of this cart is waiting for payment. That order holds the stock
   * of these very lines, so reading the stock again would call them out of stock.
   */
  checkStock: boolean;
}

/** What anyone pays for one pack at this quantity, in paise. */
function publicPriceOf(
  source: Pick<LineSource, 'basePriceMinor' | 'bands'>,
  quantity: number,
): number {
  return packPriceFor(source.basePriceMinor, source.bands, quantity);
}

/**
 * The price of one pack of a line at its quantity now, in paise: the lowest that applies.
 * A business buyer has the prices kept for verified businesses as well as everybody's, and
 * never pays more than everybody does.
 */
export function unitPriceOf(
  source: Pick<LineSource, 'basePriceMinor' | 'bands' | 'businessBands'>,
  quantity: number,
): number {
  return Math.min(
    publicPriceOf(source, quantity),
    packPriceFor(source.basePriceMinor, source.businessBands, quantity),
  );
}

function issueOf(source: LineSource, options: PricingOptions): CartLineIssue | null {
  if (quantityProblem(source.quantity, source) !== null) return 'QUANTITY_NOT_SOLD';
  if (!options.checkStock) return null;
  switch (holdableOf(source.stock, source.quantity)) {
    case 'yes':
      return null;
    case 'not_enough':
      return 'NOT_ENOUGH_STOCK';
    case 'none':
      return 'OUT_OF_STOCK';
    case 'not_tracked':
      return 'NO_STOCK_RECORD';
  }
}

export function priceLine(source: LineSource, options: PricingOptions): PricedLine {
  if (!source.sold) {
    return {
      source,
      unitPriceMinor: null,
      lineTotalMinor: null,
      quantityPrice: false,
      businessPrice: false,
      priceWasMinor: null,
      issue: 'NO_LONGER_SOLD',
    };
  }
  const unitPriceMinor = unitPriceOf(source, source.quantity);
  return {
    source,
    unitPriceMinor,
    lineTotalMinor: unitPriceMinor * source.quantity,
    quantityPrice: unitPriceMinor < source.basePriceMinor,
    businessPrice: unitPriceMinor < publicPriceOf(source, source.quantity),
    priceWasMinor: source.seenPriceMinor === unitPriceMinor ? null : source.seenPriceMinor,
    issue: issueOf(source, options),
  };
}

/** The sum of the lines that can be ordered, in paise. */
export function subtotalOf(lines: readonly PricedLine[]): number {
  let total = 0;
  for (const line of lines) {
    if (line.issue === null && line.lineTotalMinor !== null) total += line.lineTotalMinor;
  }
  return total;
}

const inr = (amountMinor: number): Money => ({ amountMinor, currency: 'INR' });
const inrOrNull = (amountMinor: number | null): Money | null =>
  amountMinor === null ? null : inr(amountMinor);

/** The line as a buyer is told of it. No stock figure, cost or seller is in it. */
export function toCartLine(line: PricedLine): CartLine {
  const { source } = line;
  return {
    id: source.id,
    sku: source.sku,
    title: source.title,
    slug: source.slug,
    variantName: source.variantName,
    pack: { quantity: source.packQuantity, unit: source.packUnit },
    demo: source.demo,
    quantity: source.quantity,
    minQuantity: source.sold ? source.minQuantity : null,
    quantityStep: source.sold ? source.quantityStep : null,
    unitPrice: inrOrNull(line.unitPriceMinor),
    lineTotal: inrOrNull(line.lineTotalMinor),
    quantityPrice: line.quantityPrice,
    businessPrice: line.businessPrice,
    priceWas: inrOrNull(line.priceWasMinor),
    issue: line.issue,
  };
}

/** Nobody but the buyer: what every visitor and every private customer buys as. */
export const BUYING_AS_EVERYBODY: BuyingAs = { audience: 'all', business: null };

export function toCart(
  lines: readonly PricedLine[],
  extras: { guestCartWaiting: boolean; openOrder: OpenOrder | null; buyingAs: BuyingAs },
): Cart {
  return {
    lines: lines.map(toCartLine),
    subtotal: inr(subtotalOf(lines)),
    canCheckOut: lines.length > 0 && lines.every((line) => line.issue === null),
    guestCartWaiting: extras.guestCartWaiting,
    openOrder: extras.openOrder,
    buyingAs: extras.buyingAs,
  };
}

export const EMPTY_CART: Cart = toCart([], {
  guestCartWaiting: false,
  openOrder: null,
  buyingAs: BUYING_AS_EVERYBODY,
});
