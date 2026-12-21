# 0005. Integer paise and server-side pricing

Date: 18 December 2026. Status: Implemented in Phase 7 as described in [0020](0020-cart-checkout-and-orders-as-built.md), without tax (decision D6 is open); owner review pending.

## Context

The SRS requires money as integer minor units with totals calculated and validated on the server. Tax and invoice treatment is not yet approved.

## Decision

- All amounts are `bigint` paise with a currency column. No floating point in the database, API or pricing code.
- Prices are per pack. Quantity is a number of packs and must respect the offer's minimum and step.
- One pricing engine in the API computes unit price (tier by quantity and audience, or an accepted quote revision), line totals, delivery charge and tax.
- Business tiers apply only when the buyer is a member of an approved business.
- Checkout validation returns totals and a `pricingHash`; order creation must present the same hash, otherwise the buyer is asked to reconfirm.
- Order lines, invoices and quote revisions store snapshots and are immutable.
- Tax is a configuration object that is off by default. While off, tax is zero, documents are titled "Order summary" and state that they are not tax invoices.

## Consequences

- The frontend only formats amounts; it cannot influence what is charged.
- Enabling GST later is a configuration and review step, not a schema rewrite; rounding rules will be fixed when the adviser confirms them.
