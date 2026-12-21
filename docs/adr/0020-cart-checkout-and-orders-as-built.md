# 0020. Cart, checkout and orders as built

Date: 20 December 2026. Status: Implemented in Phase 7; owner review pending. Carries out [0005](0005-money-and-pricing.md), builds on [0017](0017-catalogue-as-built.md) (what is on sale) and [0019](0019-stock-suppliers-and-delivery-as-built.md) (holding stock, the delivery answer), and keeps to [0010](0010-marketplace-boundaries.md).

## Context

Phase 7 lets a buyer choose goods and place an order for them. It stops short of payment, which is Phase 8: an order is placed "waiting for payment", holds its stock for a set time, and then either the buyer cancels it or it lapses. This record states what was built and the rules later phases must keep.

Two business decisions were still open when the phase began. Both were taken at their recorded defaults and can be changed without a new design:

- **D24** (may a size with no stock record be ordered?): no. It cannot be added to a cart, and a cart line whose stock record has gone says so.
- **D6** (tax): not configured. Tax is zero, every summary has a row that says "Not shown", and the page says that it is not a tax invoice.

## Decisions

### 1. A cart stores choices, never amounts

- A cart belongs to an account or to a browser. A cart line is an offer and a number of packs. **No price or total is stored for charging**: every read works the price out again from the offer as it is now.
- The one figure kept with a line is the price of one pack that the buyer was last shown (`seen_price_minor`). It exists only so that the page can say "one pack was ₹210 and is ₹230 now". It is brought up to date when the buyer says they have seen the prices, changes the line's quantity, or places an order.
- The price of one pack is the offer's price, or the price of the quantity band the number of packs falls in. **Only bands for every buyer (`audience: 'all'`) are read.** Business bands stay unsent until Phase 9, as 0017 says.
- A line's amount is that price times the packs; the subtotal is the sum of the lines that can be ordered. All are integer paise, worked out by `cart.pricing.ts`, which is pure and has no database in it.
- A cart holds at most 50 lines of at most 9,999 packs each.

### 2. Whose cart it is

- A visitor's cart is named by a random token in an `HttpOnly` cookie (`cart`, or `__Host-cart` over HTTPS). The database keeps only the SHA-256 of the token, so a copy of the database opens nobody's cart. The cart lapses `CART_GUEST_DAYS` (30) after the last thing was added, and the worker removes lapsed ones.
- An account has at most one active cart, which a partial unique index enforces. It is made on first use with `INSERT … ON CONFLICT DO NOTHING`, so two first requests at once still make one.
- Every change locks the cart's row first. Two changes to one cart run one after the other.
- A line is found only inside the caller's own cart: the cart's id is part of every query. **Another person's line is "not found"**, the same answer as a line that does not exist.
- A session that still owes its authenticator code counts as not signed in.

### 3. What can be in a cart, and what the cart says about it

- A size can be added when it is on sale to the public at a price (`PUBLIC_PRODUCT`, `ON_SALE_VARIANT` and `SELLING_OFFER` of the catalogue, not rewritten here, and sale mode `buy`), in a quantity it is sold in (its minimum and step), and when one warehouse in use could supply that many packs by itself.
- A refusal says what is wrong in words, beside the quantity. **It never says how many packs the store has.**
- Things change after a line was added. A cart is never emptied behind the buyer's back; the line stays and carries one of five notes: no longer sold (and then no price is stated), no longer sold in this quantity, out of stock, not enough stock, no stock record. A cart with such a line cannot be checked out until the buyer changes or removes it.
- "Out of stock" may be said of a buyer's own cart line, as it may on a product page. A number of packs in stock is still said nowhere.

### 4. Signing in brings the cart along

- After a completed sign-in the page server asks the API to add the browser's cart to the account's cart (`POST /cart/merge`). It can also be asked for from the cart page, which offers it whenever a signed-in buyer's browser still carries a visitor's cart.
- A size that both carts hold keeps **the larger of the two quantities**, not the sum: the sum would order more than the buyer chose on either side.
- The visitor's cart is then closed and its cookie removed. Asking again adds nothing.
- Merging never fails a sign-in. If it does not happen then, the cart page offers it.

### 5. What delivering a basket costs

- `DeliveryService.quoteBasket` answers for a whole basket from the same three tables as the product page's check (0019): the PIN code list, the methods and the charges.
- The basket's weight is the sum of its packs' packed weights; its length is the longest packed length. If any item has no packed weight or length and a method has a limit, the answer for that method is "cannot tell", never "fits".
- A method can be chosen only when the basket fits it and a charge is set for the basket's value in that area. A method that cannot be chosen is shown with the reason and has no control.
- No method means "not known". **Nothing says "free", and nothing states a delivery time.**

### 6. The checkout shows the order exactly as it would be placed

- The buyer's choices (delivery address, billing address, delivery method) are kept with the cart, so a buyer who leaves comes back to them. There is no separate checkout session to expire or lose.
- With nothing chosen, the delivery address is the one marked as the default for delivery, or the buyer's only address; the bill goes to the delivery address; and when exactly one method can take the order, that is the method. Otherwise the buyer must choose.
- `GET /checkout` answers with the lines at today's prices, the addresses, the delivery answer, the amounts (goods, delivery, tax as "not configured", total), a list of what stands in the way (`issues`), and, when nothing does, a **`pricingHash`**.
- The hash is SHA-256 over everything an order copies and charges: the buyer, each line's offer, seller, code, name, pack, quantity, price and amount, both addresses as text, the method and every amount. It is `null` while there is an issue.
- The plan named a `POST /checkout/validate`. What was built is `GET /checkout` and `PUT /checkout` (the choices), because the validated state is something to read, and reading it must be safe to repeat.

### 7. Placing an order: one transaction, and only the order that was shown

`POST /orders` takes the hash, the buyer's acceptance of the terms, and an `Idempotency-Key` header. **It takes no amount.** In one transaction:

1. The key is recorded (`idempotency_keys`, unique for the buyer and the purpose) with a hash of the request. If it is already there with the same request and an order, that order is the answer again (`Idempotent-Replayed: true`). The same key with another request is refused.
2. The buyer's overdue orders are lapsed, the cart is locked, and the checkout is worked out again from the database.
3. An order of the buyer's that is still waiting refuses another (`ORDER_OPEN`). Any issue refuses the order (`CHECKOUT_NOT_READY`, listing the issues). **A hash that differs from the one presented refuses it (`CHECKOUT_CHANGED`)**: something that the buyer would be charged for or sent to has changed since they were shown it.
4. The order and its lines are written, copying every code, name, pack, price and address.
5. The stock is held through `StockService.reserve` for the order's reference. If the stock went to someone else a moment before, the hold is refused and the whole transaction is undone: no order exists.

All three refusals are 409 and place nothing. The page shows the order as it now is, says that nothing was ordered, and **clears the tick box**, so that agreeing to the changed order is something the buyer does.

- The idempotency key is made by the page that shows the form and travels in the form. Pressing twice, or sending the form again after a lost answer, sends the same key. A changed order gets a new page and a new key.
- An order's reference is `SO-XXXXX-XXXXX`, from 32 letters and digits that cannot be misread for each other (no I, L, O or U). It says nothing about how many orders there are.

### 8. An order keeps what it was placed with

- `orders` and `order_items` hold copies: product code, name, size, pack, quantity, price of one pack, amount, both addresses, the method's code and name, every amount, `seller_id` on each line (0010).
- A database trigger refuses any change to an order except its status and the time it was closed, refuses a status that is not a step forward, and refuses deletion. `order_items` and `order_status_history` are append-only. **A later change of price, of a product's name or of the buyer's address book does not reach an order.**
- The address-book rows an order was placed with may be deleted afterwards; the order has its own copy.

### 9. An order waits, then is cancelled or lapses

- States in Phase 7: `pending_payment`, `cancelled`, `expired`. **There is no paid state and no route that could set one.** Phase 8 adds payment, and only a confirmation the server verified may move an order on.
- An order waits `STOCK_RESERVATION_TTL_SECONDS` (15 minutes unless set). Its stock hold lasts two minutes longer, so that the order's own lapse, not the stock sweep, is what gives the stock back.
- Closing an order is one conditional update (`WHERE status = 'pending_payment'`), a line of status history, and the release of its hold, in one transaction. Whoever asks second changes nothing. Cancelling a cancelled order answers as the first time; cancelling a lapsed one is refused.
- An order lapses when it is next read after its time, when its buyer next places an order, or when the worker's `OrderSweeper` finds it (every `ORDER_SWEEP_INTERVAL_MS`, each order in a transaction of its own, so that one that cannot be closed does not stop the rest).
- **The cart is kept** while an order waits and after it is cancelled or lapses: the buyer can check out again at the prices then. While an order waits, the cart's lines are not checked against stock, because the order is what holds their stock.
- One order may wait at a time for each buyer. A database index allows one open order for each cart.
- The buyer's cancellation writes status history, not an audit event: it is the buyer's own act on their own record, not a privileged change.

### 10. The pages

- `/cart` is anybody's. `/checkout` and `/checkout/order/:id` begin with `requireUser`; a visitor is sent to sign in and comes back. They sit in the store's frame, not the account's.
- Every amount on these pages was sent by the API for that page. The shared parts (`components/checkout/order-parts.tsx`) multiply and add nothing.
- Every change is a form with the form token, sent to the page's `action`. The pages work without scripts.
- An order page says what the server says about the order. No address or parameter changes it, and no page says "paid".
- A sample product's line says "Demo product" beside its code and "demo price" beside its price.
- The header shows how many lines the cart has. A browser with neither a cart cookie nor a session is not asked about.

## What was left out, and where it goes

- **Paying, order emails, the buyer's list of orders, staff's view of orders**: Phase 8. An order placed now has only the one page.
- **Tax**: needs the owner's decision (D6). The amounts have a place for it.
- **Prices for verified businesses and quotations**: Phase 9.
- **Availability on product cards and as a list filter** (known issue 45): not needed for a cart, and not done here.
- **Splitting one line across warehouses** (known issue 43): still not done; one warehouse must hold a line by itself.
- **A returning visitor's cart on another device**: a visitor's cart lives in one browser. Signing in is what carries it.

## Consequences

- Nothing a browser sends can change what an order costs: the only inputs are a product code, a number of packs, the ids of the buyer's own addresses, a method's code, a hash and a key.
- A price or stock change between "shown" and "placed" is caught by the server and explained; the buyer is never charged for an order they were not shown.
- The same request sent twice places one order.
- Stock held for an order nobody pays for comes back by itself, once.
- Phase 8 has a fixed point to build on: an order in `pending_payment` with its amounts, a hold with a known end, and a rule that only the server moves it on.

## Checked by

`apps/api/test/cart.int-spec.ts` and `apps/api/test/checkout.int-spec.ts` against a real database (quantities, bands, stock and price changes, a place the store does not deliver to, the same request twice and at once, merging, lapsing, another buyer's cart and order, the triggers); `cart.pricing.spec.ts`, `checkout.pricing.spec.ts`, `basket.spec.ts` and `order-number.spec.ts` for the pure parts; `e2e/cart.spec.ts` in a browser. The rules of sections 1, 2, 7 and 9 were each switched off in turn to see the tests fail; the results are in [PROJECT_STATUS.md](../PROJECT_STATUS.md).
