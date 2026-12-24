# 0022. Business purchasing and quotations as built

Date: 22 December 2026. Status: Implemented in Phase 9; owner review pending. Builds on [0016](0016-authentication-as-built.md) (business accounts and their verification), [0017](0017-catalogue-as-built.md) (prices kept for verified businesses), [0020](0020-cart-checkout-and-orders-as-built.md) (the cart, the checkout and the order), [0021](0021-payments-and-order-lifecycle-as-built.md) (payment and the life of an order) and [0007](0007-outbox-and-jobs.md) (the outbox), and keeps to [0010](0010-marketplace-boundaries.md).

## Context

Phase 9 gives a business buyer two things. A member of a verified business is charged the prices the store keeps for businesses, in the same cart and checkout as everybody. And any buyer can ask for a quotation, by product code or in words, which sales staff answer with revisions; the buyer accepts one, and the acceptance becomes an order that is paid for like any other, or goes to staff to arrange.

The phase offers no credit, no financing, no payment on account, no contract with a seller and no commercial terms that the owner has approved. This record states what was built and the rules later phases must keep.

Business decisions that were open when the phase began were taken at a recorded default. Each can be changed without a new design:

- **D30** (terms of a quotation): none are approved. Every quotation carries one constant set of sentences, version `draft-1`, shown under the heading "Draft terms, not yet approved by the business owner". They say only what the store does today: prices for one pack, a date until which the quotation can be accepted, no tax shown, payment in full and in advance through the store's checkout, delivery to the PIN code stated, goods subject to stock. They promise no delivery time and give no credit.
- **D31** (who may write quotations): sales staff and administrators (`staff_sales`, `admin`). Order and support staff may read them.
- **Who may ask** (no decision number): any signed-in customer, whose email address is verified because signing in requires it. A verified business is not required. The owner may narrow this to verified businesses; it is one check in `QuotesService.request`.
- **D6** (tax) stays undecided: a quotation shows no tax and says that it is not a tax invoice, as an order does.
- **How long a quotation may run**: at most 30 days (`QUOTE_MAX_VALIDITY_DAYS`), and a request has at most 50 lines (`QUOTE_MAX_LINES`). Both are settings.

## Decisions

### 1. A request names no price, and belongs to the account that made it

- `POST /quotes` takes a delivery PIN code, a note and lines. A line is a product code with a number of packs, or a description in words with a number of packs. No field carries a price, a total, a status or a business.
- A product code must be that of a size the public may see (`PUBLIC_PRODUCT` and the new `LISTED_VARIANT`), with an offer. A size sold on quotation only, out of stock or shown as unavailable is accepted. An unknown code and the same code twice are refused, with the line named. A size's minimum and step are rules of the cart and are not applied to a quotation.
- The quotation is made for the buyer's verified business when the buyer is an active member of an approved one (`BusinessService.buyerStanding`), and for the buyer alone otherwise. The request cannot name a business.
- Every read and every change by a buyer has `requester_id` in the query. Another account's quotation is a 404 on every route.
- The route is rate limited as sign-in is, because a stranger with an account could otherwise fill the staff queue.

### 2. Staff answer with revisions; a draft is theirs alone

- A quotation has revisions numbered from 1. A revision is `draft`, `published` or `superseded`. A quotation has at most one draft and at most one published revision (two partial unique indexes).
- `PUT /admin/quotes/:id/draft` writes the draft of the next revision and replaces the one that was there. It names the last day the quotation can be accepted, a note to the buyer, a delivery method with its charge or "to be arranged", and lines with the price of one pack. **Line totals and totals are worked out by the server** (`quote.pricing.ts`, pure); the request names none.
- A price is whole paise above zero. Zero, a negative amount and a fraction of a paisa are refused by the contract, by the service and by a CHECK of the table. A delivery charge is whole paise and may be zero, which is a charge of nothing that staff chose; "to be arranged" is no charge at all and is never worded as free.
- A catalogue line of a revision copies the size as it was (code, title, pack, the offer, whether it is sample data, and what an order line needs). A described line has only its words. The supplier's cost is in no shape, for staff or buyer.
- **A buyer is never sent a draft**: not in the quotation, not in the list of revisions, not by its number (404), and not in an email.
- `POST /admin/quotes/:id/publish` names the draft's number and its `updatedAt` as the page showed it. A draft that was changed since is refused (`CONFLICT`). Publishing needs at least one line and a date that has not passed; it copies the terms in force, works out the hash, supersedes the revision before it, and makes the quotation `quoted`, in one transaction.
- **A published revision never changes.** A trigger lets only its state go from `published` to `superseded`, and refuses any change to its lines. A correction is a new revision.

### 3. The validity date is a day in India

- Staff choose a calendar day (`YYYY-MM-DD`). The quotation can be accepted until the end of that day at Indian time, which is stored as an instant. The day must be between today and `QUOTE_MAX_VALIDITY_DAYS` from today, checked when the draft is saved and again when it is published.
- A quotation that is `quoted` and whose date has passed becomes `expired`: by the worker's sweep (`QuoteSweeper`, at the pace of the orders sweep), and by any read, acceptance, refusal or request for changes that meets it first. Expiry is committed in a step of its own, so that the refusal `QUOTE_EXPIRED` does not undo it. Expired is final.

### 4. The hash of a revision, and what "still valid" means

- When a revision is published the server stores `content_hash`: SHA-256 over everything a buyer agrees to (the quotation, the revision number, the last moment, every line with its price and total, the delivery method and charge, the totals, the terms and the note).
- The buyer's page is sent the revision number and the hash and sends both back with the acceptance. Another number or another hash is `QUOTE_REVISION_STALE`: the buyer was looking at something that is no longer in force.
- Before an acceptance the server reads the stored revision again and checks it (`revisionProblem`): every price above zero and in whole paise, every line its quantity times its price, the totals the sums of their parts, and the hash the one those figures give. A revision that fails is refused with `QUOTE_INVALID`, the buyer's page says that the store must send a new revision, and the staff page says the same (`needsNewRevision`). The database's triggers already refuse such a change; this check is for a change made past them.

### 5. Accepting: one transaction, once

`POST /me/quotes/:id/accept` carries an `Idempotency-Key`, the revision number, the hash, the outcome the buyer was shown, one of the buyer's own addresses, optionally a billing address and a purchase-order reference, and the buyer's tick. It names no amount. In one transaction, modelled on `OrdersService.place`:

1. The attempt is filed (`idempotency_keys`, scope `quote.accept`). The same key again answers with the first answer and the header `Idempotent-Replayed: true`; the same key for another request is `CONFLICT`.
2. The quotation's row is locked, with the requester's id in the query.
3. It must be `quoted` (`QUOTE_NOT_OPEN`, or `QUOTE_EXPIRED` for one that has expired), the revision named must be the one in force with its hash (`QUOTE_REVISION_STALE`), and its date must not have passed (`QUOTE_EXPIRED`).
4. A quotation made for a business needs the requester to be an active member of that business, and the business to be approved, now (`QUOTE_COMPANY_ACCESS`, 403).
5. The stored figures are checked (section 4).
6. The outcome is worked out again and compared with what the buyer was shown (`QUOTE_CHANGED` when it differs). The delivery address must be the buyer's own (404) and in the PIN code the quotation was made for (422, `PIN_MISMATCH`).
7. For an order: every catalogue line must still be a size on sale (`QUOTE_LINE_UNAVAILABLE`, with the line named) and the stock must be there in full (`INSUFFICIENT_STOCK`, which never says how many packs there are). The order is written by `OrderWriter`, the same code `place` uses, which holds the stock with `StockService.reserve`.
8. The quotation is closed by a conditional update (`WHERE status = 'quoted' AND current_revision_no = …`), with its history row and the outbox event.

A refusal leaves nothing behind: no order, no hold, no idempotency row. Two acceptances at the same moment wait for each other at the row lock; one succeeds and the other finds the quotation accepted.

### 6. An order, or a hand-over to staff

- **An order** is made when the store's own checkout could take all of it: every line is a size of the catalogue with a stock record, a delivery method and its charge are quoted, the method is still switched on, and the PIN code is still delivered to. The order's lines are the revision's lines at the **quoted prices**; its delivery charge is the quoted one. It records `quote_id`, `quote_revision_no`, `po_reference` and, for a business quotation, `business_id`. It waits for payment and is paid for, packed, sent and returned exactly as any order is ([0021](0021-payments-and-order-lifecycle-as-built.md)). Nothing in Phase 9 marks anything as paid.
- **Assisted review** is every other case: an item described in words, a size with no stock record (decision D24), delivery to be arranged, a method or a PIN code that is no longer served. The quotation becomes `accepted` with the outcome `assisted_review`, the address and the reference are kept on the quotation, **no order is placed, no stock is held and nothing is charged**. Staff find it in the queue ("to follow up") and record that they took it up (`review-handled`, with a note that only staff read).
- The buyer is told which of the two it will be before accepting (`acceptance.expectedOutcome` with the reasons in words), and the acceptance is refused if that has changed in between.
- A size sold on quotation only can be ordered through an accepted quotation when it has a stock record. That is the purpose of the sale mode.
- An order made from a quotation is not "the cart's open order": the cart and the checkout ignore it, so buying from the cart and accepting a quotation do not block each other.

### 7. When the order of a quotation is not paid for

- If the order is cancelled or lapses **before any payment**, the quotation goes back to `quoted` in the same transaction, with the history entry "order closed unpaid", and can be accepted again while its date has not passed. A second acceptance makes a second order.
- The orders module does not depend on quotations for this. `OrderTransitions.closeUnpaid` calls `OrderHooks.closedUnpaid`, and the quotes module registers a listener.
- An order that was paid for and then cancelled leaves its quotation `accepted`. The money goes back by the order's own rules.
- A quotation has at most one order that stands (partial unique index on `orders.quote_id` for orders that are neither cancelled nor lapsed), and `quotes.order_id` is unique.

### 8. The states of a quotation

`submitted` → `quoted` ⇄ `changes_requested`; `quoted` → `accepted`, `declined` or `expired`; `submitted`, `quoted` and `changes_requested` → `withdrawn` (by the buyer) or `closed` (by staff, with a reason); `accepted` → `quoted` only by section 7. A trigger refuses every other step, any change to the acceptance while the quotation is accepted, and deletion (SQLSTATE `QUO01`). `quote_items` (what was asked) and `quote_events` (the history) are append only.

### 9. Prices for verified businesses in the cart and the checkout

- For whom a cart is priced is worked out on every read, never stored: `business` for an active member of an approved business, `all` for everybody else, a visitor included. The cart and the checkout say so (`buyingAs`).
- A business buyer's line is charged the lower of the price for everybody and the price for businesses at its quantity, and the line says when it is a business price (`businessPrice`). Nobody else is ever sent such a price: `GET /catalogue/products/:slug/business-prices` answers a visitor, a customer and a member of a business that is waiting, rejected or suspended with no prices at all, and is never cached.
- `pricingHash` covers the audience and the business (`order/2`). A buyer whose business is suspended between seeing the checkout and placing the order gets `CHECKOUT_CHANGED`, the cart is priced for everybody at once, and the existing "the price has changed" notice says what the price was.
- An order placed by a business buyer records the business, whether or not a business price applied: a member of a verified business buys for it. There is no way to buy privately while being one; the owner may want one later.
- Order shapes gained the purchase-order reference, the quotation and the business's name. They are the order's own columns and copies; no shape lost a field.

### 10. Messages to the buyer

- Four emails, each from an outbox handler through `MailService`: the request was received; a quotation is ready (for every revision that is published, with its total and the date until which it can be accepted); the quotation was accepted (with the order's reference and the address to pay at, or that staff will be in touch and nothing was charged); the request was closed by staff (with the reason).
- Each is recorded in `notifications` by the event's id (`quote_id` is a new column), so that a handler that runs twice sends one email. No email states a delivery time.

### 11. Who may do what

| Action | Roles |
|---|---|
| Ask, read, accept, decline, ask for changes, withdraw | the account that asked |
| Read the queue and a quotation | `staff_sales`, `staff_orders`, `staff_support`, `admin` |
| Write a draft, publish, close, record a follow-up | `staff_sales`, `admin` |

- The lists are `QUOTE_READ_ROLES` and `QUOTE_WRITE_ROLES` of `packages/contracts/src/quotes-admin.ts`, used by the API and by the pages.
- Each staff step writes an audit event (`quote.draft_saved`, `quote.revision_published`, `quote.closed`, `quote.review_handled`) with the quotation's reference, revision numbers and amounts. The reason for closing is in the audit data; the follow-up note and every contact detail are not.
- Staff see the requester's name and email address, which the work needs, and the delivery address of an assisted acceptance.

## Consequences

- The Phase 9 gate can be shown without an external account: a business is verified, asks, is quoted twice, accepts, and pays through the simulator; and each way of accepting wrongly (expired, stale, twice, another account, a suspended business, altered figures, no stock) is refused with a code of its own.
- The terms are a draft until the owner approves a wording. A new wording is a new version of the constant in `quote.terms.ts`; revisions already published keep the copy they were published with.
- An assisted acceptance is a promise to get in touch and nothing more. How such an order is then placed and paid for is not built: staff would send a new quotation that can become an order, or the owner decides on another way.
- A quotation's price is not checked against the catalogue's price or a supplier's cost. Staff see the ordinary and the business price of a size beside the line they are pricing, and the audit log records who published what.
- There is no quotation for a visitor without an account, no attachment, no message thread, no approval by a second member of the business and no shared view for other members of the business: a quotation belongs to the account that asked.
- Tax remains to be built once D6 is decided. The revision's totals have a tax amount that is always zero, and the hash covers it, so that a later version can carry one.

## Differences from the plan and the brief

- The first data model had `quotes.current_revision_id` and one `quote_items` table for requests and revisions. Built: `current_revision_no`, and two tables, `quote_items` (what was asked, append only) and `quote_revision_items` (what was quoted, fixed once published), because their rules differ.
- The first API contract had `POST /quotes/:id/accept` for "Business" only, naming a `revisionId`. Built: the routes are under `/me/quotes`, any signed-in buyer may accept their own quotation, and the acceptance names the revision's number and hash.
- `orders.quote_id` is not unique: a quotation whose order closed unpaid can be accepted again. One standing order for a quotation is a partial unique index instead.
- The new columns of `orders` are protected by a trigger of their own (`orders_keep_their_quotation`), so that the function Phase 10 replaces (`orders_keep_what_was_placed`) was not touched.
- The delivery address must be in the quotation's PIN code for both outcomes, not only for an order: a quotation is priced for a place.
- `GET /quotes/rules` (public: the limits and the terms a quotation would carry) and the staff page's `rules`, `terms`, `deliveryMethods`, `acceptancePreview` and `needsNewRevision` were added for the pages.
- `OrderWriter` and `OrderHooks` are new parts of the orders module: the first is the half of `place` that writes an order and holds its stock, moved out so that an acceptance writes an order with the same code; the second lets another module hear that an order closed unpaid.
