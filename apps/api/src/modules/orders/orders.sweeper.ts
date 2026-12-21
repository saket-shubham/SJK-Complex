import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '../../platform/config/app-config.js';
import { CartService } from '../cart/index.js';
import { ORDER_EXPIRY_BATCH_SIZE, OrdersService } from './orders.service.js';

export interface OrderSweepResult {
  /** Orders whose wait for payment was over and that have now lapsed. */
  lapsed: number;
  /** Visitors' carts whose time was up. `null` when this run did not tidy. */
  cartsForgotten: number | null;
  /** Attempts too old to be sent again. `null` when this run did not tidy. */
  attemptsForgotten: number | null;
}

/** How often the sweep also tidies away old carts and attempts. */
const TIDY_INTERVAL_MS = 3_600_000;

/**
 * The worker's part in orders: lapses orders that were not paid for in time, which gives
 * their stock back, and now and then forgets visitors' carts and attempts that are too old
 * to matter.
 *
 * Several workers may run this side by side. An order is lapsed by whichever reaches it
 * first; the others find nothing to do.
 */
@Injectable()
export class OrderSweeper implements OnApplicationShutdown {
  private readonly logger = new Logger(OrderSweeper.name);
  private running = false;
  private loop: Promise<void> | undefined;
  private wake: (() => void) | undefined;
  private lastTidiedAt = 0;

  constructor(
    private readonly orders: OrdersService,
    private readonly carts: CartService,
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
  async runOnce(now: Date = new Date()): Promise<OrderSweepResult> {
    let lapsed = 0;
    for (;;) {
      const closed = await this.orders.expireDue(now);
      lapsed += closed;
      // Fewer than a full batch: nothing more is due, or what is left could not be closed.
      if (closed < ORDER_EXPIRY_BATCH_SIZE) break;
    }
    if (lapsed > 0) this.logger.log({ lapsed }, 'Orders were not paid for in time and lapsed');

    let cartsForgotten: number | null = null;
    let attemptsForgotten: number | null = null;
    if (now.getTime() - this.lastTidiedAt >= TIDY_INTERVAL_MS) {
      this.lastTidiedAt = now.getTime();
      cartsForgotten = await this.carts.forgetExpired(now);
      attemptsForgotten = await this.orders.forgetOldAttempts(now);
    }
    return { lapsed, cartsForgotten, attemptsForgotten };
  }

  private async poll(): Promise<void> {
    let consecutiveFailures = 0;
    while (this.running) {
      try {
        await this.runOnce();
        consecutiveFailures = 0;
      } catch (error) {
        consecutiveFailures += 1;
        this.logger.error({ err: error, consecutiveFailures }, 'Order sweep failed');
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
