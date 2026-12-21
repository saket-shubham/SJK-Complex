# 0007. PostgreSQL outbox and worker, no Redis at launch

Date: 18 December 2026. Status: Proposed; table and worker implemented in Phase 1 (details in [DATA_MODEL.md](../DATA_MODEL.md)).

## Context

The architecture calls for a transactional outbox with retries. Redis or a queue is optional "when justified". Verification email is needed in Phase 3, earlier than the master prompt's Phase 8 notifications.

## Decision

- `outbox_events` rows are written in the same transaction as the business change.
- A worker process in `apps/api` claims rows with `FOR UPDATE SKIP LOCKED`, runs the handler, and marks the row done.
- Failures retry with exponential backoff; after a fixed number of attempts the row is marked `dead` and raises an alert.
- Handlers are idempotent; `notifications.outbox_event_id` is unique so a retry cannot send twice.
- Scheduled work (reservation expiry, reconciliation) uses the same worker.
- The basic table and worker are built in Phase 1. Redis is not added.

## Consequences

- One fewer service to run and back up.
- Throughput is bounded by polling; fine for a pilot. A queue can replace the polling loop behind the same handler interface if measurements require it.
