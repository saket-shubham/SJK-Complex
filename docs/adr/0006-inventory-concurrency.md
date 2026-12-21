# 0006. Row locks and constraints for stock

Date: 18 December 2026. Status: Implemented in Phase 6 (20 December 2026); what was built, and where it differs, is in [ADR 0019](0019-stock-suppliers-and-delivery-as-built.md).

## Context

FR-12 requires atomic reservation, release of expired or cancelled reservations, and no negative availability. Two buyers may try to take the last pack at the same moment.

## Decision

- Available quantity is `on_hand - reserved`, never stored separately.
- Reservation runs in one transaction using a reviewed raw SQL conditional update: `UPDATE inventory SET reserved = reserved + $qty WHERE id = $id AND on_hand - reserved >= $qty`. Zero rows updated means insufficient stock.
- Multi-line orders lock inventory rows in a fixed order (by id) to avoid deadlocks.
- A CHECK constraint (`on_hand >= reserved AND reserved >= 0`) is the last line of defence.
- Every change appends a `stock_movements` row in the same transaction.
- Release and expiry update the reservation with a status condition (`WHERE status = 'active'`), so running them twice has no second effect.
- A worker expires overdue reservations; a reconciliation job compares movements with inventory and alerts on differences.

## Consequences

- Overselling is prevented by the database, not by application timing.
- Prisma is used for ordinary access; these few statements are raw SQL and covered by concurrency tests with parallel connections.
