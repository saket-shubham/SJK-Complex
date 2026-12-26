# Project Plan

Phase 0 baseline, 18 December 2026. Status: proposed, awaiting owner review.

This plan turns the four planning documents (BRD, SRS, sitemap, architecture; text copies in [source/](source/)) and the phase-wise master prompt into one implementation baseline. Where they disagree, section 3 records the conflict and the resolution.

## 1. Goal and scope

Build a single-merchant, India-focused hardware supplies website that serves retail customers (B2C) and business customers (B2B) from one catalogue, one backend API and one database.

| In launch scope (P0) | After a stable pilot (P1) | Future, not built (F) |
|---|---|---|
| Storefront, search, filters, product detail | Wishlist and compare (FR-08) | Independent sellers and seller portal |
| Accounts, addresses, business profiles | Reorder and purchase lists (FR-20) | Seller settlements, commissions, disputes |
| Cart, checkout, sandbox payment, orders, invoices, returns | Brand pages, rich shop-by-requirement collections | Native mobile app |
| Bulk quote request, revision, acceptance | Search relevance tuning, Meilisearch adapter | Image or AI search |
| Staff back office, stock, suppliers, audit, reports | | |

Hard boundaries that apply to every phase:

- Only approved, non-restricted, non-dangerous goods. Publication needs a staff review step.
- All prices, stock, images and policies are labelled demo data until the owner approves real ones.
- No invented reviews, ratings, sales figures, delivery promises or certifications.
- Sandbox payment only. No live funds, production credentials or public deployment without owner approval.
- No public seller registration and no active marketplace.

## 2. Technology baseline

Stack as required by the master prompt, with versions checked against the npm registry on 18 December 2026. Details and reasons are in [adr/0003-dependency-pins.md](adr/0003-dependency-pins.md).

| Layer | Choice | Pinned version |
|---|---|---|
| Runtime | Node.js | 26.14.0 (installed locally) |
| Package manager | npm workspaces | 11.21.3 |
| Language | TypeScript | 6.0.3 (not 7.x, see ADR 0003) |
| Web | React, Vite, React Router, Tailwind CSS | 19.3.1, 8.4.4, 8.5.5, 4.3.5 |
| Web data and forms | TanStack Query, React Hook Form, Zod | 5.108.8, 7.93.0, 4.6.7 |
| API | NestJS, OpenAPI via @nestjs/swagger | 12.7.3, 12.1.3 |
| Database | PostgreSQL in Docker, Prisma | Prisma 7.10.1 (not the 8.0 release candidate) |
| Tests | Vitest, Testing Library, Playwright, axe | 5.1.2, 16.3.3, 1.66.1, 4.14.1 |
| Lint | ESLint, typescript-eslint | 10.17.0, 8.76.0 |

Workspace layout:

```
apps/web            React application (public store, account, admin)
apps/api            NestJS API, domain modules, workers
packages/contracts  Shared Zod schemas and transport types (no server-only code)
apps/api/prisma     Schema, migrations, seed
docs                Plan, traceability, status, UI spec, ADRs, model, API contract
```

Architecture decisions are recorded in [adr/](adr/README.md). What Phase 1 actually installed, and where it differs from the table above, is in [adr/0012-dependencies-as-installed.md](adr/0012-dependencies-as-installed.md).

## 3. Document conflicts and resolutions

| # | Conflict | Resolution |
|---|---|---|
| C1 | Architecture specifies Next.js; master prompt requires React + Vite. | React + Vite. Public catalogue pages are server-rendered through React Router's Vite plugin (ADR 0002). |
| C2 | SRS lets guests add to a cart; the `carts` table only has `user_id`. | `carts.user_id` becomes nullable and a hashed guest token identifies guest carts. Merge on sign-in (Phase 7). |
| C3 | FR-13 requires invoices; the data model has no invoice entity. | Add `invoices` and `invoice_lines` holding immutable snapshots. Tax fields stay disabled until reviewed. |
| C4 | BRD presents saved and project lists as part of the office and contractor experience; sitemap defers them to P1; no tables exist. | Keep P1. Tables are added in Phase 11. |
| C5 | Master prompt lists `notifications` and product media entities; the architecture does not. | Add `notifications` and `product_media` (with source and usage-rights fields). |
| C6 | FR-06 needs PIN-code eligibility; no entity stores it. | Add `serviceable_pincodes`, `delivery_methods` and `delivery_rates`. All configurable, none promised. |
| C7 | FR-17 distinguishes quote-only items; offers have no such flag. | Add `offers.sale_mode` (`buy` or `quote_only`). |
| C8 | API uses an idempotency key on `POST /orders`; nothing stores keys. | Add `idempotency_keys` (scope, key, request hash, response reference). |
| C9 | Sessions, verification and recovery tokens are not modelled. | Add `sessions` and `auth_tokens` (ADR 0004). |
| C10 | BRD leaves open whether B2B gets direct checkout or only quotes. | Both, as the master prompt states: verified businesses can check out directly and request quotes. |
| C11 | SRS mentions "approved commercial pricing" for businesses; price tiers have no audience. | Add `price_tiers.audience` (`all` or `business`). Business tiers apply only to approved businesses. |
| C12 | Category names differ between BRD, sitemap and master prompt. | Use the master prompt's eight names (section 4). |
| C13 | Home page needs "shop by requirement" at launch; `/solutions/:segment` is P1. | P0 ships a minimal segment page listing the categories tagged for that segment. Curated product collections are P1. |
| C14 | Sitemap lists both `/wishlist` and `/account/wishlist`. | One route, `/account/wishlist`. `/wishlist` redirects to it. |
| C15 | NFR-03 requires staff MFA; master prompt says "prepare MFA enforcement for production". | Build TOTP MFA in Phase 3 behind a configuration flag. The flag must be on in staging and production. |
| C16 | Sitemap omits screens the requirements need. | Add `/forgot-password`, `/reset-password`, `/verify-email`, `/admin/shipments`, `/admin/brands`, `/admin/customers`, `/admin/audit`, `/admin/delivery`. |
| C17 | BRD's 14-week schedule does not map to the 15 phases. | The BRD schedule stays indicative. Progress is tracked by phase gates, not weeks. |
| C18 | Master prompt builds the outbox in Phase 8; Phase 3 already sends verification mail. | Build the basic outbox and worker in Phase 1 (ADR 0007). |

## 4. Launch categories

Door and window fittings; cabinet and furniture hardware; kitchen organisers; plumbing fittings; fasteners and fixings; bathroom accessories; storage and shelving; office maintenance.

Each category has its own attribute schema (for example thread size for fasteners, pipe size for plumbing), which drives filters and validation. The demo catalogue will be small (about 40 products, 100 variants) and clearly labelled.

Phase 2 showed 16 demo products from a fixed list in the API's code ([ADR 0014](adr/0014-interim-catalogue-in-the-api.md)). Since Phase 4 the catalogue is in the database: the seed creates 40 demo products with 75 sizes, five products in each category, and staff manage the catalogue from the back office ([ADR 0017](adr/0017-catalogue-as-built.md)).

## 5. Requirement priorities

| Priority | Requirements |
|---|---|
| P0 launch | FR-01 to FR-07, FR-09 to FR-19, FR-21 to FR-23, NFR-01 to NFR-06 |
| P1 post-pilot | FR-08, FR-20, brand pages (part of FR-01), curated segment collections |
| F future | Seller role and portal, marketplace settlement, mobile app, image search |

The full matrix with routes, endpoints, entities and tests is in [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).

## 6. Actors and role matrix

Business-buyer rights come from membership of an approved business, not from a separate role. Staff roles are separate and can be combined on one user.

| Capability | Guest | Customer | Business buyer | Catalogue | Inventory | Orders | Sales | Support | Admin |
|---|---|---|---|---|---|---|---|---|---|
| Browse published catalogue, check PIN | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Cart | Yes | Yes | Yes | | | | | | |
| Place order, own orders, returns | | Own | Own and company | | | | | | |
| Addresses and profile | | Own | Own and company | | | | | | |
| Business tier prices | | | Approved only | | | | | | |
| Ask for a quotation, accept it, purchase-order reference (decision D32) | | Own | Own | | | | | | |
| Draft and edit products, CSV import | | | | Yes | | | | | Yes |
| Publish and unpublish products | | | | Yes | | | | | Yes |
| Stock adjustments, suppliers, warehouses | | | | | Yes | | | | Yes |
| Order transitions, shipments | | | | | | Yes | | | Yes |
| Review returns, issue refunds | | | | | | Yes | | Review only | Yes |
| Verify businesses, manage quotes | | | | | | | Yes | | Yes |
| View orders and customers | | | | | | Yes | Quotes' buyers | Relevant only | Yes |
| Reports and exports | | | | Own area | Own area | Own area | Own area | | All |
| Staff roles, configuration, audit log | | | | | | | | | Yes |

Rules:

- Every check is enforced on the server. Hiding a menu item is never the control.
- Ownership is checked per record. Knowing an ID grants nothing.
- No user can assign a role to themselves. Role changes need an admin and are audited.
- The `seller` role exists in the enum but cannot be assigned: the API refuses it and so does a database constraint (built in Phase 3).
- Open decision D9: whether refunds need a second approver.

## 7. Security responsibilities

| Area | Control | Phase |
|---|---|---|
| Identity | Argon2id password hashing, server-side sessions in HttpOnly cookies, session expiry and revocation | 3 |
| CSRF and origin | SameSite cookies, Origin check and CSRF token on state-changing requests, strict CORS allow-list | 1, 3 |
| Staff access | Role guards, TOTP MFA flag, audit of privileged actions | 3, 10 |
| Data isolation | Per-record ownership and company checks, tested with cross-account requests | 3 onward |
| Money and stock | Integer paise, server-side totals, transactions, row locks, idempotency keys | 6, 7, 8 |
| Payments | Hosted provider page, signed webhooks, unique provider events, no card data stored | 8 |
| Uploads | Type, size and filename validation, private storage for documents, signed access | 4, 9 |
| Secrets | Environment variables validated at boot, `.env.example` only, nothing in the web bundle | 1 |
| Abuse | Rate limits on auth, search and quote endpoints | 1, 3 |
| Logging | Structured logs with redaction of personal and payment fields | 1 |
| Recovery | Daily backup, restore drill, measured against RPO 24 h and RTO 8 h | 12, 13 |

The owner remains responsible for legal entity, tax, privacy policy, consumer terms and provider agreements. This project does not claim compliance or an independent security audit.

## 8. Open business decisions

Defaults let development continue. None of them is presented to customers as verified fact.

| # | Decision | Working default | Needed by |
|---|---|---|---|
| D1 | Brand name and domain | Name chosen by the owner: "KP", short for "Krishna Ply", shown as "KP (demo)". The logo and the domain are open | Phase 13 |
| D2 | Launch city and serviceable PIN codes | A short demo list, labelled. Built in Phase 5: eleven sample Bengaluru PIN codes on development machines, an empty list anywhere else, so a real site delivers nowhere until the owner supplies the list ([ADR 0018](adr/0018-discovery-as-built.md)) | Phase 13 |
| D3 | Real catalogue and catalogue owner | Demo catalogue | Phase 13 |
| D4 | Stock held locally or supplier-fulfilled | One demo warehouse. Built in Phase 6: stock is kept by warehouse, and the store can have several; a supplier is a record for buying and holds no stock of its own in the system ([ADR 0019](adr/0019-stock-suppliers-and-delivery-as-built.md)) | Before real stock is entered |
| D5 | Payment provider | Local simulator, then Razorpay test mode if approved. Built in Phase 8 with the simulator only, behind one adapter: it moves no money, and production refuses it. A real provider's test mode is a second adapter and needs the owner's approval and test keys ([ADR 0021](adr/0021-payments-and-order-lifecycle-as-built.md)) | Before any real payment, test or live |
| D6 | GST treatment, HSN codes, invoice fields | Tax disabled, order summary only, "not a tax invoice" label. Built so in Phase 7: every total has a tax row that says "Not shown", tax is zero in the order, and the order has a column for it ([ADR 0020](adr/0020-cart-checkout-and-orders-as-built.md)) | Before live orders |
| D7 | Delivery charges and service levels | Configurable flat demo rates, no delivery-time promise. Built in Phase 6: staff set methods, parcel limits and charges by area and order value; two sample methods with made-up charges on development machines, none anywhere else, so a real site quotes no charge until the owner sets one | Phase 13 |
| D8 | Returns policy and return window | Configurable, demo policy page marked draft. Built in Phase 8 with working values: 7 days from delivery (`RETURN_WINDOW_DAYS`), staff decide each request, and the refund is the value of the goods at the order's prices without the delivery charge. The policy page stays a draft | Before live orders |
| D9 | Refund approval: one person or two | Orders role or admin, always audited. Built so in Phase 8: one person, with a reason and an audit event; no request names an amount | Before live orders |
| D10 | Transactional email and SMS provider | Local mail catcher in development | Phase 13 |
| D11 | Hosting and object storage | Docker Compose locally, S3-compatible adapter. Since Phase 4 product pictures are files in a folder on the API's disk (`MEDIA_DIR`), written through one interface, so object storage is a second implementation of it ([ADR 0017](adr/0017-catalogue-as-built.md)) | Phase 13 |
| D12 | Legal entity and responsible account holders | None assumed | Before live orders |
| D13 | Copy the original .docx files into the repository | Text copies only, in `docs/source` | Any time |
| D14 | When search engines may index the site | Hidden: every page asks not to be indexed and `robots.txt` refuses all crawlers ([ADR 0015](adr/0015-search-engine-visibility.md)) | Phase 13 |
| D15 | Customer support contact details and hours | None shown; the contact page says there are none yet | Phase 13 |
| D16 | What staff must check before verifying a business, and whether the business uploads documents | Staff check outside the system and record a note with the decision; no upload ([ADR 0016](adr/0016-authentication-as-built.md)) | Phase 9 |
| D17 | Who the first administrator is, and who holds which staff role | Demo staff accounts on development machines only; on a server the first administrator is made with `npm run admin:create` | Phase 13 |
| D18 | Whether a second person must approve a product before it is published | No: catalogue staff and administrators may publish, including what they drafted themselves. Every step is in the audit log ([ADR 0017](adr/0017-catalogue-as-built.md)) | Before real products are published |
| D19 | Which pictures the store may use, and who confirms the right to use each | None seeded. Every upload must state its source and right to use, and is shown only after a member of staff approves it | Before real products are published |
| D20 | The real brands and products, their prices and their specifications | Since 25 December 2026 a list of common products, on quotation only ([ADR 0027](adr/0027-store-catalogue-beside-the-samples.md)). Open: which of them the store sells, its prices, and pictures it may use | Before real products are published |
| D21 | The other words buyers use for the store's goods, and how forgiving search is of a misspelt word | Nineteen groups of synonyms written for the sample catalogue; one wrong letter forgiven in a short word, two in a longer one ([ADR 0018](adr/0018-discovery-as-built.md)) | Before real products are published |
| D22 | Which specifications each category offers as filters, and whether a list is filtered and ordered by the price of a product's first size or of its cheapest | The specifications marked as filterable in Phase 4; the first size, which is the price the card shows | Before real products are published |
| D23 | Who approves and suspends a supplier | Administrators only, with a reason that goes into the audit log; inventory staff keep the record and what it supplies ([ADR 0019](adr/0019-stock-suppliers-and-delivery-as-built.md)) | Before real suppliers are entered |
| D24 | Whether a size the store keeps no stock record of can be ordered | The owner did not decide before Phase 7, so the cautious answer was built: no. Such a size is still "On sale" on its page, which says that the store keeps no stock record of it and that it cannot be ordered yet; it cannot be put in a cart. Either every size on sale gets a stock record before launch, or sizes without one are to be sold without a hold (made to order), which would be a change to `holdableOf` and the order's hold, and a new decision record ([ADR 0020](adr/0020-cart-checkout-and-orders-as-built.md)) | Before real products are sold |
| D25 | How long an order waits for payment, how long a visitor's cart is kept, and whether a buyer may have more than one order waiting | 15 minutes (`STOCK_RESERVATION_TTL_SECONDS`), 30 days (`CART_GUEST_DAYS`), and one order at a time. The first two are settings; the third is a rule of the code ([ADR 0020](adr/0020-cart-checkout-and-orders-as-built.md)) | Phase 8, with the payment provider's own time limits |
| D26 | The terms of sale and the returns policy a buyer accepts when placing an order | The drafts under `/policy`, each marked as a draft. The order records when they were accepted, not which wording | Before live orders |
| D27 | Until when a paid order can be cancelled, and what is refunded | The buyer until packing begins; staff, with a reason, until the order is handed to the carrier; always the whole amount. There is no partial cancellation ([ADR 0021](adr/0021-payments-and-order-lifecycle-as-built.md)) | Before live orders |
| D28 | What happens to a payment that could not be used (another amount, or received after the order was closed) | It never confirms an order. It waits under "Needs attention" until order staff refund it with a reason; nothing refunds it automatically and nothing yet reminds staff | Before live orders |
| D29 | When stock leaves the warehouse count, and whether returned goods go back into it | At dispatch, not at payment: a paid order's packs stay "held" until it is sent. Returned goods are put back by a person, with a stock adjustment | Before live orders |

## 9. Implementation backlog

Each phase ends at its gate and waits for an explicit request to continue.

| Phase | Work, in order | Requirements | Gate evidence |
|---|---|---|---|
| 1 Foundation | Workspace and pins; Docker Compose (PostgreSQL); env validation; Prisma baseline; error format; logging; health and readiness; OpenAPI; outbox table and worker; contracts package; web shell with live health call; rendering spike for ADR 0002; CI | NFR-03, NFR-06 | Clean install, build, migrate, tests, CI file |
| 2 Design | Tokens; base components; header, footer, mobile nav; home; category grid; segment pages; stub routes; SEO scaffolding; axe tests. Added while building: a small demo catalogue served by the API and a plain search over it, both interim (ADR 0014) | FR-01, FR-02 (entry point), NFR-01 | Screenshots at 360, 768, 1024, 1440; keyboard walk |
| 3 Accounts | Local mail catcher (moved here from Phase 1: nothing sends mail before this); users, sessions, tokens; register, verify, login, logout, recovery; profile; addresses; roles and guards; business profile and approval; TOTP flag; audit events. Built, with the staff screens for business review, staff roles and the audit log. Left for later while building: document upload for a business (needs private file storage; with the first uploads in Phase 4 or with quotes in Phase 9), self-service invitation of buyers (staff add them for now), company addresses (with checkout, Phase 7), changing an email address, and a QR code for two-step sign-in ([ADR 0016](adr/0016-authentication-as-built.md)) | FR-07, FR-16, NFR-03, NFR-04 | Cross-account and direct-URL tests |
| 4 Catalogue (built) | Categories and attribute schemas; brands; products, media, variants; seller seed; offers and tiers; publication workflow; admin screens; CSV import with preview; demo seed. Not in this phase: stock labels (Phase 6), filters and search proper (Phase 5), showing business prices (Phase 9) | FR-01 to FR-04, FR-21 | Drafts never public; import rejects bad rows |
| 5 Discovery (built) | Search (full-text; spelling tolerance by edit distance in place of trigrams, ADR 0018); synonyms; autocomplete; filters from attribute schemas; order and pages of a list; product detail; variant selection; related products; the delivery check against a list of PIN codes. Not in this phase: stock and the screens for PIN codes (Phase 6), the cart (Phase 7), a screen for synonyms (not built in any phase) | FR-01 to FR-04, FR-06 | Variant switch test; no-result state |
| 6 Stock (built) | Suppliers; warehouses; inventory; movements; reservations with expiry; PIN codes and delivery rules; admin inventory. Built with a worker that releases expired holds and checks every record against its history, availability in words on the product page, and delivery methods and charges in the delivery check. Not in this phase: anything that takes an order, so nothing yet holds stock outside the tests (Phase 7); availability on cards and as a filter (Phase 7); an order split over warehouses | FR-06, FR-12, FR-21 | Concurrent reservation test cannot oversell |
| 7 Checkout (built) | Guest and user carts; merge; server pricing engine; checkout validation; idempotent pending order with reservation; reconfirmation on change. Built with the page of a placed order, its cancellation by the buyer, its lapse when the payment window ends (in the worker and on reading), the order's status history, and a delivery charge for a whole cart. Not in this phase: paying, order emails and the account's order pages (Phase 8); tax (D6); business prices and company addresses (Phase 9); availability on cards and as a filter (not needed by the cart; with the remaining catalogue work) | FR-05, FR-06, FR-09 | Price change, stock change, double submit tests |
| 8 Payments (built) | Provider adapter and simulator; webhooks; reconciliation; order lifecycle; shipments; invoices; notifications; returns and refunds. Built with the simulator's own page, a signed webhook that files each message once, the comparison of amount and currency, payments that wait for staff, the steps of a paid order with the order desk's screens, cancellation with a full refund, an order summary that is not a tax invoice, six emails, and returns by line and pack. Not in this phase: a real provider's test mode (D5), tax and a tax invoice (D6), partial dispatch, a reminder for payments that wait for staff (not built; the dashboard of Phase 10 counts them), the dashboard (Phase 10), business orders and purchase-order references (Phase 9) | FR-10 to FR-15 | Successful, failed, expired, duplicate, delayed and mismatched payments; cancellation; refund bounds; stock kept and released; summary snapshot; buyer isolation |
| 9 B2B (built) | Business landing; quote request; staff queue; revisions; acceptance to order; business tiers; PO reference | FR-16 to FR-19 | Expired and stale acceptance blocked |
| 10 Admin (built; no stock import from a file and no configuration screen) | Remaining back-office screens; exports; audit viewer; dashboard; dispatch adapter | FR-21 to FR-23 | Role matrix tests on every admin endpoint |
| 11 P1 (built) | Wishlist; compare; purchase lists; reorder; brand pages; collections; SEO and performance | FR-08, FR-20 | No P0 regression; measured performance |
| 12 QA (done; the builder's own review, not an independent audit) | Full suite; security review; load test; accessibility; backup restore | NFR-01 to NFR-06 | Evidence for every P0 row |
| 13 Handover (done; nothing deployed, no staging server exists) | Staging config; runbooks; guides; release notes | All | Fresh setup from docs |
| 14 Future (reviewed; nothing built) | Marketplace and mobile review, documents only | F | Migration plan |
| 15 Landing page (asked for by the owner after Phase 14) | The approved cabinet story on the home page, its colours and typeface, the pinned header | FR-01, NFR-01, NFR-02 | `npm run check`, `npm run test:e2e`, the page measured before and after |

## 10. Build and test plan

| Level | Tool | What it covers | Runs |
|---|---|---|---|
| Static | ESLint, `tsc --noEmit`, Prettier check | All workspaces | Every commit, CI |
| Unit | Vitest | Pricing engine, state machines, validators, components | Every commit, CI |
| Integration | Vitest with a separate test PostgreSQL database | Repositories, transactions, guards, webhooks, concurrency | CI and before each gate |
| End to end | Playwright with axe | B2C, B2B and staff journeys at desktop and mobile sizes | Before each gate |
| Manual | Browser walkthrough with screenshots | Layout at 360, 768, 1024, 1440; keyboard; error, empty and loading states | Each UI phase |
| Load | To be chosen in Phase 12 | p95 under 500 ms for catalogue reads at agreed pilot load | Phase 12 |
| Recovery | `pg_dump` and restore drill | RPO 24 h, RTO 8 h (provisional) | Phases 12 and 13 |

The test database is a separate database with its own connection string, created and migrated by the test setup. Tests never run against the development database.

CI (`.github/workflows/ci.yml`) runs on every push: format check, lint, typecheck, migrations applied to an empty database, unit and integration tests, the production build, then the end-to-end tests against that build. The end-to-end tests joined in Phase 1, one phase earlier than first planned, because there was already a page to test. Since Phase 2 they run at phone (360 px) and desktop (1440 px) size, the layout and accessibility pass also runs at 768 and 1024 px, and CI also checks that the font licence file matches the installed font packages and that the share image is in place.

## 11. Marketplace migration boundaries

Built now so the later change is additive:

- `sellers` table with one seeded platform seller; `seller_id` on offers, order lines and shipments.
- Catalogue split into product, variant and offer. Price and stock live on the offer, never on the product.
- Inventory keyed by warehouse and offer.
- Suppliers are internal procurement records, separate from sellers.
- Order lines snapshot seller, variant and price.
- Versioned API under `/api/v1`, usable by a future mobile client.

Deliberately not built: seller registration, seller login or console, multiple visible offers per product, commissions, seller order groups, settlement ledger, payouts, disputes. A single-merchant order is never treated as a marketplace settlement. Phase 14 documents the migration; enabling it needs a separately approved project.

## 12. Risks

| Risk | Mitigation |
|---|---|
| Server rendering through React Router's Vite plugin is unproven in this repository | Spike in Phase 1; fallback is client-rendered pages plus build-time prerendering (ADR 0002) |
| Docker Desktop is not running locally | Must be started before Phase 1; nothing else is blocked |
| Tax and invoice rules are unknown | Tax stays off; documents are labelled as summaries, not tax invoices |
| Demo data mistaken for real | Persistent "demo" labelling in UI and seed data |
| Very recent major versions across the stack | Exact pins, lockfile, and official documentation checked before each phase |
