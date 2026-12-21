import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Time-based one-time passwords (RFC 6238) with the settings every authenticator app
// supports: HMAC-SHA-1, six digits, a new code every 30 seconds. Written on `node:crypto`
// so that sign-in depends on no third-party package.

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PERIOD_SECONDS = 30;
const DIGITS = 6;

export function base32Encode(bytes: Buffer): string {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  let text = '';
  for (let index = 0; index < bits.length; index += 5) {
    text += BASE32.charAt(Number.parseInt(bits.slice(index, index + 5).padEnd(5, '0'), 2));
  }
  return text;
}

export function base32Decode(text: string): Buffer {
  let bits = '';
  for (const character of text.replace(/=+$/, '').toUpperCase()) {
    const value = BASE32.indexOf(character);
    if (value === -1) throw new Error('Not a base32 value');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

/** A new authenticator key: 160 random bits, as base32 text. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** The 30-second step that contains `now`. */
export function totpStep(now: Date): bigint {
  return BigInt(Math.floor(now.getTime() / 1000 / PERIOD_SECONDS));
}

/** The code for one step. */
export function totpCode(secret: string, step: bigint): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(step);
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = (digest.at(-1) ?? 0) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

export interface TotpCheck {
  now: Date;
  /**
   * The step of the last code accepted for this key. A code for that step or an earlier one
   * is refused, so a code that was watched being typed cannot be used again.
   */
  lastStep?: bigint | null | undefined;
}

/**
 * Checks a code against the current step and the one on either side, which allows for a
 * clock that is up to 30 seconds out. Returns the step that matched, to be stored as the
 * new `lastStep`, or undefined when the code is not acceptable.
 */
export function verifyTotp(secret: string, code: string, check: TotpCheck): bigint | undefined {
  if (!/^\d{6}$/.test(code)) return undefined;
  const current = totpStep(check.now);
  const given = Buffer.from(code, 'utf8');
  let matched: bigint | undefined;
  for (const step of [current - 1n, current, current + 1n]) {
    const expected = Buffer.from(totpCode(secret, step), 'utf8');
    // Every candidate is compared, so the time taken does not say which one matched.
    if (timingSafeEqual(given, expected) && matched === undefined) matched = step;
  }
  if (matched === undefined) return undefined;
  if (check.lastStep !== undefined && check.lastStep !== null && matched <= check.lastStep) {
    return undefined;
  }
  return matched;
}

/** The address an authenticator app opens to add the key. */
export function otpauthUri(options: { secret: string; account: string; issuer: string }): string {
  const label = `${encodeURIComponent(options.issuer)}:${encodeURIComponent(options.account)}`;
  const query = new URLSearchParams({
    secret: options.secret,
    issuer: options.issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
