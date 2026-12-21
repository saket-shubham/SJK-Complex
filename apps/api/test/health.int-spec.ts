import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { healthResponseSchema, readinessResponseSchema } from '@app/contracts';
import { createTestApp, type TestApp } from './setup/test-app.js';

describe('health endpoints with a migrated database', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });
  afterAll(async () => {
    await testApp.close();
  });

  it('GET /api/v1/health reports that the process is running', async () => {
    const response = await fetch(`${testApp.url}/api/v1/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = healthResponseSchema.parse(await response.json());
    expect(body.status).toBe('ok');
    expect(Date.parse(body.timestamp)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('GET /api/v1/health/ready reports the database up and migrations applied', async () => {
    const response = await fetch(`${testApp.url}/api/v1/health/ready`);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = readinessResponseSchema.parse(await response.json());
    expect(body).toMatchObject({
      status: 'ready',
      checks: { database: 'up', migrations: 'applied' },
    });
  });

  it('serves the API only under its version prefix', async () => {
    for (const path of ['/health', '/api/health', '/api/v2/health']) {
      const response = await fetch(`${testApp.url}${path}`);
      expect(response.status, path).toBe(404);
    }
  });
});

describe('health endpoints when the database is unreachable', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    // Nothing listens on port 1, so every connection attempt is refused straight away.
    testApp = await createTestApp({
      env: { DATABASE_URL: 'postgresql://app:unused@127.0.0.1:1/hardware_test' },
    });
  });
  afterAll(async () => {
    await testApp.close();
  });

  it('the application still starts and reports liveness', async () => {
    const response = await fetch(`${testApp.url}/api/v1/health`);
    expect(response.status).toBe(200);
  });

  it('readiness answers 503 promptly, with the same body shape and no connection details', async () => {
    const started = Date.now();
    const response = await fetch(`${testApp.url}/api/v1/health/ready`);
    const elapsed = Date.now() - started;
    const text = await response.text();

    expect(response.status).toBe(503);
    expect(readinessResponseSchema.parse(JSON.parse(text))).toMatchObject({
      status: 'not_ready',
      checks: { database: 'down', migrations: 'unknown' },
    });
    expect(elapsed).toBeLessThan(4_000);
    for (const internal of ['127.0.0.1', 'ECONNREFUSED', 'hardware_test', 'unused']) {
      expect(text).not.toContain(internal);
    }
  });
});

describe('health endpoints when the database has not been migrated', () => {
  // The state of a brand-new deployment before `prisma migrate deploy` has run.
  const EMPTY_DATABASE = 'hardware_unmigrated_test';
  let admin: TestApp;
  let testApp: TestApp;

  beforeAll(async () => {
    admin = await createTestApp();
    await admin.prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${EMPTY_DATABASE} WITH (FORCE)`);
    await admin.prisma.$executeRawUnsafe(`CREATE DATABASE ${EMPTY_DATABASE}`);

    const url = new URL(admin.config.database.url);
    url.pathname = `/${EMPTY_DATABASE}`;
    testApp = await createTestApp({ env: { DATABASE_URL: url.toString() } });
  });
  afterAll(async () => {
    await testApp.close();
    await admin.prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${EMPTY_DATABASE} WITH (FORCE)`);
    await admin.close();
  });

  it('readiness answers 503 and names migrations as the cause', async () => {
    const response = await fetch(`${testApp.url}/api/v1/health/ready`);

    expect(response.status).toBe(503);
    expect(readinessResponseSchema.parse(await response.json())).toMatchObject({
      status: 'not_ready',
      checks: { database: 'up', migrations: 'pending' },
    });
  });
});
