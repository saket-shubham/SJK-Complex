// Comma-separated values for the reports, written so that a spreadsheet program shows what
// is in the file and runs none of it.
//
// A cell is made by one of the functions below and by nothing else, which is what the type
// is for: a text always passes the formula guard, and a number is always written by us.

declare const cellBrand: unique symbol;
/** One cell, already quoted and made safe. */
export type CsvCell = string & { readonly [cellBrand]: true };

/**
 * What makes a spreadsheet program take a cell for a formula, or for a command to another
 * program: an equals sign, a plus, a minus or an at sign at its start, and a tab or a
 * carriage return, which some programs skip before they look.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * A cell is put in quotes when it holds a quote, a line break or anything a program might
 * split cells at: the comma this file uses, and the semicolon and the tab that some
 * spreadsheets take instead, which would otherwise start a new cell in the middle of a text.
 */
function quoted(value: string): string {
  return /[",;\t\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * A text. One that begins like a formula gets an apostrophe before it, which a spreadsheet
 * shows as plain text; the value is otherwise unchanged. Nothing for `null`.
 */
export function text(value: string | null | undefined): CsvCell {
  if (value === null || value === undefined) return '' as CsvCell;
  return quoted(FORMULA_START.test(value) ? `'${value}` : value) as CsvCell;
}

/** A whole number, written in digits. A negative one keeps its sign: it is a number. */
export function whole(value: number | bigint | null | undefined): CsvCell {
  if (value === null || value === undefined) return '' as CsvCell;
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new Error('A report cell is not a whole number');
  }
  return value.toString() as CsvCell;
}

/** An amount in paise as rupees with two decimals, such as `1250.00`. No sign of a currency. */
export function rupees(amountMinor: bigint | null | undefined): CsvCell {
  if (amountMinor === null || amountMinor === undefined) return '' as CsvCell;
  const negative = amountMinor < 0n;
  const absolute = negative ? -amountMinor : amountMinor;
  const paise = (absolute % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${(absolute / 100n).toString()}.${paise}` as CsvCell;
}

/** A moment, in UTC, in ISO 8601. Nothing for `null`. */
export function moment(value: Date | null | undefined): CsvCell {
  if (value === null || value === undefined) return '' as CsvCell;
  return value.toISOString() as CsvCell;
}

/** `yes` or `no`. */
export function yesNo(value: boolean): CsvCell {
  return (value ? 'yes' : 'no') as CsvCell;
}

/** The file: the header row, then the rows, each line ended with CRLF. */
export function toCsvFile(
  header: readonly string[],
  rows: readonly (readonly CsvCell[])[],
): string {
  for (const row of rows) {
    if (row.length !== header.length) {
      throw new Error('A report row does not have as many cells as the header');
    }
  }
  return [header.map((name) => text(name)), ...rows].map((row) => `${row.join(',')}\r\n`).join('');
}
