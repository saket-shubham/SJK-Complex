# Repository instructions

This repository is built phase by phase. Read this file, then [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md), before changing anything.

## Where things are

- [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md): scope, conflicts and resolutions, roles, backlog, test plan.
- [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md): every FR and NFR with phase, routes, tests and status.
- [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md): current phase, gate results, known issues, run commands.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): setup, commands, settings, layout, how to change the database or add a dependency.
- [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md): tokens, components, route inventory, accessibility checks.
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md), [docs/API_CONTRACT.md](docs/API_CONTRACT.md): preliminary model and API.
- [docs/adr/](docs/adr/README.md): architecture decisions.
- [docs/source/](docs/source/): text copies of the BRD, SRS, sitemap and architecture documents.

## Working rules

1. Work on one phase at a time. Stop at the phase gate and wait for an explicit request to start the next phase.
2. A failed gate is a blocker. Do not mark a phase complete around it.
3. Inspect the existing code, migrations and tests before editing. Do not replace working modules wholesale.
4. Never report a check as passed unless it ran in this session.
5. After each phase, update PROJECT_STATUS.md and REQUIREMENTS_TRACEABILITY.md.
6. Record any change to an architecture decision as a new ADR.
7. Commit or push only when the owner asks.

## Commands

Details are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). The ones every change needs:

- `npm run db:up`: start the development and test databases (Docker Desktop must be running).
- `npm run dev`: run the web server, API and worker with reload.
- `npm run check`: format check, generated-assets check, lint, typecheck, unit and integration tests, production build.
- `npm run test:e2e`: browser tests against the production build, at desktop and phone size, with the layout and accessibility pass at all four widths of the UI specification.

Both `check` and `test:e2e` must pass before a phase gate is reported as passed.

## Conventions set in Phase 1

Most of these are enforced by a test or by lint, so a violation fails `npm run check`.

- API code goes in `apps/api/src/platform` (shared) or `apps/api/src/modules/<name>` (one domain each, public surface in `index.ts`).
- Request and response shapes are Zod schemas in `packages/contracts`. The same schema validates the request, documents the endpoint and types the web app.
- Errors are `application/problem+json` with a stable `code`. New codes are added in `packages/contracts/src/problem.ts`.
- Settings are read only through `AppConfig` (API) or the web server's config. A new setting goes into the schema file and `.env.example`.
- A side effect that must follow a database change (mail, notifications) goes through the outbox, in the same transaction as the change. Handlers must be safe to run twice.
- Page code has no `style` attributes, no raw HTML injection and no `process`. The Content Security Policy blocks the first two in production.
- `apps/web/server` and `apps/web/server.ts` are run by Node as TypeScript: erasable syntax only, imports with the `.ts` extension.
- Tests use `TEST_DATABASE_URL` only, and its database name must end in `_test`.
- Logs never contain headers, cookies, query strings or bodies. Log identifiers, not personal data.
- A dependency with an install script needs a decision in `allowScripts` ([ADR 0012](docs/adr/0012-dependencies-as-installed.md)).

## Conventions set in Phase 2

What was built, and why, is in [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 10. Most of these are enforced by a test.

- `apps/web/app/site/route-table.ts` is the one list of what the site answers: pages that are built, and planned pages with the phase that builds each. A new address goes into `apps/web/app/routes.ts` and into that table. When a planned page is built, take it out of `PLANNED_ROUTES`, add it to `BUILT_PATHS` and give it a route file of its own.
- A planned page is the `PlannedPage` component and nothing more: no form, field or button. Nothing that is not built may look as if it works.
- Every link in `apps/web/app/site/navigation.ts` leads to an address the router answers.
- A loader reads the API through `apiGet` (or the functions in `apps/web/app/lib/catalogue.server.ts`), which returns an `ApiResult` and never throws. When content that a page needs is unavailable, the page answers 503 and shows `ErrorState` where that content would be; the header and footer stay.
- Text taken from the address (a category or product slug) is checked against its schema before it goes into an API request; the functions in `catalogue.server.ts` do this and answer "not found" without asking. A mistyped address is a 404, never an error in the log.
- Every page builds its `meta` with `pageMeta`. Only a public page with real content passes `indexable: true`; demo products, search results, drafts and planned pages do not. Nothing is indexed unless `SEARCH_INDEXING` is on as well ([ADR 0015](docs/adr/0015-search-engine-visibility.md)).
- Colours, type sizes, radii and shadows are the tokens in `apps/web/app/app.css`. A control is at least 44 px in both directions. A new component gets a working example on `/design-system`.
- `EmptyState` and `ErrorState` take the heading level that fits where they stand (`heading="h3"` inside a section that has an `h2`).
- Fonts are served by the site itself from the pinned `@fontsource` and `@fontsource-variable` packages; icons and drawings are original SVG in this repository. Nothing is loaded from another site ([ADR 0013](docs/adr/0013-fonts-icons-and-drawings.md)). After changing a font package, the brand name or the share drawing, run `npm run assets` and commit what it writes.
- A sample product and its price carry the "Demo" label wherever they appear. A product card or page shows only what the API sent.
- The catalogue is in the database since Phase 4 (see below). The public response shapes in `packages/contracts/src/catalogue.ts` survived that move; fields are only ever added to them.
- Browser tests open pages with `openPage` from `e2e/support.ts` and import other `e2e` files with the `.js` extension. A new kind of page gets a line in `PAGES` in `e2e/layout.spec.ts`, which checks it at 360, 768, 1024 and 1440 px.

## Conventions set in Phase 3

What was built, and why, is in [ADR 0016](docs/adr/0016-authentication-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 11. Most of these are enforced by a test.

- Every API route says who may call it with `@Public()`, `@RequireUser()` or `@RequireStaff(...roles)`. A route that says nothing is refused, and `apps/api/test/access.int-spec.ts` fails. A handler never checks roles itself.
- A record that belongs to an account is always read and changed with the owner's id in the query. Another account's record is a 404, the same as one that does not exist.
- A privileged change (roles, a business decision, a reset of two-step sign-in) takes a reason and writes an audit event with `AuditService.record` in the same transaction. New action names go into `packages/contracts/src/audit.ts`. The audit log is never updated or deleted, and its data never holds a password, token or code.
- Mail is sent by an outbox handler through `MailService`, never from a request. Locally it goes to the mail catcher at <http://127.0.0.1:8025>.
- Passwords, tokens, sealed values and sign-in codes use the functions in `apps/api/src/platform/security`. Keys are derived from `APP_SECRET`; a new use gets its own label.
- An endpoint a stranger could use to guess (sign-in, codes, emailed links) carries `@AuthRateLimited()` and gives one answer whether or not the account exists.
- `seller` stays a reserved role: no screen, route or seed may grant it, and the database refuses it.
- Every loader and action of an account page begins with `requireUser`, and of a staff page with `requireStaff(...roles)`; the page sits inside `account-layout` or `admin-layout`. A new private address goes into the lists in `e2e/access.spec.ts`.
- A page changes data only from an `action`, through `apiSend`, from a form built with `ValidatedForm` or `ActionButton` (both carry the token). Nothing is changed by a link or a `GET`.
- A form's fields are a Zod schema in `apps/web/app/lib/form-schemas.ts`, built from the schemas in `packages/contracts`; the same schema runs in the browser and in the action (`checkForm`).
- An address to return to after signing in goes through `safeNext`. Nothing else may redirect to text taken from a request.
- A page that is never indexed (sign-in, account, staff) passes no `path` to `pageMeta`, so it gets no canonical link.
- A route's component may not import a value from a `*.server` module; the production build fails. Shared constants live in `apps/web/app/site`.
- Demo accounts exist only where `DEMO_USER_PASSWORD` is set, which staging and production refuse. A browser test that changes data registers its own account with the helpers in `e2e/accounts.ts`; it never changes a demo account's own details.

## Conventions set in Phase 4

What was built, and why, is in [ADR 0017](docs/adr/0017-catalogue-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 12. Most of these are enforced by a test.

- What the public may see is one condition, `PUBLIC_PRODUCT` in `apps/api/src/modules/catalogue/catalogue.rows.ts`: published, in a category that is shown and not restricted (and whose parent is too), with a size on sale. Every public query uses it. Never write a second version of it.
- Product, variant and offer are separate tables. A price lives on an offer, which has a `seller_id`; there is one seller, the store, and nothing may create another.
- A product's slug never changes after it is created. A product code can change only while the product has never been published, and a product that has been published is never deleted.
- A change to a published product runs the publication check again and is refused if it would leave the product incomplete. New rules for "complete" go into `publication.ts`, which both publishing and editing use.
- Adding a category, hiding one and marking one restricted are `@RequireStaff('admin')` with a reason. A new category starts hidden.
- Specification values are checked and put into their stored form by `checkAttributeValues`. A page offers a category's specifications as fields named `attr_<code>` (`apps/web/app/lib/attribute-fields.ts`); it does not check them itself.
- Prices for verified businesses (`audience: 'business'`) are stored but sent to nobody until Phase 9. Do not add them to a public shape.
- A picture's kind is read from its bytes (`image-probe.ts`), it is stored under a name the server makes up, and it is public only once approved. Files are written only through `MediaStorage`; the folder is `MEDIA_DIR`. SVG is never accepted.
- An import creates drafts only, in one transaction, and never changes an existing product. A new column goes into `IMPORT_COLUMNS` in `packages/contracts/src/catalogue-admin.ts`.
- A catalogue change writes an audit event in the same transaction; the action names are the `catalogue.*` entries of `packages/contracts/src/audit.ts`.
- Only the two upload routes listed in `apps/api/src/configure-app.ts` take a body above 100 kB. On the web side `readForm` refuses a form above 256 KiB unless the page passes `maxBytes`; a page that takes a file passes the limit of that file.
- A form with a file is `ValidatedForm upload` with `FileInput` and `kit.file(name)`; its schema uses `chosenFile`, and the action reads the file with `form.file(name)`.
- A staff page that edits a record keys the form component by what is stored (see `admin-product.tsx`), so the fields show the saved values after each save.
- Catalogue tests never assume they are alone in the test database: they make their own category, products and codes, and hide what they made. A browser test that publishes a product marks it as sample data, gives it a `DEMO-` code and takes it out of the store when it ends, because the storefront tests run beside it.
- A page that shows a sample product's code says "Demo product" or "demo price" in words, in the back office as well; the link crawl in `e2e/links.spec.ts` checks every page it reaches. The crawl keeps to list pages: a new page of one record goes into its `isRecordPage`.
- The tests of `e2e/catalogue.spec.ts` run one after another, not side by side: they are long, and four at once starve the tests beside them.
- Stop `npm run dev` before `npm run build`, `npm run check` or `npm run test:e2e`: the build empties the folder its API and worker watch.
- Demo products are in `apps/api/src/modules/catalogue/demo-catalogue.ts`, the launch categories and their specifications in `launch-catalogue.ts`. Seeding never overwrites what is already there.

## Conventions set in Phase 5

What was built, and why, is in [ADR 0018](docs/adr/0018-discovery-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 13. Most of these are enforced by a test.

- Search finds candidates; it never decides what is public. `SearchProvider` answers with product ids, and the catalogue service reads them through `PUBLIC_PRODUCT`. A new way to find products (a suggestion, a recommendation, a filter) does the same.
- `product_search` is written only by the database trigger function `product_search_refresh`. Text that should be searchable goes into that function, in a new migration; application code never writes the table.
- Text is put into its searchable form the same way on both sides: `search_normalise` in the database and `searchWords` in `search-terms.ts`. Change one and the other in the same commit.
- A list's filters come from the category's specifications marked `isFilterable`. No code names a category or a specification; a new filter is a tick in the back office, not a change to a page.
- Filtering, counting and ordering of a list are the pure functions of `apps/api/src/modules/catalogue/listing.ts`. The price a list filters and sorts by is the card's price.
- Every choice a visitor makes on a list or a product page is in the address, is read on the server (`readListingState` in `apps/web/app/lib/listing.ts`), and is dropped silently when it makes no sense. A list control is a GET form or a link from `components/catalogue/listing-controls.tsx`, and works without scripts.
- A price, a pack or a code shown for a chosen size is drawn by the server from what the API sent for that size. Nothing about a size is worked out in the browser.
- A size is on sale, shown as unavailable, or not on sale. An unavailable size has no price in any public answer and counts for no filter. A product page lists every specification its category asks for, and says "Not specified" for one without a value.
- The store states only what it knows: no stock figure, no delivery time, no "popular" or "recommended", and since Phase 6 a delivery charge only where staff have set one. Related products follow the one stated rule (same category, most shared specification values first). `unfoundedClaimsIn` in `e2e/support.ts` checks the pages.
- The delivery check answers from `serviceable_pincodes` only. Sample PIN codes are seeded only where demo data is allowed and are labelled "Demo" in the answer.
- A page that is one of several arrangements of the same content (a filtered, sorted or later list) is not indexable and passes no `path`. A product page with a size, picture or PIN code chosen passes the product's own `path`.
- A browser-side request to the API goes to the site's own `/api` path (as the suggestions do), checks the shape of what comes back by hand, and fails silently into the plain control.
- A browser test waits for what a new list should show, not only for its address. Tests of lists use categories that no other browser test adds products to.

## Conventions set in Phase 6

What was built, and why, is in [ADR 0019](docs/adr/0019-stock-suppliers-and-delivery-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 14. Most of these are enforced by a test.

- Stock is held, released and committed only through `StockService` (`apps/api/src/modules/inventory/stock.service.ts`), inside the caller's transaction. No other code writes `reserved`. `on_hand` is written by `StockService` (a sale), by the staff service (a new record, an adjustment) and by the demo seeder (a new record), each with its movement.
- Available is `on_hand - reserved`. It is worked out where it is read and never stored.
- Every change to a stock record writes a `stock_movements` row in the same transaction. The table is append-only (the database refuses changes), and the movements of a record add up to its numbers; `StockService.reconcile` and the worker check it.
- A hold is closed once: releasing, committing and expiring select only `active` holds under a row lock. A new way to close one goes through the same `close`. The sweep never lets one stock record stop the others: when the database refuses a batch, `expireDue` goes record by record and reports the one it cannot close.
- The statements that hold stock are raw SQL with row locks taken in id order and a conditional update. Change them only together with the concurrency tests in `apps/api/test/inventory.int-spec.ts`.
- A stock adjustment takes a reason from `STOCK_ADJUSTMENT_REASONS` and a note, and writes an audit event. New reasons go into `packages/contracts/src/inventory.ts` and the database enum in one migration.
- The public is told `in_stock`, `out_of_stock` or `not_tracked` for a size, on the product page (and since Phase 7 on a line of the buyer's own cart), and never a number. "Low" is for staff. Out of stock does not take a product out of `PUBLIC_PRODUCT`.
- A supplier is an internal record: no account, no sign-in, no public page, and never the word "seller". Its contact details are personal data: never in a log or an audit event. Only an approved supplier takes a new item; approving and suspending are `@RequireStaff('admin')` with a reason.
- A supplier's cost and lead time are in no public shape. The lead time is not a delivery time.
- The delivery answer comes only from `serviceable_pincodes`, `delivery_methods` and `delivery_rates`. A method is offered only when it is active and has a rate for the PIN code's area. No method means "not known", never "free", and no page or answer states a delivery time.
- A warehouse, a delivery method and a PIN code are switched off, never deleted. Only a supplied item and a rate are removed outright.
- An audit event that names a product code spreads `demoMark(isDemo)` into its data, so that the audit log can say "Demo product" beside the code.
- Money in a staff form is typed in rupees and weight in kilograms; the schema in `form-schemas.ts` turns them into paise and grams. A hidden field that a form sends beside its visible ones is not part of the schema the browser checks (`supplierItemTermsFormSchema`); the action checks the full one.
- Stock, supplier and delivery tests make their own warehouse, products, supplier, PIN codes (outside the sample range) and methods, and switch off what they made. They read the sample records and never change them.
- `unfoundedClaimsIn` allows "in stock" and "out of stock" only where the caller passes `stockStated`, which is for product pages and, since Phase 7, a cart that holds a line the store cannot supply. A number of packs, a delivery time and "free delivery" are refused everywhere.

## Conventions set in Phase 7

What was built, and why, is in [ADR 0020](docs/adr/0020-cart-checkout-and-orders-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 15. Most of these are enforced by a test.

- A cart stores an offer and a number of packs. No price or total is stored to be charged: every read prices the cart again (`cart.pricing.ts`, pure). `seen_price_minor` exists only to say that a price has changed.
- No request names an amount. `POST /cart/items` takes a product code and a quantity; `PUT /checkout` takes the buyer's own address ids and a method code; `POST /orders` takes the `pricingHash`, the acceptance of the terms and an `Idempotency-Key`. Do not add a field that carries a price, a total or a status.
- What can be put in a cart is decided with the catalogue's own conditions (`PUBLIC_PRODUCT`, `ON_SALE_VARIANT`, `SELLING_OFFER`), sale mode `buy`, the size's minimum and step, and `holdableOf` for stock. A size with no stock record cannot be ordered (decision D24).
- Only prices for every buyer (`audience: 'all'`) are read by the cart and the checkout. Business prices stay unsent until Phase 9.
- A cart is found by its owner: the account, or the token in the cart cookie, of which only the SHA-256 is stored. A line is read and changed with the cart's id in the query; another cart's line is a 404. Every change locks the cart's row first.
- A cart is never emptied or corrected behind the buyer's back. A line that can no longer be ordered stays and carries an `issue`; a refusal says why in words, and never how many packs there are.
- `pricingHash` covers everything an order copies and charges. Something new that an order records or charges for goes into the hash (`checkout.pricing.ts`) in the same change.
- `POST /orders` is one transaction: the idempotency row, the checkout worked out again with the cart locked, the comparison with the hash, the order and its lines, and `StockService.reserve`. A refusal (`CHECKOUT_CHANGED`, `CHECKOUT_NOT_READY`, `ORDER_OPEN`, `INSUFFICIENT_STOCK`) leaves nothing behind.
- An order keeps what it was placed with: the database refuses a change to anything but its status and closing time, a step back in status, and deletion. `order_items` and `order_status_history` are append-only. Never read a product, a price or an address-book row to show an order: show the order's own copies.
- An order is closed once, by a conditional update (`WHERE status = 'pending_payment'`), with its history row and the release of its hold in the same transaction. Since Phase 8 every step of an order is a method of `OrderTransitions` (see below).
- An order waits for payment, is cancelled or lapses; Phase 8 added the states of an order that was paid for. No page says "paid" unless the server said so, and no address or parameter changes what an order page says.
- The delivery charge of a cart comes from `DeliveryService.quoteBasket`, which follows the Phase 6 rules for a whole basket: no method means "not known", an unmeasured item means "cannot tell", and nothing is "free" or timed.
- The cart, checkout and order pages show the amounts the API sent; `components/checkout/order-parts.tsx` adds and multiplies nothing. `/checkout` and `/checkout/order/:id` begin with `requireUser` although they sit in the store's frame.
- A form that places or changes an order carries the key and the hash as hidden fields made by the loader. After a refusal the page is read again (`rereadWhenRefused` as the route's `shouldRevalidate`) and the buyer's tick is cleared, so agreeing to a changed order is something the buyer does.
- Signing in calls `mergeCartAfterSignIn`, which never fails the sign-in. A new way to sign in calls it too.
- Cart and checkout tests make their own shop: `makeSellable`, `makeArea` and `retireCheckoutFixtures` in `apps/api/test/setup/checkout.ts`, `openShop` and `closeShop` in `e2e/shop.ts` (product, stock, warehouse, PIN code outside the sample range, method), closed when the test ends. A browser test may put a sample product in a cart; it never places an order for one. An order cannot be deleted, so a test cancels what it places.
- The browser tests' API runs with a payment window of 90 seconds (`playwright.config.ts`), so that a test can watch an order lapse.

## Conventions set in Phase 8

What was built, and why, is in [ADR 0021](docs/adr/0021-payments-and-order-lifecycle-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 16. Most of these are enforced by a test.

- An order is marked paid only by `OrderTransitions.captured`, which runs only from a provider's message whose signature was verified (`PaymentsService.receive`). No request of a buyer or of staff, no page and no address says that an order was paid. Do not add one.
- Payments go through the `PaymentProvider` interface. The only implementation is the simulator, which moves no money; `PAYMENT_PROVIDER` is `simulator` or `none`, and production refuses `simulator`. A real provider is a new adapter, its secret a new setting, and needs the owner's approval first.
- The simulator's page marks nothing as paid: it puts a job in the outbox, and the worker posts a signed message to the store's own webhook. A new simulated outcome goes into `SIMULATOR_OUTCOMES` and is delivered the same way.
- The webhook route is the one route that reads the raw body (`webhookBodyReader` in `configure-app.ts`). The signature is checked before the body is parsed, and a message that fails the check stores nothing.
- A provider's message is filed in `provider_events` with `INSERT … ON CONFLICT DO NOTHING` inside the transaction that acts on it. Never act on a message outside that transaction.
- Lock the order's row before the payment attempt's row, everywhere.
- A payment that was received and cannot be used (another amount, a closed order, an order already paid for) gets a review reason and waits for staff. It never confirms an order, never reopens one and is never refunded by itself.
- Every step of an order (`closeUnpaid`, `captured`, `cancelPaid`, `startPacking`, `ship`, `deliver`) is a method of `OrderTransitions`: a conditional update with its history row in the same transaction. The database refuses a step that is not in the list. A new step goes into the trigger, the contract (`ORDER_STATUSES`) and `OrderTransitions` together.
- Order, payment attempt, refund, shipment and return each have their own states. Do not fold one into another.
- Stock is secured when an order is paid for (`StockService.secure`, all of the order's holds or none), committed when it is handed to the carrier, and released when it is cancelled. Returned goods are put back by a stock adjustment, by a person.
- No request names an amount to refund. `refunded_minor` is raised by the conditional update in `PaymentsService`, and the table's CHECK keeps it within what was received. A refund is sent to the provider by the worker and is `processed` only when the provider says so.
- Nothing about a card, a bank account or a UPI id is stored, logged or asked for. Only the provider's references and amounts are kept.
- The order summary is the `order_documents` row written when the order was confirmed, shown with the order's own copies. It is "not a tax invoice" and states no tax, tax number or legal name until decision D6 is taken.
- A message to a buyer is sent by an outbox handler through `OrderMailer.sendOnce`, which records it in `notifications` by the event's id, so that a handler that runs twice sends one email.
- A return names lines and packs of a delivered order, never an amount. The bound (no more packs than were ordered, across the returns that were not rejected) is checked under the order's row lock and again by the database.
- Who may read and change orders is `ORDER_READ_ROLES`, `ORDER_WRITE_ROLES` and `RETURN_DECIDE_ROLES` of `packages/contracts/src/orders-admin.ts`, used by the API and by the pages. A staff step takes a reason where it undoes something (cancel, refund, reject) and writes an audit event with references and amounts only.
- A page that mentions a simulated payment shows `SimulatorNote`. A page of an order that money came in for never says "nothing was charged" (`moneyWasReceived` in `apps/web/app/lib/orders.ts`).
- The web server sends a buyer to pay only to an address that `isSimulatorPaymentPath` accepts, and comes back only to the address `checkedPaymentReturn` builds.
- Payment tests post provider messages with `postWebhook` of `apps/api/test/setup/payments.ts`; browser tests pay with the simulator's page, or with `simulatePayment` and `payFor` of `e2e/shop.ts`. A browser test cancels an order it paid for, unless it sent it: an order that was sent stays.
- The browser tests' API reports a "late" payment after 20 seconds (`PAYMENT_SIMULATOR_LATE_SECONDS` in `playwright.config.ts`). A test that closes an order before the report arrives must do so well inside that time.

## Conventions set in Phase 9

What was built, and why, is in [ADR 0022](docs/adr/0022-business-purchasing-and-quotations-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 17. Most of these are enforced by a test.

- A quotation request, a draft and an acceptance never name a total. Only a staff draft names the price of one pack; `quote.pricing.ts` (pure) works out the rest.
- A published revision never changes; a correction is a new revision. A buyer is never sent a draft.
- Only the revision in force is accepted, by its number and its hash, with an `Idempotency-Key`, after `revisionProblem` has checked the stored figures against today's offers and stock. Something new that a revision states goes into `revisionHashOf` in the same change.
- An accepted quotation becomes an order, or waits for staff ("assisted review"), and the buyer is told which before agreeing (`expectedOutcome`). An order from a quotation is written by `OrderWriter.write`, the same code `place` uses, and keeps the quotation number, the revision and the buyer's purchase-order reference.
- Every change to a quotation locks its row first. Orders reach quotations only through `OrderHooks` (an order that closes unpaid reopens its quotation).
- Who a cart is priced for is read through `BusinessService.buyerStanding` on every read and never stored. A member of a verified business buys for that business.
- Business prices go only into `businessPricesSchema` and into a business buyer's own cart, checkout and order. They are in no public shape and in no list.
- The terms on a quotation come only from `quote.terms.ts`. Until the owner approves a text (decision D30) they are shown as a draft that is not yet approved.
- Who reads and writes quotations is `QUOTE_READ_ROLES` and `QUOTE_WRITE_ROLES` of `packages/contracts/src/quotes-admin.ts`, used by the API and by the pages.
- No credit, no payment terms, no financing: a quotation ends in an order that is paid for like any other.
- Quotation tests make their own business, product and business price with the helpers of `apps/api/test/setup/quotes.ts` (API) and `e2e/quotes.ts` (browser). An order made from a quotation is cancelled by the test that made it.

## Conventions set in Phase 10

What was built, and why, is in [ADR 0023](docs/adr/0023-back-office-and-dispatch-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 18. Most of these are enforced by a test.

- A new staff route goes into `STAFF_ROUTE_ROLES` (`packages/contracts/src/staff-routes.ts`) in the same change; `apps/api/test/staff-routes.int-spec.ts` fails otherwise and names the route. The staff menu is built from the same lists (`staffNavFor`).
- A dashboard figure is counted when it is asked for, with the condition of the list it links to, and gets a line in that test's `LIST_OF` and `COUNT_OF`. Nothing on the dashboard is stored, estimated or drawn as a chart. Sample records are counted and labelled as demo.
- A report is one route with its own roles. A cell is made only by `apps/api/src/modules/backoffice/csv.ts`, which disarms a text that a spreadsheet would run as a formula; every file ends with the `demo` column and writes a `report.exported` audit event. A report longer than `EXPORT_MAX_ROWS` is refused whole, never cut.
- Support notes are append-only and appear in no shape a buyer receives. A note may hold what a customer told staff: it is personal data and never goes into a log or an audit event.
- Suspending and reinstating an account take a reason, end the account's sessions and write an audit event. A staff account is not suspended from the customers page.
- A carrier is a `CarrierProvider` adapter (`apps/api/src/modules/shipping`). `CARRIER_PROVIDER` is `manual` or `simulator`; production refuses the simulator, which sends nothing anywhere. A real carrier is a new adapter and needs the owner's approval first.
- A tracking event is a row of the append-only `shipment_events`. A shipment with a reported problem is in the state `exception` and is resolved through `ShipmentTracking`; an order is `delivered` only through `OrderTransitions.deliver`, and a sent order is cancelled and refunded only through `cancelUndelivered`, while its shipment is under review.
- Tracking words come from `TRACKING_EVENT_LABELS`. No page states or implies a time to come: no delivery date, no estimate, no "late".
- A staff list takes its search, filter and page from the address, on the server, and works without scripts. A page of a list shows at most what its schema allows.
- The browser tests' API books parcels with the carrier simulator. A test of typing a carrier and recording its reports by hand goes into `e2e/manual-carrier.spec.ts`, which runs against a second API with `CARRIER_PROVIDER=manual` (`playwright.config.ts`). The API's own tests run with `manual`.

## Conventions set in Phase 11

What was built, and why, is in [ADR 0024](docs/adr/0024-saved-lists-brands-collections-and-search-as-built.md), [docs/PERFORMANCE.md](docs/PERFORMANCE.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 19. Most of these are enforced by a test.

- A wish list and a purchase list store a product, a size and a number of packs, never a price. What they show is today's, read through `PUBLIC_PRODUCT`.
- Reordering and "add the list to the cart" only call `CartService.add`, line by line, and say which lines were refused and why. Nothing is ordered, held or charged by them.
- Brand pages, collections, the comparison and the wish list read products through `PUBLIC_PRODUCT`. A brand's slug never changes (the database refuses it).
- A collection is a list a member of staff made. It is shown or hidden only by an administrator, with a reason; a new one starts hidden, and none is deleted. It never says "recommended", "popular" or "best".
- The comparison shows the specification values the API sent, at most `COMPARE_MAX_PRODUCTS` products, with the choice in the address. It is never indexable.
- The limits (wish list, lists, lines, collection, comparison) are constants of `packages/contracts/src/saved.ts` and `browse.ts`; a page says the limit in words when it refuses.
- The order of search results is changed only in `PostgresSearchProvider.candidates` and `product_search_refresh`, with `search_compact` and `compactCode` kept in step, and checked with `apps/api/test/search-relevance.int-spec.ts`. A migration that redefines `product_search_refresh` keeps the columns `codes_compact` and `name_document`.
- Whether a page is indexed is decided by `isIndexed` in `apps/web/app/lib/seo.ts`, and the sitemap lists exactly those pages (`browsePaths`). Structured data states only what the page shows about a published product.
- How long a browser may keep a file is decided in `apps/web/server/static-files.ts`: a year for a file with a hash in its name, an hour for the others, nothing for a missing one. Pages are never cached.
- Measure before changing anything for speed: `scripts/qa/measure-pages.mjs` on the production build, with the figures written into `docs/PERFORMANCE.md`.
- Image search and any AI feature stay switched off until the owner approves them.

## Conventions set in Phases 12 to 14

What was done, and what stays open, is in [docs/qa/SECURITY_REVIEW.md](docs/qa/SECURITY_REVIEW.md), [docs/ops/README.md](docs/ops/README.md) and [ADR 0025](docs/adr/0025-marketplace-and-mobile-readiness-review.md).

- Before the browser suite is run for a gate, empty the test database: `docker restart hardware-commerce-db-test-1` (it keeps nothing). Some tests do not hold on a database that several full runs have filled (known issue 117 of PROJECT_STATUS.md).
- Something a browser test makes for itself in the store (a product, a brand, a collection) is named "Zzq …", so that its address begins `zzq-`. The link crawl leaves those addresses alone, because the test that made them may take them away meanwhile.
- A test that counts sample records finds them by their own addresses or ids, never by counting everything that looks like a sample: the test database is shared.
- The scripts of `scripts/qa` (probe, inventories, load, page measurements) run against the production build with `scripts/qa/serve.mjs`, on a database of their own whose name ends in `_test`. Figures go into the documents with the build and the day they were measured on.
- The scripts of `scripts/ops` and the files of `deploy` are for a production-like stack on a development machine. `stack.mjs` refuses `APP_ENV=production`. Nothing here deploys anywhere; a real server needs the owner's approval first.
- Phase 14 is a review. ADR 0025 is a proposal: nothing of a marketplace or a mobile app is built without a new request.

## Conventions set in Phase 15

What was built, and why, is in [ADR 0026](docs/adr/0026-landing-page-cabinet-story-as-built.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 20.

- The cabinet story is in `apps/web/app/components/landing`. A style that a script sets goes through `style-writer.ts`, one property at a time. Never `setAttribute('style', ...)`, `cssText`, `insertRule` or a `<style>` element; lint refuses them, and the browser alone would let `cssText` and `insertRule` through.
- `scene/scene.generated.css` and `scene/scene.generated.ts` are never edited. Change `scene-def.ts` or `pose.ts`, run `npm run assets` and commit what it writes. Files in `scene/` that the generator reads are run by Node: erasable syntax only, `.ts` in imports, no `~/`.
- `landing.css` asks about the window's size only with `WIDE_QUERY` and `SHORT_QUERY` of `scene/queries.ts`, to the letter.
- Every page in the store's frame is drawn in the peacock palette and the back office in the theme's own ([ADR 0030](docs/adr/0030-peacock-palette-for-the-store.md)); `paletteOf` in `apps/web/app/site/palette.ts` decides, no route does. The palette gives the tokens of `app.css` other values; it adds no classes to the markup. The home page alone pins the header's band, with `handle = { band: 'pinned' }`.
- On the home page the header's band (the wall and its board) stays on screen. `--kps-head` in `app.css` is its height and the only place that says it: a change to the band's height changes that value, and whatever is pinned or jumped to on that page counts it in.
- Which products and categories a chapter names is written in `apps/web/app/site/landing-story.ts` and nowhere else. Their names, packs and prices are what the API sent; a product it did not send is left out, and a sentence that depends on one (the pack of 50) is shown only while it is true.
- The page is complete without scripts, and with less motion it changes in steps. Motion that starts by itself ends within 5 seconds.
- `localStorage['kp-story']` forces how the story runs (`plain`, `steps`, `still`, `full`). A browser driven by a program gets `still`. Tests of chapters use the helpers of `e2e/story.ts`.
- Tailwind reads every source file for words that look like its classes. Keep bare words such as `resize` out of strings and comments of landing files.
- Keep what `/design-system` shows of the story short: that page is close to the time limit of its layout test.

## Conventions of the header

What was built, and why, is in [ADR 0029](docs/adr/0029-the-plywood-header.md) and [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md) section 21.

- The header is one plywood board on every store page (`store-header.tsx`, `shelf-*` in `app.css`). It has no category bar and no wide search box: the owner does not want the look of a marketplace. Do not bring them back.
- Its menus are `<details>` and its search opens with `:focus-within`, so both work without scripts. Keep it so.
- A browser test opens the categories with `openProducts` of `e2e/support.ts`.

## Conventions of the store's own catalogue

Why is in [ADR 0027](docs/adr/0027-store-catalogue-beside-the-samples.md).

- The store's own products are in `apps/api/src/modules/catalogue/store-catalogue.ts` and reach a database only through `npm run db:store-catalogue`, which takes the samples out of the store. Never run it on the test database: the tests stand on the samples.
- A size without a price the owner has set is `quote_only`. Never write or estimate a price, a standard, a warranty or a stock figure for a real product, and never copy another shop's text. Its pictures only as stand-ins, below.
- A place in `site/landing-story.ts` names the store's own product and then the sample one. Change both together.
- A sentence about samples ("names, codes and prices are made up") is shown only when a product on the page is one.
- A picture taken from another site is a stand-in ([ADR 0028](docs/adr/0028-stand-in-pictures.md)): licence `stand_in`, allowed only by the owner's decision of 26 December 2026 and only until the owner's own photographs. Never file one under another licence, never commit one or a script that fetches them, never edit a mark out of one.
- Whether stand-ins are taken, sent or served is `demoDataAllowed(config)`, through `publicMedia` in `catalogue.rows.ts`. Every public query of pictures uses it.
- A product's picture on a page is drawn by `ProductPicture`, which adds "Sample picture" to a stand-in; the words are in `apps/web/app/lib/pictures.ts`.
- `npm run site` runs the built site steadily, without reload. Use it when the owner looks at the site; use `npm run dev` to work on the code.

## Since Phase 11: no planned pages

Every address in the route table is a built page; `PLANNED_ROUTES` is empty. The mechanism stays (`routes/planned.tsx`, `PlannedPage`): an address that is announced before it is built goes into `PLANNED_ROUTES` with its phase and follows the Phase 2 rules.

## Hard rules for the product

- The store is called "KP", short for "Krishna Ply". Use "KP" wherever the site or a future app shows its name. The web app takes it from `apps/web/app/lib/site.ts`, emails from `SITE_NAME` and `MAIL_FROM`.
- Stack: React + Vite + React Router, NestJS, PostgreSQL with Prisma. No Next.js, no microservices.
- Dependencies are pinned exactly (ADR 0003). Check official documentation before adding or upgrading one.
- The server is the authority for price, stock, roles, order state and payment confirmation.
- Money is integer paise. Prices are per pack.
- No secrets in source control or in the web bundle. Only `.env.example` is committed.
- Demo prices, stock and images are labelled as demo. No invented reviews, ratings, sales numbers, delivery promises or certifications.
- Only approved, non-restricted, non-dangerous products may be seeded or published.
- Sandbox payments only. No live funds, production credentials or public deployment without owner approval.
- Single merchant. Do not expose seller registration, seller routes or settlement features.
