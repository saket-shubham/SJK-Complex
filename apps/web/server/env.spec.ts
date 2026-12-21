import { describe, expect, it } from 'vitest';
import { ConfigError, loadWebConfig } from './env.ts';

const MINIMAL = {
  APP_ENV: 'local',
  API_ORIGIN: 'http://127.0.0.1:3000',
  PUBLIC_ORIGIN: 'http://127.0.0.1:5173',
};
const DEPLOYED = { ...MINIMAL, PUBLIC_ORIGIN: 'https://shop.example' };

function problemsOf(env: NodeJS.ProcessEnv): readonly string[] {
  try {
    loadWebConfig(env, 'production');
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  throw new Error('Expected the configuration to be rejected');
}

describe('loadWebConfig', () => {
  it('applies local defaults to everything that is optional', () => {
    expect(loadWebConfig(MINIMAL, 'development')).toEqual({
      mode: 'development',
      appEnv: 'local',
      version: '0.0.0-dev',
      host: '127.0.0.1',
      port: 5173,
      apiOrigin: 'http://127.0.0.1:3000',
      trustProxyHops: 0,
      publicOrigin: 'http://127.0.0.1:5173',
      searchIndexing: false,
      log: { level: 'info', pretty: false },
    });
  });

  it('reads every setting from the environment', () => {
    const config = loadWebConfig(
      {
        APP_ENV: 'staging',
        APP_VERSION: '2026.12.18-1',
        WEB_HOST: '0.0.0.0',
        WEB_PORT: '8080',
        API_ORIGIN: 'https://api.internal',
        WEB_TRUST_PROXY_HOPS: '1',
        PUBLIC_ORIGIN: 'https://staging.shop.example',
        SEARCH_INDEXING: 'false',
        LOG_LEVEL: 'warn',
        LOG_PRETTY: 'false',
      },
      'production',
    );

    expect(config).toMatchObject({
      mode: 'production',
      appEnv: 'staging',
      version: '2026.12.18-1',
      host: '0.0.0.0',
      port: 8080,
      apiOrigin: 'https://api.internal',
      trustProxyHops: 1,
      publicOrigin: 'https://staging.shop.example',
      searchIndexing: false,
      log: { level: 'warn', pretty: false },
    });
  });

  it('treats an empty value as not set', () => {
    expect(loadWebConfig({ ...MINIMAL, WEB_PORT: '', LOG_LEVEL: '' }, 'production')).toMatchObject({
      port: 5173,
      log: { level: 'info' },
    });
  });

  it('names every required variable that is missing', () => {
    expect(problemsOf({})).toEqual([
      'APP_ENV: is required',
      'API_ORIGIN: is required',
      'PUBLIC_ORIGIN: is required',
    ]);
  });

  it.each([
    'http://127.0.0.1:3000/',
    'http://127.0.0.1:3000/api',
    'ftp://127.0.0.1',
    '127.0.0.1:3000',
  ])('rejects an API address that is not a plain origin: %s', (value) => {
    expect(problemsOf({ ...MINIMAL, API_ORIGIN: value })).toEqual([
      'API_ORIGIN: must be an origin such as http://127.0.0.1:3000 (no path or slash)',
    ]);
  });

  it('rejects a port or hop count that is out of range', () => {
    const problems = problemsOf({ ...MINIMAL, WEB_PORT: '70000', WEB_TRUST_PROXY_HOPS: '-1' });

    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/^WEB_PORT: /);
    expect(problems[1]).toMatch(/^WEB_TRUST_PROXY_HOPS: /);
  });

  it.each(['staging', 'production'])('requires JSON logs in %s', (appEnv) => {
    expect(problemsOf({ ...DEPLOYED, APP_ENV: appEnv, LOG_PRETTY: 'true' })).toEqual([
      'LOG_PRETTY: must be false in staging and production (logs must be JSON)',
    ]);
  });

  it.each(['http://shop.example/', 'http://shop.example/store', 'shop.example'])(
    'rejects a public address that is not a plain origin: %s',
    (value) => {
      expect(problemsOf({ ...MINIMAL, PUBLIC_ORIGIN: value })).toEqual([
        'PUBLIC_ORIGIN: must be an origin such as http://127.0.0.1:5173 (no path or slash)',
      ]);
    },
  );

  it.each(['staging', 'production'])('requires an https public address in %s', (appEnv) => {
    expect(
      problemsOf({ ...MINIMAL, APP_ENV: appEnv, PUBLIC_ORIGIN: 'http://shop.example' }),
    ).toEqual(['PUBLIC_ORIGIN: must use https in staging and production']);
    expect(loadWebConfig({ ...DEPLOYED, APP_ENV: appEnv }, 'production').publicOrigin).toBe(
      'https://shop.example',
    );
  });

  it('keeps the site out of search engines unless it is switched on in production', () => {
    expect(loadWebConfig(MINIMAL, 'production').searchIndexing).toBe(false);
    expect(
      loadWebConfig({ ...DEPLOYED, APP_ENV: 'production', SEARCH_INDEXING: 'true' }, 'production')
        .searchIndexing,
    ).toBe(true);
  });

  it.each(['local', 'test', 'staging'])('refuses search indexing in %s', (appEnv) => {
    expect(problemsOf({ ...DEPLOYED, APP_ENV: appEnv, SEARCH_INDEXING: 'true' })).toEqual([
      'SEARCH_INDEXING: can only be true when APP_ENV is production',
    ]);
  });

  it('never repeats a value in the error, only the variable name', () => {
    const secretLooking = 'https://user:hunter2@api.internal/path';
    let message = '';
    try {
      loadWebConfig({ APP_ENV: 'nowhere-special', API_ORIGIN: secretLooking }, 'production');
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('API_ORIGIN');
    expect(message).toContain('APP_ENV');
    expect(message).not.toContain('hunter2');
    expect(message).not.toContain('api.internal');
    expect(message).not.toContain('nowhere-special');
  });
});
