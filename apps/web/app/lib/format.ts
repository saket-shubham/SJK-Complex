// Formatting that must give the same text on the server and in the browser, whatever time
// zone or language either is set to. A difference would make React replace the server's HTML
// on load. That is why money and packs are formatted by hand here and not by the runtime's
// locale data, which is not the same in every browser.
import type { Money, Pack, PackUnit } from '@app/contracts';

const INDIA_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Time of day in India Standard Time, for example "21:15:04 IST". */
export function formatTimeIST(isoDateTime: string): string {
  return `${INDIA_TIME.format(new Date(isoDateTime))} IST`;
}

/** Digits grouped the Indian way: the last three, then pairs. 1234567 becomes "12,34,567". */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${head},${digits.slice(-3)}`;
}

/**
 * An amount of money for display, for example "₹1,450" or "₹99.50".
 *
 * Amounts arrive from the API as whole paise, so the sum is exact. Whole rupees are shown
 * without decimals; anything else always with two.
 */
export function formatMoney(money: Money): string {
  const rupees = Math.trunc(money.amountMinor / 100);
  const paise = money.amountMinor % 100;
  const fraction = paise === 0 ? '' : `.${String(paise).padStart(2, '0')}`;
  return `₹${groupIndian(String(rupees))}${fraction}`;
}

const NO_BREAK_SPACE = '\u00A0';

/**
 * A multiplication sign that follows another one and the size between them. (A space that
 * does not break counts as white space, so `\S+` is one size.)
 */
const LATER_SIGN = /(?<=\u00A0×\u00A0\S+)\u00A0×\u00A0/g;

/**
 * Keeps a size on one line, with spaces that do not break: a number stays with the unit after
 * it ("100 mm"), and both sides of a multiplication sign stay with it ("M8 × 40 mm"). Without
 * this a line can end with "100" and the next one start with "mm". For product names and
 * other text with sizes.
 *
 * Three sizes in a row ("900 × 300 × 1500 mm") are wider than a product card on a phone, so
 * from the second multiplication sign on, a line may end before the sign.
 */
export function keepUnitsTogether(text: string): string {
  return text
    .replace(/(\d) (mm|cm|m|kg|g|ml|l)(?![\p{L}\p{N}])/gu, `$1${NO_BREAK_SPACE}$2`)
    .replace(/ × /g, `${NO_BREAK_SPACE}×${NO_BREAK_SPACE}`)
    .replace(LATER_SIGN, ` ×${NO_BREAK_SPACE}`);
}

const UNIT_NAMES: Record<PackUnit, { one: string; many: string }> = {
  piece: { one: 'piece', many: 'pieces' },
  pair: { one: 'pair', many: 'pairs' },
  set: { one: 'set', many: 'sets' },
  metre: { one: 'metre', many: 'metres' },
};

/** What one pack contains, for example "Pack of 10", "1 pair" or "5 metres". */
export function formatPack(pack: Pack): string {
  const names = UNIT_NAMES[pack.unit];
  if (pack.quantity === 1) return `1 ${names.one}`;
  if (pack.unit === 'metre') return `${pack.quantity} ${names.many}`;
  return pack.unit === 'piece'
    ? `Pack of ${pack.quantity}`
    : `Pack of ${pack.quantity} ${names.many}`;
}

/**
 * What a price buys, to print next to it: "per piece", "per pack of 10", "per 5 metres".
 * Prices are always for one pack, and this says what that pack is.
 */
export function formatPerPack(pack: Pack): string {
  const names = UNIT_NAMES[pack.unit];
  if (pack.quantity === 1) return `per ${names.one}`;
  if (pack.unit === 'metre') return `per ${pack.quantity} ${names.many}`;
  return pack.unit === 'piece'
    ? `per pack of ${pack.quantity}`
    : `per pack of ${pack.quantity} ${names.many}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** India Standard Time is five and a half hours ahead of UTC all year. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** The moment shifted so that its UTC fields read as the clock in India. */
function inIndia(isoDateTime: string): Date {
  return new Date(new Date(isoDateTime).getTime() + IST_OFFSET_MS);
}

/** The date in India, for example "19 Dec 2026". */
export function formatDateIST(isoDateTime: string): string {
  const date = inIndia(isoDateTime);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()] ?? ''} ${date.getUTCFullYear()}`;
}

/** The date and time in India, for example "19 Dec 2026, 14:05 IST". */
export function formatDateTimeIST(isoDateTime: string): string {
  const date = inIndia(isoDateTime);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${formatDateIST(isoDateTime)}, ${two(date.getUTCHours())}:${two(date.getUTCMinutes())} IST`;
}

/** A stored phone number ("+919876543210") spaced for reading: "+91 98765 43210". */
export function formatPhone(phone: string): string {
  const match = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return match === null ? phone : `+91 ${match[1] ?? ''} ${match[2] ?? ''}`;
}

/**
 * A stored phone number as it goes into a form field: the ten digits, which is what the
 * field's hint asks for. Nothing stored gives an empty field.
 */
export function phoneForInput(phone: string | null | undefined): string {
  if (phone === null || phone === undefined) return '';
  const match = /^\+91(\d{10})$/.exec(phone);
  return match === null ? phone : (match[1] ?? '');
}

/** A weight for reading: "750 g" below a kilogram, "20 kg" or "2.5 kg" from there on. */
export function formatWeight(grams: number): string {
  if (grams < 1000) return `${grams}${NO_BREAK_SPACE}g`;
  const kilograms = (grams / 1000).toFixed(3).replace(/\.?0+$/, '');
  return `${kilograms}${NO_BREAK_SPACE}kg`;
}

/** A weight in grams as kilograms for a form's box: 20000 is "20", 2500 is "2.5". */
export function kilogramsText(grams: number): string {
  return (grams / 1000).toFixed(3).replace(/\.?0+$/, '');
}

/** A length for reading: "420 mm" below a metre, "1.2 m" from there on. */
export function formatLength(millimetres: number): string {
  if (millimetres < 1000) return `${millimetres}${NO_BREAK_SPACE}mm`;
  const metres = (millimetres / 1000).toFixed(3).replace(/\.?0+$/, '');
  return `${metres}${NO_BREAK_SPACE}m`;
}

/** The size of a file for reading: "640 KB", "1.4 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
