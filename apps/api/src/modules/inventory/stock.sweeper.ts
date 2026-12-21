import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '../../platform/config/app-config.js';
import { EXPIRY_BATCH_SIZE, StockService } from './stock.service.js';

export interface SweepResult {
  /** Holds whose time was up and whose stock was given back. */
  expired: number;
  /** Stock records that disagree with their history. `null` when this run did not check. */
  differences: number | null;
}

/**
 * The worker's part in stock: gives back the stock of holds that have run out of time, and
 * every so often checks every stock record against its history.
 *
 * Several workers may run this side by side. A hold is given back by whichever reaches it
 * first; the others skip it.
 */
@Injectable()
export class StockSweeper implements OnApplicationShutdown {
  private readonly logger = new Logger(StockSweeper.name);
  private running = false;
  private loop: Promise<void> | undefined;
  private wake: (() => void) | undefined;
  private lastReconciledAt = 0;

  constructor(
    private readonly stock: StockService,
    private readonly config: AppConfig,
  ) {}

  /** Starts sweeping in the background. Calling it again while running does nothing. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.loop = this.poll();
  }

  /** Stops sweeping and waits for the run in progress to finish. */
  async stop(): Promise<void> {
    this.running = false;
    this.wake?.();
    await this.loop;
    this.loop = undefined;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  /** One sweep. Exposed so tests can drive the sweeper. */
  async runOnce(now: Date = new Date()): Promise<SweepResult> {
    let expired = 0;
    for (;;) {
      const closed = await this.stock.expireDue(now);
      expired += closed;
      if (closed < EXPIRY_BATCH_SIZE) break;
    }
    if (expired > 0) this.logger.log({ expired }, 'Stock holds ran out of time and were released');

    let differences: number | null = null;
    if (now.getTime() - this.lastReconciledAt >= this.config.stock.reconcileIntervalMs) {
      this.lastReconciledAt = now.getTime();
      const result = await this.stock.reconcile();
      differences = result.differences.length;
      if (differences > 0) {
        // Identifiers only. This is for an alert: someone must look at these records.
        this.logger.error(
          {
            records: result.records,
            differences,
            inventoryIds: result.differences.slice(0, 20).map((row) => row.inventoryId),
          },
          'Stock records do not agree with their history',
        );
      }
    }
    return { expired, differences };
  }

  private async poll(): Promise<void> {
    let consecutiveFailures = 0;
    while (this.running) {
      try {
        await this.runOnce();
        consecutiveFailures = 0;
      } catch (error) {
        consecutiveFailures += 1;
        this.logger.error({ err: error, consecutiveFailures }, 'Stock sweep failed');
      }
      if (!this.running) break;
      const backoff = this.config.stock.sweepIntervalMs * 2 ** Math.min(consecutiveFailures, 5);
      await this.sleep(Math.min(backoff, 10 * 60_000));
    }
  }

  private sleep(milliseconds: number): Promise<void> {
    return new Promise((resolve) => {
      const finish = (): void => {
        clearTimeout(timer);
        this.wake = undefined;
        resolve();
      };
      const timer = setTimeout(finish, milliseconds);
      this.wake = finish;
    });
  }
}
