# Release notes: pilot build, Phases 0 to 15

For the owner, and for a developer who takes the project over. Written on 22 December 2026; Phase 15 added on 25 December.

A single-merchant hardware-supplies store for India, for home and business buyers: React and React Router, NestJS, PostgreSQL with Prisma. **It has not been launched or deployed, takes no real money, and user acceptance has not been performed.**

Start with [DEVELOPMENT.md](DEVELOPMENT.md) and `AGENTS.md`. Guides: [USER_GUIDE.md](USER_GUIDE.md), [ADMIN_GUIDE.md](ADMIN_GUIDE.md), [ERD.md](ERD.md), [ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md), [PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md).

## What each phase delivered

| Phase | Delivered |
|---|---|
| 0 Plan | Scope, conflicts and their resolutions, roles, backlog, traceability and first architecture decisions |
| 1 Foundation | Workspace, API, web server and worker, PostgreSQL migrations, settings checks, standard errors, outbox, health, CI workflow |
| 2 Storefront shell | Design tokens and components, header and navigation, home and category pages, search entry, accessibility tests |
| 3 Accounts | Registration, sign-in, recovery, two-step sign-in, addresses, staff roles, business applications, audit log |
| 4 Catalogue | Products, sizes, offers, prices, pictures with approval, CSV import, categories and specifications, publication rules |
| 5 Discovery | Search with synonyms and spelling tolerance, filters, ordering, the product page, PIN code check |
| 6 Stock and delivery | Warehouses, stock with holds and history, suppliers, PIN codes, delivery methods and charges |
| 7 Cart and checkout | Visitor and account carts, prices worked out on each read, orders placed once with a stock hold |
| 8 Payments and orders | Payment adapter with a simulator, signed messages, order lifecycle, refunds, returns, order summary, emails, order desk |
| 9 Business purchasing | Business prices, quotation requests, numbered revisions, acceptance into an order or a hand-over to staff |
| 10 Back office and dispatch | Dashboard, customers and support notes, reports as files, carrier adapter and tracking, delivery problems, staff role table |
| 11 Lists, browse, search | Wish list, purchase lists, order again, brand pages, collections, comparison, search ranking, structured data, sitemap |
| 12 Quality and security | A security probe, static checks, a load baseline and their findings ([qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md), [qa/PERFORMANCE_BASELINE.md](qa/PERFORMANCE_BASELINE.md)); page measurements ([PERFORMANCE.md](PERFORMANCE.md)) |
| 13 Operations | Container images, a production-like stack, backup, restore, deploy and rollback scripts, monitoring and runbooks, these handover documents ([ops/README.md](ops/README.md)). No server exists |
| 14 Readiness review | A review of what a marketplace or mobile apps would need. **Nothing of either is built or enabled** ([FUTURE_MARKETPLACE_AND_MOBILE.md](FUTURE_MARKETPLACE_AND_MOBILE.md), [MOBILE_API_INVENTORY.md](MOBILE_API_INVENTORY.md), [ADR 0025](adr/0025-marketplace-and-mobile-readiness-review.md)) |
| 15 Landing page | The home page rebuilt around a kitchen cabinet that assembles as the visitor scrolls, in peacock blue and orange, with the store's sample products in it. The header stays on screen there ([ADR 0026](adr/0026-landing-page-cabinet-story-as-built.md)) |

Decisions are recorded in [adr/](adr/README.md). None of them has been reviewed by the owner yet; the newest, those of Phases 9, 10, 11, 14 and 15, are 0022 to 0026. Of Phase 15 the owner has approved the look and the pinned header.

## Simulated or provisional

- **Payments** go through a simulator. No money moves; production refuses it.
- **Carriers:** staff type the carrier and reference, or a simulator that contacts nobody (refused in production).
- **Mail** goes to a local mail catcher. No mail provider is chosen.
- **Catalogue, stock, delivery charges, suppliers, collections and accounts** are samples marked "Demo".
- **Policies and quotation terms** are drafts the owner has not approved.
- **The store's name** is a placeholder. No tax is charged or shown.
- **Operations** were tried on one development machine only.

## Known limits

The full list of known issues is in [PROJECT_STATUS.md](PROJECT_STATUS.md). The main ones:

- Lists and search read at most 5,000 products and filter them in the API; long lists are cut there without a word.
- Product pictures are stored at the size uploaded, on the API's disk; there are no smaller versions.
- A refused refund of a return cannot be asked for again in the back office.
- Returned or undelivered goods are not put back into stock by themselves.
- Nobody is alerted: not for a payment that waits, a failed job or a stock mismatch.
- Payments are not compared with a provider's report.
- One seller, one shipment for each order, an order line from one warehouse; no part-dispatch or part-cancellation.
- An account cannot change its email address or be closed by its owner.
- No QR code or recovery codes for two-step sign-in.
- Request limits are counted in one process.
- Synonyms have no staff screen.
- Real products are not listed in the sitemap.
- Purchase lists are not shared within a business; an accepted quotation that cannot become an order has no further step in the system.
- Only Chromium has been used by the browser tests.
- The moving home page has not been tried on a real phone, in Safari or in Firefox. On a phone the words scroll under a small cabinet, and held sideways it does not move.

## Checks

The final runs were made on 23 and 24 December 2026 on one development machine (Windows 11, Node 26.14.0, Docker Desktop). The full account is in [PROJECT_STATUS.md](PROJECT_STATUS.md).
They were made before Phase 15, whose own runs are in that file's section on Phase 15.

| Check | Result |
|---|---|
| `npm run check` | Passed on the final code on 24 December 2026, in 538 seconds, on a test database emptied just before: formatting, generated assets, lint, typecheck, 2,842 unit and integration tests and the production build. It passed three times as a whole on 23 and 24 December (559, 533 and 538 seconds); the first attempt of 23 December failed in one test (see "Browser runs that failed") |
| `npm run test:e2e` | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`), on 24 December 2026, on a test database emptied just before: 1,465 tests, 1,415 passed, 50 skipped by design (tests written for one width only), none failed, 45.4 minutes. Nine set-ups: desktop and phone width, the two middle widths for the layout pass, the API switched off at two widths, indexing switched on, and a second API where staff type the carrier by hand, at two widths. At the end of Phase 8 there were 1,014 tests. |
| Security probe, route and SQL inventories, bundle scan | 41 checks passed, none failed, 1 could not be made; 200 routes, each with an access rule; no SQL built from a string; nothing of the server in the browser bundle. The builder's own review, not an independent audit |
| Load on the catalogue API | p95 of about 30 ms with 25 visitors at once on the sample catalogue. Not held with 10,000 generated products (Phase 8 build) |
| Images, the production-like stack, smoke test, rollback, backup and restore | All passed locally. Nothing is deployed |
| A fresh copy on Windows with `npm ci` | Not made in the last session; the image build from a clean context stands in for it |
| CI on GitHub | Never run: nothing is pushed |
