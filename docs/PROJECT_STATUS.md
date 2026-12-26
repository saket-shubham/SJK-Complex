# Project Status

Last updated: 24 December 2026, end of Phases 9 to 14. Every phase of the plan has been worked and has its gate result below. Phase 15, the new home page, was added on 25 December 2026, and after it the one-row phone header, the store's own products, their stand-in pictures and the corrections of the phone layout. All of it is committed and pushed to GitHub, on `main`, at the owner's request (26 December 2026). Nothing is deployed.

## Phase summary

| Phase | Title | Status |
|---|---|---|
| 0 | Discovery, scope, plan and traceability | Complete, awaiting owner review |
| 1 | Repository, environment and backend foundation | Complete. Gate passed. CI is written but has not run on GitHub yet (nothing is pushed) |
| 2 | Design system and storefront shell | Complete. Gate passed. The look itself awaits the owner's review |
| 3 | Authentication, roles and business accounts | Complete. Gate passed. Staff two-step sign-in is built but must be made compulsory when a real site is set up |
| 4 | Catalogue and back-office product management | Complete. Gate passed, with one condition: the browser tests passed with two browsers at a time, not four, on a machine slowed by a newly installed antivirus |
| 5 | Search, listing and product detail | Complete. Gate passed, with the same condition as Phase 4: the browser tests ran with two browsers at a time |
| 6 | Supplier, stock and delivery | Complete. Gate passed, with the same condition as Phases 4 and 5: the browser tests ran with two browsers at a time |
| 7 | Cart and checkout | Complete. Gate passed, with the same condition as Phases 4 to 6: the browser tests ran with two browsers at a time. Built at the defaults of two open decisions (D24, D6). Nothing can be paid for until Phase 8 |
| 8 | Sandbox payments, orders and invoices | Complete. Gate passed, with the same condition as Phases 4 to 7: the browser tests ran with two browsers at a time. Every payment is simulated: the only provider is a simulator that moves no money, and a real one waits for the owner (D5). Built at the defaults of four open decisions (D5, D6, D8, D9); three new ones came out of it (D27 to D29) |
| 9 | B2B purchasing and quotations | Complete. Gate passed, with the same condition as Phases 4 to 8: the browser tests ran with two browsers at a time. Built at the defaults of three open decisions (D30, D31, D6): the terms on a quotation are a draft that nobody has approved. No credit and no payment terms; payment stays simulated |
| 10 | Admin, support and fulfilment | Complete. Gate passed, with the same condition. Two things the prompt names are not built: a stock import from a file and a configuration screen (known issue 104). A carrier is typed by hand or simulated; no real carrier is connected |
| 11 | P1 enhancements, SEO and performance | Complete. Gate passed, with the same condition. Pictures are not resized (that needs a package the owner must approve), and one measured figure is above its mark: the layout shift of a product page at phone width on a slow connection (known issue 93). Image search and AI features are not built |
| 12 | System QA, security and reliability | Complete, as the builder's own review. Gate passed, with what is listed: three non-functional requirements are met only in part (NFR-04 retention and deletion, NFR-05 scheduled backups, NFR-06 metrics and alerts), and the response-time target held with the sample catalogue but not with 10,000 generated products. **Not an independent security audit, and no compliance is claimed** |
| 13 | Staging, deployment readiness and handover | Complete, for the local path the prompt allows: **no server exists and nothing is deployed.** Gate passed with one condition: a fresh copy with `npm ci` on Windows could not be made in the last session, and the image build from a clean context stands in for it. User acceptance and production approval are the owner's and are open |
| 14 | Marketplace and mobile readiness review | Complete. A review only: nothing of a marketplace or an app was built. ADR 0025 is proposed and waits for the owner |
| 15 | Landing page: the cabinet story | Built. **Gate passed on 25 December 2026**, in the second full browser run (known issue 126). The owner approved the look and asked for the header to stay on the screen of the home page (25 December 2026) |

## Phase 15

The new home page: a kitchen cabinet that assembles as the visitor scrolls. Asked for by the owner after Phase 14; it is not in the master prompt.

### Goal and scope

Build the design the owner approved on 24 December 2026 ([docs/design/landing](design/landing/README.md)) into the web app, on the home page only, with the store's own products and within the rules of the site. The decision is [ADR 0026](adr/0026-landing-page-cabinet-story-as-built.md). Requirements touched: FR-01, NFR-01, NFR-02. No API route, contract, migration or seed was changed.

**The owner's decisions.** 24 December: the design. 25 December, after pictures of the still page: the look is approved, and the header stays on the screen of the home page.

### Checklist

| Asked for | Where it is | Note |
|---|---|---|
| The cabinet, moved by the scroll | `apps/web/app/components/landing/`, `scripts/make-landing-scene.mjs` | |
| Peacock colours and Archivo | `app.css`, `site/palette.ts`, `styles/fonts.css` | Home page only |
| The store's products in the story | `site/landing-story.ts`, `lib/landing.ts`, `lib/landing.server.ts` | Samples say "Demo" |
| The shopping sections redrawn | `shop-sections.tsx` and its parts | |
| The header stays on screen | `store-header.tsx`, `app.css` | The band only; not in a window under 480 px high |
| Less motion, no scripts, no API | `story-mode.ts`, `no-script.css`, `routes/home.tsx` | |
| A list of what is worse on a phone | Known issues 118 to 122 | Given to the owner in plain words as well |

### What exists now

The page and its states are described in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 20.

### Checks that ran

While building, not as a gate; reported by the agents that built the parts:

| Check | Result |
|---|---|
| Baseline of the old home page, 24 December 2026 | [PERFORMANCE.md](PERFORMANCE.md) section 10 |
| Unit tests of `components/landing` | 15 files, 412 tests passed |
| Unit tests of `components/layout` | 2 files, 40 tests passed |
| The moving page on the production build, looked at in Chromium with a script | At 1440 x 900, 360 x 740 and 1366 x 625: every chapter came to rest where it should, no label cut off, no error on the page, no sideways scroll. After the last change of the stylesheet only 360 x 740 was looked at again |

### Checks that did not run

- A real phone, Safari and Firefox (known issue 118), and speed on a slow phone (119).
- The designer's check of the drawing order of the parts was not carried over, and the contrast of the words over the moving picture was worked out, not measured (124).
- A screen reader.

### Gate result

| Clause | What is meant to prove it | Result |
|---|---|---|
| Format, generated files, lint, types, unit and integration tests, build | `npm run check` | Pass, 25 December 2026, 12:13 to 12:25 IST: 407 tests of the contracts, 1,234 of the API and 1,728 of the web app, none failed; format, generated files, lint, types and the production build |
| Browser tests, with layout and accessibility at four widths | `npm run test:e2e -- --workers=2` | Pass, 25 December 2026, 14:14 to 15:29 IST, on an emptied test database: 1,521 tests, 1,468 passed, 53 skipped, none failed. The first run did not pass: 12:25 to 13:46 IST, on an emptied test database: 1,521 tests, 1,467 passed, 53 skipped, 1 failed. The failure: `e2e/cart.spec.ts` ("is filled by a visitor, comes with them through sign-in, and becomes an order"), at 1440, waited 5 seconds for the checkout after signing in; the two requests took 3.2 and 1.9 seconds (known issue 126). Every test of the new home page passed |
| The new page measured against the old one | [PERFORMANCE.md](PERFORMANCE.md) section 10 | Pass, 25 December 2026: within the size budget. The largest text appears about 0.2 to 0.3 seconds later than on the old page, which is explained there |

After the first run the failed test was run again on the same build. Beside a second browser it passed 5 times of 6 and failed once at the same step; by itself it passed 4 times of 4, and signing in took 0.2 to 0.6 seconds instead of 3 to 4. The computer has two cores and was also running the containers of other projects, one of them restarting again and again.

Before the second full run the browser tests were given 10 seconds instead of 5 to wait for a page (`playwright.config.ts`), and the owner stopped the containers of the other projects. `npm run check` was not run again after that one change; format, lint and types were checked for it.

Phase 15 gate: **passed on 25 December 2026.**

### Mocked, sandbox-only or provisional

The products and prices in the story are the demo catalogue's and say "Demo". A store without those products shows the chapters' words alone.

### Differences from the plan

- The words of a chapter slide in and out instead of fading in one place.
- The parts float for 4.5 seconds at the start, not 8.
- The store's own header is kept, in the new colours, instead of the design's slim one.
- On a phone the bar had number marks and no Back and Next. It has had both buttons since 26 December (see "the phone layout put right" below).
- Not built: scroll snapping, the cabinet as an example on `/design-system`, and scripts that measure the story's frames and its drawing order.

### Files

New: `apps/web/app/components/landing/`, `lib/landing.ts`, `lib/landing.server.ts`, `site/landing-story.ts`, `site/palette.ts` (all under `apps/web/app`), `scripts/make-landing-scene.mjs`, `scripts/qa/measure-font-fallback.mjs`, `e2e/landing.spec.ts`, `e2e/story.ts`, `docs/design/landing/`, `docs/adr/0026-landing-page-cabinet-story-as-built.md`, `docs/perf/phase15-before.json`, `docs/perf/phase15-before-slow4g.json`. Removed: `components/catalogue/hinge-drawing.tsx`. New development dependency: `@fontsource-variable/archivo` 5.3.1.

### Changes outside the repository

Playwright's Firefox and WebKit were downloaded to this machine, with the owner's permission. No gate uses them.

## After Phase 15: the phone header in one row, and the store's own products

Two requests of the owner on 25 December 2026, after the gate of Phase 15. Neither is a phase of the plan.

### What exists now

- **The header on a phone is one row** (decision D47): menu, name, search box, account and cart. While the search box is in use the name, the account and the cart fold away and the box takes the row. `--kps-head` is 3.75 rem on a phone.
- **The store's own products** ([ADR 0027](adr/0027-store-catalogue-beside-the-samples.md)): 117 products in nine categories, one of them new ("Plywood and boards"), and the brands CenturyPly and CenturyDoors. Every size is `quote_only`: no price, no stock figure, no standard and no warranty is stated, because the owner has given none. The list is in `apps/api/src/modules/catalogue/store-catalogue.ts`; `npm run db:store-catalogue` puts it into a database, unpublishes the sample products and hides the sample collections, with an audit event for each. The tests keep standing on the samples.
- The home page names the store's own product at each place of the story and falls back to the sample one. A sentence about samples is shown only when a product on the page is one.

### Checks that ran

| Check | Result |
|---|---|
| `npm run check`, 25 December 2026, on an emptied test database | Passed: contracts 407, API 1355, web 1730 tests, and the production build. A run before it failed on two API tests: the new set-up file imported the generated database client (now through `platform/database`), and a test of `browse.int-spec.ts` ordered two random names letter by letter where the store reads numbers as numbers (the test was wrong, and is corrected) |
| `npm run test:e2e -- --workers=2`, the whole suite, on an emptied test database | 1467 passed, 53 skipped, 1 failed: "search suggestions: list categories and products while typing" at phone width. The folded account and cart links still counted towards the width of the page, which could be pushed 51 px sideways while the search box was in use. Corrected in `store-header.tsx` (the folded boxes are positioned, so that they clip what is inside them) |
| The same, after the correction: `e2e/discovery.spec.ts` and `e2e/navigation.spec.ts`, every project | Passed: 119 passed, 11 skipped, 0 failed, with the failed test among them at desktop and phone width. The unit tests of the header (41) and lint of the file passed as well |
| The set-up command | Run twice on a database of its own (`hardware_perf_test`): 117 added, 40 samples withdrawn, 3 collections hidden; the second run changed nothing. Run on the development database on 25 December 2026, and read back: 117 published products of the store, 40 unpublished samples |

### Checks that did not run

- The whole browser suite was not run again after the correction of the header; the two files that use the header's search box were.
- The set-up command has no automated test. Its list has (`store-catalogue.spec.ts`).
- The pages with the store's own products were opened at 1440, 1024 and 360 px before four small corrections of the look (the category strip, the filter boxes, the product page's words for "on quotation"); they were not looked at again in pictures afterwards.
- No real phone, no iPhone, no Safari.

### Provisional

- The products are common ones of the trade, chosen without the owner's stock list. Materials, sizes and packs are usual ones and **must be checked by the owner** before the store is shown to buyers (decision D49).
- No product has a price. A price and a stock record are added by staff in the back office; until then a product can only be asked for by quotation.
- The pictures are the category drawings. No photograph and no text was taken from another shop.

## After Phase 15: stand-in pictures of the products

A request of the owner on 26 December 2026: pictures from centuryply.com and moglix.com for now, the owner's own later. Not a phase of the plan.

### What exists now

- **Cards and product pages show a picture where the product has one** ([ADR 0028](adr/0028-stand-in-pictures.md)). The new kind of picture "Sample from another site, without permission" is taken, sent and served only where demo data is allowed, is marked "Sample picture", and gives way to the product's own pictures by itself.
- **106 of the 117 products show a stand-in** in the development database, put in through the store's own upload and approval with the catalogue staff's demo account. The files are in the media folder, which Git ignores. Eleven had none, because neither site had a fitting picture (eight of them have one since, see the next section): the minifix connector, the waste bin for a cabinet, felt pads, uPVC pipe, flexible plywood, blockboard, plain MDF, edge band, slotted angle, the slotted wall channel and its bracket.
- **The API no longer restarts just after `npm run dev` starts** (it was known issue 10), and `npm run site` runs the built site without watching files.

### Checks that ran

| Check | Result |
|---|---|
| `npm run check`, on an emptied test database | Passed on 26 December 2026: format, generated assets, lint, types, 408 contract tests, 1,356 API tests, 1,735 web tests, production build |
| `npm run test:e2e -- --workers=2`, the whole suite, on an emptied test database | Passed on 26 December 2026: 1,523 tests, 1,470 passed, 53 skipped (tests written for one width only), none failed, 1.6 hours |
| Putting the pictures in | 106 added, none failed. Read back through the public API for one category |
| `npm run site` against the development database, looked at in Chromium | 26 December 2026: started and answered. The home page, the nine categories (first page of each) and one product page at 1440 px, and the home page, one category and that product page at 360 px: every picture loaded, no error box, no script error |

### Checks that did not run

- The command that put the pictures in is not part of the repository and has no test. The upload and the approval it went through have.
- No real phone, no iPhone, no Safari.

### Provisional

- **The pictures belong to the makers and the shops, and nobody has given permission.** They must be replaced before the store is opened (decision D50). Staging and production refuse them.
- A stand-in may show another maker, finish or size than the one the store sells.

## After Phase 15: the phone layout put right, and more pictures

A request of the owner on 26 December 2026: fix the remaining problems of the home page on a phone, and find pictures for the last eleven products. Not a phase of the plan.

### What exists now

- **The bar of the story has Back and Next on a phone**, with the name of the chapter between them. It is lower than before.
- **The parts have names on a phone in every chapter but the opening.** In the last chapter the six kinds of fitting are named, and a choice of room strikes out those that do not matter for it.
- **Less empty room between two chapters**, and buttons that keep to one row on a phone 320 px wide.
- **Firefox shows the handles of the drawers.** It hid them before ([ADR 0026](adr/0026-landing-page-cabinet-story-as-built.md), amendment).
- **114 of the 117 products show a picture** in the development database. The eight new ones are from Wikimedia Commons, under open licences, and are marked "Sample picture" like the others ([ADR 0028](adr/0028-stand-in-pictures.md), point 9). Flexible plywood, the PVC edge band tape and the waste bin for a cabinet keep their drawing: no source had a picture of the right thing.
- The layout of a wide screen is as it was.

### Checks that ran

| Check | Result |
|---|---|
| Looking at every chapter, 26 December 2026 | Chromium at 320, 360, 412, 768 and 1366 px wide, Firefox at 360 px |
| `npm run check`, on an emptied test database | Passed on 26 December 2026: 408 contract tests, 1,356 API tests, 1,736 web tests, production build |
| `npm run test:e2e -- --workers=2`, the whole suite, on an emptied test database | 26 December 2026, 1.5 hours: 1,523 tests, 1,469 passed, 53 skipped (tests written for one width only), **one failed**: the staff list of shipments in `e2e/backoffice.spec.ts`. The browser reported `ERR_NETWORK_CHANGED` for two files of the page: the network of the computer changed at that moment |
| `e2e/backoffice.spec.ts` again, on an emptied test database | Passed: 64 tests. The whole suite was not run a second time |
| `npm run site`, the home page at 360 px in Chromium | Every chapter shown, no script error |

### Checks that did not run

- No real phone, no iPhone, no Safari.
- The command that put the pictures in is not part of the repository and has no test. The upload and the approval it went through have.

## After Phase 15: the plywood header and the colours of the store

A request of the owner on 26 December 2026: the header looked like a copy of Amazon. The owner chose the first of three drawings. Not a phase of the plan. Pushed to GitHub on 27 December 2026 at the owner's word.

### What exists now

- **The header of every store page is a sheet of plywood on the wall** ([ADR 0029](adr/0029-the-plywood-header.md)). The long search box and the row of category links are gone.
- **"Products" opens the categories with their drawings**, "Shop by need" the three kinds of buyer and the collections. The search is a short field, on a phone a magnifier, that opens into a panel.
- All of it works without scripts and with the keyboard.
- **Every page of the store has the home page's peacock blue, orange and typeface**, asked for by the owner on the same day ([ADR 0030](adr/0030-peacock-palette-for-the-store.md)). The back office keeps the navy and the amber. The favicon and the share picture follow the store.
- **A fault of the job queue is put right.** `OutboxWorker.claim` could take more jobs than one batch, when PostgreSQL chose to run the inner selection more than once. The batch is now picked once (`WITH picked AS MATERIALIZED`), and `outbox.int-spec.ts` holds it.

### Checks that ran

| Check | Result |
|---|---|
| Looking at the pages in Chromium, 26 December 2026 | The header at 320, 360, 768, 1024 and 1366 px; the store's pages in the new colours at 360 and 1366 or 1440 px |
| `npm run check` | Passed on 26 December 2026: 408 contract tests, 1,357 API tests, 1,739 web tests, production build. After it the label of the search box was changed (next row); the production build, lint and the web tests passed again, the rest of `check` was not repeated |
| `npm run test:e2e -- --workers=2`, the whole suite, on an emptied test database | 26 December 2026, 1.9 hours: 1,076 passed, 52 skipped (tests written for one width only), **395 failed**. 391 had one cause: the label of the header's search box, hidden until the box is in use, was hidden in a way the layout test takes for cut-off text. It now uses `sr-only`. Three tests still expected the old colours and typefaces and were rewritten. One met a single 502 (known issue 127) |
| Every file with a failure, and the files about the header (`layout`, `foundation`, `seo`, `landing`, `navigation`, `search`, `no-script`, `discovery`, `api-down`, `design-system`), at every width | Passed after the correction: 1,010 passed, 40 skipped, 57 minutes. The whole suite was not run a second time |

### Checks that did not run

- No real phone, no iPhone, no Safari.

## Phase 14

A review only. Nothing of a marketplace or of a mobile app was built or switched on.

### Goal and scope

The goal in the prompt: "Review, not enable, the multi-vendor and mobile extension plan. Confirm seller_id and variant/offer separation, seller-aware inventory, order snapshots, shipment grouping, versioned API and compatible authentication. Propose migration plan for future seller onboarding/moderation, seller-scoped portal/permissions, multiple offers per product, commissions, seller order groups, settlement ledger and refunds/disputes; define tenant isolation, reconciliation and test requirements. Create mobile API route/feature inventory for Flutter or React Native."

No requirement id of the SRS belongs to this phase. The decision is [ADR 0025](adr/0025-marketplace-and-mobile-readiness-review.md), status **"Proposed; owner review pending"**: the launch stays single-merchant, and a marketplace or an app is a separate project.

### Checklist

| Asked for | Where it is | Note |
|---|---|---|
| Confirm `seller_id`, variant and offer separation, seller-aware stock, order snapshots, shipment grouping, versioned API, sign-in | [FUTURE_MARKETPLACE_AND_MOBILE.md](FUTURE_MARKETPLACE_AND_MOBILE.md) section 1 | By reading the code. Parts of Phases 9 to 11 were read from their contracts, as they were still being built |
| Plan for seller onboarding, portal, offers, order groups, commission, settlement, disputes | The same, section 2 | A plan. Nothing built |
| Tenant isolation, reconciliation and tests | The same, sections 2 and 3 | A plan |
| Mobile route and feature inventory | [MOBILE_API_INVENTORY.md](MOBILE_API_INVENTORY.md), and section 4 of the review | The routes of Phase 10 are marked "from its contract" in the inventory |

### What exists now

Two documents and one ADR. No code, no migration, no route and no setting was changed by this phase.

### Checks that ran

| Check | Result |
|---|---|
| The review read against the code | Section 1 of the review was written by reading the schema, the migrations and the modules. Parts of Phases 9 to 11 were read from their contracts while they were still being built |
| The route inventory, made again from the finished code | On 23 December 2026 `docs/MOBILE_API_INVENTORY.md` was generated again from the routes of the final build: 200 routes, 87 for buyers and the system, 113 for staff, none planned |
| The single-merchant rules | The tests that keep them ran in the final `npm run check` and browser run and passed: the database refuses the role `seller` and a second seller (`test/staff.int-spec.ts`), no seller address is in the route table (`site/route-table.spec.ts`), and the store shows none (`e2e/foundation.spec.ts`) |
| Links and file paths of the three documents | Run on 24 December 2026, after these documents were written. Links: 499 links and 811 written file paths in the Markdown files lead to something that exists, with the exceptions known before (the media folder of the development server, which Git ignores, and a helper file that ADR 0024 names as not written). Credentials: 818 committable text files were searched; the hits are in the same 19 files that the security review read one by one (the placeholders of the example settings files, the throwaway password of the CI file, and made-up values in tests), and the browser bundle of the final build (185 files, 1,591 kB) holds no setting of the server. Line endings: none of the 820 committable files has Windows line endings |

### Checks that did not run

No test can be run for a plan, and none was written. After Phases 9 to 11 were finished, only the route inventory was made again; the review's remarks on those three phases were not read again line by line against the finished code.

Also: no test was run for the review. Its points on law, tax and app stores come from general knowledge, and the document says so; no adviser has seen them.

### Gate result

| Clause of the gate | What is meant to prove it | Result |
|---|---|---|
| Documented migration impact | [FUTURE_MARKETPLACE_AND_MOBILE.md](FUTURE_MARKETPLACE_AND_MOBILE.md) sections 1 and 2 | Pass: written, for each of the seven areas the prompt names |
| Backward compatibility | The same, section 4.4, and ADR 0025 | Pass: written. It is an assessment by reading, not a test |
| Approval dependencies | The same, section 3 | Pass: listed, each with who must decide |
| Launch remains single-merchant | The database constraints on `seller` and the second seller (`test/staff.int-spec.ts`), `site/route-table.spec.ts`, `e2e/foundation.spec.ts` | Pass: the named tests passed in the final runs |
| No speculative or fake marketplace functionality | No file of `apps` or `packages` was changed by this phase | Pass: the phase added documents only; `seller` stays a reserved role that the database refuses |

Phase 14 gate: **passed**, as a review. ADR 0025 stays "Proposed" until the owner has read it. Nothing in the two documents is to be built without a new request, and the high finding of the review (payments are never compared with a provider's report, known issue 107) matters for the single-merchant launch as well.

### Mocked, sandbox-only or provisional

Everything in the two documents is a proposal for a later project that has not been asked for.

### Differences from the plan

The review found that ADR 0010's promise that later marketplace work is "additive" holds only partly: stock is held by product code and not by offer, and an order has one shipment, one delivery choice and one state ([ADR 0025](adr/0025-marketplace-and-mobile-readiness-review.md)). Its eighteen findings are listed in known issues by one row that points to the review.

### Files

New: `docs/FUTURE_MARKETPLACE_AND_MOBILE.md`, `docs/MOBILE_API_INVENTORY.md`, `docs/adr/0025-marketplace-and-mobile-readiness-review.md`, and one row in `docs/adr/README.md`.

### Changes outside the repository

None.

## Phase 13

Preparation only. **No server exists and nothing is deployed.**

### Goal and scope

The goal in the prompt: "Prepare staging deployment with environment-separated config, HTTPS, approved test domain, reviewed migrations, reproducible builds, object storage, provider sandbox, CI deployment checks, monitoring, alerting, backup/restore, rollback plan and operational runbook", and write the handover documents. "If staging credentials are unavailable, give verified local build plus staging runbook; do not claim deployment."

No staging credentials, server or domain exist, so the local path was taken. Requirements touched: NFR-03 (images and HTTPS in front of the local stack), NFR-05 (backup and restore), NFR-06 (health check).

### Checklist

| Asked for | Where it is | Note |
|---|---|---|
| Separated settings | `deploy/production-like.env.example`, `scripts/ops/make-env.mjs` | `stack.mjs` refuses `APP_ENV=production` |
| HTTPS | `deploy/Caddyfile`, `deploy/compose.production-like.yml` | Caddy's own certificate on `127.0.0.1:8443` |
| Approved test domain | Not built | The owner has not named one |
| Migrations | The `migrate` image and job | See [ops/DEPLOY_AND_ROLLBACK.md](ops/DEPLOY_AND_ROLLBACK.md) |
| Reproducible builds | `deploy/Dockerfile`, `scripts/ops/build-images.mjs`, `.dockerignore` | The base image is pinned by tag, not by digest |
| Object storage | Not built | Pictures stay on the API's disk (decision D11, known issue 26) |
| Provider sandbox | Not built | No payment provider is chosen (D5) |
| CI deployment checks | Job `images` in `.github/workflows/ci.yml` | Written, never run: nothing is pushed |
| Monitoring and alerting | `scripts/ops/healthcheck.mjs`, [ops/MONITORING.md](ops/MONITORING.md) | A check that nothing runs yet. No alert, no metrics |
| Backup and restore | `scripts/ops/backup.mjs`, `restore.mjs`, `verify-restore.mjs` | [ops/BACKUP_AND_RESTORE.md](ops/BACKUP_AND_RESTORE.md) |
| Rollback | `scripts/ops/rollback-drill.mjs` | [ops/DEPLOY_AND_ROLLBACK.md](ops/DEPLOY_AND_ROLLBACK.md) |
| Runbooks | [ops/RUNBOOK.md](ops/RUNBOOK.md), [ops/STAGING_RUNBOOK.md](ops/STAGING_RUNBOOK.md) | Some SQL statements in the runbook are marked "not tried" |
| Handover documents | [USER_GUIDE.md](USER_GUIDE.md), [ADMIN_GUIDE.md](ADMIN_GUIDE.md), [ERD.md](ERD.md), [RELEASE_NOTES.md](RELEASE_NOTES.md), [ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md), [PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md) | Checked against the code, not watched running |
| User acceptance | Not performed | It is the owner's, with the acceptance checklist |

### What exists now

Two container images built from one Dockerfile, a production-like stack that runs on the development machine, scripts for backup, restore, health check, smoke test and rollback, a staging runbook, an operations runbook and six handover documents. [ops/README.md](ops/README.md) has a table of what was tried on this machine and what is only written down.

### Checks that ran

All on 23 December 2026 between 00:42 and 00:50, on this development machine, on the code of Phases 9 to 11 as it stood after the code review. The figures are in [ops/PRODUCTION_LIKE_RUN.md](ops/PRODUCTION_LIKE_RUN.md) section 4.3. The small fixes made after 00:42 (the import's exception from the check for the NUL character, a column width of the comparison page, the last page corrections that the Phase 10 browser tests led to, and test files) were not in those images; the final `npm run check` built that code in production mode, and the browser tests ran against that build.

| Check | Result |
|---|---|
| `make-env.mjs`, `build-images.mjs` | A settings file with fresh secrets; both images built in 185 seconds from the build context that `.dockerignore` leaves, with `npm ci` and the production build inside the image. Application image 944 MB, migration image 1.52 GB |
| The stack from empty volumes (`stack.mjs up`) | Up in 50 seconds behind HTTPS on `127.0.0.1:8443`; the migration job applied all 12 migrations to an empty database; the seed ran |
| `smoke.mjs` against the stack | 12 passed, 1 skipped, none failed |
| `rollback-drill.mjs` | Passed: 13 checks, the site down for 48.7 seconds, the whole drill 100.4 seconds |
| `healthcheck.mjs` | Answered healthy |
| `backup.mjs`, `restore.mjs`, `verify-restore.mjs` | A backup of the development database (58 tables, 760 rows, 12 migrations, 3 test pictures) in 4.9 seconds; restored into a database of its own in 8.6 seconds; every check of the comparison held (17.6 seconds) |
| Clean-up | The stack was taken down with its volumes; the settings file, both images and the restore database were removed |
| The documented commands on the working copy | Passed on the final code on 24 December 2026, in 538 seconds, on a test database emptied just before: formatting, generated assets, lint, typecheck, 2,842 unit and integration tests and the production build. It passed three times as a whole on 23 and 24 December (559, 533 and 538 seconds); the first attempt of 23 December failed in one test (see "Browser runs that failed") |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| A fresh copy on Windows: the committable files in an empty folder, `npm ci`, then both commands | Tried on 23 December and refused at `npm ci`: the session's sandbox does not allow the folder links that npm makes for the workspaces (`EPERM`, `apps/web` to `node_modules/@app/web`), in any folder. The sandbox was left on | "Fresh setup" is shown for the container path only: the image build runs `npm ci` and the build from a clean context on Linux. The Windows path was last walked at the end of Phase 3. A file that the working folder has and Git would not get would show only there, or in CI |
| A staging server | No server, domain or credentials exist | [ops/STAGING_RUNBOOK.md](ops/STAGING_RUNBOOK.md) is written and was never followed |
| The CI workflow, with its job `images` | Nothing of Phases 9 to 14 is committed, and nothing is pushed | Linux-only problems would show on the first run |

Also not done: nothing was run on a server; the CI job `images` has not run, because nothing is pushed; `compose.staging.yml` was only checked for its syntax; no public certificate, registry or vulnerability scan; no real mail provider; the backup tools outside Docker (`pg_dump` on the `PATH`) were not tried; the refusal of `CARRIER_PROVIDER=simulator` in production was not tried on the stack; user acceptance has not been performed.

The drills were first run on the Phase 8 build and on an unfinished snapshot of Phases 9 to 11 (22 December). They were repeated on the built store of Phases 9 to 11 on 23 December 2026; that repeat is what "Checks that ran" above records.

### Gate result

| Clause of the gate | What is meant to prove it | Result |
|---|---|---|
| Fresh setup works from documented commands | [DEVELOPMENT.md](DEVELOPMENT.md), [ops/PRODUCTION_LIKE_RUN.md](ops/PRODUCTION_LIKE_RUN.md): images built, stack up from empty volumes, seed, `smoke.mjs` | Pass for the container path (images from a clean context, stack from empty volumes, seed, smoke test). **Not shown for a fresh Windows checkout** in the last session: see "Checks that did not run" |
| Staging or local production-mode test evidence | `smoke.mjs` and `healthcheck.mjs` against the local stack | Pass, local only: smoke test 12 passed and 1 skipped; health check healthy; the browser suite ran against the production build. No staging exists |
| Backup restore and rollback checks completed | `verify-restore.mjs`, `rollback-drill.mjs` | Pass, on one development machine with sample data: restore verified in 17.6 seconds, rollback drill passed with 13 checks |
| User acceptance and production approval remain separate gates | [ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md), [PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md): neither is filled in | Pass: both documents are unfilled and wait for the owner; nothing was deployed and no real payment was switched on |

Phase 13 gate: **passed for the local path**, which the prompt allows where no staging credentials exist, with the condition on the fresh Windows checkout. **Nothing is deployed, and no claim of a deployment is made.** User acceptance ([ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md)) and production approval ([PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md)) are separate gates that only the owner, with the advisers the prompt names, can pass.

### Mocked, sandbox-only or provisional

- Every operations result is from one development machine (Windows 11, Docker Desktop).
- RPO 24 hours and RTO 8 hours are proposed targets and unproven: there is no schedule, no second place for backups and no server.
- The stack's HTTPS certificate is its own. Mail goes to a catcher inside the stack.

### Differences from the plan

No staging deployment: the groundwork and a runbook stand in its place, as the prompt allows. No object storage, provider sandbox, alerting or approved test domain. `stack.mjs` refuses production and has no flag to override it ([ops/README.md](ops/README.md)).

### Files

| Area | What Phase 13 added |
|---|---|
| Root and CI | `.dockerignore`; job `images` in `.github/workflows/ci.yml` |
| `deploy` | `Dockerfile`, `compose.production-like.yml`, `compose.staging.yml`, `Caddyfile`, `production-like.env.example`, `.gitignore` |
| `scripts/ops` | `backup.mjs`, `restore.mjs`, `verify-restore.mjs`, `smoke.mjs`, `healthcheck.mjs`, `build-images.mjs`, `make-env.mjs`, `stack.mjs`, `rollback-drill.mjs`, `lib/` |
| `docs` | `ops/` (seven documents), the six handover documents, section 13 of `DEVELOPMENT.md` |

No file under `apps` or `packages` was changed by this phase.

### Changes outside the repository

From the operations report: Docker images were built and removed again, the production-like stack was taken down with its volumes, the database `hardware_ops_restore_test` was created for the restore drill and dropped, and the file `deploy/production-like.env` was removed. The development database was read for a backup. The final runs of 23 December did the same again and left nothing behind. The private test databases that the agents and the measurements used (`hardware_p9_test`, `hardware_p10_test`, `hardware_p11_test`, `hardware_qa_test`, `hardware_perf_test`) went when the test container restarted with the computer on 23 December: it keeps nothing over a restart.

## Phase 12

Quality and security work. The review and its measurements were made on the Phase 8 build (21 and 22 December); the probe, the inventories and the load run on the sample catalogue were repeated on the build of Phases 9 to 11 on 23 December 2026, and both commands of the repository were run on the final code on 24 December. "Checks that ran" below records the repeats.

### Goal and scope

The goal in the prompt: "Conduct full cross-module validation, not just smoke tests. Run lint, typecheck, unit/integration/E2E suite, production build and security dependency review", test the happy and failure paths of every journey, check sessions, forged requests, origins, uploads, rate limits, data minimisation, secrets, logs and audit, test backup restore, monitoring and recovery, and measure the proposed pilot targets (p95 of catalogue reads under 500 ms under an agreed load, daily backups, RPO 24 h, RTO 8 h). "Report unresolved risks; do not claim compliance or independent security audit."

Requirements: NFR-01 to NFR-06. The security review is the builder's own tooling. **It is not an independent audit or a penetration test, and claims no compliance** ([qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md)).

### Checklist

| Asked for | Where it is | Note |
|---|---|---|
| Lint, typecheck, unit, integration, browser suite, build | The repository's own commands | Run on the final code on 24 December 2026 |
| Dependency review | [qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md) section 14 | One advisory (F5) |
| Journeys, failure paths, roles, stock at the same moment, payment retries | The API and browser tests of each phase | |
| Sessions, forged requests, origins, uploads, injection, rate limits, secrets, logs, data | `scripts/qa/security-probe.mjs`, `route-inventory.mjs`, `raw-sql-inventory.mjs`, `bundle-scan.mjs` | Findings F1 to F19 |
| Load | `scripts/qa/load-catalogue.mjs`, [qa/PERFORMANCE_BASELINE.md](qa/PERFORMANCE_BASELINE.md) | Findings P1 to P4 |
| Accessibility and layout | `e2e/layout.spec.ts`, `navigation.spec.ts`, `no-script.spec.ts` | No screen-reader pass, no 200% zoom |
| Backup restore, monitoring, failure recovery | [ops/](ops/README.md) | See Phase 13 |

### What exists now

The scripts of `scripts/qa`, the security review, the performance baseline, and the page measurements of [PERFORMANCE.md](PERFORMANCE.md). The one finding fixed in code is F1.

### Checks that ran

All between 22 and 24 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed on the final code on 24 December 2026, in 538 seconds, on a test database emptied just before: formatting, generated assets, lint, typecheck, 2,842 unit and integration tests and the production build. It passed three times as a whole on 23 and 24 December (559, 533 and 538 seconds); the first attempt of 23 December failed in one test (see "Browser runs that failed") |
| Unit and integration tests | 2,842 passed, none failed: contracts 407 in 18 files; API 1,234 in 59 files, against the test database; web 1,201 in 74 files. At the end of Phase 8 there were 2,071 |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`), on 24 December 2026, on a test database emptied just before: 1,465 tests, 1,415 passed, 50 skipped by design (tests written for one width only), none failed, 45.4 minutes. Nine set-ups: desktop and phone width, the two middle widths for the layout pass, the API switched off at two widths, indexing switched on, and a second API where staff type the carrier by hand, at two widths. At the end of Phase 8 there were 1,014 tests. |
| Browser runs that failed, and what was done | Four attempts at the gate before the one that is counted, from 23 December 01:49 on. Between these attempts no page and no file of the application was changed; every correction was to a test. **Attempt 1** (23 December, 01:49): `npm run check` failed in one API test. `test/catalogue.int-spec.ts` counted the sample products by their `DEMO-` codes and found 41 for 40: a part-run of the Phase 10 browser tests that failed in its preparation had left its own sample product in the store of the shared test database (known issue 116). The product was taken out of the test store, and the test now finds the samples by their addresses. The browser run that followed was cut off after 85 tests when the computer went down at about 02:05. **Attempt 2** (23 December, 23:26, the test database emptied by the restart): `npm run check` passed in 559 seconds. Browser suite: 1,406 passed, 4 failed, 50 skipped, 5 did not run because they follow a failed test, 46.4 minutes. All four were in what the tests expected. The staff footer had been corrected in the code review to say "payments are simulated" and no longer "payments and carriers", and `e2e/navigation.spec.ts` still looked for the old sentence, at both widths; the same file's list of the phone menu did not hold "Collections" and "Brands", which Phase 11 added; and the link crawl followed a link from a category to the product of another test's shop, which that test had closed by the time the crawl arrived (404). The crawl now passes over what other browser tests make for themselves (addresses that begin `zzq-`). The corrected files were run alone: 60 passed, 22 skipped by design. **Attempt 3** (24 December, 00:25, the same test database, by then filled by two full runs): `npm run check` passed in 533 seconds. Browser suite: 1,409 passed, 7 failed, 44 skipped, 5 did not run, 46.9 minutes. The four failures of attempt 2 were gone. The seven new ones came from the full database and not from a page: lists that had grown beyond their first page, a page too tall for a screenshot, the crawl over its limit of addresses (known issue 117). **Attempt 4** (24 December, 01:23, the test database emptied, unchanged code): stopped after 602 tests had passed and 1 had failed. The check for unfounded claims had read a tax-number claim in a randomly made order number, "SO-J3AYW-GST3T". The pattern in `e2e/support.ts` no longer matches inside a reference, and matches "GST no. 29", "GSTIN: 27" and "GST 18%" as before. The test database was emptied once more and both commands were run again from the start: that run is the one counted above |
| Layout at four widths | 166 kinds of page (98 at the end of Phase 8), each at 360, 768, 1024 and 1440 pixels: loads without unexpected console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 664 tests, all passed |
| The servers' own logs during the browser run | Read after the final run by a script, at the level the test servers log (warnings and errors). No error-level line, no answer of 500 or above, and no request that the web server could not forward to the API (known issue 115 did not show again). The 5,337 warning-level lines are answers the tests ask for; counted at the API: 401 (356), 403 (1,558), 404 (292), 409 (152), 410 (6), 422 (48). No line holds an email address, `password=`, `token=` or a cookie. Node warnings: the compression warning of known issue 114, and the database driver's deprecation of known issue 31 |
| Code review of Phases 9 to 11 | Three reviewers that only read, one for each phase, on 22 December. Nothing critical or high. One medium finding: a quotation could be accepted after the size it quotes had been changed to another pack; acceptance now refuses it, with a unit test and an API test. Twelve low findings: nine fixed, each with a test; three are known issues 97, 108 and 109. The table is in [qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md) section 17 |
| `security-probe.mjs` on the build of Phases 9 to 11 | 41 checks passed, none failed, 1 could not be made (it needs the HTTPS profile). The first run failed one check through a mistake of the probe itself (it sent an id where a revision number belongs); the probe was corrected and run again. With the HTTPS profile: 16 passed, none failed, 2 could not be made (the demo staff have no two-step sign-in). The check that found F1 on the Phase 8 build now passes: 8 rows with formula text, every such cell disarmed |
| `route-inventory.mjs`, `raw-sql-inventory.mjs`, `bundle-scan.mjs` | 200 routes, none without an access rule or a schema, one exempt from the form token (the provider's webhook, which checks a signature). 72 raw SQL statements in 22 files, none built from a string. 177 files of the browser bundle, nothing of the server in them |
| Load on the catalogue API (`load-catalogue.mjs`) | 25 visitors at once for 120 seconds, three runs with different seeds, on the sample catalogue: p95 of 29.7, 29.3 and 28.9 ms, about 48 requests a second. The proposed 500 ms held |
| `npm audit`, `npm ls --all` | Two advisories rated high, both in `mysql2`, which comes with `prisma` and is not used by this store (security finding F5, unchanged). No missing or conflicting packages |
| Page measurements | "Before" and "after" in [PERFORMANCE.md](PERFORMANCE.md), sections 3 and 8 |
| Backup, restore, rollback, health check | See Phase 13 |
| Credentials, line endings, links in the documentation | Run on 24 December 2026, after these documents were written. Links: 499 links and 811 written file paths in the Markdown files lead to something that exists, with the exceptions known before (the media folder of the development server, which Git ignores, and a helper file that ADR 0024 names as not written). Credentials: 818 committable text files were searched; the hits are in the same 19 files that the security review read one by one (the placeholders of the example settings files, the throwaway password of the CI file, and made-up values in tests), and the browser bundle of the final build (185 files, 1,591 kB) holds no setting of the server. Line endings: none of the 820 committable files has Windows line endings |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The load run with 10,000 generated products, on the final build | Not repeated: it takes the private database for most of an hour | Finding P1 stands as measured on the Phase 8 build: the target is not held at that size |
| The probe's ownership checks for quotations, the wish list and purchase lists | The probe was not extended | Another account's record is checked by the API tests (`test/quotes.int-spec.ts`, `test/saved.int-spec.ts`) and the browser tests (`e2e/quotes.spec.ts`, `e2e/saved.spec.ts`), written by the same hand as the code |
| Rules switched off one at a time, to see the tests fail ("tests that really test") | Done in Phases 3 to 8; not done as a round of its own for Phases 9 to 11 | The code review stands in its place, and it found two cases without a test (known issue 109) |
| `npm run test:e2e` with its usual four browsers | The antivirus that made it fail in Phase 4 is still installed | The run with two is the same build and the same tests |
| Screenshots looked at by a person's eye | A handful only, of several hundred: a quotation to accept and the comparison at 360 px, a collection at 1440 px, and four staff pages at 360 px | One fault was found that way and fixed (a word broken in the middle in the comparison). The others were checked by the automated layout rules only |

Also not done: no independent security audit or penetration test; no deployed site, so no TLS, proxy, host or database access rules were reviewed; no real payment provider or carrier; the load test covers the catalogue API only, not pages, carts, orders or sign-in; only Chromium; no screen-reader pass; user acceptance has not been performed.

### Gate result

| Clause of the gate | What is meant to prove it | Result |
|---|---|---|
| Traceability covers every P0 FR and NFR | [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) | Pass: every one of the 21 P0 functional and 6 non-functional requirements has its routes, tests and a status. **Not every one is met in full:** FR-13 has no tax invoice (D6), and NFR-04, NFR-05 and NFR-06 are "In progress" |
| Automated and manual test evidence retained | The check and browser runs, `docs/qa`, `docs/perf` | Pass: the results are in this file; the reports, figures and scripts in `docs/qa`, `docs/perf`, `docs/ops` and `scripts`. Playwright's own report and screenshots are in folders Git ignores and last until the next run |
| No known critical defects | Known issues below; the security review rates nothing critical, high or medium for security | Pass: nothing known is rated critical or high for the pilot build. The open findings are low or are missing parts, and are listed |
| Unintended overlaps, clipping and broken interactions fixed | `e2e/layout.spec.ts`, `e2e/links.spec.ts`, `e2e/backoffice.spec.ts` ("no unused controls") | Pass by the automated rules: 664 layout tests passed (166 kinds of page at four widths) and the link crawl found no broken link. Three cosmetic points are listed and left (known issues 69 and 111) |
| Blocking issues listed rather than hidden | Known issues and decisions below | Pass: known issues 1 to 117 and decisions D1 to D42. What blocks a real launch is in [PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md) |

Phase 12 gate: **passed**, with the same condition as Phases 4 to 8: the browser tests ran with two browsers at a time, and with what the first row says. Both commands of the repository rules passed on the final code (see Phase 12, "Checks that ran"). This is the builder's own testing and review: **it is not an independent security audit or a penetration test, and it claims no compliance.** What stays open is listed in known issues and in [qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md).

### Mocked, sandbox-only or provisional

- The load is a proposal that the owner has not accepted: 25 visitors at once for two minutes.
- The measurements were made on a shared, busy development machine.
- The 10,000-product figures come from generated sample products in one category, removed again afterwards.

### Differences from the plan

The proposed target "p95 under 500 ms" is reported as measured: held with the sample catalogue on the Phase 8 build, not held with 10,000 generated products (finding P1). Nothing was changed for speed of the API. F1 was fixed (`apps/api/src/modules/catalogue/csv.ts`); the other findings are in known issues.

### Files

New: `docs/qa/SECURITY_REVIEW.md`, `docs/qa/PERFORMANCE_BASELINE.md`, `scripts/qa/` (`serve.mjs`, `security-probe.mjs`, `route-inventory.mjs`, `raw-sql-inventory.mjs`, `bundle-scan.mjs`, `load-catalogue.mjs`, `make-large-catalogue.mjs`, `explain-search.mjs`, `lib/client.mjs`).

### Changes outside the repository

The private test database `hardware_qa_test` was used, and left the 40 sample products after the large catalogue was removed. No package was installed.

## Phase 11

### Goal and scope

The goal in the prompt: "After all P0 flows pass, implement wishlist, product comparison, business purchase lists, reorder with current prices/stock, approved brand pages, shop-by-requirement collections, improved search relevance, accessible responsive polish and robust public SEO", check the rendered HTML, and measure before optimising. "Optional AI/image search stays disabled unless separately approved and validated."

Requirements touched: FR-08, FR-20, FR-01 (brand pages), NFR-01, NFR-02. Server rendering was already in place ([ADR 0002](adr/0002-react-vite-rendering.md)), so no separate prerender step was needed. The decisions are in [ADR 0024](adr/0024-saved-lists-brands-collections-and-search-as-built.md) and [PERFORMANCE.md](PERFORMANCE.md); the screens are in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 19.

Working values taken: purchase lists for every signed-in account; a wish list of 100 products, 20 lists, 50 lines a list, 60 products a collection, 4 in a comparison; three sample collections seeded as shown.

### Checklist

| Asked for | Where it is built | Note |
|---|---|---|
| Wish list | `modules/saved`, `/account/wishlist`, "Keep for later" on the product page | No price stored |
| Comparison | `GET /compare`, `/compare` | At most four; never indexed |
| Business purchase lists | `/account/purchase-lists` | Open to every account; not shared within a business |
| Reorder at today's prices and stock | `POST /me/orders/:id/reorder`, "Put these in my cart" | Only fills the cart |
| Brand pages | `/brands`, `/brands/:slug` | |
| Collections | `/collections`, `/collections/:slug`, `/admin/collections` | Shown and hidden by an administrator only |
| Search relevance | Migration `search_ranking`, `search.provider.ts` | A fixed set of searches written by the builder |
| Public SEO | `lib/seo.ts`, structured data, `/sitemap.xml` | Real products are not listed in the sitemap |
| Images, lazy loading, caching, pagination, bundles | `server/static-files.ts`, `routes/product.tsx` | Pictures are not resized; bundles looked at and left |
| Measured performance | [PERFORMANCE.md](PERFORMANCE.md), `scripts/qa/measure-pages.mjs` | "After" figures: measured on 23 December 2026 and written into section 8 |
| AI or image search | Not built | Not approved |

### What exists now

| Area | What it does |
|---|---|
| Saved lists (`apps/api/src/modules/saved`) | Wish list, purchase lists, and putting an earlier order or a list back into the cart through `CartService.add` |
| Browsing (`modules/catalogue`) | `browse.service.ts` (brands, collections, comparison), `collections-admin.service.ts`, `demo-collections.ts` |
| Database | Migrations `20261221181830_saved_lists_and_collections` (`wishlist_items`, `purchase_lists`, `purchase_list_items`, `collections`, `collection_items`; a brand's and a collection's slug never change) and `20261222160520_search_ranking` |
| Pages (`apps/web/app/routes`) | `compare.tsx`, `brands.tsx`, `brand.tsx`, `collections.tsx`, `collection.tsx`, `account-wishlist.tsx`, `account-purchase-lists.tsx`, `account-purchase-list.tsx`, `admin-collections.tsx`, `admin-collection.tsx`; "Shop by job" on the home page |
| Web server | `apps/web/server/static-files.ts` holds the caching rule |

After this phase no address of the route table is planned: `PLANNED_ROUTES` is empty.

### Checks that ran

| Check | Result |
|---|---|
| `npm run check` | Passed on the final code on 24 December 2026, in 538 seconds, on a test database emptied just before: formatting, generated assets, lint, typecheck, 2,842 unit and integration tests and the production build. It passed three times as a whole on 23 and 24 December (559, 533 and 538 seconds); the first attempt of 23 December failed in one test (see "Browser runs that failed") |
| Browser tests | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`), on 24 December 2026, on a test database emptied just before: 1,465 tests, 1,415 passed, 50 skipped by design (tests written for one width only), none failed, 45.4 minutes. Nine set-ups: desktop and phone width, the two middle widths for the layout pass, the API switched off at two widths, indexing switched on, and a second API where staff type the carrier by hand, at two widths. At the end of Phase 8 there were 1,014 tests. The phase's own files in that run: `e2e/saved.spec.ts`, `browse.spec.ts` and `rendered-seo.spec.ts` at desktop and phone width, and three tests added to `e2e/indexing-on.spec.ts`. Before it, the last part-run of these files after their last change gave 117 passed and 20 skipped by design, and the phase's pages at four widths 92 passed |
| Order of search results | `test/search-relevance.int-spec.ts` in the check: the expected product comes first in 14 of the builder's 14 searches (8 of 14 before the second migration) |
| Page measurements | "Before" on the Phase 8 build, "after" on 23 December on the final build, with `scripts/qa/measure-pages.mjs` on the production build. A second visit fetches the page only. The first load grew with the new parts: the home page from 302.7 to 360.5 kB, a product page from 390.7 to 413.5 kB. On the slow connection the largest paint of a text page came after 1.3 to 1.4 seconds and of a product with three pictures after about 4 seconds. Layout shift was 0.000 except on the product page at phone width on the slow connection: 0.119, above the mark of 0.1 |
| Code review | Two low findings, both fixed: the comparison could keep a stale row after "Remove" when two rows share a specification code, and a NUL character in a text (the name of a purchase list, for one) was answered with 500, which is now a 422 that names the field; the public search page takes a control character for a space |
| Looked at by eye | The comparison with four products at 360 px and a collection at 1440 px. "Connection" was broken in the middle of the word in the comparison's first column; the column was widened |
| Faults the browser tests found in the pages, fixed | The wish list showed a pack twice; an address with `?kept=saved` said that something was saved when nothing was |

### Checks that did not run

Not done: resizing of pictures (known issue 94); a remedy for the layout shift above (known issue 93); any measurement on a real phone, a real network or a real catalogue; image search and AI features, which stay unbuilt.

Also: the search figures (expected product first in 14 of 14 searches, 8 of 14 before, measured by the builder's own test set) say what changed, not how good search is on real data; `npm run db:seed` with the sample collections was not run by the phase (the seeder ran inside a test); the agents that wrote the pages never opened them in a browser (the browser tests, written afterwards, did); no real catalogue or real buyers' words.

### Gate result

| Clause of the gate | Tests meant to prove it | Result |
|---|---|---|
| Saved state correct | `test/saved.int-spec.ts` ("wish list", "purchase lists"), `e2e/saved.spec.ts` | Pass |
| Comparison attributes correct | `test/browse.int-spec.ts` ("comparison"), `e2e/browse.spec.ts` ("comparison") | Pass |
| Reorder never auto-charges | `test/saved.int-spec.ts` ("putting lines back into the cart"), `e2e/saved.spec.ts` ("order again") | Pass: ordering again and "add the list to the cart" only fill the cart, and the tests look for an order, a hold and a payment and find none |
| Indexing strategy verified on real rendered HTML | `e2e/rendered-seo.spec.ts`, `e2e/indexing-on.spec.ts` | Pass: the tests read the HTML the server sends, with indexing off and on |
| No P0 regressions | `npm run check`, `npm run test:e2e` | Pass: both commands passed on the final code, with the same condition as Phases 4 to 8: the browser tests ran with two browsers at a time |
| Measured performance documented | [PERFORMANCE.md](PERFORMANCE.md) | Pass: [PERFORMANCE.md](PERFORMANCE.md) sections 3 and 8. One figure is above its mark and is reported, not fixed |

Phase 11 gate: **passed**, with the same condition as Phases 4 to 8: the browser tests ran with two browsers at a time. Both commands of the repository rules passed on the final code (see Phase 12, "Checks that ran"). Open: the layout shift of the product page on a slow connection, pictures that are not resized, and the owner's word on the working limits of the lists.

### Mocked, sandbox-only or provisional

- The three collections and the brands of the sample catalogue are sample data, labelled "Demo".
- The limits of the lists are working values, not business rules.
- Structured data is written only when `SEARCH_INDEXING` is on, which it is not.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| Purchase lists for business buyers | For every signed-in account; a list records the business of a member | ADR 0024 |
| Properly sized images | Not built: it needs a new package with an install script, which needs the owner's approval | PERFORMANCE.md section 5 |
| `wishlists` table | Only `wishlist_items` | ADR 0024, DATA_MODEL |
| One migration | Two; the second corrects the search ranking after the first had been handed over | ADR 0024 |
| A helper file for the API tests | Not written; the test files keep their own helpers | ADR 0024 |

### Files

| Area | What Phase 11 added or changed |
|---|---|
| `apps/api` | New: module `saved`; `browse.service.ts`, `browse.controller.ts`, `collections-admin.service.ts`, `admin-collections.controller.ts`, `demo-collections.ts`; two migrations; `saved.int-spec.ts`, `browse.int-spec.ts`, `search-relevance.int-spec.ts`. Changed: the catalogue service, `search.provider.ts`, `search-terms.ts`, the seed, the audit service |
| `apps/web` | New: the ten route files above, `lib/compare.ts`, `saved-forms.ts`, `saved.server.ts`, `brands.server.ts`, `collections.server.ts`, `collection-forms.ts`, `structured-data.ts`, their components and tests, `server/static-files.ts`. Changed: home, category, search, product, account and order pages, the sitemap, navigation |
| `packages/contracts` | New: `saved.ts`, `browse.ts` and tests. Changed: `catalogue.ts` (`brandPage`) |
| `e2e` | New: `saved.spec.ts`, `saved.ts`, `browse.spec.ts`, `rendered-seo.spec.ts` |
| `docs` and scripts | ADR 0024, `PERFORMANCE.md`, `perf/`, `scripts/qa/measure-pages.mjs` |

### Changes outside the repository

The private test databases `hardware_p11_test` and `hardware_perf_test` were used. No package was installed.

## Phase 10

### Goal and scope

The goal in the prompt: "Finish the role-restricted back office: dashboard summary based on real/demo-labelled data", catalogue to configuration with search, filters, pagination, validation, clear errors, safe export scoped to role, audit logs and permitted status transitions, "Add dispatch/tracking adapter with demo or sandbox status and review handling. All admin features must call real backend services."

Requirements touched: FR-21, FR-22, FR-23, NFR-03, NFR-04, NFR-06. The decisions are in [ADR 0023](adr/0023-back-office-and-dispatch-as-built.md); the screens in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 18.

Working values taken: customers are looked up by support, order and sales staff and administrators; support staff take no report; only an administrator suspends an account; a report holds at most 5,000 rows (`EXPORT_MAX_ROWS`); a delivery problem is decided by a person.

### Checklist

| Asked for | Where it is built | Note |
|---|---|---|
| Dashboard on real and labelled data | `GET /admin/dashboard`, `/admin` | Counts only; no money, chart or trend |
| Catalogue, categories, attributes, brands, products, offers, pricing | Phase 4 pages, with search and filters added | |
| Suppliers, stock | Phase 6 pages | **A stock import from a file is not built** |
| Orders, shipments, returns and refunds | Phase 8 pages, with tracking and review | No part-dispatch or part-cancellation |
| Customers and businesses | `/admin/customers`, `/admin/businesses` | |
| Quote requests | `/admin/quotes` (Phase 9) | |
| Actions, support | `support_notes`, suspend and reinstate | Notes are never changed |
| Configuration | **Not built as a screen** | Settings are read from the environment; `/admin/settings` is staff roles |
| Search, filters, pagination | The staff lists | Warehouses and delivery methods have no search |
| Exports scoped to role | `GET /admin/exports/*`, `/admin/reports` | |
| Audit of privileged changes | `audit_events`, six new actions | |
| Permitted transitions | `OrderTransitions`, database triggers, `STAFF_ROUTE_ROLES` | |
| Dispatch and tracking adapter, review | `modules/shipping`, `shipment_events` | Manual, or a simulator that contacts nobody |

### What exists now

| Area | What it does |
|---|---|
| Back office (`apps/api/src/modules/backoffice`) | Dashboard, customers, support notes, order notes, reports and their `csv.ts` |
| Carriers (`modules/shipping`) | `CarrierProvider` with a manual and a simulator adapter |
| Orders (`modules/orders`) | `tracking-events.ts`, `shipment-tracking.ts`; new step `cancelUndelivered` |
| Database | Migration `20261221181310_back_office_and_dispatch`: shipment states `exception` and `undelivered`, `shipments.is_demo` and `provider`, append-only `shipment_events` and `support_notes`, the trigger `shipments_move_forwards` |
| Shared shapes | `backoffice.ts`, `tracking.ts`, `staff-routes.ts`, `dates.ts` |
| Settings | `CARRIER_PROVIDER` (`manual`, the default, or `simulator`, refused in production), `EXPORT_MAX_ROWS` |
| Pages | `admin-dashboard.tsx`, `admin-customers.tsx`, `admin-customer.tsx`, `admin-reports.tsx`, `admin-report-file.ts`; tracking on `admin-order.tsx` and `account-order.tsx`; the staff menu built from the role lists |

### Checks that ran

| Check | Result |
|---|---|
| `npm run check` | Passed on the final code on 24 December 2026, in 538 seconds, on a test database emptied just before: formatting, generated assets, lint, typecheck, 2,842 unit and integration tests and the production build. It passed three times as a whole on 23 and 24 December (559, 533 and 538 seconds); the first attempt of 23 December failed in one test (see "Browser runs that failed") |
| Browser tests | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`), on 24 December 2026, on a test database emptied just before: 1,465 tests, 1,415 passed, 50 skipped by design (tests written for one width only), none failed, 45.4 minutes. Nine set-ups: desktop and phone width, the two middle widths for the layout pass, the API switched off at two widths, indexing switched on, and a second API where staff type the carrier by hand, at two widths. At the end of Phase 8 there were 1,014 tests. The phase's own files in that run: `e2e/backoffice.spec.ts` and `dispatch.spec.ts` at desktop and phone width, and `e2e/manual-carrier.spec.ts` against a second API with no carrier connected |
| Part-runs of the phase's browser tests before the full run | Four, and **none of them passed whole**. The third: 257 passed, 5 failed (four in the tests of the carrier typed by hand, one layout test that met an answer of 502, known issue 115). The fourth: 260 passed, 2 failed, both because the tests' own shop drew a PIN code that an earlier run had left switched off in the test database. The helper now draws again until the code is new (`e2e/shop.ts`). The full runs of the gate are the first in which these files passed together |
| Code review | Seven low findings, all fixed with tests: among them, sending a parcel again with another carrier kept the old carrier's reference; a cell of a report with a semicolon or a tab inside was written without quotes; the dashboard did not mark a real product in a sample warehouse as sample data; a link on another site could make the browser of an administrator take a report file, which wrote an audit entry in their name |
| Faults the browser tests found in the pages, fixed | The staff menu offered every role links to pages that answered 403, and now takes its links from the same role lists as the API; the customer page left out the customer's quotations, which the API sent; two file answers carried one header twice; a sentence of the order page read as a statement about stock |
| Looked at by eye | The dashboard, a customer, a counted report and an order under review at 360 px: nothing cut off, and wide tables scroll inside their own frame |

### Checks that did not run

Not shown in a browser: a report above the 5,000-row limit (the API test covers the refusal), and giving a shipment up where the carrier is typed by hand (shown with the simulator).

Also: no real carrier; the agents that wrote the pages never opened them in a browser (the browser tests, written afterwards, did); page loaders and the report file route have no unit test of their own; no report near the 5,000-row limit was made with real data.

### Gate result

| Clause of the gate | Tests meant to prove it | Result |
|---|---|---|
| Staff role matrix enforced server-side | `test/staff-routes.int-spec.ts`, `test/access.int-spec.ts`, `e2e/backoffice.spec.ts` | Pass: every staff route is asked for by every role, by a customer and by a visitor |
| Order transitions valid | `test/dispatch.int-spec.ts`, `test/staff-routes.int-spec.ts` ("rules no role goes around"), `e2e/dispatch.spec.ts` | Pass |
| Inventory and refund actions audited | `test/staff-routes.int-spec.ts`, `e2e/dispatch.spec.ts` ("refund actions are audited") | Pass |
| Exports authorised | `test/exports.int-spec.ts`, `e2e/backoffice.spec.ts` ("exports are authorised") | Pass |
| Dashboard reconciles with the database | `test/backoffice.int-spec.ts` ("the dashboard"), `e2e/backoffice.spec.ts` | Pass: every figure equals the total of the list it leads to, and moves by one with an order |
| No unused controls | `e2e/backoffice.spec.ts` ("gate: no unused controls") | Pass on the staff pages the test walks. Two areas the prompt names have no screen at all (known issue 104) |
| Cross-role and direct endpoint requests tested | `test/staff-routes.int-spec.ts`, `e2e/backoffice.spec.ts` | Pass |

Phase 10 gate: **passed**, with the same condition as Phases 4 to 8: the browser tests ran with two browsers at a time. Both commands of the repository rules passed on the final code (see Phase 12, "Checks that ran"). Not built, and listed: a stock import from a file and a configuration screen. No real carrier is connected.

### Mocked, sandbox-only or provisional

- The carrier simulator makes up a reference that begins `DEMO-` and contacts nobody; production refuses it. By hand, staff type what a carrier said.
- Payments and refunds are still simulated.
- How long support notes are kept is not decided.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| An order state `exception` | The review is a state of the shipment; the order stays sent until a person decides | ADR 0023 |
| Cancel a sent order | A step of its own, `cancelUndelivered`, only while the shipment is under review | ADR 0023 |
| `text/csv` answers | A report answers JSON with the file in it, so that "too many rows" can be said | ADR 0023 |
| Customers as buyers | Every account is listed, staff marked | ADR 0023 |
| Stock import, configuration screen | Not built | Known issues |

### Files

| Area | What Phase 10 added or changed |
|---|---|
| `apps/api` | New: modules `backoffice` and `shipping`, `tracking-events.ts`, `shipment-tracking.ts`, the migration, `backoffice`, `exports`, `dispatch`, `staff-routes` and `staff-lists` int-specs. Changed: the orders module, payments service, staff, business, audit and taxonomy services |
| `apps/web` | New: the five route files above, `lib/reports*.ts`, `shipping*.ts`, `staff-lists.ts`, `backoffice*.ts`, components and tests. Changed: the staff list pages, the order pages, sign-in landing, the staff menu |
| `packages/contracts` | New: `backoffice.ts`, `tracking.ts`, `staff-routes.ts`, `dates.ts` and tests. Changed: `fulfilment.ts`, `orders-admin.ts`, `identity.ts`, `business.ts`, `catalogue-admin.ts` |
| `e2e` | New: `backoffice.spec.ts`, `backoffice.ts`, `dispatch.spec.ts` |

### Changes outside the repository

The private test database `hardware_p10_test` was used. No package was installed.

## Phase 9

### Goal and scope

The goal in the prompt: "Build B2B landing page, business profile/verification, request quote from catalogue or structured item list, item quantities/pack notes/delivery PIN, staff quote queue, draft/revision/publish PDF or summary with approved terms, quote history/status, expiry and accept/decline. Allow verified business buyers to use eligible direct checkout and approved tier pricing. Accept only current approved non-expired revisions after server-side price/stock revalidation; convert to traceable order or assisted review. Preserve quote revision snapshot and PO reference." Credit, financing, seller contracts and live commercial terms are excluded.

Requirements touched: FR-16, FR-17, FR-18, FR-19, FR-15 (quotation messages), FR-22 (the quotation half). The decisions are in [ADR 0022](adr/0022-business-purchasing-and-quotations-as-built.md); the screens in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 17.

Defaults taken: **D30**, no approved terms, so each quotation carries a draft marked as not approved; **D31**, sales staff and administrators write quotations; any signed-in customer may ask; a quotation may run at most 30 days and hold at most 50 lines; **D6**, no tax.

### Checklist

| Asked for | Where it is built | Note |
|---|---|---|
| Business landing page | `/business` | |
| Business profile and verification | Built in Phase 3 | No document upload |
| Request from a code or a description, packs, notes, PIN | `POST /quotes`, `/bulk-quote` | |
| Staff queue | `/admin/quotes` | No filter by who asked |
| Draft, revision, publish | `/admin/quotes/:id` | A published revision never changes |
| PDF or summary with approved terms | A printable page for each revision | **No PDF. The terms are not approved** |
| History, status, expiry, accept, decline | `/account/quotes`, the worker's sweep | |
| Verified business prices in cart and checkout | `modules/cart`, `business-prices` route | |
| Revalidated acceptance, order or assisted review | `quotes.service.ts`, `OrderWriter` | No further step after an assisted review |
| Revision snapshot, PO reference | `quote_revision_items`, `orders.po_reference` | |
| Credit, financing, commercial terms | Not built, as asked | |

### What exists now

| Area | What it does |
|---|---|
| Quotations (`apps/api/src/modules/quotes`) | Requests, drafts, publishing, acceptance, expiry, four emails; `quote.pricing.ts` is pure |
| Orders (`modules/orders`) | `order-writer.ts` writes an order for both the checkout and an acceptance; `order-hooks.ts` reopens a quotation whose order closed unpaid; the pricing hash covers who is buying |
| Cart | Priced for a verified business or for everybody, worked out on every read |
| Database | Migration `20261221181943_business_quotations`: `quotes`, `quote_items`, `quote_revisions`, `quote_revision_items`, `quote_events`; `orders.quote_id`, `quote_revision_no`, `po_reference` |
| Shared shapes | `quotes.ts`, `quotes-admin.ts`; business, cart, checkout and order shapes gained fields; seven `QUOTE_*` problem codes; four audit actions |
| Settings | `QUOTE_MAX_VALIDITY_DAYS`, `QUOTE_MAX_LINES` |
| Pages | `business.tsx`, `bulk-quote.tsx`, `account-quotes.tsx`, `account-quote.tsx`, `account-quote-revision.tsx`, `admin-quotes.tsx`, `admin-quote.tsx`; business prices on the product, cart and checkout pages |

### Checks that ran

| Check | Result |
|---|---|
| `npm run check` | Passed on the final code on 24 December 2026, in 538 seconds, on a test database emptied just before: formatting, generated assets, lint, typecheck, 2,842 unit and integration tests and the production build. It passed three times as a whole on 23 and 24 December (559, 533 and 538 seconds); the first attempt of 23 December failed in one test (see "Browser runs that failed") |
| Browser tests | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`), on 24 December 2026, on a test database emptied just before: 1,465 tests, 1,415 passed, 50 skipped by design (tests written for one width only), none failed, 45.4 minutes. Nine set-ups: desktop and phone width, the two middle widths for the layout pass, the API switched off at two widths, indexing switched on, and a second API where staff type the carrier by hand, at two widths. At the end of Phase 8 there were 1,014 tests. The phase's own files in that run: `e2e/quotes.spec.ts` (13 tests) and `e2e/business-buying.spec.ts` (4) at desktop and phone width. Before it, the last part-run of these files with the phase's pages at four widths, the private addresses and the link crawl gave 162 passed and 6 skipped by design |
| Code review | One medium finding, fixed: a quotation could be accepted after the size it quotes had been changed to another pack. Acceptance now compares the pack and refuses with "is now sold in another pack than the one quoted" (`quote.pricing.spec.ts`, and "a size that was changed since it was quoted" in `test/quotes.int-spec.ts`). One low finding fixed: an address ending in `?notice=accepted` made the page say that the quotation was accepted when it was open. Two low findings are open as known issues 97 and 108 |
| Looked at by eye | A quotation waiting to be accepted, at 360 px |

### Checks that did not run

Not shown in a browser: a quotation whose date has passed (the API tests move the stored date). Not tested at all: the two cases of known issue 109. No PDF is made; the summary of a revision is a page to print.

Also: the agents that wrote the phase never started the worker as a process of its own or opened the pages in a browser (the browser tests, written afterwards, run against the built store with its worker); the terms were reviewed by nobody; no real email.

### Gate result

| Clause of the gate | Tests meant to prove it | Result |
|---|---|---|
| Profile, review, request, revised offer, valid acceptance, order or assisted review | `test/quotes.int-spec.ts` ("from a verified business to a paid order", "an acceptance that staff arrange"), `e2e/quotes.spec.ts` | Pass, through the pages and through the API |
| Expired acceptance blocked | `test/quotes.int-spec.ts` ("what cannot be accepted"), `e2e/quotes.spec.ts` | Pass, by the API tests only: no browser test shows a quotation whose date has passed |
| Stale and duplicate acceptance blocked | The same, `e2e/quotes.spec.ts` ("blocked acceptance") | Pass |
| Unauthorised company access blocked | The same ("refuses a member of a business that has since been suspended", "answers 404 to another account") | Pass for a suspended business and for another account. Not tested: a member removed from a business (known issue 109) |
| Invalid prices blocked | `test/quotes.int-spec.ts` ("refuses a draft with a price of nothing…", "refuses a revision whose stored figures were changed"), `quote.pricing.spec.ts` | Pass |
| Unavailable stock blocked | `test/quotes.int-spec.ts` ("cannot supply a line in full", "taken off sale"), `e2e/quotes.spec.ts` | Pass |
| B2B and B2C independently work | `test/business-pricing.int-spec.ts`, `e2e/business-buying.spec.ts`, `e2e/cart.spec.ts`, `e2e/payments.spec.ts` | Pass: the cart, checkout and payment tests of Phases 7 and 8 passed unchanged beside the business ones |

Phase 9 gate: **passed**, with the same condition as Phases 4 to 8: the browser tests ran with two browsers at a time. Both commands of the repository rules passed on the final code (see Phase 12, "Checks that ran"). Open, and the owner's: the terms of a quotation (D30), who may write quotations (D31), and tax (D6).

### Mocked, sandbox-only or provisional

- The terms of a quotation are a draft (version `draft-1`) that the owner has not approved.
- The business prices of the sample catalogue are demo prices. No demo quotation is seeded.
- Payment of an order from a quotation is simulated, as every payment is. Emails go to the local mail catcher.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| `quotes.current_revision_id` and one item table | `current_revision_no`, and separate tables for what was asked and what was quoted | ADR 0022 |
| `POST /quotes/:id/accept` for "Business" only | Under `/me/quotes`, for the account that asked; it names the revision's number and hash | ADR 0022 |
| A unique quotation on an order | One standing order for each quotation, by a partial index, so that a lapsed one can be accepted again | ADR 0022 |
| Buying privately as a member of a business | Not possible: a member always buys for the business | ADR 0022 |
| A PDF | A printable page | Checklist above |

### Files

| Area | What Phase 9 added or changed |
|---|---|
| `apps/api` | New: module `quotes`, `order-writer.ts`, `order-hooks.ts`, the migration, `quotes.int-spec.ts`, `business-pricing.int-spec.ts`, `test/setup/quotes.ts`. Changed: cart, checkout, orders, business and audit services, the worker, settings |
| `apps/web` | New: the seven route files above, `lib/quotes*.ts`, `quote-forms.ts`, `quote-admin*.ts`, `components/quotes`, `components/admin/quotes*.tsx`, `quote-draft.tsx`, `ui/print-button.tsx`, tests. Changed: product, cart, checkout, order and account pages, help, sitemap |
| `packages/contracts` | New: `quotes.ts`, `quotes-admin.ts`, a test. Changed: `business.ts`, `cart.ts`, `checkout.ts`, `orders-admin.ts`, `problem.ts`, `audit.ts` |
| `e2e` | New: `quotes.spec.ts`, `quotes.ts`, `business-buying.spec.ts` |
| `docs` | ADR 0022, API contract, data model |

### Changes outside the repository

The private test database `hardware_p9_test` was used. No package was installed.

## Phase 8

### Goal and scope

Let a buyer pay for an order in a sandbox and follow it to the door, with the server as the only authority on whether it was paid for: a payment-provider adapter with one implementation, a simulator that moves no money; a payment page that is not the store's checkout; a signed message from the provider as the only thing that confirms an order; every such message processed once; the amount and currency compared with the order's; an order's life after payment (confirmed, packed, sent, delivered, or cancelled and refunded); refunds that can never exceed what was received; an order summary written when the order is paid for; emails for each step, sent once; the buyer's order pages and the staff's order desk; and a request to send goods back, decided by staff and refunded through the provider.

Not in scope, and not built: a real payment provider, in test mode or live (decision D5; it needs the owner's approval and test keys); a tax invoice, tax, a tax number or a legal name (D6, D12); prices for verified businesses, purchase orders and quotations (Phase 9); the rest of the back office: customers, reports, stock import, bulk work (Phase 10). No money moves anywhere in this phase, and no page says that it does.

Requirements touched: FR-10 (built and verified against the simulator), FR-11 and FR-14 (built and verified), FR-12 (completed: what happens to an order's hold after payment), FR-13 (the order summary; a tax invoice waits for D6), FR-15 (order messages; quotation messages are Phase 9), FR-22 (the orders half), NFR-01, NFR-03, NFR-04 and NFR-06 (kept true for the new pages, routes and records). See [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). The decisions are in [ADR 0021](adr/0021-payments-and-order-lifecycle-as-built.md); the screens are in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 16; the endpoints are in [API_CONTRACT.md](API_CONTRACT.md); the tables are in [DATA_MODEL.md](DATA_MODEL.md).

Four decisions the phase needed were not answered, so each was built at its recorded default and can be changed: **D5**, the simulator only; **D8**, goods can be sent back within 7 days of delivery and the refund is their value without the delivery charge; **D9**, one member of order staff refunds, with a reason and an audit entry; **D6**, no tax, so the document is an order summary and says that it is not a tax invoice. Three new decisions came out of the work: **D27** (until when a paid order can be cancelled), **D28** (what happens to a payment that could not be used) and **D29** (when stock leaves the count).

### Checklist

Each line is a deliverable from the Phase 8 prompt or from the Phase 8 backlog row.

- [x] Payment-provider adapter with approved sandbox or test mode only: one interface (`PaymentProvider`), one implementation (the simulator). `PAYMENT_PROVIDER` is `simulator` or `none`; it is `simulator` by default only on a development or test machine, and the settings check refuses it in production. No real provider is connected, so no sandbox account or key exists.
- [x] Hosted checkout: the buyer leaves the store's order page for the provider's page (here the simulator's, clearly labelled, with no field for a card or anything else) and comes back to a result page. The web server sends a buyer only to an address it recognises as the simulator's and returns only to an address it builds itself.
- [x] Signature verification: every message carries an HMAC-SHA-256 over the time of signing and the exact bytes of the body, compared in constant time before the body is read. A wrong, missing or malformed signature, or one older than the tolerance, is refused and nothing is stored.
- [x] Webhook replay prevention and provider event uniqueness: a message is filed by provider and message id, inside the transaction that acts on it; the same message again, or twice at the same moment, answers "already received" and does nothing. A second message with another id about a payment already received changes nothing either.
- [x] Amount and currency reconciliation: what the message names is compared with the payment's own amount and currency. A difference confirms nothing; the payment is marked for review with what was expected and what was received.
- [x] Idempotent order confirmation: an order is confirmed by one conditional update, under a lock on its row, with its history line, its summary, the keeping of its stock, the removal of its lines from the cart and the event for its email in the same transaction.
- [x] Delayed, failure and expiry handling: a failed or unfinished attempt takes nothing and the buyer may try again while the order waits; an order nobody pays for lapses as before; a payment reported after the order was cancelled or had lapsed does not bring it back and waits for staff to refund it; a payment reported just after the time, while the goods are still held, still confirms.
- [x] Safe refund references: no request names an amount. Cancelling a paid order refunds what was paid, a received return refunds the value of its goods, and a payment under review is refunded whole. What a payment has refunded is raised by a conditional update and bounded by a database check. A refund is sent to the provider by the worker with the refund's own id, so that asking twice refunds once, and is "processed" only when the provider's signed message says so.
- [x] Distinct order, payment, shipment and return states: four state models (and a fifth for refunds), each in its own column and table, each shown in its own words.
- [x] Orders, history and detail: the buyer's list of orders, each order with its progress, payment, shipment and refunds, and every step with its time.
- [x] Confirmation: a page for an order that was paid for; an order that was not paid for is sent to its own page instead, whatever the address says.
- [x] Shipment timeline: packing, handed to the carrier (with the carrier's name and reference as staff typed them), delivered; no delivery time is stated anywhere.
- [x] Invoice or summary based on reviewed configuration: no tax configuration has been reviewed, so the document is an order summary: a row written when the order is paid for, shown with the order's own copies, which says "not a tax invoice" and states no tax, tax number or legal name.
- [x] Status notifications through the durable outbox: an email when an order is confirmed, cancelled, sent and delivered, when a refund is confirmed and when a return is decided. Each is recorded under its event's id, so a handler that runs twice sends one.
- [x] Permitted return request flow: lines and packs of a delivered order, within the window, with a reason; never more packs than were ordered across the returns that were not rejected; accepted or rejected by staff with a note; refunded when the goods have arrived.
- [x] No real fund movement and no unsupported GST or legal claim: the simulator moves nothing; every page that mentions a payment says that it was simulated; no page states a tax, a tax number, a legal name or a delivery time.
- [x] Only the provider's references are stored, no card data: a payment keeps the provider's reference, amounts, states and times; a provider's message its id, type and those fields. Nothing about a card, a bank account or a UPI id is asked for, stored or logged.
- [x] The staff's order desk: orders by state and reference with counts of what there is to do, one order with the next step, shipments, returns; steps forwards only; cancelling, refunding and rejecting with a reason and an audit entry; support reads, order staff change.
- [x] Stock after payment: kept for the order when it is paid for, taken out of the count when it is handed to the carrier, given back when a paid order is cancelled.
- [x] Two demo staff accounts for the desk: `demo.orders@shop.example` and `demo.support@shop.example`, only where demo accounts are allowed.
- [x] Each new component has a working example on the design-system page.
- [x] Documents updated; ADR 0021 written; ADR 0008 marked as carried out with the simulator.

Left out on purpose, and recorded under "Differences from the plan": a real provider's test mode, a tax invoice, partial dispatch and partial cancellation, putting returned goods back into stock automatically, and a reminder to staff about a payment that waits for them.

### What exists now

| Area | What it does |
|---|---|
| Payments (`apps/api/src/modules/payments`) | `payment-provider.ts` is the interface; `simulator.provider.ts`, `simulator.signature.ts`, `simulator.service.ts` and `simulator.controller.ts` are the simulator and its page's two routes; `webhook.controller.ts` is the one route a provider calls; `payments.service.ts` starts a payment, takes in a provider's message once, marks a payment that cannot be used, and makes and sends refunds within what was received; `payments.worker.ts` delivers the simulator's messages and the refunds |
| Orders (`apps/api/src/modules/orders`) | `order-transitions.ts` holds every step of an order, each a conditional update with its history line; `orders.service.ts` gained the list, paying, the summary and cancelling a paid order; `orders-admin.service.ts` and `orders-admin.controller.ts` are the order desk; `returns.service.ts` is the return from request to refund; `order-mailer.ts` writes the six emails, once each; `order-view.ts` turns stored rows into what is shown |
| Stock and cart | `StockService.secure` keeps an order's holds without a time limit, all or none; `CartService.removeOrdered` takes what was ordered out of the cart when the order is paid for. Neither module was rewritten |
| Database | Migrations `20261220084745_payments_order_lifecycle` and `20261220104024_returns_keep_their_lines`: `payment_attempts`, `provider_events`, `refunds`, `shipments`, `order_documents`, `returns`, `return_items`, `notifications`; the new order states and the trigger that allows only the listed steps; the check that keeps refunds within what was received; the rules that keep a summary, a provider's message and a return's lines as they were written |
| Shared shapes (`packages/contracts`) | `payments.ts`, `fulfilment.ts` and `orders-admin.ts`, new; `checkout.ts` gained the order's states, payment and shipment; `problem.ts` gained `WEBHOOK_SIGNATURE_INVALID`, `PAYMENT_UNAVAILABLE` and `REFUND_EXCEEDS_PAYMENT`; `audit.ts` the nine new actions |
| Settings | `PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_TOLERANCE_SECONDS`, `PAYMENT_SIMULATOR_LATE_SECONDS`, `RETURN_WINDOW_DAYS`, each with a default; a new key derived from `APP_SECRET` signs the simulator's messages |
| Buyer's pages (`apps/web/app/routes`) | `sandbox-payment.tsx` (the simulator's page), `payment-result.tsx`, `order-confirmation.tsx`, `account-orders.tsx`, `account-order.tsx`, `account-order-summary.tsx`, `account-returns.tsx`, `account-return-new.tsx`, new; `checkout-order.tsx` rewritten around "Pay now" |
| Staff's pages | `admin-orders.tsx`, `admin-order.tsx`, `admin-shipments.tsx`, `admin-returns.tsx`, `admin-return.tsx` |
| Components and helpers | `components/checkout/order-progress.tsx`, `components/admin/orders.tsx`, `lib/orders.ts`, `lib/orders.server.ts`, `lib/orders-admin.server.ts`, `lib/order-lists.ts`; the strip above the header, the footer, the help page and the policy texts now say that payments are simulated |
| Browser tests (`e2e`) | `payments.spec.ts`, new; `shop.ts` gained `simulatePayment`, `payFor`, `waitForOrder` and `deliverOrder`; layout, access, links, navigation, cart, storefront, status and the indexing set-up brought up to the new pages |

Of the planned addresses, 13 still answer with a labelled "Planned" page: Phase 8 built eight of the 21 that were left, as thirteen pages.

### Checks that ran

All on 20 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed on the final code, in 442 seconds, on a test database emptied just before. It ran three times as a whole in the phase and passed each time: once before the browser tests of this phase had run (2,070 tests); once after the changes those led to and after the one API test that the switch-off checks led to (2,071 tests, 572 seconds); and once more after the last change to the browser tests' set-up, which is the run counted here. While the phase was being built, single test files were run many times, and tests failed and were put right along the way; those part-runs are not counted. One of them left a mark: a test showed that the database allowed a line of a return to be rewritten, which is why the phase has a second migration |
| Formatting, lint, typecheck | All files match; no lint errors or warnings; contracts, API, web app and server, and browser tests typecheck. `npm run format:check` was run once more after this file was written |
| Unit and integration tests | 2,071 passed, none failed: contracts 287 in 11 files (19 more than at the end of Phase 7; one file new, for payments); API 967 in 43 files (86 more; four files new: `payments.int-spec.ts` with 49 tests and `returns.int-spec.ts` with 13, which run against the test database, and the unit tests of the simulator's signature and of what an order's page is told); web 817 in 39 files (129 more; eight files new: the order's progress, the order desk's components, the forms of the buyer and of staff, the lists, what the pages say about an order, and the server functions for the buyer and for staff) |
| Production build | API and web app built |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`): 1,014 tests, 973 passed, 41 skipped by design (tests written for one width only), none failed, 39.5 minutes. Desktop and phone run 388 tests each, the two middle widths 98 each, the API-down set-up 34 and the indexing-on set-up 8. That is 88 more than in Phase 7: the 6 tests of `e2e/payments.spec.ts` at two widths, eighteen new kinds of page at four, one test without scripts at two, and one added to the link tests, which run at desktop width. **Two full runs before it failed, each in one test** (see the next row). The run with four browsers was not tried again: the antivirus that made it fail in Phase 4 is still installed |
| Browser runs that failed, and what was done | Three full runs and three part-runs. **Part-run 1** (the new file at desktop width, 6 tests; 3 failed, 4.1 minutes), all three in what the test expected, not in the pages: a badge's text is written in ordinary letters and shown in capitals, and the test read what is shown; a second request to cancel a cancelled order is answered as the first was (and nothing is refunded twice), where the test expected a refusal; and the page that waits for the provider stops asking once its order is closed, where the test expected it to show a late payment by itself (now known issue 61). The test was corrected in each. **Part-run 2** (the file at desktop and phone width, 12 tests): all passed, 4.1 minutes. **Full run 1** (1,014 tests: 972 passed, 41 skipped by design, 1 failed, 54.3 minutes): the browser's tab crashed during the accessibility scan of an order's page in the long payment test at phone width ("Target crashed"). The page's picture from that moment is sound, and the servers' logs of the run hold no error. The machine was slow at the time: a check of line endings had been started beside the run as a loop of several hundred small programs, and the run took 54 minutes where the others took 36 to 40. No file was changed; the check of line endings was done another way, and the whole suite was run again. **Full run 2** (972 passed, 41 skipped, 1 failed, 35.8 minutes): **a weakness in a test of this phase.** The test of a late payment looks at the waiting page, cancels the order and expects the page to say "cancelled" before the provider's late report arrives. The report came 8 seconds after it was chosen, and this time it arrived before the page had asked again, so the page went straight to "a payment was received that could not be used". Both are right answers of the store; the test had assumed an order of events that 8 seconds did not guarantee. The test servers' "late" report now comes after 20 seconds (`playwright.config.ts`, `e2e/shop.ts`). **Part-run 3** (the file at both widths, 12 tests): all passed, 5.2 minutes. `npm run check` and the full suite were then both run again from the start; **full run 3** is the one counted above |
| Layout at four widths | 98 kinds of page (18 of them new), each at 360, 768, 1024 and 1440 pixels: loads without unexpected console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 392 tests, all passed. The new kinds: the simulator's page, a failed payment, the confirmation, the order summary, a delivered order, the list of orders, the return form, the list of returns, the two lists when empty, the desk's list of orders with and without a match, the shipments, the returns, an order and a return as order staff see them, an order as support staff see it, and the desk refused to staff without the role |
| Screenshots looked at by a person's eye | Thirteen of the 110 new screenshots (19 of the payment tests at desktop and at phone width, and the eighteen new kinds of the layout pass at four widths) were looked at. Four are from the final run: an order as order staff see it and the buyer's returns at 768 pixels, a return as staff see it at 1024, and the desk's list of orders at 360. Five are from part-run 1, at desktop width: the simulator's page, an order with "Pay now", a sent order, a paid order on the desk, and the order summary. Four are from part-run 2, at phone width: an order with a payment under review on the desk, an order cancelled before a late payment, the return form, and the simulator's page. The simulator's page has six buttons and no field; the summary says that it is not a tax invoice and that the store's name is not a legal name; every sample line and total carries its label; the desk's tables scroll inside their own frame on a phone. Nothing was cut off, overlapping or out of place, and nothing was changed after looking. One thing noted and left: in a narrow column, a line's amount stands on a row of its own under its price (the order lines of Phase 7). The other 97 were checked by the automated layout rules only. The picture Playwright took when the tab crashed in full run 1 was looked at as well |
| Paying, the order desk and a return through the real pages | The browser tests, at desktop and phone width (`e2e/payments.spec.ts`, 6 tests, each with a shop of its own, one after another). A buyer presses "Pay now", lands on the simulator's page (which has no field for a card or anything else), chooses "Payment succeeds", and sees the order confirmed with its payment reference; in a second browser order staff find it on the desk, start packing, hand it to a carrier and mark it delivered, and the buyer's page follows each step; the buyer opens the order summary, asks to return 2 of 3 packs, staff accept and receive them, and ₹420 is refunded and shown as refunded; five emails arrive. A payment that fails and one left unfinished take nothing, and no address makes the order look paid; a payment reported twice confirms once; the paid order is cancelled by its buyer, refunded in full once, and its packs are back on sale. A payment of another amount confirms nothing: the buyer is told it is being checked, support staff can read the order and are refused the refund, order staff refund it with a reason. A payment reported 20 seconds late, after the buyer cancelled, leaves the order cancelled, is shown as received, and is refunded by staff once; an amount added to that request by hand changes nothing. Another account gets "Page not found" for the order, its summary and its return form, and a customer gets 403 for the desk. Three forged provider messages are refused and confirm nothing. One more test, without scripts (`e2e/no-script.spec.ts`): "Pay now", the simulator's button and "Check again" are ordinary forms and links, and the order is confirmed |
| Tests that really test | Twenty-four rules were switched off on purpose, one at a time, and the API tests named for each were run (`payments.int-spec.ts`, `returns.int-spec.ts`, and where they apply `inventory.int-spec.ts`, `checkout.int-spec.ts` and the unit tests of the signature). Every file was restored and compared with its original by checksum. **Twenty-one made tests fail at once; three did not, and each was followed up.** **The provider's messages:** the signature not checked, 1 failed; the age of a message not checked, 3 (two of them unit tests); a message filed under a new id every time, 4; a payment already received taken in again, 1; amount and currency not compared, 3. **Confirming an order:** an order that is closed or already paid for confirmed again, 1; an order confirmed although its hold is gone, 1; part of an order's holds enough to keep its stock, 3; what was ordered left in the cart, 1; an email sent at every delivery of its event, 1. **Paying:** an order paid for again after a payment came in, 1; a simulator page used twice, 1. **Refunds and cancelling:** staff refunding a payment that paid for an order still standing, 1; support staff allowed to refund, 1; a paid order cancelled without a refund, 5; cancelled without giving its stock back, 3. **Ownership:** the order's lock not looking at the owner, 4 in three files; the summary read without its owner, 1; a return read without its owner, 1. **Returns:** more packs than were ordered, 3; a return after its time, 1. **The three that passed at first.** *The bound of a refund taken out of the statement that counts it:* no test failed, because no route can ask for more than is left (the amount is worked out under the order's lock) and the database's own check stands behind the statement. A test was added that asks the service directly for more than was received and for nothing, and expects the statement's refusal; with the bound out again, that test fails. *A return of an order that was not delivered,* and *the buyer cancelling an order that is being packed:* each rule is kept in two places (the return also has no window until delivery; the buyer's cancellation is refused by the order service and again by the step itself), so one switched off changed nothing. With both places switched off, the test of each fails |
| Migrations | The two migrations of this phase are recorded as applied in the development database (read from its migration table: eight migrations, all finished). The test database's container was restarted before the final runs, which emptied it; `npm run check` then applied all eight migrations in order to the empty database, and an API test compares the result with the Prisma schema. The rules the database keeps by itself (an order takes only the listed steps and never one back; a payment's refunded figure stays between nothing and what was received; a summary is not rewritten or removed; a return's lines are not rewritten, and cannot name more packs than the order's line has) are exercised by tests that write to the database directly (`payments.int-spec.ts`: "is refused by the database for a step an order cannot take", "is never more than was received", "the order summary"; `returns.int-spec.ts`: "is refused by the database for more packs than a line has, and is never rewritten") |
| The servers' own logs during the browser run | Read after the final run, at the level the test servers log (warnings and errors). No error-level line, and no answer of 500 or above. The 894 warning-level lines are all answers the tests ask for: 400 (18), 401 (170), 403 (310), 404 (278), 409 (36), 410 (12) and 422 (70). Twelve of the 401s are the forged provider messages at the webhook. No line holds an email address, a password, a cookie, a token, a query string, a word that was searched for or a PIN code, and a request line holds nothing but method, path, status and duration, so no amount and no address; the word "password" appears only in the paths of the password routes. The made-up reference with which a test tries to open the simulator's page stands in a path, as a real one would at a lower log level (known issue 68). One Node warning from the database driver, once (known issue 31). The logs of full run 1 read the same way |
| Search for credentials in the committable files | 556 files that hold text. Nothing in the files of this phase: the hits are in the same fifteen files as at the end of Phase 7, all reviewed in Phase 3 (the local database password, the example secret and the demo password in `.env.example`, the throwaway password in the CI file, and made-up values inside tests). The key that signs the simulator's messages is derived from `APP_SECRET` and is in no file. The browser bundle (146 files, 1,363 kB) holds no setting of the server |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages (the only unmet entries are optional ones for other platforms, as before). No package was installed in this phase |
| Line endings | None of the 557 committable files that hold text has Windows line endings (558 files in all) |
| Links and file paths in the documentation | 249 links and 545 file paths written in the Markdown files, and 1,141 file names written without their folder, were checked against the repository. All lead to something that exists, with the two exceptions known since Phase 4, neither of which is meant to be a file in the repository: the media folder of the development server, which Git ignores, and the robots address, which the server answers. Run after this file was written |
| `npm run db:seed` on the development database | Run once, after the first full browser run, on the development database as Phases 4 to 7 left it. It added the two new demo accounts (nine now, counted in the database) and reported every other group as already there |
| The pages on the development server | Once, on the final code, between the two full browser runs. On `npm run dev`, with the sample data, `.env` as it was (so with the defaults of the four new settings), a made-up buyer and the demo order staff, at 1440 and at 360 pixels, driven by a script through the real pages: an order for two packs of a sample product; "Pay now"; the simulator's page; "Payment fails" and the result page; "Try again"; "Payment succeeds" and the confirmation; the list of orders, the order and its summary; the cart, empty again; the order desk, the order, "Start packing", "Hand to the carrier", "Mark as delivered"; the list of shipments; the delivered order; a return of one pack, accepted and received by staff and shown to the buyer as refunded; then a second order with a payment of another amount: "a payment was received that could not be used", "Needs attention (1)" on the desk, the refund by staff with a reason, and the order cancelled by its buyer. 40 screenshots, six of them looked at (the confirmation, the desk with an order that needs attention and the refunded return at desktop width; the delivered order, the summary and the payment under review at phone width): every sample line carries its label, the summary says that it is not a tax invoice, nothing is cut off. No console error and nothing wider than the window on any of the 40. The five emails of each first order and the refund email of each second one were in the mail catcher. The script's first start failed with a 502 because the API was restarting, as it does once after `npm run dev` starts (known issue 10); it was started again. One thing seen: at desktop width the desk's table of orders is wider than its frame and its last column is reached by scrolling inside the frame (known issue 69) |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run |
| A clean copy: the committable files in an empty folder, `npm ci`, then both commands | Done at the end of Phase 3; not repeated, as no package was installed in Phases 4 to 8 | A file that the working folder has and Git would not get would show only there |
| A real payment provider, in test mode or live | None is chosen (D5), and it needs the owner's approval and test keys | Everything about payment was shown against the simulator of this repository, which was written by the same hand as the code that listens to it. A real provider's message format, its retries, its timing and its refunds have never been met |
| A refund refused by the provider, through the pages | The simulator accepts every refund | The API test posts a signed "refund failed" message and checks that the amount counts as not refunded again; no page was seen in that state |
| An order waiting its real fifteen minutes; a return window of seven real days | The API tests move the stored times; the browser tests run with a window of 90 seconds | The timers were watched at 90 seconds and at 20 seconds (the "late" report), through the worker of the browser run |
| Two workers, or two API processes, as separate processes | As in Phases 6 and 7 | A provider's message arriving twice at the same moment, two refunds at the same moment and two cancellations at the same moment are tested inside one process, where the database's locks and unique indexes do the work they would do between two |
| Real email | No provider is chosen (D10) | The six order emails were read in the local mail catcher by the tests (subjects and counts); nobody judged their wording or looked at them in a mail program |
| Many orders, many payments, load | The tests' own records | The order desk's list comes 25 to a page; nothing was timed with thousands of orders. Performance is Phase 11 |
| Tax, a tax invoice | None is approved (D6) | The summary states no tax. A document with tax has never been produced |
| Printing the order summary | Not tried | The "Print" button calls the browser's print dialogue; what comes out of a printer was not looked at (known issue 67) |
| A hosted PostgreSQL | The standard Docker image only | As in Phases 4 to 7. This phase needs no further extension |
| `npm run test:e2e` with its usual four browsers | The antivirus that made it fail in Phase 4 is still installed | The run with two is the same build, the same tests and the same limits; CI's first run should confirm it |
| A security review by someone else | Phase 12 | This phase's tests, and the simulator they pay with, are written by the same hand as the code. The webhook route is the first route of the store that a stranger is meant to call; it deserves the first outside look |
| Screen reader pass; 200% zoom; high-contrast mode; a real phone; Firefox and Safari | As in Phases 2 to 7 | axe and the keyboard tests are automated; they do not replace a person |
| `npm run db:reset`; load, backup and restore | As in Phase 1 | |

### Gate result

Every payment below is simulated. "Switched off" refers to the row "Tests that really test" above.

| Gate item | Result | Evidence |
|---|---|---|
| Successful payment | Pass | A buyer is sent to the provider's page for the order's own total, and the request names no amount; the provider's signed message confirms the order once, keeps its goods, writes its summary, takes what was ordered out of the cart and sends one email (`payments.int-spec.ts`, "beginning to pay" and "a payment that succeeds"). Browser, at desktop and phone width: pay on the simulator's page, see the order confirmed, and follow it through packing, dispatch and delivery in a second browser signed in as order staff (`e2e/payments.spec.ts`, the first test). With what was ordered left in the cart, a test fails; with an email sent at every delivery, a test fails |
| Failed payment | Pass | A failure reported by the provider leaves the order waiting, takes nothing and lets the buyer try again; a failure reported after the payment was received does not undo it (`payments.int-spec.ts`, "a payment that fails or is not finished"). Browser: "The payment did not go through", "Nothing was taken", no page says "paid", and the confirmation address of the unpaid order leads back to the order (`e2e/payments.spec.ts`, the second test) |
| Expired payment | Pass | An attempt the provider closes unfinished reads as not finished; an order nobody pays for lapses with its attempt and gives its goods back; a payment that arrives after that does not bring the order back (`payments.int-spec.ts`, "a payment that fails or is not finished" and "a payment that arrives late"). Browser: the simulator's "expires unfinished", in the second test |
| Duplicate payment message | Pass | The same message again, the same message twice at the same moment, the simulator's "reports it twice", and a second message with another id about the same payment: one confirmation, one summary, one email, one history line each time (`payments.int-spec.ts`, "a message that arrives more than once", five tests). Browser: reported twice, confirmed once, one email (`e2e/payments.spec.ts`, the second test). With each message filed under a new id, 4 tests fail; with a payment that was already received taken in again, 1 |
| Delayed payment | Pass | A payment reported after the order lapsed or was cancelled confirms nothing, is marked "received late", written to the audit log and kept for staff to refund; one reported just after the time, while the goods are still held, confirms; one whose goods are no longer held lapses the order instead; a second payment for an order already paid for is kept apart (`payments.int-spec.ts`, "a payment that arrives late", six tests). Browser: the buyer cancels while a payment is on its way, the report arrives 20 seconds after it was chosen, the order stays cancelled, its page says what was received, and order staff refund it (`e2e/payments.spec.ts`, the fourth test). With a closed order confirmed again, a test fails; with an order confirmed although its hold is gone, a test fails |
| Mismatched payment | Pass | A payment of another amount, or in another currency, confirms nothing, is marked for review with both figures in the audit log, blocks a second payment for the order, and is refunded whole by order staff with a reason (`payments.int-spec.ts`, "a payment whose amount is not the order's", three tests). Browser: the buyer is told that a payment is being checked, support staff can read and not refund, order staff refund (`e2e/payments.spec.ts`, the third test). With the comparison switched off, 3 tests fail; with a second payment allowed after one came in, 1 |
| Cancellation | Pass | A paid order is cancelled by its buyer until packing begins and by staff, with a reason, until it is sent; its goods are given back once and its payment refunded in full once, also when the buyer and staff cancel at the same moment; a second request to cancel changes nothing (`payments.int-spec.ts`, "cancelling an order that was paid for"). An unpaid order is cancelled as in Phase 7 (`checkout.int-spec.ts`, "cancelling"). Browser: `e2e/payments.spec.ts`, the second test. With the refund left out, 5 tests fail; with the stock not given back, 3; with the buyer allowed to cancel during packing (both places), 1 |
| Refund bounds | Pass | No request names an amount: a refund request is a reason, a return request is lines and packs, and an amount that is sent is dropped (the contracts' `payments.spec.ts`); a payment is never refunded beyond what was received, whoever asks and however many at once; the statement that counts a refund refuses, and the database's own check refuses the figure after it; a refund the provider refuses counts as not refunded again; all returns of an order together never refund more than was paid (`payments.int-spec.ts`, "what can be refunded", five tests; `returns.int-spec.ts`, "never refunds more than was paid, over every return of an order" and "is refunded once when the goods are received twice at the same moment"). Browser: an amount added to the refund request by hand changes nothing, and a second refund is refused (`e2e/payments.spec.ts`, the fourth test). With the bound out of the statement, the test added for it fails; with support staff allowed to refund, a test fails; with staff allowed to refund a payment that paid for a standing order, a test fails |
| Stock reservation and release | Pass | The goods of an order are held from the moment it is placed; a payment keeps the hold without a time limit, all of the order's holds or none; the sweep then passes it over; dispatch takes the packs out of the count with a line of history; cancelling a paid order gives them back once; an unpaid order still lapses and releases (`inventory.int-spec.ts`, "keeps a hold for an order that was paid for"; `payments.int-spec.ts`, "confirms the order, keeps its goods for it", "lapses the order instead when its goods are no longer held", "takes the goods out of stock when the order is sent", "gives the goods back and refunds the payment in full, once"). Browser: the product page of the test's shop says "Out of stock" while the paid order holds the last packs and "In stock" after it is cancelled (`e2e/payments.spec.ts`, the second test). With part of an order's holds counted as enough, 3 tests fail |
| Invoice snapshot | Pass, for the order summary | The summary is written when the order is paid for, with its own number, and never changes: a later change of the product's price and the emptying of the buyer's address book do not reach it, and the database refuses a change to the row; an order that was not paid for has none (`payments.int-spec.ts`, "the order summary"). Browser: the summary page with the order's lines, addresses and total, "not a tax invoice" (`e2e/payments.spec.ts`, the first test). There is no tax invoice to check (D6) |
| Customer data isolation | Pass | Another account cannot see, pay for, cancel or summarise an order, nor ask for, list or read a return: each is "not found", the same as one that does not exist; a customer and staff without the role are refused the order desk; support staff read and do not change (`payments.int-spec.ts`, "one buyer and another", "needs the order's own buyer", "the back office"; `returns.int-spec.ts`, "one buyer and another"; `access.int-spec.ts`). Browser: `e2e/payments.spec.ts`, the fifth test; `e2e/access.spec.ts` for the new private addresses. Each of three ownership rules switched off made tests fail (4, 1 and 1) |
| A webhook retry creates no duplicate order, payment or message | Pass | See "Duplicate payment message"; in addition, the worker delivering an order's event a second time sends one email, because the message is recorded under the event's id (`payments.int-spec.ts`, "sends one email when the worker delivers an order's event a second time"). See the switch-off checks of the row above |
| No fake payment success | Pass | A message without a signature, with a wrong one, with one made for another body or signed too long ago is refused with 401 and nothing of it is stored; no route of the buyer or of staff marks an order as paid; the simulator's page only makes the simulated provider send its message (`payments.int-spec.ts`, "a message that is not the provider's", "is reported by the simulator's page only through the provider's message"; `payments.spec.ts`). Browser: three forged messages confirm nothing, the addresses that would mark an order paid do not exist, and the real simulated payment then confirms (`e2e/payments.spec.ts`, the sixth test). With the signature not checked, a test fails; with the age of a message not checked, 3; with a simulator page usable twice, 1 |
| Both commands of the repository rules | Pass, with a condition | `npm run check` passed on the final code. `npm run test:e2e` passed on the final code with two browsers at a time, not with its usual four: same build, same 1,014 tests, same limits. Two full runs before the final one failed in one test each, for the reasons given under "Browser runs that failed"; after the second, the set-up of one test was changed and both commands were run again from the start. The reason for two browsers is the one recorded in Phase 4 (an antivirus on this machine); a run with four browsers on a machine without it, or CI's first run, should confirm it |

Phase 8 gate: **passed**, with the condition in the last row, and for payments that are simulated. What stays open does not block Phase 9: the owner's choice of a payment provider and its test keys (D5), without which nothing here has met a real provider; the owner's word on the defaults this phase was built at (D6, D8, D9) and on the three decisions it raised (D27 to D29); the first real CI run; a browser run with four browsers; and the owner's review of ADR 0021 and of the new pages.

### Mocked, sandbox-only or provisional

- **Every payment and every refund is simulated. No money moves, and none can.** The only payment provider is the simulator of this repository: a page with six buttons, one for each thing a provider can report. It asks for no card, bank or UPI detail. Every page that mentions a payment or a refund says that it went through a simulator. Production refuses to start with it, and with `PAYMENT_PROVIDER=none` nothing can be paid for.
- **No real provider has been called, in test mode or otherwise** (D5). The adapter interface, the signed message, the once-only processing and the comparison of amounts are built as a real provider needs them, but the first real adapter will be the first proof. The way the simulator signs (time and HMAC in one header) follows the common pattern; a real provider's own format is that adapter's work.
- **The order summary is not a tax invoice**, and says so. Tax is zero and "Not shown" (D6). The summary names the store by its placeholder trading name and says that this is not a legal name (D12).
- **The emails go to the local mail catcher only** (D10). Their wording is a first draft.
- **The return window (7 days), what a return refunds (the goods, not the delivery charge) and who may refund (one member of order staff)** are working values (D8, D9). The returns policy page is still a draft the owner has not approved (D26).
- **The cancellation rule** (the buyer until packing begins, staff until dispatch, always the whole amount) is a default (D27).
- **Carrier and tracking reference are what staff type.** No carrier is connected; nothing is tracked and no delivery time is stated.
- **The products, prices, stock and delivery charges an order is made of are still the sample data of Phases 4 to 6**, labelled "Demo" on every line, on the summary and in the back office.
- **The two new demo staff accounts** exist only where `DEMO_USER_PASSWORD` is set, which staging and production refuse.
- The browser tests run with a payment window of 90 seconds and a "late" report after 20 seconds, set in `playwright.config.ts` only.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| ADR 0008: a local simulator first, then Razorpay's test mode | The simulator only. A real provider's test mode needs the owner's approval and test keys (D5), and is one new adapter | ADR 0021 section 1 |
| The API contract: `POST /payments/session`, `POST /webhooks/payment` | `POST /me/orders/:id/payment` (a payment belongs to an order of the caller's, so the order is in the address and nothing is in the body) and `POST /webhooks/payments/:provider` | API_CONTRACT, ADR 0021 sections 1 and 2 |
| The first data model: `invoices` and `invoice_lines`; payment state `authorised`; order state `exception` | One `order_documents` row for an order, shown with the order's own lines, which already cannot change. No `authorised` (the simulator, like most hosted pages, reports a finished payment). No `exception`: what is wrong is a payment, and it is the payment that carries the review reason | ADR 0021 sections 5 and 9, DATA_MODEL |
| ADR 0019 and the Phase 7 notes: a payment commits the order's hold as a sale | A payment keeps the hold without a time limit; the sale is written when the order is handed to the carrier. Until then a cancellation gives the stock back by releasing a hold, with no "un-sale" | ADR 0021 section 6, decision D29 |
| The API contract: `/admin/refunds*`, `POST /me/returns` | A refund has no route of its own that takes an amount: it follows from a cancellation, a received return or a payment under review (`POST /admin/payments/:id/refund`). A return is asked for under its order: `POST /me/orders/:id/returns` | API_CONTRACT, ADR 0021 sections 7 and 11 |
| The UI specification: `/order-confirmation/:id` "can lead to or replace" `/checkout/order/:id` | Both exist. The order's page is where an order waits and is paid for; the confirmation page is shown once it is paid, and each sends the buyer to the other when the order is in the other's state | UI_UX_SPEC section 16 |
| Known issue 58: a countdown with the payment page | Not built. The result page asks the server every three seconds while a payment is awaited, and the time is still shown as a time | Known issue 58 |
| Known issue 4: a clean-up job and an alert "with order notifications" | Not built. Order notifications were; the clean-up and the alert moved to Phase 12 with the other alerts | Known issue 4 |
| One migration for the phase | Two: a test showed that the database allowed a return's line to be rewritten, and the second migration closes that | ADR 0021 |
| Demo accounts: seven | Nine: order staff and support staff were needed to try the desk | DEVELOPMENT |

No package was installed in this phase.

### Files

Nothing has been committed. The repository now holds 558 files that would be committed, against 497 at the end of Phase 7.

| Area | Files now | What Phase 8 added or changed |
|---|---|---|
| `apps/api` | 234 | New: the `payments` module (thirteen files) and, in the `orders` module, `order-transitions.ts`, `orders-admin.service.ts`, `orders-admin.controller.ts`, `returns.service.ts`, `order-mailer.ts`, `order-view.ts` and its test, and `order.events.ts`; the seventh and eighth migrations; `payments.int-spec.ts`, `returns.int-spec.ts` and a test helper that posts provider messages. Changed: the Prisma schema, the settings schema, the keys, the application module and the worker, `configure-app.ts` (the raw body of the webhook route), the orders service and controller, `StockService` (`secure`), `CartService` (`removeOrdered`), the audit service, the demo accounts, and the inventory, checkout and staff tests |
| `apps/web` | 212 | New: thirteen route files (eight for the buyer, five for staff), `components/checkout/order-progress.tsx`, `components/admin/orders.tsx` with their examples, `lib/orders.ts`, `lib/orders.server.ts`, `lib/orders-admin.server.ts`, `lib/order-lists.ts`, and eight test files. Changed: `checkout-order.tsx` (rewritten), the checkout, product and help pages, the header, the footer, the policy texts, the form schemas, the route list and table, the navigation, the design-system page, and the older test files of the layout, the planned page and the route table |
| `packages/contracts` | 33 | New: `payments.ts`, `fulfilment.ts`, `orders-admin.ts` and a test. Changed: `checkout.ts` and its test, `problem.ts`, `audit.ts`, `inventory.ts`, `index.ts` |
| `e2e` | 26 | New: `payments.spec.ts`. Changed: `shop.ts`, `settings.ts`, layout, access, links, navigation, cart, storefront, status and the indexing set-up |
| `docs` | 33 | New: ADR 0021. Updated: this file, the plan, traceability, the development guide, the UI specification, the API contract, the data model, the ADR index and the status line of ADR 0008 |
| Root and the rest | 20 | Changed: `AGENTS.md`, `README.md`, `.env.example`, `playwright.config.ts` |

### Changes outside the repository

Made on this machine during Phase 8:

- The development database took the two migrations of this phase. It still holds what the walk by hand of Phase 7 left (four made-up accounts and two cancelled orders). `npm run db:seed` was run once and added the two demo staff accounts. The walk through the pages then left two more made-up accounts (`walk.…@shop.example`), each with an address and two orders: one delivered, with one of its two packs returned and refunded, and one cancelled after a payment of another amount was refunded. All four were simulated payments. The stock record of the sample hex bolt is four packs lower, because a sent order takes its packs out of the count and the returned packs were not put back. An order cannot be deleted, by design, so these stay until the development database is next reset; they hold no real person's details
- The test database was emptied several times by restarting its container: before the final runs and before the switch-off checks. Each run set it up again from the eight migrations and the seed. The development database was not touched by that.
- `npm run dev` was started once, for the walk through the pages, and stopped afterwards. Nothing was left listening on ports 3000, 3100, 4173 to 4175 or 5173 (looked at after it was stopped). The mail catcher holds the mails of the walk until its container is restarted
- For the long runs, the same small script as in Phases 3 to 7 asked Windows not to go to sleep. It changed no power setting and was ended after the last run.
- `.env` was not changed: the four new settings have defaults, and `.env.example` lists them.

## Phase 7

### Goal and scope

Let a buyer choose goods and place an order for them, with the server as the only authority on what the order costs: a cart for a visitor and for an account, which come together at sign-in; quantities that keep to each size's minimum, step and quantity prices; prices worked out again on every read; a checkout where the buyer chooses an address and a delivery method and sees the order exactly as it would be placed; and an order that is placed in one transaction with a hold on its stock, once for one request, with a copy of every price, name and address it was placed with. When a price or the stock changes between the page and the press, nothing is ordered, the page explains, and the buyer must agree again.

Not in scope, and not built: paying for an order, order emails, the order pages of the account and the staff's view of orders (Phase 8); tax (decision D6 is open, so tax is zero and every page says that none is shown); prices for verified businesses, company addresses and quotations (Phase 9). An order placed in this phase waits for payment, then is cancelled by its buyer or lapses; nothing can mark it paid.

Requirements touched: FR-05 (built and verified), FR-09 (built and verified up to the payment step, which is FR-10), FR-06 (completed: the check in the cart, the charge in the order and the block at checkout), FR-12 (completed on the order's side: the order and its hold are one transaction; the sale on payment is Phase 8), FR-07 (the cart follows the sign-in), NFR-01, NFR-03, NFR-04 and NFR-06 (kept true for the new pages, routes and records). See [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). The decisions are in [ADR 0020](adr/0020-cart-checkout-and-orders-as-built.md); the screens are in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 15; the endpoints are in [API_CONTRACT.md](API_CONTRACT.md); the tables are in [DATA_MODEL.md](DATA_MODEL.md).

Two decisions the phase needed were not answered, so each was built at its recorded default and can be changed: **D24**, a size with no stock record cannot be ordered; **D6**, no tax.

### Checklist

Each line is a deliverable from the Phase 7 prompt or from the Phase 7 backlog row.

- [x] Guest cart: a visitor's cart is named by a random token in a cookie that scripts cannot read; the database keeps only the token's hash; the cart is kept for 30 days after its last addition.
- [x] Authenticated cart: one cart for an account, made on first use, read and changed only by that account.
- [x] Cart merge on sign-in: after a completed sign-in the visitor's cart goes into the account's; a size in both keeps the larger quantity; it happens once, never fails the sign-in, and can be asked for from the cart page if it did not happen.
- [x] Quantity controls respecting packs, minimums and price tiers: a quantity must be a whole number of packs, at least the size's minimum and on its step, and at most 9,999; the price of a pack is that of the quantity band the number falls in; the product page and the cart say the rule and refuse a number that breaks it, in words.
- [x] Current server pricing: no price is stored to be charged; every read of the cart and the checkout prices each line from the offer as it is now; a line whose price has changed since the buyer last saw it says so, with both prices.
- [x] Address selection: the buyer chooses the delivery address and the address the bill goes to from their own address book, or adds one and comes back; another account's address is refused.
- [x] Configured shipping estimates: the cart says what delivery to a PIN code costs, and the checkout what it costs to the chosen address, from the methods, parcel limits and charges staff set, for the whole cart's weight, longest pack and value. No time is stated and nothing is "free".
- [x] Approved tax fields: none is approved (D6), so tax is zero, the order has a column for it, and every total has a row that says "Not shown" and that this is not a tax invoice.
- [x] Order summary: lines, goods total, delivery with the method, tax row and total, on the checkout and on the placed order, every figure from the server.
- [x] Checkout validation: the server lists what stands in the way of the order (an empty cart, a line that cannot be ordered, no address, a place the store does not deliver to, no method that can take the order, a method not chosen or no longer available, an order already waiting), and gives a hash of the order only when nothing does.
- [x] All totals in integer minor units, recalculated on the server: paise as whole numbers from the cart to the stored order; the database checks that a line's amount is its price times its packs and that the total is the sum of its parts.
- [x] Idempotency: placing an order needs a key; the same key again answers with the order already placed; the same key for another order is refused; the same request arriving several times at once places one order.
- [x] Immutable price, address and SKU snapshots: an order copies every code, name, pack, price, amount and both addresses; the database refuses a change to them, a step back in status and a deletion.
- [x] Pending order and reservation created atomically: the order, its lines, its history and the hold on its stock are one transaction; if the stock cannot be held, there is no order.
- [x] If price or stock changes, explain and request explicit reconfirmation: the order is refused, the page shows it as it now is with the reason, and the tick box for the terms is empty again.
- [x] Checkout progress persisted safely: the buyer's choices are kept with the cart on the server, so a checkout that was left is found again, on any device the buyer signs in on.
- [x] Usable recovery states: an empty cart, a line that can no longer be ordered, a visitor's items waiting to be added, no address, an address not delivered to, an order already waiting, an order that lapsed or was cancelled (the cart is kept, so it can be ordered again), and the cart or the checkout when the API cannot be reached.
- [x] An order waits for a stated time and then lapses, giving its stock back once: when it is next read, when its buyer next orders, or when the worker finds it.
- [x] The buyer can cancel an order that is waiting; its stock is given back once however often it is asked.
- [x] No payment is marked successful from frontend state: there is no paid state in the contract or the database, no route that takes a status, and no page that says "paid"; an order page shows what the server holds whatever the address says.
- [x] The header shows how many lines the cart holds.
- [x] Each new component has a working example on the design-system page.
- [x] Documents updated; ADR 0020 written; ADR 0005 marked as carried out.

Left out on purpose, and recorded under "Differences from the plan": availability on product cards and as a list filter, a delivery PIN code box in the header, an audit entry for the buyer's own cancellation, and an order email.

### What exists now

| Area | What it does |
|---|---|
| Cart (`apps/api/src/modules/cart`) | `cart.service.ts` finds the caller's cart, changes it under a lock, prices it on every read, marks lines that can no longer be ordered, merges a visitor's cart into an account's and removes carts whose time is over; `cart.pricing.ts` is the pure arithmetic; `cart.controller.ts` is the eight routes and the cookie |
| Orders (`apps/api/src/modules/orders`) | `checkout.service.ts` and `checkout.pricing.ts` work out the order as it would be placed, its issues and its hash; `orders.service.ts` places, reads, cancels and lapses orders; `order-number.ts` makes the reference; `orders.sweeper.ts` runs in the worker |
| Delivery (`apps/api/src/modules/delivery`) | `quoteBasket` and `basket.ts`: the methods and charges for a whole cart at a PIN code |
| Stock and catalogue | `holdableOf` says whether a quantity could be held by one warehouse; the catalogue exports the conditions for "on sale" that the cart uses. Neither was rewritten |
| Database | Migration `20261220044146_cart_checkout_orders`: `carts`, `cart_items`, `idempotency_keys`, `orders`, `order_items`, `order_status_history`; the constraints on owners, quantities and amounts; one active cart for an account and one waiting order for a cart; the triggers that keep an order as it was placed |
| Shared shapes (`packages/contracts`) | `cart.ts` and `checkout.ts`, new; `problem.ts` gained `CHECKOUT_CHANGED`, `CHECKOUT_NOT_READY` and `ORDER_OPEN` |
| Settings | `CART_GUEST_DAYS`, `ORDER_SWEEP_INTERVAL_MS`, each with a default; `STOCK_RESERVATION_TTL_SECONDS` is now also the time an order waits |
| Store pages (`apps/web/app/routes`) | `cart.tsx`, `checkout.tsx`, `checkout-order.tsx`, new; `product.tsx` gained "Add to cart"; the sign-in pages bring the cart along; the new-address page comes back to the checkout; the header shows the cart's lines; help, home and the delivery and privacy policy texts say what the store now does |
| Components | `components/checkout/order-parts.tsx`; `rereadWhenRefused` in `site/navigation-state.ts` |
| Browser tests (`e2e`) | `cart.spec.ts` and the helper `shop.ts`, new; layout, access, links, no-script, navigation, storefront, discovery, the API-down and indexing set-ups brought up to the new pages |

Of the planned addresses, 21 still answer with a labelled "Planned" page: Phase 7 built the two it was given, as three pages.

### Checks that ran

All on 20 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed on the final code, in 440 seconds, on a test database emptied just before. It ran three times at the end of the phase: it failed once, passed (484 seconds), and passed again after the one line of a browser test that the full browser run led to (see below); the last run is the one counted here. **The first attempt failed** (321 seconds): 2 of 881 API tests, on a freshly emptied test database, and neither was a fault in the code under test. One test of this phase ("holds at most 50 different sizes") filled a cart with 49 sizes taken from whatever the database held, and an empty database holds fewer; it now makes its own draft with 49 sizes. One test of Phase 5 ("never finds a draft") searched for a draft's code ending in `D75`; a search word may be the beginning of a word, and the random tag of another test's category began with `D75` in that run, so two published products were rightly found. It was a chance of about 1 in 4,096 in every run since Phase 5; the code now ends in `Q75`, which no random tag can begin with. Both files then passed alone on an empty test database (91 tests), and the whole command was run again from the start |
| Formatting, lint, typecheck | All files match; no lint errors or warnings; contracts, API, web app and server, and browser tests typecheck. `npm run format:check` was run once more after this file was written |
| Unit and integration tests | 1,837 passed, none failed: contracts 268 in 10 files (70 more than at the end of Phase 6; two files new, for the cart and the checkout); API 881 in 39 files (116 more; six files new: `cart.int-spec.ts` with 28 tests and `checkout.int-spec.ts` with 38, which run against the test database, and the unit tests of the cart's arithmetic, of the order's hash and totals, of the order reference and of the delivery charge for a whole cart); web 688 in 31 files (50 more; four files new: the parts an order is shown with, the cart's forms, the cart's server functions, and the rule that re-reads a page after a refusal) |
| Production build | API and web app built |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`): 926 tests, 886 passed, 40 skipped by design (tests written for one width only), none failed, 37.3 minutes. Desktop and phone run 362 tests each, the two middle widths 80 each, the API-down set-up 34 and the indexing-on set-up 8. That is 46 more than in Phase 6: the 10 tests of `e2e/cart.spec.ts` at two widths, five new kinds of page at four, two tests added to the older files at two, and one added to the API-down set-up at two. **The full run before it failed** (926 tests: 884 passed, 40 skipped by design, 2 failed, 35.2 minutes): one older test, at both widths, lists the groups of the design-system page and did not know the "Cart and order" group that this phase added. Its file had not been among those of the part-runs. Nothing was wrong in the page; the list was corrected, the file passed alone (38 tests), and both commands were run again from the start. The run with four browsers was not tried again: the antivirus that made it fail in Phase 4 is still installed |
| Browser runs that failed, and what was done | Two runs of part of the suite came before the full run. **First part-run** (the new file at desktop width, 10 tests; 2 failed): **a finding in the pages.** After the server refused an order because a price or the stock had changed, the checkout went on showing the order as it was before: React Router does not read a page's data again after an action that answers with an error. The buyer would have seen the reason beside an order that no longer existed, with the tick still in the box. The checkout, the cart and the product page now read their data again after a refusal (`rereadWhenRefused`), with a unit test of the rule, and both browser tests pass. **Second part-run** (nine files at all their widths, 626 tests; 599 passed, 23 skipped by design, 4 failed, 25.8 minutes). Two failures were one older test, at both widths, that still expected the cart to say that it was planned; it and the other older tests that described the store before it had a cart (in the storefront, discovery, navigation, API-down and indexing files) were rewritten for what the pages now do. The other two were time-outs in tests that pass otherwise, one of this phase and one of Phase 5, within the same minute: the test servers stopped answering for some seconds (a list of products took more than six seconds, with no error in the API's log), on a machine that the antivirus slows (known issue 36). Neither time-out came back: both tests passed in the two full runs that followed |
| Layout at four widths | 80 kinds of page (5 of them new), each at 360, 768, 1024 and 1440 pixels: loads without unexpected console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 320 tests, all passed. The new kinds: the empty cart, a cart with lines, the checkout with a method still to choose, the checkout ready to be placed, and an order waiting for payment |
| Screenshots looked at by a person's eye | Eleven of the 40 new screenshots (15 at desktop width, 15 at phone width, and the five kinds of the layout pass at the two middle widths) were looked at. Four are from the final run: at desktop width the checkout after stock ran short and the cart with a line that cannot be supplied, at phone width an order waiting for payment and the checkout after a price changed. Seven are from the second part-run: at desktop width the checkout after a price changed, the checkout after stock ran short, the cart with a line short of stock, the checkout at an address the store does not deliver to, and a lapsed order; at phone width the checkout ready to be placed and a cart with lines. **Two of those seven led to a change.** With a line that could not be ordered, the checkout showed "Goods ₹0" and a total of the delivery charge alone beside a line of ₹630, and the cart's summary showed "Goods ₹0" without a word. The checkout now withholds the total and says why, and the cart calls its figure "Goods that can be ordered" and says that the line is not counted; the browser test checks both, and the two pictures from the final run show them. Nothing else was cut off, overlapping or out of place, and every sample product and price carried its label. The other 29 were checked by the automated layout rules only |
| The cart, the checkout and an order through the real pages | The browser tests, at desktop and phone width (`e2e/cart.spec.ts`, 10 tests, each with a shop of its own): a visitor fills a cart from a product page, is refused a quantity the size is not sold in, changes and removes lines, asks what delivery to a PIN code costs, is sent to sign in at the checkout and finds the cart there afterwards; adds an address and comes back, chooses a method, cannot place the order without accepting the terms, places it, and sees it waiting for payment with every price, both addresses and a statement that no payment has been taken. A cart carried into an account that was signed in another way is offered, not merged unasked. Another browser and another account get "not found" for a line. A price changed by staff after the page was shown stops the order, is explained with both prices, and the tick is gone; after ticking again the order is placed at the new price. Stock that falls short is said on the line in words, the total is withheld, and an order sent anyway is refused. An address the store does not deliver to stops the order with a way out. The same form sent twice places one order. An amount added to the form by hand is ignored and a made-up hash is refused. An order holds its goods, stops a second order, lapses after the 90 seconds the test servers allow, and gives its goods back. An order's page is "not found" to anybody but its buyer |
| Tests that really test | Nineteen rules were switched off on purpose, one at a time, and the API tests run each time (`cart`, `checkout`, `access`, and the unit tests of the hash). Every one made tests fail, and every file was restored and compared with its original by checksum. **Placing an order:** no comparison with the hash the buyer was shown, 3 failed; a hash that leaves out prices and amounts, 2 unit tests and 3 integration tests; no idempotency, 3; a key used again for a different order accepted, 1; the cart not locked while the order is placed, 1 (two different attempts at the same moment); an order placed without holding its stock, 13; an order to a PIN code that is not served, 1 unit test and 3 integration tests. **Closing an order:** the code's own condition on the status removed, 1 failed, and the database's trigger still refused the second close; an order whose time is up still answered as waiting, 2. **Ownership:** an order read without its owner in the query, 1; cancelled without it, 1; a checkout that may use another account's address, 1; a line of another cart changed, 1; removed, 1. **The cart:** prices for verified businesses read, 1; a size added without looking at stock, 2; the minimum and the step not enforced, 1; merging that adds the two quantities, 1; a visitor's cart left open after merging, 2. A twentieth check, the checkout routes opened to a visitor, was written and not run; that rule is kept by `access.int-spec.ts`, which fails for a route that does not say who may call it, and by the test "needs a signed-in account for the checkout and for every order route" |
| Migrations | The migration of this phase is recorded as applied in the development database (read from its migration table: six migrations, all finished). The test database's container was restarted before each of the final runs, which emptied it; `npm run check` then applied all six migrations in order to the empty database, and an API test compares the result with the Prisma schema. The rules the database keeps by itself (an order and its lines cannot be rewritten or removed, a status cannot step back, a line's amount is its price times its packs, a total is the sum of its parts, one active cart for an account, one waiting order for a cart) are exercised by tests that write to the database directly (`checkout.int-spec.ts`, "what an order was placed with does not change" and "money") |
| The servers' own logs during the browser run | Read after the final run, at the level the test servers log (warnings and errors). No error-level line, and no answer of 500 or above. The 736 warning-level lines are all answers the tests ask for: 400 (18), 401 (122), 403 (274), 404 (216), 409 (28), 410 (12) and 422 (66). The 409s are the refusals of this phase (an order that changed, an order already waiting, stock that ran short). No line holds an email address, a password, a cookie, a token, a query string, a word that was searched for, a PIN code or any part of a delivery address; the word "password" appears only in the paths of the password routes. One Node warning from the database driver, once (known issue 31) |
| Search for credentials in the committable files | 495 files that hold text. Nothing in the files of this phase: the hits are in the same fifteen files as at the end of Phase 6, all reviewed in Phase 3 (the local database password, the example secret and the demo password in `.env.example`, the throwaway password in the CI file, and made-up values inside tests). The browser bundle (126 files, 1,257 kB) holds no setting of the server |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages. No package was installed in this phase |
| Line endings | None of the 496 committable files that hold text has Windows line endings (497 files in all) |
| Links and file paths in the documentation | 219 links and 478 file paths written in the Markdown files, and 935 file names written without their folder, were checked against the repository. All lead to something that exists, with the two exceptions known since Phase 4, neither of which is meant to be a file in the repository: the media folder of the development server, which Git ignores, and the robots address, which the server answers. Run after this file was written |
| The pages on the development server, by hand | Once, before the last two corrections. On `npm run dev`, at 1440 and at 360 pixels, with accounts made for the purpose: the empty cart, a product page and a quantity it refuses, a cart with a line, the delivery answer for a PIN code, a quantity above what the store can supply, the sign-in in front of the checkout, the checkout without an address, with a method to choose, ready, and sent without the tick, the order waiting for payment, the cart and the checkout while an order waits, and the cancelled order: 30 screenshots, all looked at. The walk led to changes of wording and layout that are in the final code. It was not repeated after the pages learned to read again after a refusal and to withhold a total; those two were seen in the browser tests' screenshots |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run |
| A clean copy: the committable files in an empty folder, `npm ci`, then both commands | Done at the end of Phase 3; not repeated, as no package was installed in Phases 4 to 7 | A file that the working folder has and Git would not get would show only there |
| A payment | There is none (Phase 8) | Nothing in this phase can tell whether an order can be paid for. The order was built to be closed once from one place, which is where a payment will arrive |
| An order waiting its real fifteen minutes | The API tests move the stored time into the past; the browser tests run with a window of 90 seconds | The timer was watched at 90 seconds, through the worker of the browser run; nobody waited fifteen minutes |
| A price or stock change by hand on the development server | The walk by hand did not include one | Both are in the browser tests, at two widths, and their screenshots were looked at |
| `npm run db:seed` on the development database | No seeder was changed in this phase | The development database holds the sample data of Phase 6, which is what the cart and the checkout use |
| Two workers as separate processes | As in Phase 6 | Lapsing an order is a conditional update under a lock, tested from several places at once inside one process |
| Many carts, many orders, load | The tests' own records | The cart is priced again on every read; that was not timed with fifty lines under load. Performance is Phase 11 |
| Tax | None is approved (D6) | The total is checked as goods plus delivery plus tax with tax at zero; a tax that is worked out has never run |
| A browser with cookies switched off | Not tried | Such a visitor gets a new cart with every addition and finds none of them (known issue 54) |
| A hosted PostgreSQL | The standard Docker image only | As in Phases 4 to 6. This phase needs no further extension |
| `npm run test:e2e` with its usual four browsers | The antivirus that made it fail in Phase 4 is still installed | The run with two is the same build, the same tests and the same limits; CI's first run should confirm it |
| A security review by someone else | Phase 12 | This phase's tests are written by the same hand as the code |
| Screen reader pass; 200% zoom; high-contrast mode; a real phone; Firefox and Safari | As in Phases 2 to 6 | axe and the keyboard tests are automated; they do not replace a person |
| `npm run db:reset`; load, backup and restore | As in Phase 1 | |

### Gate result

| Gate item | Result | Evidence |
|---|---|---|
| Valid and invalid quantity, pack and tier | Pass | A quantity the size is sold in is taken; one below its minimum, off its step, not a whole number, below 1 or above 9,999 is refused with the rule in words; the lower price of a quantity band applies from the quantity it starts at and not one pack before; a price for verified businesses is given to nobody; a request that names a price is priced by the server all the same; a cart holds at most 50 sizes (`cart.int-spec.ts`, "prices" and "quantities"; `cart.pricing.spec.ts`; the contracts' `cart.spec.ts`). Browser: the product page and the cart refuse a wrong quantity beside the field and say what the size is sold in (`e2e/cart.spec.ts`). With the minimum and the step switched off on purpose, a test fails; with business prices read, a test fails |
| Stock change | Pass | More packs than the store could supply are refused when added, without a number; a line that the stock falls below is marked in words; an order the stock no longer covers is not placed, the answer names the line, and nothing is left behind; the last packs go to one of two buyers who order at the same moment (`cart.int-spec.ts`, "quantities" and "a cart whose goods changed under it"; `checkout.int-spec.ts`, "when something changed after the buyer was shown the order"). Browser: the line says so, the total is withheld, the order is refused (`e2e/cart.spec.ts`, "explains stock that ran short"). With the order placed without holding its stock, 13 tests fail |
| Price change | Pass | The cart says when a price is not the one the buyer was last shown and charges the new one; an order is not placed at a price the buyer was not shown, higher or lower, nor after a changed delivery charge, address or quantity, and is placed once the buyer confirms what is now shown (`cart.int-spec.ts`, "prices"; `checkout.int-spec.ts`, "when something changed after the buyer was shown the order"; `checkout.pricing.spec.ts`). Browser: the refusal is explained with both prices, the tick box is empty again, and the order is placed at the new price after the buyer ticks it (`e2e/cart.spec.ts`, "explains a price that changed and asks the buyer to agree again"). With the comparison switched off, 3 tests fail; with prices left out of the hash, 5 |
| Non-serviceable PIN | Pass | The cart says so for a PIN code the store does not deliver to and refuses a malformed one; no order can be placed to a PIN code that is not served or that staff have switched off, on a method the cart does not fit or cannot be shown to fit, or where no charge is set, which is never "free" (`cart.int-spec.ts`, "what delivering a cart would cost"; `checkout.int-spec.ts`, "where the store does not deliver"; `basket.spec.ts`). Browser: the checkout stops at such an address and offers another (`e2e/cart.spec.ts`, "does not take an order to a place the store does not deliver to"). With the check switched off, 4 tests fail |
| Duplicate submit | Pass | The same attempt sent again answers with the order already placed; arriving several times at the same moment it places one order; two different attempts at the same moment place one; a key used for a different order is refused; one account's keys are apart from another's; an attempt that failed can be sent again with its key (`checkout.int-spec.ts`, "sending an order twice"). Browser: the same form sent twice places one order (`e2e/cart.spec.ts`). With idempotency switched off, 3 tests fail; with the cart not locked, 1 |
| Guest merge | Pass | Signing in adds the visitor's lines to the account's cart, keeps the larger quantity of a size both hold, and does it once; a buyer with no cart gets the one they filled; a visitor's cart is never merged into two accounts; nothing happens without a cart, and a visitor cannot ask for it (`cart.int-spec.ts`, "signing in with a cart"). Browser: the cart comes through the sign-in to the checkout, and a cart carried into an account signed in another way is offered on the cart page (`e2e/cart.spec.ts`). With quantities added instead, 1 test fails; with the visitor's cart left open, 2 |
| Expired checkout | Pass | An order that is not paid for in time lapses, gives its stock back once and leaves the cart ready to be ordered again; its stock is held for the whole wait with time to spare; before the worker has reached it, it reads as lapsed, does not stand in the way of a new order, and lapses when its buyer looks at it; one order that cannot be closed does not keep the others from lapsing; a visitor's cart is forgotten when its time is up (`checkout.int-spec.ts`, "an order that is not paid for in time"; `cart.int-spec.ts`, "a visitor's cart"). Browser: an order lapses in front of the test after 90 seconds and its goods can be ordered again (`e2e/cart.spec.ts`, "holds its goods, stops a second order, and lapses when its time is up"). With an overdue order still answered as waiting, 2 tests fail |
| Unauthorised cart | Pass | A line of another visitor's cart and of another account's is "not found", to change or to remove; a browser that makes up the cookie, or lacks it, sees no cart; a signed-in buyer sees the account's cart; every change needs the form token; the checkout and every order route need a signed-in account; another account's order is "not found", to read or to cancel, and is left alone; a checkout cannot use another account's address; an order is placed from the caller's own cart only (`cart.int-spec.ts`, "nobody reaches another's cart"; `checkout.int-spec.ts`, "nobody reaches another's checkout or order"; `access.int-spec.ts`). Browser: `e2e/cart.spec.ts`, "belongs to one browser or one account" and "is shown to its buyer only"; `e2e/access.spec.ts` for the two private addresses. Each of five ownership rules switched off on purpose made a test fail |
| No payment is marked successful from frontend state | Pass | There is no paid state in the contract or in the database's list of states, and no route that takes a status; the order request has no field for an amount, a price or a status, and one that sends them anyway is charged what the server worked out (`checkout.int-spec.ts`, "nothing here says an order was paid" and "placing an order"; the contracts' `checkout.spec.ts`). Browser: an amount put into the form by hand changes nothing, a made-up hash is refused, the order page says "No payment has been taken" whatever is added to its address, and no page of the path says "paid" (`e2e/cart.spec.ts`, "ignores an amount sent by the browser and refuses a hash it did not make") |
| Both commands of the repository rules | Pass, with a condition | `npm run check` passed on the final code. `npm run test:e2e` passed on the final code with two browsers at a time, not with its usual four: same build, same 926 tests, same limits. The reason is the one recorded in Phase 4 (an antivirus on this machine); a run with four browsers on a machine without it, or CI's first run, should confirm it |

Phase 7 gate: **passed**, with the condition in the last row. What stays open does not block Phase 8: the owner's word on the two defaults this phase was built at (D24 and D6); decision D5, the payment provider, which Phase 8 begins without by using a local simulator; the first real CI run; a browser run with four browsers; the owner's review of ADR 0020 and of the new pages; and decisions D25 and D26.

### Mocked, sandbox-only or provisional

- **Nothing is paid for, and nothing can be.** There is no payment provider, no payment page and no paid state. An order placed here waits for payment for 15 minutes, holds its stock, and is then cancelled by its buyer or lapses. Every page of the path says that no payment is taken. Payment is Phase 8, in a sandbox, with the provider the owner chooses (D5).
- **No tax.** Tax is zero in every order and every total says "Not shown" and "not a tax invoice" (D6). The order has a tax column, and the total is checked as goods plus delivery plus tax, so switching tax on is a matter of working it out, not of changing the tables.
- **The products, prices, stock, delivery methods and charges an order is made of are the sample data of Phases 4 to 6**, labelled "Demo" on every line and total they appear in, on the order as well. An order placed on a development machine is a demonstration.
- **No email is sent for an order.** Order emails are Phase 8.
- **The terms a buyer accepts are the draft policy pages**, each marked as a draft the owner has not approved (D26). The order records when they were accepted.
- **An order has one page.** There is no list of a buyer's orders and no staff view yet (Phase 8). A buyer finds an order that is waiting from the cart and the checkout, which link to it; a closed order is reached by its address.
- **The payment window, the life of a visitor's cart and "one order waiting at a time"** are defaults (D25).
- A size with no stock record cannot be ordered (D24). Prices for verified businesses are still sent to nobody.
- The browser tests run with a payment window of 90 seconds, set in `playwright.config.ts` only.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| ADR 0005: one pricing engine computes the price of a pack, line totals, delivery charge and tax; the checkout returns totals and a `pricingHash` that the order must present | Built as written, without tax. The hash covers more than prices: every line's code, name and pack, both addresses, the method and every amount, so that an order is placed only if all of what it copies is what the buyer was shown | ADR 0020 sections 6 and 7 |
| ADR 0005: business tiers apply when the buyer is a member of an approved business | Not in this phase: only prices for every buyer are read. Phase 9 | ADR 0020 section 1 |
| The API contract: `POST /checkout/validate` | `GET /checkout` and `PUT /checkout`. The validated order is something to read, reading must be safe to repeat, and the buyer's choices are kept with the cart instead of in the request | ADR 0020 section 6, API_CONTRACT |
| The API contract: `GET /me/orders/:id` and `POST /me/orders/:id/cancel` in Phase 8 | Both built now, for an order that is waiting for payment: an order that could be placed and not looked at or withdrawn would be half a feature. Phase 8 adds the list, and cancelling a paid order | API_CONTRACT |
| The data model: `order_status_history` in Phase 8; `idempotency_keys` unique by (scope, key); `carts.business_id`; `orders.quote_id`, `quote_revision_id`, `po_reference` | The history was built now, because an order already changes state. A key is unique by (scope, user, key), so that one buyer's key cannot answer with another's order. The cart has no business column, and the order's quotation columns were left for Phase 9, which is the phase that can test them; `orders.business_id` exists and is empty | DATA_MODEL, ADR 0020 |
| The data model: the cart stores a quantity only | It also stores the price of a pack the buyer was last shown, used only to point out a change, and the buyer's checkout choices | ADR 0020 sections 1 and 6 |
| The UI specification: `/cart` and `/checkout` | Three pages: the placed order has an address of its own, `/checkout/order/:id`, so that it can be reloaded, bookmarked and come back to. The planned `/order-confirmation/:id` of Phase 8 can lead to it or replace it | UI_UX_SPEC section 15 |
| The UI specification: a delivery PIN code in the header "with the cart" | Not built, and no longer planned for the header: the product page answers for a size and the cart for a whole cart, which one box in the header could not | UI_UX_SPEC section 5 |
| Phase 6's plan: availability on cards and as a list filter "with the cart" (known issue 45) | Not built. The cart did not need it: it refuses what cannot be had when it is added, and says so on the line afterwards | Known issue 45 |
| Phase 6's rule that "in stock" and "out of stock" are said on a product page only | Also said of a line of the buyer's own cart that the store cannot supply. Still never a number, and still nowhere else | AGENTS, `e2e/support.ts` |
| The strip above the header: "Orders are not taken" | "No payment is taken", because orders are now taken. The footer, the help page, the home page and the delivery and privacy policy texts were brought into line; the privacy text now lists what the demonstration keeps and the three cookies it sets | UI_UX_SPEC section 15 |
| Decision D24 "must be decided for Phase 7" | Not decided by the owner; built at the cautious default (no stock record, no order) | PROJECT_PLAN, ADR 0020 |

No package was installed in this phase.

### Files

Nothing has been committed. The repository now holds 497 files that would be committed, against 458 at the end of Phase 6.

| Area | Files now | What Phase 7 added or changed |
|---|---|---|
| `apps/api` | 208 | New: the `cart` module (six files, among them `cart.service.ts` and `cart.pricing.ts`) and the `orders` module (eleven, among them `checkout.service.ts`, `checkout.pricing.ts`, `orders.service.ts` and `orders.sweeper.ts`); `basket.ts` and its test in the `delivery` module; the sixth migration; `cart.int-spec.ts`, `checkout.int-spec.ts` and a test helper that makes a shop. Changed: the Prisma schema, the settings schema, the worker, the application module, the delivery service and module, the availability functions of the stock module (`holdableOf`) and their test, the catalogue's rows and exports, and the access and discovery tests |
| `apps/web` | 183 | New: the routes `cart.tsx`, `checkout.tsx` and `checkout-order.tsx`, `components/checkout/order-parts.tsx`, `lib/cart.server.ts`, and four test files. Changed: the product page, the two sign-in pages, the new-address page and the address form, the header, the footer and the strip above the header, the help and home pages, the policy texts, the form schemas, the functions that call the API, the route list and table, `site/navigation-state.ts`, the design-system page, and two older test files |
| `packages/contracts` | 29 | New: `cart.ts`, `checkout.ts` and their tests. Changed: `problem.ts`, `index.ts` |
| `e2e` | 25 | New: `cart.spec.ts` and the helper `shop.ts`. Changed: layout, access, links, no-script, navigation, status, storefront, discovery, and the API-down and indexing set-ups |
| `docs` | 32 | New: ADR 0020. Updated: this file, the plan, traceability, the development guide, the UI specification, the API contract, the data model, the ADR index and the status line of ADR 0005 |
| Root and the rest | 20 | Changed: `AGENTS.md`, `README.md`, `.env.example`, `playwright.config.ts` |

### Changes outside the repository

Made on this machine during Phase 7:

- The development database took the migration of this phase. The walk by hand then left in it four made-up accounts (`walk.…@shop.example`), three addresses, their carts and two cancelled orders. An order cannot be deleted, by design, so these stay until the development database is next reset; they hold no real person's details. No demo account was changed, and no seed was run.
- The mail catcher holds the verification mails of those four accounts until its container is restarted.
- The test database was emptied several times by restarting its container: before each of the final runs and around the switch-off checks. Each run set it up again from the six migrations and the seed. The development database was not touched by that.
- `npm run dev` was started once, for the walk by hand, and stopped afterwards. Nothing was left listening on ports 3000, 3100, 4173 to 4175 or 5173.
- For the long runs, the same small script as in Phases 3 to 6 asked Windows not to go to sleep. It changed no power setting and was ended after the last run.
- `.env` was not changed: the two new settings have defaults, and `.env.example` lists them.

## Phase 6

### Goal and scope

Give the store something true to say about stock and delivery, and give staff the means to keep it true: stock of each size in each warehouse, with what is held for orders and what can still be sold; a way to hold stock that cannot sell the same pack twice however many requests arrive together, and gives it back exactly once; a history of every change that nobody can alter and that is checked against the figures; records of the firms the store buys from; and the PIN codes the store delivers to, the ways it sends goods, the largest parcel each takes and what each costs, all set by staff and none of it guessed.

Not in scope, and not built: the cart, the checkout and the order that will hold stock (Phase 7), so nothing outside the tests holds stock yet; payment, which turns a hold into a sale (Phase 8); business prices (Phase 9); a stock import from a file, stock reports and the dashboard (Phase 10). The prompt asks for no delivery time to be promised until one is configured and verified: none can be configured, and none is shown.

Requirements touched: FR-12 (the stock half built and verified; the order that uses it is Phase 7), FR-21 (the stock and supplier half built, which completes the row), FR-06 (methods, charges, parcel limits and the staff screens built; the cart and checkout follow in Phase 7), FR-04 (availability now comes from stock), NFR-01, NFR-03, NFR-04 and NFR-06 (kept true for the new pages, routes and records). See [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). The decisions are in [ADR 0019](adr/0019-stock-suppliers-and-delivery-as-built.md); the screens are in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 14; the endpoints are in [API_CONTRACT.md](API_CONTRACT.md); the tables are in [DATA_MODEL.md](DATA_MODEL.md).

Assumptions made, all reversible: stock is counted in packs, by warehouse, and an order line is filled from one warehouse; a hold lasts fifteen minutes unless a setting says otherwise; the public is told "in stock" or "out of stock" and never a number; a size with no stock record is said to be on sale with nothing claimed about stock; only an administrator approves a supplier; a delivery charge depends on the method, the area and the value of the order; and a parcel is limited by its weight and its longest side.

### Checklist

Each line is a deliverable from the Phase 6 prompt or from the Phase 6 backlog row.

- [x] Approved supplier records: name, an optional contact, notes, and a status of waiting, approved or suspended. Inventory staff keep the record; an administrator decides, with a reason; only an approved supplier can be put down as supplying a size, with its own code, the days it needs and what the store pays.
- [x] Suppliers are internal procurement relationships, not sellers: adding and approving one creates no seller, no account and no offer; there is no sign-in, registration or public address for a supplier; nothing about one is in any public answer.
- [x] Warehouses: a code, a name, a PIN code, in use or not. One that is taken out of use keeps its stock, which is then neither offered nor held.
- [x] Stock by offer: one record for a size in a warehouse, with packs on hand, packs held and a low-stock level.
- [x] Available quantity: on hand less held, worked out where it is read and never stored. The database refuses a record with more held than there is, or with a negative number.
- [x] Inventory movement history: every change to a record writes one line in the same transaction; the database refuses any change to a line; a record's lines add up to its figures.
- [x] Reservations with expiry: stock is held for a reference, all lines or none, for fifteen minutes by default; the worker gives back holds that have run out, and one record that is wrong cannot stop it from giving back the others.
- [x] Transactional row locking: the rows are locked in the order of their ids and changed with a conditional update; requests that arrive together cannot hold more than there is, and cannot deadlock.
- [x] Idempotent release: releasing, selling and expiring a hold each happen once, however often and from however many places they are asked. A hold asked for twice under the same reference is held once.
- [x] Adjustment reasons: staff add, remove or set the packs on hand with a reason from a list and a note in their own words; a change that changes nothing, or that would go below what is held, is refused with the reason beside the field.
- [x] Low-stock indicators in admin: each record is "Available", "Low" or "None available" by the level staff set; the list has a view for each, with counts; and it says how many sizes on sale have no stock record.
- [x] Configurable serviceable PIN codes: added several at a time for one place, grouped into areas, switched on and off, each change recorded.
- [x] Delivery and parcel constraints: delivery methods with the heaviest and longest parcel each takes; charges by method, area and order value; packed weight and length on a size; the delivery check says which methods serve a PIN code, at what charge, and whether the chosen size fits.
- [x] No delivery time is promised: none is stored, none is in any answer, and the page says so. A supplier's "days needed" is a note for buying, shown to staff only.
- [x] Admin inventory views with authorised updates and audit: nine staff screens, for inventory staff and administrators only, refused to everyone else by page and by API; every change writes an audit entry.
- [x] The product page says what the records say: "In stock", "Out of stock", or that the store keeps no stock record of the size.
- [x] Sample data, labelled: a demo warehouse with stock, two delivery methods with made-up charges, two demo suppliers and a seventh demo account, on a development machine only.
- [x] Each new component has a working example on the design-system page.
- [x] Documents updated; ADR 0019 written; ADR 0006 marked as carried out.

Left out on purpose, and recorded under "Differences from the plan": an order line split over warehouses, availability on cards and as a filter, a separate address for stock movements, a `settings` table, a stock import, and packed sizes in the product import.

### What exists now

| Area | What it does |
|---|---|
| Stock (`apps/api/src/modules/inventory`) | `stock.service.ts` holds, releases, sells and expires stock and checks records against their history; `inventory-admin.service.ts` and its controller are the staff side (warehouses, records, adjustments, the low-stock level); `availability.ts` turns a size's records into the one word the public is told; `stock.sweeper.ts` runs in the worker |
| Suppliers (`apps/api/src/modules/suppliers`) | Records, the administrator's decision, and the sizes a supplier supplies with their terms |
| Delivery (`apps/api/src/modules/delivery`) | The public check, now with methods, charges and parcel fit; the staff side for PIN codes, methods and charges |
| Database | Migration `20261219174549_stock_suppliers_delivery`: `suppliers`, `supplier_items`, `warehouses`, `inventory`, `stock_reservations`, `stock_movements` (append-only, by trigger), `delivery_methods`, `delivery_rates`; packed weight and length on `variants`; the constraints that keep the figures sane |
| Shared shapes (`packages/contracts`) | `inventory.ts` and `suppliers.ts`, new; `delivery.ts` extended (methods, charges, parcel fit, the staff shapes); `catalogue.ts` gained `availability` on a size; `audit.ts` gained the new actions and the mark of a sample product; `problem.ts` gained `INSUFFICIENT_STOCK` |
| Settings | `STOCK_RESERVATION_TTL_SECONDS`, `STOCK_SWEEP_INTERVAL_MS`, `STOCK_RECONCILE_INTERVAL_MS`, each with a default |
| Staff pages (`apps/web/app/routes`) | `admin-inventory.tsx`, `admin-inventory-untracked.tsx`, `admin-stock.tsx`, `admin-warehouses.tsx`, `admin-suppliers.tsx`, `admin-supplier.tsx`, `admin-delivery.tsx`, `admin-delivery-methods.tsx`, `admin-delivery-method.tsx`; the size form gained "Packed for sending"; the audit log says "Demo product" beside a sample product's code |
| Store pages | `product.tsx`: the availability line, and the delivery answer with methods, charges and parcel fit; the help page and the delivery policy page say what the store now knows |
| Components | `components/admin/stock.tsx`, `supplier.tsx`, `delivery.tsx`; `components/catalogue/delivery-options.tsx` |
| Seeders | Where demo data is allowed: the demo warehouse and its stock, packed sizes, two delivery methods with charges, two demo suppliers, the inventory demo account |
| Browser tests (`e2e`) | `inventory.spec.ts`, new; discovery, storefront, layout, links and access brought up to the new pages |

Of the planned addresses, 23 still answer with a labelled "Planned" page: Phase 6 built the three it was given, as nine pages.

### Checks that ran

All on 19 and 20 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed on the final code, in 365 seconds. At the end of the phase it ran twice and passed twice. The first run (345 seconds) and a full browser run after it passed on the code as it then stood; the switch-off checks that followed led to one change in the code, to the sweep that gives back holds (see "Tests that really test"), and both commands were run again after it. The second run is the one counted here |
| Formatting, lint, typecheck | All files match; no lint errors or warnings; contracts, API, web app and server, and browser tests typecheck. `npm run format:check` was run once more after this file was written |
| Unit and integration tests | 1,601 passed, none failed: contracts 198 in 8 files (71 more than at the end of Phase 5, two files new); API 765 in 33 files (108 more; the four new files are `inventory.int-spec.ts` with 50 tests, `suppliers.int-spec.ts` with 24 and `delivery.int-spec.ts` with 20, which run against the test database, and the unit tests of the availability word); web 638 in 27 files (33 more; two files new: the staff forms for stock, suppliers and delivery, and the delivery answer of the product page) |
| Production build | API and web app built |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`): 880 tests, 841 passed, 39 skipped by design (tests written for one width only), none failed, 26.7 minutes. Desktop and phone run 345 tests each, the two middle widths 75 each, the API-down set-up 32 and the indexing-on set-up 8. That is 94 more than in Phase 5: the 8 tests of `e2e/inventory.spec.ts` at two widths, seventeen new kinds of page at four, and five tests added to the older files at two. The run with four browsers was not tried again: the antivirus that made it fail in Phase 4 is still installed |
| Browser runs that failed, and what was done | Five runs of part of the suite came before the two full runs; both full runs passed. **First part-run** (the new file at desktop width, 8 tests; 2 failed): two mistakes in the test itself, a label that matched two fields and a message looked for in the wrong place. **Second part-run** (nine files, 614 tests; 7 failed, four causes). Three were the tests' own: a check for a stock figure read the page's source, where a script's data matched, and now reads what a visitor sees; a look for "Demo product" matched two elements; and the console's note of a refusal the test asks for (a form sent to be refused with 422) was counted as a problem. **The fourth was a finding in a page**: the audit log showed the code of a sample product without saying "Demo product", which the link crawl caught. An audit entry that names a product code now carries a mark when the product is a sample, and the page shows "Demo product" beside the code; an API test and a browser test keep it. **Third part-run** (four files at two widths, 120 tests; 2 failed): a wrong expectation of mine. A size whose only stock is in a warehouse taken out of use reads "Out of stock", which is right; the test expected "On sale". The test was corrected and made longer: packs added, "In stock"; warehouse retired, "Out of stock". **Fourth part-run** (the new file at two widths, 16 tests; 2 failed): two more console notes of intended refusals, now left out as the catalogue tests leave them out. **Fifth part-run** (16 tests; 1 failed, at phone width): the router cancelled a background request for a page's data when the test followed a link, and the test counted the cancelled request as failed. The helper that watches for failed requests now passes over a data request that the browser itself cancelled by moving on, as it already did for the route manifest. **First full run** (880 tests): 841 passed, 39 skipped by design, none failed, 29.6 minutes, on the code before the change to the sweep |
| Layout at four widths | 75 kinds of page (17 of them new), each at 360, 768, 1024 and 1440 pixels: loads without unexpected console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 300 tests, all passed. The new kinds: the stock list, its "Low" and "None available" views and a search of it; the sizes without stock; a stock record; warehouses; the supplier list; a supplier as inventory staff and as an administrator sees it; delivery areas, with a PIN code open for change; delivery methods; a delivery method with its charges; and product pages out of stock, without a stock record and with a parcel that is too long to send |
| Screenshots looked at by a person's eye | Ten of the 50 new screenshots (25 at desktop width and 25 at phone width) were looked at. Phone: the stock list, a stock record, a product page out of stock, a product page whose parcel is too long to send, and a supplier as an administrator sees it. Desktop: a stock record, the stock list's "Low" view, an approved supplier, a delivery method with its charges, and the list of delivery areas. Two are from the final run (the supplier on a phone, the delivery areas on desktop), four from the full run before it (the stock record and the product out of stock on a phone, the "Low" view and the delivery method on desktop), and four from the part-runs. Nothing was cut off, overlapping or out of place. One thing was noted and not changed: the stock list gives a "Can be sold" figure for a record in a warehouse that is not in use (known issue 49). The other 40 were checked by the automated layout rules only |
| Stock, suppliers and delivery through the real pages | The browser tests, at desktop and phone width (`e2e/inventory.spec.ts`, 8 tests): a size with no stock record gets one with an opening count; packs are added and taken off with a reason and a note, and a change that asks for more than there is, or gives no note, is refused beside its field; the store's page for that size goes from "On sale" to "In stock" to "Out of stock" as the record changes and as its warehouse is taken out of use, and never shows a number; catalogue staff are refused the pages and the API; inventory staff reach these screens and no others; a supplier is added by inventory staff, cannot be approved by them, is approved by an administrator with a reason, takes a size only then, and appears nowhere in the store; there is no address for a supplier to register or sign in at; PIN codes, a method, its limits and its charges are set by staff and the store's answer follows each change, back to "not known" when the charge is removed; and every sample record says that it is one, in the audit log as well |
| Tests that really test | Fifteen rules were switched off on purpose, one at a time, and the API tests run each time (`inventory`, `suppliers`, `delivery`, `access`). **Holding stock:** without the row lock, 1 test failed (one reference asking from eight places at once); **without the conditional update, no test failed**, because the row lock alone still stops an oversell, which is the point of having both; with neither, 4 failed (thirty requests for ten packs, twelve for three of seven, orders in opposite order, one reference from eight places). **Giving stock back:** a hold that can be closed twice, 4 failed. **Adjustments:** one that may go below what is held, 1 failed; one whose line of history does not match, 3 failed. **Access:** stock routes opened to catalogue staff, 3 failed; a supplier approved by inventory staff, 2 failed; a supplier that is not approved taking a new size, 1 failed. **Delivery:** a method offered in an area with no charge, 8 failed; a method that is switched off still offered, 1 failed; a paused PIN code answered as delivered to, 4 failed. **Availability:** stock in a warehouse that is not in use counted, 3 failed; held packs counted, 3 failed. **The sweep:** see below, 1 failed. Each file was restored and compared with its original by checksum. **These checks found a weakness, which was corrected.** The check that lets a hold be closed twice leaves, as intended, stock records whose reserved number no longer covers their holds. Afterwards four tests of the sweep failed on the unchanged code: the database refused to take such a record below zero, and with it the whole batch, so the sweep gave back no hold of any record, and would have done so at every pass. The application cannot produce such a record, but one made by hand or by a future fault would have stopped every expired hold in the store from being released. The sweep now goes record by record when a batch is refused, gives back what it can, and leaves the wrong record untouched and reported (known issue 50). A new test damages a record on purpose and shows that another record's holds are still given back; with the fallback switched off that test fails. The stock tests then passed, 50 of 50, on the database the earlier check had left damaged, and the checks whose results that damage had blurred (the two for adjustments, access, the two for availability, and the hold closed twice) were run again on an emptied test database; the figures above are from those runs |
| Migrations | The migration of this phase is recorded as applied in the development database (read from its migration table). The test database's container was restarted before each of the final runs, which emptied it; `npm run check` then applied all five migrations in order to the empty database, and an API test compares the result with the Prisma schema. The rules the database keeps by itself (reserved between zero and on hand, a history nobody can change, a hold of at least one pack, a closed hold with its closing time) are exercised by tests that write to the database directly (`inventory.int-spec.ts`, "rules the database keeps by itself") |
| `npm run db:seed` | Run on the development database after the final runs. It held the catalogue of Phase 5 and nothing of this phase; the seed added the inventory demo account, the demo warehouse with 73 stock records, packed sizes for 74 sizes, the two delivery methods with three charges, and the two demo suppliers with three supplied sizes, and changed nothing else. Counted afterwards: 40 products, 75 sizes, 73 stock records of which 2 have none available and 2 are low, no hold, 11 PIN codes, 7 demo accounts. The browser tests seed the test database at the start of every run, and an API test runs the seed twice and finds nothing added the second time |
| The servers' own logs during the browser run | Read after the final run, at the level the test servers log (warnings and errors). No error-level line, and no answer of 500 or above. The 674 warning-level lines are all answers the tests ask for: 400 (18), 401 (114), 403 (274), 404 (186), 409 (8), 410 (12) and 422 (62). No line holds an email address, a password, a cookie, a token, a query string, a word that was searched for or a PIN code that was checked; the word "password" appears only in the paths of the password routes. One Node warning from the database driver, once (known issue 31); the warning about listeners on the compression stream (known issue 25) did not appear |
| Search for credentials in the committable files | 456 files that hold text. Nothing in the files of this phase. The hits are the ones reviewed in Phase 3: the local database password, the example secret and the demo password in `.env.example`, the throwaway password in the CI file, and made-up values inside tests. The browser bundle (120 files, 1,215 kB) holds no setting of the server |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages. No package was installed in this phase |
| Line endings | None of the 457 committable files that hold text has Windows line endings (458 files in all) |
| Links and file paths in the documentation | 191 links and 406 file paths written in the Markdown files, and 754 file names written without their folder, were checked against the repository. All lead to something that exists, with the two exceptions known since Phase 4, neither of which is meant to be a file in the repository: the media folder of the development server, which Git ignores, and the robots address, which the server answers. Run after this file was written |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run |
| A clean copy: the committable files in an empty folder, `npm ci`, then both commands | Done at the end of Phase 3; not repeated, as no package was installed in Phases 4 to 6 | A file that the working folder has and Git would not get would show only there |
| The new pages on the development server, by hand | The pages were seen only through the browser tests and their screenshots, which run the production build on the test database's sample data. `npm run dev` was not started in this phase | The steps under "Seeing stock, suppliers and delivery work" were written from the pages' code and the tests, and the sample records they name were counted in the development database; nobody has walked through them on this machine |
| Stock held by a real order | There is no cart or order yet | The service was driven by tests, on up to thirty connections at once. Phase 7 must repeat the tests of simultaneous requests through its own route (known issue 48) |
| Two workers as separate processes | The sweep was run from several places at once inside one process, each on a connection of its own | The database sees the same statements either way; a second worker process was not started |
| A hold running out in real time | The tests move the stored expiry into the past; none waits fifteen minutes | The sweep's timer was exercised only by the browser run's worker, which had nothing to release |
| Many stock records, long histories, load | Sample data and the tests' own records | The stock list, the check of every record against its history and the sweep were not timed on thousands of records; performance is Phase 11 |
| Real delivery methods, limits and charges | None has been agreed with a carrier (D7) | The rules were tested with made-up methods; whether weight and longest side are the limits a real carrier sets is for the owner to say |
| A hosted PostgreSQL | The standard Docker image only | As in Phases 4 and 5. This phase needs no further extension |
| `npm run test:e2e` with its usual four browsers | The antivirus that made it fail in Phase 4 is still installed | The run with two is the same build, the same tests and the same limits; CI's first run should confirm it |
| A security review by someone else | Phase 12 | This phase's tests are written by the same hand as the code |
| Screen reader pass; 200% zoom; high-contrast mode; a real phone; Firefox and Safari | As in Phases 2 to 5 | axe and the keyboard tests are automated; they do not replace a person |
| `npm run db:reset`; load, backup and restore | As in Phase 1 | |

### Gate result

| Gate item | Result | Evidence |
|---|---|---|
| Simultaneous requests cannot oversell | Pass | Against the real database, each request in a transaction of its own on a connection of its own: thirty requests at once for ten packs, ten are held and twenty refused; twelve at once for three of seven packs, two are held; orders that want the same two sizes in opposite order all end, none deadlocks, and each is held whole or not at all; one reference asking from eight places at once is held once. After each, on hand, held and the history agree (`inventory.int-spec.ts`, "holding stock at the same moment" and "asking twice"). The database itself refuses a record with more held than there is ("rules the database keeps by itself"). With the lock and the conditional update both switched off, four of these tests fail; with either one alone, none oversells |
| Stock adjustments permitted only for correct roles | Pass | Every stock, warehouse, supplier and delivery route answers 401 to a visitor and 403 to a customer and to catalogue, sales, orders and support staff; inventory staff and administrators pass; approving and suspending a supplier is refused to inventory staff (`access.int-spec.ts`; `inventory.int-spec.ts`, "who may change stock"; `suppliers.int-spec.ts`, "approval"; `delivery.int-spec.ts`, "who may configure delivery"). Browser: the pages answer 403 to catalogue staff and send a visitor to sign in (`e2e/inventory.spec.ts`, `e2e/access.spec.ts`). An adjustment needs a reason and a note, cannot go below what is held, and writes its line of history and its audit entry in one transaction ("what staff do"). With the routes opened to catalogue staff on purpose, three tests fail |
| Expired and cancelled reservations release once | Pass | A release asked many times and from many places gives the packs back once; a hold that has run out is given back once with several sweeps at work; a release and the sweep reaching the same holds together close each once; a sale takes the packs once; a hold whose time is not up is left alone; a hold made in a transaction that fails is not made (`inventory.int-spec.ts`, "giving stock back"). One record that cannot be closed does not keep the sweep from the others. With a closed hold allowed to close again on purpose, four tests fail |
| Serviceability rejects unconfigured areas | Pass | A PIN code that is not on the list and one that is switched off get no method and no charge, and a malformed one is answered as an error, not as "no"; a method is offered only when it is in use and has a charge for the PIN code's area; an area with no charge is "not known", never free; no answer holds a delivery time (`delivery.int-spec.ts`, "where the store delivers", "methods and charges", "what is never said"; `discovery.int-spec.ts`, "delivery check"). Browser: the store refuses 110001, answers for a PIN code only after staff add it, and follows each change staff make (`e2e/inventory.spec.ts`, `e2e/discovery.spec.ts`). Three of these rules were switched off on purpose and tests failed |
| Movement reconciliation and concurrency tests pass | Pass | Every change writes its line in the same transaction, the database refuses a change to a line, and a record's lines add up to its figures after every test of simultaneous requests, of releases and of adjustments; a record changed around the service, and a hold the reserved number does not account for, are each found and reported with the amounts (`inventory.int-spec.ts`, "reconciliation", "rules the database keeps by itself"). Every sample record adds up ("the sample stock"). All 50 tests of the file pass |
| Suppliers are internal relationships, not sellers | Pass | Adding and approving a supplier creates no seller, no account and no offer; a supplier is shown to no customer and to no staff outside inventory; nothing about a supplier or a cost is in what the public reads; there is no address to register or sign in as one (`suppliers.int-spec.ts`, "a supplier is not a seller"; `e2e/inventory.spec.ts`, "has no account, no sign-in and no place in the store") |
| Both commands of the repository rules | Pass, with a condition | `npm run check` passed on the final code. `npm run test:e2e` passed on the final code with two browsers at a time, not with its usual four: same build, same 880 tests, same limits. The reason is the one recorded in Phase 4 (an antivirus on this machine); a run with four browsers on a machine without it, or CI's first run, should confirm it |

Phase 6 gate: **passed**, with the condition in the last row. What stays open does not block Phase 7, except the first: decision D24, whether a size without a stock record can be ordered, which the cart needs; the first real CI run; a browser run with four browsers; the owner's review of ADR 0019 and of the new pages; and decisions D4, D7 and D23.

### Mocked, sandbox-only or provisional

- **All stock figures are sample data.** The demo warehouse and its quantities are made up, exist only where demo data is allowed, and are called demo stock on the product page and "Demo product" in the back office. Staging and production start with no warehouse and no stock record.
- **Nothing outside the tests holds stock.** The service that holds, releases and sells stock is built and tested, and the worker releases holds that run out; the order that calls it is Phase 7. On a development machine the "Held back for orders" table of every record is therefore empty.
- **Delivery methods and charges are sample data**: a "Parcel carrier" and a "Goods carrier" with made-up charges for the sample area, labelled "Demo" in every answer. No carrier has been asked. Staging and production start with none, so a real site quotes no charge until the owner sets one (D7).
- **Packed weights and lengths of the sample sizes are made up**, to show a parcel that fits, one that does not and one that was never measured.
- The two demo suppliers are names only, with no contact details. A real supplier's details are personal data and are for the owner to enter.
- The delivery list is still the eleven sample PIN codes of Phase 5 (D2).
- Prices for verified businesses are still sent to nobody.
- There is still no payment, SMS or hosting provider in the code.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| ADR 0006: lock, conditional update, constraint, movements, idempotent release, a worker and a reconciliation job | Built as written. Added: every line of a request is settled against the locked figures before anything is written, so a request is held whole or not at all; a hold is identified by a reference, so the same request asked twice is held once; the sweep skips holds another process has locked; and when the database refuses a batch because one record's figures do not cover its holds, the sweep goes on record by record, leaves that one alone and reports it (known issue 50) | ADR 0019 sections 2 to 4 |
| The data model: `stock_reservations.order_id` | A reference of a type and an id, because the cart, the order and the quote that will hold stock do not exist yet and must not need a migration each | ADR 0019 section 2, DATA_MODEL |
| The data model: `suppliers.contact` as one field | A name, an email address and a mobile number, each optional, so that each can be checked and none ends up in a log | DATA_MODEL |
| The data model: a `settings` table in Phase 6 "for tax, delivery and policy configuration" | Not built. Delivery is configured in its own tables, with constraints; no setting of that kind was needed | DATA_MODEL |
| The API contract: `/admin/stock-movements` | A record's history is part of the record's own answer, a page at a time | ADR 0019 section 10, API_CONTRACT |
| The API contract: `GET /products` gains `inStock`; the delivery check takes an offer id | Availability is on the product page only; a card and a list say nothing about stock yet (known issue 45). The delivery check takes the product code a visitor can see, not an internal id | ADR 0019 sections 6 and 8, API_CONTRACT |
| The UI specification: one page each at `/admin/inventory`, `/admin/suppliers` and `/admin/delivery` | Nine pages: lists, one page for each record, and separate pages for warehouses and delivery methods | UI_UX_SPEC section 14 |
| The staff label "In stock" | "Available" in the back office, so that "in stock" is said only where the store says it to a customer, and is not said of packs that are all held | UI_UX_SPEC section 14 |
| Phase 5's rule that no page states a delivery charge | A charge is stated where staff have set one, and labelled "Demo" while it is sample data. The rule against a delivery time, a stock figure and "free delivery" stands, and the test that enforces it was tightened | AGENTS, `e2e/support.ts` |

No package was installed in this phase.

### Files

Nothing has been committed. The repository now holds 458 files that would be committed, against 413 at the end of Phase 5.

| Area | Files now | What Phase 6 added or changed |
|---|---|---|
| `apps/api` | 185 | New: the `inventory` module (ten files, among them `stock.service.ts`, `stock.sweeper.ts` and `availability.ts`) and the `suppliers` module (six); in the `delivery` module the staff controller, its service and the sample methods; the fifth migration; `inventory.int-spec.ts`, `suppliers.int-spec.ts`, `delivery.int-spec.ts` and a test helper for stock. Changed: the Prisma schema, the settings schema, the worker, the seed, the application module, the delivery service, the catalogue's rows, product service and demo data, the access and discovery tests |
| `apps/web` | 174 | New: nine staff routes, `components/admin/stock.tsx`, `supplier.tsx` and `delivery.tsx`, `components/catalogue/delivery-options.tsx`, and two test files. Changed: the product page, the help page and the delivery policy text, the audit log page, the size form, the form schemas, the formatting helpers, the catalogue loader functions, the route list and table, the design-system page |
| `packages/contracts` | 25 | New: `inventory.ts`, `suppliers.ts` and their tests. Changed: `delivery.ts`, `catalogue.ts` and `catalogue-admin.ts` (fields added, none removed), `audit.ts`, `problem.ts` |
| `e2e` | 23 | New: `inventory.spec.ts`. Changed: discovery, storefront, layout, links, access, the shared settings and the shared helpers |
| `docs` | 31 | New: ADR 0019. Updated: this file, the plan, traceability, the development guide, the UI specification, the API contract, the data model, the ADR index and the status line of ADR 0006 |
| Root | 17 | Changed: `AGENTS.md`, `README.md`, `.env.example` |

### Changes outside the repository

Made on this machine during Phase 6:

- The development database had the migration of this phase already; `npm run db:seed` then added the inventory demo account, the demo warehouse and its stock, the packed sizes, the two delivery methods and the two demo suppliers. Nothing in it was removed or reset.
- The test database was emptied several times by restarting its container: before each of the two rounds of final runs, and around the switch-off checks, one of which damages stock records on purpose. Each run set it up again from the five migrations and the seed. The development database was not touched by that.
- For the long runs, the same small script as in Phases 3 to 5 asked Windows not to go to sleep. It changed no power setting and was ended after the last run.
- No development server was started in this phase. Nothing was left listening on ports 3000, 3100, 4173 to 4175 or 5173.
- `.env` was not changed: the three new settings have defaults, and `.env.example` lists them.

## Phase 5

### Goal and scope

Let a buyer find a product in the catalogue of Phase 4: search that works by name, product code, brand, specification and other words for the same thing, and forgives a slip of the finger; suggestions while typing; category and search lists that can be narrowed by what their products differ in, put in order and read a page at a time, with every choice kept in the address; and a product page on which the code, the price, the pack and the specifications follow the size that was chosen, a size that cannot be ordered is shown as such, a gap in the specifications is shown as a gap, and the store says whether it delivers to a PIN code.

Not in scope, and not built: stock, suppliers, delivery charges and the staff screens for delivery areas (Phase 6); the cart and checkout (Phase 7); business prices in lists and on product pages (Phase 9); a staff screen for synonyms (Phase 10); brand pages, wishlist and compare (Phase 11). The prompt asks for "availability": there is no stock before Phase 6, so availability here is what staff have stated about a size (on sale, or shown as unavailable), and the page says that the store keeps no stock figures yet.

Requirements touched: FR-02 and FR-03 (built and verified), FR-04 (verified; adding to the cart is Phase 7), FR-01 (lists now filtered, ordered and paged), FR-06 (the check of a PIN code against a list is built; charges, the cart and the checkout follow in Phases 6 and 7), NFR-01, NFR-03 and NFR-06 (kept true for the new pages and routes). See [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). The decisions are in [ADR 0018](adr/0018-discovery-as-built.md); the screens are in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 13; the endpoints are in [API_CONTRACT.md](API_CONTRACT.md); the tables are in [DATA_MODEL.md](DATA_MODEL.md).

Assumptions made, all reversible: search stays in PostgreSQL; a list is filtered by the price on its cards, which is that of a product's first size; a filter is applied with a button, not on every tick; sample delivery PIN codes are Bengaluru's; nineteen groups of synonyms are enough to start with; and "related" means the same category, nearest in specification first.

### Checklist

Each line is a deliverable from the Phase 5 prompt or from the Phase 5 backlog row.

- [x] Category, search, listing and product pages connected to the catalogue API. Every number, price and label on them is what the API sent.
- [x] Search by title, by product code (whole, in part, and the code of any size) and by synonym: nineteen launch groups, among them castor and caster, PTFE tape and Teflon tape. Also by brand, category and specification value. A plural finds its singular; every word must be found.
- [x] Spelling tolerance: when nothing matches as typed, the nearest spelling among the catalogue's own words is tried, and the page says so. A word with nothing near it stays "no results".
- [x] Suggestions while typing, a quarter of a second after the typing stops, from two characters: categories and products, usable with the arrow keys, Enter and Escape, and dropped silently if the request fails.
- [x] Filters that fit each category: built from the specifications the category marks as filterable (its parent's included), the brand and the price. Values of one filter widen, different filters narrow; each value shows how many products it would leave.
- [x] Order: the store's own, name, price up and down, newest; search adds best match (an exact code first, then a code that begins with the text, then a title with every word).
- [x] Pages of 24, with an address for each, and a plain answer for a page past the end.
- [x] Back navigation and filter persistence: every choice is in the address, read by the server, and restored by back, forward, reload and a pasted link. The controls work without scripts.
- [x] Technical specification table: every specification the category asks for, with its unit; one the product does not give reads "Not specified".
- [x] Image gallery: the approved pictures of a product with a row of thumbnails, each with its own address. With no picture, the category's drawing and the sentence that it is one, as before.
- [x] Size, finish and pack selection: each size or pack is a link; the server draws the code, price, pack, order quantities, quantity prices and specifications of the chosen one. Nothing is worked out in the browser.
- [x] Tier price display: "Prices for larger quantities" for the chosen size, as ranges of packs.
- [x] Availability, honestly: "On sale" with the sentence that the store keeps no stock figures yet; a size staff marked as unavailable is listed, has no price and says "Not available to order". Staff set that state on the size's own screen.
- [x] PIN-code eligibility: a check against the store's list. The answer is yes or no and the town; it states no time and no charge. The list is sample data on a development machine and empty anywhere else.
- [x] Comparable filter metadata: `GET /categories/:slug/filters` gives each filter with its code, label, unit and counted values, the same shape for every category.
- [x] A real recommendation rule: up to four products of the same category, those sharing the most specification values first, and the page states the rule.
- [x] The frontend fabricates no stock and no price, and no public answer carries a business price.
- [x] Each new component has a working example on the design-system page.
- [x] Documents updated; ADR 0018 written; ADR 0009 marked as carried out, with the one change.

Left out on purpose, and recorded under "Differences from the plan": trigram matching, a search column on the product table, filters applied on every tick, filtering in SQL, a staff screen for synonyms and PIN codes, and a delivery charge in the delivery check.

### What exists now

| Area | What it does |
|---|---|
| Search (`apps/api/src/modules/catalogue`) | `search-terms.ts` turns typed text into a plan (words, plurals, synonyms, a possible product code); `search.provider.ts` is the interface and its PostgreSQL implementation (full-text matching in four bands, and the nearest word by edit distance); `launch-synonyms.ts` holds the nineteen groups |
| Lists (`listing.ts`, `catalogue.service.ts`) | Filtering, counting and ordering as pure functions over one lean row for each public product; the category filters route; related products; suggestions |
| Delivery (`apps/api/src/modules/delivery`) | A new module with one public route, the PIN-code check, and the sample list |
| Database | Migration `20261219130808_discovery`: `product_search` with the trigger function that keeps it, `search_synonyms`, `serviceable_pincodes`, the `unavailable` state of a size, and the `fuzzystrmatch` extension |
| Shared shapes (`packages/contracts`) | `catalogue.ts` extended (filters, orders, facets, suggestions, related products, `specificationFields`, `unavailableVariants`, `correctedQuery`); `delivery.ts`, new |
| Store pages (`apps/web/app/routes`) | `category.tsx` and `search.tsx` with the filter panel, the order, the filters that are on and pages; `product.tsx` rewritten around the chosen size |
| Components | `listing-controls.tsx` (filter panel, order, filter chips), `option-chooser.tsx`, and the suggestion list in `search-form.tsx`; `lib/listing.ts` reads and writes a list's address, `lib/suggestions.ts` checks what the suggestion request returns |
| Staff | The status of a size has a third value, "Shown as unavailable" |
| Seeders | Synonym groups everywhere; eleven sample PIN codes and one unavailable sample size where demo data is allowed |
| Browser tests (`e2e`) | `discovery.spec.ts`, new; search, storefront, layout, links, page-head and design-system files brought up to the new pages |

Of the planned addresses, 26 still answer with a labelled "Planned" page: Phase 5 built no new address, it finished three that existed.

### Checks that ran

All on 19 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed on the final code, in 216 seconds. At the end of the phase it ran four times and passed four times: each of the first three was followed by a run of the browser tests that led to one small change (see "Browser runs that failed"), and the command was repeated after each. The fourth is the one counted here |
| Formatting, lint, typecheck | All files match; no lint errors or warnings; contracts, API, web app and server, and browser tests typecheck. `npm run format:check` was run once more after this file was written |
| Unit and integration tests | 1,389 passed, none failed: contracts 127 in 6 files (51 more than at the end of Phase 4, one file new); API 657 in 29 files (119 more; the three new files are `discovery.int-spec.ts`, which runs against the test database, and the unit tests of the search plan and of filtering, counting and ordering); web 605 in 25 files (83 more; four files new: the list's address, the suggestion reader, the search box and the list controls) |
| Production build | API and web app built |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`): 786 tests, 747 passed, 39 skipped by design (tests written for one width only), none failed, 16.6 minutes. Desktop and phone run 315 tests each, the two middle widths 58 each, the API-down set-up 32 and the indexing-on set-up 8. That is 96 more than in Phase 4: the 30 tests of `e2e/discovery.spec.ts` at two widths, and nine new kinds of page at four. The run with four browsers was not tried again: the antivirus that made it fail in Phase 4 is still installed |
| Browser runs that failed, and what was done | Two runs of part of the suite and three full runs came before the one counted above. **First part-run** (the new file with the search and storefront files, 142 tests; 11 failed, all in the new file): two wrong expectations in the tests, one test that read a list before it was redrawn, and three findings in the pages, all corrected. The order form put the store's own order into the address (`sort=relevance`) when it only needed to leave it out; pressing Enter in the search box opened a suggestion that the pointer happened to rest on, where it should search for what was typed; and a test's own check for "business" matched the buyer-type links, not a price. **Second part-run** (nine files, 500 tests; 3 failed): "Store order" could not be chosen again once another order was on, because the field is required and its option had an empty value; and at phone width the sample product "Slotted angle rack, 4 shelves, 900 × 300 × 1500 mm" stuck ten pixels out of its card, because its three sizes are kept on one line. A third size may now move to the next line. **First full run** (786 tests; 20 failed, one cause): the line that reads the number of suggestions to a screen reader is in the header of every page and had the role "status", so ten older tests of account and sign-in pages, which look for the page's one status message, found two. The line is now a polite live region without that role, which a screen reader treats the same way. **Second full run** (786 tests; 1 failed): a test tapped a suggestion and typed its next word in the instant between the change of address and the move of focus to the new page, so the search box lost focus and its list closed. A person cannot type in that gap; the test now waits for the focus, and then passed 24 times in a row. **Third full run** (786 tests; all passed, 20.3 minutes): nothing failed, but in its phone screenshot of the product page the table of prices for larger quantities had its price column half out of sight, to be reached by scrolling the table sideways: the shared table keeps a minimum width meant for wide tables. A table of few short columns can now be marked as narrow, the product page marks this one, and a browser test checks that nothing of it is scrolled away. Because the code changed, both commands were run once more; that fourth run is the one counted |
| Layout at four widths | 58 kinds of page (9 of them new), each at 360, 768, 1024 and 1440 pixels: loads without unexpected console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 232 tests, all passed. The new kinds: a filtered category, a category with no match, a search of two pages, a filtered search, a search with the spelling notice, a product with a size chosen, with an unavailable size chosen and with a refused PIN code, and the list controls on the design-system page. The open suggestion list passes the sideways and axe checks inside its own test at desktop and phone width |
| Screenshots looked at by a person's eye | Nine of the 40 new screenshots were looked at, whole or in the part that is new. Phone: a filtered category, a category with no match, the cards of the two-page search, the spelling notice, the open suggestion list, the product page with a size chosen and a delivery answer, and the product page with an unavailable size chosen and a PIN code the store does not deliver to. Desktop: a filtered category and the product page with a size chosen. One flaw was seen, in the run before the final one, and corrected: the price column of the table of prices for larger quantities was half out of sight on a phone (see the row above); the same part of the final run's screenshot was looked at again and shows the whole table. The other 31 were checked by the automated layout rules only |
| Pages looked at in a browser while they were built | With `npm run dev`, at 360 and 1440 pixels: a filtered category, a search with the spelling notice, a product page by default and with an unavailable size and a PIN-code answer, the suggestion list, and the filter panel open on a phone. Nine arrangements of page answered 200 with no console error and nothing sticking out. By hand: the suggestion list by keyboard, focus after a move to another page, a size chosen without the page jumping, and the browser itself refusing a PIN code of two digits. One flaw was seen and corrected: the two price boxes did not line up in the narrow filter column |
| Search, filters and the product page through the real pages | The browser tests, at desktop and phone width (`e2e/discovery.spec.ts`, 30 tests): two categories offer different filters, each from its own specifications; values widen and filters narrow, with the counts and the list checked against the sample catalogue; a price range; no match, with the way back; nonsense in the address ignored; the same list from a fresh address and with scripts off; orders, with the filters kept; back and forward; pages, and a page past the end; suggestions by keyboard and by tap, and without an answer from the server; search by code, part of a code, the code of a size, a specification value, a brand, a synonym and a plural; the spelling notice; a search narrowed by category and then by that category's filters; a size chosen (code, price, pack and quantity prices change, the address follows, history does not fill); an unavailable size; "Not specified"; related products; the PIN-code check, with and without scripts; and what the public is sent |
| Tests that really test | Six rules were switched off on purpose, one at a time, and tests failed each time: search results not read again through the public condition (1 test failed), business quantity prices sent to everyone (3), specification filters ignored (8), a switched-off PIN code answered as delivered to (2), any spelling within three letters accepted (3), and a size that is not on sale listed as unavailable (3). The last is kept in two places, the query and the function that builds the answer; with only the query changed no test failed, because the second place still held, and with both changed three failed. Each file was restored and compared with its original by checksum. A seventh, the cards of found products not read through the public condition, was not run: the first covers the same path |
| Migrations | The discovery migration was applied to the development database by `prisma migrate deploy`. The test database's container was restarted before the final runs, which emptied it; `npm run check` then applied all four migrations in order to the empty database, and an API test compares the result with the Prisma schema. The trigger function that keeps the search rows, and the rule that a PIN code is six digits, are exercised by tests that write to the database directly (`discovery.int-spec.ts`, "the search rows" and "delivery check") |
| `npm run db:seed` | Run on the development database, which already held the Phase 4 catalogue: it added the nineteen synonym groups, the eleven sample PIN codes and the one unavailable sample size, and changed nothing else. Counted afterwards: 40 products, 75 sizes, 19 groups, 11 PIN codes. The browser tests seed the test database at the start of every run |
| The servers' own logs during the browser run | Read after the final run, at the level the test servers log (warnings and errors). No error-level line. The 530 warning-level lines are all answers the tests ask for: 400 (18), 401 (86), 403 (196), 404 (164), 409 (8), 410 (12) and 422 (46). No line holds an email address, a password, a cookie, a token, a query string, a word that was searched for or a PIN code that was checked. One Node warning from the database driver, once (known issue 31); the warning about listeners on the compression stream (known issue 25) did not appear |
| Search for credentials in the committable files | 413 files. Nothing in the files of this phase. The hits are the ones reviewed in Phase 3: the local database password, the example secret and the demo password in `.env.example`, the throwaway password in the CI file, and made-up values inside tests. The browser bundle (107 files) holds no setting of the server |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages. No package was installed in this phase |
| Line endings | None of the 412 committable files that hold text has Windows line endings |
| Links and file paths in the documentation | 168 links and 358 file paths written in the Markdown files, and 618 file names written without their folder, were checked against the repository. All lead to something that exists, with the two exceptions known since Phase 4, neither of which is meant to be a file in the repository: the media folder of the development server, which Git ignores, and the robots address, which the server answers. Run after this file was written |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run |
| A clean copy: the committable files in an empty folder, `npm ci`, then both commands | Done at the end of Phase 3; not repeated, as no package was installed in Phases 4 and 5 | A file that the working folder has and Git would not get would show only there |
| A large catalogue | 40 products, and the test-made products of the test database | Search and filters were not timed on thousands of products. A list is filtered in the API process and is limited to 5,000 products (known issue 37); performance is Phase 11 |
| Search quality with real product names | The catalogue is sample data | Which synonyms buyers need, and whether the spelling tolerance is too eager or too shy, can only be judged on the real catalogue (decision D21) |
| A hosted PostgreSQL | The standard Docker image only | The migration needs the `fuzzystrmatch` extension, as the catalogue migration needs `btree_gist`. A hosted database must allow both |
| The suggestion list with a screen reader | Automated rules and keyboard tests only | The list follows the published combobox pattern and passes axe while open; how it sounds was not heard |
| Real product pictures in the gallery | The store has none it may use | The gallery was exercised by the tests' own small pictures in Phase 4; its thumbnails were not seen with photographs |
| A security review by someone else | Phase 12 | This phase's tests are written by the same hand as the code |
| Screen reader pass; 200% zoom; high-contrast mode; a real phone; Firefox and Safari | As in Phases 2 to 4 | axe and the keyboard tests are automated; they do not replace a person |
| `npm run db:reset`; load, backup and restore | As in Phase 1 | |

### Gate result

| Gate item | Result | Evidence |
|---|---|---|
| Different category schemas show relevant filters | Pass | `GET /categories/:slug/filters` answers with the specifications that category marks as filterable, its parent's included, so two test categories with different specifications get different filters, and a filter one category does not have is ignored there (`discovery.int-spec.ts`, "filters"; `listing.spec.ts`). Browser: Fasteners offers Material, Finish, Thread size and Length; Plumbing offers Material, Nominal size and Connection; a search offers a category's filters once the category is chosen (`e2e/discovery.spec.ts`, "category filters" and "search"). No code names a category or a specification |
| Selected variant changes SKU, price and pack correctly | Pass | The API sends each size with its own code, pack, price, quantity prices and specifications (`discovery.int-spec.ts`, "product detail"). Browser: on the hex bolt, choosing "Pack of 200" changes the code to `DEMO-FF-5001-P200`, the price to ₹880 and the pack to 200, and takes away the quantity prices of the pack of 50; the address carries the choice and shows the same size again after a reload and with scripts off; an address that names no size of the product shows the first size (`e2e/discovery.spec.ts`, "product page: sizes and packs"). The server draws all of it; the browser works nothing out |
| Search and empty or no-result states work | Pass | By name, code, part of a code, the code of a size, brand, specification value, synonym and plural; an exact code first; every word needed; a near spelling corrected and said so, a far one not; punctuation and hostile text find nothing, not everything (`search-terms.spec.ts`, `discovery.int-spec.ts`, "search" and "suggestions"). Browser: the same through the pages, with the states for no results, a blank search, a search that is too long, a filter that leaves nothing and a page past the end, each with a way on (`e2e/discovery.spec.ts`, `e2e/search.spec.ts`) |
| Public queries expose only approved data | Pass | Search gives product ids only, and every list, search, suggestion, related list and product page is read through the one public condition: a draft, a hidden size and a product in a hidden category are found by nothing, even when a search row for them is put in place by hand (`discovery.int-spec.ts`, "what the public may see", "search", "suggestions", "related products"). An unavailable size has no price in any answer; no answer holds a business price, a cost or a stock figure (`discovery.int-spec.ts`; `e2e/discovery.spec.ts`, "what the public is sent"). The four new routes each carry an access rule (`access.int-spec.ts`). Three of these rules were switched off on purpose and tests failed |
| Mobile listing and product page pass visual and accessibility checks | Pass | At 360 pixels the filtered, empty, two-page and searched lists and the product page with a size, an unavailable size and a refused PIN code pass the layout and axe rules, as do the same pages at 768, 1024 and 1440 (`e2e/layout.spec.ts`); the 30 tests of `e2e/discovery.spec.ts` run at phone width as well, with the filter panel folded behind its "Filters" line. The phone screenshots of both were looked at by eye; the one flaw seen, a price column half out of sight in the table of prices for larger quantities, was corrected and looked at again |
| Both commands of the repository rules | Pass, with a condition | `npm run check` passed on the final code. `npm run test:e2e` passed on the final code with two browsers at a time, not with its usual four: same build, same 786 tests, same limits. The reason is the one recorded in Phase 4 (an antivirus on this machine); a run with four browsers on a machine without it, or CI's first run, should confirm it |

Phase 5 gate: **passed**, with the condition in the last row. What stays open does not block Phase 6: the first real CI run; a browser run with four browsers; the owner's review of ADR 0018 and of the new pages; and decisions D2, D21 and D22, which matter only when real products and real delivery areas are loaded.

### Mocked, sandbox-only or provisional

- The catalogue is still the 40 sample products of Phase 4, with one sample size more: `DEMO-FF-5004-M12`, marked as unavailable so that the page has an example. All carry the "Demo" label.
- **The delivery list is sample data**: ten Bengaluru PIN codes and one paused one, seeded only where demo data is allowed, and labelled "Demo" in every answer. Staging and production start with an empty list. Which PIN codes the store really serves is decision D2.
- The delivery check states no charge and no time, because neither has been decided (D7).
- "Availability" is a state staff set by hand on a size. There is no stock; Phase 6 brings it.
- The nineteen synonym groups were chosen for the sample catalogue. They are a starting list, not a study of how buyers search (D21).
- Related products follow one rule from the specifications. Nothing is based on sales, because there are none.
- Prices for verified businesses are still sent to nobody. Filters and price orders use the public price.
- There is still no payment, SMS or hosting provider in the code.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| ADR 0009: `pg_trgm` for spelling tolerance and for the start of a product code | Edit distance (`fuzzystrmatch`) over the words of published products. Measured on the sample catalogue, trigram similarity rated "chainsaw" closer to "chair" than "hinje" to "hinge", so no threshold could correct one without the other. The start of a code is matched by the full-text index | ADR 0018 section 2 |
| ADR 0009 and the data model: a `search_vector` column on `products` | A table of its own, `product_search`, written only by a trigger function, so the catalogue's writes do not have to know about search | ADR 0018, DATA_MODEL |
| The API contract: `GET /products` takes `q` and `inStock` | Searching stays on `GET /search`, which takes the same filters; `inStock` waits for stock | API_CONTRACT |
| The API contract: the delivery check takes an offer and a quantity and answers with a charge | It takes a PIN code and answers yes or no with the town. Charges are not decided, and nothing can be ordered yet | ADR 0018 section 8 |
| `serviceable_pincodes` in Phase 6 | The table and the public check are built now, because the product page needs them; its staff screen stays in Phase 6 | DATA_MODEL |
| Filters worked out by the database | Worked out in the API process, over lean rows read through the one public condition, with a limit of 5,000 products for a list | ADR 0018 section 3, known issue 37 |
| The UI specification's `/search` as a client-rendered page | Rendered on the server like every other page, so its filters work without scripts. It is still never indexed | UI_UX_SPEC section 13 |
| Choosing a size "belongs with the cart, in Phase 7" (Phase 4's note) | Built now, as the Phase 5 prompt asks: the chooser sets what the page shows. Adding the chosen size to a cart is still Phase 7 | UI_UX_SPEC section 13 |
| Seeding never changes what exists | Still true for every row that exists. It now also adds a sample size that is missing from a sample product, so that an older development database gets the unavailable size | ADR 0018 section 10 |

No package was installed in this phase.

### Files

Nothing has been committed. The repository now holds 413 files that would be committed, against 386 at the end of Phase 4.

| Area | Files now | What Phase 5 added or changed |
|---|---|---|
| `apps/api` | 161 | New: `search-terms.ts`, `search.provider.ts`, `listing.ts`, `launch-synonyms.ts` and their unit tests; the `delivery` module; the fourth migration; `discovery.int-spec.ts`. Changed: the Prisma schema, the catalogue's rows, service, controller, module, seeders and demo data, the publication rules, the application module, the seed, the test setup |
| `apps/web` | 159 | New: `listing-controls.tsx`, `option-chooser.tsx`, `lib/listing.ts`, `lib/suggestions.ts`, `site/navigation-state.ts` and four test files. Changed: the category, search and product pages, the search form, the focus handling on navigation, the catalogue loader functions, the design-system page, the staff size form |
| `packages/contracts` | 21 | New: `delivery.ts` and its tests. Changed: `catalogue.ts` (fields added, none removed), `catalogue-admin.ts` (the third state of a size) |
| `e2e` | 22 | New: `discovery.spec.ts`. Changed: search, storefront, navigation, layout, links, page head, indexing and design system |
| `docs` | 30 | New: ADR 0018. Updated: this file, the plan, traceability, the development guide, the UI specification, the API contract, the data model, the ADR index and the status line of ADR 0009 |
| Root | 17 | Changed: `AGENTS.md`, `README.md` |

### Changes outside the repository

Made on this machine during Phase 5:

- The development database has the discovery migration, the nineteen synonym groups, the eleven sample PIN codes and the unavailable sample size. Nothing in it was removed or reset.
- The test database, which had grown through the day, was emptied once more by restarting its container before the final runs; the runs set it up again from the four migrations and the seed. The development database was not touched by that.
- For the long runs, the same small script as in Phases 3 and 4 asked Windows not to go to sleep. It changed no power setting and was ended after the last run.
- A development server was started for looking at the pages, and stopped again. Nothing was left listening on ports 3000, 3100, 4173 to 4175 or 5173.
- `.env` was not changed: the phase added no setting.

## Phase 4

### Goal and scope

Put the catalogue into the database and give staff the screens to manage it: categories with the specifications each asks for, brands, products, their sizes and packs, a price for each size with lower prices for larger quantities, pictures, and a publication state that decides what the public may see. Products can be drafted one at a time or imported from a CSV file. The storefront of Phase 2 now reads all of this from PostgreSQL through the API; the fixed list in the API's code is gone.

Not in scope, and not built: filters, sorting, paging of long lists and search proper (Phase 5); stock, suppliers and delivery areas (Phase 6); cart and checkout (Phase 7); showing business prices to verified businesses (Phase 9). The prompt asks for "labelled stock" in the demo set: there is no stock before Phase 6, so the demo set has labelled prices only, and no page makes any statement about availability.

Requirements touched: FR-01, FR-02 and FR-04 (now served from the database), FR-21 (the catalogue half built and verified; stock follows in Phase 6), FR-03 (the specifications that filters will use exist; no filter is built), NFR-01, NFR-03 and NFR-06 (kept true for the new screens and routes). See [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). The decisions are in [ADR 0017](adr/0017-catalogue-as-built.md); the screens are in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 12; the endpoints are in [API_CONTRACT.md](API_CONTRACT.md); the tables are in [DATA_MODEL.md](DATA_MODEL.md).

Assumptions made, all reversible: categories have two levels; catalogue staff may publish what they drafted themselves (decision D18); pictures are files on the API's disk behind one interface (D11); one row of an import file is one size, and rows with the same title in the same category make one product; a product's address never changes once it exists.

### Checklist

Each line is a deliverable from the Phase 4 prompt or from the Phase 4 backlog row.

- [x] Relational catalogue: category hierarchy (two levels), brand, product, media, variant (a size or pack) with its canonical product code, the store's seller record, offers, tier pricing, pack unit and size, minimum quantity, specifications, publication state.
- [x] Product, variant and offer kept apart, with `seller_id` on every offer. There is one seller, the store; the database refuses a second offer for the same size from it, and nothing in the API or the screens can create another seller.
- [x] Category specifications: each category says which specifications its products have (text, number with a unit, one of a list, yes or no), which are required, and a subcategory takes over those of its parent. Values are checked and stored in one form by the API.
- [x] Staff table view of products, with a filter by state, a search by title or code, and pages of 25.
- [x] Staff forms to draft and edit a product, its sizes, prices and quantity prices, and its pictures.
- [x] Review, publish and unpublish: draft, in review, published, unpublished, with a note when a product is sent back or taken out of the store. Publishing is refused, with the reasons, while anything is missing; a change that would leave a published product incomplete is refused.
- [x] Only approved, non-restricted products can be published: a product in a hidden or restricted category cannot be, and one that is already public disappears when its category is hidden or restricted. Only an administrator can add a category, show one or lift a restriction, with a reason.
- [x] Validation of specifications, product codes, quantities and prices, by the API, with the message beside the field.
- [x] Validation of uploads: the kind of picture is read from its bytes (PNG, JPEG, WebP), SVG is refused, at most 2 MB and 4000 pixels, at most eight to a product, the file name made safe, and the file stored under a name the server makes up.
- [x] Media rights: every picture needs a description, a source and a statement of the right to use it, and is public only after a member of staff approves it.
- [x] CSV import: a preview that changes nothing, a report of the rejected rows that can be downloaded, corrected and uploaded again as it is, duplicate detection inside the file and against the catalogue, and an audit entry for the check and for the import. An import creates drafts only, all of them or none, and never changes an existing product.
- [x] A small demo set across the eligible categories: 40 products with 74 sizes in the eight launch categories, three demo brands, every product and price labelled as a demo. No pictures and no stock (see "Mocked, sandbox-only or provisional").
- [x] Product data served by the real API from the database: home page, category pages, buyer-type pages, product pages, search and the sitemap.
- [x] Stable addresses and unique constraints: a slug is unique and never changes; a product code is stored in capitals and is unique across the catalogue, however it was typed; a brand name is unique whatever its capitalisation; the same picture cannot be added to a product twice.
- [x] Every catalogue change in the audit log, in the same transaction as the change.
- [x] The three planned staff pages (products, categories, brands) replaced by built ones; eight more staff addresses added.
- [x] Documents updated; ADR 0017 written.

Left out on purpose, and recorded under "Differences from the plan": a second approver for publishing, deleting a size, changing existing products by import, a picture for each size, private (signed) picture addresses, and showing business prices.

### What exists now

| Area | What it does |
|---|---|
| Catalogue (`apps/api/src/modules/catalogue`) | Public reads (categories, products, one product, search, approved pictures); staff routes for products, sizes, quantity prices, pictures, imports, categories, specifications and brands; the publication rules; the check of specification values; the CSV reader; the picture probe; picture storage |
| Database | Migration `20261219051827_catalogue`: `categories`, `category_attributes`, `brands`, `sellers`, `products`, `variants`, `offers`, `price_tiers`, `product_media`, `import_jobs`, `import_rows`, with the rules that matter also written as constraints and triggers: two levels of category, no overlapping quantity prices, one offer for a size from a seller, exactly one seller and only of the store's own kind, unique slugs and product codes in a fixed form, a price above zero for anything that can be bought |
| Shared shapes (`packages/contracts`) | `catalogue.ts` (public, extended: brand, sizes, specifications, pictures, quantity prices, sale mode) and `catalogue-admin.ts` (staff); the `catalogue.*` audit actions |
| Staff pages (`apps/web/app/routes`) | Products (list), new product, one product (publication, details, sizes, pictures, delete), new size, one size (with quantity prices), import (upload and history), one import (result, rejected rows, import), the rejected-rows download, categories (list and add), one category (wording, visibility, specifications), brands |
| Storefront | The product page shows the brand, the description, the specifications, the sizes with their codes, packs and prices, quantity prices and approved pictures. Cards show the brand, "from" prices, the number of options, and "Price on quotation" |
| Form kit | Forms with a file (`ValidatedForm upload`, `FileInput`), with a size limit on every form the server reads |
| Seeders | The eight launch categories with their specifications, in every environment; three demo brands, 40 demo products and a sixth demo account (`demo.catalogue@shop.example`), on a development machine only. Seeding adds what is missing and overwrites nothing |
| Browser tests (`e2e`) | `catalogue.spec.ts`, new; the access, layout and storefront files extended to the new pages |

Of the planned addresses, 26 still answer with a labelled "Planned" page.

### Checks that ran

All on 19 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed on the final code, in 231 seconds. It ran three times in the phase. The first run failed on one test: a fixture in the tests of the shared shapes that did not have the new fields of a product card; the fixture was corrected and three cases added. The second passed (542 seconds, while the machine was loaded by other programs; see the row on browser runs). The third, after the last changes to pages and tests, is the one counted here |
| Formatting, lint, typecheck | All files match; no lint errors or warnings; contracts, API, web app and server, and browser tests typecheck |
| Unit and integration tests | 1,136 passed, none failed: contracts 76 in 5 files; API 538 in 26 files, of which 196 tests in six files are the catalogue's: three files against the test database (123 tests) and three unit files (73). Four of the six are new; the two from Phase 2 were rewritten for the database; web 522 in 21 files, one of them new |
| Production build | API and web app built |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final code **with two browsers at a time** (`npm run test:e2e -- --workers=2`): 690 tests, 651 passed, 39 skipped by design (tests written for one width only), none failed, 22.8 minutes. Desktop and phone run 276 tests each, the two middle widths 49 each, the API-down set-up 32 and the indexing-on set-up 8. With its usual four browsers the same set did not pass on this machine on this day; the next row says why |
| Browser runs that failed, and what was done | Four full runs before it did not pass. **First** (four browsers): stopped by hand after ten minutes, because tests that take five seconds were taking thirty. The cause was outside the code: an `npm run dev` left running since the morning, whose API and worker had each been using a whole processor core since a build emptied the folder they watch (known issue 32). **Second** (two browsers, with that still running; 641 passed, 6 failed, 10 not run): four faults in tests, two time limits. Two checks of the product page matched twice, because the price and the pack now also stand in the table of sizes; and the link crawl followed the link to every product, category and import that earlier tests had made and passed its limit of 600 addresses. The crawl now keeps to the list pages of the back office, as it already did for businesses. **Third** (four browsers, after `npm run dev` was stopped; 645 passed, 6 failed): one real finding, five time limits. The crawl, which now reaches the staff list of products, found that it marked sample products "Demo" where the rule and the store say "Demo product"; the three staff pages were changed to the same words. **Fourth** (four browsers, after the test database was emptied and the long catalogue tests were set to run one after another; 644 passed, 7 failed): all seven were 30-second time limits in sign-in, business and layout tests that have not changed since Phase 3, different tests from the run before, and one of them could not open a browser page at all in that time. Measured during that run: an antivirus that was installed on this machine at about 15:30 was using one to one and a half processor cores. The site was then timed by itself on the same data: every catalogue read of the API under 30 ms, every write under 200 ms with sixteen at once, and every page of the web server under 80 ms, under half a second with twelve at once. So the fifth run used two browsers, and passed (known issue 36) |
| Layout at four widths | 49 kinds of page (8 of them new), each at 360, 768, 1024 and 1440 pixels and each opened as the kind of account it is for: loads without unexpected console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 196 tests, all passed. The product, size, import-result and category pages, which have no fixed address, pass the sideways and axe checks inside the catalogue tests at desktop and phone width |
| Screenshots looked at by a person's eye | Eight of the 42 new screenshots were looked at. Desktop: a published product in the back office, the result of an import check, a category with its specifications. Phone: the staff list of products, a size with its quantity prices, the result of an import check, the list of categories, and the product page of the store. Nothing was cut off or out of place. Three small flaws were seen and recorded, not fixed: the table of sizes on a phone (known issue 33), a required specification marked "(optional)" (34) and a narrow column in the category list on a phone (35). The other 34 were checked by the automated layout rules only |
| The catalogue through the real pages | The browser tests sign in as catalogue staff and, through the pages alone, draft a product, are refused publication with the reasons, complete it, add a size, send it for review, publish it, see it in the store as a visitor, take it out with a reason and see it gone; add and remove a quantity price; upload a file that is not a picture, an `.svg`, and a real picture, approve it, see it in the store and remove it; check a CSV file with good and bad rows, download the rejected rows, import, and check the same file again; and as an administrator add a category, which starts hidden, and give it specifications (`e2e/catalogue.spec.ts`) |
| Tests that really test | Seven rules were switched off on purpose, one at a time, and the API tests failed each time: "published" taken out of the one condition for what the public may see (3 tests failed), "not restricted" taken out of the condition for a public category (1), the publication check made to find nothing (11), hiding and restricting a category opened to catalogue staff (1), the picture probe made to accept any file (5), the import check for a code that is already in the catalogue (3), and the order of the publication steps (1). Each file was restored and compared with its original by checksum |
| After a restart | The development database's container was restarted: 40 products, 74 offers, 8 categories and 3 brands before, and the same after. An API test builds the application a second time on the same database and reads the same catalogue (`catalogue.int-spec.ts`, "after a restart"). The browser tests start fresh server processes for each run against a database that earlier runs filled, and seeding there changes nothing that exists |
| Migrations | The catalogue migration was applied to the development and the test database by `prisma migrate deploy`. Some of the constraints it adds are exercised by tests that write to the database directly, past the API: the one seller, and codes, quantities and prices that make no sense (`catalogue-admin.int-spec.ts`, "rules the database keeps by itself"); the two levels of category and unique brand names through the API |
| `npm run db:seed` | Run on the development database earlier in the phase: eight categories, three brands, 40 products with 74 sizes and the sixth demo account, all still there at the end of the phase. An integration test runs the seed a second time and counts the same categories, specifications, brands, products and sizes; the browser tests seed the test database at the start of every run |
| The servers' own logs during the browser run | Read after the final run, at the level the test servers log (warnings and errors). No error-level line. The 515 warning-level lines are all answers the tests ask for: 400 (18), 401 (86), 403 (196), 404 (149), 409 (8), 410 (12) and 422 (46). No line holds an email address, a password, a cookie, a token or a query string. One Node warning from the database driver, once (known issue 31); the warning about listeners on the compression stream (known issue 25) did not appear |
| Search for credentials in the committable files | 386 files. Nothing in the files of this phase. The hits are the ones reviewed in Phase 3: the local database password, the example secret and the demo password in `.env.example`, the throwaway password in the CI file, and made-up values inside tests. `.env`, the picture folder and build output are not among the committable files |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages. No package was installed in this phase |
| Line endings | None of the 384 committable text files has Windows line endings |
| Links and file paths in the documentation | 27 documents: 150 links and 238 file paths written in them all lead to something that exists. Run after this file was written |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run. On Linux the picture folder and file names behave differently from Windows; the storage code builds paths with Node's own functions, but it has run on Windows only |
| A clean copy: the committable files in an empty folder, `npm ci`, then both commands | Done at the end of Phase 3; not repeated in this phase, where no package was installed | A file that the working folder has and Git would not get would show only there. The list of committable files was read: the picture folder and build output are not in it |
| Migrations applied to an empty database | The catalogue migration was applied to two databases that already had the first two | The three migrations in order on an empty database run in CI's first step, which has never run |
| Real product pictures, large ones | There are none; the tests draw small pictures themselves, and one test sends a file just above the limit | How a 2 MB photograph looks on the product page, and how long an upload takes on a slow line, were not seen |
| A large import | The tests import a handful of rows; the limit of 500 rows and of file size is tested by sending one row too many | How long a 500-row import takes was not measured |
| A large catalogue | 40 products, and a few hundred test products in the test database | Lists in the store have no pages yet (known issue 29); performance is Phase 5 and Phase 11 |
| Two API processes at once | One process is run | Pictures on a local disk would not be shared (known issue 26) |
| A security review by someone else | Phase 12 | This phase's tests are written by the same hand as the code |
| Screen reader pass; 200% zoom; high-contrast mode; a real phone; Firefox and Safari | As in Phases 2 and 3 | axe and the keyboard tests are automated; they do not replace a person |
| `npm run db:reset`; load, backup and restore | As in Phase 1 | |

### Gate result

| Gate item | Result | Evidence |
|---|---|---|
| Draft and unsupported items cannot appear publicly | Pass | A draft, a product in review, one taken out of the store, one with no size on sale, one in a hidden category, one in a restricted category and one in a subcategory of either: each is a 404 on its own address and absent from the full product list, its category's list and the search; an approved picture of a product that is not public is a 404 too; a product in a hidden or restricted category cannot be published at all. The sitemap is built from the same product list (`catalogue-admin.int-spec.ts`, "what the public sees" and "publishing"). Browser: the address of a draft is "Page not found" until it is published and again after it is taken out (`e2e/catalogue.spec.ts`) |
| Authorised publish and unpublish works | Pass | Catalogue staff and administrators publish and unpublish; sales staff, a customer and a visitor are refused by every staff route and every staff page; each step is allowed only from the states it belongs to, and sending back or taking out needs a reason; each step is in the audit log with the person who took it (`catalogue-admin.int-spec.ts`, `access.int-spec.ts`). Browser: the whole path through the pages, and the refusals (`e2e/catalogue.spec.ts`, `e2e/access.spec.ts`) |
| Invalid data and invalid imports are rejected | Pass | Titles, codes, packs, prices, minimum quantities, quantity prices that overlap or are not lower, specification values of the wrong kind or outside their list, unknown specifications: refused with the field named. Pictures: wrong content, SVG, too large, too many, the same twice, no description or source. Imports: a file that is not CSV, a wrong or missing heading, a row with a bad value, a duplicate inside the file or against the catalogue, an unknown or restricted category, too many rows; a file with rejected rows can still import its good rows, as drafts only, and nothing at all is imported if the catalogue changed between the check and the import (`catalogue-admin.int-spec.ts`, `catalogue-import.int-spec.ts`, `catalogue-helpers.spec.ts`, `import-rows.spec.ts`, `catalogue-forms.spec.ts`). Browser: the messages beside their fields (`e2e/catalogue.spec.ts`) |
| Stable slugs and unique constraints prevent duplicates | Pass | A product's address is made from its title once and stays when the title changes; a second product with the same title gets a numbered address of its own, and a chosen address that is taken is refused; a code that any other size has is refused, in any product; a code can be corrected only until the product is first published; a brand name or address that exists is refused, whatever the capitalisation; the database itself refuses a second seller and codes, quantities and prices that make no sense, when written past the API (`catalogue-admin.int-spec.ts`, "addresses and codes" and "rules the database keeps by itself") |
| The catalogue persists after a restart | Pass | See "After a restart" above |
| Both commands of the repository rules | Pass, with a condition | `npm run check` passed on the final code. `npm run test:e2e` passed on the final code with two browsers at a time, not with its usual four: same build, same 690 tests, same limits. The cause is this machine on this day (an antivirus installed during the phase), measured and described under "Browser runs that failed"; a run with four browsers on a machine without it, or CI's first run, should confirm it |

Phase 4 gate: **passed**, with the condition in the last row. What stays open does not block Phase 5: the first real CI run; a browser run with four browsers once the antivirus leaves the repository alone; the owner's review of ADR 0017 and of the eight categories with their specifications; and decisions D18 to D20, which matter only when real products are loaded.

### Mocked, sandbox-only or provisional

- The 40 products, their codes (all beginning `DEMO-`), their prices and the three brands are made up. Each product is marked as sample data, so its card, its page and its prices carry the "Demo" label, and each brand's name ends in "(demo brand)". They exist only where demo data is allowed; staging and production get the eight categories and nothing else.
- There are no product pictures. The store has no picture it has the right to use, so none is seeded and a product page shows its category's drawing, and says that it is a drawing. The upload, approval and display of pictures were tested with small pictures that the tests draw themselves.
- There is no stock. No page says whether anything is available; "labelled stock" from the prompt waits for Phase 6.
- Prices for verified businesses can be entered and are stored, but are sent to nobody: no public response contains them. They are used from Phase 9.
- Pictures are files in a folder on the API's own disk (`MEDIA_DIR`), behind one interface. That is right for one server and wrong for two; object storage is decision D11.
- The search is still the interim word match of Phase 2, now over the published products in the database.
- A product sold "on quotation" shows no price and says so; there is nothing yet to ask for a quotation with (Phase 9).
- There is still no payment, SMS or hosting provider in the code.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| ADR 0014: the demo catalogue moves into a seed as it is | The seed is larger (40 products, 74 sizes, against 16 products) so that sizes, quantity prices, brands and specifications all have examples. The products that the Phase 2 tests and guides name (the hex bolts `DEMO-FF-5001`, the two hinges, the towel rail) are still there under the same addresses | ADR 0017 |
| A second person approves a product before it is published | One step is enough: catalogue staff and administrators may publish, their own drafts included. "In review" is a state, and every step is in the audit log with who took it | ADR 0017, decision D18 |
| Pictures in object storage with signed addresses (architecture document) | Files on the API's disk behind an interface, served by the API: publicly once approved and the product is public, to catalogue staff otherwise | ADR 0017, decision D11 |
| Upload as a multipart form to the API | The page takes the multipart form; it passes the file to the API as base64 inside JSON, which needs no new package. Only the two upload routes accept a body above 100 kB | ADR 0017 |
| Import updates existing products | An import only creates drafts. A row whose code or title already exists is rejected and reported | ADR 0017 |
| A category tree of any depth | Two levels, kept by the service and by a database trigger | ADR 0017, DATA_MODEL |
| Catalogue staff manage categories | They edit the wording and the specifications. Adding a category, showing or hiding one and marking one restricted are for an administrator, with a reason, because that is what decides which goods the store may sell | ADR 0017 |
| A size can be deleted | A size can be marked "Not on sale", not deleted, so that later orders can refer to it. A whole product can be deleted only while it has never been published | ADR 0017 |
| A picture for each size | Pictures belong to the product | DATA_MODEL |
| `express` comes with NestJS | It is now also a direct dependency of the API, pinned at the version already installed (5.3.0), because the upload routes set their own body limit with it. Nothing new was installed | ADR 0017 |

The catalogue migration needs the `btree_gist` extension, which is part of the standard PostgreSQL image; the migration creates it. On a hosted database the extension must be allowed.

### Files

Nothing has been committed. The repository now holds 386 files that would be committed, against 342 at the end of Phase 3.

| Area | Files now | What Phase 4 added or changed |
|---|---|---|
| `apps/api` | 147 | New: the catalogue module rewritten around the database (rows, services for the public, products, categories and brands, pictures and imports; the publication rules; the specification check; the CSV reader; the picture probe; picture storage; four controllers), the launch categories and the demo catalogue, the third migration, two integration test files and their helpers. Changed: the Prisma schema, the settings schema (`MEDIA_DIR`), the body limits, the seed, the demo accounts, the access test |
| `apps/web` | 150 | New: 11 route files for staff, the staff catalogue components, the specification-field and catalogue libraries and their tests. Changed: the product page, the product card, the category page, the sitemap, the form kit (files and a size limit), the form schemas, the route list and route table, the design-system page |
| `packages/contracts` | 19 | New: `catalogue-admin.ts`. Changed: `catalogue.ts` (fields added, none removed), the audit actions, the error codes |
| `e2e` | 21 | New: `catalogue.spec.ts`. Changed: access, layout, storefront and the shared settings |
| `docs` | 29 | New: ADR 0017. Updated: this file, the plan, traceability, the development guide, the UI specification, the API contract, the data model, the ADR index and the status line of ADR 0014 |
| Root | 17 | Changed: `.env.example` (`MEDIA_DIR`), `.gitignore` (the picture folder), `package-lock.json` (`express` as a direct dependency), `AGENTS.md`, `README.md` |

No package was installed in this phase.

### Changes outside the repository

Made on this machine during Phase 4:

- The development database has the catalogue tables, the eight categories, three demo brands, 40 demo products and the sixth demo account. Its container was restarted once, on purpose, to show that the catalogue is still there afterwards.
- The test database, which is shared by the API tests and the browser tests and is emptied only when its container stops, had grown to 915 products, 174 categories and 5,000 audit entries by the afternoon. Its container was restarted once, on purpose, before the final runs, which emptied it; the runs set it up again from the migrations and the seed. The development database was not touched by that.
- Pictures uploaded by tests go to temporary folders outside the repository (one for each run of the API tests, one named `hardware-commerce-e2e-media` for the browser tests). `npm run dev` keeps them in `apps/api/var/media`, which Git ignores.
- `.env` gained `MEDIA_DIR`, with the value from `.env.example`.
- For the long runs, the same small script as in Phase 3 asked Windows not to go to sleep. It changed no power setting and was ended after the last run.
- A development web server was found listening on port 5173 (started at 10:39 on 19 December, not by this phase's test runs). It was left alone.

## Phase 3

### Goal and scope

Give the store accounts: registration with a confirmed email address, sign-in and sign-out, password recovery, a profile, addresses, optional two-step sign-in; staff roles that the server enforces on every request; business accounts that staff verify; and an audit log of every privileged change. The account area and the back office, which Phase 2 left open as previews, now need sign-in, and each staff page needs the role for it.

Not in scope, and not built: the catalogue in the database, stock, cart, checkout, orders, payments, quotations and the remaining back-office screens (Phases 4 to 10). There are no business prices yet; Phase 3 builds only the entitlement to them.

Requirements touched: FR-07 (verified), FR-16 (the Phase 3 part verified; the landing page and quotes follow in Phase 9), FR-15 (first mail through the outbox), NFR-03 (password hashing, sessions, roles, rate limits, two-step sign-in), NFR-04 (started), NFR-01 and NFR-06 (kept true for the new screens). See [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). The decisions are in [ADR 0016](adr/0016-authentication-as-built.md); the screens are in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 11; the endpoints are in [API_CONTRACT.md](API_CONTRACT.md); the tables are in [DATA_MODEL.md](DATA_MODEL.md).

Assumptions made, all reversible: sessions are server-side and opaque (ADR 0004 confirmed, not changed); business verification is done by staff outside the system and recorded with a note; a person buys for one business at a time; staff roles can be combined on one account.

### Checklist

Each line is a deliverable from the Phase 3 prompt or from the Phase 3 backlog row.

- [x] Registration, with the email address confirmed by a link that works once and for 24 hours.
- [x] Sign-in and sign-out. Sign-out ends the session on the server.
- [x] Account view and edit: name and phone number; change of password, which signs out every other device.
- [x] Secure session handling: opaque token in an HttpOnly, SameSite cookie; only its hash stored; idle and absolute limits, shorter for staff; a new session at every sign-in; sessions ended on password change, suspension and reset.
- [x] Password recovery by an emailed link that works once and for 30 minutes.
- [x] Local development mail: a mail catcher in Docker Compose; mail sent by the worker from the outbox, once for each event.
- [x] Address create, read, update and delete, with a default for delivery and for billing, up to twenty.
- [x] Privacy and ownership guards: another account's address or business answers "not found", by page and by API.
- [x] Role-based staff access: an access rule on every API route, refused by default; a role check at the top of every staff page; roles read from the database on every request.
- [x] Business profile, memberships (owner and buyer) and approval states (submitted, approved, rejected, suspended), with the staff screens to review them.
- [x] Roles defined: guest, customer, verified business buyer, five operations roles, administrator. The seller role is reserved and cannot be given.
- [x] Demo users seeded through fixtures (`npm run db:seed`), labelled as demo, refused in staging and production.
- [x] Staff role changes: by an administrator only, never one's own, with a reason, recorded in an audit log that cannot be altered.
- [x] Two-step sign-in (authenticator app codes) for any account, and the setting that makes it compulsory for staff, ready to switch on for production.
- [x] Protection against forged requests: a form token and an origin check on everything that changes data, sign-in included.
- [x] Protection against guessing: a stricter rate limit on sign-in and on mail, a lockout after five wrong passwords, and one answer whether or not an account exists.
- [x] The Phase 2 previews of the account area and back office replaced: sign-in required, and each built page out of the list of planned ones.
- [x] Documents updated; ADR 0016 written.

Left out on purpose, and recorded under "Differences from the plan": document upload for a business, self-service invitation of buyers, company addresses, changing an email address, a QR code for two-step sign-in, recovery codes.

### What exists now

| Area | What it does |
|---|---|
| Identity (`apps/api/src/modules/identity`) | Registration, email confirmation, sign-in, sign-out, sessions, password change and recovery, two-step sign-in, the access guard, the forged-request guard, staff role administration, the first-administrator command |
| Security helpers (`apps/api/src/platform/security`) | Argon2id password hashing from Node's own crypto; random tokens stored as hashes; keys derived from one secret, one for each use; encryption of the authenticator key; time-based codes (RFC 6238) |
| Addresses (`apps/api/src/modules/addresses`) | A customer's own addresses |
| Business (`apps/api/src/modules/business`) | Applications, corrections, staff decisions, members, and the entitlement to business terms |
| Audit (`apps/api/src/modules/audit`) | An append-only log, written in the same transaction as the change; the database refuses to change or remove an entry |
| Mail (`apps/api/src/modules/mail`) | Plain-text mail over SMTP, sent by the worker. Locally to the mail catcher at http://127.0.0.1:8025 |
| Database | Migration `20261219004451_identity`: `users`, `user_roles`, `sessions`, `auth_tokens`, `businesses`, `memberships`, `addresses`, `audit_events`, with the rules that matter also written as database constraints |
| Shared shapes (`packages/contracts`) | Identity, addresses, business and audit schemas; nine new error codes |
| Pages (`apps/web/app/routes`) | Sign in, sign-in code, sign out, register, confirm email, forgotten password, new password, apply for a business account; account overview, profile, addresses (list, add, change), company profile; staff: businesses, one business, settings (staff and roles), audit log |
| Page server (`apps/web/app/lib`) | Keeps no session of its own: it passes the visitor's cookie to the API and the API's answer back. Guards for signed-in and staff pages; form checking with the same schemas as the browser |
| Form kit (`apps/web/app/components/ui/form.tsx`) | Forms that are checked in the browser and again on the server, and work with scripts off |
| Seeders | Five demo accounts and two demo businesses, on a development machine only |
| Browser tests (`e2e`) | Five new files for sign-in, access, accounts, business accounts and staff; the Phase 2 files extended to the new pages |

The remaining 29 planned addresses still answer with a labelled "Planned" page; those in the account area and back office now need sign-in like the rest.

### Checks that ran

All on 19 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed. 132 seconds on the last run in the working folder, on the final code; and earlier in the clean folder described in the last row of this table |
| Formatting, lint, typecheck | All files match; no lint errors or warnings; contracts, API, web app and server, and browser tests typecheck |
| Unit and integration tests | 940 passed, none failed: contracts 72 in 5 files; API 382 in 22 files, of which five files and 147 tests against the test database are new for sign-in, access, accounts, business accounts and staff; web 486 in 20 files |
| Production build | API and web app built |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final code: 634 tests, 595 passed, 39 skipped by design (tests written for one width only), none failed, 12.6 minutes. Desktop and phone run 256 tests each, the two middle widths 41 each, the API-down set-up 32 and the indexing-on set-up 8. Three full runs before it did not pass; they are in the next row |
| Full browser runs that failed, and what was done | A full run earlier in the phase, on slightly older code, had passed (595 passed, 11.8 minutes). Then three did not. **First** (clean folder, 594 passed, 1 failed): a flaw in a test helper, described in the last row. **Second** (585 passed, 5 failed, all time limits): the staff list on the Settings page had no pages, and the shared test database held 243 staff accounts by then, so that page and the tests running beside it were too slow. The list now comes 25 to a page (contract, API, page and tests), and the link crawl's set-up has a time limit of its own. **Third** (589 passed, 6 failed): the computer was on battery and went into standby for thirty minutes in the middle of the run, which failed the four tests that were open; two more, which each open several pages and run the accessibility rules on every one, had run out of their 30 seconds before that. Alone they take 14 to 18 seconds. They and one like them now carry the longer limit that the other long tests already had. The fourth run, with the computer kept awake, is the one in the row above |
| Layout at four widths | 41 kinds of page (26 of them new), each at 360, 768, 1024 and 1440 pixels and each opened as the kind of account it is for: loads without unexpected console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 164 tests, all passed |
| Screenshots looked at by a person's eye | Twelve of the 104 new screenshots were looked at, chosen to cover each kind of new screen at phone or desktop width: sign-in, registration, the business application (both widths), the account overview, the profile, the address form, the company page while waiting, and for staff the business list, the settings page, the audit log and the refusal page. Two flaws were found and fixed: a phone number was put back into a form with its `+91` prefix under a hint that asks for ten digits, and the placeholder of the state box was cut off at 360 pixels. The other 92 were checked by the automated layout rules only |
| Sign-in and the emailed links, end to end | The browser tests register through the real pages, wait for the real email in the mail catcher, follow its link, and sign in. The same for password recovery and for the message a business owner gets after a review. Also done by hand earlier in the phase with `npm run dev`, before the last changes |
| Without JavaScript | Signing in, a refused form with its messages, signing out and the back-office menu work with scripts switched off |
| API unreachable | The sign-in, registration and forgotten-password pages, and the account and staff pages that were tried (overview, a planned account page, the back-office start page, the audit log), answer 503 with the designed message and a reference; catalogue pages behave as in Phase 2 |
| Search indexing switched on | With a web server set up as a launched site, the sign-in pages, the account area and the back office still stay out of the index and the sitemap, and private areas still send a visitor to sign-in. Separately, private pages are answered with `no-store`, so nothing keeps a copy |
| Tests that really test | Seven rules were switched off on purpose, one at a time, and the tests failed each time: the forged-request guard (9 tests failed), the owner check on an address (1), the approval status in the entitlement to business terms (2), the access rule on the audit route (3), the ban on changing one's own roles (9), the idle time limit of a session (3), and the role check on the audit page (1 browser test). Each file was restored and compared with its original |
| Migrations on an empty database | Both migrations were applied to a new, empty database in the test container; the seller constraint and the two audit triggers were present, an entry could be added to the audit table and deleting it was refused. The scratch database was removed |
| `npm run db:seed` | Run on the development database: five demo accounts and two demo businesses, and no change when run again. Covered by an integration test as well |
| `npm run admin:create` | Run as written on the development database, where an administrator exists: it refused in one plain line, changed nothing and ended with exit code 1; the same without an address. The first run printed a stack trace with the refusal, which was fixed. The successful path is covered by an integration test, not by a run of the command |
| Sign-in codes and GSTIN check digits against published values | The time-based codes match the test values printed in RFC 6238, and the check digit matches two GSTINs printed in public guides to the format (`apps/api/src/platform/security/security.spec.ts`, `packages/contracts/src/business.spec.ts`). Password hashes are in the standard Argon2id text form and are checked for salt, cost settings and refusal of unreasonable ones |
| The servers' own logs during the browser run | Read after the final run, at the level the test servers log (warnings and errors). No error-level line. The 349 warning-level lines are all answers the tests ask for: 400 (18), 401 (70), 403 (124), 404 (103), 410 (12) and 422 (22). No line holds an email address, a password, a cookie, a token or a query string. An earlier full run had two error lines, for a form posted from another site that React Router refused: that is the visitor's request being wrong, so it is no longer logged as an error (the access log records the 400), with a unit test. The same run had seven warnings from the worker about an event left behind by an API test; that test now removes its events. A Node warning about listeners on the compression stream appeared 26 times in each of the first two full runs and not at all in the two runs since the staff list was paged; its cause is still there for any long page (known issue 25) |
| Search for credentials in the committable files and in the browser bundle | 342 files: only the local database password, the example secret and the demo password in `.env.example` (the last two refused in staging and production), the throwaway database password in the CI file, and made-up values inside tests. `.env` is not among the committable files. The browser bundle (85 files) holds no setting, secret or server-only code |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages. The two new packages have no install script |
| Line endings | None of the committable text files has Windows line endings |
| Links and file paths in the documentation | 26 documents: 129 links and 213 file paths written in them all lead to something that exists. Run after this file was written |
| Clean setup: only the committable files copied into an empty folder, then `npm ci`, `npm run db:deploy`, `npm run check`, `npm run test:e2e` | Run on the code as it stood before the last changes, which are the fix to a test helper, the paging of the staff list and the longer time limits (see the row on failed runs). It was not repeated after them. 342 files copied, with nothing installed, built or generated among them and no `.env`. `npm ci` installed 577 packages with no known vulnerabilities (181 s); `npm run db:deploy` found both migrations applied; `npm run check` passed (940 tests, 156 s). `npm run test:e2e`: 594 passed, 39 skipped, 1 failed. The failure was in the test, not the site: the registration test counted a background request that the browser had cancelled when the test moved to the next page as a failed request. It depends on timing and had not appeared in the two full runs before. The helper now ignores exactly that case. The folder was deleted afterwards |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run. The workflow gained a mail catcher in Phase 3, which has never started there |
| A real https site | There is no deployment | The `Secure` cookie, the `__Host-` cookie name and the stricter origin list are covered by an API test only |
| A real mail provider | None is chosen (D10) | Delivery, spam filtering and the look of the messages in real mail programs are unknown. The messages are plain text |
| A real authenticator app | The tests make the codes themselves, from the same published method an app uses | Typing the key into an app was not tried by a person in this phase |
| Waiting for a session to expire | The API tests move the stored times instead of waiting a day | The limits are tested; the wait is not |
| Two API processes at once | One process is run | The rate-limit counters are per process (known issue 2) |
| A security review by someone else | Phase 12 | This phase's tests are written by the same hand as the code |
| Screen reader pass; 200% zoom; high-contrast mode; a real phone; Firefox and Safari | As in Phase 2 | axe and the keyboard tests are automated; they do not replace a person |
| `npm run db:reset`; load, backup and restore | As in Phase 1 | |

### Gate result

| Gate item | Result | Evidence |
|---|---|---|
| Valid and invalid login | Pass | API: right password, wrong password and unknown address with one answer, unconfirmed and suspended accounts, lockout after five wrong passwords, capitalisation, no cookie on failure (`auth.int-spec.ts`, "sign-in"). Browser: the same through the pages, with scripts on and off (`e2e/auth.spec.ts`) |
| Verification and recovery states | Pass | A link works once, for a limited time, for its own purpose only; expired, used and made-up links get one answer; two uses at the same moment, one succeeds; a new link replaces the old one; unknown addresses get the same answer and no mail (`auth.int-spec.ts`). Browser: the whole path with the real email (`e2e/auth.spec.ts`) |
| Session expiry | Pass | Idle and absolute limits for customers and for staff, the staff limits applied to a session that began before the account became staff, sign-out ending the session on the server, sessions ended on password change, reset and suspension (`auth.int-spec.ts`, "session expiry"). Browser: a session ended elsewhere sends the next form to sign-in and back (`e2e/auth.spec.ts`) |
| CSRF and replay protections | Pass | No token, a made-up token, another browser's token, a token from before sign-in, another site's origin, a cross-site request with no origin: all refused, on sign-in and registration too (`access.int-spec.ts`, "protection against forged requests"; `e2e/access.spec.ts`). Replay: a link, a sign-in code and a session token from before sign-in cannot be used again (`auth.int-spec.ts`; `e2e/account.spec.ts`) |
| Direct URL and API access | Pass | Every account and staff page sends a visitor to sign-in; every account and staff API route answers 401 to a visitor and 403 to a customer; a member of staff reaches only the pages and routes of their role; a route with no access rule is refused; a claimed role is ignored (`access.int-spec.ts`, `e2e/access.spec.ts`) |
| Cross-account access | Pass | Another account's address cannot be read, changed, removed or made default, by page or by API, and answers the same as one that does not exist; a business is visible to its members only (`account.int-spec.ts`, `business.int-spec.ts`, `e2e/access.spec.ts`) |
| An unverified business cannot claim approved business-only pricing | Pass, for the entitlement | The server works out the entitlement from the database on each request. It is "business" only for an active member of an approved business: not for a waiting, rejected or suspended one, not for a removed member, and not for anything a request claims; an applicant cannot approve their own application (`business.int-spec.ts`, `e2e/access.spec.ts`). There are no business prices yet for it to unlock |
| Both commands of the repository rules | Pass | `npm run check` and `npm run test:e2e`, run one after the other on the final code, after three browser runs that did not pass |

Phase 3 gate: **passed**. What stays open does not block Phase 4: the first real CI run; making staff two-step sign-in compulsory, which is a setting for the first real site; and the owner's review of ADR 0016.

### Mocked, sandbox-only or provisional

- Mail goes to a local mail catcher and nowhere else. No mail provider is configured, and none is needed until the owner chooses one (decision D10).
- The five demo accounts and two demo businesses are fixtures for a development machine. Their names say "Demo", their addresses end in `@shop.example`, which cannot receive mail, and the settings check refuses their password setting in staging and production.
- `APP_SECRET` in `.env.example` is a published example value. The settings check refuses it in staging and production.
- Staff two-step sign-in is built and tested but not compulsory on a development machine (`STAFF_MFA_REQUIRED=false`), so that the demo staff accounts can be used. It must be switched on for staging and production.
- Business verification is a decision by staff with a note. Nothing checks a GSTIN against the government's records; only its format and check digit are verified.
- The entitlement to business terms exists, but there are no business prices for it to unlock until Phases 4 and 7.
- Cookies are marked `Secure` and use the `__Host-` name only when the site's public address is https, which it is not on a development machine. That path is covered by an API test, not by a real https deployment.
- There is still no payment, SMS, file storage or hosting provider in the code.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| ADR 0004: Argon2id through the `argon2` package | Argon2id from Node's own `crypto`, which Node 26 provides. No package with an install script was needed | ADR 0016 |
| ADR 0004: a session secret and separate keys | One secret, `APP_SECRET`, from which a separate key is derived for each use | ADR 0016 |
| Business documents uploaded with the application | Left out. There is no private file storage yet; staff verify outside the system and record a note. The `business_documents` table was not created | ADR 0016, DATA_MODEL |
| Business status starts at `draft` | No draft: the application is one form. Four statuses | ADR 0016, DATA_MODEL |
| A `roles` table | The role is an enum column; `customer` and `guest` are not stored | DATA_MODEL |
| Owners invite their buyers | Staff add and remove buyers for now. Self-service invitation needs its own emailed-link flow and is better built with the B2B phase | ADR 0016, PROJECT_PLAN |
| Company addresses | Only personal addresses have screens. The table allows company addresses; they arrive with checkout | PROJECT_PLAN |
| Account pages are rendered in the browser | Rendered on the server like every other page, so they work with scripts off | UI_UX_SPEC section 4 |
| Two-step sign-in with a QR code | The key is typed in, or opened as a link on the same phone. Drawing a QR code needs a library that has not been reviewed | ADR 0016, known issue 21 |
| The mail catcher in Phase 1 | Added now, with the first mail | PROJECT_PLAN |
| A locked account is told so | Sign-in gives the same answer as a wrong password, and no email is sent. Telling would let a stranger find out which addresses have accounts, and lock them on purpose with a visible effect | ADR 0016, known issue 22 |

One thing was done that a later reader of the database would not expect. The identity migration was edited once after it had first been applied on this machine (the audit trigger was given its own error code), before anything was committed. The record of that migration in the two local databases was brought into line with the file by hand, so `prisma migrate status` reports them up to date; applying both migrations to an empty database was then checked separately. Nobody else has a copy of the earlier form.

### Files

Nothing has been committed. The repository now holds 342 files that would be committed, against 234 at the end of Phase 2.

| Area | Files now | What Phase 3 added or changed |
|---|---|---|
| `apps/api` | 123 | New: the identity, addresses, business, audit and mail modules; the security helpers; the seed and first-administrator entry points; the second migration; five integration test files and their helpers. Changed: the application and worker modules, the settings schema, the request guards, the Prisma schema |
| `apps/web` | 133 | New: 18 route files, the form kit, the account components, the session and form libraries and their tests. Changed: the root layout, the route list and route table, navigation, the header and back-office frames, the API client, the table and field components, the design-system page |
| `packages/contracts` | 18 | New: identity, addresses, business and audit schemas with their tests. Changed: the error codes, the index |
| `e2e` | 20 | New: five test files, the account helpers and the shared settings. Changed: every Phase 2 file that opens an account or staff page |
| `docs` | 28 | New: ADR 0016. Updated: this file, the plan, traceability, the development guide, the UI specification, the API contract, the data model, the ADR index and the status line of ADR 0004 |
| Root | 17 | Changed: `docker-compose.yml` (mail catcher), `.env.example` (the settings for sessions, mail, the secret, the stricter rate limit and the demo accounts), `package.json` (`db:seed`, `admin:create`), `package-lock.json` (two packages), `playwright.config.ts`, `AGENTS.md`, `README.md` |
| `.github/workflows/ci.yml` | 1 | Changed: a mail catcher beside the database |

Two packages were added, both pinned exactly and neither with an install script: `nodemailer` 10.6.7 in the API and `react-hook-form` 7.93.0 in the web app.

### Changes outside the repository

Made on this machine during Phase 3:

- Docker: one more container, `hardware-commerce-mail-1`, from the image `axllent/mailpit:v1.35.1`, on ports 1025 and 8025 of this machine only. The two database containers are still running.
- The development database has the new tables, the five demo accounts and two demo businesses, and one more account and business left by a manual trial (`smoke.…@shop.example`, "Smoke Test Traders"). They can stay or be removed with `npm run db:reset`, which also removes everything else in that database.
- The test database is shared by the API tests and the browser tests and is held in memory: it is emptied when its container stops, and not before. After this phase's runs it holds about 2,700 test accounts (300 of them staff), 440 test businesses and 1,200 audit entries. The tests do not depend on it being empty, but its size is what showed that the staff list needed pages; see known issue 20.
- `.env` gained the new settings, with the values from `.env.example`.
- The record of the identity migration in both local databases was adjusted by hand, as described above.
- A scratch database was made in the test container to check the migrations from nothing, and removed again.
- The mail catcher holds the last 500 test messages in memory until it stops.
- For the last browser run, a small script asked Windows not to go to sleep while the run lasted. It changed no power setting and ended with the run. On battery this machine sleeps after ten minutes without input, which is what spoiled the run before it; a long run is best started with the charger connected.

## Known issues

| # | Issue | Impact | Action |
|---|---|---|---|
| 1 | CI has never run on GitHub | A Linux-only problem would appear on the first push | Owner asks for a commit and push; fix whatever the first run shows |
| 2 | Rate-limit counters live in the API process's memory, the stricter sign-in limit included | Correct for one API instance only. The lockout after five wrong passwords is in the database and is not affected | Shared store when a second instance is planned (Phase 13 at the latest) |
| 3 | No Content Security Policy in development mode | A violation shows only in the production build | The browser tests run against the production build, so they catch it |
| 4 | Finished outbox rows are never removed, and a given-up event only writes an error log line | The table grows; nobody is alerted. Since Phase 3 this includes mail: a message that cannot be sent is retried and then given up with an error in the log | Clean-up job and alert with the other alerts (Phase 12). Phase 8 added the order emails and the `notifications` table, which grows the same way, and did not add the clean-up |
| 6 | The home page loads 21 script files, 423 kB in all (138 kB compressed); React and React Router are 339 kB of it. The validation library (95 kB) now loads only on the status page | None at this size; watch as pages are added | Measured in Phase 11 (docs: [PERFORMANCE.md](PERFORMANCE.md)); issues 93 to 95 say what was found and left |
| 7 | If the page renderer itself fails, the web server's last-resort answer is plain text with the reference | Rare, and functional but unstyled. A failure inside a page now gets the designed "Something went wrong" page | Leave as the safety net; review in Phase 12 |
| 8 | Client addresses are not logged | Less to go on when investigating abuse. Since Phase 3 a session keeps a keyed hash of the address it began from, which can show that two sessions came from one place without storing the address | Review in Phase 12 |
| 9 | Accessibility is not linted in the editor | The usual lint plugin did not support ESLint 10 when Phase 1 checked | axe runs in the browser tests; add the plugin when it supports ESLint 10 |
| 10 | Fixed on 26 December 2026. Just after `npm run dev` started, the API restarted once, because the compiler wrote every file again. It now builds incrementally. The web server is still ready a few seconds before the API | A page opened in those seconds says the catalogue "could not be loaded" | Reload the page. `npm run site` runs without watching files |
| 11 | Only Chromium is tested | Other browsers unverified | Phase 12 |
| 12 | Original .docx files live outside the repository | Baseline could drift from the text copies | Decision D13 |
| 16 | Screenshots are not compared automatically | A visual change that breaks no rule needs a person to notice it | Consider visual comparison in Phase 12 |
| 17 | `npm run assets:check` cannot tell whether the share image is out of date | After a change of brand name the picture must be rebuilt by hand (`npm run assets`) | Noted in the development guide |
| 18 | On Windows, starting Vitest directly from a folder spelled with a lowercase drive letter fails | Only a direct `npx vitest`; the npm commands are not affected | Noted in the development guide |
| 19 | There are no product photographs | Product pages show a drawing of the category, and say so. Since Phase 4 staff can upload pictures, which are shown once approved | The owner supplies or approves real pictures with the real catalogue (decisions D3 and D19) |
| 20 | The test database is shared by the API tests and the browser tests, and is emptied only when its container stops | It grows with every run until then. In Phase 3 this failed a full browser run: the staff list had no pages, held 243 accounts, and made its page and the tests running beside it too slow. The list now comes 25 to a page, and two tests that assumed a short list were fixed; tests must not assume the database is empty. In Phase 4 the same growth showed in the staff list of categories, which has no pages: with 174 test-made categories the page was 340 kB, and the accessibility scan of it ran out of time once | `npm run db:down` and `npm run db:up` give an empty one. Noted in the development guide. Do so before a gate run if the database has been up for many runs. Pages for the category list if a real catalogue comes near a hundred categories |
| 21 | Two-step sign-in has no QR code | The key is typed into the authenticator app, or opened as a link on the same phone. Slower to set up | Add a reviewed QR library, or draw the code in the repository, before staff are made to use it (Phase 10 or 13) |
| 22 | A locked account is not told that it is locked, and there are no recovery codes for two-step sign-in | Someone who knows an address can keep its sign-in locked, fifteen minutes at a time; the owner of the account sees "wrong password". A password-reset link lifts the lock. Someone who loses their authenticator needs an administrator to reset it | Review both with the owner in Phase 12 ([ADR 0016](adr/0016-authentication-as-built.md)) |
| 23 | An account's email address cannot be changed, and an account cannot be closed by its owner | A customer who changes address must register again. An administrator can suspend and reinstate an account since Phase 10 | Account closure with the privacy policy and the retention periods |
| 24 | Ended sessions and used links are never removed from the database | The two tables grow. Nothing can be done with the rows: an ended session and a used link are refused | Clean-up job with the outbox clean-up (issue 4) |
| 25 | When a long page is sent compressed, Node prints "MaxListenersExceededWarning ... drain listeners added to [BrotliCompress]" | No effect on the page. React Router waits for the response with a one-off listener each time the connection is busy; the compression middleware passes that listener to its own stream and never takes it off, so a long page collects more than ten. They go when the response ends. Seen 26 times in each full browser run while the staff list had no pages and held 243 rows, and not once in the two runs since it was paged. The cause is still there for any page that long | Give the web server its own handling of these listeners, with a test; or leave compression to the proxy in front of the site (Phase 13). Phase 5's lists come 24 to a page, so they are not long pages |
| 26 | Product pictures are files on the API's own disk (`MEDIA_DIR`) | Right for one server. A second API server would not see the first one's pictures, and a backup of the database alone loses them | Object storage behind the same interface, with decision D11 (Phase 13) |
| 27 | A product can be published by the person who drafted it | No second pair of eyes is enforced. Every step is in the audit log with who took it | Decision D18, before real products are published |
| 28 | A size cannot be deleted, only marked "Not on sale"; an import cannot change an existing product; a file holds at most 500 rows | A size added by mistake stays in the staff list of its product. A price change for many products is made by hand | Review with the owner once real products are loaded; bulk price changes belong with Phase 10 |
| 30 | With scripts switched off, a form that is larger than its limit (a picture above 2 MB, a file above 1 MB) gets a plain error page, not the form with a message | Rare: with scripts on, the form says so before anything is sent | Review in Phase 12 |
| 31 | Inside a transaction, Prisma sends some of its reads for one request at the same time on one connection, and the database driver warns that a later version will not allow it ("Calling client.query() when the client is already executing a query is deprecated") | None today: the driver queues them. Printed once for each process. The one place where this phase's own code did the same was changed | Check when Prisma or the `pg` driver is next upgraded |
| 32 | `npm run dev` left running while `npm run build`, `npm run check` or the browser tests run | The build empties the folder that the development API and worker are watching. On this machine the two watching processes then used a whole processor core each for hours, which made a full browser run fail on time limits | Stop `npm run dev` before a build or a test run. Noted in the development guide |
| 34 | In the staff forms, a specification that is required for publication is marked "(optional)" where it may be given either for the whole product or for each size, with the hint "Required: give it here, or on every size" | Correct, but it reads as a contradiction at first sight | Reword with the owner's review of the screens |
| 35 | On a phone, the "Address" column of the staff list of categories is so narrow that a slug breaks every few letters | Readable, but ugly. The table already scrolls sideways, so the column could simply keep its width | Fix with the owner's review of the screens |
| 36 | With a real-time antivirus running, `npm run test:e2e` with its usual four browsers ran out of time in a few tests on this machine | Seen in Phase 4 after an antivirus was installed during the phase: it used one to one and a half processor cores during a run, and five to seven tests out of 690 hit their 30-second limit, different ones each time. The site's own servers answered in under 80 ms on the same data | `npm run test:e2e -- --workers=2` on such a machine; or exclude the repository and the browsers' folder from real-time scanning |
| 37 | A category's or a search's list is filtered, counted and ordered in the API process, over one small row for each of its public products, and is limited to 5,000 products | Right for a pilot catalogue. Each filtered request reads the whole list; past a few thousand products in one category it would be slow, and past 5,000 the rest would be missing from a filtered list | Measured in Phase 12: see issues 83 and 84, and decide how large the catalogue will become (D38) |
| 38 | Synonyms have no staff screen | They are changed in the database, or in the seed file, by a developer | Not built in Phase 10 or Phase 11. A staff screen when the owner asks |
| 39 | Spelling tolerance draws on the words of products only, and corrects only words of four letters or more | A misspelt category name that no product also contains ("orginisers") finds nothing; neither does a misspelt short word or a misspelt code | Review on the real catalogue with decision D21 |
| 40 | Suggestions share the general rate limit of 300 requests a minute for each client address | A fast typist sends at most four a second, so one visitor stays under it; an office behind one address, all searching at once, could reach it and would then get no suggestions for a minute. Search itself would be refused as well | A limit of its own for suggestions, and counters shared between API processes (issue 2), before launch (Phase 12) |
| 41 | A list is filtered and ordered by the price of each product's first size | A product whose first size costs ₹240 and whose larger pack costs ₹880 is found in a range around 240 only. The card shows the same price and says "One of N options" | Decide with the real catalogue whether lists should use the lowest price of any size |
| 42 | Without scripts, a filter form sends its empty fields, so the address reads `price_min=&price_max=`; and the header's search box keeps what was typed after a suggestion is opened | Neither changes what a page shows | Leave; review with the owner's look at the screens |
| 43 | An order line is filled from one warehouse; it is never split over two | With three packs in one warehouse and three in another, a request for five is refused as "not enough in stock", though six exist. With one warehouse, as now, it cannot happen | Decide with D4 once there is a second warehouse; splitting also means two parcels, which is a delivery question |
| 44 | The product import has no column for the packed weight and length of a size | Imported sizes are "not measured", so a delivery method with a limit says that it cannot tell whether they fit, until staff enter the two numbers on each size | Add the columns with the stock import (Phase 10) |
| 45 | A card and a list say nothing about stock, and a list cannot be narrowed to what is in stock | A buyer learns that a size is out of stock on its product page, which then offers no "Add to cart", and on a line of their own cart. Not done in Phase 7: the cart did not need it | With the remaining catalogue work in Phase 11, or sooner if the owner asks |
| 46 | A supplier's contact number must be an Indian mobile number, as an account's must | A landline or a number abroad cannot be put in the field; it goes into the notes | A schema of its own once the owner says what numbers real suppliers have |
| 47 | A stock record whose history does not add up to its figures is reported by an error-level log line and on the record's own page, and by nothing else | Nobody is alerted. It cannot happen through the application, because every change and its line of history are one transaction; it would mean a change made around it | Alerting with the other alerts (Phase 12); see issue 4 |
| 49 | The staff stock list gives a "Can be sold" figure and the mark "Low" for a record in a warehouse that is not in use | "(not in use)" stands beside the warehouse's code, but the figure reads as if the packs could be sold; they cannot, and the public is told "Out of stock" | Show such a record as "Not in use" in the list and leave it out of the "Low" count, with the stock reports (Phase 10) |
| 50 | A stock record whose reserved number does not cover its holds can be put right only in the database | The sweep passes such a record over, reports it once at error level and gives back the holds of every other record; the wrong record's own holds stay in force until a developer corrects it. Found in this phase's checks, when a rule switched off on purpose left such a record behind and the sweep, as first written, then released nothing at all; it cannot arise through the application | A staff action that sets a record right from its history, with a reason and an audit entry, together with the alert of issue 47 (Phase 12) |
| 53 | An order is never deleted, and it holds a copy of two addresses | An account that has placed an order cannot simply be removed, and the test and development databases keep every order placed in them. Closing an account (issue 23) will have to take the personal details out of its orders or keep them for a stated time | With the privacy policy and the retention periods (Phase 12, NFR-04) |
| 54 | Each addition by a browser that sends no cart cookie makes a new visitor's cart | A script could fill the cart table at the general rate limit of 300 requests a minute for each address. The rows hold a hash and a line each, and the worker removes them after 30 days | A limit of its own for making a cart, with the shared counters of issue 2 (Phase 12) |
| 55 | A visitor's cart lives in one browser | Someone who fills a cart on a phone and opens the site on a laptop finds an empty cart until they sign in on both. Stated on no page | Say so on the cart page if the owner wants it; signing in is the answer either way |
| 56 | One order may wait for payment at a time for each buyer | A buyer who wants a second, different order must pay for, cancel or wait out the first. Simple and safe for a pilot; a business buyer with several site orders may find it narrow | Decision D25. Unchanged in Phase 8: a paid order no longer counts, so a buyer can order again as soon as the first order is paid for |
| 57 | The checkout offers only the buyer's personal addresses | A business has no addresses of its own yet, so a company's delivery site is entered in a member's address book | Not built in Phase 9. A quotation is accepted with one of the account’s own addresses |
| 58 | The time left to pay is shown as a date and time, not as a running clock | The buyer must compare it with their own clock. A page left open does not change when the order lapses; the next action says so | Not built in Phase 8. The page a buyer returns to after paying asks the server every three seconds while it waits; the order's own page still shows a time. A countdown with the performance and polish work (Phase 11), which must still take the server's word for whether the order is open |
| 59 | The only payment provider is the simulator | Nothing can be paid for with money, in test mode or live. The adapter, the signed message and the once-only processing have never met a real provider's messages | Decision D5: the owner chooses a provider and supplies test keys of an approved merchant account; then one new adapter, tested against that provider's sandbox |
| 60 | Nobody is told that a payment waits for staff | A payment that could not be used (another amount, or received after its order was closed) is counted under "Needs attention" on the order desk, on the staff dashboard since Phase 10, and is written to the audit log. Nobody is sent anything: if nobody opens the back office, the money (simulated, for now) stays unrefunded | An alert or a daily list; decision D28 says whether some of these should be refunded without a person |
| 61 | The page a buyer returns to after paying stops asking the server once the order is closed | If an order is cancelled while a late payment is on its way, the page says that the order was cancelled and that a payment which still arrives is refunded; it shows the payment as received only when it is opened again | Leave: the wording covers it, and the order's own page and the email say the rest |
| 62 | When no payment provider is set up, "Pay now" is not shown; a request sent anyway is answered 503, and the page then shows its general message, not the provider's absence | Reached only by a hand-made request where `PAYMENT_PROVIDER=none` | Let the pages read problem documents of a 503 as they do of a 4xx (Phase 12) |
| 63 | An order with a payment under review cannot be paid for again | After a payment of another amount the order waits out its time and lapses, and the buyer must order again once staff have refunded. Safe, and clumsy for an honest mistake of the provider | Decide with D28, with a real provider's behaviour in hand |
| 64 | One order, one shipment; a paid order is cancelled whole | No part-dispatch, no part-cancellation, no second parcel. An order that cannot be sent complete waits or is cancelled and refunded in full | Decide with D4 and D27, in Phase 10 |
| 65 | Returned goods do not go back into the stock count by themselves | Receiving a return refunds it; putting the packs back is a stock adjustment by a person, with its own reason. Nothing links the two, so it can be forgotten | A prompt on the return's page, or a decision that some reasons restock automatically (D29, Phase 10) |
| 66 | A refund the provider refuses is tried again only by a person | The amount counts as not refunded again. For a cancelled order or a payment under review, staff can ask once more on the order's page; for a return there is no button to ask again, so a developer would have to. The simulator never refuses a refund, so the path is tested only with a message made by the test | A "refund again" step for a return, with the first real provider (D5) |
| 67 | The order summary has a "Print" button and no print layout or PDF | It prints as the page looks, with the site's header and footer | A print style sheet, or a PDF, with the tax invoice (D6) |
| 68 | The reference that opens the simulator's page is part of the page's address, and so of the request line in the logs | Somebody who can read the logs could open the simulator's page of a payment that is still open and choose its outcome. The simulator moves no money and production refuses it; a real provider's page is not on this site | Leave for the simulator. Never give a real provider's page or return address a secret in its path |
| 70 | Security F2: a password can be guessed through `POST /me/password` and `POST /me/mfa/disable` at the general request limit, and a wrong password there is not counted towards the lock | Needs a session of the account first | Apply the sign-in limit and the failure count to both routes ([qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md)) |
| 71 | Security F3: "Forgot password" answers a few milliseconds faster for an address with no account | Low: it takes patience to learn anything from it | Do the same work in both cases, or wait a fixed time |
| 72 | Security F4 (read in the code, not reproduced): a refused mail may put the recipient’s address into the worker’s log and `outbox_events.last_error` | Personal data where the rules allow none | Log and store the error’s class and SMTP status only, with a test |
| 73 | Security F5: `npm audit` reports a high-severity advisory in `mysql2`, which the Prisma command-line tool brings in (2 high at the time of the review) | The store never loads it; `npm audit` fails | The owner accepts it until a Prisma 7 release depends on a fixed version. Do not take npm’s offer of Prisma 6 |
| 74 | Security F7: the name typed at registration is mailed, as typed, to an address nobody has confirmed | A short misleading line could be sent in the store’s name | Do not greet by name before confirmation, or refuse link-like names |
| 75 | Security F9: the request limits hold only if the API cannot be reached except through the web server | A caller who reaches the API writes its own forwarded address | The API listens on a private address only; check it on staging |
| 76 | Security F11: signing in again in one browser does not end the earlier session | Tidiness; the earlier session times out | End the session of the incoming cookie when a new one is made |
| 77 | Security F12: a picture is stored as sent, hidden data such as place and device included | Staff choose what they upload | Strip metadata on upload when an image library is approved |
| 78 | Security F13: a public picture may be kept by caches for a day after it is removed | A removed picture can still be shown | A shorter time, or rely on the changing address |
| 79 | Security F14: files of the build are sent without a Content-Security-Policy of their own | Nothing follows today: no SVG is accepted from anybody | Apply the headers before the static files |
| 80 | Security F16: the health answer states the version and how long the process has run | Small disclosure | Keep the route inside the deployment, or drop the two fields |
| 81 | Security F18: `GET /auth/session` says `authenticated: true` while the two-step code is still owed | The API opens nothing in that state; a client reading only that field would be misled | Answer false until the code is given, or document the field |
| 82 | Security F19: readiness and seeding compare the database with the migrations folder on disk | A build beside a newer folder says "not ready" | Know it when a rollback is rehearsed |
| 83 | Performance P1 (high at size): lists with a filter or an order, the filters, related products and search read up to 5,000 products into the API on every request. With 10,000 generated products the agreed target was missed (overall p95 3.0 s on the Phase 8 build) | Met with the sample catalogue; decides how far the catalogue can grow | Decide the catalogue’s size (D38), then filter, order and count in the database ([qa/PERFORMANCE_BASELINE.md](qa/PERFORMANCE_BASELINE.md)) |
| 84 | Performance P2 (medium): the cap of 5,000 cuts a sorted or filtered list short without saying so; its total and filter counts are wrong | Only for a category of more than 5,000 public products | With P1; until then a test or a notice |
| 85 | Performance P3 (medium): a misspelt search rebuilds the vocabulary of the whole catalogue (403 ms at 10,040 products on the Phase 8 build) | A visitor or a script can slow the store | Keep the vocabulary in a table of its own |
| 86 | Performance P4 (note): the API is one process, so one slow request delays every other | Goes away with P1 at this load | How many processes a deployment runs, with issue 2 |
| 87 | Replacing `APP_SECRET` locks every member of staff out of two-step sign-in: the authenticator keys are sealed with it, there are no recovery codes and `create-admin` refuses while an administrator exists (security F8) | No way back without the database | A written rotation procedure, or a break-glass command, before a real site |
| 88 | There is no command that ends all sessions, and no way to retry a given-up outbox event without a statement in the database. The SQL in `ops/RUNBOOK.md` is marked "not tried" | Slow and risky in an incident | Build both, or try the statements on a test copy |
| 89 | No metrics, no health address for the worker, and nothing runs the health check or tells anybody | A stopped worker or a failed job is noticed by chance | Schedule `healthcheck.mjs` and name who is told, with the server |
| 90 | The container images are large (about 0.9 GB for the application, 1.4 GB for migrations), the base image is pinned by tag and not by digest, and no vulnerability scan is run. The migration job warns that it cannot detect OpenSSL | Slower deployment; unknown vulnerabilities | Pin, scan and slim before staging |
| 91 | RPO 24 hours and RTO 8 hours are proposed targets and are unproven: there is no schedule, no second place for backups and no server | A loss of the machine could lose data | A schedule and a second place before real data (D39) |
| 92 | The production refusal of `CARRIER_PROVIDER=simulator` was not tried on the stack, and the CI job `images` has never run | Covered by settings tests only; the job may fail on first run | With the first staging run and the first push |
| 93 | The rupee sign pulls in the latin-ext fonts (up to 87 kB) and causes the only layout shift measured | A small shift on first load | A decision within ADR 0013 |
| 94 | Product pictures are not resized: a product with three pictures was 1,063 kB, 707 kB of it pictures (Phase 8 build) | Slow on a phone | Needs `sharp`, which has an install script and needs the owner’s approval (ADR 0012) |
| 95 | `form-schemas.ts` draws eight contract modules onto product and cart pages, and React Hook Form loads on every page through the root layout; the search page asks for suggestions twice on arrival | Extra requests and bytes (about 16 kB and 14 kB compressed) | Split when pages are next worked on |
| 96 | Some lists have no bound: `GET /admin/brands` without a page, a supplier’s items, the attention list of `GET /admin/orders`, an import, a product’s sizes, and no schema bounds `page` | None at this size | Bound them before real data |
| 97 | A quotation draft has no concurrency token: the staff page compares the draft’s time before saving, and a small race remains | Two people saving at once can overwrite one another | An optional `draftUpdatedAt` in the draft request |
| 98 | Staff cannot preview what accepting a draft would lead to; the preview covers the revision in force only. The order desk’s list shows no quotation, business or purchase-order reference, and the desk of quotations has no filter by who asked | Staff open each record to see it | With the owner’s review of the screens |
| 99 | The order summary’s shared shape has no purchase-order reference, quotation or business; the summary page reads the order as well | A second request, and a warning and 503 if it fails | Add the fields when the shape is next changed |
| 100 | An accepted quotation that goes to "assisted review" has no further step in the system | Staff record that they followed up; only a new quotation can become an order | Decision D34 |
| 101 | No demo quotation is seeded | The quotation desk is empty on a fresh machine | Follow "Seeing quotations and business prices work" |
| 102 | With two-step sign-in, a `next=/account` address is dropped at the code step, so those staff land on `/admin` | Small: one extra click | Keep `next` through the code step |
| 103 | The role-matrix test of order steps does not cover an expired order, and nothing links from an order to its audit entries (`/admin/audit?targetType=order`) | A gap in one test; a convenience missing | When the order desk is next worked on |
| 104 | No stock import from a file, and no screen for configuration (Phase 10 asked for both areas) | Stock is entered record by record; settings are changed in the environment | Ask the owner whether either is needed |
| 105 | Real products are not listed in the sitemap, as before Phase 11; only categories, brand and collection pages and fixed pages are | Search engines find real products by links only | Before search engines are allowed (D14) |
| 106 | Purchase lists cannot be shared within a business, keep no price of when they were saved, and collections have no pictures of their own | Not asked for in words; noted by ADR 0024 | Owner’s decision |
| 107 | The Phase 14 review lists 18 findings of its own, F1 to F18 (not the security F numbers). The one rated high is its F14: **payments are never compared with a provider’s report** | None with the simulator; a lost message would go unnoticed with real money | Before any live payment: [FUTURE_MARKETPLACE_AND_MOBILE.md](FUTURE_MARKETPLACE_AND_MOBILE.md) section 5 |
| 108 | A return holds at most 50 lines and 9,999 packs a line (`packages/contracts/src/fulfilment.ts`); an order made from a quotation can have more of both | A very large business order could not be returned in one request, or one line not in full | Raise the limits, or split a return, when business orders of that size are expected |
| 109 | Not tested: a late payment for the first order after a quotation was accepted a second time, and accepting after being removed from a business (suspension is tested). A former member, and a member of a suspended business, can still read, decline and withdraw their own request and see its quoted prices (ADR 0022) | A rule that is believed to hold and is not shown | Two integration tests; the reading of old quotations is the owner’s decision |
| 110 | The "price has changed" notice of the cart compares with the price the buyer last acknowledged, not the one last shown: ₹210, then ₹175 as a verified business, then ₹210 after a suspension gives no notice. The total is right and a refused order says that something changed | A buyer is not told of one kind of change | Decide when a price counts as seen (Phase 7 behaviour; ADR 0022 section 9 describes it more simply than it is) |
| 111 | Cosmetic, seen in the browser tests: a row of the staff quotation queue is about 320 px tall at 360 px wide, and at 768 px the price of a quoted line wraps under the item | Awkward to read, nothing is cut off | A layout pass of the two tables |
| 112 | `static-files.ts` takes any name with a long enough run of letters and digits before the extension for a hashed file, kept for a year (`banner-20261223.png` would be). Only Vite’s files are in `/assets` today | None now | Do not add a `public/assets` folder, or tighten the test |
| 113 | "Order again" for an order of up to 200 lines adds line by line, while the web server waits 10 s for the API; without scripts, reloading the answer of "Order again" or "Add the whole list" adds the packs again. Both only fill the cart | A slow or repeated fill of the cart; nothing is ordered or charged | Measure a 200-line reorder; answer these forms with a redirect |
| 114 | The web server’s log repeats Node’s `MaxListenersExceededWarning` for the compression of a streamed page ("11 drain listeners added to [BrotliCompress]"), seen in the browser test runs | No test fails from it and no page was seen to suffer; it may be a slow leak of listeners under streaming | Find where the page stream waits for `drain` (`apps/web/server/create-app.ts`, `compression`), before a server runs for days |
| 115 | Once in the browser test runs of 22 December, the web server answered a request it forwards to the API with 502 (`read ECONNRESET` in its log, for `GET /api/v1/auth/csrf`). The likely cause, not proven: the web server keeps idle connections to the API open for reuse, the API closes an idle connection after about 5 seconds, and a request can be sent on a connection that is just being closed | Rare: once in several thousand forwarded requests. A visitor would see one failed request, which a reload puts right; a form sent at that moment would have to be sent again | Give the API a longer `keepAliveTimeout` than the web server keeps idle connections for, or give the proxy in `apps/web/server/api-proxy.ts` an agent of its own; then count the forwarding warnings in a long run |
| 116 | Many browser tests prepare something between opening their own shop and the `try` whose `finally` closes it (an order, a second browser). When that preparation fails, the shop stays open, and its sample product stays in the store of the shared test database until the container restarts. It happened once, on 23 December: the product left behind made an API test fail that counted the sample products by their codes | A failed browser run can make a later `npm run check` fail for a reason that is not in the code. The API test now finds the samples by their addresses; the browser tests are as they were | Open the shop inside the `try`, or close shops in an `afterEach`, in `e2e/backoffice.spec.ts`, `dispatch.spec.ts`, `manual-carrier.spec.ts`, `payments.spec.ts`, `cart.spec.ts` and `layout.spec.ts` |
| 117 | The browser suite passes on a test database that was emptied before it, and fails once the same database has been through about two full runs. On 24 December seven tests failed in the third run on one database, none of them for a fault of a page: a brand just added and an account just given a role were no longer on the first page of their staff lists (`e2e/catalogue.spec.ts`, `e2e/staff.spec.ts`, each at two widths); the warehouses page, which has no paging and where the warehouses of the tests are switched off and never deleted, had grown too tall at 360 px for a full-page screenshot (`e2e/inventory.spec.ts`, `e2e/layout.spec.ts`); and the link crawl met more than its limit of 600 addresses (`e2e/links.spec.ts`) | Someone who runs the suite several times without emptying the test database sees failures that are not in the code. CI starts with an empty database every time | Before a full run, restart the test database container (`docker restart hardware-commerce-db-test-1`): it keeps nothing. Better: let those tests search for their own record, let the screenshot helper fall back to the visible part of a very tall page, and keep later pages of a list out of the crawl |
| 118 | The new home page has been seen in Chromium and, since 26 December, in Firefox, both on a computer: not on a real phone and not in Safari. The WebKit that the tests bring for Windows draws no CSS 3D at all, so it says nothing about an iPhone. In Firefox one of the three drawer slides was missing for a moment while they fly in | It leans on CSS 3D, which browsers draw differently. A fault there would be on the first page a visitor sees | Look once on an iPhone and an Android phone (D46) |
| 119 | How smoothly the cabinet moves on a slow phone was not measured. The guard that falls back to still pictures (`GUARD_MS`, 40 ms a frame) is an estimate, and was never seen to act | It may stutter on a low-cost phone before the guard acts, or the guard may act too early | Try it on a low-cost phone and set `GUARD_MS` from that |
| 120 | On a phone of 360 x 740 the header (60 px), the cabinet and the bar (56 px) leave less than half of the window for words, so longer chapters scroll under the cabinet. The empty room between two chapters was cut on 26 December. At 1366 x 625 the same holds for the chapters "Sink and wall" and "Your room" | The words are read as normal scrolling text. Nothing is cut off | Shorter chapters |
| 121 | On a phone a fast swipe can pass a chapter by: the page does not stop at chapters by itself | A chapter is missed; Back brings it | Scroll snapping, which would take the scrolling out of the visitor's hand |
| 122 | A visitor who reloads the home page in the middle sees the opening cabinet until the script starts (about 0.3 s on the development computer). Going back from a product shows it for one frame at most. On a phone held sideways, and without scripts, the cabinet never moves | A short jump on a reload; no story sideways | None planned |
| 123 | On every page the validation library (Zod) tries once whether it may make code from text. The content policy refuses it, silently: the page works and the console shows nothing. It was so before Phase 15 | None for visitors. A report collector for the policy would receive one entry for each page | Leave it; `e2e/landing.spec.ts` leaves out exactly this one refusal |
| 124 | `use-story.ts`, which joins the scroll, the cabinet and the bar, has no unit test of its own; the browser tests cover it. The drawing order of the parts and the contrast of words over the moving picture have no test (axe cannot judge text over a gradient) | A wrong overlap or a pale line would be found only by eye | Carry over `sortcheck.cjs` of the design; sample the picture behind the words |
| 125 | `npm run lint` needs more memory than Node gives by default on this machine, so the script asks for 4 GB | A machine with little free memory may fail with "JavaScript heap out of memory" | Lint the workspaces one by one if it grows further |
| 126 | On a busy two-core computer a page can take 2 to 4 seconds, and a browser test that waits 5 seconds can fail. Seen on 25 December 2026 in `e2e/cart.spec.ts` at the sign-in before the checkout; by itself the same test passes | A full browser run can fail without a fault in the store | Close other programs and containers before a full run; since then the browser tests wait 10 seconds instead of 5 (`playwright.config.ts`) |
| 127 | Once in a full browser run on 26 December 2026 the web server could not pass a request on to the API (`read ECONNRESET`) and answered 502. The cause was not looked into; a kept-open connection that the API closed at the same moment is a guess | A visitor could, rarely, have to try again | Look at how long either side keeps a connection open before the store is made public |

Security findings that are known issues already, and have no row of their own: F6 is issue 22, F10 is issue 2, F15 is issue 68, F17 is issue 31, F8 is the row on `APP_SECRET`. Actions above that name Phase 10, 11 or 12 and are not listed as closed were not carried out in that phase, and stay open.

Closed in Phase 12: the report of rejected import rows disarms every cell that begins with a minus sign unless the whole cell is a plain number (security finding F1; `apps/api/src/modules/catalogue/csv.ts`). [qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md) describes it as it was on the Phase 8 build.

Closed in Phase 10: the order desk's table of orders has six columns instead of eight, the marks under the reference and the status, so that it fits at desktop width (was issue 69); an administrator can suspend and reinstate an account from the back office (part of issue 23).

Closed in Phase 8: the account lists a buyer's orders and the back office has an order desk (was issue 51); what was ordered leaves the cart when the order is paid for (was 52).

Closed in Phase 7: an order now holds stock through its own route, and the tests of simultaneous requests were repeated there (was issue 48).

Closed in Phase 6: the PIN codes the store delivers to have a staff screen (was part of issue 38).

Closed in Phase 5: search has synonyms, plurals and spelling tolerance, and reads an index, not every product (was issue 14); category and search lists come 24 to a page (was 29); the table of sizes on a product page is replaced by a chooser that fits a phone (was 33).

Closed in Phase 4: the catalogue is in the database and is changed from the back office (was issue 13).

Closed in Phase 3: the account area and the back office now need sign-in, and each staff page its role (was issue 15).

Closed in Phase 2: fonts are now self-hosted (was issue 5); a failure inside a page has a designed error page (part of issue 7).

Closed since Phase 0: Docker Desktop not running (started); server rendering unverified (spike passed, ADR 0011); install-time conflicts on recent versions (real install is clean, ADR 0012).

## Decisions needed from the owner

None of these is needed for more building. Each is needed before the store is shown to real buyers, or changes what was built.

**Raised by the store's own products.**

- **D49, the list of products.** 117 common products were put in without the owner's stock list ([ADR 0027](adr/0027-store-catalogue-beside-the-samples.md)). Check each one: is it sold, and are the material, the sizes and the pack right? Give prices, stock and photographs of your own where there are any; until then every product is "on quotation".
- **D50, the photographs.** The pictures of the products are stand-ins from other sites, without permission, on the development computer only ([ADR 0028](adr/0028-stand-in-pictures.md)). Add photographs of your own, or pictures a maker allows you to use; CenturyPly may give its sellers some. Until then the store cannot be opened to the public.

**Raised by Phase 15.** D43, D44 and D47 are taken; the others are open.

- **D43, the look of the new home page.** Approved by the owner on 25 December 2026.
- **D44, the header while scrolling.** The owner decided on 25 December 2026: it stays on the screen of the home page. The demo strip and the category bar scroll away.
- **D45, the new colours and typeface on the other pages.** Answered by the owner on 26 December 2026: every page of the store has them ([ADR 0030](adr/0030-peacock-palette-for-the-store.md)).
- **D46, a look on real devices.** Open the home page on your own phone, on an iPhone if there is one, and in Firefox, before launch.
- **D47, a lower header on phones.** Taken by the owner on 25 December 2026: one row, on every page. The search box is short until it is used, and then takes the row.
- **D48, review [ADR 0026](adr/0026-landing-page-cabinet-story-as-built.md).**

**Raised by Phases 9 to 14.**

- **D30, the wording of the terms of a quotation.** None is approved. Every quotation carries a draft marked "Draft terms, not yet approved by the business owner". Supply the wording.
- **D31, who writes quotations.** Default: sales staff and administrators write; order and support staff read.
- **D32, who may ask for a quotation.** Default: any signed-in customer. The other choice is verified businesses only.
- **D33, buying privately as a member of a verified business.** Default: not possible; a member always buys for the business.
- **D34, what follows an "assisted review" acceptance.** Today staff record that they followed up. Say how such an order is then to be placed and paid for.
- **D35, purchase lists for every account.** Default: every signed-in account. The other choice is approved businesses only.
- **D36, how long support notes are kept.** They may hold what a customer told staff. No period is set.
- **D37, the agreed test load.** Proposed: 25 visitors at once for two minutes, about 56,000 page views an hour ([qa/PERFORMANCE_BASELINE.md](qa/PERFORMANCE_BASELINE.md)).
- **D38, how large the catalogue will become.** It decides whether performance findings P1 to P3 must be dealt with before launch.
- **D39, the pilot targets RPO 24 hours and RTO 8 hours.** They are proposals and unproven: there is no schedule, no second place for backups and no server.
- **D40, review ADRs 0022 to 0025** (quotations, back office and dispatch, saved lists and search, marketplace and mobile readiness).
- **D41, the production approval gate.** [PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md) lists what must be decided and signed before any public launch or real payment. Nothing in it is approved.
- **D42, user acceptance.** Walk through [ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md). It has not been performed.

**Raised earlier and still open.** The first three below are the ones Phase 8 raised.

1. **D5, the payment provider.** Phase 8 is built against a simulator of its own, which moves no money. Say whether a real provider's test mode (Razorpay's, or another's) should follow. That needs test keys from a merchant account that the business owner, or a responsible adult, has opened and approved; no live key, no real money and no public address is involved. Until then nothing can be paid for outside the simulator.
2. **Five decisions were taken at their defaults in Phase 8. Confirm or change each.** **D8**: goods can be sent back within 7 days of delivery; staff decide each request; the refund is the value of the goods at the order's prices, without the delivery charge. **D9**: one member of order staff (or an administrator) refunds, with a reason and an audit entry; there is no second approver. **D27**: the buyer may cancel a paid order until packing begins, staff until it is handed to the carrier, and the whole amount is refunded; there is no part-cancellation. **D28**: a payment that could not be used (another amount, or received after the order was closed) never confirms an order and waits for staff to refund it; nothing refunds it automatically. **D29**: stock leaves the count when an order is handed to the carrier, not when it is paid for; returned goods are put back by a person.
3. **Review ADR 0021 and look at the new pages.** Follow "Seeing payments, the order desk and a return work" below, on a phone-sized window as well. Say what should change, in particular the wording of the emails, of the order summary (which is not a tax invoice until D6 is decided) and of what a buyer is told while a payment is being checked.
4. **The push to GitHub.** Done on 26 December 2026 at the owner's request: everything up to the phone layout is on `main`. What CI made of the push was not looked at; CI runs on every push and uses GitHub Actions minutes.
5. **Two decisions were taken at their defaults in Phase 7, because the phase could not be built without them. Confirm or change each.** **D24**: a size the store keeps no stock record of cannot be ordered; its page says so. The other choice is to sell such sizes without a hold, as made to order. **D6**: no tax is charged or shown; every total says "Tax: Not shown" and that it is not a tax invoice. Real orders need the GST treatment, the HSN codes and the invoice fields from the owner's adviser.
6. **Review ADR 0020**, which records how the cart, the checkout and orders were built. Two new decisions come out of it. **D25**: an order waits 15 minutes for payment, a visitor's cart is kept 30 days, and a buyer may have one order waiting at a time (default: as built; the first two are settings). **D26**: the terms of sale and the returns policy a buyer accepts when placing an order are the draft pages (default: drafts, marked as drafts, until the owner supplies the real ones; D8 and D12 belong with it).
7. **Look at the pages of Phase 7.** Follow "Seeing the cart, the checkout and an order work" below, on a phone-sized window as well. Say what should change, in particular the wording when a price or the stock changes under the buyer, and what the order page says while nothing can be paid for.
8. **Review ADR 0019**, which records how stock, suppliers and delivery were built. Three decisions come out of it. **D4**, now concrete: stock is kept by warehouse and an order line comes from one warehouse; say whether the store will have more than one, and whether any goods are sent by a supplier directly. **D7**, now concrete: the store can charge by delivery method, area and order value, and limit a method by weight and length; the two sample methods and their charges are made up, and a real site quotes nothing until real ones are entered. **D23**: only an administrator approves or suspends a supplier (default: yes).
9. **Look at the pages of Phase 6.** Follow "Seeing stock, suppliers and delivery work" below, on a phone-sized window as well. Say what should change, in particular the wording of the availability line and of the delivery answer on a product page.
10. **Review ADR 0018**, which records how search, filters, the product page and the delivery check were built, and where that departs from ADR 0009. Three decisions come out of it. **D2**, now concrete: which PIN codes the store delivers to (default: sample Bengaluru codes on development machines, an empty list anywhere else, so a real site delivers nowhere until the list is supplied). **D21**: the words buyers use for the store's goods, and how forgiving search should be of misspelling (default: nineteen groups written for the sample catalogue; one wrong letter in a short word, two in a long one). **D22**: which specifications of each category are offered as filters, and whether a list's price should be that of a product's first size or its lowest (default: the specifications marked filterable in Phase 4; the first size).
11. **Look at the pages of Phase 5.** Follow "Seeing search, filters and the product page work" below, on a phone-sized window as well. Say what should change.
12. **Review ADR 0017**, which records how the catalogue was built. Three new decisions come out of it, none urgent while the catalogue is demo data. D18: must a second person approve a product before it is published (default: no). D19: which pictures the store may use and who confirms the right to each (default: none seeded; every upload states its source and right, and waits for approval). D20: the real brands, products, prices and specifications (default: demo data only). D11, object storage, now also decides where pictures live.
13. **Look at the staff screens.** Sign in as `demo.catalogue@shop.example` and follow "Seeing the catalogue work" below. Say what should change, in particular the eight categories and the specifications each asks for.
14. **Review ADR 0016**, which records how sign-in was built and what was left out. Three points in it are choices the owner may want made differently: a locked account is not told it is locked (known issue 22); two-step sign-in has no QR code and no recovery codes (issues 21 and 22); a business is verified by staff outside the system, with no document upload.
15. **Two decisions from Phase 3, neither urgent.** D16: what staff must check before verifying a business, and whether the business uploads documents (default: staff check outside the system and record a note). D17: who the first administrator is and who holds which staff role (default: demo staff on development machines only).
16. **Before any real site:** `STAFF_MFA_REQUIRED` must be on and `APP_SECRET` must be a long random value kept out of the repository; the settings check refuses the example secret and the demo accounts there. A mail provider and sender address are needed for real mail (D10).
17. Still open from earlier phases: the look of the store, its logo and its domain (D1; the owner has since chosen the name "KP", short for "Krishna Ply"); ADRs 0011 to 0015; conflict resolutions C1 to C18; delivery charges and the legal entity (D7, D12), which, with the returns policy (D8), the four draft policy pages wait for; the mail provider (D10), without which the order emails reach only the local mail catcher; when search engines may index the site (D14); support contact details (D15).

## Next steps

The gates of Phases 9 to 14 passed on 24 December 2026 with the conditions given in each phase above: the browser tests ran with two browsers at a time, as in Phases 4 to 8; Phase 13 is a local run and not a deployment; Phase 12 is the builder's own review.

Phase 15 (the new home page) is built. Its gate passed on 25 December 2026. The new page has not been seen on a real phone or in Safari (known issue 118).

Every phase of the plan has been worked. No phase is left to start. What remains is the owner's:

1. Review the new pages and ADRs 0022 to 0025, on a phone-sized window as well. The run commands below say how to see them.
2. Take the decisions above.
3. User acceptance, with [ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md).
4. The push to GitHub, which was refused for lack of access.
5. Production approval, as a separate gate ([PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md)). Nothing is deployed, no real payment is taken and nothing is launched.

## Run commands

Full guide: [DEVELOPMENT.md](DEVELOPMENT.md).

```bash
cp .env.example .env      # first time only; after a new phase, add the new settings from .env.example to an older .env
npm ci                    # first time, and after the lockfile changes
npm run db:up             # Docker Desktop must be running: two databases and the mail catcher
npm run db:deploy         # first time, and after new migrations
npm run db:seed           # the categories, and the demo accounts (nine since Phase 8), businesses, products, stock, delivery methods and suppliers, and since Phase 11 the sample collections; safe to run again
npm run dev               # web on 5173, API on 3000, worker

npm run check             # format, assets, lint, typecheck, tests, build
npm run test:e2e          # browser tests against the production build, about 47 minutes on this machine with two browsers at a time (-- --workers=2)
npm run db:down           # stop the databases and the mail catcher
```

Stop `npm run dev` before `npm run check` or `npm run test:e2e` (known issue 32).

### Seeing saved lists, comparison, brands and collections work (Phase 11)

1. `npm run db:up`, `npm run db:deploy`, `npm run db:seed`, then `npm run dev`. Open http://127.0.0.1:5173. On an older database, `db:deploy` adds the new tables and `db:seed` adds the three sample collections. Sign in as `demo.customer@shop.example` with the password in `DEMO_USER_PASSWORD` of `.env`.
2. **Wish list.** Open `/p/hex-bolt-m8-40mm-zinc`. Under "Keep for later" press "Save to wish list". Open http://127.0.0.1:5173/account/wishlist and press "Move to cart".
3. **Purchase list.** Open http://127.0.0.1:5173/account/purchase-lists, name a list and press "Create the list". Add a product code with "Add to the list", then press "Add the whole list to the cart". The page says what happened to each line. Nothing is ordered and nothing is charged.
4. **Order again.** On the page of an earlier order under "Orders", press "Put these in my cart".
5. **Compare.** On a category page follow "Compare" on two to four cards, or open the comparison from the notice, at http://127.0.0.1:5173/compare. A fifth is refused.
6. **Brands and collections.** Open http://127.0.0.1:5173/brands and http://127.0.0.1:5173/collections; the home page has "Shop by job". As `demo.catalogue@shop.example` open `/admin/collections`, "Add a collection", tick that it is sample data and add products by code. It starts hidden. As `demo.admin@shop.example` open it and press "Show this collection" with a reason; press "Hide this collection" afterwards. A collection cannot be deleted.
7. **Search.** Search for `demoff5001` (a code without its hyphens): the hex bolt should come first.

### Seeing the back office and dispatch work (Phase 10)

1. Start as above. Sign in as `demo.admin@shop.example`: you land on the dashboard at http://127.0.0.1:5173/admin. Each figure is a link to the list it counted.
2. **Customers.** Open `/admin/customers`, type part of a name under "Find a customer" and press "Find". Open an account you registered yourself, write a support note with "Add the note", then "Suspend the account" with a reason and "Reinstate the account".
3. **Reports.** Open `/admin/reports`, choose days, press "Count the rows", then "Download the file". The audit log records it.
4. **Dispatch by hand.** With `CARRIER_PROVIDER` unset or `manual`, pay an order (see Phase 8 below). As `demo.orders@shop.example` open it on `/admin/orders`, "Start packing", "Hand to the carrier" with a carrier's name. Under "Tracking", record what the carrier reported and press "Record it". Choose "The carrier reported a problem": the order waits for a decision, "Send it again" or "Cancel the order and refund it".
5. **The simulator.** Set `CARRIER_PROVIDER=simulator` in `.env` and restart. The order page then has "Hand to the carrier simulator", "Advance the simulated consignment" and "Simulate a delivery problem". Nothing is sent anywhere.
6. **Who may not.** As `demo.catalogue@shop.example` open `/admin/customers`: refused. As `demo.support@shop.example`, `/admin/reports` offers no report.

### Seeing quotations and business prices work (Phase 9)

1. Start as above. Sign in as `demo.business@shop.example` (a member of a verified business).
2. **Business price.** Open `/p/soft-close-concealed-hinge-full-overlay`: the business price of the pack of 20 is shown (from 5 packs). In the cart the line says "Business price", and the page says which business you are buying for.
3. **Ask.** Under "Addresses" save one with the PIN code 560001. Open http://127.0.0.1:5173/bulk-quote, enter the product code `DEMO-FF-5001`, a number of packs and the delivery PIN code, and press "Send the request". The request is listed under "Quotes" at `/account/quotes`.
4. **Answer.** As `demo.sales@shop.example` open `/admin/quotes`, open the request, enter the price of one pack, a delivery method with its charge and a date, press "Save draft", then "Publish revision 1". The mail catcher at http://127.0.0.1:8025 has the message.
5. **Accept.** Back as the buyer, open the request. The page says what accepting leads to. Choose the address, tick "I have read this quotation and its terms, and I accept them" and press "Accept and place the order". Pay it as in Phase 8 below, or cancel it: cancelled unpaid, the quotation can be accepted again.
6. **Assisted review.** Ask again with a line under "Or a description". The button then reads "Accept the quotation": no order is placed, and staff record the follow-up with "Mark as followed up".
7. **Refused.** Keep the buyer's page open, publish a new revision as sales staff, then accept on the old page: it is refused and nothing is ordered.

### Operations drills (Phases 12 and 13)

Commands to run, not results. Stop `npm run dev` first. The full steps are in [ops/PRODUCTION_LIKE_RUN.md](ops/PRODUCTION_LIKE_RUN.md), [ops/BACKUP_AND_RESTORE.md](ops/BACKUP_AND_RESTORE.md) and [qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md).

```bash
# The production-like stack, its smoke test, the rollback drill and the health check
node scripts/ops/make-env.mjs
node scripts/ops/build-images.mjs --env-file deploy/production-like.env
node scripts/ops/stack.mjs deploy/production-like.env up -d --wait
node scripts/ops/stack.mjs deploy/production-like.env run --rm seed
node scripts/ops/smoke.mjs --base https://localhost:8443 --ca-from-container hardware-prodlike-proxy-1
node scripts/ops/rollback-drill.mjs --settings deploy/production-like.env --out <folder outside the repository>
node scripts/ops/healthcheck.mjs --base https://localhost:8443 --ca-from-container hardware-prodlike-proxy-1 --container hardware-prodlike-db-1 --database hardware_prodlike --skip certificate
node scripts/ops/stack.mjs deploy/production-like.env down -v     # then delete deploy/production-like.env

# Backup, restore into a new database, and proof that the restore is complete
node scripts/ops/backup.mjs --container hardware-commerce-db-1 --database hardware_dev --out <folder>/backups --media-dir apps/api/var/media --digests
node scripts/ops/restore.mjs --from <folder>/backups/<backup> --container hardware-commerce-db-test-1 --database hardware_ops_restore_test --media-dir <folder>/media-restored
node scripts/ops/verify-restore.mjs --from <folder>/backups/<backup> --container hardware-commerce-db-test-1 --database hardware_ops_restore_test --media-dir <folder>/media-restored --source-container hardware-commerce-db-1 --source-database hardware_dev

# Security probe and load, against a private test database ending in _test
node scripts/qa/serve.mjs seed --database hardware_qa_test
node scripts/qa/serve.mjs start --database hardware_qa_test --state <folder>
node scripts/qa/security-probe.mjs http://127.0.0.1:4273 http://127.0.0.1:3200 --logs <folder>
node scripts/qa/load-catalogue.mjs http://127.0.0.1:3200 --seed 1 --pincodes 560001,560002,560003,560004,560008,560011,560025,560034,560038,560076,560100
node scripts/qa/serve.mjs stop --state <folder>
```

The `serve.mjs` scripts apply no migration: bring the private database up to date first. The restore drill database is dropped afterwards.

### Seeing payments, the order desk and a return work (Phase 8)

Every payment here goes through the payment simulator. It moves no money and asks for no card or bank detail.

1. `npm run db:up`, `npm run db:deploy`, `npm run db:seed`, then `npm run dev`. Open http://127.0.0.1:5173. On a database from before Phase 8, `db:deploy` adds the payment, shipment and return tables, and `db:seed` adds the two new demo accounts (`demo.orders@shop.example` and `demo.support@shop.example`) and changes nothing else. The worker must be running, which `npm run dev` sees to: it carries the simulator's messages, the refunds and the emails. Keep the mail catcher open at http://127.0.0.1:8025.
2. **Place an order.** As `demo.customer@shop.example`, put a sample product in the cart and place an order (steps 2 to 8 of the Phase 7 list below). The order's page says "Waiting for payment" and now has "Pay now".
3. **Pay.** Press "Pay now". The page that opens is the simulator's, marked "Demo": the order's reference and amount, and six buttons. Press "Payment succeeds". You come back to a page that waits for the provider's word and, a moment later, to "Order confirmed". Nothing in the address decides that: add `?status=paid` to the page of an order that is still waiting and it goes on waiting.
4. **What the buyer now has.** Under "Orders" in the account the order is listed as confirmed; its page shows the progress, the payment with the provider's reference, and "Order summary", which opens a page that says it is not a tax invoice. The cart no longer holds what was ordered. The mail catcher has "Order confirmed".
5. **The order desk.** In another browser sign in as `demo.orders@shop.example` and open http://127.0.0.1:5173/admin/orders. The order is counted under what waits to be packed. Open it: "Start packing", then "Hand to the carrier" with a carrier's name (and a reference if you like), then "Mark as delivered". The buyer's page follows, and each step is an email. As `demo.inventory@shop.example` you can see that the packs stayed "held" until the order was handed to the carrier, and left the count then.
6. **Send goods back.** As the buyer, open the delivered order and choose "Return goods": pick a line and a number of packs, give a reason, "Ask for the return". As order staff open http://127.0.0.1:5173/admin/returns, open the return, "Accept the return", and then "Goods received: refund". The buyer's "Returns" page shows the refund of the goods' value, first as asked for and a moment later as refunded; the email says that it was simulated. Asking for more packs than were ordered is refused.
7. **A payment that fails, and one left unfinished.** Place another order, press "Pay now" and choose "Payment fails": the result page says that nothing was taken and offers "Try again". Choose "The attempt expires unfinished" the next time: the same. The order waits until its fifteen minutes are over.
8. **A payment reported twice.** Choose "Payment succeeds and the provider reports it twice": the order is confirmed once, with one summary and one email.
9. **Cancel a paid order.** On the page of a confirmed order that is not being packed yet, press "Cancel order": it is cancelled, its packs are free again, and the payment is refunded in full, which the page and an email say. Once staff have started packing, the buyer's button is gone; order staff can still cancel, with a reason, until the order is handed to the carrier.
10. **A payment of another amount.** Place an order and choose "The provider reports a different amount". The order is not confirmed: its page says that a payment was received and is being checked. On the order desk it is counted under "Needs attention"; open it, give a reason and press "Refund this payment". No amount is typed anywhere. Signed in as `demo.support@shop.example` you can read the same order and have no button to change it.
11. **A payment that arrives late.** Place an order, choose "Payment succeeds and the provider reports it late", and cancel the order within the next 20 seconds. The order stays cancelled; when the report arrives its page says that money was received and will be refunded, and the order desk lists it under "Needs attention" for the same refund.
12. **Somebody else's order.** Copy the address of an order's page, of its summary and of the simulator's page, sign out and sign in as `demo.business@shop.example`: the first two are "Page not found". The simulator's page is opened by its reference alone, as a provider's page would be; it shows only the order's reference and amount, and works once.
13. **Without scripts, and on a phone.** Switch scripts off and repeat steps 3, 5 and 6: every step is an ordinary form (reload the result page yourself: without scripts it does not ask again by itself). Make the window 360 pixels wide and open the order, the summary and the order desk: nothing moves sideways; the tables of the desk scroll inside their own frame.

An order is never deleted: the ones you place stay in the development database, with their payments, refunds and returns.

### Seeing the cart, the checkout and an order work (Phase 7)

1. `npm run db:up`, `npm run db:deploy`, `npm run db:seed`, then `npm run dev`. Open http://127.0.0.1:5173. On a database from before Phase 7, `db:deploy` adds the cart and order tables and changes nothing else; the phase has no seed data of its own. Everything you will order is sample data, and each line says so. No payment is taken anywhere.
2. **Add to a cart without an account.** Open "Hex bolt M8 × 40 mm, zinc plated" (`/p/hex-bolt-m8-40mm-zinc`). Under "Add to cart" the box starts at 1 pack. Enter 4 and press "Add to cart": the cart opens with the line at ₹225 a pack, ₹900 in all, because 4 packs reach the first quantity price (one pack alone is ₹240). The header's cart link now shows 1.
3. **A quantity the store refuses.** In the cart set the packs to 0 and press "Update": the box asks for a whole number from 1 to 9999. Set them to 9999: "The store does not have this many packs at present", with no number. Set them back to 4.
4. **A size that cannot be ordered.** Open "Hex nut, zinc plated" (`/p/hex-nut-zinc-plated`) and choose M10: the page says that the size is out of stock and cannot be added to a cart, and there is no button. Choose M8 and add 1 pack.
5. **What delivery would cost.** In the cart, under "Delivery to your PIN code", enter 560001: Bengaluru, and two methods marked "Demo" with the charge for a cart of this value. Enter 110001: the store does not deliver there yet. Enter 12: it asks for six digits.
6. **Sign in at the checkout.** Press "Go to checkout". You are asked to sign in: use `demo.customer@shop.example` with the demo password. You arrive at the checkout with the same two lines: the cart came with you.
7. **Address and method.** If the account has no address, "Add an address" opens the form and comes back to the checkout; give it the PIN code 560001. Two delivery methods can take the order, so the page says "Choose a delivery method" and shows no button to place the order. Choose one and press "Update": "Order total" now shows goods, delivery with the method's name, "Tax: Not shown" and the total.
8. **Place the order.** Press "Place order" without ticking the box: the form says that the terms must be accepted. Tick it and press again: the page "Order SO-…" opens, "Waiting for payment" until a time fifteen minutes on, with the lines, both addresses, the method and the total as they were placed, and the statement that no payment has been taken.
9. **The stock is held.** In another browser sign in as `demo.inventory@shop.example`, open http://127.0.0.1:5173/admin/inventory and find `DEMO-FF-5001`: 4 packs are held, and "Held back for orders" on the record names the hold.
10. **One order at a time.** Back as the customer, open the cart: it says that the order is waiting and links to it, and the checkout does the same and offers no second order.
11. **Cancel, or let it lapse.** On the order's page press "Cancel order": "This order was cancelled", and that nothing was charged. The inventory record shows the 4 packs free again, and the history has both lines. Place another order and leave it for fifteen minutes: it becomes "Lapsed", and its stock comes back by itself. The cart is still there either way.
12. **A price that changes under the buyer.** In the cart set the hex bolt to 1 pack, so that its ordinary price of ₹240 applies, and remove the other line. Open the checkout, choose a method and leave the page open. In the other browser sign in as `demo.catalogue@shop.example`, open the hex bolt in the back office and change the price of its first size from 240 to 250. Back at the checkout, tick the box and press "Place order": nothing is ordered. The page says that something about the order changed, shows the new price with the old one beside it, and the tick box is empty again. Tick it and press: the order is placed at the new price. Put the price back afterwards.
13. **Stock that runs short.** With a cart of 4 packs open at the checkout, as inventory staff take the size's stock down to 2 with "Set to a counted number". Press "Place order" as the customer: "The order was not placed", and the cart marks the line "The store does not have this many packs at present. Lower the quantity, or remove the line". Set the stock back afterwards.
14. **Somebody else's order.** Copy the address of an order page, sign out and sign in as `demo.business@shop.example`, and open it: "Page not found", the same as for an order that does not exist.
15. **Without scripts, and on a phone.** Switch scripts off in the browser and repeat steps 2, 3 and 8: every step is an ordinary form. Make the window 360 pixels wide and open the cart, the checkout and an order: nothing moves sideways.

An order is never deleted: the ones you place stay in the development database, cancelled or lapsed.

### Seeing stock, suppliers and delivery work (Phase 6)

1. `npm run db:up`, `npm run db:deploy`, `npm run db:seed`, then `npm run dev`. Open http://127.0.0.1:5173. On a database seeded before Phase 6, `db:deploy` and `db:seed` add what is new and change nothing else. The stock figures, delivery methods, charges and suppliers you will see are sample data, and each says so.
2. **Availability in the store.** Open "Hex nut, zinc plated" (`/p/hex-nut-zinc-plated`). With M6 or M8 chosen the page says "In stock" and that the store does not show how many; it adds that this is demo stock. Choose M10: "Out of stock", and the size is still listed with its price. Open "Thread seal tape, 12 mm × 10 m" (`/p/thread-seal-tape-12mm`): "On sale", and the plain statement that the store keeps no stock record of this size.
3. **Delivery in the store.** On the hex nut's page enter the PIN code 560001. The answer names Bengaluru and lists two methods marked "Demo": the parcel carrier ("Orders under ₹2,000: ₹80", "Orders of ₹2,000 or more: ₹40") and the goods carrier ("An order of any value: ₹450"); under each it says that one pack of this size can be sent that way. It ends by saying that the store states no delivery time. Open "Slotted angle rack, 4 shelves" (`/p/slotted-angle-rack-4-shelf`) and enter 560001 again: the parcel carrier now says that one pack is too long for it. Enter 110001: the store does not deliver there yet.
4. **Sign in as inventory staff**: `demo.inventory@shop.example` with the demo password. Open http://127.0.0.1:5173/admin/inventory. Each record shows what is in the warehouse, what is held and what can be sold. Choose "Low" and then "None available". The note above the list says how many sizes on sale have no stock record.
5. **Change stock with a reason.** Find `DEMO-FF-5004-M8` and open it: 6 in the warehouse, marked "Low" because its low-stock level is 10. Under "Change the packs in the warehouse" choose "Take packs off", enter 20, write a note and send: it is refused, "There are only 6 on hand". Now choose "Add packs", 10, "Received from a supplier", and a note such as "Delivery note 118": the record holds 16, is "Available", and "History" has a new line with your address, the reason and the note. Try to send the form without a note: it asks for one.
6. **From out of stock to in stock.** Open `DEMO-FF-5004-M10`, add 5 packs with a reason and a note, and reload the hex nut's page in the store with M10 chosen: "In stock".
7. **A size with no stock record.** Open "Sizes without stock" and choose "Start keeping stock" beside `DEMO-PF-4005`. Choose the demo warehouse, enter 20 packs and a low-stock level of 5, and send. The record opens with its first line of history, "Opening quantity"; the thread seal tape's page now says "In stock".
8. **Warehouses.** Open "Warehouses" and add one (a code such as `STORE-2`, a name, a PIN code). Set it to "Not in use" again with "Change": its stock, if it had any, would be kept and no longer offered.
9. **A supplier, and who may approve it.** Open "Suppliers" and then "Demo supplier: Shelf Works", which is waiting for approval. As inventory staff you can change its details; where the approval buttons would be, the page says that only an administrator can approve or suspend a supplier, and there is no form for what it supplies. Sign out, sign in as `demo.admin@shop.example`, open the same supplier, give a reason and choose "Approve". Then, under "What it supplies", enter the product code `DEMO-SS-7002`, the supplier's own code, 7 days and a cost of 2100: the size is on the record, marked "Demo product". None of it appears anywhere in the store.
10. **The audit log.** Still as the administrator, open "Audit log": the stock adjustments, the new stock record, the warehouse, the approval with its reason and the supplied item are there, each with who and when. The entries for the supplier name what changed and never the contact's details.
11. **A new delivery area.** Sign in as inventory staff again and open "Delivery areas". Under "Add PIN codes" paste `570001 570002`, with Mysuru, Karnataka and the area `mysuru`, and send. In the store, the hex nut's page with the PIN code 570001 now says that the store delivers to Mysuru and that no delivery charge is set for this area yet, so none is shown.
12. **A charge for it.** On the same screen choose "Methods and charges", then "Parcel carrier". Under "Charges" choose the area `mysuru`, enter 120 as the charge and send. Reload the store's page: the parcel carrier is offered to 570001 at ₹120. Remove the charge again, or pause the PIN code with "Change" on the list of delivery areas: the store goes back to what it said before.
13. **Who may not.** Sign in as `demo.catalogue@shop.example` and open http://127.0.0.1:5173/admin/inventory: the page says that this account has no access to it, with status 403. The API refuses the same account every stock, supplier and delivery route.
14. **A phone.** Make the window 360 pixels wide and open the inventory list, a stock record and a product page with a delivery answer. The wide tables scroll inside their frames; nothing else moves sideways.

To put the sample stock back as it was, set the changed records back by hand ("Set to a counted number"), each with its reason: the seed never overwrites a record that exists.

### Seeing search, filters and the product page work (Phase 5)

1. `npm run db:up`, `npm run db:deploy`, `npm run db:seed`, then `npm run dev`. Open http://127.0.0.1:5173. On a database seeded before Phase 5, `db:deploy` and `db:seed` add what is new and change nothing else.
2. **Suggestions.** Click the search box and type `hin`. Two categories and two hinges are listed, each product with its code and "Demo". Press the down arrow three times and Enter: the hinge's page opens. Type again and press Escape: the list closes and the text stays.
3. **Search.** Search for `DEMO-FF-5001` (a code), `demo-ff-5004-m12` (the code of one size), `cpvc` (a specification value), `caster` (the catalogue says "castor"), `teflon tape` (the catalogue says "thread seal tape") and `hinges`. Then `hinje`: the page says it is showing results for "hinge". Then `qqqzzz`: no results, and nothing pretends otherwise.
4. **Filters that fit the category.** Open Fasteners and fixings: the filters are Material, Finish, Thread size, Length and the price. Open Plumbing fittings: Material, Nominal size and Connection. Nothing in the code names either category; the filters are the specifications each was given in Phase 4.
5. **Combine and reset.** In Fasteners, tick "Mild steel" and press "Apply filters": three products. Tick "Stainless steel" as well: four. Tick "M8": three. Look at the address, then take one filter off by its chip, and press "Clear filters".
6. **Price and order.** Enter 100 and 200 as the price: one product. Clear, choose "Price, low to high" and press "Sort".
7. **Back.** With a filter and an order on, open a product and press the browser's back button: the list is as you left it. Copy the address into a new tab: the same list.
8. **Pages.** Search for `demo`, which every sample code begins with: "Showing 1 to 24 of 40 products", and a second page.
9. **Sizes.** Open "Hex bolt M8 × 40 mm, zinc plated". Choose "Pack of 200": the code becomes `DEMO-FF-5001-P200`, the price ₹880 and the pack 200, and the table of prices for larger quantities, which belongs to the pack of 50, goes. The address now ends `?variant=DEMO-FF-5001-P200`; reload, and the same size is shown.
10. **An unavailable size and a missing specification.** Open "Hex nut, zinc plated" and choose M12: "Not available to order", and no price. Under Specifications, "Length" reads "Not specified".
11. **Delivery.** On the same page enter the PIN code 560001: the store delivers there, the answer is labelled "Demo", and it gives no time and no charge. Enter 110001: it does not deliver there yet. Enter 12: the field asks for six digits.
12. **Related products.** At the foot of the page: four other fasteners, with the rule that chose them written above.
13. **A phone.** Make the window 360 pixels wide. The filters fold behind one "Filters" line; the size options sit two to a row; the suggestion list fills the width.
14. **Without scripts.** Switch JavaScript off in the browser and repeat steps 5, 9 and 11: each still works, by reloading the page.
15. **As staff.** Sign in as `demo.catalogue@shop.example`, open a product in the back office, open one of its sizes and set its status to "Shown as unavailable". The store lists it without a price. Try it on the only size of a published product: it is refused, because the product would have nothing on sale.

### Seeing the catalogue work (Phase 4)

1. `npm run db:up`, `npm run db:deploy`, `npm run db:seed`, then `npm run dev`. Open http://127.0.0.1:5173.
2. **The store.** The home page and the eight category pages now show the 40 demo products from the database. Open "Hex bolt M8 × 40 mm, zinc plated" from Fasteners and fixings, or search for `DEMO-FF-5001`: the page shows the brand, the specifications, each size with its code and price, and the prices for larger quantities, all marked "Demo".
3. **Sign in as catalogue staff**: `demo.catalogue@shop.example` with the demo password. Open http://127.0.0.1:5173/admin/catalogue. Filter by state, and find a product by its title or code.
4. **Draft a product.** Choose "New product", give it a title and a category, and create the draft. Open its address in the store (shown under "Details") in a private window: it is "Page not found".
5. **Try to publish it too early.** Choose "Send for review", then "Publish": the page lists what is missing. Add a description and the required specifications under "Details", then "Add a size or pack" with a code and a price.
6. **Publish it.** "Publish" now works. Reload the private window: the product is in the store. Back in the back office, choose "Take out of the store" without a reason, then with one: the store answers "Page not found" again.
7. **A price for larger quantities.** Open a size from "Sizes and packs" and add a quantity price. Try one that is higher than the pack price, or one whose quantities overlap another: each is refused beside its field.
8. **A picture.** Under "Pictures", choose any PNG, JPEG or WebP file below 2 MB, say what it shows and where it comes from. It waits for approval; "Approve" puts it on the product's page in the store. Try a text file renamed to `.png`: it is refused, because the kind of file is read from its content.
9. **Import.** Open "Import from a file". Make a text file named `try.csv` with these three lines and check it:

   ```text
   product_title,category,sku,pack_quantity,pack_unit,price
   Try crate small,storage-shelving,DEMO-TRY-1,1,piece,199
   Try copy,storage-shelving,DEMO-FF-5001,1,piece,abc
   ```

   The result shows one row ready and one rejected, with two reasons. Download the rejected rows, then import: one draft is made. Check the same file again: now both rows are rejected, the first because its code exists.
10. **What catalogue staff may not do.** Open Categories: there is no form to add one. Open a category: its wording and specifications can be changed, but "In the store" has no controls.
11. **As an administrator** (`demo.admin@shop.example`): add a category on the Categories page. It starts hidden. Open the Audit log: every step above is there, with who took it.
12. **Who else is refused.** Sign in as `demo.sales@shop.example` and open http://127.0.0.1:5173/admin/catalogue: the page says it is not available to this account.
13. **After a restart.** Stop `npm run dev`, run `npm run db:down` and `npm run db:up`, start again: the products, the picture and the draft are still there.

### Seeing accounts and sign-in work (from Phase 3)

The demo accounts all use the password in `DEMO_USER_PASSWORD`, which is `local-demo-password-1` in `.env.example`. They exist only on a development machine.

| Account | What it is |
|---|---|
| `demo.customer@shop.example` | A customer with no business |
| `demo.business@shop.example` | Owner of a verified business |
| `demo.applicant@shop.example` | Owner of a business that is waiting for review |
| `demo.sales@shop.example` | Sales staff: may review businesses |
| `demo.catalogue@shop.example` | Catalogue staff: products, sizes, prices, pictures, imports, brands, and the wording of categories |
| `demo.admin@shop.example` | Administrator |

1. `npm run db:up`, `npm run db:seed`, then `npm run dev`. Open http://127.0.0.1:5173 for the store and http://127.0.0.1:8025 for the mail the site sends.
2. **Register.** Choose "Sign in", then "Create an account". Use any address ending in `@shop.example` and a password of twelve characters or more. Open the mail catcher, follow the link in the message and confirm. Sign in.
3. **Try to get in without confirming.** Register a second address and sign in before following its link: the site asks you to confirm the address with the link first.
4. **Wrong password.** Sign in with a wrong password: the message does not say whether the address exists. The password box is emptied.
5. **Your account.** Change your name on the Profile page, add two addresses, make the second the default, delete the first.
6. **Forgotten password.** Sign out, choose "Forgotten your password?", and follow the link in the mail catcher. Open the same link a second time: it no longer works.
7. **Two-step sign-in.** On the Profile page choose "Set up two-step sign-in", type the key into an authenticator app, and enter a code. Sign out and in again: the site asks for a code.
8. **A business account.** Signed in as your new account, open "Apply for a business account" in the footer and send the form. The company page says "Waiting for review".
9. **Verify it as staff.** In a private window, sign in as `demo.sales@shop.example` and open http://127.0.0.1:5173/admin/businesses. Open your application, write a note and choose "Approve". Back in the first window, reload the company page: it says "Verified", and a message is in the mail catcher.
10. **What staff may not do.** Still as sales staff, open http://127.0.0.1:5173/admin/audit: the page says it is not available to this account. Sign in as `demo.customer@shop.example` and open http://127.0.0.1:5173/admin: the same.
11. **Roles.** Sign in as `demo.admin@shop.example`, open Settings in the back office, find your new account by its email address, give it a role with a reason, and then open the Audit log: the change is there with the reason. Open the administrator's own entry in the list: the page says that nobody can change their own roles.
12. **Signed out.** Sign out and open http://127.0.0.1:5173/account/addresses: the site asks you to sign in and then takes you back to that page.
13. After `npm run test:e2e`, look in `test-results/screenshots/`: one folder for each width, 58 pages in each since Phase 5.

### Seeing the storefront work (from Phase 2)

1. `npm run db:up`, then `npm run dev`, then open http://127.0.0.1:5173. If the page says the categories could not be loaded, the API was still starting: reload.
2. Read the home page from top to bottom: the promise and its one main button, shop by need, the eight categories, eight sample products each marked "Demo", the band for larger orders, help and policies.
3. Make the window narrow, or use the browser's device toolbar at 360 pixels. The category bar gives way to a menu button, and the search box moves to a row of its own. Open the menu, then close it with Escape.
4. Search for `hinge`, then for the product code `DEMO-FF-5001`, then for `zzzz`. Open a product: it shows what is known and says that it cannot be ordered yet.
5. Press Tab from the top of any page. The first stop is a link that skips to the content, and every stop shows a focus ring: blue on light backgrounds, white on dark ones.
6. Open http://127.0.0.1:5173/design-system for every colour, type size and component. Try the form, the toasts, the dialog and the tabs.
7. Open http://127.0.0.1:5173/cart: a page that is planned says so, and names its phase. The planned pages of the account area and the back office say the same once you are signed in.
8. Open http://127.0.0.1:5173/status for the Phase 1 status page, and http://127.0.0.1:5173/nothing-here for the not-found page.
9. After `npm run test:e2e`, look in `test-results/screenshots/`: one folder for each width.

## Phase 2

Kept as the record of that phase, as it was written on 19 December 2026. Where it says what "exists now" or what is "not built", it describes the repository at that time.

### Goal and scope

Give the store its look and its frame: an original design system; a responsive public layout with header, search, category navigation, footer and a menu for phones; a home page built on a small demo catalogue that is labelled as such; category, buyer-type, search and interim product pages; shared loading, empty and error states; the frames of the account area and the back office; and a labelled "Planned" page behind every address a later phase will build, so that no link leads nowhere.

Not in scope, and not built: sign-in, the catalogue in the database, filters, stock, cart, checkout, payments, quotations and working back-office screens (Phases 3 to 10).

Requirements touched: FR-01 and FR-02 (started), NFR-01 (the design system and every Phase 2 screen, checked at four widths), NFR-03 and NFR-06 (kept true for the new pages). None is complete; see [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). What each component and page does is in [UI_UX_SPEC.md](UI_UX_SPEC.md) section 10.

Working assumptions. Each can be changed later, and each is written down where it can be reviewed:

| Assumption | Recorded in |
|---|---|
| The demo catalogue (8 categories, 16 products) is a fixed list in the API's code until Phase 4 puts the catalogue in the database | [ADR 0014](adr/0014-interim-catalogue-in-the-api.md) |
| Search is a plain word match over that list until Phase 5 | ADR 0014 |
| Three open-licence fonts are served by the site itself. The icons, the brand mark and the drawings were made for this project. There are no photographs | [ADR 0013](adr/0013-fonts-icons-and-drawings.md) |
| The site tells search engines to stay away, and the setting that opens it is refused outside production | [ADR 0015](adr/0015-search-engine-visibility.md) |
| The Phase 1 status page moved from `/` to `/status` | UI_UX_SPEC section 4 |
| The delivery PIN code box in the header waits for Phase 6, when there is something to check a PIN code against | UI_UX_SPEC section 5 |
| Input, select, table, dialog, tabs, pagination and toast were built now, because the master prompt lists them, although no Phase 2 page needs them all. `/design-system` shows them working | UI_UX_SPEC section 10 |

### Checklist

Each line is a deliverable from the Phase 2 prompt, from section 5 of the master prompt, or from the Phase 2 backlog row.

- [x] Design tokens for type, colour, spacing, corners, focus, shadows and status colours.
- [x] Three self-hosted fonts, 21 original icons, a brand mark, a drawing for each category, the hinge drawing, a favicon and a share image.
- [x] Components: button, link, input, select, badge, alert, empty and error states, skeleton, spinner, toast, dialog, drawer, tabs, pagination, table, cards, breadcrumb, page header.
- [x] A reference page, `/design-system`, that shows every token and component working.
- [x] Responsive header: name, search, category navigation, bulk enquiry, account and cart. Footer.
- [x] Mobile navigation: a menu drawer, and the search box on a row of its own.
- [x] Home page: one promise and one main action, shop by need, categories, demo products, the bulk purchase band, help and policy links.
- [x] A small demo catalogue served by the API, every product labelled as a demo.
- [x] Category list, category pages, buyer-type pages, interim product pages.
- [x] A search box that works, with result, no-result, blank and too-long states.
- [x] Breadcrumbs.
- [x] Help, contact and four draft policy pages that state no terms.
- [x] Shared states: loading, empty, content unavailable, not found, failure.
- [x] Frames for the account area and the back office, as previews without sign-in.
- [x] A labelled "Planned" page for each of the 42 addresses that later phases build. One table lists every address the site answers.
- [x] Titles, descriptions, canonical addresses, share previews, `robots.txt`, `sitemap.xml`.
- [x] Accessibility tests at 360, 768, 1024 and 1440 pixels: axe, keyboard, focus, target size, reduced motion, no scripts.
- [ ] Delivery location in the header. Phase 6.
- [ ] Suggestions while typing in the search box. Phase 5.

### What exists now

| Area | What it does |
|---|---|
| Design system (`apps/web/app/app.css`, `apps/web/app/components/ui`) | The tokens and the components listed above. Tailwind's own colours, sizes, corners and shadows are switched off, so a page cannot use a value that is not a token |
| Store frame (`apps/web/app/components/layout`) | Demo strip; header with name, search, bulk quote, account and cart; category bar from 1024 px and a menu drawer below that; footer with five groups of links. A skip link, focus moved to the content after each navigation, and a progress bar when a navigation is slow |
| Pages (`apps/web/app/routes`) | Home, categories, category, buyer type, product, search, help, contact, four policy drafts, system status, design system, not found |
| Planned pages | 42 addresses (15 in the store, 11 in the account, 16 in the back office) answer with a page that says "Planned", names the phase and the requirement, and has nothing to fill in or press |
| Account and back-office frames | Their layouts and menus, open to everyone and showing no data, each with a notice saying so. Sign-in arrives in Phase 3 |
| Catalogue in the API (`apps/api/src/modules/catalogue`) | `GET /categories`, `/categories/:slug`, `/products`, `/products/:slug` and `/search`, answered from a fixed list. No database table was added |
| Contracts (`packages/contracts`) | The shapes of a category, a product, a page of products and a search result, used by the API and by the web app |
| Search engines and sharing | Each page has a title, a description and a share preview; public pages name their canonical address. `robots.txt`, `sitemap.xml` and an `X-Robots-Tag` header. Everything says "do not index" until `SEARCH_INDEXING` is switched on |
| When the API cannot be reached | Pages that need the catalogue keep their frame, answer 503 and say what could not be loaded, with a reference. Other pages are unaffected |
| Tooling | `npm run assets` and `assets:check`; browser tests in seven projects at four widths; a CI step for the generated assets |

### Checks that ran

All on 19 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop. A row is about the final state of the code unless it says otherwise.

| Check | Result |
|---|---|
| `npm run check` (format, generated assets, lint, typecheck, tests, build) | Passed. 97 seconds on the last run |
| Formatting, lint, typecheck | All files match; no lint errors or warnings in 174 files; contracts, API, web app and server, and browser tests typecheck |
| Unit and integration tests | 619 passed: contracts 42; API 192 (117 unit, 75 integration against the test database); web 385 (343 for components, pages and browser-side code, 42 for the web server) |
| Production build | API and web app built |
| Browser tests against the production build (`npm run test:e2e`) | Passed on the final run: 363 passed, 38 skipped on purpose, none failed, none retried, in 5.5 minutes. By project: desktop-1440 157, phone-360 135, laptop-1024 17, tablet-768 17, API unreachable 15 at each of two widths, indexing switched on 7. The skipped ones are 30 at phone size (the link and page-head tests, which do not depend on the width, and the tests of the category bar, which a phone does not show) and 8 at desktop size (the tests of the phone menu) |
| Layout at four widths | 17 kinds of page, each at 360, 768, 1024 and 1440 pixels: loads without console errors or failed requests, nothing sticks out sideways, no text is cut off, one main heading, the three landmarks, and no axe violation (WCAG 2.0, 2.1 and 2.2, levels A and AA). 68 tests, all passed |
| Screenshots looked at by a person's eye | All 68 screenshots of a run on the final code were looked at: the 17 kinds of page at each of the four widths. The review of an earlier run had found three flaws, which were fixed and then confirmed in the new screenshots: a table caption cut off on a phone (it now has a test), a type sample that split "75 mm" across two lines, and footer links that ran together when one wrapped onto two lines. Nothing else was found clipped, overlapping or out of line |
| Keyboard | Tab order through the header, visible focus ring on every stop, skip link, cards as single stops, menu drawer and dialog holding and returning focus, tabs with the arrow keys, search by keyboard alone. All automated, all passed |
| Without JavaScript | Home, links, search, menu, category bar, tabs, pagination, the back-office menu and the not-found page all work with scripts switched off |
| API unreachable | Every catalogue page answers 503 with the designed message at both widths; fixed pages are unaffected; nothing failed is cached |
| Search indexing switched on (a web server configured as a launched site) | Public pages become indexable under the public address; demo products, drafts, search results, planned pages and private areas stay out; `robots.txt` and the sitemap agree |
| Tests that really test | During the phase, 18 deliberate breakages, each caught by a failing test: 6 by unit tests, 10 by browser tests, 2 by axe. They included a stock claim on a product card, a missing demo label, a seller route, a button on a planned page, a missing focus ring, a short touch target and a table caption cut off on a phone. Every file was restored afterwards |
| The servers' own logs during the browser run | Read after the final run. No error-level line. The 57 warning-level lines are all answers the tests ask for: 404 for addresses that do not exist and 400 for a search text that is too long. An earlier run had two error lines: a mistyped category address was answered correctly with "Page not found", but the product list was still requested and the API's refusal was logged as a failure. Fixed, with a test |
| `npm run dev` | Passed, 37 checks. One command starts the web server, the API and the worker. Home, categories, a category, a product, a buyer type, search, status, the account and back-office previews, the design system, a policy draft, the not-found page, `robots.txt` and the sitemap are served with data from the API. An edit to a page shows on the next request, and an open page updates in place; an edit to the demo catalogue restarts the API by itself. In Chromium the console stays clean, no request fails, the fonts come from this machine and nothing is asked of another site. The two files edited for the check were put back: all 234 committable files were compared before and after, and were identical |
| `npm run start:api`, `start:worker`, `start:web` | Passed, 33 checks, after a fresh `npm run build`. The three commands start the built application with the settings in `.env`. Pages carry a strict Content Security Policy with a nonce, the "do not index" tag and `no-store`; the stylesheet names seven font files, all served by the site itself and cached for a year; pages, `robots.txt`, the sitemap, the font licences, the share image and the API under `/api` answer with the right status and type |
| Logs at the most detailed level | With all three processes logging at the most detailed level, a marker typed into the search box and the database password appear in none of the 81 log lines read (API 49, worker 8, web server 24). The search request itself is logged, by its path alone |
| CI steps run locally with no `.env` file, only the variables the workflow sets, and only the headless browser that CI installs | All eight steps passed, including the new generated-assets step and 363 browser tests. The run was made before the last three presentational changes (the table caption, the type sample and the footer link spacing). `npm run check`, the browser tests and the clean setup were run again after them |
| Clean setup: only the committable files copied into an empty folder, then `npm ci`, `npm run db:deploy`, `npm run check`, `npm run test:e2e` | Passed on the final code. 234 files copied, with nothing installed, built or generated among them. `npm ci` installed 575 packages with no known vulnerabilities (174 s); `npm run db:deploy` found the development database already up to date (migrating an empty database is part of the CI row above); `npm run check` passed with the same 619 tests (105 s); the browser tests passed, 363 (297 s) |
| Search for credentials in the committable files and in the browser bundle | 232 text files: only the local database password in `.env.example`, the throwaway one in the CI file, and made-up values inside tests. The browser bundle (52 files, 893 kB) holds nothing from the server side |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages |
| The three font packages | Each is under the SIL Open Font License 1.1, has no install script, and its licence text is served at `/font-licences.txt`. `npm run assets:check` confirms the served text matches the installed packages |
| File-name spelling for Linux, and line endings | 234 files; 437 imports, route files, public files, font files and configured paths match the files exactly; none of the 233 text files has Windows line endings |
| Links and file paths in the documentation | 96 relative links and 205 written paths all resolve. 295 file names written in the documents exist, apart from the mentions of `robots.txt`, which is an address the site answers and not a file |
| Size of what the browser loads for the home page | 21 script files, 423 kB in all (138 kB compressed), of which React and React Router are 339 kB (106 kB compressed) and the home page's own script 7 kB. One stylesheet, 37 kB (8 kB compressed). Seven font files, 175 kB in all |
| Commands the development guide gained in Phase 2 | Each was run as written. `npm run assets` rewrote the licence file and the share image byte for byte the same; `npm run assets:check` passed inside `npm run check`; `npx playwright test --project=phone-360` passed 135 with 30 skipped; `npx playwright test e2e/search.spec.ts` passed 26 in two projects; `npx playwright test --list` lists 401 tests in 12 files. The API's unit and integration tests and the two web test projects also pass when run alone |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run. The steps pass locally, without `.env` |
| Screen reader pass; 200% zoom; high-contrast mode | Manual checks, not done | axe and the keyboard tests are automated; they do not replace a person using a screen reader |
| A real phone or tablet | The four widths are Chromium windows of that size, with touch switched on at 360 and 768 | Real devices differ in fonts, scroll bars and the on-screen keyboard |
| Firefox and Safari | Only Chromium is installed for the tests | Phase 12, or earlier if wanted |
| Comparing screenshots automatically | Screenshots are taken on every run and were looked at by a person; nothing compares them with earlier ones | A visual change that breaks no rule is noticed only when someone looks |
| Page speed | Phase 11. Only file sizes were measured | |
| The owner's view of the design | It is a matter of taste and brand, and belongs to the owner | See "Decisions needed" |
| Install on macOS; `npm run db:reset`; load, backup and restore | As in Phase 1 | |

### Gate result

| Gate item | Result | Evidence |
|---|---|---|
| Desktop and mobile visual checks at the specified widths | Pass | 17 kinds of page at 360, 768, 1024 and 1440: 68 layout tests, and the screenshots looked at |
| Keyboard accessibility | Pass | `e2e/navigation.spec.ts`, `e2e/search.spec.ts`, `e2e/design-system.spec.ts`; axe on every kind of page |
| No clipping or overlap | Pass | Overflow and cut-off-text checks on every kind of page at each width. The review of the screenshots found a table caption cut off on a phone; it was fixed and now has a test |
| Meaningful content | Pass | Every page says what it is for in plain words; no filler sections, badges or placeholder text. `e2e/storefront.spec.ts` |
| Usable navigation | Pass | Every link on every page leads to a page that exists (`e2e/links.spec.ts`); header, category bar, menu drawer, breadcrumbs, footer, account and staff menus (`e2e/navigation.spec.ts`); works without scripts |
| No fake review or availability claims | Pass | No page, card or API response states stock, ratings, reviews, sales, discounts, delivery times or certifications. Checked in unit, API and browser tests, and proved by breaking it on purpose |
| Stub routes explicitly labelled until implemented | Pass | All 42 planned addresses say "Planned" and name their phase; none has a form or a button (`apps/web/app/site/route-table.spec.ts`, `apps/web/app/components/planned-page.spec.tsx`, `e2e/links.spec.ts`) |

Phase 2 gate: **passed**. Two things stay open and do not block Phase 3: the first real CI run, and the owner's review of the design.

### Mocked, sandbox-only or provisional

- The catalogue is 16 made-up products in the API's code. Their names, codes and prices are samples and are labelled "Demo" wherever they appear. There is no stock figure anywhere.
- Product pictures are drawings of the category, not photographs of the product, and each page says so.
- Search is a plain word match. It has no spelling tolerance, synonyms or suggestions.
- The account area and the back office are layouts only: open to everyone, showing no data, with a notice.
- The four policies are drafts that state no terms, periods or amounts. The contact page lists no phone number, email address or hours.
- "Fixwell Supply" and its mark are placeholders (decision D1).
- The site is hidden from search engines.
- There is still no payment, mail, SMS, file storage or hosting provider in the code, so nothing of that kind is mocked.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| Phase 2 is front-end work only | A small catalogue module was added to the API, so that pages are built from real responses in the shared shapes and not from data inside the web app | ADR 0014 |
| Search starts in Phase 5 | The search box and a plain word match were built now: the master prompt asks Phase 2 for a "functional search entry" | ADR 0014 |
| Fonts named, hosting undecided | Self-hosted from pinned packages; the licence texts are served by the site | ADR 0013 |
| The site is marked "noindex" | A setting, a header, `robots.txt` and a sitemap, with a rule that indexing can only be switched on in production | ADR 0015 |
| Header shows the delivery location | Left out until Phase 6. A control that did nothing would break the rule that every interaction works or is marked unavailable | UI_UX_SPEC section 5 |
| Status page at `/` | Moved to `/status`; the home page took its place | UI_UX_SPEC section 4 |

### Files

Nothing has been committed. The repository now holds 234 files that would be committed, against 144 at the end of Phase 1.

| Area | Files now | What Phase 2 added or changed |
|---|---|---|
| `apps/api` | 67 | New: the catalogue module (6 files) and its integration test. Changed: the application module, to register it |
| `apps/web` | 95 | 65 more than at the end of Phase 1: components, pages, the route table, navigation, policies, library code, the fonts stylesheet, public files and their tests. Changed: the root layout, the route list, the stylesheet, the server entry, the favicon, the web server (settings, headers, start-up), the package and test settings, and the tests of all of these |
| `packages/contracts` | 12 | New: the catalogue shapes and their test. Changed: the index |
| `e2e` | 13 | New: 11 test files and the shared helpers. Changed: the Phase 1 test file |
| `scripts` | 2 | New: `make-web-assets.mjs` |
| `docs` | 27 | New: ADRs 0013, 0014 and 0015. Updated: this file, the plan, traceability, the development guide, the UI specification, the API contract, the data model, the ADR index and the status lines of ADRs 0009 and 0012. The four text copies in `docs/source` were given Unix line endings; their words are unchanged |
| Root | 17 | Changed: `package.json` (asset commands, `check`), `package-lock.json` (three font packages), `.env.example` (two settings), `playwright.config.ts` (seven projects, three web servers), `AGENTS.md`, `README.md` |
| `.github/workflows/ci.yml` | 1 | Changed: a step that checks the generated assets |

### Changes outside the repository

Made on this machine during Phase 2:

- The two database containers from Phase 1 are still running. Nothing was added to Docker.
- No browser was downloaded: the tests use the Chromium that Phase 1 installed.
- The three font packages were downloaded by npm into its cache and into `node_modules`.
- The clean-setup check copied the repository into a folder under the user's temporary folder, installed everything there, ran the checks and deleted the folder afterwards.
- The local run of the CI steps moved `.env` aside while it ran, made a scratch database in the test container and a temporary copy of the headless browser. `.env` was put back unchanged, and the other two were removed.
- The Phase 1 status page is no longer at `/`. A bookmark to it should point to `/status`.

## Phase 1

Kept as the record of that phase, as it was written on 18 December 2026. Where it says what "exists now" or what is "temporary", it describes the repository at that time.

### Goal and scope

Build the technical base that every later phase stands on: one workspace holding the web app, the API and the shapes they share; a local PostgreSQL with a migration workflow; validated settings; logging; one error format; health checks; API documentation; tests at every level; and a single command to run it all. No shop features. The one page reports whether the services behind it are running, which proves the web app, the API and the database are really connected.

Requirements touched: NFR-03 and NFR-06 (started), FR-15 (delivery mechanism only), NFR-01 (test harness and one page). None is complete; see [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).

### Checklist

Each line is a deliverable from the Phase 1 prompt or the Phase 1 backlog row.

- [x] React + Vite + React Router web app in TypeScript (`apps/web`).
- [x] NestJS API in TypeScript (`apps/api`), with a separate worker entry point.
- [x] Shared contract package (`packages/contracts`): one set of schemas used for validation, for the API reference and by the web app.
- [x] PostgreSQL with Prisma; first migration; migration and seed workflow.
- [x] Docker Compose for local services: a development database and a separate test database.
- [x] Settings validated at start-up; `.env.example` with local values only.
- [x] Lint, format check and typecheck for every workspace.
- [x] Tests: unit, integration against the test database, components, web server, and browser tests with axe.
- [x] Structured logging with a request reference shared by the web server and the API.
- [x] `/api/v1/health` and `/api/v1/health/ready`.
- [x] OpenAPI reference at `/api/v1/docs`, generated from the shared schemas.
- [x] One error format (`application/problem+json`) for every failure.
- [x] Module boundaries, enforced by a test.
- [x] Outbox table and worker (ADR 0007).
- [x] Web app calls the API on its own origin; a real health connection on the page.
- [x] Server-rendering spike for ADR 0002: passed, recorded in ADR 0011.
- [x] Local run commands and a development guide.
- [x] CI workflow file. Not yet run on GitHub.
- [ ] Mail catcher in Docker Compose. Moved to Phase 3, where mail is first sent.

### What exists now

| Area | What it does |
|---|---|
| Web server (`apps/web/server.ts`, `server/`) | One origin for everything the browser asks for: pages rendered on the server, built files, and `/api/*` forwarded to the API. Sends a strict Content Security Policy in production mode. Replaces forwarding headers so a client cannot fake its address |
| Web app (`apps/web/app`) | Page frame (skip link, header, footer, demo label), a "System status" page with ready, checking, not-ready and unreachable states, and a not-found page. Design tokens from the UI specification |
| API (`apps/api/src`) | Configuration, logging, error format, request reference, security headers, CORS allow-list, baseline rate limit, request validation, OpenAPI, health and readiness |
| Database | One table so far: `outbox_events`, with four CHECK constraints and a partial index written by hand in the migration |
| Outbox worker | Claims events safely when several workers run, retries with backoff, gives up after a set number of attempts, recovers events whose worker died. No event types are registered yet |
| Contracts (`packages/contracts`) | API base path, error format and codes, health and readiness shapes |
| Tooling | Exact dependency pins, install-script allow-list, ESLint, Prettier, TypeScript, Vitest, Playwright, Docker Compose, GitHub Actions workflow |

### Checks that ran

All on 18 December 2026, on Windows 11 with Node 26.14.0 and Docker Desktop, against the final state of the files.

| Check | Result |
|---|---|
| Clean setup: only the committable files copied into an empty folder, then `npm ci`, `npm run db:deploy`, `npm run check`, `npm run test:e2e` | Passed. 572 packages installed, no known vulnerabilities |
| `npm run check` (format, lint, typecheck, tests, build) | Passed. Takes 65 to 80 seconds on this machine |
| Formatting | All files match |
| Lint | 91 files, no errors and no warnings. Probed with 12 deliberate violations in two throwaway files: all 12 reported |
| Typecheck | Contracts, API, web app and server, browser tests |
| Unit and integration tests | 216 passed: contracts 11; API 95 unit and 55 integration; web 24 component and 31 server |
| Production build | API and web app built |
| Browser tests against the production build | 36 passed: 18 tests, each at 1440 and at 360 pixels wide, in Chromium |
| Migrations on an empty database | Applied from nothing; `prisma migrate status` reports the schema up to date |
| Schema and migrations agree | `prisma migrate diff` finds no difference (part of the integration tests) |
| `npm run dev` | Starts web, API, worker and contracts compiler. Edits to API code, to the contracts and to a page each took effect without a manual restart |
| `npm run start:api`, `start:worker`, `start:web` | The built application starts and serves the page with live data |
| Database containers stopped and started again | Development data kept; test database came back empty and the test setup rebuilt it |
| Development database stopped while the built application was running | Readiness answered 503 with `database: down` in 41 milliseconds and named no host or credential; the page said the API cannot reach the database; the liveness check stayed at 200. After the database started again, readiness recovered in about half a second without restarting the API |
| CI steps run locally with no `.env` file and only the variables the workflow sets | All seven steps passed |
| Browser tests with only the headless browser available, which is all CI installs | 36 passed. Pointed at an empty browser folder, a test fails because it cannot find the headless browser, so the result is not borrowed from the full one |
| Each command in the development guide | Ran at least once, except `npm run db:reset` (deletes data) and `npx playwright show-report` (opens a browser window) |
| Tests that really test: the outbox worker was broken on purpose in four ways, the proxy in one | All five breakages were caught by a failing test |
| Search for credentials in the committable files and in the browser bundle | Only the local database password in `.env.example`, the throwaway one in the CI file, and fake values inside tests. Nothing server-side in the browser bundle |
| `npm audit`, `npm ls --all` | No known vulnerabilities; no missing or conflicting packages |
| File-name spelling for Linux | 181 imports and configured paths match the files exactly; no Windows line endings |
| Logs at the most detailed level | The database password and a token placed in a query string did not appear |
| Pages looked at in a browser | Screenshots at 1440 and 360 of the ready, checking, unreachable and not-found states; development mode opened in Chromium with a clean console |
| Links and file paths in the documentation | All resolve |

### Checks that did not run

| Check | Why | What it means |
|---|---|---|
| The CI workflow on GitHub | Nothing has been committed or pushed; that needs the owner's request | Linux-only problems would show on the first run: `npm ci` on Linux, the browser install on Ubuntu, the database service container. The steps themselves pass locally |
| Screenshots at 768 and 1024 | The browser tests cover the two ends of the range | The plan asks for all four widths from Phase 2, when there are layouts that change between them |
| Screen reader pass; 200% zoom | Manual checks, planned for the UI phases | axe and the keyboard walk are automated; they do not replace these |
| Firefox and Safari | Only Chromium is installed for the tests | Add in Phase 12 or earlier if wanted |
| Install on macOS | No Mac available | The one macOS-only package has an explicit decision in the script policy, untested |
| `npm run db:reset` | It deletes data | Documented, not exercised |
| Load, backup and restore | Phases 12 and 13 | |

### Gate result

| Gate item | Result | Evidence |
|---|---|---|
| Clean setup installs and builds | Pass | Clean-folder run above |
| API health works | Pass | `test/health.int-spec.ts`; browser tests reach it through the web origin |
| Database connects | Pass | Readiness reports `database: up`; 55 integration tests use it |
| Initial migrations apply | Pass | Applied to an empty database from nothing |
| Frontend renders | Pass | HTML arrives from the server with live data; 36 browser tests; screenshots at two sizes |
| Checks run | Pass | `npm run check` and `npm run test:e2e` |
| No hardcoded secrets | Pass | Credential search above. `.env` is ignored by Git |
| No production provider required | Pass | The only service is PostgreSQL in local Docker. No account with any outside provider is needed or used |

Phase 1 gate: **passed**. The one open item is the first real CI run, which cannot happen until the owner asks for a commit and push.

### Mocked, sandbox-only or provisional

- There is no payment, mail, SMS, file storage or hosting provider in the code, so nothing is mocked yet.
- The "System status" page is temporary. Phase 2 replaces it with the home page.
- "Fixwell Supply" is a placeholder name and every page carries a "Demo" label. Search engines are told not to index.
- The worker runs but has nothing to deliver: no event types exist until Phase 3.
- There is no seed data. `npm run db:seed` says so.
- System fonts render until the chosen fonts are self-hosted in Phase 2.
- The rate limit (300 requests a minute per address) is a starting value, not a measured one.

### Differences from the plan

| Plan | What happened | Recorded in |
|---|---|---|
| Mail catcher in Phase 1 | Moved to Phase 3; nothing sends mail before then | [PROJECT_PLAN.md](PROJECT_PLAN.md) section 9 |
| Browser tests join CI in Phase 2 | They are in CI from Phase 1, since there was already a page to test | PROJECT_PLAN section 10 |
| `@nestjs/cli` and `@vitejs/plugin-react` pinned | Not installed; not needed. `react-hook-form` and `argon2` wait for Phase 3 | [ADR 0012](adr/0012-dependencies-as-installed.md) |
| Server rendering "to be confirmed" | Confirmed. The web server, single origin and content policy are now decided | [ADR 0011](adr/0011-web-server-single-origin.md) |
| Error `type` as a URL per error | `about:blank`, with `code` as the stable value | [API_CONTRACT.md](API_CONTRACT.md) |
| Not in the Phase 1 list | Added because they are cheapest to build first: security headers, Content Security Policy, baseline rate limit, install-script allow-list | ADR 0011, ADR 0012 |

### Files

Nothing has been committed. One file that existed before was changed: `README.md` (it held only a title; it now has setup instructions). Everything else is new.

| Area | Files |
|---|---|
| `apps/api` | 60: source, Prisma schema and migration, tests |
| `apps/web` | 30: pages, components, web server, tests |
| `packages/contracts` | 10 |
| `e2e`, `playwright.config.ts` | 2 |
| Root configuration | `package.json`, `package-lock.json`, `docker-compose.yml`, `eslint.config.mjs`, TypeScript, Prettier, editor, Git and npm settings, `.env.example`, and `scripts/clean.mjs` (empties the API build folder before a build) |
| `.github/workflows/ci.yml` | 1 |
| `docs` | New: `DEVELOPMENT.md`, ADR 0011, ADR 0012. Updated: this file, the plan, traceability, data model, API contract, UI specification, ADR index and the status lines of ADRs 0001, 0002, 0003 and 0007 |
| `AGENTS.md`, `README.md` | Commands and conventions added |

### Changes outside the repository

Made on this machine during Phase 1, so the owner knows what is there:

- Docker Desktop was started. Two containers (`hardware-commerce-db-1`, `hardware-commerce-db-test-1`), one volume and one network exist and are still running. `npm run db:down` stops them; the development data stays in the volume.
- Playwright's Chromium (revision 1260) was downloaded to the user profile's `ms-playwright` folder. It takes about 1 GB on disk: 688 MB for the full browser and 324 MB for the headless one the tests use. Older browser revisions that were already in that folder were not touched.
- During the very first `npm install`, before the install-script policy existed, a third-party usage-analytics script (`@scarf/scarf`, brought in by the API reference viewer) ran once. It is blocked now.

## Phase 0

Kept as the record of that phase.

### Scope

Read the four planning documents, inspect the repository and local tools, and establish the implementation baseline. Documentation only; no application code.

### Checklist

- [x] Read BRD, SRS, sitemap and architecture documents; text copies stored in `docs/source`.
- [x] Inspected repository: one commit containing only `README.md`; no existing instructions file.
- [x] Resolved the Next.js to React + Vite override (ADR 0002).
- [x] Classified FR-01 to FR-23 and NFR-01 to NFR-06 as P0, P1 or F.
- [x] Route and component inventory.
- [x] Actor and role matrix.
- [x] Open business decisions with working defaults (D1 to D13).
- [x] Document conflicts and resolutions (C1 to C18).
- [x] Preliminary data model and API contract.
- [x] Ten architecture decision records.
- [x] Provisional design tokens and accessibility checks.
- [x] Ordered backlog, build and test plan, marketplace migration boundaries.

### Files created

| File | Purpose |
|---|---|
| `AGENTS.md` | Repository working rules for every later phase |
| `docs/PROJECT_PLAN.md` | Scope, conflicts, roles, security, decisions, backlog, test plan |
| `docs/REQUIREMENTS_TRACEABILITY.md` | Requirement matrix |
| `docs/PROJECT_STATUS.md` | This file |
| `docs/UI_UX_SPEC.md` | Tokens, components, routes, states, accessibility |
| `docs/DATA_MODEL.md` | Preliminary entities, constraints, state models |
| `docs/API_CONTRACT.md` | Conventions, error format, endpoints |
| `docs/adr/` | Ten architecture decisions (0001 to 0010) and an index |
| `docs/source/` | Text extracted from the four .docx files |

### Checks that ran

| Check | Result |
|---|---|
| Latest versions, Node engine ranges and peer ranges read from the npm registry for the core stack | Done. Two `latest` tags rejected: TypeScript 7.1.2 and Prisma 8.0.0-rc.45 (ADR 0003) |
| WCAG contrast computed for 20 token pairs | All pairs intended for text meet 4.5:1; control borders and focus ring meet 3:1. White on amber measured 2.15 and is disallowed |
| Every FR and NFR ID present in the traceability matrix | 23 of 23 and 6 of 6 |
| Relative links between the documents resolve | All resolve |
| Scan of new files for credentials | None found |

### Gate result

| Gate item | Result |
|---|---|
| Scope explicit | Pass: PROJECT_PLAN sections 1 and 5 |
| Routes explicit | Pass: UI_UX_SPEC section 4 |
| Priorities explicit | Pass: REQUIREMENTS_TRACEABILITY |
| Security responsibilities explicit | Pass: PROJECT_PLAN section 7, ADR 0004 |
| Assumptions explicit | Pass: PROJECT_PLAN sections 3 and 8 |
| No production credentials | Pass |
| No unsupported promises | Pass: all prices, stock, delivery and tax marked demo or disabled |

Phase 0 gate: **passed**, subject to owner review of the proposed decisions.
