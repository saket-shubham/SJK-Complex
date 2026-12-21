// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  formatDateIST,
  formatDateTimeIST,
  formatMoney,
  formatLength,
  formatPack,
  formatPerPack,
  formatPhone,
  formatWeight,
  kilogramsText,
  phoneForInput,
  formatTimeIST,
  keepUnitsTogether,
} from './format';

describe('formatTimeIST', () => {
  it('shows India Standard Time whatever time zone the machine is in', () => {
    expect(formatTimeIST('2026-12-18T15:45:04.000Z')).toBe('21:15:04 IST');
    expect(formatTimeIST('2026-06-01T00:00:00.000Z')).toBe('05:30:00 IST');
  });

  it('writes midnight as 00, not 24', () => {
    expect(formatTimeIST('2026-12-18T18:30:00.000Z')).toBe('00:00:00 IST');
  });
});

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' as const });

describe('formatMoney', () => {
  it('shows whole rupees without decimals', () => {
    expect(formatMoney(inr(18_000))).toBe('₹180');
    expect(formatMoney(inr(0))).toBe('₹0');
  });

  it('shows paise with two digits when there are any', () => {
    expect(formatMoney(inr(9_950))).toBe('₹99.50');
    expect(formatMoney(inr(9_905))).toBe('₹99.05');
    expect(formatMoney(inr(5))).toBe('₹0.05');
  });

  it('groups digits the Indian way: the last three, then pairs', () => {
    expect(formatMoney(inr(99_900))).toBe('₹999');
    expect(formatMoney(inr(145_000))).toBe('₹1,450');
    expect(formatMoney(inr(1_234_500))).toBe('₹12,345');
    expect(formatMoney(inr(12_345_600))).toBe('₹1,23,456');
    expect(formatMoney(inr(123_456_789))).toBe('₹12,34,567.89');
    expect(formatMoney(inr(1_000_000_000))).toBe('₹1,00,00,000');
  });
});

describe('formatPack and formatPerPack', () => {
  it.each([
    [{ quantity: 1, unit: 'piece' }, '1 piece', 'per piece'],
    [{ quantity: 50, unit: 'piece' }, 'Pack of 50', 'per pack of 50'],
    [{ quantity: 1, unit: 'pair' }, '1 pair', 'per pair'],
    [{ quantity: 2, unit: 'pair' }, 'Pack of 2 pairs', 'per pack of 2 pairs'],
    [{ quantity: 1, unit: 'set' }, '1 set', 'per set'],
    [{ quantity: 4, unit: 'set' }, 'Pack of 4 sets', 'per pack of 4 sets'],
    [{ quantity: 1, unit: 'metre' }, '1 metre', 'per metre'],
    [{ quantity: 5, unit: 'metre' }, '5 metres', 'per 5 metres'],
  ] as const)('describes %o as "%s" and "%s"', (pack, contents, perPack) => {
    expect(formatPack(pack)).toBe(contents);
    expect(formatPerPack(pack)).toBe(perPack);
  });
});

describe('keepUnitsTogether', () => {
  const NBSP = '\u00A0';

  it('ties a number to the unit after it', () => {
    expect(keepUnitsTogether('Towel rail 600 mm, stainless')).toBe(
      `Towel rail 600${NBSP}mm, stainless`,
    );
    expect(keepUnitsTogether('Hose 1 m')).toBe(`Hose 1${NBSP}m`);
    expect(keepUnitsTogether('Sealant 300 ml and 2 kg filler')).toBe(
      `Sealant 300${NBSP}ml and 2${NBSP}kg filler`,
    );
  });

  it('keeps both sides of a multiplication sign with it', () => {
    expect(keepUnitsTogether('Hex bolt M8 × 40 mm, zinc plated')).toBe(
      `Hex bolt M8${NBSP}×${NBSP}40${NBSP}mm, zinc plated`,
    );
  });

  it('lets a line end before the second multiplication sign and any after it', () => {
    expect(keepUnitsTogether('Rack, 900 × 300 × 1500 mm')).toBe(
      `Rack, 900${NBSP}×${NBSP}300 ×${NBSP}1500${NBSP}mm`,
    );
    expect(keepUnitsTogether('Box 1 × 2 × 3 × 4 cm')).toBe(
      `Box 1${NBSP}×${NBSP}2 ×${NBSP}3 ×${NBSP}4${NBSP}cm`,
    );
  });

  it('leaves words that only start like a unit alone', () => {
    expect(keepUnitsTogether('Pack of 4 mounting plates')).toBe('Pack of 4 mounting plates');
    expect(keepUnitsTogether('Set of 2 gaskets')).toBe('Set of 2 gaskets');
    expect(keepUnitsTogether('No sizes here')).toBe('No sizes here');
  });
});

describe('dates in India', () => {
  it('shows the date as it is on the clock in India, not in UTC', () => {
    // 20:00 UTC on the 18th is 01:30 on the 19th in India.
    expect(formatDateIST('2026-12-18T20:00:00.000Z')).toBe('19 Dec 2026');
    expect(formatDateIST('2026-12-18T18:29:59.000Z')).toBe('18 Dec 2026');
    expect(formatDateIST('2026-12-31T18:30:00.000Z')).toBe('1 Jan 2027');
  });

  it('shows date and time with the zone named', () => {
    expect(formatDateTimeIST('2026-12-19T08:35:00.000Z')).toBe('19 Dec 2026, 14:05 IST');
    expect(formatDateTimeIST('2026-03-04T18:30:00.000Z')).toBe('5 Mar 2026, 00:00 IST');
  });
});

describe('formatWeight', () => {
  it('shows grams below a kilogram and kilograms from there on', () => {
    expect(formatWeight(750)).toBe('750\u00A0g');
    expect(formatWeight(1000)).toBe('1\u00A0kg');
    expect(formatWeight(2500)).toBe('2.5\u00A0kg');
    expect(formatWeight(20_000)).toBe('20\u00A0kg');
    expect(formatWeight(18_125)).toBe('18.125\u00A0kg');
  });
});

describe('kilogramsText', () => {
  it('gives the kilograms a form field asks for, without needless zeros', () => {
    expect(kilogramsText(20_000)).toBe('20');
    expect(kilogramsText(2500)).toBe('2.5');
    expect(kilogramsText(1)).toBe('0.001');
  });
});

describe('formatLength', () => {
  it('shows millimetres below a metre and metres from there on', () => {
    expect(formatLength(420)).toBe('420\u00A0mm');
    expect(formatLength(1200)).toBe('1.2\u00A0m');
    expect(formatLength(2000)).toBe('2\u00A0m');
  });
});

describe('formatPhone', () => {
  it('spaces a stored Indian mobile number for reading', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210');
  });

  it('leaves anything else as it is', () => {
    expect(formatPhone('12345')).toBe('12345');
  });
});

describe('phoneForInput', () => {
  it('gives the ten digits a form field asks for', () => {
    expect(phoneForInput('+919876543210')).toBe('9876543210');
  });

  it('gives an empty field when no number is stored', () => {
    expect(phoneForInput(null)).toBe('');
    expect(phoneForInput(undefined)).toBe('');
  });

  it('leaves anything else as it is', () => {
    expect(phoneForInput('12345')).toBe('12345');
  });
});
