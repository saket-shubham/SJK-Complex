import { randomInt } from 'node:crypto';

/**
 * The characters of a quotation number: digits and capitals without I, L, O and U, as in an
 * order number, so that none is mistaken for another when a number is read out.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** What every quotation number looks like, such as `QR-7K3M9-Q2X4T`. */
export const QUOTE_NUMBER_PATTERN = /^QR-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/;

/**
 * A new quotation number: ten random characters. It says nothing about how many requests
 * there have been, and the next one cannot be guessed from it.
 */
export function newQuoteNumber(pick: (below: number) => number = randomInt): string {
  let text = '';
  for (let index = 0; index < 10; index += 1) {
    text += ALPHABET[pick(ALPHABET.length)];
  }
  return `QR-${text.slice(0, 5)}-${text.slice(5)}`;
}
