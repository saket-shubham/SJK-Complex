import { describe, expect, it } from 'vitest';
import { describeDatabase, resolveTestDatabaseUrl } from './test-database.js';

const TEST_URL = 'postgresql://app:not-a-real-password@127.0.0.1:5433/hardware_test';

describe('resolveTestDatabaseUrl', () => {
  it('returns the URL of a database whose name ends in _test', () => {
    expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: TEST_URL })).toBe(TEST_URL);
  });

  it('accepts connection options after the database name', () => {
    const url = `${TEST_URL}?schema=public&connection_limit=5`;

    expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toBe(url);
  });

  it.each([
    ['the development database', 'hardware_dev'],
    ['a production-looking database', 'hardware'],
    ['a name that only contains the word', 'hardware_test_copy'],
    ['a name that only starts with it', 'test_hardware'],
    ['a name without the underscore', 'hardwaretest'],
    ['the default maintenance database', 'postgres'],
  ])('refuses %s', (_description, database) => {
    const url = `postgresql://app:not-a-real-password@127.0.0.1:5432/${database}`;

    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toThrow(
      `Refusing to run tests against database "${database}"`,
    );
  });

  it('refuses a URL that names no database', () => {
    const url = 'postgresql://app:not-a-real-password@127.0.0.1:5433';

    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toThrow(/Refusing to run/);
  });

  it('never falls back to DATABASE_URL, even when that one is a test database', () => {
    expect(() => resolveTestDatabaseUrl({ DATABASE_URL: TEST_URL })).toThrow(
      'TEST_DATABASE_URL is not set',
    );
    expect(() => resolveTestDatabaseUrl({ DATABASE_URL: TEST_URL, TEST_DATABASE_URL: '' })).toThrow(
      'TEST_DATABASE_URL is not set',
    );
  });

  it.each([
    [
      'a connection option',
      'postgresql://app:pw@127.0.0.1:5432/hardware_dev?application_name=x_test',
    ],
    ['a database option', 'postgresql://app:pw@127.0.0.1:5432/hardware_dev?database=hardware_test'],
    ['a fragment', 'postgresql://app:pw@127.0.0.1:5432/hardware_dev#_test'],
  ])('looks only at the database name, not at %s that ends in _test', (_description, url) => {
    // The database driver takes the name from the path too, so this is the database it would use.
    expect(() => resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toThrow(
      'Refusing to run tests against database "hardware_dev"',
    );
  });

  it('reads an encoded name the way the database driver does', () => {
    // %5F is an underscore: the driver would connect to "hardware_dev_test".
    const url = 'postgresql://app:pw@127.0.0.1:5433/hardware_dev%5Ftest';

    expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toBe(url);
  });

  it('does not repeat credentials in its messages', () => {
    const secret = 's3cret-value';
    const attempts = [
      `postgresql://app:${secret}@127.0.0.1:5432/hardware_dev`,
      `not a url ${secret}`,
    ];

    for (const value of attempts) {
      let message = '';
      try {
        resolveTestDatabaseUrl({ TEST_DATABASE_URL: value });
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).not.toBe('');
      expect(message).not.toContain(secret);
    }
  });
});

describe('describeDatabase', () => {
  it('gives the host and port only', () => {
    expect(describeDatabase(TEST_URL)).toBe('127.0.0.1:5433');
  });

  it('assumes the standard port when none is written', () => {
    expect(describeDatabase('postgresql://app:pw@db.internal/hardware_test')).toBe(
      'db.internal:5432',
    );
  });
});
