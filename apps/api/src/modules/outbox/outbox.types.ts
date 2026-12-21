import type { Prisma } from '../../platform/database/index.js';

/**
 * Event types are lower-case dotted names, `<subject>.<what_happened>`, for example
 * `order.confirmed`. The database enforces the same pattern with a CHECK constraint.
 */
export const OUTBOX_EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
export const OUTBOX_EVENT_TYPE_MAX_LENGTH = 120;

/** What a module hands to the outbox inside its own transaction. */
export interface OutboxMessage {
  type: string;
  /**
   * Everything the handler needs, as plain JSON. Keep it small and prefer identifiers over
   * copies of personal data: the handler can load current data when it runs.
   */
  payload: Prisma.InputJsonObject;
  /** Do not deliver before this time. Left out: as soon as the worker next looks. */
  notBefore?: Date;
}

/** What a handler receives. */
export interface OutboxEvent {
  /** Stable across retries. Use it as the idempotency key for the side effect. */
  id: string;
  type: string;
  /** Untyped on purpose: each handler validates its own payload. */
  payload: unknown;
  /** 1 for the first delivery attempt. */
  attempt: number;
  createdAt: Date;
}

export interface OutboxHandlerContext {
  /** Aborted when the handler runs out of time. Pass it to network calls. */
  signal: AbortSignal;
}

/**
 * Delivers one event. Throw to have it retried later.
 *
 * Delivery is at least once: a handler can run again for an event it has already handled
 * (after a crash, a timeout or a lost acknowledgement), so it must be idempotent.
 */
export type OutboxHandler = (event: OutboxEvent, context: OutboxHandlerContext) => Promise<void>;
