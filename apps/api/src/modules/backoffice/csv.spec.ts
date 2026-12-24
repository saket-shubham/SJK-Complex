import { describe, expect, it } from 'vitest';
import { moment, rupees, text, toCsvFile, whole, yesNo } from './csv.js';

describe('report cells', () => {
  it('puts an apostrophe before a text that a spreadsheet could run', () => {
    expect(text('=1+1')).toBe("'=1+1");
    expect(text('+91 98765 43210')).toBe("'+91 98765 43210");
    expect(text('-2+3')).toBe("'-2+3");
    expect(text('-12')).toBe("'-12");
    expect(text('@SUM(A1:A9)')).toBe("'@SUM(A1:A9)");
    // A tab at the start is both guarded and quoted, like the carriage return below.
    expect(text('\t=1+1')).toBe('"\'\t=1+1"');
    expect(text('=HYPERLINK("http://x.example","click")')).toBe(
      '"\'=HYPERLINK(""http://x.example"",""click"")"',
    );
    expect(text("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
    // A carriage return at the start is both guarded and quoted.
    expect(text('\r=1')).toBe('"\'\r=1"');
  });

  it('leaves every other text as it is', () => {
    expect(text('ORD-7K3M9-Q2X4T')).toBe('ORD-7K3M9-Q2X4T');
    expect(text('Brass hinge 100 mm')).toBe('Brass hinge 100 mm');
    expect(text('a = b')).toBe('a = b');
    expect(text('')).toBe('');
    expect(text(null)).toBe('');
    expect(text(undefined)).toBe('');
  });

  it('quotes a text with a comma, a quotation mark or a line break', () => {
    expect(text('Hinge, brass')).toBe('"Hinge, brass"');
    expect(text('5" hinge')).toBe('"5"" hinge"');
    expect(text('two\nlines')).toBe('"two\nlines"');
  });

  it('quotes a text that a program reading semicolons or tabs would split', () => {
    // Split at the semicolon, the second half would be a cell that begins like a formula.
    expect(text('Pune;=A1')).toBe('"Pune;=A1"');
    expect(text('Pune\t=A1')).toBe('"Pune\t=A1"');
    expect(text('a;b')).toBe('"a;b"');
  });

  it('writes numbers, amounts, moments and yes or no itself', () => {
    expect(whole(0)).toBe('0');
    expect(whole(-3)).toBe('-3');
    expect(whole(125000n)).toBe('125000');
    expect(whole(null)).toBe('');
    expect(() => whole(1.5)).toThrow();

    expect(rupees(0n)).toBe('0.00');
    expect(rupees(5n)).toBe('0.05');
    expect(rupees(125000n)).toBe('1250.00');
    expect(rupees(99999999999n)).toBe('999999999.99');
    expect(rupees(-4900n)).toBe('-49.00');
    expect(rupees(null)).toBe('');

    expect(moment(new Date('2027-01-31T18:30:00.000Z'))).toBe('2027-01-31T18:30:00.000Z');
    expect(moment(null)).toBe('');
    expect(yesNo(true)).toBe('yes');
    expect(yesNo(false)).toBe('no');
  });
});

describe('toCsvFile', () => {
  it('writes the header first and ends every line with CRLF', () => {
    expect(
      toCsvFile(
        ['code', 'on_hand', 'demo'],
        [
          [text('A-1'), whole(4), yesNo(false)],
          [text('=B'), whole(-1), yesNo(true)],
        ],
      ),
    ).toBe("code,on_hand,demo\r\nA-1,4,no\r\n'=B,-1,yes\r\n");
  });

  it('writes only the header when there is no row', () => {
    expect(toCsvFile(['a', 'b'], [])).toBe('a,b\r\n');
  });

  it('refuses a row that does not fit the header', () => {
    expect(() => toCsvFile(['a', 'b'], [[text('only one')]])).toThrow();
  });
});
