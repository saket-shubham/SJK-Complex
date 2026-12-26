import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService } from '../../platform/database/index.js';
import { OutboxRegistry } from './outbox.registry.js';
import type { OutboxEvent, OutboxHandler } from './outbox.types.js';

interface ClaimedRow {
  id: string;
  type: string;
  payload: unknown;
  attempts: number;
  created_at: Date;
}

export interface OutboxRunResult {
  /** Events this run took responsibility for. */
  claimed: number;
  succeeded: number;
  /** Failed and scheduled for another attempt. */
  retried: number;
  /** Given up on. Each one is logged at error level for alerting. */
  dead: number;
}

type Outcome = 'succeeded' | 'retried' | 'dead';

const MAX_STORED_ERROR_LENGTH = 500;
/** A handler must finish well inside its lease, or another worker may start the same event. */
const HANDLER_SHARE_OF_LEASE = 0.8;
const MAX_IDLE_BACKOFF_MS = 30_000;

/**
 * Exponential backoff with jitter: base, 2x base, 4x base, ... capped at `maxSeconds`.
 * Jitter of plus or minus 20% keeps events that failed together from retrying together.
 */
export function retryDelaySeconds(
  attempt: number,
  baseSeconds: number,
  maxSeconds: number,
  random: () => number = Math.random,
): number {
  const exponential = baseSeconds * 2 ** Math.max(0, attempt - 1);
  const jitter = 0.8 + random() * 0.4;
  return Math.min(maxSeconds, exponential * jitter);
}

export function describeError(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.length > MAX_STORED_ERROR_LENGTH
    ? `${text.slice(0, MAX_STORED_ERROR_LENGTH - 1)}…`
    : text;
}

/**
 * Delivers outbox events (ADR 0007).
 *
 * How an event moves:
 *   pending -> processing   a worker claims it and takes a time-limited lease
 *   processing -> done      the handler finished
 *   processing -> pending   the handler failed; another attempt is scheduled with backoff
 *   processing -> dead      the final attempt failed, or its lease ran out
 *
 * Claiming uses `FOR UPDATE SKIP LOCKED`, so several workers can run side by side without
 * taking the same event. If a worker dies mid-delivery its lease expires and another worker
 * picks the event up, which is why delivery is at least once and handlers must be idempotent.
 *
 * Every claim increases `attempts`, and a worker may only report a result for the attempt it
 * claimed. A worker that was slow enough to lose its lease therefore cannot overwrite the
 * outcome recorded by the worker that took over.
 */
@Injectable()
export class OutboxWorker implements OnApplicationShutdown {
  private readonly logger = new Logger(OutboxWorker.name);
  private running = false;
  private loop: Promise<void> | undefined;
  private wake: (() => void) | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: OutboxRegistry,
    private readonly config: AppConfig,
  ) {}

  /** Starts polling in the background. Calling it again while running does nothing. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.loop = this.poll();
  }

  /** Stops polling and waits for the batch in progress to finish. */
  async stop(): Promise<void> {
    this.running = false;
    this.wake?.();
    await this.loop;
    this.loop = undefined;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  /** Claims one batch of due events and delivers them. Exposed so tests can drive the worker. */
  async runOnce(): Promise<OutboxRunResult> {
    const result: OutboxRunResult = { claimed: 0, succeeded: 0, retried: 0, dead: 0 };
    result.dead += await this.buryEventsWhoseFinalLeaseExpired();

    const rows = await this.claim();
    result.claimed = rows.length;
    for (const row of rows) {
      result[await this.deliver(row)] += 1;
    }
    return result;
  }

  private async poll(): Promise<void> {
    let consecutiveFailures = 0;
    while (this.running) {
      let claimed = 0;
      try {
        claimed = (await this.runOnce()).claimed;
        consecutiveFailures = 0;
      } catch (error) {
        consecutiveFailures += 1;
        this.logger.error({ err: error, consecutiveFailures }, 'Outbox poll failed');
      }
      if (!this.running) break;

      // A full batch means there is probably more waiting, so go straight back for it.
      if (claimed >= this.config.outbox.batchSize) continue;

      // When polling itself fails (database unreachable), wait longer each time, up to a cap.
      const backoff = this.config.outbox.pollIntervalMs * 2 ** Math.min(consecutiveFailures, 5);
      await this.sleep(Math.min(backoff, MAX_IDLE_BACKOFF_MS));
    }
  }

  private sleep(milliseconds: number): Promise<void> {
    return new Promise((resolve) => {
      // Called by the timer, or early by `stop()` so shutdown does not wait out the interval.
      const finish = (): void => {
        clearTimeout(timer);
        this.wake = undefined;
        resolve();
      };
      const timer = setTimeout(finish, milliseconds);
      this.wake = finish;
    });
  }

  private async claim(): Promise<ClaimedRow[]> {
    const { batchSize, leaseSeconds, maxAttempts } = this.config.outbox;
    // The batch is picked in a step of its own (MATERIALIZED), so that it is picked once. As a
    // subquery of the UPDATE, PostgreSQL may run it again for each row it compares: each run
    // skips what the runs before it locked, and the batch grows past its limit.
    const rows = await this.prisma.$queryRaw<ClaimedRow[]>`
      WITH picked AS MATERIALIZED (
        SELECT candidate.id
        FROM outbox_events AS candidate
        WHERE candidate.attempts < ${maxAttempts}::int
          AND (
            (candidate.state = 'pending' AND candidate.next_attempt_at <= now())
            OR (candidate.state = 'processing' AND candidate.locked_until < now())
          )
        ORDER BY candidate.next_attempt_at, candidate.created_at
        LIMIT ${batchSize}::int
        FOR UPDATE SKIP LOCKED
      )
      UPDATE outbox_events AS event
      SET state = 'processing',
          attempts = event.attempts + 1,
          locked_until = now() + make_interval(secs => ${leaseSeconds}::double precision),
          updated_at = now()
      FROM picked
      WHERE event.id = picked.id
      RETURNING event.id, event.type, event.payload, event.attempts, event.created_at`;

    // RETURNING does not promise an order; deliver oldest first.
    return rows.sort(
      (a, b) => a.created_at.getTime() - b.created_at.getTime() || a.id.localeCompare(b.id),
    );
  }

  /**
   * An event whose last allowed attempt was claimed but never reported back (the worker died
   * or hung) would otherwise sit in "processing" for ever, because it has no attempts left to
   * be claimed again.
   */
  private async buryEventsWhoseFinalLeaseExpired(): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ id: string; type: string; attempts: number }[]>`
      UPDATE outbox_events
      SET state = 'dead',
          locked_until = NULL,
          last_error = COALESCE(last_error, 'The final attempt did not finish before its lease expired'),
          updated_at = now()
      WHERE state = 'processing'
        AND locked_until < now()
        AND attempts >= ${this.config.outbox.maxAttempts}::int
      RETURNING id, type, attempts`;

    for (const row of rows) {
      this.logger.error(
        { eventId: row.id, eventType: row.type, attempts: row.attempts },
        'Outbox event moved to dead letter: its final attempt never finished',
      );
    }
    return rows.length;
  }

  private async deliver(row: ClaimedRow): Promise<Outcome> {
    try {
      const handler = this.registry.find(row.type);
      if (handler === undefined) {
        // Retried, not dropped: a newer release may be about to bring the handler.
        throw new Error(`No handler is registered for event type "${row.type}"`);
      }
      await this.runWithinLease(handler, {
        id: row.id,
        type: row.type,
        payload: row.payload,
        attempt: row.attempts,
        createdAt: row.created_at,
      });
    } catch (error) {
      return this.recordFailure(row, error);
    }

    const updated = await this.prisma.$executeRaw`
      UPDATE outbox_events
      SET state = 'done', processed_at = now(), locked_until = NULL, last_error = NULL,
          updated_at = now()
      WHERE id = ${row.id}::uuid AND state = 'processing' AND attempts = ${row.attempts}::int`;
    if (updated === 0) {
      this.logger.warn(
        { eventId: row.id, eventType: row.type, attempts: row.attempts },
        'Outbox handler finished after its lease was taken over; the event may be delivered again',
      );
    }
    return 'succeeded';
  }

  private async runWithinLease(handler: OutboxHandler, event: OutboxEvent): Promise<void> {
    const limitMs = this.config.outbox.leaseSeconds * 1000 * HANDLER_SHARE_OF_LEASE;
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        // Reject first so the recorded reason is the timeout, then tell the handler to stop.
        reject(new Error(`Handler did not finish within ${Math.round(limitMs)} ms`));
        controller.abort();
      }, limitMs);
    });

    try {
      await Promise.race([handler(event, { signal: controller.signal }), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async recordFailure(row: ClaimedRow, error: unknown): Promise<Outcome> {
    const message = describeError(error);
    const { maxAttempts, retryBaseSeconds, retryMaxSeconds } = this.config.outbox;
    const context = { err: error, eventId: row.id, eventType: row.type, attempts: row.attempts };

    if (row.attempts >= maxAttempts) {
      await this.prisma.$executeRaw`
        UPDATE outbox_events
        SET state = 'dead', locked_until = NULL, last_error = ${message}, updated_at = now()
        WHERE id = ${row.id}::uuid AND state = 'processing' AND attempts = ${row.attempts}::int`;
      this.logger.error(context, 'Outbox event moved to dead letter after its final attempt');
      return 'dead';
    }

    const retryInSeconds = retryDelaySeconds(row.attempts, retryBaseSeconds, retryMaxSeconds);
    await this.prisma.$executeRaw`
      UPDATE outbox_events
      SET state = 'pending',
          locked_until = NULL,
          last_error = ${message},
          next_attempt_at = now() + make_interval(secs => ${retryInSeconds}::double precision),
          updated_at = now()
      WHERE id = ${row.id}::uuid AND state = 'processing' AND attempts = ${row.attempts}::int`;
    this.logger.warn(
      { ...context, retryInSeconds: Math.round(retryInSeconds) },
      'Outbox event failed and will be retried',
    );
    return 'retried';
  }
}
