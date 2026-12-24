import type { QuoteTerms } from '@app/contracts';

/**
 * The terms every quotation carries, copied into each revision when it is published.
 *
 * They are a draft: the owner has approved no terms for quotations (decisions D6, D26 and
 * D30). A page shows them under "Draft terms, not yet approved by the business owner".
 * They say only what the store does today: prices for one pack, a date until which the
 * quotation can be accepted, no tax shown, payment in full and in advance through the
 * store's own checkout (no credit), delivery to the PIN code stated, and goods subject to
 * stock. They promise no delivery time.
 *
 * When the owner approves a wording, it becomes a new version here whose name does not
 * begin with `draft-`; revisions already published keep the copy they were published with.
 */
export const QUOTE_TERMS = {
  version: 'draft-1',
  sentences: [
    'Prices are for one pack, in Indian rupees.',
    'This quotation can be accepted until the end of the date shown on it.',
    'No tax is shown, and this quotation is not a tax invoice.',
    'Payment is in full, in advance, through the store’s checkout. No credit is given.',
    'Delivery is to the PIN code stated on the quotation.',
    'Goods are subject to stock at the moment the quotation is accepted.',
  ],
} as const satisfies { version: string; sentences: readonly string[] };

/** Terms as an answer carries them. A version named `draft-…` is not approved. */
export function termsOf(version: string, sentences: readonly string[]): QuoteTerms {
  return { version, approved: !version.startsWith('draft-'), sentences: [...sentences] };
}

/** The sentences of a stored copy. Anything that is not a list of text reads as empty. */
export function storedSentences(stored: unknown): string[] {
  return Array.isArray(stored)
    ? stored.filter((one): one is string => typeof one === 'string')
    : [];
}
