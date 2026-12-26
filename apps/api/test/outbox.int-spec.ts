import { Test, type TestingModule } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  OutboxRegistry,
  OutboxService,
  OutboxWorker,
  type OutboxEvent,
  type OutboxHandler,
  type OutboxRunResult,
} from '../src/modules/outbox/index.js';
import { loadConfig, type AppConfig } from '../src/platform/config/app-config.js';
import { PrismaService } from '../src/platform/database/index.js';
import { WorkerModule } from '../src/worker.module.js';

const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 5;

describe('transactional outbox', () => {
  let moduleRef: TestingModule;
  let config: AppConfig;
  let prisma: PrismaService;
  let outbox: OutboxService;
  let worker: OutboxWorker;

  /** Handlers for the types used below. Each test decides what they do. */
  const behaviour = new Map<string, OutboxHandler>();
  const delivered: OutboxEvent[] = [];

  beforeAll(async () => {
    config = loadConfig({
      ...process.env,
      OUTBOX_MAX_ATTEMPTS: String(MAX_ATTEMPTS),
      OUTBOX_BATCH_SIZE: String(BATCH_SIZE),
      OUTBOX_RETRY_BASE_SECONDS: '10',
      OUTBOX_RETRY_MAX_SECONDS: '60',
      OUTBOX_POLL_INTERVAL_MS: '100',
    });
    moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(config)],
    }).compile();
    // The same logger the worker process uses, so the configured (silent) level applies.
    moduleRef.useLogger(moduleRef.get(Logger));
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    outbox = moduleRef.get(OutboxService);
    worker = moduleRef.get(OutboxWorker);

    for (const type of ['test.delivered', 'test.flaky', 'test.slow']) {
      moduleRef.get(OutboxRegistry).register(type, async (event, context) => {
        delivered.push(event);
        await behaviour.get(type)?.(event, context);
      });
    }
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    behaviour.clear();
    delivered.length = 0;
  });

  afterAll(async () => {
    // The browser tests use this database too, and their worker would keep retrying an
    // event of a kind that only this file knows how to deliver.
    await prisma.outboxEvent.deleteMany({ where: { type: { startsWith: 'test.' } } });
    await moduleRef.close();
  });

  /**
   * Due a second ago, and so due at once: the time is this computer's, the worker asks by the
   * database's clock, and the two can be some milliseconds apart (Docker's clock drifts).
   */
  const enqueue = (type: string, payload: Record<string, string | number> = {}): Promise<string> =>
    prisma.$transaction(async (transaction) => {
      const id = await outbox.enqueue(transaction, { type, payload });
      await transaction.$executeRaw`UPDATE outbox_events SET next_attempt_at = next_attempt_at - interval '1 second' WHERE id = ${id}::uuid`;
      return id;
    });
  /** Enqueues `count` events, oldest first, each with its own millisecond timestamp. */
  const enqueueInOrder = async (count: number): Promise<string[]> => {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      ids.push(await enqueue('test.delivered', { index }));
      await new Promise((done) => setTimeout(done, 3));
    }
    return ids;
  };
  const read = (id: string) => prisma.outboxEvent.findUniqueOrThrow({ where: { id } });
  /** Skips the wait for a scheduled retry. */
  const makeDue = (id: string): Promise<number> =>
    prisma.$executeRaw`UPDATE outbox_events SET next_attempt_at = now() - interval '1 second' WHERE id = ${id}::uuid`;
  const fail = (): Promise<never> => Promise.reject(new Error('SMTP connection refused'));

  describe('recording events', () => {
    it('commits the event together with the surrounding transaction', async () => {
      const id = await enqueue('test.delivered', { orderId: 'ord_1' });

      expect(await read(id)).toMatchObject({
        type: 'test.delivered',
        payload: { orderId: 'ord_1' },
        state: 'pending',
        attempts: 0,
        lockedUntil: null,
        processedAt: null,
      });
    });

    it('discards the event when the surrounding transaction rolls back', async () => {
      const attempt = prisma.$transaction(async (transaction) => {
        await outbox.enqueue(transaction, { type: 'test.delivered', payload: {} });
        throw new Error('the business change failed');
      });

      await expect(attempt).rejects.toThrow('the business change failed');
      expect(await prisma.outboxEvent.count()).toBe(0);
    });

    it('refuses a malformed event type and writes nothing', async () => {
      await expect(enqueue('Not A Type')).rejects.toThrow(/Invalid outbox event type/);
      expect(await prisma.outboxEvent.count()).toBe(0);
    });
  });

  describe('delivery', () => {
    it('delivers a due event once and marks it done', async () => {
      const id = await enqueue('test.delivered', { orderId: 'ord_1' });

      expect(await worker.runOnce()).toEqual({ claimed: 1, succeeded: 1, retried: 0, dead: 0 });
      expect(delivered).toHaveLength(1);
      expect(delivered[0]).toMatchObject({ id, type: 'test.delivered', attempt: 1 });
      expect(delivered[0]?.payload).toEqual({ orderId: 'ord_1' });

      const stored = await read(id);
      expect(stored).toMatchObject({
        state: 'done',
        attempts: 1,
        lockedUntil: null,
        lastError: null,
      });
      expect(stored.processedAt).toBeInstanceOf(Date);

      expect(await worker.runOnce()).toEqual({ claimed: 0, succeeded: 0, retried: 0, dead: 0 });
      expect(delivered).toHaveLength(1);
    });

    it('delivers oldest first and takes at most one batch per run', async () => {
      const ids = await enqueueInOrder(BATCH_SIZE + 2);

      expect((await worker.runOnce()).claimed).toBe(BATCH_SIZE);
      expect(delivered.map((event) => event.id)).toEqual(ids.slice(0, BATCH_SIZE));

      expect((await worker.runOnce()).claimed).toBe(2);
      expect(delivered.map((event) => event.id)).toEqual(ids);
    });

    it('takes no more than one batch, however PostgreSQL chooses to join', async () => {
      // With these switched off it compares row by row, and used to pick a new batch each time.
      const ids = await enqueueInOrder(BATCH_SIZE * 2);
      const slow = ['hashjoin', 'mergejoin', 'material', 'hashagg', 'sort'];
      const claimed = await prisma.$transaction(async (transaction) => {
        for (const way of slow) {
          await transaction.$queryRaw`SELECT set_config(${`enable_${way}`}, 'off', true)`;
        }
        const client = worker as unknown as { prisma: unknown; claim(): Promise<unknown[]> };
        const own = client.prisma;
        client.prisma = transaction;
        try {
          return await client.claim();
        } finally {
          client.prisma = own;
        }
      });
      expect(claimed).toHaveLength(BATCH_SIZE);
      expect(ids).toHaveLength(BATCH_SIZE * 2);
    });

    it('leaves an event that is not due yet', async () => {
      const id = await enqueue('test.delivered');
      await prisma.$executeRaw`UPDATE outbox_events SET next_attempt_at = now() + interval '1 hour' WHERE id = ${id}::uuid`;

      expect((await worker.runOnce()).claimed).toBe(0);
      expect((await read(id)).state).toBe('pending');
    });
  });

  describe('failure handling', () => {
    it('schedules a retry with backoff and records the reason', async () => {
      behaviour.set('test.flaky', fail);
      const id = await enqueue('test.flaky');

      expect(await worker.runOnce()).toEqual({ claimed: 1, succeeded: 0, retried: 1, dead: 0 });

      const stored = await read(id);
      expect(stored).toMatchObject({
        state: 'pending',
        attempts: 1,
        lockedUntil: null,
        lastError: 'Error: SMTP connection refused',
      });
      // Base delay is 10 s with 20% jitter either way.
      const delayMs = stored.nextAttemptAt.getTime() - Date.now();
      expect(delayMs).toBeGreaterThan(6_000);
      expect(delayMs).toBeLessThan(13_000);

      // Not due yet, so an immediate second run leaves it alone.
      expect((await worker.runOnce()).claimed).toBe(0);
    });

    it('succeeds on a later attempt and clears the recorded error', async () => {
      let calls = 0;
      behaviour.set('test.flaky', () => {
        calls += 1;
        return calls === 1 ? fail() : Promise.resolve();
      });
      const id = await enqueue('test.flaky');

      await worker.runOnce();
      await makeDue(id);
      expect(await worker.runOnce()).toEqual({ claimed: 1, succeeded: 1, retried: 0, dead: 0 });

      expect(delivered.map((event) => event.attempt)).toEqual([1, 2]);
      expect(await read(id)).toMatchObject({ state: 'done', attempts: 2, lastError: null });
    });

    it('moves an event to dead letter after its final attempt and never retries it again', async () => {
      behaviour.set('test.flaky', fail);
      const id = await enqueue('test.flaky');

      const outcomes: string[] = [];
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        const result = await worker.runOnce();
        outcomes.push(result.dead === 1 ? 'dead' : result.retried === 1 ? 'retried' : 'other');
        await makeDue(id);
      }

      expect(outcomes).toEqual(['retried', 'retried', 'dead']);
      expect(await read(id)).toMatchObject({
        state: 'dead',
        attempts: MAX_ATTEMPTS,
        lockedUntil: null,
        lastError: 'Error: SMTP connection refused',
      });
      expect((await worker.runOnce()).claimed).toBe(0);
      expect(delivered).toHaveLength(MAX_ATTEMPTS);
    });

    it('retries an event whose type has no handler, in case a newer release brings one', async () => {
      const id = await enqueue('test.unhandled');

      expect(await worker.runOnce()).toEqual({ claimed: 1, succeeded: 0, retried: 1, dead: 0 });
      expect((await read(id)).lastError).toContain('No handler is registered for event type');
    });

    it('fails a handler that outlives its time limit and tells it to stop', async () => {
      // A quarter-second lease, below what configuration allows, to keep the test fast.
      const shortLease: AppConfig = {
        ...config,
        isDeployed: config.isDeployed,
        outbox: { ...config.outbox, leaseSeconds: 0.25 },
      };
      const impatient = new OutboxWorker(prisma, moduleRef.get(OutboxRegistry), shortLease);
      let aborted = false;
      behaviour.set(
        'test.slow',
        (_event, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              aborted = true;
              reject(new Error('stopped'));
            });
          }),
      );
      const id = await enqueue('test.slow');

      expect(await impatient.runOnce()).toMatchObject({ claimed: 1, retried: 1 });
      expect(aborted).toBe(true);
      expect((await read(id)).lastError).toBe('Error: Handler did not finish within 200 ms');
    });
  });

  describe('worker crashes and concurrency', () => {
    /** Puts an event in the state a worker leaves behind when it dies mid-delivery. */
    const abandon = (id: string, attempts: number): Promise<number> =>
      prisma.$executeRaw`
        UPDATE outbox_events
        SET state = 'processing', attempts = ${attempts}::int, locked_until = now() - interval '1 second'
        WHERE id = ${id}::uuid`;

    it('takes over an event whose lease expired', async () => {
      const id = await enqueue('test.delivered');
      await abandon(id, 1);

      expect(await worker.runOnce()).toEqual({ claimed: 1, succeeded: 1, retried: 0, dead: 0 });
      expect(delivered[0]).toMatchObject({ id, attempt: 2 });
      expect(await read(id)).toMatchObject({ state: 'done', attempts: 2 });
    });

    it('does not touch an event another worker still holds', async () => {
      const id = await enqueue('test.delivered');
      await prisma.$executeRaw`
        UPDATE outbox_events
        SET state = 'processing', attempts = 1, locked_until = now() + interval '1 minute'
        WHERE id = ${id}::uuid`;

      expect((await worker.runOnce()).claimed).toBe(0);
      expect(delivered).toHaveLength(0);
    });

    it('buries an event whose final attempt never reported back', async () => {
      const id = await enqueue('test.delivered');
      await abandon(id, MAX_ATTEMPTS);

      expect(await worker.runOnce()).toEqual({ claimed: 0, succeeded: 0, retried: 0, dead: 1 });
      expect(delivered).toHaveLength(0);
      expect(await read(id)).toMatchObject({
        state: 'dead',
        lockedUntil: null,
        lastError: 'The final attempt did not finish before its lease expired',
      });
    });

    it('ignores the result of a worker that lost its lease to another worker', async () => {
      const id = await enqueue('test.slow');
      // While the first worker is still inside the handler, a second claim takes the event over.
      behaviour.set('test.slow', async () => {
        await prisma.$executeRaw`UPDATE outbox_events SET attempts = attempts + 1 WHERE id = ${id}::uuid`;
      });

      await worker.runOnce();

      // The stale worker's "done" was not applied: the event still belongs to the newer claim.
      expect(await read(id)).toMatchObject({ state: 'processing', attempts: 2, processedAt: null });
    });

    it('neither waits for nor takes events that another worker is claiming at that moment', async () => {
      const ids = await enqueueInOrder(BATCH_SIZE + 4);
      const heldByOther = ids.slice(0, 3);

      let run: Promise<OutboxRunResult> | undefined;
      let timer: NodeJS.Timeout | undefined;
      try {
        const result = await prisma.$transaction(async (transaction) => {
          // Another worker's claim of the three oldest events, written but not yet committed.
          await transaction.$executeRaw`
            UPDATE outbox_events
            SET state = 'processing', attempts = attempts + 1,
                locked_until = now() + interval '1 minute'
            WHERE id IN (SELECT id FROM outbox_events ORDER BY created_at LIMIT 3)`;

          run = worker.runOnce();
          const blocked = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(
              () => reject(new Error('The worker waited for events another worker had locked')),
              2_000,
            );
          });
          return Promise.race([run, blocked]);
        });

        // It went straight past the locked events to the next ones in line.
        expect(result).toEqual({ claimed: BATCH_SIZE, succeeded: BATCH_SIZE, retried: 0, dead: 0 });
        expect(delivered.map((event) => event.id)).toEqual(ids.slice(3, 3 + BATCH_SIZE));
      } finally {
        clearTimeout(timer);
        await run?.catch(() => undefined);
      }

      // The other worker's claim is exactly as it left it.
      const untouched = await prisma.outboxEvent.count({
        where: { id: { in: heldByOther }, state: 'processing', attempts: 1 },
      });
      expect(untouched).toBe(heldByOther.length);
    });

    it('several workers draining the same queue deliver every event exactly once', async () => {
      const total = 60;
      const ids = await Promise.all(
        Array.from({ length: total }, (_unused, index) => enqueue('test.delivered', { index })),
      );
      const registry = moduleRef.get(OutboxRegistry);
      const workers = [
        worker,
        new OutboxWorker(prisma, registry, config),
        new OutboxWorker(prisma, registry, config),
        new OutboxWorker(prisma, registry, config),
      ];

      let rounds = 0;
      for (;;) {
        const results = await Promise.all(workers.map((each) => each.runOnce()));
        rounds += 1;
        if (results.every((result) => result.claimed === 0)) break;
        expect(rounds).toBeLessThan(total);
      }

      const deliveredIds = delivered.map((event) => event.id);
      expect(deliveredIds).toHaveLength(total);
      expect(new Set(deliveredIds).size).toBe(total);
      expect([...deliveredIds].sort()).toEqual([...ids].sort());
      expect(await prisma.outboxEvent.count({ where: { state: 'done', attempts: 1 } })).toBe(total);
    });
  });

  describe('background polling', () => {
    it('picks up new events while running and stops cleanly', async () => {
      worker.start();
      worker.start(); // a second call is harmless
      try {
        const id = await enqueue('test.delivered');

        const deadline = Date.now() + 5_000;
        while ((await read(id)).state !== 'done' && Date.now() < deadline) {
          await new Promise((done) => setTimeout(done, 50));
        }
        expect((await read(id)).state).toBe('done');
      } finally {
        await worker.stop();
      }

      // Once stopped, nothing is picked up any more.
      const later = await enqueue('test.delivered');
      await new Promise((done) => setTimeout(done, 400));
      expect((await read(later)).state).toBe('pending');
    });
  });
});
