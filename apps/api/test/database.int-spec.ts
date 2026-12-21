import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './setup/test-app.js';

const API_ROOT = resolve(import.meta.dirname, '..');

describe('database schema', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });
  beforeEach(async () => {
    await testApp.prisma.outboxEvent.deleteMany();
  });
  afterAll(async () => {
    await testApp.close();
  });

  it('the migrations produce exactly the schema that schema.prisma describes', () => {
    // Exit code 0: no difference. 2: the schema and the migrations have drifted apart.
    const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
    const result = spawnSync(
      process.execPath,
      [
        prismaCli,
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      { cwd: API_ROOT, env: process.env, encoding: 'utf8' },
    );

    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  });

  it('generates time-ordered UUID v7 primary keys in the application', async () => {
    const first = await testApp.prisma.outboxEvent.create({
      data: { type: 'test.first', payload: {} },
    });
    await new Promise((done) => setTimeout(done, 5));
    const second = await testApp.prisma.outboxEvent.create({
      data: { type: 'test.second', payload: {} },
    });

    for (const { id } of [first, second]) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(first.id < second.id).toBe(true);
  });

  it('stores timestamps with their time zone', async () => {
    const [column] = await testApp.prisma.$queryRaw<{ data_type: string }[]>`
      SELECT data_type FROM information_schema.columns
      WHERE table_name = 'outbox_events' AND column_name = 'created_at'`;

    expect(column?.data_type).toBe('timestamp with time zone');
  });

  describe('hand-written constraints', () => {
    const insert = (columns: string, values: string): Promise<number> =>
      testApp.prisma.$executeRawUnsafe(
        `INSERT INTO outbox_events (id, type, payload, ${columns}) VALUES (gen_random_uuid(), 'test.event', '{}', ${values})`,
      );

    it('accepts a well-formed pending event', async () => {
      await expect(insert('attempts', '0')).resolves.toBe(1);
    });

    it('rejects an event type that is not a lower-case dotted name', async () => {
      const attempt = testApp.prisma.$executeRawUnsafe(
        `INSERT INTO outbox_events (id, type, payload) VALUES (gen_random_uuid(), 'Order Confirmed', '{}')`,
      );
      await expect(attempt).rejects.toThrow(/outbox_events_type_format_check/);
    });

    it('rejects a negative attempt count', async () => {
      await expect(insert('attempts', '-1')).rejects.toThrow(/outbox_events_attempts_check/);
    });

    it('rejects a processing event without a lease, and a lease on an event that is not processing', async () => {
      await expect(insert('state', `'processing'`)).rejects.toThrow(/outbox_events_lease_check/);
      await expect(insert('state, locked_until', `'pending', now()`)).rejects.toThrow(
        /outbox_events_lease_check/,
      );
    });

    it('rejects a done event without a completion time', async () => {
      await expect(insert('state', `'done'`)).rejects.toThrow(/outbox_events_processed_check/);
    });
  });

  it('indexes only the events that still need work', async () => {
    const [index] = await testApp.prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE indexname = 'outbox_events_due_idx'`;

    expect(index?.indexdef).toContain('(next_attempt_at, created_at)');
    expect(index?.indexdef).toMatch(/WHERE .*pending.*processing/);
  });
});
