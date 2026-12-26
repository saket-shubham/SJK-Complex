# Running the store: the staff guide

For a member of staff. It describes the back office of the pilot build at `/admin`. Payments and carriers are simulated, and sample records are marked "Demo".

For what goes wrong with the system itself, see the [operations runbook](ops/RUNBOOK.md).

## Before you start

- Sign in at `/login`. Staff arrive at `/admin`.
- Where the store requires it (always in staging and production), set up two-step sign-in first, at `/account/profile`. Keep your authenticator app safe: there are no recovery codes. An administrator can reset it.
- With the default settings a staff sign-in ends after 60 minutes without use, and after 12 hours in any case.
- The menu shows only what your role may read. A page you may not use says so.
- **A reason is 5 to 500 characters.** It is kept in the audit log, and some reasons are shown to the buyer. Do not put personal details in a reason or a note that does not need them.

## Roles: what each sees and may do

One person can hold several roles. The exact list of routes and roles is in [`staff-routes.ts`](../packages/contracts/src/staff-routes.ts).

| Role | Menu | May change | May only read | Reports |
|---|---|---|---|---|
| Catalogue staff | Dashboard, Products, Categories, Brands, Collections | Products, sizes, prices, pictures, imports, brands, category wording and specifications, collections | | None |
| Inventory staff | Dashboard, Inventory, Suppliers, Delivery areas, Reports | Stock, warehouses, supplier records, PIN codes, delivery methods and charges | | Stock, stock movements |
| Order staff | Dashboard, Orders, Shipments, Returns, Quotes, Customers, Reports | Orders, shipments, refunds, returns; support notes | Quotations, customers | Orders, order lines, returns, refunds |
| Sales staff | Dashboard, Quotes, Customers, Businesses, Reports | Business applications and members, quotations; support notes about customers | Customers (without their orders and returns) | Quotations |
| Support staff | Dashboard, Orders, Shipments, Returns, Quotes, Customers | Accept or refuse a return; support notes | Orders, shipments, quotations, customers | None |
| Administrator | Everything | Everything above, plus: add, hide or restrict a category; approve or suspend a supplier; show or hide a collection; suspend or reinstate an account; staff roles and two-step reset; the audit log | | All, and the audit log |

## Dashboard (`/admin`)

**Who:** every member of staff. Each tile counts one list your roles may open, and links to it. Counts are made when the page is opened. "Includes demo data" means a sample record is counted.

Tiles: Orders to pack; Orders being packed; Orders sent and not yet delivered; Orders with a payment to review; Orders with a refund the provider refused; Returns waiting for a decision; Shipments with a delivery problem; Business applications waiting; Quotation requests waiting; Quotations with changes asked for; Accepted quotations to follow up; Stock records running low; Stock records with nothing available; Sizes on sale without a stock record; Products in draft; Products waiting for review.

Nothing alerts you. Look at the dashboard.

## Catalogue (`/admin/catalogue`)

**Who:** catalogue staff, administrators.

| To do this | Do this | What changes; audit log entry |
|---|---|---|
| Find a product | "Find by title or product code", "In the category", "Filter by state" | |
| Draft a product | "New product": "Title", "Category", "Brand", "This is sample data", then "Create draft" | A draft, not public. Product draft created |
| Edit it | "Details": description, specifications, "Show on the home page", then "Save details" | Product details changed |
| Add a size or pack | "Add a size or pack", then "Add size" (code, pack, minimum, price, packed weight and length) | Variant added to a product |
| Change a size or price | Open the size, "Save size". "Not on sale" or "Shown as unavailable" takes it off sale | Variant or its price changed |
| Price for larger quantities | On the size: "Add quantity price"; "Everyone" or "Verified businesses only". It starts at 2 packs or more. "Remove" takes it off | Quantity price added or removed |
| Add a picture | "Pictures": file (PNG, JPEG or WebP, at most 2 MB, at most 8 a product), what it shows, where it comes from, "Right to use it", "Add picture". Then "Approve" | Not public until approved. "Sample from another site, without permission" is for trials on a development computer only: staging and production refuse it, and it disappears once the product has an approved picture of its own. Product picture uploaded, approved, removed |
| Send for review | "Send for review" | Product sent for review |
| Publish | "Publish" (or "Publish again"). The page lists what is missing and refuses | Public at once. Product published |
| Send back | "Send back to draft", with a reason | Product sent back to draft |
| Take out of the store | "Take out of the store", with a reason | Product taken out of the store |
| Delete | "Delete this product": only a product that was never published. Tick the box, "Delete product" | Product draft deleted |

A product's address never changes. Its codes can change only before it is first published. The person who drafted a product can also publish it.

A change to a published product is refused if it would leave it incomplete.

### Import from a file (`/admin/catalogue/import`)

1. Choose a "CSV file" (at most 500 rows) and press "Check the file".
2. Read the result. Download the rejected rows if any.
3. Press "Import … products as drafts".

An import makes drafts only, never changes an existing product, and is all or nothing. Audit: Import file checked; Import file imported.

## Categories and specifications (`/admin/categories`)

| To do this | Who | It asks for | Audit entry |
|---|---|---|---|
| Change wording and place ("Save category") | Catalogue, administrator | | Category wording changed |
| Add, change or remove a specification. Ticks: needed before publication; "Offer it as a filter in the store" | Catalogue, administrator | | Specification added, changed, removed |
| "Add category" (it starts hidden) | Administrator | A reason | Category added |
| "In the store": show, hide, or "These are restricted goods" | Administrator | A reason | Category hidden, shown, restricted or released |

A hidden or restricted category takes its products out of the store.

## Brands (`/admin/brands`)

**Who:** catalogue staff, administrators. "Add brand" and "Save brand" (name; "In use" or "Not in use"). A brand has a public page while it is in use and has a product on show. Its address never changes. Audit: Brand added; Brand changed.

## Collections (`/admin/collections`)

A collection is a set of products for one job, chosen by staff. The public page says so.

| To do this | Who | Audit entry |
|---|---|---|
| "Add a collection" (it starts hidden; tick "This is sample data" if it is) | Catalogue, administrator | Collection added |
| "Save collection" | Catalogue, administrator | Collection wording changed |
| "Add product" by code; "Remove"; "Move up", "Move down" | Catalogue, administrator | Product added, removed, order changed |
| "Show this collection" / "Hide this collection", with a reason | Administrator | Collection shown or hidden |

A collection is never deleted. A shown collection with no public product is not listed in the store.

## Stock and warehouses (`/admin/inventory`)

**Who:** inventory staff, administrators.

| To do this | Do this | Audit entry |
|---|---|---|
| Read stock | Filter by warehouse and state: Available, Low, None available. A record shows on hand, held, available, its holds and its history | |
| Start a record | "Sizes without stock" (`/admin/inventory/untracked`), "Start keeping stock": warehouse, packs, low-stock level | Stock record started |
| Change the count | On the record, "Change the packs in the warehouse": "Add packs", "Take packs off" or "Set to a counted number"; a reason from the list and a note; "Change the stock" | Stock adjusted |
| Low-stock level | "Save the level" | Low-stock level changed |
| Warehouses | `/admin/inventory/warehouses`: "Add warehouse", "Save warehouse". Switch off with "Not in use"; none is deleted | Warehouse added or changed |

You cannot take the count below what is held for orders. A size with no stock record cannot be ordered. Buyers see "In stock" or "Out of stock", never a number.

## Suppliers (`/admin/suppliers`)

A supplier is a firm the store buys from. It is not a seller, has no sign-in and appears on no public page.

| To do this | Who | Audit entry |
|---|---|---|
| "Add supplier", "Save supplier" | Inventory, administrator | Supplier added; details changed (no contact details are logged) |
| "Approve" or "Suspend", with a reason | Administrator | Supplier approved; suspended |
| "What it supplies": code, supplier's code, days needed, cost; "Remove" | Inventory, administrator; only for an approved supplier | Supplied item set; removed |

The days needed are a note for buying. They are not a delivery time.

## Delivery (`/admin/delivery`)

**Who:** inventory staff, administrators.

| To do this | Do this | Audit entry |
|---|---|---|
| Add PIN codes | "Add PIN codes": several at once, with city, state and area | Delivery PIN codes added |
| Change or pause one | "Save PIN code" | Delivery PIN code changed |
| Add or change a method | `/admin/delivery/methods`: "Add method", "Save method" (heaviest and longest parcel; "Offered" or "Not offered") | Delivery method added or changed |
| Set a charge | On the method: area, order value from which it applies, charge in rupees, "Set the charge" | Delivery charge set; removed |

With no charge for an area, the store says nothing about cost and takes no order there. "Free" is never assumed.

## Orders (`/admin/orders`)

**Read:** order staff, support staff, administrators. **Change:** order staff, administrators.

Filter by "Status" or "Needs attention", or "Find by part of an order reference".

| Step | When | It asks for | What changes; audit entry |
|---|---|---|---|
| "Start packing" | Paid, to be packed | | Being packed. Packing of an order started |
| "Hand to the carrier" | Being packed | "Carrier"; "The carrier's reference" | Sent; stock leaves the count; email to the buyer. Order handed to the carrier |
| "Mark as delivered" | Sent, no open problem | | Delivered; email; return window opens. Order marked as delivered |
| "Cancel the order" | Paid, not yet sent | "Reason for cancelling" | Cancelled; stock released; whole payment refunded; email. Paid order cancelled by staff |
| "Refund this payment" | A payment waits for review | "Reason for the refund" | The whole of that payment is refunded. Refund asked of the payment provider |

You cannot act on an order that is waiting for payment: the buyer cancels it or it lapses.

### Payments that wait for review

A payment waits when its amount differs from the order's, when it arrives after the order was cancelled or had lapsed, or when the order was already paid for. It never confirms an order, and nothing refunds it by itself. Open the order under "Needs attention", check it, and refund it with a reason. See [runbook section 5](ops/RUNBOOK.md#5-a-payment-waits-for-review).

A refund is "Refunded" only when the provider says so. A refused refund of a cancelled order or a reviewed payment can be asked for again from the order's page. **A refused refund of a return cannot be asked for again in the back office**: settle it outside the store.

### Support notes

"Support notes" on the order: write in "New note" and press "Add the note". Order staff, support staff and administrators. A note cannot be changed or removed. The buyer never sees it.

## Dispatch and tracking (`/admin/shipments`)

After the hand-over, the order's "Tracking" section shows what was recorded. Order staff and administrators record; support staff read.

- **Carrier entered by staff** (the default): "Record what the carrier reported": "What was reported" (On its way, Out for delivery, Delivered, or a problem), "What the problem is", "Note for other staff", "Record it". The buyer sees the event and the time, not your note.
- **Carrier simulator** (demonstration only; it contacts nobody): "Hand to the carrier simulator", "Advance the simulated consignment", "Simulate a delivery problem".

### Delivery problems and undelivered goods

A problem (could not be delivered, damaged on the way, came back to the store) puts the shipment under review: "This shipment needs a decision". The order cannot be marked delivered meanwhile. Choose one, with a reason:

- **"Send it again"**: by hand you may give a new carrier and reference. Audit: Shipment sent again after a delivery problem.
- **"Cancel the order and refund it"**: the order is cancelled, the shipment is marked not delivered, everything received is refunded and the buyer is told. Audit: Order that could not be delivered cancelled and refunded.

Recording a problem is also audited. Goods that come back are **not** put into stock: adjust the stock yourself, with the reason "Returned by a customer".

## Returns and refunds (`/admin/returns`)

| Step | Who | It asks for | What changes; audit entry |
|---|---|---|---|
| "Accept the return" | Order, support, administrator | A "Note to the buyer" (may be empty) | The buyer is told to send the goods. Return accepted |
| "Refuse the return" | Order, support, administrator | "Reason for refusing", shown to the buyer | Nothing is refunded. Return refused |
| "Goods received: refund" | Order, administrator | | The value of the goods, without the delivery charge, is refunded. Returned goods received and refunded |

Then adjust the stock if the goods can be sold again. Nothing does it for you.

## Business applications (`/admin/businesses`)

**Who:** sales staff, administrators. Check the business outside the system.

- "Approve", "Send back for changes", "Suspend" or "Reinstate", each with a "Note" that is recorded and emailed. Audit: Business approved, rejected, suspended, reinstated.
- "Members": add a buyer by "Email address of the account" ("Add as buyer"), or "Remove". Audit: Member added; removed.

Approval gives the members business prices. Suspension takes them away at once.

## Quotations (`/admin/quotes`)

**Read:** sales, order and support staff, administrators. **Write:** sales staff, administrators.

Views include Waiting for a quotation, Changes asked for, and "Accepted, to follow up".

1. Open a request. Read "Who asked, and where it goes" and "What was asked for".
2. Under "Write revision …": for each line a "Product code" or a description, "Packs", "Price of one pack, in rupees", a note; or "Leave this line out". Then "Delivery" (a method and "Delivery charge, in rupees", or "To be arranged"), "Can be accepted until" (today to 30 days ahead) and "Note to the buyer". The totals are worked out for you.
3. Press "Save draft". The buyer is sent nothing. Audit: Draft of a quotation saved.
4. Check "The draft as saved" and press "Publish revision …". The buyer is emailed. A published revision never changes: publish a new one to correct it. Audit: Quotation sent to the buyer.
5. To end a request: "Close the request" with a "Reason for closing", which the buyer is sent. Audit: Request for a quotation closed by staff.

The terms on a quotation are a fixed draft. You cannot edit them.

### Follow-up

When an accepted quotation could not become an order, no order exists, no stock is held and nothing is charged. It is listed under "Accepted, to follow up". Contact the buyer, then write "What was arranged" and press "Mark as followed up". The note is for staff only. Audit: Accepted quotation followed up. The system has no further step: to sell, send a new quotation that can become an order, or follow the owner's instruction.

## Customers and support notes (`/admin/customers`)

**Who:** support, order and sales staff, administrators.

- "Find a customer" by part of a name or email address, or a whole order number (only if you may read orders).
- A customer's page shows the account, business, recent orders, returns and quotations, and notes. It shows no phone number or address. Sales staff see no orders or returns.
- "Add the note" records a support note. It cannot be changed or removed.
- **Administrator only:** "Suspend the account" or "Reinstate the account", with a reason. Suspension signs the account out everywhere. A staff account cannot be suspended: remove its roles first. Audit: Account suspended; reinstated.

## Reports and exports (`/admin/reports`)

1. Choose "First day" and "Last day" (not for stock) and the filter, then press "Count the rows".
2. Press "Download the file" for the CSV.

| Report | Who |
|---|---|
| Orders, order lines, returns, refunds | Order staff, administrator |
| Quotations | Sales staff, administrator |
| Stock, stock movements | Inventory staff, administrator |
| Audit log | Administrator |

A report of more than 5,000 rows is refused whole: narrow the days. Each file made is recorded (Report taken away as a file). Sample rows say "yes" in the `demo` column. Keep downloaded files safely and delete them when done.

## Audit log (`/admin/audit`)

**Who:** administrators. Filter by "Kind of change", "First day" and "Last day". Entries cannot be changed or removed. They hold no password, token or code.

## Settings and staff accounts (`/admin/settings`)

**Who:** administrators.

- **Give a role:** "Email address of the account", "Find account", tick the roles, give a reason, "Save roles". The person registers an ordinary account first. Audit: Staff roles changed.
- **Reset two-step sign-in:** with a reason. Audit: Two-step sign-in reset by an administrator.
- Nobody can change their own roles.
- The first administrator on a server is made on the command line (`npm run admin:create`; see [DEVELOPMENT.md](DEVELOPMENT.md)).

Settings such as the payment provider, the carrier or search-engine visibility are not on this page. They are set on the server.

## What staff cannot do, on purpose

Administrators included.

- **Mark an order as paid.** Only a signed message from the payment provider does that.
- **Name a refund amount.** It follows from the cancellation, the return or the payment under review, and is never more than was received.
- **Grant the seller role.** The store has one merchant; the database refuses the role.
- **Change their own roles.**
- **Delete a product that was ever published.** Take it out of the store.
- **Change history:** orders and their lines, order summaries, status history, stock movements, published quotation revisions, tracking events, support notes and the audit log.
- **Change what an order was placed with,** or move it backwards.
- **Publish an incomplete product,** or take stock below what is held.
