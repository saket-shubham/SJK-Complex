import {
  MAX_DELIVERY_CHARGE_MINOR,
  MAX_QUOTE_LINES,
  MAX_QUOTE_NOTE_LENGTH,
  parseRupees,
  quoteCloseSchema,
  quoteDraftItemSchema,
  quotePublishSchema,
  quoteReviewHandledSchema,
  rupeesText,
  skuSchema,
  type AdminQuote,
  type AdminQuoteRevision,
  type QuoteDraft,
} from '@app/contracts';
import { z } from 'zod';
import { formatDay } from './quote-admin';

// The forms of the staff page of a quotation, beside those of `form-schemas.ts`. Staff type
// the price of one pack and the delivery charge in rupees; the schema turns them into paise.
// No form has a field for a line's total or for the total: the server works those out.

/** The parts of one row of the draft that staff fill in. */
const ROW_PARTS = ['sku', 'description', 'quantity', 'price', 'note'] as const;
export type DraftRowPart = (typeof ROW_PARTS)[number];

/** The name of a box of the draft form: `sku_1`, `price_12`. Rows count from 1. */
export function draftField(part: DraftRowPart | 'remove' | 'request', row: number): string {
  return `${part}_${row}`;
}

/** The choice of the delivery list that is not a method. A method's code is in capitals. */
export const TO_BE_ARRANGED = 'arrange';

/** The draft a page was showing when its form was sent, when there was no draft yet. */
export const NO_DRAFT = 'none';

// --- How many rows -------------------------------------------------------------------------

/** How many rows "Add rows" adds. */
export const ROWS_ADDED = 3;

/** `?rows=` of the address, or 0 when it is missing or makes no sense. */
export function readRowCount(params: URLSearchParams): number {
  const text = params.get('rows') ?? '';
  return /^[1-9]\d{0,2}$/.test(text) ? Math.min(Number(text), MAX_QUOTE_LINES) : 0;
}

/** How many rows a form that was sent has, from the names of its boxes. */
export function draftRowsSent(fields: Record<string, string>): number {
  let rows = 1;
  for (const name of Object.keys(fields)) {
    const match = /^quantity_([1-9]\d{0,2})$/.exec(name);
    if (match !== null) rows = Math.max(rows, Number(match[1]));
  }
  return Math.min(rows, MAX_QUOTE_LINES);
}

/** The rows to show: as many as are filled in or asked for, and never more than the store allows. */
export function draftRowsShown(filled: number, asked: number, maxLines: number): number {
  return Math.max(filled, Math.min(Math.max(filled, asked, 1), maxLines));
}

// --- What the form starts with -------------------------------------------------------------

/** Where the form's lines come from. */
export type DraftSource = 'draft' | 'revision' | 'request';

export interface DraftStart {
  source: DraftSource;
  /** The number the draft has, or will have. */
  revisionNo: number;
  /** What each box starts with, by its name. */
  values: Record<string, string>;
  /** `requestLines[i]` is the line of the request that row `i + 1` answers. */
  requestLines: (number | null)[];
  /** The name of a delivery method the draft names and the store no longer offers. */
  methodGone: string | null;
}

/** The draft that waits to be published, if there is one. */
export function draftOf(quote: Pick<AdminQuote, 'revisions'>): AdminQuoteRevision | undefined {
  return quote.revisions.find((revision) => revision.state === 'draft');
}

/**
 * What the draft form starts with: the draft that was saved; without one the revision the
 * buyer has, because the next one is a correction of it; and without either the lines that
 * were asked for, with their prices left empty for staff to fill in.
 */
export function draftStart(quote: AdminQuote): DraftStart {
  const draft = draftOf(quote);
  const sent = quote.revisions.find((revision) => revision.state === 'published');
  const from = draft ?? sent;
  const newest = Math.max(0, ...quote.revisions.map((revision) => revision.revisionNo));
  const revisionNo = draft?.revisionNo ?? newest + 1;
  const values: Record<string, string> = {};
  const fill = (row: number, part: DraftRowPart, value: string | null) => {
    values[draftField(part, row)] = value ?? '';
  };

  if (from === undefined) {
    quote.items.forEach((item, index) => {
      fill(index + 1, 'sku', item.sku);
      fill(index + 1, 'description', item.description);
      fill(index + 1, 'quantity', String(item.quantity));
    });
    return {
      source: 'request',
      revisionNo,
      values,
      requestLines: quote.items.map((item) => item.lineNo),
      methodGone: null,
    };
  }

  from.lines.forEach((line, index) => {
    fill(index + 1, 'sku', line.sku);
    fill(index + 1, 'description', line.description);
    fill(index + 1, 'quantity', String(line.quantity));
    fill(index + 1, 'price', rupeesText(line.unitPrice.amountMinor));
    fill(index + 1, 'note', line.note);
  });
  const { delivery } = from;
  const offered =
    delivery !== null && quote.deliveryMethods.some((method) => method.code === delivery.code);
  values.delivery = delivery === null ? TO_BE_ARRANGED : offered ? delivery.code : '';
  values.charge = from.totals.delivery === null ? '' : rupeesText(from.totals.delivery.amountMinor);
  // A day that can no longer be chosen is left out, so that somebody chooses a new one.
  const day = from.validUntilDate;
  values.validUntil =
    day !== null &&
    day >= quote.rules.earliestValidUntilDate &&
    day <= quote.rules.latestValidUntilDate
      ? day
      : '';
  values.noteToBuyer = from.noteToBuyer ?? '';
  return {
    source: draft === undefined ? 'revision' : 'draft',
    revisionNo,
    values,
    requestLines: from.lines.map((line) => line.requestLineNo),
    methodGone: delivery !== null && !offered ? delivery.name : null,
  };
}

// --- The draft -----------------------------------------------------------------------------

/** What the draft form comes to: the API's request, and the row each line was typed in. */
export interface QuoteDraftForm {
  draft: QuoteDraft;
  /** `rows[i]` is the row of the form that `draft.items[i]` came from. */
  rows: number[];
}

interface DraftRules {
  /** How many rows the form has. */
  rows: number;
  /** The first and the last day that may be chosen, as `YYYY-MM-DD`. */
  earliest: string;
  latest: string;
}

/**
 * The draft of a quotation, for a form of `rows` rows. A row with every box empty does not
 * count, and neither does one marked to be left out. Every row is checked, so that all of
 * what is wrong is said at once.
 *
 * It reads the boxes by name: which there are depends on the number of rows.
 */
export function quoteDraftFormSchema({ rows, earliest, latest }: DraftRules) {
  return z
    .record(z.string(), z.unknown())
    .transform((form, context): QuoteDraftForm | typeof z.NEVER => {
      let complete = true;
      const problem = (name: string, message: string) => {
        complete = false;
        context.addIssue({ code: 'custom', path: [name], message });
      };
      const text = (name: string): string => {
        const value = form[name];
        return typeof value === 'string' ? value.trim() : '';
      };
      const ticked = (name: string) => form[name] === true || form[name] === 'on';

      const items: QuoteDraft['items'] = [];
      const rowOf: number[] = [];
      const seen = new Map<string, number>();
      for (let row = 1; row <= rows; row += 1) {
        const box = (part: DraftRowPart) => draftField(part, row);
        if (ticked(draftField('remove', row))) continue;
        if (ROW_PARTS.every((part) => text(box(part)) === '')) continue;

        // A code is written in capitals; one typed in small letters is the same code.
        const sku = text(box('sku')).toUpperCase();
        const description = text(box('description'));
        const codeReads = skuSchema.safeParse(sku).success;
        const earlier = seen.get(sku);
        if (sku !== '' && !codeReads) {
          problem(box('sku'), 'This is not a product code. Correct it, or describe the item');
        } else if (sku !== '' && earlier !== undefined) {
          problem(
            box('sku'),
            `This code is on line ${earlier} already. Add the packs together there`,
          );
        } else if (sku === '' && description === '') {
          problem(
            box('sku'),
            'Give a product code or a description, or tick "Leave this line out"',
          );
        }
        if (codeReads) seen.set(sku, earlier ?? row);

        const packs = text(box('quantity'));
        const packsRead = /^\d{1,9}$/.test(packs);
        if (!packsRead) problem(box('quantity'), 'Enter a whole number of packs');

        const price = parseRupees(text(box('price')));
        if (price === null) {
          problem(
            box('price'),
            'Enter the price of one pack in rupees, such as 240 or 240.50, with no symbol',
          );
        }

        const request = text(draftField('request', row));
        const item = quoteDraftItemSchema.safeParse({
          requestLineNo: /^[1-9]\d{0,3}$/.test(request) ? Number(request) : null,
          sku: codeReads ? sku : null,
          // Where there is no code to read, the missing one is what was said above.
          description: description === '' && !codeReads ? 'unread' : description,
          quantity: packsRead ? Number(packs) : 1,
          unitPriceMinor: price ?? 1,
          note: text(box('note')),
        });
        if (item.success) {
          items.push(item.data);
          rowOf.push(row);
          continue;
        }
        for (const issue of item.error.issues) {
          const name = issue.path[0] === 'unitPriceMinor' ? 'price' : issue.path[0];
          problem(box(ROW_PARTS.find((part) => part === name) ?? 'sku'), issue.message);
        }
      }

      const method = text('delivery');
      const typedCharge = text('charge');
      let delivery: QuoteDraft['delivery'] = null;
      if (method === '') {
        problem('delivery', 'Choose a delivery method, or "To be arranged"');
      } else if (method === TO_BE_ARRANGED) {
        if (typedCharge !== '') {
          problem('charge', 'Leave this empty when delivery is to be arranged');
        }
      } else {
        const chargeMinor = parseRupees(typedCharge);
        if (chargeMinor === null) {
          problem(
            'charge',
            'Enter the delivery charge in rupees, such as 150 or 150.50. Enter 0 for no charge',
          );
        } else if (chargeMinor > MAX_DELIVERY_CHARGE_MINOR) {
          problem('charge', 'This is more than the store accepts for a delivery');
        } else {
          delivery = { methodCode: method, chargeMinor };
        }
      }

      const validUntil = text('validUntil');
      if (!z.iso.date().safeParse(validUntil).success) {
        problem('validUntil', 'Choose the last day the quotation can be accepted');
      } else if (validUntil < earliest) {
        problem('validUntil', `Choose ${formatDay(earliest)} or a later day`);
      } else if (validUntil > latest) {
        problem('validUntil', `Choose ${formatDay(latest)} or an earlier day`);
      }

      const noteToBuyer = text('noteToBuyer');
      if (noteToBuyer.length > MAX_QUOTE_NOTE_LENGTH) {
        problem('noteToBuyer', `Use at most ${MAX_QUOTE_NOTE_LENGTH} characters`);
      }

      if (!complete) return z.NEVER;
      return {
        draft: {
          validUntil,
          noteToBuyer: noteToBuyer === '' ? null : noteToBuyer,
          delivery,
          items,
        },
        rows: rowOf,
      };
    });
}

/** Where the API's complaint about the draft belongs in the form. */
export function draftFieldNames(rows: readonly number[]): Record<string, string> {
  const names: Record<string, string> = {
    items: '',
    delivery: 'delivery',
    'delivery.methodCode': 'delivery',
    'delivery.chargeMinor': 'charge',
  };
  rows.forEach((row, index) => {
    names[`items.${index}`] = draftField('sku', row);
    names[`items.${index}.requestLineNo`] = draftField('sku', row);
    names[`items.${index}.unitPriceMinor`] = draftField('price', row);
    for (const part of ['sku', 'description', 'quantity', 'note'] as const) {
      names[`items.${index}.${part}`] = draftField(part, row);
    }
  });
  return names;
}

// --- The other forms -----------------------------------------------------------------------

/** Publishing: the draft's number and when it was last saved, both in hidden fields. */
export const quotePublishFormSchema = z
  .object({
    revisionNo: z
      .string()
      .regex(/^[1-9]\d{0,4}$/)
      .transform(Number),
    draftUpdatedAt: z.string(),
  })
  .pipe(quotePublishSchema);

export const quoteCloseFormSchema = quoteCloseSchema;
export const quoteFollowUpFormSchema = quoteReviewHandledSchema;
