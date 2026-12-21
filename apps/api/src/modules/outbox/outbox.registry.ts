import { Injectable } from '@nestjs/common';
import {
  OUTBOX_EVENT_TYPE_MAX_LENGTH,
  OUTBOX_EVENT_TYPE_PATTERN,
  type OutboxHandler,
} from './outbox.types.js';

export function assertValidEventType(type: string): void {
  if (type.length > OUTBOX_EVENT_TYPE_MAX_LENGTH || !OUTBOX_EVENT_TYPE_PATTERN.test(type)) {
    throw new Error(
      `Invalid outbox event type "${type}". Use a lower-case dotted name such as "order.confirmed".`,
    );
  }
}

/**
 * The event types the worker knows how to deliver. A module registers its handlers when it
 * starts (in `onModuleInit`); exactly one handler exists per event type.
 */
@Injectable()
export class OutboxRegistry {
  private readonly handlers = new Map<string, OutboxHandler>();

  register(type: string, handler: OutboxHandler): void {
    assertValidEventType(type);
    if (this.handlers.has(type)) {
      throw new Error(`An outbox handler for "${type}" is already registered.`);
    }
    this.handlers.set(type, handler);
  }

  find(type: string): OutboxHandler | undefined {
    return this.handlers.get(type);
  }

  get types(): string[] {
    return [...this.handlers.keys()].sort();
  }
}
