# SJK-Complex

A single-merchant hardware supplies store for India, serving trade (B2B) and retail (B2C) customers. It was built phase by phase, and every phase of the plan (0 to 14) has been worked; Phase 14 is a review only. Phase 15, asked for afterwards, gave the home page a new look: a kitchen cabinet that assembles as the visitor scrolls. The work after Phase 8 is not committed yet, nothing is pushed and nothing is deployed. On top of the store of Phase 8 there are business prices and quotations (Phase 9), a dashboard, customer records, support notes, reports and shipment tracking for staff (Phase 10), and a wish list, purchase lists, a comparison, brand pages and collections (Phase 11); [docs/RELEASE_NOTES.md](docs/RELEASE_NOTES.md) says what each phase delivered. The store of Phase 8: payments through a simulator that moves no money, the life of an order from payment to delivery, order summaries and returns, on top of the cart and checkout of Phase 7, the stock, suppliers and delivery of Phase 6, the search and filters of Phase 5, the catalogue of Phase 4, the accounts of Phase 3 and the storefront of Phase 2. You can browse the home page, eight categories and forty sample products; narrow a category or a search by the specifications its products differ in, by brand and by price, and put it in order; search by name, product code, brand or specification, with suggestions while typing and some tolerance for another word or a misspelling; choose a size or pack on a product page and see its code, price and prices for larger quantities, and whether it is in stock (never how many); and check a PIN code against the store's sample delivery list, with the sample delivery methods, their charges and whether the chosen size can be sent that way. You can put sizes in a cart without an account, in the quantities each is sold in and at the price for the quantity; sign in and find the cart in your account; choose an address and a delivery method; and place an order, which the server prices again, places only as it was shown to you, and holds stock for until it is cancelled or its time is up. You can pay for the order through the payment simulator, which stands in for a payment provider's page and lets you choose what the provider reports (success, failure, an unfinished attempt, a duplicate, a late report, a different amount); follow the order in your account, read its order summary (which is not a tax invoice), cancel it until packing begins, and ask to return goods once it is delivered. You can also register, confirm the address from an email caught locally, sign in, keep addresses, switch on two-step sign-in and apply for a business account; and, as staff, draft, review, publish and unpublish products, set their sizes and prices, upload and approve pictures, import products from a CSV file, manage categories and brands, keep stock by warehouse with a reason and a history for every change, keep supplier records (approved by an administrator), set the PIN codes the store delivers to and its delivery methods and charges, pack, send and deliver orders, cancel them with a refund, refund a payment that could not be used, decide returns and refund returned goods, review business applications, manage staff roles and read the audit log. No real money moves anywhere. No address is planned any more: one the site does not have answers "Page not found".

The store is called "KP", short for "Krishna Ply". The logo, prices, stock and images are placeholders and are labelled as demo. Payments are simulated: no money moves, no card or bank detail is asked for, and nothing is delivered.

## Quick start

You need Node.js 26.14, Docker Desktop (running) and Git.

```bash
cp .env.example .env
npm ci
npm run db:up
npm run db:deploy
npm run db:seed
npm run dev
```

`npm run db:seed` creates nine demo accounts, which exist only on a development machine; their addresses and the password are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Mail the site sends is not delivered anywhere: read it at http://127.0.0.1:8025.

Open http://127.0.0.1:5173 for the storefront. The design system is at http://127.0.0.1:5173/design-system, the status of the services at http://127.0.0.1:5173/status and the API reference at http://127.0.0.1:3000/api/v1/docs.

Before handing work over, run `npm run check` and `npm run test:e2e`.

## What is in here

| Path | Contents |
|---|---|
| `apps/web` | React, Vite and React Router web app, with the Node web server that serves it |
| `apps/api` | NestJS API and background worker, on PostgreSQL through Prisma |
| `packages/contracts` | Request and response shapes shared by the two |
| `e2e` | Browser tests |
| `scripts` | Build helpers |
| `docs` | Plan, status, specifications and decisions |

## Where to read next

- [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md): what is done, what is not, known issues.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): setup, commands, settings, how to change things.
- [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md): scope, phases, roles and open decisions.
- [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md): every requirement with its phase, tests and status.
- [docs/UI_UX_SPEC.md](docs/UI_UX_SPEC.md): design tokens, components, routes and what the browser tests check.
- [docs/adr/](docs/adr/README.md): architecture decisions.
- [AGENTS.md](AGENTS.md): working rules for anyone, or any tool, changing this repository.
