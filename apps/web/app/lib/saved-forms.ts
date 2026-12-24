import { purchaseListCreateSchema, skuSchema, type CartAdditions } from '@app/contracts';
import { z } from 'zod';
import { cartLineFormSchema, cartQuantityFormSchema } from './form-schemas';
import type { FormFailure, FormSuccess } from './form-state';

// The forms of the wish list and of purchase lists, used by the browser and by the actions.
// None has a field for a price or an amount: they send a product code, a quantity, a name or
// the reference of a record.

/** The forms of the "Keep for later" part of a product page, by the name each one sends. */
export const KEEP_INTENTS = {
  save: 'wishlist-save',
  remove: 'wishlist-remove',
  addToList: 'list-add',
} as const;

/** True for a form that belongs to the "Keep for later" part of a product page. */
export function isKeepIntent(intent: string | undefined): boolean {
  return Object.values<string | undefined>(KEEP_INTENTS).includes(intent);
}

/** The intent of "Order again" on an order's page. */
export const ORDER_AGAIN_INTENT = 'order-again';

/** "Save to wish list": the size the page shows, when it is one that can be saved. */
export const wishlistSaveFormSchema = z.object({ sku: skuSchema.optional() });

/** "Move to cart" on the wish list: the entry, and the size and packs the page showed. */
export const wishlistMoveFormSchema = cartLineFormSchema.extend({ sku: skuSchema });

/** The name of a purchase list, when it is made and when it is changed. */
export const listNameFormSchema = purchaseListCreateSchema;

/** A line typed on the page of a list. A code may be typed in small letters. */
export const listLineAddFormSchema = cartQuantityFormSchema.extend({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .refine((value) => skuSchema.safeParse(value).success, {
      message: 'Enter a product code as its product page shows it, such as DEMO-FF-5001',
    }),
});

/** The fields of "Add to the list" on a product page that the browser checks. */
export const productListFormSchema = cartQuantityFormSchema.extend({
  list: z.uuid('Choose a list'),
});
/** With the hidden product code the page sends beside them. */
export const productListAddFormSchema = productListFormSchema.extend({ sku: skuSchema });

/** What an action answers when it put lines into the cart: what happened to each. */
export interface CartAdditionsSuccess extends FormSuccess {
  additions: CartAdditions;
}

/** The answer about lines put into the cart, if that is what the action returned. */
export function additionsOf(
  outcome: FormFailure | FormSuccess | CartAdditionsSuccess | undefined,
): CartAdditions | undefined {
  return outcome?.ok === true && 'additions' in outcome ? outcome.additions : undefined;
}

const lines = (count: number): string => `${count} ${count === 1 ? 'line' : 'lines'}`;

/** "2 lines were added to your cart and 1 line was not", in the counts the server gave. */
export function additionsTitle({ added, notAdded }: CartAdditions): string {
  const were = (count: number): string => (count === 1 ? 'was' : 'were');
  if (added === 0) return 'Nothing was added to your cart';
  if (notAdded === 0) return `${lines(added)} ${were(added)} added to your cart`;
  return `${lines(added)} ${were(added)} added to your cart and ${lines(notAdded)} ${were(notAdded)} not`;
}

/** A refusal in one sentence, for a button that has no field to put a message beside. */
export function failureText(failed: FormFailure): string {
  return failed.message ?? Object.values(failed.fields)[0] ?? 'That did not work';
}
