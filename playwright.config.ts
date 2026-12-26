import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { resolveTestDatabaseUrl } from './apps/api/test/setup/test-database.js';
import { DEMO_PASSWORD, mailSettings, TEST_APP_SECRET } from './e2e/settings.js';

// On a developer machine the settings come from `.env`. In CI they are set by the workflow.
if (existsSync('.env')) process.loadEnvFile('.env');

// Ports of their own, so a development server left running is never mistaken for the system
// under test.
const API_PORT = 3100;
const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
const WEB_ORIGIN = 'http://127.0.0.1:4173';
/** The same web build, pointed at an API address where nothing answers. */
const WEB_WITHOUT_API_ORIGIN = 'http://127.0.0.1:4174';
/** The same web build, configured as the launched site: search engines allowed. */
const WEB_INDEXED_ORIGIN = 'http://127.0.0.1:4175';
/**
 * A second API, and the same web build pointed at it, where staff type the carrier and its
 * reference by hand, as a real site does (CARRIER_PROVIDER=manual). It shares the database
 * and has no worker of its own: the first API's worker sends the emails.
 */
const MANUAL_CARRIER_API_PORT = 3101;
const MANUAL_CARRIER_API_ORIGIN = `http://127.0.0.1:${MANUAL_CARRIER_API_PORT}`;
const WEB_MANUAL_CARRIER_ORIGIN = 'http://127.0.0.1:4176';
/** A port on this machine that nothing listens on. */
const UNUSED_API_ORIGIN = 'http://127.0.0.1:3199';
/** The address the launched site is told it has. Reserved for examples; it leads nowhere. */
const LAUNCHED_PUBLIC_ORIGIN = 'https://shop.example';

// The browser tests run the built application against the test database, never the
// development one. This refuses any database whose name does not end in `_test`.
const testDatabaseUrl = resolveTestDatabaseUrl(process.env);

// Which tests run where.
//   layout.spec.ts       at all four widths of docs/UI_UX_SPEC.md: 360, 768, 1024 and 1440 px
//   api-down.spec.ts     only against the web server that has no API
//   indexing-on.spec.ts  only against the web server configured as the launched site
//   manual-carrier.spec.ts  only against the API where staff type the carrier by hand
//   everything else      at the two ends of the range: 360 and 1440 px
const LAYOUT_TESTS = /layout\.spec\.ts$/;
const API_DOWN_TESTS = /api-down\.spec\.ts$/;
const INDEXING_TESTS = /indexing-on\.spec\.ts$/;
const MANUAL_CARRIER_TESTS = /manual-carrier\.spec\.ts$/;
const SPECIAL_SERVER_TESTS = [API_DOWN_TESTS, INDEXING_TESTS, MANUAL_CARRIER_TESTS];

const PHONE = {
  viewport: { width: 360, height: 740 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};

function webServer(origin: string, env: Record<string, string>) {
  return {
    command: 'npm run start -w @app/web',
    url: `${origin}/favicon.svg`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: 'pipe' as const,
    stderr: 'pipe' as const,
    env: {
      APP_ENV: 'test',
      WEB_HOST: '127.0.0.1',
      WEB_PORT: new URL(origin).port,
      API_ORIGIN,
      PUBLIC_ORIGIN: origin,
      SEARCH_INDEXING: 'false',
      WEB_TRUST_PROXY_HOPS: '0',
      LOG_LEVEL: 'warn',
      LOG_PRETTY: 'false',
      ...env,
    },
  };
}

/**
 * The settings of the API under test. The worker, and the second API where carriers are typed
 * by hand, run with the same ones.
 */
const API_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  APP_ENV: 'test',
  DATABASE_URL: testDatabaseUrl,
  API_HOST: '127.0.0.1',
  API_PORT: String(API_PORT),
  // Links in emails lead here, and a form is accepted only from here.
  PUBLIC_ORIGIN: WEB_ORIGIN,
  CORS_ALLOWED_ORIGINS: WEB_ORIGIN,
  APP_SECRET: TEST_APP_SECRET,
  DEMO_USER_PASSWORD: DEMO_PASSWORD,
  // Stated here so that a developer's own .env cannot change what the tests prove. What
  // this switch does is tested in the API's own tests.
  STAFF_MFA_REQUIRED: 'false',
  // Pictures uploaded by the tests go to a folder of their own, outside the repository.
  MEDIA_DIR: join(tmpdir(), 'hardware-commerce-e2e-media'),
  // The mail catcher of docker-compose.yml. Nothing leaves this machine.
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: mailSettings().smtpPort,
  SMTP_SECURE: 'false',
  // An email is on its way a fifth of a second after the request that caused it.
  OUTBOX_POLL_INTERVAL_MS: '200',
  // An order waits a minute and a half for payment, so that a test can watch one lapse
  // (PAYMENT_WINDOW_SECONDS in e2e/shop.ts), and the worker looks for those every
  // two seconds.
  STOCK_RESERVATION_TTL_SECONDS: '90',
  ORDER_SWEEP_INTERVAL_MS: '2000',
  // Payments go through the simulator, which moves no money. Its "late" report comes
  // twenty seconds after it was chosen (SIMULATOR_LATE_SECONDS in e2e/shop.ts): long
  // enough for a test to look at the waiting page and close the order in the meantime,
  // also on a slow machine.
  PAYMENT_PROVIDER: 'simulator',
  PAYMENT_SIMULATOR_LATE_SECONDS: '20',
  // Parcels are booked with the carrier simulator, which sends nothing anywhere. Staff
  // press its buttons on the order's page to make it report (Phase 10).
  CARRIER_PROVIDER: 'simulator',
  RETURN_WINDOW_DAYS: '7',
  // One proxy in front of the API: the web server.
  TRUST_PROXY_HOPS: '1',
  OPENAPI_ENABLED: 'true',
  // Every test comes from this one machine, and together they ask far more often than
  // one visitor would. The limit itself is tested in the API's own tests.
  RATE_LIMIT_MAX_REQUESTS: '50000',
  AUTH_RATE_LIMIT_MAX_REQUESTS: '50000',
  LOG_LEVEL: 'warn',
  LOG_PRETTY: 'false',
};

/**
 * Browser tests of the production build: the API, the worker and the web server are started
 * as they would be deployed.
 *
 * Run them with `npm run test:e2e`, which builds first. The test database and the mail
 * catcher must be up (`npm run db:up`).
 */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  retries: process.env.CI !== undefined ? 1 : 0,
  // Twice the usual wait: on a busy two-core computer signing in and the page after it took 6 seconds
  // together (known issue 126). What a test expects is the same; only a slow answer is waited for.
  expect: { timeout: 10_000 },
  reporter:
    process.env.CI !== undefined
      ? [['github'], ['html', { open: 'never' }]]
      : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB_ORIGIN,
    browserName: 'chromium',
    locale: 'en-IN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop-1440',
      testIgnore: SPECIAL_SERVER_TESTS,
      use: { viewport: { width: 1440, height: 900 } },
    },
    { name: 'phone-360', testIgnore: SPECIAL_SERVER_TESTS, use: PHONE },
    {
      name: 'laptop-1024',
      testMatch: LAYOUT_TESTS,
      use: { viewport: { width: 1024, height: 768 } },
    },
    {
      name: 'tablet-768',
      testMatch: LAYOUT_TESTS,
      use: { viewport: { width: 768, height: 1024 }, hasTouch: true },
    },
    {
      name: 'api-down-1440',
      testMatch: API_DOWN_TESTS,
      use: { baseURL: WEB_WITHOUT_API_ORIGIN, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'api-down-360',
      testMatch: API_DOWN_TESTS,
      use: { baseURL: WEB_WITHOUT_API_ORIGIN, ...PHONE },
    },
    {
      name: 'indexing-on',
      testMatch: INDEXING_TESTS,
      use: { baseURL: WEB_INDEXED_ORIGIN, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'manual-carrier-1440',
      testMatch: MANUAL_CARRIER_TESTS,
      use: { baseURL: WEB_MANUAL_CARRIER_ORIGIN, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'manual-carrier-360',
      testMatch: MANUAL_CARRIER_TESTS,
      use: { baseURL: WEB_MANUAL_CARRIER_ORIGIN, ...PHONE },
    },
  ],
  webServer: [
    {
      // Migrations first: the test database starts empty whenever its container is recreated.
      // Then the demo accounts, which the seeder puts back into a known state on every run.
      // Then the API together with the worker, which is what sends the emails: the tests of
      // registration and password recovery follow the links in them.
      command: [
        'npm run db:deploy -w @app/api',
        'node --enable-source-maps apps/api/dist/seed.js',
        'npx concurrently --kill-others --names api,worker "npm run start -w @app/api" "npm run start:worker -w @app/api"',
      ].join(' && '),
      url: `${API_ORIGIN}/api/v1/health/ready`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: API_ENV,
    },
    {
      // The same build once more, for manual-carrier.spec.ts. It starts after the first API,
      // which has brought the database up to date, and it runs no worker.
      command: 'npm run start -w @app/api',
      url: `${MANUAL_CARRIER_API_ORIGIN}/api/v1/health/ready`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...API_ENV,
        API_PORT: String(MANUAL_CARRIER_API_PORT),
        PUBLIC_ORIGIN: WEB_MANUAL_CARRIER_ORIGIN,
        CORS_ALLOWED_ORIGINS: WEB_MANUAL_CARRIER_ORIGIN,
        CARRIER_PROVIDER: 'manual',
      },
    },
    webServer(WEB_ORIGIN, {}),
    webServer(WEB_MANUAL_CARRIER_ORIGIN, { API_ORIGIN: MANUAL_CARRIER_API_ORIGIN }),
    // Its failed calls to the API are the point of the test, not something to read in the log.
    webServer(WEB_WITHOUT_API_ORIGIN, { API_ORIGIN: UNUSED_API_ORIGIN, LOG_LEVEL: 'fatal' }),
    webServer(WEB_INDEXED_ORIGIN, {
      APP_ENV: 'production',
      PUBLIC_ORIGIN: LAUNCHED_PUBLIC_ORIGIN,
      SEARCH_INDEXING: 'true',
    }),
  ],
});
