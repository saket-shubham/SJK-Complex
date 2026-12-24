# Readiness for a marketplace and for mobile apps

Phase 14 review, 22 December 2026.

**This is a review. Nothing in it is built or switched on. The store is, and remains, a single-merchant store.** No seller can register, no seller has a page or a route, no commission or payout exists, and there is no app. The plans below describe work for a later project that has not been approved.

It is written for two readers: the business owner, who decides whether to begin such a project, and the engineer who would do the work.

How it was made: by reading the database schema and migrations, the API code, the contracts and the tests. No test was run for it. Phases 9, 10 and 11 were being built at the same time. Their database tables were in place, and the routes of Phases 9 and 11. The dashboard, customers, notes and reports of Phase 10 had no routes yet. They were reviewed from their contract and are marked "from their contract". Those phases are finished now, and the route list of [MOBILE_API_INVENTORY.md](MOBILE_API_INVENTORY.md) was taken again from the finished code on 23 December 2026. The points marked "from their contract" were not read again in the finished code.

Related documents: [ADR 0010](adr/0010-marketplace-boundaries.md) (what was promised at the start), [ADR 0025](adr/0025-marketplace-and-mobile-readiness-review.md) (the decision this review leads to), [MOBILE_API_INVENTORY.md](MOBILE_API_INVENTORY.md) (every route, and what an app could use).

## In short

- **The foundations are there.** Offers, order lines, shipments and quotation lines name a seller. Products, sizes and offers are separate tables. Orders keep their own copies.
- **The code above them assumes one seller**, in the places listed in section 1.3. That is correct today. With a second seller, the most serious of them could charge for one seller's offer and hold another seller's stock.
- **ADR 0010 called the later work additive. That is mostly true, and not entirely.** Four things must be changed, not only added to: stock holds, one shipment for each order, one delivery choice for each order, and the single state of an order.
- **An app is closer than a marketplace.** The API holds all the business rules already. What is missing is a sign-in made for apps, a way back from the payment page, a way to close an account, and a promise about how the API may change.
- **The first step of either is a decision outside the code**: the approvals in section 3.

## 1. What was confirmed, with evidence

### 1.1 The points the owner named

| Point | Verdict | What the code does today, and where | The gap |
|---|---|---|---|
| A seller on offers and order lines | **Ready, with a named gap** | `offers.seller_id` and `order_items.seller_id` are required and refer to `sellers` (migrations `catalogue` and `cart_checkout_orders`). `pricingHashOf` in `checkout.pricing.ts` covers the seller of each line. `quote_revision_items.seller_id` is set for every catalogue line (migration `business_quotations`) | An order line keeps the seller's id, not the seller's name (finding F3). No buyer is told who sells a line |
| Product, size and offer separate | **Ready** | `products`, `variants` and `offers` are three tables. The price is on the offer. Unique `(seller_id, variant_id)` and `(seller_id, seller_sku)` already allow several sellers for one size | Every read takes one offer (`SELLING_OFFER`, `take: 1`, in `catalogue.rows.ts`) |
| Stock by offer and warehouse | **Ready in the tables, not in the code** | `inventory` is unique on `(warehouse_id, offer_id)`. Holds, movements and the check of the figures work on each stock record (`stock.service.ts`) | A hold is asked for by product code, not by offer (finding F1). A warehouse has no owner. Delivery areas and charges belong to nobody in particular |
| Orders that keep their own copies | **Ready** | `orders_keep_what_was_placed` and `order_records_refuse_change` make the database refuse changes. Tests: "keeps its prices, names and addresses when the catalogue and the address book change" and "is kept by the database itself" in `checkout.int-spec.ts` | The seller's name again (F3) |
| Shipments grouped by seller | **Not ready** | `shipments.seller_id` exists | `shipments_order_id_key` allows one shipment for each order. There is no `shipment_items` table, although the original architecture document names one. `startPacking` takes the seller from the order's first line (F5) |
| A versioned API | **Ready, with a named gap** | Every route is under `/api/v1`, set in `configure-app.ts`; `openapi.int-spec.ts` checks it. Shapes come from the schemas in `packages/contracts`. Errors carry a stable `code` | No test notices a change that would break an installed app (F6) |
| Sign-in that an app could use | **Not ready; the base is right** | Sessions are random tokens in the database, with only a hash stored, and can be ended at once (`session.service.ts`) | The token travels only in a cookie, and every change needs a form token tied to a second cookie. The bearer header planned in ADR 0004 is not built (F7) |

### 1.2 What keeps the store single-merchant today

| Barrier | Where |
|---|---|
| The database refuses any seller that is not the store, and a second store | `sellers_platform_only_check`, `sellers_one_platform_key`; tested in `catalogue-admin.int-spec.ts` |
| The database refuses the `seller` role to everybody | `user_roles_seller_reserved_check`; tested in `staff.int-spec.ts` |
| No request can carry the role | `RESERVED_ROLES` in `packages/contracts/src/identity.ts`; tested in `identity.spec.ts` |
| The website answers no seller address | `route-table.spec.ts`, `e2e/foundation.spec.ts` |
| No page names sellers, settlements or payouts | `e2e/navigation.spec.ts`, `e2e/staff.spec.ts` |
| A supplier is not a seller | "a supplier is not a seller" in `suppliers.int-spec.ts` |

The module test `architecture.spec.ts` keeps modules apart. It says nothing about sellers. No test walks the API's routes for a seller address; the API has none.

### 1.3 Where the code assumes one seller

This is the work list for a second seller. "Mixes" means that the code would return or change another seller's data.

**Catalogue**

| Code | What it does | With a second seller |
|---|---|---|
| `ON_SALE_VARIANT`, `PUBLIC_PRODUCT` (`catalogue.rows.ts`) | A size is on sale when any active offer of an active seller exists | Right as a rule for "is anything on sale". It does not say whose |
| `SELLING_OFFER` (`catalogue.rows.ts`) | Takes the oldest active offer, whatever the seller's status | Picks a seller by age, and could pick a suspended one (F2). Cards, lists, price filters, search, related products, brands, collections, comparison, the wish list and purchase lists all read it |
| `toListingRow`, `toSummary` | One price for each size | A list would show and sort by the oldest seller's price |
| `list`, `load`, `transition`, `remove` in `product-admin.service.ts` | Every product; the staff view takes the oldest offer of each size with no seller condition | Mixes. Removing a draft removes every seller's offers with it (`ON DELETE CASCADE`) |
| `updateVariant`, `addPriceTier` | Read the store's own offer by `sellerId()` | Safe for the store, but cannot serve a seller |
| `removePriceTier` | Finds the price by its id alone | Mixes: would remove another seller's price |
| `publicationBlockers` | Asks for one price for each size | Cannot say whose offer is missing |
| `import.service.ts`, `media.service.ts`, `taxonomy.service.ts` | Products, codes, import files, pictures and categories of the whole store | Mixes for imports and pictures. Categories and brands are shared on purpose |
| `search.provider.ts` | Finds shared products | Safe: it holds no price and no seller |

**Stock, suppliers and delivery**

| Code | What it does | With a second seller |
|---|---|---|
| `reserveIn` (`stock.service.ts`) | Turns a product code into the oldest offer, active or not, and adds together lines with the same code | **Wrong stock is held** (F1) |
| `secure`, `release`, `commit` | Work on every hold of an order at once | One seller could not send or cancel its part alone |
| `list`, `untracked`, `get`, `adjust`, `listWarehouses`, `updateWarehouse` (`inventory-admin.service.ts`) | Every stock record and warehouse | Mixes. "Untracked" would call a size tracked when any seller tracks it |
| `track`, `setItem` (`inventory-admin.service.ts`, `suppliers.service.ts`) | Ask for `seller: { type: 'platform' }` | Safe for the store |
| Supplier lists and details (`suppliers.service.ts`) | The store's buying records and costs | Must never be shown to a seller |
| `reconcile` | Checks every record | Right for the operator only |
| `quoteBasket`, `check`, `optionsFor` (`delivery.service.ts`); `delivery-admin.service.ts` | One list of PIN codes, methods and charges; the whole basket is one parcel | Two sellers' goods would be weighed and charged as one parcel from one place |

**Cart, checkout, orders and payments**

| Code | What it does | With a second seller |
|---|---|---|
| `add` (`cart.service.ts`) | Takes a product code and uses `SELLING_OFFER` | The buyer cannot choose a seller. The cart's table can hold two offers of one size already (unique `cart_id, offer_id`) |
| `soldOffers` | A line is sold only while its offer is the selling one | A line of any other seller would read "no longer sold" |
| `state`, `effectiveMethod`, `amountsOf`, `pricingHashOf` | One delivery method, one charge, one total | No amount for each seller |
| `OrderWriter.write` | One order, one state, holds by product code | See F1 |
| `OrderTransitions` (all steps) | The whole order is packed, sent, delivered or cancelled | One seller's step would move the other's goods |
| `list`, `get`, `shipments` (`orders-admin.service.ts`); `list`, `get`, `receive` (`returns.service.ts`) | Every order, shipment and return, with the buyer's name and address | Mixes, personal data included |
| `refundPaid`, `refundReturn`, `refundHeld`, `forStaff`, `ordersNeedingAttention` (`payments.service.ts`) | Money by order | Does not say whose money is returned |
| `order_documents` | One summary for each order; the seller's name is `SITE_NAME` | One document cannot stand for two sellers |

**Everything else**

| Code | With a second seller |
|---|---|
| Quotations (`modules/quotes`) | A quotation has no seller. The staff list and details cover every quotation. `quotableSizes` in `quote.store.ts` chooses an offer by a third rule: the oldest active one, or else the oldest. One revision may name offers of several sellers. It would need one quotation for each seller, or stay a service of the store alone |
| Business prices (`price_tiers.audience`) | Belong to an offer, so each seller could have them. Which businesses are verified is decided once, by the store |
| Dashboard, customers, notes, reports (read from their contract on 22 December 2026, before their routes were built) | Count and list everything as the store's. Mixes everywhere. `STAFF_ROUTE_ROLES` has no idea of whose record it is |
| Audit log (`audit_events`) | Names no seller. Must stay with the operator, or gain a seller column for a seller's own view |
| Outbox and `notifications` | Messages name an order, never a seller. Nobody but the buyer is told anything |
| Demo and seed code | Uses the store's own seller record. Safe |

## 2. What a marketplace would need, in stages

The order matters. Each stage can be released with the store still single-merchant. The two constraints in section 1.2 stay until stage 9. The sizes are guesses for comparing stages, not estimates of time or cost.

| Stage | What | Relative size (a guess) | Works with today's data and API? |
|---|---|---|---|
| 0 | Approvals (section 3) | | Nothing changes |
| 1 | Make "one seller" explicit in the code | Small | Yes, entirely |
| 2 | Seller records, onboarding, moderation | Medium | Yes, new tables only |
| 3 | Seller portal, permissions, isolation | Large | Yes, new routes only |
| 4 | Seller-aware stock, warehouses and delivery | Medium | Yes, after a back-fill |
| 5 | Several offers for one size | Medium | Yes, if fields are only added |
| 6 | Orders split by seller, shipments for each | Large | **Partly.** See the stage |
| 7 | Commission and settlement ledger | Large | Yes, new tables only |
| 8 | Refunds, returns and disputes across sellers | Medium | Yes, after a back-fill |
| 9 | Payouts, reporting, pilot | Large | Yes. This is where the barriers are lifted |

General rules for every migration:

1. Add the column as nullable, back-fill it, check it, then make it required, in separate releases.
2. Rehearse on a restored copy of the real database, and time it.
3. Every existing row belongs to the store. The back-fill value is the platform seller's id, which the `catalogue` migration inserted.
4. Some tables refuse changes by trigger: `order_items`, `order_status_history`, `order_documents`, `return_items`, `stock_movements`, `audit_events`, quotation lines. **A back-fill of a new column on them would be refused.** Prefer designs that need none. If one cannot be avoided, the migration switches the trigger off and on again in one transaction, and that is recorded in an ADR.
5. Going back means switching a stage off, not removing its tables.

### Stage 1. Make the assumption explicit

- **Changes.** No table. `StockService.reserve` takes an offer id. One function chooses the offer of a size, and the catalogue, cart and stock use it. It checks the seller's status. `startPacking` refuses an order with more than one seller.
- **Back-fill.** None.
- **Compatibility.** Nothing visible changes.
- **Risks.** The hold statements are the most delicate code of the store. Change them only with their concurrency tests.
- **Tests.** The existing stock and order tests, unchanged. A new test that puts a second offer directly into the test database, with the constraint lifted inside that test alone, and shows that the offer that was priced is the offer that is held.
- **Depends on.** Nothing outside the code. It is worth doing even if there is never a marketplace.

### Stage 2. Onboarding and moderation

- **Adds.** `seller_applications` (business, state, reviewer, reason), `seller_agreements` (version, accepted by, time), `seller_members` (seller, user, role, state), `seller_checks` (kind, result, reference at the checking provider; no copy of an identity document). `sellers` gains states: applied, under review, approved, suspended, closed. Products gain `proposed_by_seller_id`, nullable.
- **Reuses.** `sellers.owner_business_id` exists, and business verification has the pattern to follow.
- **Rules.** Products stay shared: a seller proposes one, staff approve it, and a seller never edits the description that others sell under. Restricted categories stay closed to everybody.
- **Back-fill.** None; new product column empty means "the store's".
- **Compatibility.** New tables. `sellers_platform_only_check` stays in force, so an approved application still makes no seller.
- **Risks.** Personal and bank details of real people. Fake businesses. Duplicate products.
- **Tests.** Each state change, once, with a reason and an audit event; a refused application creates nothing; no step can be taken by the applicant for themselves.
- **Depends on.** Identity checks by an approved provider, the agreement, a retention rule, people to do the reviews.

### Stage 3. Portal, permissions and isolation

This stage decides whether the marketplace is safe.

**Who may act.** A seller's people get their rights from `seller_members`, not from `user_roles`. A role in `user_roles` applies to the whole store; a seller's must apply to one seller. Suggested roles: owner, catalogue, orders, finance (read only). The reserved `seller` value can stay unused. The seller is read from the database on every request, as business membership is today, and never taken from the request.

**Four layers of isolation.** Each must hold if another fails.

| Layer | How |
|---|---|
| Route | Seller routes are new and separate. No `/admin` route is opened to sellers. A new `@RequireSeller(...)` rule stands beside `@RequireStaff`; a route with no rule is refused already |
| Query | Every service function for a seller takes a `SellerScope` as its first argument, and its query contains `seller_id`. Another seller's record is a 404, as another account's is today |
| Relations | Child rows carry `seller_id` too, with foreign keys on the pair, so that a stock record of seller A cannot point at an offer of seller B |
| Database | Row-level security for the seller routes' connection, with the seller set for each transaction. The connection must not own the tables, or the rules do not apply to it. Prove this first with Prisma's connection pool |

**What a seller sees of a buyer.** Only what sending the goods requires: name, address and phone of its own open orders. No email address, no other orders, no notes, no search of customers.

**The staff matrix.** `STAFF_ROUTE_ROLES` gains staff roles for seller review, disputes and finance. The person who approves a seller is not the one who releases its money.

**Tests.**

- A table of every seller route, like the staff one, compared with the running router.
- For **each** route: seller A asks for seller B's record and gets 404; the list of A holds nothing of B; A cannot change B's record; and B's record is unchanged afterwards.
- The same calls by a buyer, a visitor, each staff role, a removed member and a member of a suspended seller.
- Totals, counts, search suggestions, exports, error messages and response times give nothing away about B.
- With the seller condition removed from a query on purpose, the database layer still refuses.

**Compatibility.** New routes only. **Depends on.** A security review by somebody outside the team.

### Stage 4. Stock, warehouses and delivery

- **Adds.** `warehouses.seller_id`; `inventory.seller_id` with the paired foreign keys; `seller_id` on `delivery_methods`, and `seller_serviceability` (seller, PIN code, active).
- **Back-fill.** Every warehouse, stock record and method becomes the store's. None of these tables refuses updates.
- **Uniqueness.** `warehouses.code` and `delivery_methods.code` are unique across the store and must become unique for each seller. An order copies the method's code, so old orders are unaffected.
- **Rules.** Only the offer's own seller changes its stock. A basket is divided by seller before it is weighed, and each part has its own delivery answer.
- **Compatibility.** `GET /delivery/check` can keep its shape for one offer. The answer for a cart needs a list by seller: a new field beside the old one.
- **Risks.** Overselling when a seller's own system also sells the goods. Wrong charges.
- **Tests.** All of `inventory.int-spec.ts` again with two sellers of one size; two buyers taking the last pack of A while B still has some; reconciliation for each seller.
- **Depends on.** Who delivers: the sellers, or the store for them.

### Stage 5. Several offers for one size

- **Adds.** Offers gain a moderation state. A setting records the rule that chooses the offer shown first.
- **The choice.** One pure function, with its reason recorded: for example lowest price including delivery, among active offers of active sellers with stock. The rule is written down, tested and explained to buyers and sellers. If the store favours itself, it must say so.
- **The cart.** `POST /cart/items` gains an optional offer id. Without it, the chosen offer is used, so today's website and any app keep working. A line keeps its offer; if another becomes the first choice, the buyer's line does not change.
- **Lists.** The price a list shows, filters and sorts by must be the chosen offer's. Today a list is worked out in the API process for at most 5,000 products (`LISTING_LIMIT`); with many offers this has to move into the database or a search engine.
- **Publication.** A product is public when any approved offer can be sold. `publicationBlockers` divides into checks of the product and checks of an offer.
- **Business prices, wish lists, purchase lists.** Business prices follow the offer. The two lists store a product or a size and need no change.
- **Back-fill.** The store's offers become approved.
- **Compatibility.** Fields are added: who sells, and the other offers. `price` stays and means the chosen offer.
- **Tests.** The choice for ties, suspended sellers, no stock and quotation-only offers; the price in the list, on the page, in the cart and in the order is that of one offer; `pricingHash` changes when the seller does (it does today).
- **Depends on.** Rules on how offers are ranked and shown, and on what must be stated about each seller.

### Stage 6. Orders split by seller, with their own shipments

- **Adds.** `seller_order_groups`: order, seller, state, goods, delivery, tax and total in paise; unique `(order_id, seller_id)`. A history table for its states. `shipment_items` (order line, packs).
- **No change to order lines.** A line already has its order and its seller, and that pair names its group. This avoids a back-fill that the database would refuse.
- **Changes.**
  - `shipments_order_id_key` goes; a shipment belongs to a group.
  - The trigger `shipments_move_forwards` allows "undelivered" only when the whole order is cancelled. It must look at the group.
  - The state of an order becomes a summary of its groups. The trigger `orders_keep_what_was_placed` and `ORDER_STATUSES` change with it.
  - Holds are named by group, not by order, so that each group is sent or cancelled alone.
  - The cart and checkout keep a delivery choice for each seller; `pricingHash` covers it and its version is raised.
  - One order summary for each group.
- **Back-fill.** One group for each existing order, with the order's own amounts and state: every order today has one seller. Holds of orders in progress keep their old name; the code accepts both until the last is closed.
- **Compatibility.** The database change is safe for old orders. **The API change is not fully compatible.** An order answer has one `shipment` and one `status`. With one group both stay true. With two, no single value is true. So: add `groups`, keep the old fields for orders with one group, and let only clients that understand `groups` place an order with several sellers. Otherwise it is `/api/v2`.
- **One payment.** One payment for the whole order can stay (`payment_attempts_one_payment_per_order_key`), if the approved provider can divide it.
- **Risks.** The largest change to working code in the plan.
- **Tests.** The amounts of the groups add up to the order, to the paisa; A sends while B cancels at the same moment; a payment that fails leaves no group behind; every old order reads the same before and after, compared row by row.
- **Depends on.** Who cancels what, who pays for delivery, and what documents each seller must issue.

### Stage 7. Commission and settlement ledger

- **Adds.** `commission_rules` (seller or category, rate in hundredths of a percent, fixed part, valid from and to), `ledger_accounts`, `ledger_transactions`, `ledger_entries`.
- **The ledger.**
  - Double-entry: the entries of a transaction add up to zero, and the database checks it.
  - Append-only, as `stock_movements` is. A mistake is corrected by a new transaction.
  - Every transaction names its cause (payment, group, refund, payout, fee) and is unique for it, so that a repeated message books once.
  - It is written in the same database transaction as the event it records.
  - A balance is worked out from the entries. A stored balance is only a copy that is checked.
- **Commission** is worked out once, when the order is paid for, from the rule in force then, and the rule's values are copied. Integer paise, with one stated rule for rounding.
- **Back-fill.** None, on purpose. An order of the single merchant is never a settlement. The ledger begins on the day the marketplace does.
- **Reconciliation, every day.** Provider's report against `payment_attempts` and `refunds`; those against the ledger; the ledger against what the bank received. A difference stops payouts of the sellers concerned and calls a person. **The first of these is missing today and is needed for one merchant as well** (F14).
- **Tests.** Any order of payment, refund and cancellation leaves the entries at zero; a message delivered twice books once; rounding over many small lines loses nothing; a deliberately altered report is found.
- **Depends on.** An accountant's approval of the accounts, tax treatment of the commission, the provider's settlement reports.

### Stage 8. Refunds, returns and disputes

- **Adds.** `refund_allocations` (refund, group, amount, how much commission goes back), `disputes` (group, opened by, reason, state, decision), `dispute_events`, `provider_chargebacks`.
- **Changes.** A return is for one group. A return today may name lines of the whole order; a request with two sellers' lines becomes two returns. A refund states whose money it is. The limit "no more than was received" stays for the payment and is added for each group.
- **Rules to decide.** Who decides a return and how long a seller has. What happens when a seller does not answer. Who bears a refund after the seller was paid: a reserve, the next payout, or a claim. Whether the commission is returned.
- **Back-fill.** Every existing refund and return belongs to the store's group. A new table for the allocation avoids changing `return_items`.
- **Compatibility.** Return answers gain fields.
- **Tests.** Part refunds of two groups at once never exceed the payment or a group; a chargeback after a payout leaves a debt that is visible; one seller cannot read another's dispute.
- **Depends on.** Consumer rules, the provider's chargeback process, staff to decide disputes.

### Stage 9. Payouts, reporting and a pilot

- **Adds.** `payout_accounts` (the provider's reference only, never an account number), `payouts`, `payout_items`, `provider_payout_events`.
- **Rules.** Payouts only through the approved provider. Two people release a batch. Money is held until the return period ends. A changed bank account waits and is confirmed another way. The provider's signed message says that a payout was made, as it does for payments.
- **Reporting.** Each seller's sales, fees and statements, from the ledger. The operator's totals with "the store's own" and "sold for others" apart: today's dashboard and reports show one total.
- **Then, and only then,** the two database barriers are replaced by the approved rules, and a few invited sellers start.
- **Tests.** Payout twice is one payout; a failed payout returns the balance; a sandbox month from order to bank report closes with no difference; a restore from backup and a second run pay nobody twice.
- **Depends on.** Every approval in section 3.

## 3. Approvals that come first

**This is not legal advice, and it does not say that anything complies.** It lists what qualified advisers must confirm for an Indian business. It was written from general knowledge and no legal source was checked. Names, rates and duties change.

A single merchant sells its own goods. A marketplace lets others sell and usually takes their money first. That can change what the business is in law.

| Question | Who confirms it | Blocks stages |
|---|---|---|
| Does the business become an e-commerce operator, with its own registration and returns under GST, and must it collect tax at source on sellers' sales? | Tax adviser | 2 to 9 |
| Must it deduct income tax from what it pays sellers? | Tax adviser | 7, 9 |
| Who issues which invoice: seller to buyer, store to seller for commission? | Tax adviser, accountant | 6, 7 |
| May it hold buyers' money for others at all? Does it need payment-aggregator authorisation, or must an authorised provider or an escrow account hold and divide it? | Lawyer, payment provider, bank | 6 to 9 |
| Which identity and business checks must sellers pass, who does them, and what may be stored? | Lawyer, provider | 2 |
| What does consumer law ask of a marketplace: seller details on the page, complaints officer, ranking rules, liability, returns? | Lawyer | 2, 5, 8 |
| What must be shown for packaged goods, and which products need certification? | Lawyer, product safety adviser | 2, 5 |
| What does data-protection law ask when buyers' details go to sellers? | Lawyer | 3, 6 |
| If there is foreign investment, may the business run a marketplace, sell its own goods on it, or both? | Lawyer | All |
| Seller agreement, buyer terms, insurance | Lawyer, owner | 2, 9 |
| Can the chosen provider divide payments, refund part of them, handle chargebacks, pay out and report? | Provider, in writing | 6 to 9 |
| Who reviews sellers and products, answers disputes, releases payouts and finds fraud, and at what cost? | Owner | 2, 8, 9 |

Open decisions of the single-merchant store come before these: the payment provider (D5), tax (D6), the legal entity (D12), returns and refunds (D8, D9).

**Nothing in section 2 may be built or switched on before a separately approved project phase with compliance, provider and operational review.** That includes hidden routes, test sellers on a real site and a payout "only for trying out".

## 4. Mobile apps

### 4.1 What helps today

- Prices, stock, delivery, order states and payment are decided by the API. An app would copy no rule.
- Lists have pages, errors have stable codes, amounts are whole paise with a currency, and times are UTC.
- `POST /orders` has an idempotency key, so a lost connection does not make a second order.
- Browsing needs no sign-in and no cookie.
- An app can use the same public address as the website: the web server passes `/api` on (`apps/web/server/api-proxy.ts`).

An app that keeps cookies could probably use the API as it is: `CsrfGuard` accepts a request without an `Origin` header if the cookie and the form token fit. That was read, not tried. It is not recommended: it ties an app to rules made for browsers, and the session would end after a day without use.

### 4.2 What stands in the way

| Subject | Today | What is needed |
|---|---|---|
| Sign-in | A cookie. Every change needs a form token (`csrf.guard.ts`), signing in too | See 4.3 |
| Length of a session | A customer's ends after 24 hours without use and after 30 days in any case (`SESSION_IDLE_MINUTES`, `SESSION_ABSOLUTE_DAYS`) | Limits of their own for apps, and a list of signed-in devices |
| A visitor's cart | Found by a cookie (`cart.controller.ts`) | The same token in a header. Only its hash is stored already |
| Paying | The answer is a path on the website. The way back is a page that asks for a sign-in in the browser (F10) | An app return address from a fixed list. The app then asks the API for the order's state. It never believes the return itself |
| Links in emails | Lead to the website: `/verify-email`, `/reset-password`, `/account/orders/…` | Association files under `/.well-known/`, so that a phone opens the app. The website stays the answer where no app is installed. An opened link must still change nothing by itself |
| Push messages | None. `notifications` allows one message for each event | A table of devices, a choice by the buyer, one row for each event **and channel**. Texts without personal details. Removed at sign-out |
| Closing an account | Not possible for its owner (known issue 23) | Both large app stores have asked for this in apps with accounts; check the rules in force (F11) |
| Payment rules of the stores | | Physical goods are normally paid for outside the stores' own payment systems. Check both stores' rules when the project begins |
| Working without a connection | Cart answers are never kept | Read-only copies of lists and products, marked as possibly old. No price, stock or order state is shown from a copy as current. No order is queued |
| Repeating a request | Only `POST /orders`, and accepting a quotation, can be repeated safely (F9) | The same key on the other routes that add |
| Pages of a list | By page number. A new record moves the others, so endless scrolling can repeat or miss one | A cursor beside the page number for orders, returns and quotations |
| Pictures | One size, up to 2 MB (F17) | Smaller sizes, and an address for each in the answer |
| Changes to the API | Fields are only added, by convention. New values of a list are not covered (F6) | See 4.4 |
| Rate limits | By network address (F12) | By account or device after sign-in, and by address before it. Counters shared between API processes |
| Description of the API | Off in production, with shapes written out in place and unnamed (F16) | A file for each release, with named shapes, from which the app's code is made |
| Texts of policies | Pages of the website only (F18) | A route, or a web page opened in the app |

### 4.3 Sign-in for apps, beside the website's

- **Same table, same token.** `sessions` gains `client_kind` (`web` or `app`), a device name and the app's version. Existing rows are `web`. No JWT: ending a session works at once.
- **New routes** to sign in and to give the authenticator code. They answer with the token in the body and set no cookie. The website's routes never put a token in a body.
- **The token** is sent as `Authorization: Bearer …` and kept in the phone's protected storage.
- **One kind of proof for each request.** With a bearer token the form token is not asked for, because a browser never adds that header by itself. A request with both a cookie and a bearer token is refused. A `web` token is refused in the header and an `app` token in the cookie.
- **Staff cannot sign in to the app.**
- **Everything that ends sessions today** (new password, two-step reset, suspension) ends app sessions too. It works on the account, so it needs no change.

### 4.4 Versions of the API

Proposed rules, to be agreed before the first app is released:

1. In `/api/v1`, fields and routes are only added. A field is never removed, renamed, made optional or given another meaning.
2. A new value in a list of values (a state, a reason, a code) counts as a break unless apps were built to show an unknown value sensibly. The app is built so from the first day, and a test proves it.
3. A break is `/api/v2`, beside v1. V1 stays for a stated time, announced in the answers and in the app.
4. The app sends its version. The API can answer "please update", with a code of its own. This must be in the **first** release, because it cannot be added to phones afterwards.
5. A test compares the contracts with those of the last release and fails on a break.

### 4.5 Stages

| Stage | Content | Tests before it ships |
|---|---|---|
| M0 | Approvals: store accounts, privacy texts, provider's rules for apps. Choose Flutter or React Native | |
| M1 | The API: app sign-in, cart token, version rules, "please update", described shapes, safe repeats | Every buyer route with a bearer token; cookie and token together refused; web sign-in unchanged; the access tests again for both kinds |
| M2 | An app to browse: categories, search, product, delivery check | Unknown values, no connection, large text, screen reader, an old phone |
| M3 | Account, cart, checkout, payment and orders | Payment with the app closed halfway, return without payment, payment without return, a lost answer after "place order", a visitor's cart after sign-in |
| M4 | Business account, quotations, saved lists, returns | A price for businesses never kept after sign-out |
| M5 | App links and push messages | Links with and without the app; no personal detail on a locked screen; no message after sign-out |
| M6 | A small group first, then the stores | The oldest supported version against each new API release |

The choice between Flutter and React Native does not change the API. React Native could use the schemas of `packages/contracts` directly, because they are TypeScript. Flutter would need code made from the API description. That is an advantage for React Native here, not a decision.

An app does not need the marketplace, and a marketplace does not need an app. If both are wanted, the order answer of stage 6 should be agreed **before** the first app is released.

## 5. Findings

What the review found in today's code. "Today" is the effect on the store as it is; "Later" is the effect on a marketplace (M) or an app (A). **None of them lets one buyer see another's data, and none makes a wrong charge while there is one seller.**

| # | Finding | Where | Today | Later |
|---|---|---|---|---|
| F1 | The offer that is priced and the offer whose stock is held are chosen by two different rules. The cart takes the oldest **active** offer. The hold takes the oldest offer of the product code, **active or not**, and adds lines with the same code together. Quotations choose by a third rule, and an order from one is held by product code too. Each size has one offer, so they agree | `SELLING_OFFER` in `catalogue.rows.ts`; `merged` and `reserveIn` in `stock.service.ts`; called by `order-writer.ts` with product codes | None | High (M) |
| F2 | `SELLING_OFFER` does not check the seller's status; `ON_SALE_VARIANT` does | `catalogue.rows.ts` | None | Medium (M) |
| F3 | An order line keeps the seller's id and not the name, although PROJECT_PLAN section 11 says that lines copy the seller. The order summary's seller is the setting `SITE_NAME`; the seller record says "The store" | `order_items`; `captured` in `order-transitions.ts`; migration `catalogue` | Low | Medium (M) |
| F4 | ADR 0010 and DATA_MODEL call the later work additive. Holds, the one shipment, the one delivery choice and the single order state must be changed. `shipment_items`, named in the original architecture, does not exist | Section 2, stages 1, 4 and 6 | Low: documents | Medium (M) |
| F5 | The seller of a shipment is that of the order's first line, with no check that all lines agree | `startPacking` in `order-transitions.ts` | None | Medium (M) |
| F6 | Nothing notices a contract change that breaks an installed client. Phase 10 adds two states to `SHIPMENT_STATES`, which buyers' order answers carry. The website is released together with the API; an app would not be | `packages/contracts/src/fulfilment.ts`; no such test exists | None | High (A) |
| F7 | The bearer header is planned and not built. ADR 0016 says that the form-token checks "apply to cookie sessions only", while the guard applies them to every change on every route that does not opt out | `readToken` in `session.service.ts`; `csrf.guard.ts` | Low: wording | High (A) |
| F8 | A customer's session ends after 24 hours without use. The settings do not tell kinds of client apart | `env.schema.ts`, `session.service.ts` | None | Medium (A) |
| F9 | Some requests that add have no idempotency key: adding to a cart, ordering again, putting a list in the cart, adding to a list, asking for a quotation. If the answer is lost and the request is sent again, packs or quotations are doubled. The buyer sees the cart before ordering, so nothing is charged unseen | `cart.controller.ts`; `saved.controller.ts`; `quotes.controller.ts` | Low | Medium (A) |
| F10 | Starting a payment accepts no return address. The page for coming back begins with `requireUser`, so a buyer who came from an app would be asked to sign in again in the browser | `paymentStartSchema`; `payment-result.tsx`; `simulator.service.ts` | None | High (A) |
| F11 | The owner of an account cannot close it. Orders keep names and addresses and cannot be deleted | Known issues 23 and 53 | Medium: privacy | High (A) |
| F12 | Limits count by network address and in one process's memory. Phones of one mobile network can share an address, and the strict limit is 10 sign-in requests a minute for all of them together. This applies to phone browsers now | `app.module.ts`; `AUTH_RATE_LIMIT_MAX_REQUESTS`; known issues 2 and 40 | Medium, once there is real traffic | High (A) |
| F13 | One row for each event in `notifications`: an email and a push message for the same event cannot both be recorded | `notifications_outbox_event_id_key`; `sendOnce` in `order-mailer.ts` | None | Low (A) |
| F14 | Stock is checked against its history. **Payments are not checked against the provider's report.** The original architecture asks for daily reconciliation. A message that never arrives would go unnoticed | Only `StockService.reconcile` exists | **High before any live payment.** None with the simulator | High (M) |
| F15 | Lists are filtered in the API process, for at most 5,000 products | `LISTING_LIMIT` in `catalogue.service.ts`; known issue 37 | Low | High (M) |
| F16 | The API description is off in production, is kept as no file, and its shapes have no names | `openapi.ts`; `env.schema.ts` | None | Medium (A) |
| F17 | Each picture has one size, of up to 2 MB | `media.service.ts`; `MEDIA_MAX_BYTES` | Low: slow on phones | Medium (A) |
| F18 | The terms and policies a buyer accepts are pages of the website; no route gives them | `routes/policy.tsx` | None | Low (A) |

Worth doing without waiting for either project: **F14** before live payments, **F12** before real traffic, **F11** with the privacy policy, and **F1** with F2 and F5 as one small, well-tested change.
