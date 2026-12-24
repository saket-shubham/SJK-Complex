# 0023. The back office and dispatch as built

Date: 22 December 2026. Status: Implemented in Phase 10; owner review pending. Builds on [0016](0016-authentication-as-built.md) (roles and the audit log), [0021](0021-payments-and-order-lifecycle-as-built.md) (the life of an order, refunds and returns), [0019](0019-stock-suppliers-and-delivery-as-built.md) (stock) and [0022](0022-business-purchasing-and-quotations-as-built.md) (quotations), and keeps to [0010](0010-marketplace-boundaries.md).

## Context

Phases 3 to 9 each built the staff pages of their own subject. Phase 10 completes the back office: a dashboard, customers and the notes staff keep about them, reports to take away, what happens to an order after it is handed to a carrier, and one table that says which role may call which staff route. No carrier and no carrier account has been approved, so nothing here contacts one. This record states what was built and the rules later phases must keep.

Questions the plan left open were settled as follows. Each can be changed without a new design:

- **Who may look a customer up:** support, order and sales staff and administrators. Catalogue and inventory staff have no need to.
- **Who may take a report away:** order staff take the order, order-line, return and refund reports; inventory staff the two stock reports; sales staff the quotation report; an administrator all of them and the audit log. **Support staff take none.** They read orders on screen to help a customer and carry nothing out.
- **Who may suspend an account:** an administrator, with a reason. Never a staff account (its roles are taken away first, which is its own audited step) and never one's own.
- **The most rows a file may hold:** 5,000 (`EXPORT_MAX_ROWS`, at most 50,000).
- **A shipment the carrier could not deliver** is decided by a person: send it again, or cancel the order and refund it. Nothing is decided by a timer.

## Decisions

### 1. The dashboard counts and keeps nothing

- `GET /admin/dashboard` answers with figures: orders to pack, being packed and sent; payments to review; refunds the provider refused; returns to decide; shipments with a delivery problem; business applications; quotations waiting, with changes asked for, and accepted without an order and not followed up; stock records low and out; sizes on sale without a stock record; products in draft and in review.
- **Each figure is counted from the database when it is asked for.** No total is stored, cached or added up over time. The answer carries the moment it was counted.
- **Each figure names the list that shows exactly the records it counted** (`DASHBOARD_FIGURES` in `packages/contracts/src/backoffice.ts`): the address of the page with its filter, and the staff route behind it. The count is written with the same condition as that list, and a test compares every figure with a count of its own in SQL and with the `total` of the list.
- **A caller is sent the figures whose list their roles may open, and no others.** The roles of a figure are the roles of its list in the role matrix; there is no second list of who sees what.
- There is no sum of money, no chart, no trend and no comparison with another day. The store has no approved way of stating revenue (tax is undecided, D6), and a figure nobody can act on is not on the page.
- A figure says `includesDemo` when a counted record is sample data, and the page says "includes demo data".
- "Refused refunds" answers the gap noted in 0021: a refund the provider refused is counted until a later refund of the same payment (and the same return, if it was for one) is not refused.

### 2. Customers

- A customer is an account. `GET /admin/customers` lists every account, newest first, and marks the ones that also hold a staff role. It searches part of a name or of an email address, in any case; a whole order number finds the account that placed the order, **only for a caller who may read orders**.
- `GET /admin/customers/:id` holds the name, the email address, whether it is verified, where the account stands, when it was made, the business it belongs to, the ten newest orders, returns and quotations with how many there are of each, and the number of support notes. Orders and returns are `null` for a caller who may not read orders (sales staff).
- **It holds nothing else about the person:** no phone number, no address, nothing about the password, two-step sign-in or sessions. The query selects only these columns, and a test checks the keys of the answer.
- The page leads to the lists that exist: `/admin/orders?buyerId=` and `/admin/returns?buyerId=` were added for it. A quotation leads to its own page.

### 3. Support notes

- A note is a text of 3 to 2,000 characters about one customer or one order, written by a member of staff for other staff (`support_notes`). The database holds that it is about exactly one of the two.
- **A note is written once.** There is no route to change or remove one, and the table refuses `UPDATE`, `DELETE` and `TRUNCATE`. What is wrong is put right by a further note.
- **A note never reaches the customer.** No shape a customer's route answers with has a field for one, nothing is mailed, and a test reads every answer a buyer can get about themselves and the order.
- Notes about a customer are for those who may look customers up; notes about an order for those who may read orders. A note is not an audit event: the row is its own record of who wrote what and when.

### 4. Suspending an account

- `POST /admin/customers/:id/suspend` and `/reinstate`, for an administrator, with a reason. Suspending ends every session of the account in the same transaction; sign-in then answers 403 `ACCOUNT_SUSPENDED`, as it did before for an account in that state.
- The audit events `account.suspended` and `account.reinstated` hold the reason and how many sessions were ended, and nothing that names the person.
- Refused with 409: one's own account, an account that holds a staff role, and an account already in the state asked for.

### 5. Reports

- A report is the rows of a list its reader may already see, as comma-separated text: orders, order lines, returns, refunds, quotations, stock, stock movements and the audit log (`EXPORT_REPORT_INFO`).
- **Each report is a route of its own** (`GET /admin/exports/<report>`), so that who may take it is said where the route is written and appears in the role matrix. `GET /admin/exports` lists the reports the caller may take; for support staff the list is empty.
- A report takes a range of days of the UTC calendar, both counted, and one status of its own filter. The stock report is of the present moment and refuses dates. A filter that makes no sense is 422 on its field.
- **A report holds no more about a person than the list it is made from, and less:** an order row has the town, the state and the PIN code, and no name, phone number, email address or street. Returns and refunds are references and amounts. A quotation row says whether a business asked, not which. Stock movements say whether a person made the change, not who; the audit report names an account by its reference.
- Money is written twice, as rupees with two decimals (`_inr`) and as whole paise (`_paise`). A moment is UTC in ISO 8601. A row of sample data says `yes` in the `demo` column, which is the last column of every file.
- **A report that would be longer than the limit is refused whole.** Half a report looks like a whole one, and somebody would add it up. The rows are read with one more than the limit, so that rows written between counting and reading are never dropped unseen. The refusal is a 200 answer `too_many_rows` with the two numbers and a sentence a page shows as it is; `check=1` only counts.
- **Every file that is made writes the audit event `report.exported`** before it is answered: who, which report, the filters and the number of rows. Never a row of the file. A count and a refusal write nothing.
- The answer is JSON that carries the file's text and name. The web server hands it to the browser as a download; the API has no route that streams a file to a link.

### 6. A file a spreadsheet cannot run

- A cell is made only by the functions of `apps/api/src/modules/backoffice/csv.ts`, which the type of a cell enforces.
- A text that begins with `=`, `+`, `-`, `@`, a tab or a carriage return gets an apostrophe before it, which a spreadsheet shows as plain text. Quotes are doubled and a cell with a comma, a quote or a line break is quoted. A number is written by the server as a number.
- This is done when the file is written, whatever a form let through when the text was stored.

### 7. One adapter for carriers

- `CarrierProvider` (`apps/api/src/modules/shipping`) is the one interface the order code knows: book a consignment for an order and answer with the carrier's name and reference. Two implementations exist.
- `manual`: staff type what the carrier gave them. It needs the carrier's name. This is the default and the only one production accepts.
- `simulator`: makes up a reference that begins `DEMO-` under the carrier name "Carrier simulator (demo)". It contacts nobody. The shipment and its events are marked (`is_demo`; `simulated` in an answer), so that every page that shows one can say so. **Production refuses to start with `CARRIER_PROVIDER=simulator`.**
- A real carrier is a new adapter and a new setting for its key, and needs the owner's approval first. It should book through the outbox, not inside the transaction that marks the order as sent: the two adapters here call nobody, so they book in place.

### 8. Tracking events

- What happens to a shipment after the hand-over is a row of `shipment_events`: `booked`, `in_transit`, `out_for_delivery`, `delivered` or `exception`, with its moment, where it came from, and who recorded it. The table is append-only; the database refuses changes.
- `booked` is written by the hand-over itself. The others are recorded by order staff through `POST /admin/orders/:id/tracking`, as a carrier's own messages would be by a later adapter. An event goes forwards only, counted from the last `booked`.
- **`delivered` recorded through tracking is the order's own `deliver` step** of `OrderTransitions`, with its history row and its message to the buyer. There is one way for an order to become delivered.
- A buyer sees the events of their shipment as a kind and a moment, on the order's page. They see no note of staff and **no time of delivery**: none is known, and no label promises one.
- An event is not an audit event unless it changes what staff may do next: a problem and its resolution are audited; "in transit" is not, because the row records who and when.

### 9. A shipment under review

- An `exception` event puts the shipment into the state `exception` with a reason (`delivery_failed`, `damaged`, `returned_to_store`). It is counted on the dashboard and listed under `/admin/shipments?state=exception`. While it stands, the order cannot be recorded as delivered.
- Order staff resolve it, with a reason, through `POST /admin/orders/:id/tracking/resolve`:
  - **send again:** the shipment is booked again through the adapter in use now and returns to `shipped` with a new `booked` event. A carrier name the simulator made up is not carried over to a booking by hand.
  - **cancel and refund:** the new step `OrderTransitions.cancelUndelivered` closes the order (`shipped` → `cancelled`, allowed by the database only while the shipment is under review), marks the shipment `undelivered`, asks for the refund of everything that was received through `PaymentsService.refundPaid`, and tells the buyer.
- No request names an amount. The refund is bounded as every refund is (0021, section 7).
- **Goods that did not arrive are not put back into stock by the system.** They were committed when the order was sent; if they come back, a person adjusts the stock with the reason "returned by a customer", as for a return.

### 10. The role matrix

- `STAFF_ROUTE_ROLES` in `packages/contracts/src/staff-routes.ts` is one table of every staff route and the roles that may call it, with `admin` written out on every line.
- The API still says who may call a route where the route is written (`@RequireStaff`). The table does not replace that; **a test holds the two together.** It walks the routes of the running application and fails, naming the route, for a staff route that is missing from the table, for a line of the table no route answers, and for a line whose roles differ from the route's decorator.
- The same test signs in once for each role and calls every route of the table directly: 403 where the table says no, and neither 401, 403 nor a fault where it says yes. A customer gets 403 and a visitor 401 on every one.
- Pages ask the table which links and forms to offer (`mayCallStaffRoute`); the dashboard and the reports derive their roles from it. A new staff route is added to the route and to the table in the same change.

### 11. Search and filters of the staff lists

Lists that had no search gained one, each by the words staff have in hand: brands (name, status, and a page when asked for one), categories (name or address, status), staff (name, email address, role), businesses (name, or a whole tax number), the audit log (one kind of thing, one record, a range of days), orders (a refused refund, one buyer), shipments (order number or tracking reference) and returns (order number, one buyer). A list that was sent whole before is still sent whole to a caller who asks as before. Warehouses and delivery methods stay short lists without a search.

### 12. What no member of staff can do

An administrator may call every staff route, and is bound by the same rules as everybody else. These are tested as an administrator:

- **No staff route says that an order was paid.** The one route under payments refunds. An order that waits for payment is moved by no staff step, whatever the body claims.
- An order takes only the step that follows from where it stands; every other step is 409 and changes nothing.
- A refund is of what was received, once; an amount in the request is not read, and the database keeps the sum within what came in.
- A product that is not complete is not published.
- `seller` is granted to nobody: the request is refused and the database refuses the row. Nobody changes their own roles.
- Every stock adjustment and every refund staff cause is in the audit log, with its reason or its reference.

## Consequences

- A member of staff opens the back office on what waits for them, and each number leads to its records.
- Adding a carrier means writing one adapter and mapping its messages onto the five kinds of event. The order logic does not change.
- A report is a snapshot somebody carries away. What it holds was chosen so that losing one loses no name, phone number or street.
- The limit of rows keeps a report a single query that fits in memory. A longer extract needs a job that writes a file to storage, which was not built.
- A refund the provider refused **for a return** still cannot be asked for again: a return has at most one refund, and the refund's own reference is what the provider de-duplicates by. Asking again needs a reference for each attempt in the adapter's contract, which belongs with the first real provider. Until then the dashboard counts it and a person settles it outside the store.
- Support notes can hold personal data that a customer told staff. They are for staff only and are in no report; a policy for how long they are kept is the owner's to set.

## Differences from the plan

- The data model's `shipment_events` was built; its `exception` state for an order was not. The review is a state of the **shipment** (`exception`, then `shipped` again or `undelivered`), and the order stays `shipped` until a person decides.
- Cancelling an order that was already sent is a new step (`cancelUndelivered`), not a wider "cancel". Staff's ordinary cancel is still refused once an order has been handed to a carrier.
- A report answers with JSON that holds the file, not with a `text/csv` body, so that the web server can tell "too many rows" from a fault and show the sentence.
- "Customers" lists every account, not only those that have ordered, because support is also asked about an account that could not order.
