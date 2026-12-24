import {
  collectionCreateSchema,
  collectionOrderSchema,
  collectionStatusSchema,
  reasonSchema,
  skuSchema,
} from '@app/contracts';
import { z } from 'zod';

// The forms of the staff pages of collections. As in form-schemas.ts, each reads the text a
// form sends into what the API takes, and the same schema runs in the browser and in the
// page's action.

const PLACE = 'Enter a whole number from 0 to 999';

const wordingFields = {
  title: collectionCreateSchema.shape.title,
  summary: collectionCreateSchema.shape.summary,
  sortOrder: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, PLACE)
    .transform(Number)
    .pipe(collectionCreateSchema.shape.sortOrder),
};

export const collectionFormSchema = z.object(wordingFields);

export const collectionNewFormSchema = z.object({
  ...wordingFields,
  /** A tick box: "on" from a posted form, true or false in the browser, absent when empty. */
  demo: z
    .union([z.boolean(), z.literal('on'), z.literal('')])
    .optional()
    .transform((value) => value === true || value === 'on'),
});

/** The code of any size of the product to add, typed in capitals or not. */
export const collectionAddFormSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Enter a product code')
    .refine(
      (code) => skuSchema.safeParse(code).success,
      'Enter a product code as it is written in the catalogue: letters, digits and hyphens',
    ),
});

export const collectionVisibilityFormSchema = z.object({
  status: collectionStatusSchema,
  reason: reasonSchema,
});

/** The id of the product a "Remove" button stands for. */
export const collectionRemoveFormSchema = z.object({ productId: z.uuid() });

/**
 * "Move up" and "Move down": the product, and the order the page showed when the button was
 * drawn, as ids separated by commas. The API refuses an order that is no longer that of the
 * collection, so a list that changed in the meantime is never overwritten.
 */
export const collectionMoveFormSchema = z.object({
  productId: z.uuid(),
  order: z
    .string()
    .transform((text) => text.split(','))
    .pipe(collectionOrderSchema.shape.productIds),
});

/**
 * The order with one product a place earlier or later. `null` when there is no such place or
 * the product is not in the list.
 */
export function moved(
  order: readonly string[],
  productId: string,
  direction: 'up' | 'down',
): string[] | null {
  const from = order.indexOf(productId);
  const to = direction === 'up' ? from - 1 : from + 1;
  const other = order[to];
  if (from === -1 || other === undefined) return null;
  const next = [...order];
  next[to] = productId;
  next[from] = other;
  return next;
}
