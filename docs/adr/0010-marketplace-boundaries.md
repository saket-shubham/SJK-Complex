# 0010. Single merchant now, seller-aware schema

Date: 18 December 2026. Status: Proposed.

## Context

Launch is single-merchant. The BRD wants a design that can later support independent sellers without redesigning the platform. The master prompt forbids public seller registration or an active marketplace at launch.

## Decision

Build now:

- `sellers` table with one seeded platform seller.
- `seller_id` on `offers`, `order_items` and `shipments` from the first migration.
- Product, variant and offer are separate; price and stock belong to the offer.
- Suppliers are internal procurement records and are never treated as sellers.

Do not build:

- Seller registration, authentication, console or routes.
- More than one visible offer per variant in the storefront.
- Commissions, seller order groups, settlement ledger, payouts, disputes.

The API rejects creation of sellers of type `independent`. The `seller` role exists but cannot be assigned.

## Consequences

- The later marketplace work is additive: new tables and routes, not a rewrite of catalogue or orders.
- A single-merchant order is never interpreted as a marketplace settlement.
- Phase 14 documents the migration; enabling it needs a separately approved project with compliance and provider review.
