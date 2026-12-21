import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MIN_LENGTH,
  RESERVED_ROLES,
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  emailSchema,
  mfaCodeSchema,
  newPasswordSchema,
  phoneSchema,
  registerRequestSchema,
  setRolesRequestSchema,
  updateProfileRequestSchema,
} from './identity.js';

describe('roles', () => {
  it('has a label for every staff role', () => {
    expect(Object.keys(STAFF_ROLE_LABELS).sort()).toEqual([...STAFF_ROLES].sort());
  });

  it('keeps the reserved seller role out of what can be given', () => {
    expect(RESERVED_ROLES).toEqual(['seller']);
    expect(STAFF_ROLES as readonly string[]).not.toContain('seller');
    const result = setRolesRequestSchema.safeParse({ roles: ['seller'], reason: 'testing it' });
    expect(result.success).toBe(false);
  });

  it('has no customer role: every account can buy', () => {
    expect(STAFF_ROLES as readonly string[]).not.toContain('customer');
  });

  it('refuses a role listed twice and a change without a reason', () => {
    expect(
      setRolesRequestSchema.safeParse({ roles: ['admin', 'admin'], reason: 'twice over' }).success,
    ).toBe(false);
    expect(setRolesRequestSchema.safeParse({ roles: ['admin'], reason: 'hm' }).success).toBe(false);
    expect(setRolesRequestSchema.safeParse({ roles: [], reason: 'Left the company' }).success).toBe(
      true,
    );
  });
});

describe('emailSchema', () => {
  it('treats two spellings of one address as the same', () => {
    expect(emailSchema.parse('  Asha.Rao@Example.COM ')).toBe('asha.rao@example.com');
  });

  it('rejects what is not an address', () => {
    for (const value of ['', 'asha', 'asha@', '@example.com', 'a b@example.com']) {
      expect(emailSchema.safeParse(value).success, value).toBe(false);
    }
    expect(emailSchema.safeParse(`${'a'.repeat(250)}@example.com`).success).toBe(false);
  });
});

describe('newPasswordSchema', () => {
  it('asks for length and nothing else', () => {
    expect(newPasswordSchema.safeParse('a'.repeat(PASSWORD_MIN_LENGTH - 1)).success).toBe(false);
    expect(newPasswordSchema.safeParse('a'.repeat(PASSWORD_MIN_LENGTH)).success).toBe(true);
    expect(newPasswordSchema.safeParse('correct horse battery staple').success).toBe(true);
    expect(newPasswordSchema.safeParse('a'.repeat(129)).success).toBe(false);
  });

  it('keeps the password exactly as typed, spaces included', () => {
    expect(newPasswordSchema.parse('  spaces at both ends  ')).toBe('  spaces at both ends  ');
  });
});

describe('phoneSchema', () => {
  it('stores every accepted spelling as +91 and ten digits', () => {
    for (const value of ['9876543210', '+91 98765 43210', '09876543210', '91-98765-43210']) {
      expect(phoneSchema.parse(value), value).toBe('+919876543210');
    }
  });

  it('rejects numbers that cannot be Indian mobile numbers', () => {
    for (const value of ['12345', '5876543210', '98765432101', 'ninety-eight', '+44 7700 900123']) {
      expect(phoneSchema.safeParse(value).success, value).toBe(false);
    }
  });
});

describe('mfaCodeSchema', () => {
  it('accepts six digits, however they are spaced', () => {
    expect(mfaCodeSchema.parse('123 456')).toBe('123456');
    expect(mfaCodeSchema.parse(' 000001 ')).toBe('000001');
  });

  it('rejects anything else', () => {
    for (const value of ['12345', '1234567', 'abcdef', '']) {
      expect(mfaCodeSchema.safeParse(value).success, value).toBe(false);
    }
  });
});

describe('request shapes', () => {
  it('normalises a registration', () => {
    expect(
      registerRequestSchema.parse({
        fullName: '  Asha Rao ',
        email: 'ASHA@example.com',
        password: 'a long enough password',
      }),
    ).toEqual({
      fullName: 'Asha Rao',
      email: 'asha@example.com',
      password: 'a long enough password',
    });
  });

  it('writes its messages for the person filling in the form', () => {
    const result = registerRequestSchema.safeParse({ fullName: '', email: 'x', password: 'short' });
    expect(result.success).toBe(false);
    const messages = result.error?.issues.map((issue) => issue.message) ?? [];
    expect(messages).toEqual([
      'Enter your name',
      'Enter an email address, such as name@example.com',
      `Use at least ${PASSWORD_MIN_LENGTH} characters`,
    ]);
  });

  it('lets a phone number be removed', () => {
    expect(
      updateProfileRequestSchema.parse({ fullName: 'Asha Rao', phone: null }).phone,
    ).toBeNull();
  });
});
