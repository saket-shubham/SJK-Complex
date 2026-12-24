import { z } from 'zod';
import { MAX_CART_LINES, cartItemAddSchema, cartItemUpdateSchema } from './cart.js';
import {
  moneySchema,
  packSchema,
  productSummarySchema,
  saleModeSchema,
  skuSchema,
  slugSchema,
} from './catalogue.js';

// What a signed-in buyer keeps for later (Phase 11): a wish list of products, purchase lists
// of sizes and quantities, and the two ways of putting something back into the cart (an
// earlier order, a purchase list).
//
// None of it stores or names a price. A saved product and a listed size are shown as the
// catalogue sells them at the moment of the answer, and putting lines into the cart goes
// through the cart's own rules. Nothing here places an order or takes a payment.

// --- Wish list -----------------------------------------------------------------------------

/** How many products one account may save. */
export const WISHLIST_MAX_ITEMS = 100;

/** The most slugs `GET /me/wishlist/saved` is asked about in one request. */
export const WISHLIST_STATE_MAX_SLUGS = 50;

/** Body of `POST /me/wishlist`. Saving a product that is already saved changes nothing. */
export const wishlistSaveSchema = z.object({
  /** The product, by the slug of its page. */
  slug: slugSchema,
  /**
   * The size the buyer was looking at, by its product code. Left out, the product is saved
   * without one, and an entry that already has a size keeps it.
   */
  sku: skuSchema.optional(),
});
export type WishlistSave = z.infer<typeof wishlistSaveSchema>;

/** One size of a saved product, as it is sold now. */
export const wishlistSizeSchema = z.object({
  sku: z.string().min(1).max(40),
  /** What tells it from the product's other sizes, for example "M8 × 40 mm". */
  name: z.string().min(1).max(80).nullable(),
  pack: packSchema,
  /** Price of one pack now. Zero for a size sold by quotation only, which shows no price. */
  price: moneySchema,
  saleMode: saleModeSchema,
  /** Fewest packs in one order: what "add to cart" sends as the quantity. */
  minQuantity: z.int().positive(),
  quantityStep: z.int().positive(),
});
export type WishlistSize = z.infer<typeof wishlistSizeSchema>;

export const wishlistItemSchema = z.object({
  /** The entry's own reference, for removing it. */
  id: z.uuid(),
  savedAt: z.iso.datetime(),
  /**
   * The product's card as the store shows it now. `null` when the product is no longer sold
   * in the store: nothing is said about it, and the page offers to remove the entry.
   */
  product: productSummarySchema.nullable(),
  /** The product code of the size that was saved with it, or `null` when none was. */
  savedSku: z.string().min(1).max(40).nullable(),
  /**
   * The size this entry would put in a cart: the saved size while it is on sale; for a
   * product saved without a size, its only size when it has exactly one. `null` when the
   * buyer has to choose a size on the product's page, and when the product is not sold.
   */
  size: wishlistSizeSchema.nullable(),
  /** True when a size was saved and that size is no longer on sale, though the product is. */
  sizeNoLongerSold: z.boolean(),
});
export type WishlistItem = z.infer<typeof wishlistItemSchema>;

/** What a page says for an entry whose `product` is `null`. */
export const WISHLIST_NOT_SOLD_TEXT = 'A product you saved is no longer sold in the store.';
/** What a page says for an entry whose `sizeNoLongerSold` is true. */
export const WISHLIST_SIZE_NOT_SOLD_TEXT = 'The size you saved is no longer sold.';

/** `GET /me/wishlist`: the newest entry first. */
export const wishlistSchema = z.object({
  items: z.array(wishlistItemSchema),
  /** How many products an account may save (`WISHLIST_MAX_ITEMS`). */
  limit: z.int().positive(),
});
export type Wishlist = z.infer<typeof wishlistSchema>;

/**
 * A query parameter that may be given several times. A query string gives one value as text
 * and several as a list; both become a list.
 */
function repeatedSlugs(most: number) {
  return z.preprocess(
    (value: unknown): unknown[] =>
      value === undefined ? [] : Array.isArray(value) ? (value as unknown[]) : [value],
    z.array(slugSchema).min(1).max(most),
  );
}

/** Query of `GET /me/wishlist/saved`: the products a page is about to show. */
export const wishlistStateQuerySchema = z.object({
  slug: repeatedSlugs(WISHLIST_STATE_MAX_SLUGS),
});
export type WishlistStateQuery = z.infer<typeof wishlistStateQuerySchema>;

/**
 * `GET /me/wishlist/saved`: which of the products asked about this account has saved. A
 * product that is not saved, or not in the store, is simply not in the answer.
 */
export const wishlistStateSchema = z.object({
  saved: z.array(
    z.object({
      slug: slugSchema,
      /** The entry's reference, for the "remove" button. */
      itemId: z.uuid(),
      /** The product code of the size saved with it, or `null`. */
      savedSku: z.string().min(1).max(40).nullable(),
    }),
  ),
});
export type WishlistState = z.infer<typeof wishlistStateSchema>;

// --- Purchase lists ------------------------------------------------------------------------

/** How many purchase lists one account may keep. */
export const PURCHASE_LIST_MAX_LISTS = 20;

/**
 * How many different sizes one list may hold. The same as a cart holds, so that a whole list
 * fits into an empty cart.
 */
export const PURCHASE_LIST_MAX_LINES = MAX_CART_LINES;

const purchaseListNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name for the list')
  .max(80, 'Use at most 80 characters');

/** Body of `POST /me/purchase-lists`. */
export const purchaseListCreateSchema = z.object({ name: purchaseListNameSchema });
export type PurchaseListCreate = z.infer<typeof purchaseListCreateSchema>;

/** Body of `PATCH /me/purchase-lists/:id`. */
export const purchaseListRenameSchema = z.object({ name: purchaseListNameSchema });
export type PurchaseListRename = z.infer<typeof purchaseListRenameSchema>;

/** Body of `POST /me/purchase-lists/:id/items`. */
export const purchaseListLineAddSchema = z.object({
  /** The product code of the size, as its product page shows it. */
  sku: skuSchema,
  /** Packs. Added to what the list already holds of the size. */
  quantity: cartItemAddSchema.shape.quantity,
});
export type PurchaseListLineAdd = z.infer<typeof purchaseListLineAddSchema>;

/** Body of `PATCH /me/purchase-lists/:id/items/:itemId`. */
export const purchaseListLineUpdateSchema = z.object({
  /** Packs. Replaces the line's quantity. */
  quantity: cartItemUpdateSchema.shape.quantity,
});
export type PurchaseListLineUpdate = z.infer<typeof purchaseListLineUpdateSchema>;

/**
 * Whether a line of a list could be ordered at the moment of the answer.
 *
 *   can_buy             on sale at a price, in a quantity the size is sold in, and the store
 *                       has that many
 *   no_longer_sold      the size was taken out of the store
 *   quote_only          the size is sold on quotation only and cannot be put in a cart
 *   quantity_not_sold   the quantity breaks the size's minimum or step, which staff changed
 *   out_of_stock        none can be had at present
 *   not_enough_stock    fewer can be had than the line asks for (how many is never said)
 *   no_stock_record     the store keeps no stock record of the size, so it cannot be ordered
 *
 * It is a statement about now, not a promise: the cart checks again when the line is added.
 */
export const PURCHASE_LIST_LINE_STATES = [
  'can_buy',
  'no_longer_sold',
  'quote_only',
  'quantity_not_sold',
  'out_of_stock',
  'not_enough_stock',
  'no_stock_record',
] as const;
export const purchaseListLineStateSchema = z.enum(PURCHASE_LIST_LINE_STATES);
export type PurchaseListLineState = z.infer<typeof purchaseListLineStateSchema>;

/** What each state says to the buyer. No message states how many packs there are. */
export const PURCHASE_LIST_LINE_STATE_TEXT: Record<PurchaseListLineState, string> = {
  can_buy: 'Can be ordered now.',
  no_longer_sold: 'This size is no longer sold in the store.',
  quote_only: 'This size is sold on quotation only and cannot be put in a cart.',
  quantity_not_sold: 'This size is not sold in this quantity. Change the quantity.',
  out_of_stock: 'This size is out of stock.',
  not_enough_stock: 'The store does not have this many packs at present.',
  no_stock_record: 'The store keeps no stock record of this size, so it cannot be ordered yet.',
};

export const purchaseListLineSchema = z.object({
  /** The line's own reference, for changing or removing it. */
  id: z.uuid(),
  sku: z.string().min(1).max(40),
  /** Packs. */
  quantity: z.int().positive(),
  /**
   * The product as the store shows it now. `null` when the size is no longer sold: the line
   * then shows its code and nothing else.
   */
  product: z
    .object({
      slug: slugSchema,
      title: z.string().min(1).max(160),
      /** Sample data: the product and its price are made up. A page must label it. */
      demo: z.boolean(),
    })
    .nullable(),
  /** The size as the catalogue sells it now. `null` when it is no longer sold. */
  size: z
    .object({
      /** What tells the size from the product's others, for example "M8 × 40 mm". */
      name: z.string().min(1).max(80).nullable(),
      pack: packSchema,
      /**
       * The ordinary price of one pack now, as the product's page shows it. Zero for a size
       * sold by quotation only, which shows no price. The list works out no total: a lower
       * price for a quantity is worked out by the cart.
       */
      price: moneySchema,
      saleMode: saleModeSchema,
      minQuantity: z.int().positive(),
      quantityStep: z.int().positive(),
    })
    .nullable(),
  state: purchaseListLineStateSchema,
  /** `state` in words (`PURCHASE_LIST_LINE_STATE_TEXT`), or the size's rule for a quantity. */
  message: z.string().min(1),
});
export type PurchaseListLine = z.infer<typeof purchaseListLineSchema>;

/** A list without its lines, for the list of lists. */
export const purchaseListSummarySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(80),
  /** How many different sizes the list holds. */
  lineCount: z.int().nonnegative(),
  /**
   * The name of the business its owner belonged to when the list was made, or `null`. A note
   * of where the list came from; the list is its owner's alone.
   */
  businessName: z.string().min(1).max(160).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type PurchaseListSummary = z.infer<typeof purchaseListSummarySchema>;

/** `GET /me/purchase-lists`: the list changed last first. */
export const purchaseListsSchema = z.object({
  items: z.array(purchaseListSummarySchema),
  /** How many lists an account may keep (`PURCHASE_LIST_MAX_LISTS`). */
  maxLists: z.int().positive(),
  /** How many different sizes one list may hold (`PURCHASE_LIST_MAX_LINES`). */
  maxLines: z.int().positive(),
});
export type PurchaseLists = z.infer<typeof purchaseListsSchema>;

/** `GET /me/purchase-lists/:id`, and the answer of every change to a list. */
export const purchaseListSchema = purchaseListSummarySchema.extend({
  /** In the order the sizes were added. */
  lines: z.array(purchaseListLineSchema),
  /** True when at least one line could be ordered now. */
  canAddToCart: z.boolean(),
  maxLines: z.int().positive(),
});
export type PurchaseList = z.infer<typeof purchaseListSchema>;

// --- Putting lines back into the cart ------------------------------------------------------

/**
 * Why a line was not put into the cart. The cart decides; these are its refusals.
 *
 *   NO_LONGER_SOLD      there is no such size on sale in the store now
 *   QUANTITY_NOT_SOLD   the size is not sold in this quantity (its minimum or step changed,
 *                       or the cart would hold more of it than a line may)
 *   NOT_ENOUGH_STOCK    the store has none, or fewer than the cart would then hold
 *   CANNOT_BE_ORDERED   the size is sold on quotation only, the store keeps no stock record
 *                       of it, or the cart is full; `message` says which
 */
export const CART_ADDITION_REASONS = [
  'NO_LONGER_SOLD',
  'QUANTITY_NOT_SOLD',
  'NOT_ENOUGH_STOCK',
  'CANNOT_BE_ORDERED',
] as const;
export const cartAdditionReasonSchema = z.enum(CART_ADDITION_REASONS);
export type CartAdditionReason = z.infer<typeof cartAdditionReasonSchema>;

/** What a line that went into the cart says. */
export const CART_ADDITION_ADDED_TEXT = 'Added to your cart.';

/**
 * What a page says above the answer, whatever it holds: putting lines into a cart orders
 * nothing.
 */
export const CART_ADDITIONS_NOTE =
  'Nothing has been ordered and nothing has been charged. Your cart shows today’s prices; check it before you go to the checkout.';

export const cartAdditionLineSchema = z.object({
  sku: z.string().min(1).max(40),
  /**
   * What the line was called: on the order it was copied from, or in the catalogue now.
   * `null` for a line of a purchase list whose size is no longer sold.
   */
  title: z.string().min(1).max(160).nullable(),
  variantName: z.string().min(1).max(80).nullable(),
  /** Sample data. A page must label it. */
  demo: z.boolean(),
  /** Packs asked for: the quantity of the order's or the list's line. */
  quantity: z.int().positive(),
  added: z.boolean(),
  /** Why not. `null` for a line that was added. */
  reason: cartAdditionReasonSchema.nullable(),
  /** In words: `CART_ADDITION_ADDED_TEXT`, or why the line was not added. */
  message: z.string().min(1),
  /**
   * Packs of this size the cart holds now, for a line that was added: the quantity asked for
   * on top of what the cart already held. `null` for a line that was not added.
   */
  cartQuantity: z.int().positive().nullable(),
});
export type CartAdditionLine = z.infer<typeof cartAdditionLineSchema>;

/**
 * `POST /me/orders/:id/reorder` and `POST /me/purchase-lists/:id/add-to-cart`: what happened
 * to each line, in the order of the order or the list. No order is placed, no stock is held
 * and nothing is charged; the buyer goes on from the cart.
 */
export const cartAdditionsSchema = z.object({
  lines: z.array(cartAdditionLineSchema),
  /** How many lines went into the cart. */
  added: z.int().nonnegative(),
  /** How many did not. */
  notAdded: z.int().nonnegative(),
  /** How many different sizes the cart holds now, for the header. */
  cartLines: z.int().nonnegative(),
});
export type CartAdditions = z.infer<typeof cartAdditionsSchema>;
