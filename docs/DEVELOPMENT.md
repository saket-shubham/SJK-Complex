# Development guide

How to set the project up, run it, test it and change it. Written after Phase 1 (18 December 2026) and brought up to date with each phase since, last on 23 December 2026. The commands below were run on Windows 11 with Node 26.14.0: all of them when the guide was first written, and in Phase 2 again the ones that phase added or changed and the ones every change needs. Two have never been run: `npm run db:reset`, which deletes data, and `npx playwright show-report`, which opens a browser window. The CI workflow runs the same checks on Ubuntu, but it has not run yet because nothing has been pushed.

## 1. What you need

| Tool | Version | Why |
|---|---|---|
| Node.js | 26.14.x (see `.nvmrc`) | Runs everything. The web server relies on Node running TypeScript directly, so older versions will not work |
| npm | 11 (comes with Node 26) | Workspaces, exact pins, install-script policy |
| Docker Desktop | Any recent version, running | PostgreSQL for development and for tests, and the local mail catcher |
| Git | Any recent version | |

No other global tools. No accounts with outside services are needed: there is no payment or hosting provider in the project yet, and email goes to a mail catcher on your own machine.

## 2. First-time setup

```bash
cp .env.example .env      # cmd.exe: copy .env.example .env
npm ci                    # installs exactly what the lockfile says
npm run db:up             # starts both databases and the mail catcher, and waits until they are healthy
npm run db:deploy         # creates the tables in the development database
npm run db:seed           # creates the launch categories, the demo accounts, businesses and products (see below)
npm run dev               # starts everything, with reload on change
```

Then open:

| Address | What |
|---|---|
| http://127.0.0.1:5173 | The storefront: home page, categories, demo products and search |
| http://127.0.0.1:5173/design-system | Every design token and component, with working examples |
| http://127.0.0.1:5173/login | Sign in. The demo accounts are listed below |
| http://127.0.0.1:8025 | The mail catcher: every email the application sends, such as the link that confirms a new account |
| http://127.0.0.1:5173/status | The "System status" page: whether the web server, the API and the database are up |
| http://127.0.0.1:5173/api/v1/health/ready | The API, reached through the web server as the browser reaches it |
| http://127.0.0.1:3000/api/v1/docs | The API reference, generated from the code |

`.env` holds local settings only and is never committed. The values in `.env.example` work as they are.

### Demo accounts

`npm run db:seed` creates nine accounts and two businesses for trying the site out. They exist only where `APP_ENV` is `local` or `test`; the settings check refuses `DEMO_USER_PASSWORD` in staging and production. Every name says "Demo", and the addresses end in `.example`, a domain that is reserved for examples and reaches nobody. All nine share the password in `DEMO_USER_PASSWORD` (`local-demo-password-1` in `.env.example`).

| Account | What it is |
|---|---|
| `demo.customer@shop.example` | A customer with a personal account |
| `demo.business@shop.example` | Owner of "Demo Fit-Out Contractors (demo)", a verified business: a business buyer |
| `demo.applicant@shop.example` | Owner of "Demo Hardware Traders (demo)", whose application is waiting for review: not a business buyer |
| `demo.sales@shop.example` | Staff with the sales role: reviews business applications, writes and publishes quotations, looks customers up and writes support notes, and takes the quotations report |
| `demo.catalogue@shop.example` | Staff with the catalogue role: products, sizes, prices, pictures, imports, brands, the wording of categories, and collections (an administrator shows and hides a collection) |
| `demo.inventory@shop.example` | Staff with the inventory role: stock, warehouses, suppliers, delivery areas, methods and charges |
| `demo.orders@shop.example` | Staff with the order role: packs, sends and delivers orders, cancels them, refunds a payment that waits for staff, decides returns and records returned goods; follows shipments, looks customers up, writes notes, reads quotations and takes the order reports |
| `demo.support@shop.example` | Staff with the support role: reads orders, shipments and returns, and accepts or refuses a return; looks customers up, writes support notes and reads quotations. Cannot move an order on or refund, and takes no report |
| `demo.admin@shop.example` | Administrator: everything, including roles, the audit log and the approval of suppliers |

Running the seed again puts these accounts back as they were: the password, the roles, and two-step sign-in switched off. It does not touch any other account.

### The catalogue the seed creates

The seed also writes the catalogue ([ADR 0017](adr/0017-catalogue-as-built.md)):

- **The eight launch categories with their specifications**, in every environment. They are reference data: the store has nothing to show without them.
- **Three demo brands and forty demo products with seventy-five sizes**, only where demo data is allowed (`APP_ENV` `local` or `test`). Every one is marked as sample data, its codes start with `DEMO-`, and its brand's name ends in "(demo brand)". They have no pictures: the store has no picture it may use. Their stock is in the next section. One size, `DEMO-FF-5004-M12` of the hex nut, is "shown as unavailable", so that the product page has an example of one.
- **Nineteen groups of words that mean the same** ("castor" and "caster", "tap" and "faucet"), in every environment, for the search ([ADR 0018](adr/0018-discovery-as-built.md)). They are in `apps/api/src/modules/catalogue/launch-synonyms.ts`; there is no screen for them yet, so a new group is added there, or to the `search_synonyms` table.
- **Three sample collections** ("Fit an internal door", "Fit out a kitchen cabinet", "Put up shelves"), only where demo data is allowed ([ADR 0024](adr/0024-saved-lists-brands-collections-and-search-as-built.md)). They are in `apps/api/src/modules/catalogue/demo-collections.ts`.
- **Eleven sample PIN codes** for the delivery check, only where demo data is allowed: ten in Bengaluru that the store "delivers to" (560001 is one) and one that is paused (560100). Any other PIN code answers "we do not deliver there yet".

### The stock, suppliers and delivery data the seed creates

Only where demo data is allowed, and all of it labelled ([ADR 0019](adr/0019-stock-suppliers-and-delivery-as-built.md)):

- **One warehouse, `DEMO-WH`**, and a stock record in it for every demo size except two (`DEMO-PF-4005` and `DEMO-CF-2005-P100`), which show what a size without a stock record looks like. Two sizes have none on hand (`DEMO-FF-5004-M10`, `DEMO-SS-7005`) and two are low (`DEMO-FF-5004-M8`, `DEMO-DW-1002`). The quantities are made up.
- **Packed weights and lengths** for the demo sizes, except one left unmeasured (`DEMO-OM-8005`). The slotted-angle rack (`DEMO-SS-7002`) is 18 kg and 1,600 mm, too long for the sample parcel carrier.
- **Two delivery methods** for the sample area `demo-city`: `DEMO-PARCEL` (up to 20 kg and 1,200 mm; ₹80, or ₹40 for orders from ₹2,000) and `DEMO-GOODS` (no limits; ₹450). The charges are made up, not a carrier's.
- **Two sample suppliers**, "Demo supplier: Southern Fasteners" (approved, with three sizes) and "Demo supplier: Shelf Works" (waiting for approval). They hold nobody's contact details.

A stock record, a method, a rate or a supplier that already exists is left as it is, like everything else the seed writes.

### Trying the cart and the checkout

Phase 7 added no seed data: a cart and an order are made by using the site ([ADR 0020](adr/0020-cart-checkout-and-orders-as-built.md)).

1. Open a product that is in stock, for example "Hex bolt M8 × 40 mm" (`DEMO-FF-5001`), and add 4 packs. The cart shows ₹225 a pack instead of ₹240: 4 packs reach its first quantity band.
2. In the cart, check PIN code `560001` for what delivery costs, and `110001` for a place the store does not deliver to.
3. "Go to checkout" asks you to sign in (`demo.customer@shop.example`); the cart comes with you. Add an address with PIN code `560001`, choose a delivery method, tick the terms and place the order.
4. The order waits for payment for `STOCK_RESERVATION_TTL_SECONDS` (15 minutes) and holds its stock: `/admin/inventory` shows the packs as held. Cancel it, or leave it and it lapses; either gives the stock back. Or pay for it, as described next.

To see a price change explained, open the checkout, change the size's price as `demo.catalogue@shop.example` in another browser, and press "Place order": nothing is ordered, and the page shows the new price and asks again.

An order is never deleted, so the orders you place while trying the site stay in the development database.

### Trying a payment, the order desk and a return

Payments on a development machine go through the **payment simulator** ([ADR 0021](adr/0021-payments-and-order-lifecycle-as-built.md)). It moves no money and asks for no card or bank details. `PAYMENT_PROVIDER=simulator` in `.env` switches it on; `none` switches payments off, and production refuses `simulator`.

1. Place an order as above. Its page has "Pay now", which leads to the simulator's page.
2. The simulator's page has one button for each thing a payment provider can report: the payment succeeds, fails, is left unfinished, succeeds and is reported twice, succeeds and is reported late (after `PAYMENT_SIMULATOR_LATE_SECONDS`, 20 seconds), or is reported for a different amount. Choose one. The worker then sends the store a signed message, as a provider would, and the page you come back to says what the store was told.
3. After "Payment succeeds" the order is confirmed: the confirmation page, the order under "Orders" in the account, its order summary (which is not a tax invoice), and an email in the mail catcher.
4. In another browser sign in as `demo.orders@shop.example` and open http://127.0.0.1:5173/admin/orders. Open the order, start packing, hand it to a carrier (the packs leave the stock count now) and mark it as delivered. The buyer gets an email at each step.
5. As the buyer, open the delivered order and choose "Return goods". As order staff, accept the return under http://127.0.0.1:5173/admin/returns and record that the goods came back: their value is refunded through the simulator, and the buyer's "Returns" page shows it as refunded a moment later.
6. To see a payment that waits for staff, choose "The provider reports a different amount", or choose "reports it late" and cancel the order before the report arrives. The order is not confirmed; it appears under "Needs attention" on the orders page, where order staff refund the payment with a reason.

The worker must be running for any of this (`npm run dev` runs it): it sends the simulator's messages, the refunds and the emails. A message the store has already seen changes nothing, so pressing a browser's back button and choosing again does no harm.

Running the seed again adds only what is missing. A category, brand or product that is already there is left exactly as it is, so what you edit in the back office survives. The one thing it adds to a product that exists is a sample size whose code is nowhere in the database, which is how a database seeded in Phase 4 gets the unavailable size. To get a demo product back as it was, delete it (if it was never published) or edit it by hand.

The search text of a product is kept by the database itself (`product_search`, filled by triggers), so there is nothing to rebuild after an import, an edit or a seed.

Uploaded pictures are files in the folder `MEDIA_DIR` (`apps/api/var/media` by default, ignored by Git). The database holds only their names, so a copy of the database without that folder shows products without their pictures.

To register an account of your own, use any address, then open the mail catcher and follow the link in the email. Sign-in, registration and the email forms accept 10 requests a minute from one machine (`AUTH_RATE_LIMIT_MAX_REQUESTS`); a script that goes faster gets "429 Too Many Requests" and must wait a minute.

### The first administrator of a real installation

Where there are no demo accounts, nobody is staff at first, and roles can only be given by an administrator. The first one is made on the server:

```bash
npm run admin:create -- name@example.com
```

The account must already be registered and have confirmed its email address. The command refuses once any administrator exists, and it writes an entry to the audit log. After that, roles are given in the back office under Settings.

## 3. What runs where

| Process | Started by | Address |
|---|---|---|
| Web server (pages, files, `/api` forwarding) | `npm run dev` | 127.0.0.1:5173 |
| API | `npm run dev` | 127.0.0.1:3000 |
| Worker (delivers outbox events) | `npm run dev` | no port |
| Shared contracts compiler (watch) | `npm run dev` | no port |
| Development database | `npm run db:up` | 127.0.0.1:5432, database `hardware_dev`, data kept in a Docker volume |
| Test database | `npm run db:up` | 127.0.0.1:5433, database `hardware_test`, held in memory and emptied when the container stops |
| Mail catcher (Mailpit) | `npm run db:up` | Takes mail on 127.0.0.1:1025, shows it at http://127.0.0.1:8025. Keeps the last 500 messages in memory; they are gone when it stops |

The browser tests start their own copies, so they never collide with `npm run dev`: the API and a worker on port 3100, a second API on port 3101 where staff type the carrier by hand (`CARRIER_PROVIDER=manual`; the first books parcels with the carrier simulator), and four web servers on ports 4173 to 4176 (the normal one, one whose API address leads nowhere, one configured as a launched site that search engines may index, and one in front of the second API).

Everything listens on 127.0.0.1 only. Nothing is reachable from other machines.

## 4. Everyday commands

Run these from the repository root.

| Command | What it does |
|---|---|
| `npm run dev` | Web, API, worker and contracts in watch mode. An edit to API code restarts the API and worker; an edit to a page shows on the next request; an edit to the contracts reaches both |
| `npm run site` | Builds, then runs the site, the API and the worker without watching the files. The steady way to look at the site for a longer time. An edit shows only after it is started again |
| `npm run check` | Everything CI checks except the browser tests: formatting, generated assets, lint, typecheck, unit and integration tests, production build. About ten minutes |
| `npm run test:e2e` | Builds, then runs the browser tests against the production build: every test at desktop (1440 px) and phone (360 px) size, and the layout and accessibility pass also at 768 and 1024 px. Needs the test database and the mail catcher. About 47 minutes on the development machine with two browsers at a time (`npm run test:e2e -- --workers=2`). Empty the test database first if it has been through full runs before (`docker restart hardware-commerce-db-test-1`; it keeps nothing): some tests do not hold on a full one (known issue 117 of [PROJECT_STATUS.md](PROJECT_STATUS.md)) |
| `npm run test` | Unit and integration tests in all workspaces. Needs the test database |
| `npm run lint` | ESLint, no warnings allowed. The script gives Node 4 GB of memory, because the typed rules run out of the default. For single files: `npx eslint <files>` |
| `npm run format` | Rewrites files to the Prettier style. `npm run format:check` only reports |
| `npm run typecheck` | TypeScript in all workspaces and for the browser tests |
| `npm run build` | Production build of the API and the web app |
| `npm run start:api`, `start:worker`, `start:web` | Run the built application, one process each. Needs `npm run build` first |
| `npm run codegen` | Rebuilds generated code (contracts output, Prisma client, route types). The commands above do this for you |
| `npm run assets` | Rebuilds the two generated files in `apps/web/public`: the font licence file and the share image. Run it after changing the version of a font package, the brand name or the share drawing, and commit the result. Starts Chromium. Since Phase 15 it also runs `scripts/make-landing-scene.mjs`, which makes the two `scene.generated` files of the home page's cabinet from `scene-def.ts` and `pose.ts`: run it after changing either |
| `npm run assets:check` | Fails if either of those files is missing, or if the licence file no longer matches the installed font packages, or if the cabinet's generated files no longer match their source. Part of `npm run check` |

Database:

| Command | What it does |
|---|---|
| `npm run db:up`, `npm run db:down` | Start and stop the two database containers and the mail catcher. Development data survives; test data and caught mail do not |
| `npm run db:deploy` | Applies migrations that have not been applied yet. Never changes or creates a migration |
| `npm run db:status` | Shows which migrations are applied |
| `npm run db:migrate -w @app/api -- --name what_changed` | After editing `schema.prisma`: creates a new migration and applies it. Development only |
| `npm run db:store-catalogue` | Puts the store's own products into the development database and takes the sample products and collections out of the store ([ADR 0027](adr/0027-store-catalogue-beside-the-samples.md)). Run it after `npm run db:seed`. Never run it on the test database. Safe to run again |
| `npm run db:seed` | Builds the API and runs the seeders: the launch categories, and the demo accounts, businesses, brands, products, collections, stock, delivery methods and suppliers. Safe to run again: it adds what is missing and overwrites nothing in the catalogue |
| `npm run admin:create -- name@example.com` | Makes the first administrator of an installation that has none (section 2) |
| `npm run db:reset` | Deletes everything in the development database and re-applies the migrations. Asks first |

One workspace or one file:

```bash
npm run test:unit -w @app/api          # API tests that need no database
npm run test:int -w @app/api           # API tests against the test database
npm run test -w @app/web               # web tests
npx playwright test --project=phone-360   # browser tests at phone size only (build first)
npx playwright test e2e/search.spec.ts    # one file, in every project that includes it
npx playwright test --list                # what would run, without running it
```

## 5. Settings

All settings are environment variables. Locally they come from the one `.env` file at the repository root. Two rules:

- A variable that is already set in the environment wins over the file.
- When a process is started with `NODE_ENV=production`, the file is not read at all. A deployed service gets its settings from its hosting environment.

Each service validates its settings at start-up and refuses to start if one is missing or wrong. The message names the variable and never prints its value. The complete lists are the two schema files; this table is a summary.

| Variable | Read by | Default | Meaning |
|---|---|---|---|
| `NODE_ENV` | API, worker | required | `development`, `test` or `production` |
| `APP_ENV` | API, worker, web | required | `local`, `test`, `staging` or `production`. Decides which safety rules apply |
| `APP_VERSION` | API, worker, web | `0.0.0-dev` | Build identifier, shown by the health endpoint and on log lines |
| `DATABASE_URL` | API, worker, Prisma | required | PostgreSQL connection |
| `TEST_DATABASE_URL` | Tests only | required for tests | Database for automated tests. Its name must end in `_test` |
| `API_HOST`, `API_PORT` | API | `127.0.0.1`, `3000` | Where the API listens |
| `CORS_ALLOWED_ORIGINS` | API | none | Browser origins that may call the API directly, and from which a form is accepted besides `PUBLIC_ORIGIN`. Comma-separated |
| `TRUST_PROXY_HOPS` | API | `0` | Proxies in front of the API. `1` whenever the web server forwards to it |
| `OPENAPI_ENABLED` | API | on, except in production | Serves the API reference |
| `RATE_LIMIT_WINDOW_SECONDS`, `RATE_LIMIT_MAX_REQUESTS` | API | `60`, `300` | Baseline limit per client address |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS`, `AUTH_RATE_LIMIT_MAX_REQUESTS` | API | `60`, `10` | The stricter limit for sign-in, registration and the email forms |
| `APP_SECRET` | API, worker | required | The one secret. Keys for form tokens, emailed links and stored authenticator keys are derived from it. At least 32 characters; in staging and production at least 43 and not the example value. Make one with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"` |
| `SESSION_IDLE_MINUTES`, `SESSION_ABSOLUTE_DAYS` | API | `1440`, `30` | A customer's session ends after this long without a request, and at the latest this long after sign-in |
| `STAFF_SESSION_IDLE_MINUTES`, `STAFF_SESSION_ABSOLUTE_HOURS` | API | `60`, `12` | The same for staff |
| `STAFF_MFA_REQUIRED` | API | on in staging and production, off elsewhere | Keeps staff out of the back office until they switch on two-step sign-in. Cannot be off in staging or production |
| `DEMO_USER_PASSWORD` | Seeder | none | Password of the demo accounts. Without it they are not created. Refused in staging and production |
| `SITE_NAME` | API, worker | `KP (demo)` | The store's name in emails and in an authenticator app |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` | Worker | `127.0.0.1`, `1025`, `false`, none, none | Where email is handed over. The defaults are the local mail catcher |
| `MAIL_FROM` | Worker | `KP (demo) <no-reply@shop.example>` | Sender of every email |
| `MAIL_UI_PORT` | Docker Compose, browser tests | `8025` | Where the mail catcher shows what it caught |
| `MEDIA_DIR` | API | `var/media` (inside `apps/api`) | The folder uploaded product pictures are kept in. Must be on a disk that survives a restart and is backed up with the database. The tests use a temporary folder of their own |
| `OUTBOX_POLL_INTERVAL_MS`, `OUTBOX_BATCH_SIZE`, `OUTBOX_MAX_ATTEMPTS`, `OUTBOX_LEASE_SECONDS`, `OUTBOX_RETRY_BASE_SECONDS`, `OUTBOX_RETRY_MAX_SECONDS` | Worker | `1000`, `20`, `8`, `60`, `5`, `900` | How the worker polls and retries |
| `STOCK_RESERVATION_TTL_SECONDS` | API, worker | `900` | How long an order waits for payment and holds its stock (30 seconds to a day). After it the order lapses and the stock is given back. The checkout tells the buyer this time |
| `STOCK_SWEEP_INTERVAL_MS`, `STOCK_RECONCILE_INTERVAL_MS` | Worker | `15000`, `3600000` | How often the worker looks for holds that have run out, and how often it checks every stock record against its history. A difference is an error-level log line that names the record |
| `CART_GUEST_DAYS` | API, worker | `30` | How long the cart of a visitor who has not signed in is kept after its last addition (1 to 365 days). The worker removes the carts whose time is over |
| `ORDER_SWEEP_INTERVAL_MS` | Worker | `15000` | How often the worker looks for orders whose wait for payment is over. An order is also lapsed when it is next read, so this only bounds how long stock stays held for an order nobody looks at |
| `PAYMENT_PROVIDER` | API, worker | `simulator` where `APP_ENV` is `local` or `test`, otherwise `none` | How orders are paid for. `simulator` is the built-in simulator, which moves no money and is refused in production. `none`: orders can be placed and not paid for, and the pages say so |
| `PAYMENT_WEBHOOK_TOLERANCE_SECONDS` | API | `300` | How old, or how far ahead, the signature of a payment provider's message may be (30 seconds to an hour). Outside it the message is refused |
| `PAYMENT_SIMULATOR_LATE_SECONDS` | API, worker | `20` | Simulator only: how long "reports it late" waits before the report is sent |
| `RETURN_WINDOW_DAYS` | API | `7` | For how many days after delivery a buyer may ask to return goods (0 to 365; 0 switches returns off). A working value, not an approved policy |
| `QUOTE_MAX_VALIDITY_DAYS` | API, worker | `30` | The most days, counted from the day it is written, that a quotation may stay open to acceptance (1 to 365). A working value, not an approved commercial term |
| `QUOTE_MAX_LINES` | API | `50` | The most lines a request for a quotation, and a quotation, may have (1 to 200) |
| `CARRIER_PROVIDER` | API, worker | `manual` | Who books a consignment when an order is handed over. `manual`: staff type the carrier and its reference and record what happened. `simulator`: a stand-in that contacts nobody, for demonstrations and the browser tests; production refuses it ([ADR 0023](adr/0023-back-office-and-dispatch-as-built.md)). No real carrier is built |
| `EXPORT_MAX_ROWS` | API | `5000` | The most rows a back-office report may hold (1 to 50,000). A report with more is refused whole, never cut short |
| `WEB_HOST`, `WEB_PORT` | Web | `127.0.0.1`, `5173` | Where the web server listens |
| `API_ORIGIN` | Web | required | Where the web server reaches the API |
| `WEB_TRUST_PROXY_HOPS` | Web | `0` | Proxies in front of the web server |
| `PUBLIC_ORIGIN` | Web, API, worker | required by the web server | The address visitors use for the site, without a path. Canonical links, the sitemap, share previews and the links in emails are built from it; a form is accepted only when it comes from it; and when it is `https` the cookies are marked `Secure` |
| `SEARCH_INDEXING` | Web | `false` | Lets search engines index the public pages. Stays `false` until the owner approves the launch ([ADR 0015](adr/0015-search-engine-visibility.md)) |
| `LOG_LEVEL`, `LOG_PRETTY` | API, worker, web | `info`, `false` | Log detail, and readable lines for a terminal |
| `POSTGRES_*`, `TEST_POSTGRES_*` | Docker Compose | see `.env.example` | Credentials, names and ports of the two local containers |

Schema files: `apps/api/src/platform/config/env.schema.ts` and `apps/web/server/env.ts`.

Extra rules when `APP_ENV` is `staging` or `production`: `NODE_ENV` must be `production`, logs must be JSON, the CORS list must be non-empty and `https` only, `PUBLIC_ORIGIN` must be `https`, `APP_SECRET` must be a real one, `STAFF_MFA_REQUIRED` cannot be `false` and `DEMO_USER_PASSWORD` must not be set. In `production` the API reference cannot be switched on. `SEARCH_INDEXING` is refused everywhere except `production`, so a staging copy can never appear in search results.

To add a setting: add it to the schema file with a comment, add it to `.env.example`, add it to this table, and read it only through `AppConfig` (API) or the web server's config object. The architecture test fails if API code outside `platform/config` touches `process.env`, and ESLint rejects `process` in page code.

Nothing from the environment reaches the browser by itself. Pages get what they need from the server while it renders them; today that is the public address and whether indexing is on.

## 6. Layout

```
apps/api                  NestJS API and worker
  src/platform/           shared kernel: config, database, logging, errors, HTTP, OpenAPI
  src/modules/<name>/     one folder per domain; index.ts is its public surface
  src/main.ts             API entry point
  src/worker.ts           worker entry point
  prisma/                 schema and migrations
  test/                   integration tests, architecture test, test setup
apps/web                  web app
  app/                    pages and components (built by Vite)
    routes.ts             every address the site answers
    routes/               one file per kind of page
    components/ui/        design-system components
    components/layout/    header, footer, search form, back-office frame
    components/catalogue/ product and category cards, drawings, list filters and order, size chooser
    components/landing/   the home page: the cabinet story, its bar and the shopping sections
      scene/              the cabinet: its definition, its movement, the queries of its layouts, two generated files
    components/account/   address and business forms, business status
    components/checkout/  the lines and totals of a cart, a checkout and an order
    site/                 navigation, the route table (built pages; no planned ones today), policy drafts
    lib/                  API access, sessions and access checks, forms, page metadata, formatting
    app.css, styles/      design tokens, the home page's palette, and fonts (Archivo for the home page, three families for the rest)
    test/                 test setup and helpers
  public/                 files served as they are: favicon, share image, font licences, no-script styles
  server/, server.ts      the web server (run by Node as TypeScript, no build step)
packages/contracts        Zod schemas and types shared by API and web
e2e/                      browser tests (Playwright); support.ts, accounts.ts, shop.ts and settings.ts hold the shared helpers
scripts/                  build helpers: empty a folder, make the generated assets and the cabinet's files
docs/                     plan, status, traceability, specifications, decisions
```

Rules, each enforced by a test or by lint:

| Rule | Enforced by |
|---|---|
| A module uses another module only through its `index.ts`. `platform/` never imports a module. Modules use the database through `platform/database` | `apps/api/test/architecture.spec.ts` |
| Only `platform/config` reads `process.env` | Same test |
| Application code logs through the logger, not the console | ESLint `no-console` |
| Page code has no `style` attributes, no raw HTML injection and no access to `process` | ESLint rules in `eslint.config.mjs` |
| Request and response shapes are defined once, in `packages/contracts`, and used for validation, for the API reference and by the web app | Code review; the OpenAPI test checks the reference is generated from them |
| The Prisma schema and the migrations describe the same database | `apps/api/test/database.int-spec.ts` |
| Code in `apps/web/server` uses only TypeScript syntax that Node can strip (no enums, no parameter properties) and imports with the `.ts` extension | `erasableSyntaxOnly` in `apps/web/tsconfig.json` |
| Every address the site answers is listed in the route table, and the router and that list agree. The table can also hold planned pages with their phase; it holds none today | `apps/web/app/site/route-table.spec.ts` |
| Every link in the header, footer, account menu and staff menu leads to an address the router answers | Same test, and `e2e/links.spec.ts` for every link on every page |
| There is no seller address, in the route table or in the router | Same test |
| A product card, a page or a planned route claims nothing about stock, ratings, sales, discounts, delivery times or certifications | `apps/web/app/components/catalogue/catalogue.spec.tsx`, `e2e/links.spec.ts` |
| The font licence file matches the installed font packages | `npm run assets:check` |
| Every API route states who may call it: public, signed in, or staff with named roles. One that says nothing fails | `apps/api/test/access.int-spec.ts` |
| Every address under `/account` and `/admin` sits inside its layout, so the sign-in check runs for it | `apps/web/app/site/route-table.spec.ts` |
| The audit log cannot be changed: the database refuses `UPDATE`, `DELETE` and `TRUNCATE` | A trigger in the migration; `apps/api/test/staff.int-spec.ts` |
| The `seller` role cannot be given | A CHECK constraint in the migration; the same test |
| Search, suggestions, filters and related products show only what the one public condition allows, and no public answer carries a business price | `apps/api/test/discovery.int-spec.ts`, `e2e/discovery.spec.ts` |
| An order keeps what it was placed with: the database refuses a change to its amounts, addresses and lines, a step back in its status, and its deletion | Triggers in the migration; `apps/api/test/checkout.int-spec.ts` |
| An order is placed only at the amounts the server works out, once for one request, and never by a caller who names an amount or a status | `apps/api/test/checkout.int-spec.ts`, `e2e/cart.spec.ts` |
| An order is confirmed only by a payment provider's message with a good signature, once for one message, and only for the order's own amount and currency | `apps/api/test/payments.int-spec.ts`, `e2e/payments.spec.ts` |
| An order takes only the steps in its list, each once; the database refuses any other | A trigger in the migration; `apps/api/test/payments.int-spec.ts` |
| The refunds of a payment never add up to more than was received | A CHECK constraint and a conditional update; `apps/api/test/payments.int-spec.ts` |
| The returns of an order never add up to more packs of a line than were ordered, and a return's lines are never rewritten | Triggers in the migrations; `apps/api/test/returns.int-spec.ts` |
| A cart or an order is read and changed by its owner only; anybody else gets "not found" | `apps/api/test/cart.int-spec.ts`, `apps/api/test/checkout.int-spec.ts`, `e2e/cart.spec.ts` |

### The cabinet story of the home page

How the story runs can be forced in the browser's console, for support and for looking at one state. Reload the page afterwards:

```js
localStorage.setItem('kp-story', 'steps'); // or 'plain', 'still', 'full'
localStorage.removeItem('kp-story'); // back to normal
```

| Value | What runs |
|---|---|
| `plain` | Nothing moves: the page as the server sent it |
| `steps` | One still picture for each chapter, as for visitors who ask for less motion |
| `still` | The scroll moves the cabinet; no floating, no turning with the pointer, no guard against slow frames. Browsers driven by a program get this |
| `full` | Everything. What visitors get |

When the guard has found the device too slow, the page stays in steps for that session: remove `kp-story-guard` from the session storage to try again. A window under 480 px high is always plain.

## 7. Changing the database

1. Edit `apps/api/prisma/schema.prisma`.
2. Run `npm run db:migrate -w @app/api -- --name short_description`. Prisma writes a new folder under `apps/api/prisma/migrations` and applies it to the development database.
3. Read the generated SQL. Add by hand what Prisma cannot express (CHECK constraints, partial indexes), in the same file, with a comment. The first migration shows the pattern.
4. Run `npm run test -w @app/api`. The test setup applies the new migration to the test database.
5. Commit the schema and the migration together.

Never edit a migration that has been applied anywhere else; write a new one. Seed data follows the rules at the top of `apps/api/src/platform/database/seed.ts`: seeders are repeatable, reference data runs everywhere, demo data is labelled and never runs in production.

## 8. Tests

| Kind | Where | Needs |
|---|---|---|
| Unit | `*.spec.ts` next to the code, in all workspaces | Nothing |
| Integration | `apps/api/test/*.int-spec.ts` | Test database (`npm run db:up`) |
| Web server | `apps/web/server/*.spec.ts`, over real local HTTP | Nothing |
| Components and browser-side code | `apps/web/app/**/*.spec.ts` and `*.spec.tsx`, in a simulated browser | Nothing |
| Browser | `e2e/*.spec.ts`, against the production build, with axe: every test at 1440 and 360 pixels wide, the layout pass also at 1024 and 768 | Test database and mail catcher (`npm run db:up`); Chromium (`npx playwright install chromium`, once; about 1 GB on disk) |

The tests cannot touch development data. They read their database only from `TEST_DATABASE_URL`, refuse to start if its name does not end in `_test`, and the test database is a separate server on a separate port. The test setup creates its tables with the same `prisma migrate deploy` a deployment uses.

After a browser test run, screenshots are in `test-results/screenshots/<project>/` and a report is in `playwright-report/` (open it with `npx playwright show-report`). Both folders are ignored by Git.

The browser tests run as nine projects, all set up in `playwright.config.ts`, which also sets every environment variable the servers need (no `.env` is read):

| Project | Width | Runs |
|---|---|---|
| `desktop-1440` | 1440 px | Every test file except the three that need a server of their own (`api-down`, `indexing-on`, `manual-carrier`) |
| `phone-360` | 360 px, touch | The same files. A check that does not depend on the width (links, page metadata) is skipped here |
| `laptop-1024`, `tablet-768` | 1024 and 768 px | `e2e/layout.spec.ts` only |
| `api-down-1440`, `api-down-360` | 1440 and 360 px | `e2e/api-down.spec.ts`, against the web server whose API cannot be reached |
| `indexing-on` | 1440 px | `e2e/indexing-on.spec.ts`, against the web server configured as a launched site |
| `manual-carrier-1440`, `manual-carrier-360` | 1440 and 360 px | `e2e/manual-carrier.spec.ts`, against the web server whose API has no carrier connected, so that staff type the carrier by hand |

When writing a browser test:

- Open pages with `openPage` from `e2e/support.ts`. It waits until the page is interactive, so a click cannot arrive before the page can respond to it.
- Import other files in `e2e` with the `.js` extension (`./support.js`). The folder is compiled as Node modules.
- A new kind of page gets a line in `PAGES` in `e2e/layout.spec.ts`. That gives it the overflow, clipping, heading, landmark and axe checks and a screenshot at all four widths. A page that needs sign-in names the demo account to open it as (`as: 'customer'`).
- A test that changes anything makes an account of its own with `createSignedInAccount` from `e2e/accounts.ts`: it registers through the API and confirms the address with the link from the real email. Tests run side by side and at two widths, so they must not share what they change. The demo accounts are for reading, and for acting on a test's own records (`signInAsDemo(page, DEMO.sales)` to approve a test's own business).
- `signIn` puts the session into the page's browser without the sign-in form. Use the form itself only in tests about signing in.
- The browser tests' API seeds the demo accounts into the test database at start, runs a worker beside the API, and sends mail to the same mail catcher as `npm run dev`. Tests find their mail by its unique address.
- The browser tests and the API's integration tests use the same test database, and it keeps what earlier runs left until its container stops. So do not run the two at once, and never write a test that assumes its own rows are the only ones: look a record up by its id, and walk a list to the page that holds it. `npm run db:down` followed by `npm run db:up` gives an empty test database; the tests migrate it themselves.
- A test that needs something to buy opens a shop of its own with `openShop` from `e2e/shop.ts` (a product with stock, a warehouse, a PIN code and a delivery method that nothing else uses) and closes it with `closeShop` when it ends. The sample products are for reading: a test may put one in a cart, and never places an order for one, because an order holds stock that other tests read.
- The browser tests' API runs with a payment window of 90 seconds (`STOCK_RESERVATION_TTL_SECONDS` in `playwright.config.ts`) and looks for lapsed orders every two seconds, so that a test can watch an order lapse. A test that places an order and still needs it open must finish with it inside that time.
- An order is never deleted (the database refuses), so a browser test cancels the orders it places.
- After a click that loads a new list, wait for what the list should show (`expect(...).toHaveText`, or `expect.poll` as `expectTitles` in `e2e/discovery.spec.ts` does), not only for the address: the address changes a moment before the page is drawn again.
- To read a page as a visitor does, use the helpers that keep words apart (`visibleText` in `e2e/links.spec.ts`, `readableText` in `apps/web/app/test/readable-text.ts`). The plain text content of an element joins neighbouring blocks with no space between them, which hides the start of a word from a pattern.

## 9. Logs

Services write one JSON object per line; set `LOG_PRETTY=true` locally for readable lines (the default in `.env.example`). Every request gets a reference, returned in the `X-Request-Id` header and in error bodies, and written on every log line for that request by both the web server and the API. To follow one request, search the logs for its reference.

Logs contain the method, the path without its query string, the status and the duration. They never contain headers, cookies, query strings or bodies, and known sensitive field names are blanked if application code logs an object that has them.

## 10. Adding a dependency

1. Read the package's official documentation and check that it supports the versions pinned here.
2. Install an exact version into the workspace that needs it: `npm install some-package@1.2.3 -w @app/api`. `.npmrc` makes npm save exact versions.
3. If the install stops because the package, or one it brings in, has an install script: read what the script does, then record the decision in `allowScripts` in the root `package.json` (`"some-package@1.2.3": true` to allow that version, `"some-package": false` to block it). `npm install-scripts ls` lists what is still undecided.
4. Run `npm run check`. Note anything unusual in a decision record ([adr/0012](adr/0012-dependencies-as-installed.md) is the current list).

## 11. Continuous integration

`.github/workflows/ci.yml` runs on every push: install from the lockfile, format check, generated-assets check, lint, typecheck, migrations onto an empty database, unit and integration tests, production build, browser tests. It uses a throwaway PostgreSQL container, a throwaway mail catcher and no secrets. A second job, `images`, builds the container images, starts the production-like stack and runs the smoke test. Neither job has ever run, because nothing has been pushed.

## 12. When something does not work

| Symptom | Cause and fix |
|---|---|
| `npm run db:up` says "Copy .env.example to .env first" | There is no `.env`. Copy the example file |
| `npm run db:up` cannot connect to Docker | Docker Desktop is not running. Start it and wait until it is ready |
| A service exits with "Invalid environment configuration" | A setting is missing or wrong. The message names it; compare with `.env.example` |
| Tests fail with "Could not prepare the test database" | The test database is not running: `npm run db:up` |
| The status page shows "Updates pending" for the database structure | Migrations are not applied: `npm run db:deploy` |
| The status page says the web server could not reach the API | The API is not running, or `API_ORIGIN` points somewhere else |
| A page says that the categories or products "could not be loaded" and answers 503 | The same cause. Right after `npm run dev` starts, the web server is ready a few seconds before the API: reload the page. If it comes back while nobody edits, use `npm run site`: in watch mode the API also restarts when another program touches its files. After the computer slept, look whether the database still answers: `docker compose ps` |
| `npm run check` stops at `assets:check` | A font package changed version, or a generated file is missing: `npm run assets`, then commit the files it writes. The same after a change to the cabinet of the home page |
| On Windows, starting Vitest directly (`npx vitest …`) fails with "Invalid Chai property: toBeInTheDocument" | The terminal's working directory is spelled with a lowercase drive letter (`c:\…`), as some editors start it, and the test libraries get loaded twice. Use `npm run test`, which is not affected, or `cd` to the same folder spelled `C:\…` |
| `npm run start:web` says the web app has not been built | Run `npm run build` |
| Signing in with a demo account says the email address or password is not right | The demo accounts have not been created, or their password was changed: `npm run db:seed` |
| A form answers "429 Too Many Requests" | More than 10 sign-in, registration or email requests in a minute from this machine. Wait a minute |
| A form says "This form had been open for too long, or was opened in another tab. Nothing was changed. Please send it again." | The form's token no longer matches the session, for example after signing in or out in another tab. Send it again from the reloaded page |
| No email arrives in the mail catcher | The worker is not running (it is part of `npm run dev`), or the mail catcher is not up: `npm run db:up`. A second link to the same account within a minute is not sent |
| Browser tests fail waiting for an email | The mail catcher is not running: `npm run db:up` |
| Every form on a page behind a proxy answers 400 | The proxy does not pass the public host name through. The page server compares where a form came from with the host it was sent to ([ADR 0016](adr/0016-authentication-as-built.md), point 4) |
| Browser tests fail to launch a browser | `npx playwright install chromium` |
| Browser tests or API tests fail on time limits that they normally meet, and the machine is busy while nothing seems to run | `npm run dev` was left running during a build. `npm run build`, `npm run check` and `npm run test:e2e` empty the folder that the development API and worker are watching, and the two watching processes can then use a whole processor core each until they are stopped. Stop `npm run dev` (Ctrl+C in its terminal) before a build or a test run |
| A product's picture is missing after the database was copied or restored | Pictures are files in `MEDIA_DIR`, not rows. Copy that folder with the database |
| An upload answers 413 | The file is above its limit: 2 MB for a picture, 1 MB for an import file |
| A product page says "On sale" and that the store keeps no stock record of the size | Nobody has started keeping stock of it: `/admin/inventory/untracked`, as inventory staff |
| The delivery check names the town but lists no method | No charge is set for the area of that PIN code: `/admin/delivery/methods`, then a charge for the area |
| A port is already in use | Another copy is running. Stop it, or change `API_PORT`, `WEB_PORT` or the `POSTGRES_PORT` values in `.env` |
| `npm ci` fails on an install script | See section 10, step 3 |

## 13. Operations

Images, the production-like stack on this machine, backup and restore, deployment and rollback, monitoring and the runbooks are in [docs/ops](ops/README.md), with what was proven on a developer's machine and what is only written down. The files are in `deploy/` and `scripts/ops/`; the scripts need Docker and Node, and no `npm install`. The stack is a Compose project of its own (`hardware-prodlike`, HTTPS on port 8443) and never touches the development or test database. Nothing in there deploys anything.
