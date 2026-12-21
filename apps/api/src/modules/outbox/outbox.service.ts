import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../platform/database/index.js';
import { assertValidEventType } from './outbox.registry.js';
import type { OutboxMessage } from './outbox.types.js';

@Injectable()
export class OutboxService {
  /**
   * Records an event as part of the caller's transaction.
   *
   * The transaction client is a required argument on purpose: the event must be committed or
   * rolled back together with the change that caused it. That is the whole point of an outbox,
   * and it is what prevents "order saved but confirmation never sent" as well as
   * "confirmation sent for an order that was rolled back".
   *
   * @returns the event id.
   */
  async enqueue(transaction: Prisma.TransactionClient, message: OutboxMessage): Promise<string> {
    assertValidEventType(message.type);
    const event = await transaction.outboxEvent.create({
      data: {
        type: message.type,
        payload: message.payload,
        ...(message.notBefore === undefined ? {} : { nextAttemptAt: message.notBefore }),
      },
      select: { id: true },
    });
    return event.id;
  }
}
