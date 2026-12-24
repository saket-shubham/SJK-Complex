import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './app-config.js';
import { EXAMPLE_APP_SECRET } from './env.schema.js';

const local = {
  NODE_ENV: 'development',
  APP_ENV: 'local',
  DATABASE_URL: 'postgresql://app:not-a-real-password@127.0.0.1:5432/hardware_dev',
  APP_SECRET: EXAMPLE_APP_SECRET,
};

const production = {
  ...local,
  NODE_ENV: 'production',
  APP_ENV: 'production',
  CORS_ALLOWED_ORIGINS: 'https://shop.example',
  PUBLIC_ORIGIN: 'https://shop.example',
  // Made up for this test, and long enough for a deployed environment.
  APP_SECRET: 'unit-test-only-secret-0123456789-abcdefghijklmnop',
};

function problemsOf(env: Record<string, string | undefined>): string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return [...error.problems];
    throw error;
  }
  return [];
}

const about = (problems: string[], name: string): string[] =>
  problems.filter((problem) => problem.includes(name));

describe('the carrier adapter and the report limit as settings', () => {
  it('leaves the carrier to staff unless a setting says otherwise', () => {
    const config = loadConfig(local);

    expect(config.shipping).toEqual({ provider: 'manual' });
    expect(config.exports).toEqual({ maxRows: 5000 });
  });

  it('takes the simulator on a development machine', () => {
    expect(loadConfig({ ...local, CARRIER_PROVIDER: 'simulator' }).shipping.provider).toBe(
      'simulator',
    );
  });

  it('refuses the simulator in production, and nothing else about the carrier', () => {
    const refused = about(
      problemsOf({ ...production, CARRIER_PROVIDER: 'simulator' }),
      'CARRIER_PROVIDER',
    );
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain('must not be "simulator" in production');

    expect(
      about(problemsOf({ ...production, CARRIER_PROVIDER: 'manual' }), 'CARRIER_PROVIDER'),
    ).toEqual([]);
    expect(about(problemsOf(production), 'CARRIER_PROVIDER')).toEqual([]);
  });

  it('knows no carrier but the two that are built', () => {
    expect(
      about(problemsOf({ ...local, CARRIER_PROVIDER: 'courier' }), 'CARRIER_PROVIDER'),
    ).toHaveLength(1);
  });

  it('keeps the report limit within bounds', () => {
    expect(loadConfig({ ...local, EXPORT_MAX_ROWS: '250' }).exports.maxRows).toBe(250);
    expect(about(problemsOf({ ...local, EXPORT_MAX_ROWS: '0' }), 'EXPORT_MAX_ROWS')).toHaveLength(
      1,
    );
    expect(
      about(problemsOf({ ...local, EXPORT_MAX_ROWS: '50001' }), 'EXPORT_MAX_ROWS'),
    ).toHaveLength(1);
  });
});
