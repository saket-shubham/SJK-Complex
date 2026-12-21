/** Outbox events this module writes and delivers. */
export const BUSINESS_EVENTS = {
  /** Payload `{ businessId, status }`: tell the owner what staff decided. */
  decided: 'business.decided',
} as const;
