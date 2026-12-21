# 0001. Modular monolith in an npm workspace

Date: 18 December 2026. Status: Proposed; implemented in Phase 1 (`apps/api/test/architecture.spec.ts` enforces the module rules).

## Context

The architecture document calls for a modular monolith with a versioned API. The master prompt forbids microservices by default. pnpm is not installed locally; npm 11 is.

## Decision

One repository using npm workspaces:

- `apps/web`: React application.
- `apps/api`: one NestJS application. Each domain is a module: platform, auth, accounts, businesses, catalogue, search, inventory, delivery, cart, checkout, orders, payments, returns, quotes, notifications, audit, admin.
- `packages/contracts`: Zod schemas and types shared by both. No secrets or server-only code.

Module rules: a module exposes a service interface; other modules call that interface and never query another module's tables directly. Background workers run inside the API codebase as a separate entry point.

## Consequences

- One deployable API and one database keep launch simple.
- Module boundaries make a later split possible if measured load requires it.
- Cross-module transactions (order plus reservation) are ordinary database transactions.
