import {
  MAX_QUOTE_LINES,
  MAX_QUOTE_NOTE_LENGTH,
  idempotencyKeySchema,
  pincodeSchema,
  quoteAcceptSchema,
  quoteChangeRequestSchema,
  quoteDeclineSchema,
  quoteRequestItemSchema,
  skuSchema,
  type QuoteRequest,
} from '@app/contracts';
import { z } from 'zod';

// The forms of a buyer's quotation pages, beside those of `form-schemas.ts`: built from the
// API's own request schemas, and run in the browser and in the page's action alike. None of
// them has a field for a price, an amount or a status.

/** The parts of one row of the request form. */
const ROW_PARTS = ['sku', 'description', 'quantity', 'note'] as const;
export type RequestRowPart = (typeof ROW_PARTS)[number];

/** The name of a box of the request form: `sku_1`, `quantity_12`. Rows count from 1. */
export function requestField(part: RequestRowPart, row: number): string {
  return `${part}_${row}`;
}

/** How many rows a form that was sent has, from the names of its boxes. */
export function rowsSent(fields: Record<string, string>): number {
  let rows = 1;
  for (const name of Object.keys(fields)) {
    const match = /^quantity_([1-9]\d{0,2})$/.exec(name);
    if (match !== null) rows = Math.max(rows, Number(match[1]));
  }
  return Math.min(rows, MAX_QUOTE_LINES);
}

/** What the request form comes to: the API's request, and the row each line was typed in. */
export interface QuoteRequestForm {
  request: QuoteRequest;
  /** `rows[i]` is the row of the form that `request.items[i]` came from. */
  rows: number[];
}

/**
 * The request for a quotation, for a form of `rows` rows. A row with every box empty does
 * not count. Every row is checked, so that all of what is wrong is said at once.
 *
 * It reads the boxes by name: which there are depends on the number of rows.
 */
export function quoteRequestFormSchema(rows: number) {
  return z.record(z.string(), z.unknown()).transform((form, context): QuoteRequestForm => {
    let complete = true;
    const problem = (name: string, message: string) => {
      complete = false;
      context.addIssue({ code: 'custom', path: [name], message });
    };
    const text = (name: string): string => {
      const value = form[name];
      return typeof value === 'string' ? value.trim() : '';
    };

    const items: QuoteRequest['items'] = [];
    const rowOf: number[] = [];
    const seen = new Map<string, number>();
    let filled = 0;
    for (let row = 1; row <= rows; row += 1) {
      const box = (part: RequestRowPart) => requestField(part, row);
      if (ROW_PARTS.every((part) => text(box(part)) === '')) continue;
      filled += 1;

      // A code is written in capitals; one typed in small letters is the same code.
      const sku = text(box('sku')).toUpperCase();
      if (sku !== '' && !skuSchema.safeParse(sku).success) {
        problem(
          box('sku'),
          'This is not a product code. Copy it from the product’s page, or describe the item instead',
        );
      }
      const earlier = seen.get(sku);
      if (sku !== '' && earlier !== undefined) {
        problem(
          box('sku'),
          `This code is on item ${earlier} already. Add the packs together there`,
        );
      } else {
        seen.set(sku, row);
      }

      const packs = text(box('quantity'));
      if (!/^\d{1,9}$/.test(packs)) problem(box('quantity'), 'Enter a whole number of packs');
      const item = quoteRequestItemSchema.safeParse({
        sku: skuSchema.safeParse(sku).success ? sku : null,
        description: text(box('description')),
        quantity: /^\d{1,9}$/.test(packs) ? Number(packs) : 1,
        note: text(box('note')),
      });
      if (item.success) {
        items.push(item.data);
        rowOf.push(row);
        continue;
      }
      for (const issue of item.error.issues) {
        const part = ROW_PARTS.find((name) => name === issue.path[0]) ?? 'sku';
        problem(box(part), issue.message);
      }
    }
    if (filled === 0) {
      problem(requestField('sku', 1), 'Give at least one item: a product code or a description');
    }

    const deliveryPincode = pincodeSchema.safeParse(text('deliveryPincode'));
    if (!deliveryPincode.success) {
      problem('deliveryPincode', 'Enter a six-digit PIN code, such as 560001');
    }
    const note = text('note');
    if (note.length > MAX_QUOTE_NOTE_LENGTH) {
      problem('note', `Use at most ${MAX_QUOTE_NOTE_LENGTH} characters`);
    }

    if (!complete || !deliveryPincode.success) return z.NEVER;
    return {
      request: {
        deliveryPincode: deliveryPincode.data,
        note: note === '' ? null : note,
        items,
      },
      rows: rowOf,
    };
  });
}

/** Where the API's complaint about a line of the request belongs in the form. */
export function requestFieldNames(rows: readonly number[]): Record<string, string> {
  const names: Record<string, string> = { items: '' };
  rows.forEach((row, index) => {
    names[`items.${index}`] = requestField('sku', row);
    for (const part of ROW_PARTS) names[`items.${index}.${part}`] = requestField(part, row);
  });
  return names;
}

// --- Accepting -----------------------------------------------------------------------------

const tickBox = z
  .union([z.boolean(), z.literal('on'), z.literal('')])
  .optional()
  .transform((value) => value === true || value === 'on');

/** A revision's number in a hidden field. */
const revisionField = z
  .string()
  .regex(/^[1-9]\d{0,4}$/)
  .transform(Number);

/**
 * What the browser checks of an acceptance. The address is a group of choices that the
 * server checks, as at the checkout; the hidden fields are the page's own.
 */
export const quoteAcceptTermsFormSchema = z.object({
  poReference: quoteAcceptSchema.shape.poReference,
  billTo: quoteAcceptSchema.shape.billToAddressId,
  terms: tickBox.refine((ticked) => ticked, 'Tick the box to accept the terms'),
});

/** The whole acceptance. It names a revision and its hash, and no amount. */
export const quoteAcceptFormSchema = quoteAcceptTermsFormSchema.extend({
  shipTo: z.preprocess((value) => value ?? '', quoteAcceptSchema.shape.shipToAddressId),
  revisionNo: revisionField,
  contentHash: quoteAcceptSchema.shape.contentHash,
  expectedOutcome: quoteAcceptSchema.shape.expectedOutcome,
  attempt: idempotencyKeySchema,
});

/** The fields of an acceptance that a buyer fills in. The others are hidden. */
export const ACCEPT_FIELDS = ['shipTo', 'billTo', 'poReference', 'terms'] as const;

// --- Asking for changes and declining ------------------------------------------------------

export const quoteChangesTextFormSchema = quoteChangeRequestSchema.pick({ note: true });
export const quoteChangesFormSchema = quoteChangesTextFormSchema.extend({
  revisionNo: revisionField,
});

export const quoteDeclineTextFormSchema = quoteDeclineSchema.pick({ reason: true });
export const quoteDeclineFormSchema = quoteDeclineTextFormSchema.extend({
  revisionNo: revisionField,
});
