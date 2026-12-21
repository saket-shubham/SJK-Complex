import { describe, expect, it } from 'vitest';
import { healthResponseSchema, readinessResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  it('accepts a liveness response', () => {
    const body = {
      status: 'ok',
      version: '0.1.0',
      uptimeSeconds: 12,
      timestamp: '2026-12-18T10:00:00.000Z',
    };
    expect(healthResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects a timestamp that is not ISO 8601 UTC', () => {
    const result = healthResponseSchema.safeParse({
      status: 'ok',
      version: '0.1.0',
      uptimeSeconds: 12,
      timestamp: '18/12/2026 10:00',
    });
    expect(result.success).toBe(false);
  });
});

describe('readinessResponseSchema', () => {
  it('accepts ready and not-ready responses with the same shape', () => {
    const ready = {
      status: 'ready',
      checks: { database: 'up', migrations: 'applied' },
      timestamp: '2026-12-18T10:00:00.000Z',
    };
    const notReady = {
      status: 'not_ready',
      checks: { database: 'down', migrations: 'unknown' },
      timestamp: '2026-12-18T10:00:00.000Z',
    };
    expect(readinessResponseSchema.safeParse(ready).success).toBe(true);
    expect(readinessResponseSchema.safeParse(notReady).success).toBe(true);
  });

  it('rejects an unknown check value', () => {
    const result = readinessResponseSchema.safeParse({
      status: 'ready',
      checks: { database: 'maybe', migrations: 'applied' },
      timestamp: '2026-12-18T10:00:00.000Z',
    });
    expect(result.success).toBe(false);
  });
});
