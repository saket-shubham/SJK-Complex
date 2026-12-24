import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '../../platform/config/app-config.js';
import { QUOTE_EXPIRY_BATCH_SIZE, QuoteStore } from './quote.store.js';

export interface QuoteSweepResult {
  /** Quotations whose date had passed and that have now expired. */
  expired: number;
}

/**
 * The worker's part in quotations: a quotation that is quoted and whose date has passed
 * becomes "expired". A read or an acceptance that meets such a quotation first does the
 * same, so the sweep only keeps lists and counts from running behind.
 *
 * Several workers may run this side by side. A quotation is expired by whichever reaches
 * it first; the others find nothing to do. It runs at the pace of the orders sweep.
 */
@Injectable()
export class QuoteSweeper implements OnApplicationShutdown {
  private readonly logger = new Logger(QuoteSweeper.name);
  private running = false;
  private loop: Promise<void> | undefined;
  private wake: (() => void) | undefined;

  constructor(
    private readonly store: QuoteStore,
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
  async runOnce(now: Date = new Date()): Promise<QuoteSweepResult> {
    let expired = 0;
    for (;;) {
      const closed = await this.store.expireDue(now);
      expired += closed;
      // Fewer than a full batch: nothing more is due.
      if (closed < QUOTE_EXPIRY_BATCH_SIZE) break;
    }
    if (expired > 0) this.logger.log({ expired }, 'Quotations passed their date and expired');
    return { expired };
  }

  private async poll(): Promise<void> {
    let consecutiveFailures = 0;
    while (this.running) {
      try {
        await this.runOnce();
        consecutiveFailures = 0;
      } catch (error) {
        consecutiveFailures += 1;
        this.logger.error({ err: error, consecutiveFailures }, 'Quotation sweep failed');
      }
      if (!this.running) break;
      const backoff = this.config.orders.sweepIntervalMs * 2 ** Math.min(consecutiveFailures, 5);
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
