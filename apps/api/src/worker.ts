import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger as PinoLogger } from 'nestjs-pino';
import { StockSweeper } from './modules/inventory/index.js';
import { OrderSweeper } from './modules/orders/index.js';
import { OutboxRegistry, OutboxWorker } from './modules/outbox/index.js';
import { QuoteSweeper } from './modules/quotes/index.js';
import { reportStartupFailure } from './platform/bootstrap/startup.js';
import { loadConfig } from './platform/config/app-config.js';
import { loadEnvFile } from './platform/config/load-env.js';
import { WorkerModule } from './worker.module.js';

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();

  const app = await NestFactory.createApplicationContext(WorkerModule.register(config), {
    bufferLogs: true,
    abortOnError: false,
  });
  app.useLogger(app.get(PinoLogger));
  // On SIGINT or SIGTERM the worker finishes the batch in progress, then exits.
  app.enableShutdownHooks();

  app.get(OutboxWorker).start();
  app.get(StockSweeper).start();
  app.get(OrderSweeper).start();
  app.get(QuoteSweeper).start();
  new Logger('Worker').log(
    {
      eventTypes: app.get(OutboxRegistry).types,
      pollIntervalMs: config.outbox.pollIntervalMs,
      stockSweepIntervalMs: config.stock.sweepIntervalMs,
      orderSweepIntervalMs: config.orders.sweepIntervalMs,
    },
    'Worker started',
  );
}

main().catch(reportStartupFailure);
