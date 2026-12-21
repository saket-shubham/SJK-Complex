# 0008. Payment adapter with a local simulator

Date: 18 December 2026. Status: Implemented in Phase 8 with the simulator only, as described in [0021](0021-payments-and-order-lifecycle-as-built.md). Provider choice is still open (decision D5).

## Context

FR-10 requires a hosted provider flow, signed callbacks, idempotency and no stored card data. No provider or merchant account is approved. Only sandbox use is allowed.

## Decision

- A `PaymentProvider` interface: create session, verify webhook signature, parse event, request refund, fetch status.
- A **local simulator** implements it with a hosted-style page and HMAC-signed webhooks, including controls to trigger success, failure, expiry, duplicate, delayed and amount-mismatch events. It is clearly labelled as a simulator and cannot be enabled in production.
- A real sandbox implementation (Razorpay test mode is the suggested candidate for India) is added only after the owner approves the provider and supplies test keys.
- `provider_events` has a unique (provider, event_id); each event is processed once.
- Amount and currency in the event must equal the payment attempt, otherwise the order is not confirmed and an alert is raised.
- Late captures on cancelled or expired orders are recorded and escalated for refund, never ignored.
- Only provider references are stored.

## Consequences

- All Phase 8 failure scenarios are testable without external accounts.
- Switching provider changes one adapter, not the order logic.
- No real money moves at any point in this project without separate approval.
