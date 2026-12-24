// Reading and writing comma-separated text (RFC 4180), with no dependency.
//
// The reader is strict: a file that is not well formed is refused whole, with the line where
// it went wrong, instead of being read as something its author did not mean.

export type CsvResult = { ok: true; rows: string[][] } | { ok: false; message: string };

/**
 * Splits CSV text into rows of cells. Accepts a byte-order mark, Windows and Unix line ends,
 * quoted cells with commas, line breaks and doubled quotes inside them. Rows that are
 * entirely empty are dropped. Cells are not trimmed here.
 */
export function parseCsv(text: string): CsvResult {
  if (text.includes('\u0000')) {
    return { ok: false, message: 'The file is not text. Save it as CSV (UTF-8) and try again.' };
  }
  const source = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  /** True once the current cell has had a closing quote: only a separator may follow. */
  let closed = false;
  let line = 1;

  const endCell = (): void => {
    row.push(cell);
    cell = '';
    closed = false;
  };
  const endRow = (): void => {
    endCell();
    if (row.some((value) => value !== '')) rows.push(row);
    row = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        if (char === '\n') line += 1;
        cell += char;
      }
      continue;
    }
    if (char === ',') {
      endCell();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      endRow();
      line += 1;
    } else if (closed) {
      return { ok: false, message: `Line ${line}: text follows a closing quotation mark.` };
    } else if (char === '"') {
      if (cell !== '') {
        return { ok: false, message: `Line ${line}: a quotation mark in the middle of a value.` };
      }
      quoted = true;
    } else {
      cell += char;
    }
  }
  if (quoted) {
    return { ok: false, message: `Line ${line}: a quotation mark is opened and never closed.` };
  }
  if (cell !== '' || row.length > 0) endRow();
  return { ok: true, rows };
}

/**
 * Characters that make a spreadsheet program treat a cell as a formula. A minus sign is one of
 * them unless the whole cell is a plain number: `-12.5` is a number, `-1-1` and
 * `-2+3+cmd|' /C calc'!A0` are formulas that merely begin like one.
 */
const FORMULA_START = /^[=+@\t\r]|^-(?!\d+(\.\d+)?$)/;

/**
 * One cell, safe to open in a spreadsheet program: a value that would be run as a formula
 * gets a leading apostrophe, and a value with a comma, quote or line break is quoted.
 */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Rows of cells as CSV text, with Windows line ends, which every spreadsheet program reads. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => `${row.map(csvCell).join(',')}\r\n`).join('');
}
