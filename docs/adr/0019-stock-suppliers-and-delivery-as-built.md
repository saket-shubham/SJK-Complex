# 0019. Stock, suppliers and delivery as built

Date: 20 December 2026. Status: Implemented in Phase 6; owner review pending. Carries out [0006](0006-inventory-concurrency.md), builds on [0017](0017-catalogue-as-built.md) and [0018](0018-discovery-as-built.md) (whose delivery check it extends), and keeps to [0010](0010-marketplace-boundaries.md).

## Context

Phase 6 gives the store three things it did not have: a count of what it holds, a record of whom it buys from, and a configuration of where and how it delivers and at what charge. Phase 7 will build the cart and checkout on the first and the third. This record states what was built and the rules later phases must keep.

## Decisions

### 1. Three numbers for each size in each warehouse

- A stock record (`inventory`) belongs to one offer and one warehouse and holds **packs on hand** and **packs reserved**. What can be sold is the first minus the second. It is worked out wherever it is needed and stored nowhere, so it cannot disagree with the other two.
- Quantities are packs, the unit a price is for.
- The database refuses a record whose reserved number is below zero or above the number on hand (`inventory_non_negative_check`). Nothing in the application can make stock negative, whatever its own checks miss.
- A warehouse is a place stock is counted in. It has a code that never changes, a name, a PIN code and a status. Stock in a warehouse that is "not in use" counts for nothing: it cannot be held and the store does not count it. No customer sees a warehouse.

### 2. Holding stock: locks first, then a conditional update

`StockService` is the only code that reserves, releases, sells or expires stock. Phase 7 calls it; no route of Phase 6 reserves anything.

- **`reserve`** takes a reference (what the hold is for) and lines of product code and packs. In one transaction it locks the stock rows it may draw on with `SELECT … ORDER BY id FOR UPDATE`, then reads them. Two requests for the same stock therefore run one after the other and the second sees what the first left. Rows are always locked in the order of their ids, so two requests for the same sizes in a different order cannot deadlock.
- Every line is settled against the locked figures before anything is written. **A request is held whole or not at all.**
- The change is still `UPDATE inventory SET reserved = reserved + $n WHERE id = $id AND on_hand - reserved >= $n`. Zero rows changed is a refusal. Together with the CHECK of section 1 that makes three defences. The lock and the conditional update each stop an oversell alone: when Phase 6 was checked, each was taken out in turn and the tests of simultaneous requests still passed (without the lock, only the test of one reference asking from eight places at once failed, which the lock also serves); with both taken out, four of those tests failed. The CHECK is the last line: the database refuses the row, as an error and not as a tidy refusal.
- A refusal is `INSUFFICIENT_STOCK` (409) naming each product code that could not be held, as `INSUFFICIENT` or `NOT_TRACKED`. **It never says how many there are.**
- A hold has a reference and is named by it. Asking again with the same reference and the same lines changes nothing and answers as the first time did. The same reference with other lines is refused (409), not merged.
- One line is held in one warehouse: the first warehouse in use, in the order of the stock records' ids, that has enough by itself. **A line is not split across warehouses** (known issue 43). With one warehouse this cannot matter; Phase 12 or a second warehouse must decide the rule.
- A hold lasts `STOCK_RESERVATION_TTL_SECONDS` (15 minutes unless set) or the time the caller gives.

### 3. Giving stock back happens once

- A hold is `active`, then exactly one of `released` (cancelled), `expired` (ran out of time) or `committed` (sold).
- All three are closed by the same statement: it selects the holds that are still `active`, locks them, and marks them closed. Whoever asks second finds nothing to close. **Stock is given back once, however often and however concurrently it is asked for.**
- `released` and `expired` lower the reserved number. `committed` lowers the reserved number and the number on hand together: the packs have left.
- The worker expires overdue holds every `STOCK_SWEEP_INTERVAL_MS`, at most 200 in one transaction, skipping rows another sweep has locked. Two workers can run at once.
- **One wrong record does not stop the sweep.** If a stock record's reserved number does not cover its holds (which only a change made around `StockService` can cause), giving its holds back would break the CHECK and the database refuses the whole transaction. The sweep then takes the stock records one at a time, each in a transaction of its own: the others' holds are given back, and the wrong record is left exactly as it is and reported at error level, by id, once for each run of the worker. Its holds are given back at the first sweep after it is put right.

### 4. Every change is a line of history, and the history is checked

- `stock_movements` gets one row for every change, in the same transaction as the change: the opening quantity, each adjustment by staff with its reason and note, each hold made, released, expired or sold. A database trigger refuses any update or delete of the table.
- The sum of a record's movements must equal its two numbers, and the packs of its active holds must equal its reserved number. `StockService.reconcile` checks every record in one query. The worker runs it every `STOCK_RECONCILE_INTERVAL_MS` (an hour unless set) and logs a difference at error level, with ids only. Staff see the same check on a stock record's page and at `GET /admin/inventory/reconciliation`.
- A difference means a bug or a change made in the database by hand. It is reported, never repaired automatically. There is no screen for putting such a record right yet (known issue 50).

### 5. Staff change stock only with a reason

- Staff add packs, take packs off, or set the record to a counted number. Each needs one of seven reasons (received, corrected after a count, damaged, lost, returned to a supplier, returned by a customer, other) and a note of 5 to 300 characters. The reasons a movement can carry for the system's own changes ("held back", "sold") cannot be given by a person.
- An adjustment locks the record, cannot take it below what is held for orders, writes the movement and the audit event, and commits them together. The audit event records the numbers before and after.
- A low-stock level can be set for each record. A record is "low" when what can be sold is at or below it; a level of 0 means "never". **It is a mark for staff.** A low record is still told to customers as in stock.
- Stock, warehouses, supplier records and the delivery configuration are for inventory staff (`staff_inventory`); an administrator passes every check, as everywhere.

### 6. What the public is told about stock

- A product page learns one word for each size on sale: `in_stock`, `out_of_stock` or `not_tracked`. It is worked out from the stock in warehouses that are in use. **No number is sent or shown anywhere**, and no card, list or search result carries the word.
- A size with no stock record is `not_tracked`: the page says the size is on sale and that the store keeps no stock record of it. It does not guess.
- **Being out of stock does not hide a product.** `PUBLIC_PRODUCT` is unchanged. The page says "Out of stock" and still shows the price.
- The stock of a sample product is sample stock, and the page says so.
- **A size without a stock record cannot be reserved.** Whether such a size can be ordered at all is a business decision for Phase 7 (D24).

### 7. A supplier is a record for buying, and nothing else

- `suppliers` holds a name, an optional contact and notes, and a status: waiting for approval, approved, suspended. `supplier_items` links a supplier to an offer with the supplier's own code, the days it usually needs and what one pack costs.
- **A supplier is not a seller.** Adding or approving one creates no account, no seller record and no offer; there is no page a supplier could sign in to; nothing about a supplier, a cost or a lead time is in any public answer. A test checks each of these.
- Inventory staff keep the records. **Only an administrator approves or suspends**, with a reason that goes into the audit log (D23). Only an approved supplier takes a new size.
- The contact's name, email address and number are personal data. They are stored on the supplier and nowhere else: the audit event of a change lists which fields changed and never what they hold.
- The days a supplier needs are a note for buying. They are never shown to a customer and are no delivery time.

### 8. Delivery: areas, methods and charges, all set by staff

- A PIN code belongs to an **area** (`zone`), a name staff choose for PIN codes that share charges. PIN codes are added several at a time for one place, and switched off individually; one that is on the list already is never overwritten by adding it again.
- A **method** has a name customers see, an optional heaviest parcel and longest parcel, and a status. A **charge** is set for one method, one area and an order value from which it applies. A charge of zero is a deliberate "no charge".
- **A method is offered to a PIN code only when it is offered at all and has a charge for that PIN code's area.** With no charge set, the store says that none is set. It never says that delivery is free, and the word "free" appears nowhere.
- A size can carry a packed weight and a longest side. The check compares them, times the fewest packs that can be ordered, with each method's limits and answers `yes`, `too_heavy`, `too_long`, or `unknown` when the method has a limit and the size has no figure. `unknown` is said in words, not hidden.
- The size asked about is read through `PUBLIC_PRODUCT`. A code that is not public gets the answer for the place alone, the same as a code that does not exist.
- **No delivery time is stored, configured or shown.** There is no column for one. D7 still stands.
- The store answers "we deliver there" from `serviceable_pincodes` only, as since Phase 5.

### 9. Sample data, all of it labelled

Seeded only where demo data is allowed, and never overwritten once there:

- a warehouse `DEMO-WH`, with stock of every sample size but two that are left without, to show what the store says then; two sizes with none; two that are low;
- packed sizes for the sample sizes, one left without, two too long for the sample parcel carrier;
- two delivery methods with charges for the sample area `demo-city`;
- two suppliers whose names begin "Demo supplier", one approved with three sizes, one waiting, neither with a contact;
- a seventh demo account, inventory staff.

A page that shows any of these says "Demo" beside it. That includes the audit log: an entry that names a product code carries a mark when the product is sample data (`demoMark` in `packages/contracts/src/audit.ts`), and the page says "Demo product" beside the code. The link crawl of the browser tests found the gap, when a test put a sample size on a supplier's record; the entry for a new size of a product (Phase 4) carries the mark as well.

### 10. Stock movements are read on the record, not at an address of their own

The preliminary API contract listed `/admin/stock-movements`. As built, a record's history is part of `GET /admin/inventory/:id`, paged. A history is only ever read for one record, and one request then draws the page.

## Consequences

- No new service and no new package. Three settings were added, each with a default.
- The public product shape gained `availability` on each size on sale; the delivery check gained `methods`, and takes an optional `sku` and `quantity`. Nothing was removed.
- A product whose size has a stock record or is on a supplier's record cannot be deleted even as a draft: the record would lose what it is a record of.
- Phase 7 holds stock by calling `StockService.reserve` in the transaction that creates the order, commits the hold when payment is confirmed and releases it when the order is cancelled. It must answer D24 first.
- Cards and lists say nothing about stock (known issue 45). Saying it there means reading stock for every product of a list, and filtering by it; that is a decision for when the store has real stock.
- The import of products has no column for packed weight or length (known issue 44).
- A supplier's contact number must be an Indian mobile number, as an account's must (known issue 46).
