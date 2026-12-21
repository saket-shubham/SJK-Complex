# 0021. Payments, the life of an order, order summaries and returns as built

Date: 20 December 2026. Status: Implemented in Phase 8; owner review pending. Carries out [0008](0008-payment-adapter.md), builds on [0020](0020-cart-checkout-and-orders-as-built.md) (the order and what it keeps), [0019](0019-stock-suppliers-and-delivery-as-built.md) (holding stock) and [0007](0007-outbox-and-jobs.md) (the outbox), and keeps to [0010](0010-marketplace-boundaries.md).

## Context

Phase 8 lets a buyer pay for an order, and lets staff pack, send and deliver it, cancel it, and take goods back. No payment provider and no merchant account has been approved, and only sandbox use is allowed. This record states what was built and the rules later phases must keep.

Business decisions that were open when the phase began were taken at their recorded defaults. Each can be changed without a new design:

- **D5** (payment provider): none chosen. Payments go through a **local simulator that moves no money**. A real provider's test mode is one more adapter, added only after the owner approves the provider and supplies test keys.
- **D6** (tax): not configured. The document a buyer gets is an **order summary, not a tax invoice**, and says so.
- **D8** (returns policy and return window): a buyer may ask to return goods of a delivered order for 7 days (`RETURN_WINDOW_DAYS`). Staff decide each request. What is refunded is the value of the goods at the order's prices; the delivery charge is not refunded. These are working values, not an approved policy: the returns policy page stays a draft.
- **D9** (who approves a refund): one person with the order role, or an administrator, always with an audit event. A second approver was not built.

One rule had no decision of its own and is recorded here as **D27**: a buyer may cancel a paid order until packing begins; staff may cancel, with a reason, until the order is handed to the carrier. A paid order that is cancelled is refunded in full.

## Decisions

### 1. One adapter, and a simulator behind it

- `PaymentProvider` is the one interface the rest of the code knows: start a checkout, verify and read a message, ask for a refund. `SimulatorProvider` is the only implementation.
- `PAYMENT_PROVIDER` is `simulator` or `none`. Left unset it is `simulator` where `APP_ENV` is `local` or `test` and `none` everywhere else. **Production refuses to start with `simulator`.** With `none` an order can be placed and not paid for: its page says that the store cannot take payments, and it lapses when its time is up.
- The simulator has a page of its own (`/sandbox/payment/:ref`) where a provider's hosted page would be. It asks for no card, bank or personal detail. In place of paying, the visitor chooses what the simulated provider reports: success, failure, an unfinished attempt, success reported twice, success reported late, or a different amount. The page can be used once.
- **The simulator's page marks nothing as paid.** Choosing an outcome puts a job in the outbox; the worker signs a message as the provider would and posts it to the store's own webhook address. The store learns of a simulated payment the same way it would learn of a real one.
- Every page that mentions a simulated payment says that it is a simulator and that no money moves, with the "Demo" label. So do the order summary and the emails.

### 2. Only a signed message from the provider confirms a payment

- Messages arrive at `POST /api/v1/webhooks/payments/:provider`. The route is public and has no form token, because a provider has neither a session nor a token. What it has is a signature.
- The signature is `X-Payment-Signature: t=<unix seconds>,v1=<hex>`, where the hex is HMAC-SHA256 over `<t>.<raw body>` with a key derived from `APP_SECRET` under its own label. The raw bytes of the body are kept for this one route (`webhookBodyReader` in `configure-app.ts`); the body is parsed only after the signature is found good. It is compared in constant time, and a signature older or newer than `PAYMENT_WEBHOOK_TOLERANCE_SECONDS` (300) is refused.
- A message without a good signature is answered 401 `WEBHOOK_SIGNATURE_INVALID` and **nothing is stored**. A signed message the store cannot read is 422. An unknown provider is 404.
- No request of a buyer's, no page and no address can say that an order was paid. `POST /me/orders/:id/payment` takes no body and answers only with where to go.

### 3. Each message is processed once

- `provider_events` has a unique `(provider, event_id)`. The message is filed with `INSERT … ON CONFLICT DO NOTHING` **inside the transaction that acts on it**. A second delivery of the same message inserts nothing, does nothing and is answered `{ received: true, duplicate: true }`.
- A provider may also report the same capture under two event ids. That is caught by the payment itself: an attempt that is already `captured` ignores a further capture, and the event is filed as `ignored`.
- Six copies of one message at once confirm the order once, write one history row and send one email. This is tested against the database.
- A message that names a payment the store does not know is filed as `unmatched` and changes nothing.

### 4. What a capture does

One transaction, with the order's row locked first and the payment attempt's row second. Every path that touches both takes them in that order.

1. **Amount and currency are compared with the attempt.** If either differs, the attempt records what was received and is marked `amount_mismatch`. The order is not confirmed.
2. Otherwise the order is asked to take the payment:
   - The order no longer waits (cancelled or lapsed): the payment is marked `late_capture`. **The order does not come back.**
   - The order was already paid for by another attempt: `duplicate_capture`.
   - The order waits but its goods are no longer held (`StockService.secure` finds a hold missing): the order lapses there and then, and the payment is marked `late_capture`. An order is never confirmed without its goods.
   - Otherwise the order is confirmed by a conditional update (`WHERE status = 'pending_payment'`), with its history row, its order summary, the removal of the ordered lines from the buyer's cart and the `order.confirmed` event, all in the same transaction.
3. A payment that was received and could not be used writes the audit event `payment.held_for_review` and appears in the back office under "Needs attention". It is never refunded by itself: staff with the role refund it, with a reason.

A capture is accepted for an attempt that the store had marked failed or expired. The provider knows best whether money moved; refusing to record it would lose track of it.

### 5. Order, payment, shipment and return each have their own states

| Thing | States |
|---|---|
| Order | `pending_payment` → `confirmed` → `processing` → `shipped` → `delivered`; `pending_payment` → `cancelled` or `expired`; `confirmed` or `processing` → `cancelled` |
| Payment attempt | `initiated`, then `captured`, `failed` or `expired`. A captured attempt may carry a review reason: `amount_mismatch`, `late_capture`, `duplicate_capture` |
| Refund | `pending`, then `processed` or `failed` |
| Shipment | `preparing` → `shipped` → `delivered` |
| Return | `requested` → `accepted` → `received` → `refunded`; `requested` → `rejected` |

- The database refuses any other step of an order (trigger `orders_keep_what_was_placed`, extended in this phase) and any other step of a return (`returns_move_forwards`).
- Every step of an order goes through `OrderTransitions`, as a conditional update with its history row in the same transaction. Two people pressing the same button take the step once; the second is told that the order has moved on.
- An order has at most one open payment attempt and at most one attempt that paid for it (partial unique indexes), and one shipment.
- What a buyer is told about paying (`unpaid`, `in_progress`, `failed`, `expired`, `paid`, `under_review`) is worked out from the attempts by a pure function (`payment-state.ts`).
- ADR 0008 and the first plan named an `exception` order state and an `authorised` payment state. Neither was built. A payment that needs a person is a flag on the payment, not a state of the order, so that the order's own state always says what became of the goods.

### 6. Stock: kept at payment, taken at dispatch

- Placing an order holds its stock for the payment window (0019, 0020).
- Paying **secures** the hold: `StockService.secure` takes away its expiry, for all of the order's holds or none. Nothing is taken from the warehouse count yet, and no movement is written.
- Handing the order to the carrier **commits** the hold: `on_hand` and `reserved` go down together and a `sale` movement is written.
- Cancelling a paid order before dispatch **releases** the hold.
- ADR 0019 expected the hold to be committed when payment is confirmed. Dispatch was chosen because goods that are still in the warehouse are still on hand; the count of the warehouse then matches what is on the shelf.
- Goods that come back are not put into stock automatically. Staff do that on the stock page with a reason, because whether returned goods can be sold again is a judgement.

### 7. Refunds can never exceed what was received

- **No request names an amount to refund.** A cancellation refunds what was paid; a return refunds the value of its goods at the order's own prices; a staff refund of a held payment refunds what remains of it. The server works each out.
- `payment_attempts.refunded_minor` is raised by a conditional update, `WHERE refunded_minor + x <= captured_minor`, in the transaction that creates the refund. The table has the same rule as a CHECK. Four staff refunding one payment at once make one refund; the others are answered 409 `REFUND_EXCEEDS_PAYMENT`.
- A refund is sent to the provider by the worker (outbox event `payment.refund_requested`), never from a request. It becomes `processed` when the provider's signed `refund.processed` message arrives. If the provider refuses, the refund is `failed` and the figure is lowered again.
- A `refund.*` message for another amount than the refund's is filed and flagged, and changes nothing.
- The store keeps the provider's references and amounts. **It keeps nothing about a card, a bank account or a UPI id**, and no page asks for one.

### 8. Cancelling

- A buyer cancels an order that waits for payment (0020) or one that is paid for and not yet being packed. Staff with the order role cancel, with a reason and an audit event, until the order is handed to the carrier.
- Cancelling a paid order is one transaction: the conditional update, the history row, the release of the stock, the removal of a shipment that was only being prepared, the full refund, and the event that tells the buyer.
- A cancellation and a "start packing" at the same moment: one of them happens. This is tested.

### 9. The order summary

- When an order is confirmed, one `order_documents` row is written: a number of its own (`OS-XXXXX-XXXXX`), the name the store traded under that day, how it was paid, when, and whether it was a simulated payment. The table is append-only.
- The page of the summary shows that row with the order's own lines, addresses and amounts, which cannot change (0020). Nothing is read from the catalogue or the address book.
- **It is not a tax invoice and says so at the top.** It states no tax, no tax number and no legal name, because none has been approved (D6). The `invoice_lines` of the first data model were not built: the order's own lines are already a snapshot.

### 10. Messages to the buyer

- Six emails: order confirmed, sent, delivered, cancelled after payment, refund confirmed, return decided. Each is sent by an outbox handler through `MailService` (0007, 0016).
- `notifications` has a unique `outbox_event_id`. A handler that runs twice for one event sends one email.
- An email states what the store knows: the order's reference, the amount, the carrier and its reference. It states no delivery time.

### 11. Returns

- A return can be asked for an order that was delivered, until the return window ends, for lines of that order and a number of packs of each. The request names no amount.
- Across all returns of an order that were not rejected, no line may go back in more packs than were ordered. The service checks it with the order's row locked, and the database checks it again (trigger `return_items_within_order`). Return lines cannot be changed or removed afterwards.
- Staff with the order or support role accept or reject, once. Rejecting takes a reason, which the buyer sees. Recording that the goods came back needs the order role, because it refunds: the refund is created in the same transaction, within the bounds of section 7.
- The return becomes `refunded` when the provider confirms the refund.

### 12. Who may do what

| Action | Roles |
|---|---|
| Read orders, shipments, returns | `staff_orders`, `staff_support`, `admin` |
| Start packing, send, deliver, cancel, refund a held payment, record returned goods | `staff_orders`, `admin` |
| Accept or reject a return | `staff_orders`, `staff_support`, `admin` |

- The lists are constants in `packages/contracts/src/orders-admin.ts`, used by the API's `@RequireStaff` and by the pages' `requireStaff`.
- A buyer's order, payment state, summary and returns are read with the buyer's id in the query. Another buyer's is 404.
- Staff see the buyer's name and the delivery address, which the work needs. No email address is sent to the order pages.
- Each staff step writes an audit event (`order.*`, `payment.*`, `return.*`). Audit data holds references and amounts, never an address or a name.

## Consequences

- Every scenario of the Phase 8 gate can be shown without an external account: success, failure, expiry, duplicate, late and mismatched payments.
- Adding a real provider's test mode means writing one adapter and mapping its messages onto the five the store understands (`payment.captured`, `payment.failed`, `payment.expired`, `refund.processed` and `refund.failed`). The order logic does not change. It needs the owner's approval and test keys first.
- The simulator's webhook key is derived from `APP_SECRET`. A real provider's secret is a setting of its own and never in source control.
- Staging can run the simulator; production cannot. Until a provider is approved, a production deployment could take orders and no payments.
- There is no partial dispatch, no partial cancellation and no exchange. A return refunds goods only.
- A payment under review waits for a person. Nothing reminds staff of it yet; the back-office dashboard of Phase 10 should count them.
- Tax, a tax invoice and the legal name of the seller remain to be built once D6 is decided. The order summary was made so that a tax invoice can be a second kind of `order_documents` row.

## Differences from the plan

- The `exception` and `authorised` states, and the `invoices` and `invoice_lines` tables of the first data model, were not built, as explained above. The summary is `order_documents`.
- Stock is committed at dispatch, not at payment (section 6). This amends the last consequence of 0019.
- A second migration (`returns_keep_their_lines`) was added during the phase, when a test showed that the database allowed a return line to be rewritten.
