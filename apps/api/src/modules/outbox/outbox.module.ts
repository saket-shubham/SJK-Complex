import { Module } from '@nestjs/common';
import { OutboxRegistry } from './outbox.registry.js';
import { OutboxService } from './outbox.service.js';
import { OutboxWorker } from './outbox.worker.js';

/**
 * Transactional outbox. The API process uses `OutboxService` to record events; the worker
 * process starts `OutboxWorker` to deliver them. Importing this module starts nothing.
 */
@Module({
  providers: [OutboxService, OutboxRegistry, OutboxWorker],
  exports: [OutboxService, OutboxRegistry, OutboxWorker],
})
export class OutboxModule {}
