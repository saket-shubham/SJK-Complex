import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './app-config.js';
import { EXAMPLE_APP_SECRET } from './env.schema.js';

const local = {
  NODE_ENV: 'development',
  APP_ENV: 'local',
  DATABASE_URL: 'postgresql://app:not-a-real-password@127.0.0.1:5432/hardware_dev',
  APP_SECRET: EXAMPLE_APP_SECRET,
};

const staging = {
  ...local,
  NODE_ENV: 'production',
  APP_ENV: 'staging',
  CORS_ALLOWED_ORIGINS: 'https://staging.shop.example',
  PUBLIC_ORIGIN: 'https://staging.shop.example',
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

describe('loadConfig', () => {
  it('applies defaults to a minimal local environment', () => {
    const config = loadConfig(local);

    expect(config.http).toEqual({
      host: '127.0.0.1',
      port: 3000,
      corsAllowedOrigins: [],
      trustProxyHops: 0,
      publicOrigin: 'http://localhost:5173',
    });
    expect(config.log).toEqual({ level: 'info', pretty: false });
    expect(config.openapi.enabled).toBe(true);
    expect(config.rateLimit).toEqual({
      windowSeconds: 60,
      maxRequests: 300,
      authWindowSeconds: 60,
      authMaxRequests: 10,
    });
    expect(config.outbox.maxAttempts).toBe(8);
    expect(config.isDeployed).toBe(false);
  });

  it('reads numbers, flags and lists from strings', () => {
    const config = loadConfig({
      ...local,
      API_PORT: '8080',
      LOG_PRETTY: 'true',
      TRUST_PROXY_HOPS: '1',
      CORS_ALLOWED_ORIGINS: ' http://localhost:5173 , http://127.0.0.1:5173,',
    });

    expect(config.http.port).toBe(8080);
    expect(config.http.trustProxyHops).toBe(1);
    expect(config.log.pretty).toBe(true);
    expect(config.http.corsAllowedOrigins).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]);
  });

  it('treats an empty value as not set', () => {
    expect(loadConfig({ ...local, API_PORT: '', LOG_LEVEL: '' }).http.port).toBe(3000);
  });

  it('names every missing required variable', () => {
    expect(problemsOf({})).toEqual([
      'NODE_ENV: is required',
      'APP_ENV: is required',
      'DATABASE_URL: is required',
      'APP_SECRET: is required',
    ]);
  });

  it('never repeats a value in its error, so a mistyped secret cannot leak', () => {
    const secret = 'sup3r-s3cret-value';
    const env = {
      ...local,
      DATABASE_URL: `mysql://app:${secret}@db.internal/shop`,
      API_PORT: secret,
    };
    let message = '';
    try {
      loadConfig(env);
    } catch (error) {
      message = String((error as Error).message);
    }

    expect(message).toContain('DATABASE_URL: must be a postgresql:// connection URL');
    expect(message).toContain('API_PORT:');
    expect(message).not.toContain(secret);
    expect(message).not.toContain('db.internal');
  });

  it('rejects a database URL without a database name', () => {
    expect(problemsOf({ ...local, DATABASE_URL: 'postgresql://app:pw@127.0.0.1:5432' })).toEqual([
      'DATABASE_URL: must be a postgresql:// connection URL that names a database',
    ]);
  });

  it('rejects an allowed origin that carries a path or trailing slash', () => {
    const problems = problemsOf({ ...local, CORS_ALLOWED_ORIGINS: 'http://localhost:5173/' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('CORS_ALLOWED_ORIGINS');
  });

  it('rejects a port outside the valid range', () => {
    expect(problemsOf({ ...local, API_PORT: '70000' })[0]).toContain('API_PORT');
    expect(problemsOf({ ...local, API_PORT: 'http' })[0]).toContain('API_PORT');
  });
});

describe('deployed environments', () => {
  it('accepts a consistent staging environment', () => {
    const config = loadConfig(staging);
    expect(config.isDeployed).toBe(true);
    expect(config.openapi.enabled).toBe(true);
  });

  it('requires NODE_ENV=production', () => {
    expect(problemsOf({ ...staging, NODE_ENV: 'development' })).toContain(
      'NODE_ENV: must be "production" when APP_ENV is "staging"',
    );
  });

  it('requires at least one allowed origin, and only https origins', () => {
    expect(problemsOf({ ...staging, CORS_ALLOWED_ORIGINS: undefined })).toContain(
      'CORS_ALLOWED_ORIGINS: must list at least one origin in staging and production',
    );
    expect(problemsOf({ ...staging, CORS_ALLOWED_ORIGINS: 'http://shop.example' })).toContain(
      'CORS_ALLOWED_ORIGINS: must contain only https:// origins in staging and production',
    );
  });

  it('refuses human-readable logs', () => {
    expect(problemsOf({ ...staging, LOG_PRETTY: 'true' })).toContain(
      'LOG_PRETTY: must be false in staging and production (logs must be JSON)',
    );
  });

  it('keeps the API reference off in production and refuses to turn it on', () => {
    const production = { ...staging, APP_ENV: 'production' };

    expect(loadConfig(production).openapi.enabled).toBe(false);
    expect(problemsOf({ ...production, OPENAPI_ENABLED: 'true' })).toContain(
      'OPENAPI_ENABLED: must not be enabled in production',
    );
  });
});

describe('account and session settings', () => {
  it('gives customers long sessions and staff short ones by default', () => {
    const { auth } = loadConfig(local);

    expect(auth.sessionIdleMinutes).toBe(24 * 60);
    expect(auth.sessionAbsoluteMinutes).toBe(30 * 24 * 60);
    expect(auth.staffSessionIdleMinutes).toBe(60);
    expect(auth.staffSessionAbsoluteMinutes).toBe(12 * 60);
  });

  it('marks cookies Secure exactly when the site is on https', () => {
    expect(loadConfig(local).auth.secureCookies).toBe(false);
    expect(loadConfig(staging).auth.secureCookies).toBe(true);
  });

  it('rejects a secret that is too short to be one', () => {
    expect(problemsOf({ ...local, APP_SECRET: 'short' })[0]).toContain('APP_SECRET');
  });

  it('never repeats the secret in an error', () => {
    const secret = 'short-but-private';
    let message = '';
    try {
      loadConfig({ ...local, APP_SECRET: secret });
    } catch (error) {
      message = String((error as Error).message);
    }
    expect(message).toContain('APP_SECRET');
    expect(message).not.toContain(secret);
  });

  it('refuses the published example secret, and a short one, in a deployed environment', () => {
    expect(problemsOf({ ...staging, APP_SECRET: EXAMPLE_APP_SECRET })).toContain(
      'APP_SECRET: must not be the example value in staging and production',
    );
    expect(problemsOf({ ...staging, APP_SECRET: 'x'.repeat(40) })).toContain(
      'APP_SECRET: must be at least 43 characters in staging and production',
    );
  });

  it('makes staff use two-step sign-in in a deployed environment, and refuses to switch it off', () => {
    expect(loadConfig(local).auth.staffMfaRequired).toBe(false);
    expect(loadConfig({ ...local, STAFF_MFA_REQUIRED: 'true' }).auth.staffMfaRequired).toBe(true);
    expect(loadConfig(staging).auth.staffMfaRequired).toBe(true);
    expect(problemsOf({ ...staging, STAFF_MFA_REQUIRED: 'false' })).toContain(
      'STAFF_MFA_REQUIRED: must be true in staging and production',
    );
  });

  it('refuses demo accounts in a deployed environment', () => {
    expect(
      loadConfig({ ...local, DEMO_USER_PASSWORD: 'a-local-demo-password' }).auth.demoUserPassword,
    ).toBe('a-local-demo-password');
    expect(problemsOf({ ...staging, DEMO_USER_PASSWORD: 'a-local-demo-password' })).toContain(
      'DEMO_USER_PASSWORD: must not be set in staging and production (demo accounts do not exist there)',
    );
  });

  it('requires the public address to be https in a deployed environment', () => {
    expect(problemsOf({ ...staging, PUBLIC_ORIGIN: 'http://staging.shop.example' })).toContain(
      'PUBLIC_ORIGIN: must be an https:// origin in staging and production',
    );
  });

  it('rejects an idle limit longer than the session can last', () => {
    expect(
      problemsOf({
        ...local,
        STAFF_SESSION_IDLE_MINUTES: '120',
        STAFF_SESSION_ABSOLUTE_HOURS: '1',
      }),
    ).toContain('STAFF_SESSION_IDLE_MINUTES: must not be longer than STAFF_SESSION_ABSOLUTE_HOURS');
  });

  it('wants the mail user and password together', () => {
    expect(problemsOf({ ...local, SMTP_USER: 'mailer' })).toContain(
      'SMTP_PASSWORD: SMTP_USER and SMTP_PASSWORD must be set together or not at all',
    );
  });
});

describe('outbox settings', () => {
  it('rejects a retry cap below the retry base', () => {
    expect(
      problemsOf({ ...local, OUTBOX_RETRY_BASE_SECONDS: '60', OUTBOX_RETRY_MAX_SECONDS: '30' }),
    ).toContain('OUTBOX_RETRY_MAX_SECONDS: must not be smaller than OUTBOX_RETRY_BASE_SECONDS');
  });
});
