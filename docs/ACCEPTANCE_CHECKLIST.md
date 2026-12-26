# Acceptance checklist

**User acceptance has not been performed.** Every box below is empty. This list is for the person who performs it, and for the owner who reads the result. A passing automated test does not tick a box here.

It follows the acceptance test pack of [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) (B2C, B2B, staff). The ids in the last part of a line (FR, NFR) are from that file. Steps in words: [USER_GUIDE.md](USER_GUIDE.md) and [ADMIN_GUIDE.md](ADMIN_GUIDE.md).

| Walk | |
|---|---|
| Performed by | |
| Date | |
| Where (local or staging) | |
| Version (commit) | |

## Before you start

- **Local run:** `npm run db:up`, `npm run db:deploy`, `npm run db:seed`, `npm run dev`; open http://127.0.0.1:5173. Mail is read at http://127.0.0.1:8025. See [DEVELOPMENT.md](DEVELOPMENT.md).
- **Demo accounts** (local only; the password is what `DEMO_USER_PASSWORD` is set to in `.env`): `demo.customer`, `demo.business`, `demo.applicant`, `demo.sales`, `demo.catalogue`, `demo.inventory`, `demo.orders`, `demo.support`, `demo.admin`, each `@shop.example`.
- **Staging** has no demo accounts or sample data: create them as [ops/STAGING_RUNBOOK.md](ops/STAGING_RUNBOOK.md) says, and use your own products and PIN codes in place of those named here.
- Sample PIN codes: 560001 is served, 110001 is not.
- Every payment is simulated. Orders cannot be deleted.
- Write what failed, with the address of the page and the time, beside the box.

## 1. B2C purchase

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 1.1 | Browse categories, open a product | Only published goods; samples marked "Demo" | FR-01 | ☐ |
| 1.2 | Search a code (`DEMO-FF-5001`), a name, `teflon tape`, a misspelling (`hinje`) and nonsense | Right products; the corrected word is stated; no results says so | FR-02 | ☐ |
| 1.3 | Filter, sort, go back, reload | Choices stay in the address and combine; "Clear filters" resets | FR-03 | ☐ |
| 1.4 | Change the size on a product page | Code, price and pack change; unknown values read "Not specified" | FR-04 | ☐ |
| 1.5 | Open a brand and a collection | Lists of public products; the collection says staff chose them | FR-01 | ☐ |
| 1.6 | As a visitor, add 4 packs of the sample hex bolt | Quantity price applies; the header counts the line | FR-05 | ☐ |
| 1.7 | Check 560001 and 110001 on the product and in the cart | Methods and charges for the first; refused for the second; no delivery time | FR-06 | ☐ |
| 1.8 | Register, confirm from the mail, sign in | The visitor's cart comes with you | FR-07, FR-05 | ☐ |
| 1.9 | Add an address; choose a delivery method; place the order without the tick, then with it | Refused first; then one order "Waiting for payment" with its total | FR-09 | ☐ |
| 1.10 | "Pay now", "Payment succeeds" | Simulator says it moves no money; confirmation page; one email | FR-10, FR-15 | ☐ |
| 1.11 | Open the order summary | Says it is not a tax invoice; no tax, tax number or legal name | FR-13 | ☐ |
| 1.12 | Have order staff pack, send and deliver it (5.4) | The order page follows each step, with emails; no delivery time | FR-11 | ☐ |
| 1.13 | Look at the stock record before and after sending | Held when paid; leaves the count when sent | FR-12 | ☐ |

## 2. B2C failure paths

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 2.1 | "Payment fails", then "Try again" | Nothing taken; the order still waits | FR-10 | ☐ |
| 2.2 | "The attempt expires unfinished", and leave the order 15 minutes | The order lapses; its stock returns; the cart remains | FR-09, FR-12 | ☐ |
| 2.3 | "…reports it twice" | One confirmation, one summary, one email | FR-10, FR-15 | ☐ |
| 2.4 | "…reports it late"; cancel within 20 seconds | Order stays cancelled; payment listed for staff to refund | FR-10, FR-14 | ☐ |
| 2.5 | "…a different amount" | Not confirmed; "being checked"; staff refund it | FR-10, FR-14 | ☐ |
| 2.6 | Change the price as catalogue staff while the checkout is open, then place the order | Nothing ordered; both prices shown; the tick is cleared | FR-09 | ☐ |
| 2.7 | Lower the stock below the cart's quantity | The line says so, without a number; no order | FR-05, FR-12 | ☐ |
| 2.8 | Order to an address with PIN 110001 | The checkout refuses and offers a way out | FR-06 | ☐ |
| 2.9 | Open another account's order, summary and return addresses | "Page not found" | FR-11, NFR-03 | ☐ |
| 2.10 | Cancel a paid order before packing | Cancelled; stock released; refunded once | FR-11, FR-14 | ☐ |

## 3. B2B: profile, quotation, acceptance, order

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 3.1 | New account applies at `/business/apply`; sales staff send it back, then approve after a correction | Each state shown to the applicant and emailed | FR-16 | ☐ |
| 3.2 | Before approval, open `/p/soft-close-concealed-hinge-full-overlay` | No business price | FR-16 | ☐ |
| 3.3 | As `demo.business`, open the same product and add 5 packs | "Business prices" shown; cart says whom it buys for and charges it | FR-16 | ☐ |
| 3.4 | Request a quotation: a code, a description, a PIN code | Listed at `/account/quotes`; email; no price asked from the buyer | FR-17 | ☐ |
| 3.5 | Sales staff save a draft | The buyer sees nothing of it | FR-18 | ☐ |
| 3.6 | Publish; buyer asks for changes; publish revision 2 | Numbered revisions, each with a validity date; the first marked replaced | FR-18 | ☐ |
| 3.7 | With the buyer's page open on revision 1, publish a new one, then accept | Refused as out of date | FR-19 | ☐ |
| 3.8 | Try to accept a quotation whose date has passed (set today's date and try the next day) | "Expired"; no order | FR-19 | ☐ |
| 3.9 | Accept a quotation of stocked catalogue lines with a delivery method, with a purchase-order reference | One order at the quoted prices, carrying the reference and quotation number; pay it | FR-19, FR-09 | ☐ |
| 3.10 | Press accept twice (two tabs) | One order | FR-19 | ☐ |
| 3.11 | Accept one with a described line or "To be arranged" | Told beforehand; no order, no charge; listed to follow up; staff mark it | FR-19, FR-22 | ☐ |
| 3.12 | Cancel an unpaid order made from a quotation | The quotation is open again while its date lasts | FR-19 | ☐ |
| 3.13 | Read the terms on a quotation | Marked as a draft, not approved | FR-18 | ☐ |

## 4. Back office, by role

For each role: sign in, read the menu against [ADMIN_GUIDE.md](ADMIN_GUIDE.md#roles-what-each-sees-and-may-do), and open one address the role may not use (for example `/admin/audit`).

| # | Role and check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 4.1 | Customer opens `/admin` | Refused | NFR-03 | ☐ |
| 4.2 | Catalogue: draft, size, picture, publish, take out of the store | Publishing refused while incomplete; public only when published | FR-21 | ☐ |
| 4.3 | Catalogue: import a file with one good and one bad row | One draft; the bad row rejected with reasons | FR-21 | ☐ |
| 4.4 | Catalogue: cannot add or hide a category or show a collection; administrator can, with a reason | As stated, and audited | FR-21, FR-23 | ☐ |
| 4.5 | Inventory: adjust stock with a reason and note; try to go below what is held | History line; refusal in words | FR-21, FR-12 | ☐ |
| 4.6 | Inventory: cannot approve a supplier; administrator can | Approval needs a reason; nothing about suppliers in the store | FR-21 | ☐ |
| 4.7 | Inventory: PIN code, method, charge | The store's delivery answer follows | FR-06 | ☐ |
| 4.8 | Sales: review a business; write a quotation; open a customer | Orders and returns not shown to sales | FR-22, NFR-04 | ☐ |
| 4.9 | Support: read an order, add a note, accept a return; try to refund | No control to refund or move the order | FR-22 | ☐ |
| 4.10 | Administrator: give a role, reset two-step, suspend and reinstate an account | Reason required; suspension signs out; each audited | FR-23, NFR-03 | ☐ |
| 4.11 | Administrator: audit log | Price, role, stock and refund changes are there, with who and why | FR-23 | ☐ |
| 4.12 | Each report role: count and download one report; a role without it tries | Only its own reports; `demo` column; download audited | FR-23 | ☐ |
| 4.13 | Dashboard per role: compare two tiles with their lists | The counts agree | FR-22 | ☐ |
| 4.14 | Staff sign in where `STAFF_MFA_REQUIRED` is on | Back office closed until two-step sign-in is set up | NFR-03 | ☐ |

## 5. Returns, refunds and dispatch problems

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 5.1 | Ask to return 2 of 3 delivered packs; then 2 more | First accepted as a request; second refused | FR-14 | ☐ |
| 5.2 | Staff accept, then "Goods received: refund" | Goods' value without delivery refunded once; shown and emailed | FR-14 | ☐ |
| 5.3 | Staff refuse a return with a reason | Buyer sees the reason; nothing refunded | FR-14 | ☐ |
| 5.4 | "Start packing", "Hand to the carrier", "Mark as delivered" | Only the next step is offered | FR-22, FR-11 | ☐ |
| 5.5 | Record "On its way", then a problem | Buyer sees the events without notes; "needs a decision"; delivery blocked | FR-11, FR-22 | ☐ |
| 5.6 | "Send it again" | Booked again; reason audited | FR-22 | ☐ |
| 5.7 | Another problem, then "Cancel the order and refund it" | Cancelled, fully refunded, buyer told; stock not put back by itself | FR-22, FR-14 | ☐ |
| 5.8 | With `CARRIER_PROVIDER=simulator`, hand over and advance | Marked "Demo"; nobody is contacted | FR-11 | ☐ |

## 6. Saved lists, comparison and reorder

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 6.1 | Save a product, sign out and in | Still on the wish list | FR-08 | ☐ |
| 6.2 | Staff take that product out of the store | The entry says it is not sold; no price invented | FR-08 | ☐ |
| 6.3 | Compare four products; try a fifth | Missing values "Not specified"; fifth refused | FR-08 | ☐ |
| 6.4 | Make a purchase list; add it to the cart with one line out of stock | The others added; the refused line reported; nothing charged | FR-20 | ☐ |
| 6.5 | "Put these in my cart" on an old order after a price change | Today's price; no order made | FR-20 | ☐ |

## 7. Search engines and indexing

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 7.1 | With `SEARCH_INDEXING` off, read `/robots.txt` and a page's source | Crawlers refused; page asks not to be indexed | no SRS id (Phase 11) | ☐ |
| 7.2 | Confirm no sample product, account, staff, search or filtered page is offered for indexing | As stated | no SRS id (Phase 11) | ☐ |
| 7.3 | On a test set-up with indexing on (the setting is refused except with `APP_ENV=production`), read `/sitemap.xml` | No sample item, no query strings. Real products are not listed: decide before launch | no SRS id (Phase 11) | ☐ |

Check 7.3 needs a production-mode set-up. Do not perform it on a public address.

## 8. Accessibility, phone and desktop

Do sections 1 and 3 again in part, at 360 pixels wide (or a real phone) and at 1440.

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 8.1 | Home, list, product, cart, checkout, account, quotation, comparison | Nothing cut off; no sideways page scroll (wide tables scroll inside their frame); on the home page every chapter of the cabinet can be read | NFR-01 | ☐ |
| 8.2 | Buy with the keyboard only | Every control reachable, focus visible | NFR-01 | ☐ |
| 8.3 | Submit forms with mistakes | Errors in words beside the field | NFR-01 | ☐ |
| 8.4 | A screen reader on product, checkout and order | Names and messages make sense | NFR-01 | ☐ |
| 8.5 | 200% zoom | Still usable | NFR-01 | ☐ |
| 8.6 | Firefox and Safari | As in Chromium | NFR-01 | ☐ |
| 8.7 | Scripts off: add to cart, pay, return | Each works | NFR-01 | ☐ |
| 8.8 | Home page on a real phone: scroll slowly to the end and back, tap the numbers, tap each choice of the last chapter | The cabinet follows the scroll without stuttering; header and number bar stay; every word can be read | NFR-01 | ☐ |
| 8.9 | The same with "reduce motion" switched on in the phone | The cabinet changes in steps; nothing floats | NFR-01 | ☐ |

## 9. Operations walk-throughs

On a staging or local production-like stack, by whoever will run the store. See [ops/README.md](ops/README.md).

| # | Check | Expected result | Serves | ☐ |
|---|---|---|---|---|
| 9.1 | Start the stack and run the smoke test ([ops/PRODUCTION_LIKE_RUN.md](ops/PRODUCTION_LIKE_RUN.md)) | All checks pass | NFR-03 | ☐ |
| 9.2 | Back up, restore, verify, with a stopwatch ([ops/BACKUP_AND_RESTORE.md](ops/BACKUP_AND_RESTORE.md)) | Restore verified; times written down against RPO 24 h, RTO 8 h | NFR-05 | ☐ |
| 9.3 | Deploy and roll back ([ops/DEPLOY_AND_ROLLBACK.md](ops/DEPLOY_AND_ROLLBACK.md)) | Both ways back work | NFR-05 | ☐ |
| 9.4 | Stop the worker; run the health check ([ops/MONITORING.md](ops/MONITORING.md)) | Reports the problem | NFR-06 | ☐ |
| 9.5 | Read the logs after section 2 | No password, token, address or search text | NFR-04, NFR-06 | ☐ |
| 9.6 | Walk runbook entries 1 to 10 ([ops/RUNBOOK.md](ops/RUNBOOK.md)) | A person who did not write them can follow them | NFR-06 | ☐ |
| 9.7 | Run the staging runbook from an empty server ([ops/STAGING_RUNBOOK.md](ops/STAGING_RUNBOOK.md)), after the owner's approval | A running staging store | NFR-03 | ☐ |

Load (NFR-02) is not a walk by hand: read [qa/PERFORMANCE_BASELINE.md](qa/PERFORMANCE_BASELINE.md) and agree the load.

## Result

| | |
|---|---|
| Checks passed | |
| Checks failed (numbers) | |
| Checks not performed, and why | |
| Accepted by | |
| Date and signature | |

Acceptance here does not approve a public launch or real payments: see [PRODUCTION_APPROVAL.md](PRODUCTION_APPROVAL.md).
