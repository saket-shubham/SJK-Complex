import { describe, expect, it } from 'vitest';
import { deriveKey } from './app-keys.js';
import {
  hashPassword,
  passwordNeedsRehash,
  verifyAgainstDecoy,
  verifyPassword,
} from './password.js';
import { seal, unseal } from './sealed.js';
import { hmacBase64Url, randomToken, safeEqual, sha256Hex } from './tokens.js';
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  otpauthUri,
  totpCode,
  totpStep,
  verifyTotp,
} from './totp.js';

describe('password hashing', () => {
  it('stores an Argon2id PHC string, never the password', async () => {
    const hash = await hashPassword('correct horse battery staple');

    expect(hash).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(hash).not.toContain('correct');
  });

  it('accepts the right password and refuses a wrong one', async () => {
    const hash = await hashPassword('correct horse battery staple');

    expect(await verifyPassword(hash, 'correct horse battery staple')).toBe(true);
    expect(await verifyPassword(hash, 'correct horse battery stapl')).toBe(false);
    expect(await verifyPassword(hash, '')).toBe(false);
  });

  it('salts: the same password never hashes to the same value twice', async () => {
    const [first, second] = await Promise.all([
      hashPassword('same password'),
      hashPassword('same password'),
    ]);
    expect(first).not.toBe(second);
  });

  it('treats two Unicode spellings of one password as the same', async () => {
    const composed = 'caf\u00e9-au-lait-1234';
    const decomposed = 'cafe\u0301-au-lait-1234';
    expect(await verifyPassword(await hashPassword(composed), decomposed)).toBe(true);
  });

  it('verifies a hash made with other cost settings, and says it should be replaced', async () => {
    // Made by this module with m=8192, t=1: older, weaker settings.
    const { argon2Sync } = await import('node:crypto');
    const salt = Buffer.from('0123456789abcdef');
    const tag = argon2Sync('argon2id', {
      message: Buffer.from('an older password'),
      nonce: salt,
      parallelism: 1,
      tagLength: 32,
      memory: 8192,
      passes: 1,
    });
    const b64 = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '');
    const old = `$argon2id$v=19$m=8192,t=1,p=1$${b64(salt)}$${b64(tag)}`;

    expect(await verifyPassword(old, 'an older password')).toBe(true);
    expect(passwordNeedsRehash(old)).toBe(true);
    expect(passwordNeedsRehash(await hashPassword('anything at all'))).toBe(false);
  });

  it('answers "no" to a stored value it cannot read, without throwing', async () => {
    for (const stored of [
      '',
      'plaintext',
      '$2b$12$abcdefghijklmnopqrstuv',
      '$argon2id$v=19$m=1,t=1,p=1$c2FsdHNhbHQ$aGFzaA',
    ]) {
      expect(await verifyPassword(stored, 'whatever'), stored).toBe(false);
      expect(passwordNeedsRehash(stored), stored).toBe(true);
    }
  });

  it('refuses a stored hash that asks for an unreasonable amount of memory', async () => {
    const greedy = `$argon2id$v=19$m=4194304,t=2,p=1$${'A'.repeat(22)}$${'A'.repeat(43)}`;
    expect(await verifyPassword(greedy, 'whatever')).toBe(false);
  });

  it('spends the time of a real check for an address with no account', async () => {
    expect(await verifyAgainstDecoy('whatever')).toBe(false);
  });
});

describe('tokens', () => {
  it('makes 256-bit random tokens that are safe in a URL', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => randomToken()));
    expect(tokens.size).toBe(50);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('hashes to 64 hexadecimal characters', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('compares without caring about length differences', () => {
    expect(safeEqual('same', 'same')).toBe(true);
    expect(safeEqual('same', 'sama')).toBe(false);
    expect(safeEqual('same', 'longer value')).toBe(false);
  });
});

describe('derived keys', () => {
  const secret = 'unit-test-secret-unit-test-secret-1234';

  it('gives each purpose a different key, the same every time', () => {
    const csrf = deriveKey(secret, 'csrf');
    const mail = deriveKey(secret, 'mail-token');

    expect(csrf).toHaveLength(32);
    expect(csrf.equals(deriveKey(secret, 'csrf'))).toBe(true);
    expect(csrf.equals(mail)).toBe(false);
    expect(csrf.equals(deriveKey(`${secret}x`, 'csrf'))).toBe(false);
  });

  it('so a value signed for one purpose does not pass for another', () => {
    const signed = hmacBase64Url(deriveKey(secret, 'csrf'), 'value');
    expect(hmacBase64Url(deriveKey(secret, 'mail-token'), 'value')).not.toBe(signed);
  });
});

describe('sealing a stored secret', () => {
  const key = deriveKey('unit-test-secret-unit-test-secret-1234', 'mfa-secret');

  it('round-trips, and never stores the value in the clear', () => {
    const sealed = seal(key, 'JBSWY3DPEHPK3PXP');

    expect(sealed).not.toContain('JBSWY3DPEHPK3PXP');
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(unseal(key, sealed)).toBe('JBSWY3DPEHPK3PXP');
    expect(seal(key, 'JBSWY3DPEHPK3PXP')).not.toBe(sealed);
  });

  it('refuses a changed value, another key and nonsense', () => {
    const sealed = seal(key, 'JBSWY3DPEHPK3PXP');
    const parts = sealed.split('.');
    const tampered = [parts[0], parts[1], `${parts[2]?.slice(0, -2)}AA`, parts[3]].join('.');

    expect(unseal(key, tampered)).toBeUndefined();
    expect(
      unseal(deriveKey('another-secret-another-secret-123456', 'mfa-secret'), sealed),
    ).toBeUndefined();
    expect(unseal(key, 'not sealed at all')).toBeUndefined();
    expect(unseal(key, 'v2.a.b.c')).toBeUndefined();
  });
});

describe('one-time codes (RFC 6238)', () => {
  // The SHA-1 test vectors of RFC 6238, Appendix B, cut to six digits.
  const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));
  const VECTORS: ReadonlyArray<[seconds: number, code: string]> = [
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ];

  it('matches the published test vectors', () => {
    for (const [seconds, code] of VECTORS) {
      expect(totpCode(RFC_SECRET, totpStep(new Date(seconds * 1000))), String(seconds)).toBe(code);
    }
  });

  it('base32 round-trips', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
    expect(() => base32Decode('not base32!')).toThrow();
  });

  it('accepts the current code and the one on either side, and nothing further away', () => {
    const now = new Date(1_700_000_000_000);
    const step = totpStep(now);

    for (const offset of [-1n, 0n, 1n]) {
      expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + offset), { now })).toBe(
        step + offset,
      );
    }
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 2n), { now })).toBeUndefined();
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2n), { now })).toBeUndefined();
  });

  it('refuses a code that was already used, and any older one', () => {
    const now = new Date(1_700_000_000_000);
    const step = totpStep(now);
    const code = totpCode(RFC_SECRET, step);

    expect(verifyTotp(RFC_SECRET, code, { now, lastStep: step })).toBeUndefined();
    expect(
      verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1n), { now, lastStep: step }),
    ).toBeUndefined();
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1n), { now, lastStep: step })).toBe(
      step + 1n,
    );
    expect(verifyTotp(RFC_SECRET, code, { now, lastStep: null })).toBe(step);
  });

  it('refuses what is not six digits', () => {
    const now = new Date();
    for (const code of ['', '12345', '1234567', 'abcdef', '12 456']) {
      expect(verifyTotp(RFC_SECRET, code, { now }), code).toBeUndefined();
    }
  });

  it('builds the address an authenticator app opens', () => {
    const uri = otpauthUri({
      secret: 'JBSWY3DPEHPK3PXP',
      account: 'asha@example.com',
      issuer: 'Fixwell Supply (demo)',
    });
    const url = new URL(uri);

    expect(uri.startsWith('otpauth://totp/Fixwell%20Supply%20(demo):asha%40example.com?')).toBe(
      true,
    );
    expect(url.searchParams.get('secret')).toBe('JBSWY3DPEHPK3PXP');
    expect(url.searchParams.get('issuer')).toBe('Fixwell Supply (demo)');
    expect(url.searchParams.get('digits')).toBe('6');
    expect(url.searchParams.get('period')).toBe('30');
  });
});
