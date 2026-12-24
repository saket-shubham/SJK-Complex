# Architecture Decision Records

Each record states one decision, why it was made and what follows from it. Status is Proposed until the owner reviews it; "implemented" is added once the code follows the record. A later record supersedes or amends an earlier one instead of rewriting it.

| # | Decision | Status |
|---|---|---|
| [0001](0001-modular-monolith-workspace.md) | Modular monolith in an npm workspace | Proposed; implemented in Phase 1 |
| [0002](0002-react-vite-rendering.md) | React + Vite instead of Next.js; server rendering for public pages | Confirmed by the Phase 1 spike (see 0011) |
| [0003](0003-dependency-pins.md) | Exact dependency versions | Proposed; amended by 0012 and 0016 (no `argon2` package) |
| [0004](0004-authentication-sessions.md) | Server-side sessions, CSRF defence, staff MFA | Proposed; implemented in Phase 3 as described in 0016 |
| [0005](0005-money-and-pricing.md) | Integer paise and server-side pricing | Implemented in Phase 7 as described in 0020, without tax (decision D6 is open); owner review pending |
| [0006](0006-inventory-concurrency.md) | Row locks and constraints for stock | Implemented in Phase 6 as described in 0019; owner review pending |
| [0007](0007-outbox-and-jobs.md) | PostgreSQL outbox and worker, no Redis at launch | Proposed; table and worker implemented in Phase 1 |
| [0008](0008-payment-adapter.md) | Payment adapter with a local simulator | Implemented in Phase 8 as described in 0021, with the simulator only; the provider is still open (decision D5) |
| [0009](0009-search.md) | PostgreSQL search behind an adapter | Implemented in Phase 5 as described in 0018, with edit distance in place of trigrams; owner review pending |
| [0010](0010-marketplace-boundaries.md) | Single merchant now, seller-aware schema | Proposed; the catalogue part implemented in Phase 4 as described in 0017 |
| [0011](0011-web-server-single-origin.md) | Web tier: one server, one origin, strict content policy | Implemented in Phase 1; owner review pending |
| [0012](0012-dependencies-as-installed.md) | Dependencies as installed; install scripts run only when listed | Implemented in Phase 1; owner review pending. Three font packages added by 0013 |
| [0013](0013-fonts-icons-and-drawings.md) | Fonts served by the site itself; icons, brand mark and drawings original | Implemented in Phase 2; owner review pending |
| [0014](0014-interim-catalogue-in-the-api.md) | Interim catalogue and search, served by the API from a fixed list | Implemented in Phase 2. Catalogue part replaced by 0017 in Phase 4; the interim search replaced by 0018 in Phase 5 |
| [0015](0015-search-engine-visibility.md) | Search engines kept out until the owner opens the site | Implemented in Phase 2; owner review pending |
| [0016](0016-authentication-as-built.md) | Authentication, roles and business accounts as built | Implemented in Phase 3; owner review pending |
| [0017](0017-catalogue-as-built.md) | The catalogue as built: database, publication, pictures and import | Implemented in Phase 4; owner review pending |
| [0018](0018-discovery-as-built.md) | Finding a product as built: search, filters, the product page and the delivery check | Implemented in Phase 5; owner review pending |
| [0019](0019-stock-suppliers-and-delivery-as-built.md) | Stock, suppliers and delivery as built: holds that cannot oversell, an append-only history, internal supplier records, and delivery answered only from what staff set | Implemented in Phase 6; owner review pending. When a hold is committed was changed by 0021 (at dispatch, not at payment) |
| [0020](0020-cart-checkout-and-orders-as-built.md) | Cart, checkout and orders as built: a cart that stores choices and never amounts, an order placed only as it was shown, one order for a repeated request, and an order that keeps what it was placed with | Implemented in Phase 7; owner review pending |
| [0021](0021-payments-and-order-lifecycle-as-built.md) | Payments, the life of an order, order summaries and returns as built: a simulator behind one adapter, an order confirmed only by a signed message, each message processed once, refunds bounded by what was received, and separate states for order, payment, shipment and return | Implemented in Phase 8; owner review pending |
| [0022](0022-business-purchasing-and-quotations-as-built.md) | Business purchasing and quotations as built: prices for verified businesses worked out on every read, a request that names no price, revisions that never change once published, an acceptance that happens once and only of the revision in force with its figures intact, and an order at the quoted prices or a hand-over to staff | Implemented in Phase 9; owner review pending |
| [0023](0023-back-office-and-dispatch-as-built.md) | The back office and dispatch as built: a dashboard that counts and keeps nothing, customers without their private details, notes written once and never shown to the customer, reports refused whole when too long and made safe for a spreadsheet, one adapter for carriers with a simulator, a shipment that waits for a person when it could not be delivered, and one table of roles held to the routes by a test | Implemented in Phase 10; owner review pending |
| [0024](0024-saved-lists-brands-collections-and-search-as-built.md) | Wish list, purchase lists, ordering again, brand pages, collections, comparison and search ranking as built: saved things that store no price, ordering again that only fills the cart, collections that staff choose and an administrator shows, and a search order of fixed rules measured before and after | Implemented in Phase 11; owner review pending |
| [0025](0025-marketplace-and-mobile-readiness-review.md) | The launch stays single-merchant; a marketplace or a mobile app is a separate project that begins with approvals. What the check of 0010 found | Proposed after the Phase 14 review; owner review pending. Nothing is built |
