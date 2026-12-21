import { randomInt } from 'node:crypto';

/**
 * The characters of an order number: digits and capitals without I, L, O and U, so that
 * none is mistaken for another when a number is read out or copied by hand.
 */
export const ORDER_NUMBER_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** What every order number looks like, such as `SO-7K3M9-Q2X4T`. */
export const ORDER_NUMBER_PATTERN = /^SO-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/;

/**
 * A new order number: ten random characters, about 10^15 possibilities. It says nothing
 * about how many orders there have been, and the next one cannot be guessed from it.
 */
export function newOrderNumber(pick: (below: number) => number = randomInt): string {
  let text = '';
  for (let index = 0; index < 10; index += 1) {
    text += ORDER_NUMBER_ALPHABET[pick(ORDER_NUMBER_ALPHABET.length)];
  }
  return `SO-${text.slice(0, 5)}-${text.slice(5)}`;
}

/** What every order summary's number looks like, such as `OS-7K3M9-Q2X4T`. */
export const DOCUMENT_NUMBER_PATTERN = /^OS-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/;

/** A new number for an order summary: made as an order number is, with its own prefix. */
export function newDocumentNumber(pick: (below: number) => number = randomInt): string {
  return `OS${newOrderNumber(pick).slice(2)}`;
}
