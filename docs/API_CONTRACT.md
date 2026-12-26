# Preliminary API Contract

Phase 0 baseline, updated after Phase 7 on 20 December 2026.

For what is built, the reference generated from the code is the source of truth: `/api/v1/docs` (the document itself at `/api/v1/docs-json`), served everywhere except production. Built so far: the error format, validation against the shared schemas, the request reference, the baseline rate limit, the Platform endpoints (Phase 1), the public catalogue with a plain interim search (Phase 2, from the database since Phase 4), accounts, sessions, addresses, business accounts, staff roles and the audit log (Phase 3), the staff catalogue with publication, pictures and import (Phase 4), and search proper, suggestions, list filters and orders, related products and the delivery check (Phase 5), and stock, warehouses, suppliers, delivery areas, methods and charges for staff, with availability and delivery methods in the public answers (Phase 6), and the cart, the checkout and orders that wait for payment (Phase 7), and payments through the simulator, the steps of a paid order, order summaries, refunds and returns (Phase 8). Everything else in this file is the intended shape.

## Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1`. Breaking changes need `/api/v2`; v1 stays compatible for future mobile clients. |
| Origin | Browsers reach the API through the web server on the same origin, which forwards `/api/*` ([ADR 0011](adr/0011-web-server-single-origin.md)). Other callers use the API's own address and must be on its CORS allow-list. |
| Format | JSON, UTF-8. Field names in camelCase. |
| Money | Integer paise plus currency: `{ "amountMinor": 24000, "currency": "INR" }`. The client formats it; it never calculates totals. |
| Time | ISO 8601 UTC strings. |
| IDs | UUID strings. Public pages use slugs. |
| Validation | Zod schemas in `packages/contracts`, enforced on the server for every request. |
| Authentication | Built: an opaque session token in a cookie (HttpOnly, SameSite=Lax, Secure over https), named `session` over http and `__Host-session` over https. The token means nothing by itself; the server looks it up. Not built: sending the same token as a bearer header, which is how a future mobile client would sign in ([ADR 0016](adr/0016-authentication-as-built.md)). |
| Access | Every route declares who may call it: Public, User (signed in) or a staff role. A route that declares nothing is refused, and a test fails. |
| CSRF | Built: every `POST`, `PUT`, `PATCH` and `DELETE` needs the `X-CSRF-Token` header with the token from `GET /auth/csrf` (or from the session answer), the `csrf` cookie that token was made for, and an `Origin` on the allow-list. A request marked `Sec-Fetch-Site: cross-site` is refused. This applies to public routes too, sign-in included. Failure is 403 `CSRF_FAILED`. |
| Idempotency | Built for `POST /orders`: the `Idempotency-Key` header is required (16 to 64 letters, digits, `_` or `-`). The same key with the same request answers with the order already placed and the header `Idempotent-Replayed: true`; the same key with another request is 409. A key belongs to one buyer. Built the same way, in Phase 9, for `POST /me/quotes/:id/accept`. No other route takes the header: paying and refunding are kept to once by the rules of [ADR 0021](adr/0021-payments-and-order-lifecycle-as-built.md), not by a key. |
| Pagination | `?page=1&pageSize=24`; response `{ items, page, pageSize, total }`. Maximum page size 100. Built for `/products` and `/search`; a page past the end is an empty list, not an error. |
| Rate limits | Built: 300 requests a minute per client address on every route except the health checks (configurable). Built in Phase 3: a second, stricter limit of 10 requests a minute per client address on registering, signing in, the sign-in code, both emailed-link requests and both password-recovery requests (configurable). Planned: stricter limits on `/search/suggest`, `/quotes`, `/delivery/check`. Returns 429 with `Retry-After`. The counters are kept in each API process. |
| Request reference | Every response has `X-Request-Id`; errors repeat it in the body. A caller may send its own (8 to 64 letters, digits, dots, underscores or hyphens) and it is kept; anything else is replaced. |

### Error format

All errors use `application/problem+json`:

```json
{
  "type": "about:blank",
  "title": "Validation failed",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "One or more fields are invalid.",
  "requestId": "…",
  "errors": [{ "path": "quantity", "code": "BELOW_MINIMUM", "message": "Minimum quantity is 2 packs." }]
}
```

- `code` is the stable value for programs to act on. `title` and `detail` are wording for people and may change.
- `type` is `about:blank`, which in RFC 9457 means there is no separate page describing the error.
- `errors` is present for validation failures. Each entry names the field, a reason code (today the schema's own, such as `TOO_SMALL` or `INVALID_TYPE`; business rules add theirs later) and a message that is safe to show next to the field.

| Status | `code` | Used for |
|---|---|---|
| 400 | `MALFORMED_REQUEST` | The request could not be read |
| 401 | `UNAUTHENTICATED` | Not signed in |
| 401 | `INVALID_CREDENTIALS` | Sign-in refused. One answer for an unknown address, a wrong password and a locked account |
| 401 | `SESSION_EXPIRED` | There was a session and it has ended: timed out, signed out or replaced |
| 401 | `MFA_REQUIRED` | The password was accepted; the code from the authenticator app is still owed |
| 403 | `FORBIDDEN` | Signed in but not permitted |
| 403 | `CSRF_FAILED` | The request did not prove that it came from one of the site's own pages |
| 403 | `EMAIL_NOT_VERIFIED` | The password was right, but the email address has not been confirmed. Only ever sent after a correct password |
| 403 | `ACCOUNT_SUSPENDED` | The password was right, but the account is suspended |
| 403 | `MFA_CODE_INVALID` | The sign-in code is wrong, or has been used already |
| 403 | `MFA_ENROLMENT_REQUIRED` | A member of staff must switch on two-step sign-in before using a staff route (when `STAFF_MFA_REQUIRED` is on) |
| 404 | `NOT_FOUND` | Not found, and also for another user's record (existence is not revealed) |
| 405 | `METHOD_NOT_ALLOWED` | Method not supported at this address |
| 409 | `CONFLICT` | State conflict. Built: a second business for one account, a decision that does not fit the business's status, the address limit, a staff role for an account that has not confirmed its email address. Since Phase 7: a size that cannot be ordered, a quantity it is not sold in, a full cart, an idempotency key used again with another request, cancelling an order that has lapsed. Planned: expired quote |
| 409 | `CHECKOUT_CHANGED` | The order is no longer the one the buyer was shown: the `pricingHash` presented is not the one the server works out now. Nothing was ordered |
| 409 | `CHECKOUT_NOT_READY` | The order cannot be placed as it stands. `errors` lists what stands in the way under the path `checkout`, each with a code from the checkout's `issues`. Nothing was ordered |
| 409 | `ORDER_OPEN` | An order of this buyer is already waiting for payment; it must be paid for, cancelled or lapse before another is placed |
| 409 | `INSUFFICIENT_STOCK` | Fewer packs can be sold than were asked for, and nothing was held. From the cart, `errors` names the `quantity` field; from `POST /orders`, each product code that fell short, with `INSUFFICIENT` or `NOT_TRACKED`. Never a number of packs |
| 401 | `WEBHOOK_SIGNATURE_INVALID` | A message to the payment webhook is not signed by the provider, or its signature is outside the allowed time. Nothing was stored |
| 409 | `REFUND_EXCEEDS_PAYMENT` | Nothing is left of the payment to refund. Nothing was refunded |
| 503 | `PAYMENT_UNAVAILABLE` | No payment provider is set up (`PAYMENT_PROVIDER=none`), so a payment cannot be started. The order is kept |
| 410 | `LINK_EXPIRED` | An emailed link that is wrong, expired or already used. One answer for all three |
| 413 | `PAYLOAD_TOO_LARGE` | Request body larger than the endpoint accepts: 100 kB everywhere, except 4 MB for a picture upload and for an import file |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Content type not supported |
| 422 | `VALIDATION_FAILED` | One or more fields are invalid |
| 429 | `RATE_LIMITED` | Too many requests |
| 500 | `INTERNAL_ERROR` | Server error |
| 502 | `UPSTREAM_UNAVAILABLE` | Sent by the web server when it cannot reach the API |
| 503 | `SERVICE_UNAVAILABLE` | A dependency is not ready |

The list lives in `packages/contracts/src/problem.ts`. More specific codes are added there as features need them; clients must treat an unknown code as its HTTP status.

Stack traces and internal messages are never returned. The cause of a 500 goes to the server log under the request reference.

## Endpoints

Access: Public, User (signed in), Business (approved business member), or a staff role.

### Platform (Phase 1)

| Method and path | Purpose | Access |
|---|---|---|
| `GET /health` | Process is alive. Says nothing about the database | Public |
| `GET /health/ready` | Database reachable and every migration shipped with the build applied | Public |
| `GET /docs`, `/docs-json` | OpenAPI UI and document | Public outside production |

Built in Phase 1. Both health answers are sent with `Cache-Control: no-store` and are not rate limited.

```json
{ "status": "ok", "version": "0.0.0-dev", "uptimeSeconds": 42, "timestamp": "2026-12-18T16:25:04.123Z" }
```

`GET /health/ready` answers 200 when ready and 503 when not, with the same body shape in both cases:

```json
{
  "status": "not_ready",
  "checks": { "database": "up", "migrations": "pending" },
  "timestamp": "2026-12-18T16:25:04.123Z"
}
```

`database` is `up` or `down`. `migrations` is `applied`, `pending`, `failed`, or `unknown` when the database is down. The reason for a failure goes to the log, never into the response.

### Catalogue, public (Phases 2, 4 and 5; FR-01 to FR-04, FR-06)

Built. The paths and the card shape are those of Phase 2; since Phase 4 the answers come from the database ([ADR 0017](adr/0017-catalogue-as-built.md)); Phase 5 added filters, orders, search proper, suggestions, related products and the delivery check ([ADR 0018](adr/0018-discovery-as-built.md)). Tested by `apps/api/test/catalogue.int-spec.ts` and `apps/api/test/discovery.int-spec.ts`. The shapes are in `packages/contracts/src/catalogue.ts` and `delivery.ts`.

| Method and path | Purpose | Answers | Access |
|---|---|---|---|
| `GET /categories` | Every category the store shows: each top-level category in its order, followed by its subcategories | `{ items: Category[] }` | Public |
| `GET /categories/:slug` | One category | `Category`; 404 if there is none or it is not shown; 422 if the slug is not a possible one | Public |
| `GET /categories/:slug/filters` | What the category's list can be narrowed by, counted for the filters given (the list filters below) | `ListingFilters`; 404 if the category is not shown | Public |
| `GET /products` | One page of product cards. Optional `category` (a slug; a category's list includes its subcategories' products), `featured` (`true` or `false`: the home page selection), `sort` and the list filters below | `{ items: ProductSummary[], page, pageSize, total }`. A category that does not exist gives an empty list | Public |
| `GET /products/:slug` | One product with its description, specifications, sizes, prices for larger quantities and approved pictures | `ProductDetail`; 404 if there is none or it is not public; 422 if the slug is not a possible one | Public |
| `GET /products/:slug/related` | Up to four other products of the same category, those sharing the most specification values first | `{ rule: "same_category", items: ProductSummary[] }`; 404 as for the product | Public |
| `GET /search?q=` | Categories and products that match the text. `q` is required, is trimmed, and is 1 to 100 characters; longer is a 422, never cut short. Optional `category` (a top-level slug), `sort` (default `relevance`) and the list filters | `{ query, correctedQuery, categories: Category[], products: { items, page, pageSize, total }, filters: ListingFilters }` | Public |
| `GET /search/suggest?q=` | Suggestions while typing: `q` of 2 to 100 characters | `{ query, categories: [{ slug, name }] (at most 3), products: [{ slug, title, sku, demo }] (at most 6) }` | Public |
| `GET /delivery/check?pincode=` | Whether the store delivers to a six-digit PIN code and, since Phase 6, how and for what charge. Optional `sku` and `quantity` (1 when left out): the size being looked at | `{ pincode, serviceable, area: { city, state } or null, demo, methods }`; 422 if it is not a PIN code. See "The delivery answer" below | Public |
| `GET /media/:key` | The file of an approved picture of a public product. Sent with `X-Content-Type-Options: nosniff` and cached for a day | The image; 404 for anything else, including a picture that is not approved, whose product is not public, or that is a stand-in where demo data is not allowed | Public |

Only what is public is ever answered: a published product, in a category that is shown and not restricted (and whose parent is too), with at least one size on sale. A draft, a product in review and one taken out of the store are 404, the same as an address that never existed.

`ProductSummary`, what a card shows:

```json
{
  "slug": "hex-bolt-m8-40mm-zinc",
  "title": "Hex bolt M8 × 40 mm, zinc plated",
  "sku": "DEMO-FF-5001",
  "category": { "slug": "fasteners-fixings", "name": "Fasteners and fixings" },
  "brand": { "slug": "northfield-demo", "name": "Northfield (demo brand)" },
  "variantCount": 2,
  "pack": { "quantity": 50, "unit": "piece" },
  "price": { "amountMinor": 24000, "currency": "INR" },
  "saleMode": "buy",
  "demo": true
}
```

- A product comes in one or more sizes or packs (variants). `sku`, `pack`, `price` and `saleMode` are those of the first one, and `variantCount` says how many there are.
- `price` is for one pack. `pack.unit` is `piece`, `pair`, `set` or `metre`. `saleMode` is `buy` or `quote_only`; an item sold by quotation only has a price of zero and the store shows "Price on quotation".
- `brand` is `null` when the product has none.
- `demo: true` means the item is sample data: its name, code and price are made up. Every screen that shows such an item must label it.
- `ProductDetail` is the summary plus `description` (plain text), `specifications` (`{ code, label, value, unit }`, those that hold for every size), `variants` and `images` (`{ url, alt, width, height }`, approved pictures only). Since 26 December 2026 the summary has an optional `image`, the product's first picture, and a picture has `standIn: true` where it is a sample from another site, which only a development or test API sends.
- A variant is `{ sku, name, pack, price, saleMode, minQuantity, quantityStep, specifications, priceTiers }`. `priceTiers` are the lower prices for larger quantities that anyone may have: `{ minQuantity, maxQuantity, price }`, lowest quantity first. **Prices for verified businesses only are never sent**, to anyone, until Phase 9 builds business pricing.
- There is no rating field and no delivery field. Since Phase 6 each variant of a `ProductDetail` has `availability`: `in_stock`, `out_of_stock` or `not_tracked` (the store keeps no stock record of the size). It is a word, never a number, and a card (`ProductSummary`) does not carry it. Fields are only ever added to these shapes.
- A `Category` is `{ slug, name, navLabel, description, includes, segments, parentSlug }`. `navLabel` is the short name for navigation bars, `includes` lists the kinds of item in it, `segments` says which buyers it is for (`home`, `office`, `business`), and `parentSlug` is `null` for a category of the top level.
- Since Phase 5, `ProductDetail` also has `specificationFields` (`{ code, label, unit }` for every specification its category asks for, so that a page can show the ones without a value as "Not specified") and `unavailableVariants` (`{ sku, name, pack, specifications }`: sizes that staff marked "shown as unavailable"; they carry no price).

**List filters and orders (Phase 5).** The same parameters on `GET /products`, `GET /categories/:slug/filters` and `GET /search`:

- `sort`: `name`, `price_asc`, `price_desc`, `newest`; search also has `relevance`, its default. Without `sort` a product list is in the store's own order.
- `brand`: a brand slug, repeated for several. `attr`: `code:value` for a specification, repeated (`attr=material:Brass&attr=size_mm:100`). `priceMin`, `priceMax`: paise, for one pack. At most 20 values of each.
- Values of one filter widen the list; different filters narrow it. A filter code the category does not have is ignored, not refused.
- The price filtered and sorted is the card's: that of the product's first size on sale. A product sold by quotation has no price, is outside every price range and comes last in both price orders.
- `ListingFilters` is `{ facets, priceRange, total }`. A facet is `{ kind: "category" | "brand" | "attribute", code, label, unit, values: [{ value, label, count, selected }] }`; `count` is the number of products the value would leave with the other filters applied. Only specifications the category marks as filterable become facets, a facet that could not change the list is left out, and the `category` facet appears in search answers only. `priceRange` is the lowest and highest price in the list as filtered by everything but price, or `null`.

**Search (Phase 5).**

- Every word must be found, in a product's title, codes, brand, category or specification values (those of its sizes included). A word may be the beginning of a longer one; a number must match exactly; small words are ignored; a plural also finds its singular; and a word or phrase in a synonym group also finds the others of its group. Case and punctuation are ignored, so `demo-ff-5001` finds the product with that code. Text made only of punctuation finds nothing. `query` returns the text as the server read it.
- Order under `relevance`: an exact product code, a code that begins with the text, a title with every word, then the rest.
- `correctedQuery` is `null` unless the text as typed found no product and no category and a nearby spelling did; then it is the text that the results are for.
- The size codes of a product find the product, an unavailable size's code included.
- The web server never passes search text into a log line; both services log the path without its query string.

### Auth and account (Phase 3; FR-07, FR-16). Built

Sessions and sign-in:

| Method and path | Purpose | Access | Answer |
|---|---|---|---|
| `GET /auth/csrf` | The token for `X-CSRF-Token`; sets the `csrf` cookie when there is none | Public | 200 `{ csrfToken }` |
| `GET /auth/session` | Who is signed in | Public | 200 session (below). Never 401: with no session, `authenticated` is false |
| `POST /auth/register` | Create an account and email a confirmation link | Public, strict limit | 202 `{ status: "accepted" }`, the same whether or not the address already has an account |
| `POST /auth/verify-email` | Confirm the address with the token from the emailed link | Public | 200 `{ status: "done" }`; 410 `LINK_EXPIRED` |
| `POST /auth/resend-verification` | Email a new confirmation link | Public, strict limit | 202 `{ status: "accepted" }` whatever the address. At most one email a minute for each account |
| `POST /auth/session` | Sign in with email address and password | Public, strict limit | 200 session and the session cookie; 401 `INVALID_CREDENTIALS`; 403 `EMAIL_NOT_VERIFIED`, `ACCOUNT_SUSPENDED` |
| `POST /auth/session/mfa` | Finish signing in with the code from the authenticator app | A session that still owes its code, strict limit | 200 session; 403 `MFA_CODE_INVALID` |
| `DELETE /auth/session` | Sign out. Ends the session on the server and clears the cookie | Public (signing out twice is not an error) | 200 `{ status: "done" }` |
| `POST /auth/password/forgot` | Email a link for choosing a new password | Public, strict limit | 202 `{ status: "accepted" }` whatever the address |
| `POST /auth/password/reset` | Set a new password with the token from the emailed link. Ends every session of the account | Public, strict limit | 200 `{ status: "done" }`; 410 `LINK_EXPIRED` |

The session answer is `{ authenticated, mfaPending, user, csrfToken }`. `user` is null until sign-in is complete, and otherwise holds `id`, `email`, `fullName`, `phone`, `emailVerified`, `roles` (staff roles only), `isStaff`, `business` (name, status and the caller's part in it, or null), `pricingAudience`, `mfaEnabled`, `mfaEnrolmentRequired` and `createdAt`.

`pricingAudience` is `"business"` only while the account belongs to a business whose status is `approved`; otherwise it is `"all"`. The server works it out for each request from the database. No request can set it, and nothing the client sends is used to decide a price.

Emailed links are consumed by `POST` only, so a mail scanner that opens the link does not use it up. A confirmation link works for 24 hours and a password link for 30 minutes; each works once, and a newer link replaces the older one.

Five wrong passwords in a row lock sign-in for the account for 15 minutes. During that time the answer is the same `INVALID_CREDENTIALS`, so the lock itself tells a guesser nothing.

The signed-in account:

| Method and path | Purpose | Access | Answer |
|---|---|---|---|
| `GET /me` | Own account | User | 200 account |
| `PATCH /me` | Change name and phone number. The email address cannot be changed | User | 200 account |
| `POST /me/password` | Change the password; needs the current one. Ends the account's other sessions | User | 200 `{ status: "done" }`; 422 when the current password is wrong |
| `POST /me/mfa/setup` | Start switching on two-step sign-in | User | 200 `{ secret, otpauthUri }`, shown once |
| `POST /me/mfa/confirm` | Finish, with a code from the app | User | 200 account; 403 `MFA_CODE_INVALID` |
| `POST /me/mfa/disable` | Switch it off; needs the password | User | 200 account. Refused for staff while `STAFF_MFA_REQUIRED` is on |
| `GET /me/addresses` | Own addresses, default first | User | 200 `{ items }` |
| `GET /me/addresses/:id` | One address | User (owner) | 200 address; 404 for another account's |
| `POST /me/addresses` | Add an address; the first becomes the default | User | 201 address; 409 at 20 addresses |
| `PUT /me/addresses/:id` | Replace an address, or make it the default | User (owner) | 200 address; 404 |
| `DELETE /me/addresses/:id` | Remove it | User (owner) | 200 `{ status: "done" }`; 404 |
| `POST /business-applications` | Apply for a business account. The caller becomes its owner | User | 201 business, status `submitted`; 409 when the account already belongs to one; 422 for a GSTIN that fails its check digit or is already registered |
| `GET /me/business` | The caller's business, their part in it and `pricingAudience` | User | 200; `business` is null when there is none |
| `PUT /me/business` | Correct the details. Owner only, and only while `submitted` or `rejected`; correcting a rejected application submits it again | User (owner) | 200; 404 with no business; 403 for a buyer member; 409 once approved or suspended |

There is no document upload in Phase 3. Staff check the GSTIN and the details outside the system and record the decision with a note.

A business has one of four statuses: `submitted`, `approved`, `rejected`, `suspended`. Staff move it with a decision: `approve` (from submitted), `reject` (from submitted), `suspend` (from approved) and `reinstate` (from suspended). The owner moves it from `rejected` back to `submitted` by correcting it.

### Catalogue still to come

What later phases add to the public catalogue above. The built endpoints keep their paths and shapes.

| Method and path | Purpose | Access |
|---|---|---|
| `GET /products` | Adds availability to a card and a filter on it. Not done in Phase 7: the cart did not need it (known issue 45) | Public |
| `GET /brands`, `/brands/:slug` | Brands. Built in Phase 11, see "Saved lists, brands, collections and comparison" below | Public |

Business tier prices will be returned only to approved business members (Phase 9).

### Cart, checkout and orders (Phase 7; FR-05, FR-06, FR-09). Built

What was built, and why, is in [ADR 0020](adr/0020-cart-checkout-and-orders-as-built.md). The shapes are in `packages/contracts/src/cart.ts` and `checkout.ts`.

**Whose cart.** A signed-in caller's cart is the account's. Anybody else's is the one named by the cart cookie (`cart` over http, `__Host-cart` over https; HttpOnly, SameSite=Lax), which the first `POST /cart/items` sets. A session that still owes its sign-in code counts as nobody. A line of another cart is 404.

| Method and path | Purpose | Access | Answers |
|---|---|---|---|
| `GET /cart` | The cart at today's prices: for each line the product, size, pack, quantity rule, price of one pack, amount, `priceWas` when the price has changed since the buyer was last shown it, and `issue` when the line cannot be ordered as it stands (`NO_LONGER_SOLD`, `QUANTITY_NOT_SOLD`, `OUT_OF_STOCK`, `NOT_ENOUGH_STOCK`, `NO_STOCK_RECORD`). Also `subtotal`, `canCheckOut`, `guestCartWaiting` and `openOrder`. An empty cart is an ordinary answer | Public | 200 |
| `GET /cart/count` | `{ lines }`, for the header | Public | 200 |
| `GET /cart/delivery?pincode=` | What delivering this cart to a PIN code would cost: `serviceable`, the area, and each method with `fits` (whether the whole cart is within its limits, or `unknown` when an item has no packed weight or length), `charge` (`null` when no charge is set for a cart of this value) and `selectable`. No time is stated | Public | 200; 422 for a PIN code that is not six digits |
| `POST /cart/items` | `{ sku, quantity }`. Adds to the line of that size if there is one. The size must be on sale to the public at a price, in a quantity it is sold in, and in stock in one warehouse | Public | 200 with the cart; 404 unknown size; 409 `CONFLICT` (not for sale, quantity rule, no stock record, cart full); 409 `INSUFFICIENT_STOCK` |
| `PATCH /cart/items/:id` | `{ quantity }`, the new number of packs | Public | 200 with the cart; 404; 409 as above |
| `DELETE /cart/items/:id` | Removes a line | Public | 200 with the cart; 404 |
| `POST /cart/prices-seen` | The buyer has seen today's prices: `priceWas` is cleared | Public | 200 with the cart |
| `POST /cart/merge` | Adds the browser's cart to the account's. A size in both keeps the larger quantity. Answers `{ added, combined, skipped, cart }` and removes the cookie. Asked again, it adds nothing | User | 200 |
| `GET /checkout` | The order as it would be placed: lines, the buyer's addresses in use, the delivery answer, `amounts` (`subtotal`, `delivery`, `tax` with `status: "not_configured"`, `total`), `issues`, `paymentWindowMinutes`, `openOrder`, and `pricingHash` (`null` while there is an issue) | User | 200 |
| `PUT /checkout` | `{ shipToAddressId, billToAddressId, deliveryMethodCode }`, each of which may be `null` for "not chosen". The addresses must be the caller's own | User | 200 with the checkout; 404 for an address that is not the caller's; 422 for a method that does not exist |
| `POST /orders` | `{ pricingHash, termsAccepted: true }` with `Idempotency-Key`. In one transaction: the checkout is worked out again, compared with the hash, the order and its lines are written and the stock is held. **No amount is accepted** | User | 201 with the order; 409 `CHECKOUT_CHANGED`, `CHECKOUT_NOT_READY`, `ORDER_OPEN`, `INSUFFICIENT_STOCK`, `CONFLICT` (key used with another request); 422 without the key or the acceptance |
| `GET /me/orders/:id` | One of the caller's orders: reference, status, the copied lines, addresses, method and amounts, `expiresAt`. An order whose time is up is lapsed before it is answered | User | 200; 404, also for another buyer's order |
| `POST /me/orders/:id/cancel` | Cancels an order that is waiting for payment and gives its stock back. Cancelling a cancelled order answers the same again | User | 200 with the order; 404; 409 for an order that has lapsed |

The checkout's `issues` are `ORDER_OPEN`, `CART_EMPTY`, `CART_LINE`, `NO_ADDRESS`, `NOT_DELIVERED_TO`, `NO_DELIVERY_METHOD`, `METHOD_NOT_CHOSEN` and `METHOD_NOT_AVAILABLE`, each with a sentence for the buyer.

An order's status is one of seven since Phase 8 (below). None is taken from the caller.

The plan's `POST /checkout/validate` became `GET /checkout` and `PUT /checkout`: the validated order is something to read, and reading is safe to repeat.

### Payments, the life of an order, summaries and returns (Phase 8; FR-10 to FR-15). Built

What was built, and why, is in [ADR 0021](adr/0021-payments-and-order-lifecycle-as-built.md). The shapes are in `packages/contracts/src/payments.ts`, `fulfilment.ts`, `orders-admin.ts` and `checkout.ts`.

**For the buyer.** Every route reads and changes only the caller's own records; another buyer's is 404.

| Method and path | What it does | Access | Answers |
|---|---|---|---|
| `GET /me/orders` | The caller's orders, newest first. `page`, `pageSize` (at most 50, 10 by default) | User | 200 `{ items, total, page, pageSize }` |
| `GET /me/orders/:id` | Extended: besides what the order was placed with, `payment` (state, `canPay`, the provider's label and whether it is a simulator, what was received, refunded and is on its way back), `shipment`, `timeline`, `refunds`, `returns`, `canCancel`, `summaryNumber`, `returnWindowEndsAt`, and `returnableQuantity` on each line | User | 200; 404 |
| `POST /me/orders/:id/payment` | Starts a payment for an order that waits for one, or answers with the one already open. **Takes no body and names no amount** | User | 200 `{ redirectTo }`: the provider's page, which for the simulator is a path of this site under `/sandbox/payment/`; 404; 409 when the order does not wait for payment or a payment for it was already received; 503 `PAYMENT_UNAVAILABLE` |
| `POST /me/orders/:id/cancel` | Extended: also cancels an order that was paid for and is not yet being packed. Its stock is released and everything that was paid is refunded | User | 200 with the order; 404; 409 once packing has begun |
| `GET /me/orders/:id/summary` | The order summary written when the order was confirmed: its number, the seller's trading name, how and when it was paid, with the order's own lines, addresses and amounts. Not a tax invoice | User | 200; 404, also for an order that was never paid for |
| `POST /me/orders/:id/returns` | `{ lines: [{ lineNo, quantity }], reason, note? }`. Asks to return packs of a delivered order. **Names no amount**; anything else in the body is dropped | User | 201 with the return; 404; 409 when the order was not delivered or the return window is over; 422 when a line is not the order's or more packs are named than can still go back |
| `GET /me/returns`, `GET /me/returns/:id` | The caller's returns, newest first, each with its lines, the value of the goods, what the store decided and its refund | User | 200; 404 |

**The payment provider's messages.**

| Method and path | What it does | Access | Answers |
|---|---|---|---|
| `POST /webhooks/payments/:provider` | Takes a message from the payment provider. The header `X-Payment-Signature: t=<unix seconds>,v1=<hex>` carries HMAC-SHA256 over `<t>.<raw body>`. The message is filed once by its `id` and acted on in the same transaction | Public, no form token: **the signature is the check** | 200 `{ received: true, duplicate }`; 401 `WEBHOOK_SIGNATURE_INVALID` (nothing stored); 404 for an unknown provider; 422 for a signed message that cannot be read |

A message is `{ id, type, paymentRef, amountMinor, currency, refundRef? }` with `type` one of `payment.captured`, `payment.failed`, `payment.expired`, `refund.processed`, `refund.failed`. A real provider's messages will be mapped onto these by its adapter. `duplicate: true` says that the message had been seen before and nothing was done.

**The simulator's page** (only where `PAYMENT_PROVIDER=simulator`; 404 otherwise).

| Method and path | What it does | Access | Answers |
|---|---|---|---|
| `GET /payments/simulator/sessions/:ref` | What the simulator's page shows: the order's reference, the amount, whether an outcome can still be chosen, and how late "late" is | Public: the reference is the secret, as a provider's page address is | 200; 404 |
| `POST /payments/simulator/sessions/:ref/outcome` | `{ outcome }`: `success`, `failure`, `expiry`, `success_twice`, `success_late` or `amount_mismatch`. Queues the provider's signed message; **marks nothing as paid itself**. Once per page | Public | 200 `{ accepted: true, returnTo }`; 404; 409 when the page was used |

**For staff.** Reading needs `staff_orders`, `staff_support` or `admin`; changing needs `staff_orders` or `admin`, except that support staff may accept or refuse a return.

| Method and path | What it does | Answers |
|---|---|---|
| `GET /admin/orders` | Orders, newest first. `q` (part of an order reference), `status`, `attention=1` (a payment for the order waits for staff), `page`, `pageSize`. Also how many orders need attention | 200 |
| `GET /admin/orders/:id` | One order: what it was placed with, the buyer's name, every payment attempt with what can still be refunded and why it waits for staff, refunds, shipment, returns, history with who and why, and `actions`: which steps are open now | 200; 404 |
| `POST /admin/orders/:id/start-packing` | `confirmed` to `processing`, and the shipment begins | 200 with the order; 409 when the order has moved on |
| `POST /admin/orders/:id/ship` | `{ carrier, trackingRef? }`. `processing` to `shipped`; the held stock is committed (movement `sale`) | 200; 409; 422 |
| `POST /admin/orders/:id/deliver` | `shipped` to `delivered`; the return window begins | 200; 409 |
| `POST /admin/orders/:id/cancel` | `{ reason }`. Cancels a paid order that has not been sent: stock released, full refund, audit event | 200; 409; 422 |
| `POST /admin/payments/:id/refund` | `{ reason }`. Refunds what remains of a payment that waits for staff. **Names no amount** | 200 with the order; 404; 409 `REFUND_EXCEEDS_PAYMENT`, or `CONFLICT` for a payment that does not wait for staff; 422 |
| `GET /admin/shipments` | Shipments, by `state` | 200 |
| `GET /admin/returns`, `GET /admin/returns/:id` | Returns, oldest first, by `state`; one return with its lines, value, decision and refund | 200; 404 |
| `POST /admin/returns/:id/accept` | `{ note? }`. `requested` to `accepted` | 200; 409 when already decided |
| `POST /admin/returns/:id/reject` | `{ reason }`, which the buyer is shown. `requested` to `rejected` | 200; 409; 422 |
| `POST /admin/returns/:id/receive` | `accepted` to `received`, and the value of the goods is refunded in the same transaction | 200; 409 |

**States.** Order: `pending_payment`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`, `expired`. Payment as the buyer is told: `unpaid`, `in_progress`, `failed`, `expired`, `paid`, `under_review`. Shipment: `preparing`, `shipped`, `delivered`. Return: `requested`, `accepted`, `rejected`, `received`, `refunded`. Refund: `pending`, `processed`, `failed`.

The client never reports that a payment succeeded. The page a buyer comes back to reads the order from the server, and asks again every few seconds while the provider has not been heard from.

The plan's `POST /payments/session`, `POST /webhooks/payment`, `GET /me/orders/:id/payment-status`, `GET /me/orders/:id/invoice` and `POST /me/returns` became the routes above: the payment and the return belong to an order and are addressed through it, the payment state is part of the order's own answer, and the document is a summary until an invoice is approved.

### Quotations and business prices (Phase 9; FR-16 to FR-19). Built

What was built, and why, is in [ADR 0022](adr/0022-business-purchasing-and-quotations-as-built.md). The shapes are in `packages/contracts/src/quotes.ts`, `quotes-admin.ts`, `business.ts`, `cart.ts` and `checkout.ts`.

**For the buyer.** A quotation belongs to the account that asked. Every route reads and changes only the caller's own; another account's is 404. No request names a price, a total or a status.

| Method and path | What it does | Access | Answers |
|---|---|---|---|
| `GET /quotes/rules` | How many lines and packs a request may have, and the terms a quotation would carry (a draft, marked `approved: false`) | Public | 200 |
| `POST /quotes` | `{ deliveryPincode, note?, items: [{ sku or description, quantity, note? }] }`. A line has a product code of a size the public may see, or a description in words, never both. Made for the buyer's verified business when they have one. Rate limited as sign-in is | User | 201 with the quotation; 422 with the line named (`items.<n>.sku` `UNKNOWN` or `DUPLICATE`, `items` `TOO_MANY`); 429 |
| `GET /me/quotes` | The caller's quotations, newest first. `status`, `page`, `pageSize` (at most 50) | User | 200 `{ items, total, page, pageSize }` |
| `GET /me/quotes/:id` | One quotation: what was asked, the revision in force with its lines, totals, delivery, terms and hash, every published revision, the history, `acceptance` (whether it can be accepted now, what accepting leads to and why, what stands in the way) and `actions`. **A draft is never part of it** | User | 200; 404 |
| `GET /me/quotes/:id/revisions/:revisionNo` | One published revision in full, the current or an earlier one | User | 200; 404, also for a draft |
| `POST /me/quotes/:id/accept` | Header `Idempotency-Key`. `{ revisionNo, contentHash, expectedOutcome, shipToAddressId, billToAddressId?, poReference?, acceptTerms: true }`. Accepts the revision in force after checking its date, its stored figures, the buyer's standing with the business, and the stock. Leads to an order at the quoted prices that waits for payment (`order`), or to staff (`assisted_review`: no order, no stock held, nothing charged) | User | 200 with the quotation, also for the same key again (then with `Idempotent-Replayed: true`); 403 `QUOTE_COMPANY_ACCESS`; 404; 409 `QUOTE_REVISION_STALE`, `QUOTE_EXPIRED`, `QUOTE_NOT_OPEN`, `QUOTE_INVALID`, `QUOTE_CHANGED`, `QUOTE_LINE_UNAVAILABLE`, `INSUFFICIENT_STOCK`, `CONFLICT` (the key was used for something else); 422 (`shipToAddressId` `PIN_MISMATCH`, the tick, the key) |
| `POST /me/quotes/:id/decline` | `{ revisionNo, reason? }`. `quoted` to `declined` | User | 200; 404; 409 |
| `POST /me/quotes/:id/request-changes` | `{ revisionNo, note }`. `quoted` to `changes_requested`; staff answer with a new revision | User | 200; 404; 409; 422 |
| `POST /me/quotes/:id/withdraw` | Takes the request back while it is `submitted`, `quoted` or `changes_requested` | User | 200; 404; 409 |
| `GET /catalogue/products/:slug/business-prices` | The prices kept for verified businesses for the sizes of one product. Only an active member of an approved business is sent any; everybody else gets `{ audience: 'all', business: null, sizes: [] }`. `Cache-Control: no-store` | Public; reads the session if there is one | 200; 404 for a product the public may not see |

**For staff.** Reading needs `staff_sales`, `staff_orders`, `staff_support` or `admin`; changing needs `staff_sales` or `admin`.

| Method and path | What it does | Answers |
|---|---|---|
| `GET /admin/quotes` | The queue. `status`, or `accepted` (`to_follow_up`: accepted without an order and not yet taken up; `with_order`), `q` (part of a reference), `page`, `pageSize`. Also how many wait for staff. Lists of waiting quotations come oldest first | 200 |
| `GET /admin/quotes/:id` | One quotation with the requester, the business and whether the requester may still act for it, whether the PIN code is served, what each size costs now for everybody and for businesses, every revision including the draft, the history with who, what an acceptance would lead to, whether the revision in force is still intact (`needsNewRevision`), and what the form needs (methods, limits, terms, `actions`) | 200; 404 |
| `PUT /admin/quotes/:id/draft` | `{ validUntil (a day, India), noteToBuyer?, delivery: { methodCode, chargeMinor } or null, items: [{ requestLineNo?, sku or description, quantity, unitPriceMinor, note? }] }`. Writes the draft of the next revision, replacing the one there. **Names the price of one pack; the server works out every total.** Nothing reaches the buyer | 200; 404; 409 `QUOTE_NOT_OPEN`; 422 (a price that is zero, negative or a fraction of a paisa; `validUntil` `TOO_EARLY` or `TOO_LATE`; `delivery.methodCode` `UNKNOWN`; a line named) |
| `POST /admin/quotes/:id/publish` | `{ revisionNo, draftUpdatedAt }`. Publishes the draft as it was shown: the earlier revision is superseded, the quotation is `quoted`, the buyer is emailed. A published revision never changes | 200; 409 `CONFLICT` when the draft was changed or is gone, `QUOTE_NOT_OPEN`; 422 for a draft with no line or a date that has passed |
| `POST /admin/quotes/:id/close` | `{ reason }`, which the buyer is sent. Closes a request that is still open | 200; 409; 422 |
| `POST /admin/quotes/:id/review-handled` | `{ note }`, for staff only. Records that an acceptance with the outcome `assisted_review` was taken up | 200; 409; 422 |

**States.** Quotation: `submitted`, `quoted`, `changes_requested`, `accepted`, `declined`, `expired`, `withdrawn`, `closed`. Revision: `draft`, `published`, `superseded`. Outcome of an acceptance: `order`, `assisted_review`. A quotation whose order is cancelled or lapses before it was paid for goes back to `quoted`.

**Shapes that gained fields.** A cart line has `businessPrice`; the cart and the checkout have `buyingAs` (`{ audience, business }`); an order, for the buyer and for staff, has `poReference`, `quote` (`{ id, quoteNumber, revisionNo }`) and `business` (`{ id, name }`), each `null` when it does not apply. `pricingHash` covers for whom the order would be placed.

The plan's `POST /quotes/:id/accept` and `/decline` became routes under `/me/quotes`, and the acceptance names the revision's number and hash and not a `revisionId`: a quotation is the caller's own, and the hash says exactly what was agreed to.

### Saved lists, brands, collections and comparison (Phase 11; FR-01, FR-08, FR-20). Built

What was built, and why, is in [ADR 0024](adr/0024-saved-lists-brands-collections-and-search-as-built.md). The shapes are in `packages/contracts/src/saved.ts` and `browse.ts`.

**No request names an amount.** A wish list and a purchase list store a product or a size and a quantity, never a price; every answer reads the catalogue again. Ordering again and putting a list into the cart call the cart's own "add" for each line: they create no order, hold no stock and start no payment.

**Whose.** Every `/me/…` route is the signed-in account's own. Another account's entry, list, line or order is 404, the same as one that does not exist.

| Method and path | Purpose | Access | Answers |
|---|---|---|---|
| `GET /me/wishlist` | The saved products, newest first, each as the catalogue shows it now. A product no longer in the store stays as an entry without a card | Signed in | 200 |
| `GET /me/wishlist/saved?slug=…` | Which of up to 50 products the account has saved | Signed in | 200; 422 |
| `POST /me/wishlist` | Saves a product (`slug`), with the size the buyer had chosen (`sku`) if any. Saving again changes only the size | Signed in | 200; 404 not in the store; 422 `sku` not a size of it on sale; 409 at 100 products |
| `DELETE /me/wishlist/:id` | Removes an entry | Signed in | 200; 404 |
| `GET /me/purchase-lists` | The account's lists, the one changed last first | Signed in | 200 |
| `POST /me/purchase-lists` | Makes a list (`name`). A member of an approved business has that business recorded on it | Signed in | 201; 422 `name` in use; 409 at 20 lists |
| `GET /me/purchase-lists/:id` | A list with its lines: today's price and, for each line, whether it could be ordered now and why not | Signed in | 200; 404 |
| `PATCH /me/purchase-lists/:id`, `DELETE /me/purchase-lists/:id` | Renames or deletes a list | Signed in | 200; 404; 422 `name` in use |
| `POST /me/purchase-lists/:id/items` | Adds a size (`sku`, `quantity`); a size already on the list gets the quantity added. Stock is not checked | Signed in | 200; 404; 422 `sku` not on sale or sold on quotation only, or a quantity the size is not sold in; 409 at 50 lines |
| `PATCH /me/purchase-lists/:id/items/:itemId`, `DELETE …/items/:itemId` | Changes the quantity of a line, or removes it | Signed in | 200; 404; 422 |
| `POST /me/purchase-lists/:id/add-to-cart` | Puts every line of the list into the cart. Answers each line as added or not, with the reason | Signed in | 200; 404 |
| `POST /me/orders/:id/reorder` | Puts the lines of an earlier order into the cart, at today's prices. Answers each line as added or not, with the reason | Signed in | 200; 404 |
| `GET /brands` | Active brands of which the public can see a product, by name, with the number of products | Public | 200 |
| `GET /brands/:slug` | A brand's products: the query of `GET /products` without `brand` and `featured`; the categories the products are in as a filter | Public | 200; 404 no page for this brand; 422 |
| `GET /collections` | Collections that are shown and have a product the public can see, in staff's order | Public | 200 |
| `GET /collections/:slug` | A collection's public products in staff's order (`sort`, `page`, `pageSize`); says that staff chose them | Public | 200; 404; 422 |
| `GET /compare?slug=…` | Up to four products side by side: their cards and one row for each specification, "Not specified" where a product has no value. Says which slugs were left out and why | Public | 200; 422 |

`GET /products/:slug` gained one optional field, `brandPage`: true when the product's brand has a page.

`GET /search` and `GET /search/suggest` keep their shapes. The order of the results changed: a product code as written, a code typed without punctuation, the beginning of a code, a title that says what was typed, a title that holds the words, title with brand and category, then the rest (ADR 0024, section 8).

Collections in the back office. A new collection is hidden; its address never changes; every change writes an audit event (`catalogue.collection_*`).

| Method and path | Purpose | Access | Answers |
|---|---|---|---|
| `GET /admin/collections`, `GET /admin/collections/:id` | Every collection; one with its products and which of them the public can see | `staff_catalogue`, `admin` | 200; 404 |
| `POST /admin/collections` | Makes a collection (`title`, `summary`, `sortOrder`, optionally `slug` and `demo`) | `staff_catalogue`, `admin` | 201; 422 `slug` in use |
| `PATCH /admin/collections/:id` | Changes title, summary and place in the list | `staff_catalogue`, `admin` | 200; 404; 422 |
| `POST /admin/collections/:id/products`, `DELETE …/products/:productId` | Adds a product by its code (a draft is allowed), or takes one out | `staff_catalogue`, `admin` | 200; 404; 422 `sku` unknown or already in; 409 at 60 products |
| `PUT /admin/collections/:id/order` | The order of the products: every product id once | `staff_catalogue`, `admin` | 200; 409 when the list does not match what is stored |
| `POST /admin/collections/:id/visibility` | Shows or hides a collection (`status`, `reason`) | `admin` | 200; 409 already so; 422 |

### Staff (Phases 3 to 10; FR-21 to FR-23)

All under `/admin`. Every write records an audit event with actor and reason.

Built in Phase 3:

| Method and path | Purpose | Roles | Answer |
|---|---|---|---|
| `GET /admin/businesses?status=&page=` | Business accounts, oldest application first, 25 to a page | Sales, admin | 200 `{ items, page, pageSize, total }` |
| `GET /admin/businesses/:id` | One business with its members | Sales, admin | 200; 404 |
| `POST /admin/businesses/:id/review` | `{ decision, note }`: approve, reject, suspend or reinstate. The note is required and is emailed to the owner with the outcome | Sales, admin | 200 business; 409 when the decision does not fit the status |
| `POST /admin/businesses/:id/members` | Add a registered, confirmed account as a buyer, by email address | Sales, admin | 200 business; 422 when no such account can be added; 409 when the account already belongs to a business |
| `DELETE /admin/businesses/:id/members/:userId` | Remove a buyer. The owner cannot be removed | Sales, admin | 200 business; 404; 409 |
| `GET /admin/users?page=&pageSize=` | Everyone who holds a staff role, by name, 25 to a page unless asked otherwise (100 at most) | Admin | 200 `{ items, page, pageSize, total }`; 422 for a page or page size that makes no sense |
| `GET /admin/users/lookup?email=` | Find one account by its exact email address | Admin | 200 staff member; 404 |
| `PUT /admin/users/:id/roles` | `{ roles, reason }`: the complete set of staff roles the account should hold | Admin | 200 staff member; 403 for the caller's own account; 409 for an account that has not confirmed its email address; 422 for `seller` or any name that is not a staff role |
| `POST /admin/users/:id/mfa/reset` | `{ reason }`: switch off two-step sign-in for someone who lost their device, and end their sessions | Admin | 200 staff member; 403 for the caller's own account |
| `GET /admin/audit?action=&page=` | The audit log, newest first | Admin | 200 `{ items, page, pageSize, total }` |

A change of roles takes effect on the account's next request, because roles are read from the database each time. The audit log has no route that writes, changes or removes an entry, and the database refuses `UPDATE` and `DELETE` on it.

Built in Phase 4 (FR-21; [ADR 0017](adr/0017-catalogue-as-built.md)). All for catalogue staff and administrators unless the table says otherwise. Every change is in the audit log. A change answers 200 with the whole record it belongs to, so a page never has to ask again. Shapes are in `packages/contracts/src/catalogue-admin.ts`.

| Method and path | Purpose | Answer |
|---|---|---|
| `GET /admin/categories` | Every category, hidden ones included, parents before their subcategories, each with its specifications and its count of products | 200 `{ items }` |
| `GET /admin/categories/:id` | One category | 200; 404 |
| `POST /admin/categories` | Add a category: wording, optional `parentId`, `reason`. **Administrators only.** It starts hidden | 200 category; 422 (a third level, a slug in use) |
| `PATCH /admin/categories/:id` | Wording, buyer groups and position | 200 category |
| `POST /admin/categories/:id/availability` | `{ status, restricted, reason }`: show, hide or restrict. **Administrators only** | 200 category |
| `POST /admin/categories/:id/attributes` | Add a specification: `code`, `label`, `dataType`, `unit`, `allowedValues`, `required`, `filterable` | 200 category; 422 (code in use along the branch, values missing for a list) |
| `PATCH /admin/category-attributes/:id` | Change a specification. Its code and kind of value stay | 200 category |
| `DELETE /admin/category-attributes/:id` | Remove a specification | 200 category; 409 while a product holds a value for it |
| `GET /admin/brands`, `POST /admin/brands`, `PATCH /admin/brands/:id` | Brands: list, add by name, rename or mark as not in use | 200; 422 for a name in use |
| `GET /admin/catalogue/products?state=&categoryId=&q=&page=` | Products in any state, most recently changed first | 200 `{ items, page, pageSize, total }` |
| `POST /admin/catalogue/products` | A new draft: `title`, `categoryId`, optional `brandId`, `demo`, `slug` | 200 product; 422 |
| `GET /admin/catalogue/products/:id` | The product with its sizes, pictures, the specifications its category asks for, and `blockers`: what stops it from being published | 200; 404 |
| `PATCH /admin/catalogue/products/:id` | Details and specifications | 200 product; 422 (a field, or `attributes.<code>`); 409 when it would leave a published product incomplete |
| `DELETE /admin/catalogue/products/:id` | Delete a product that has never been public | 200 `{ removed: true }`; 409 once it has been public |
| `POST /admin/catalogue/products/:id/transition` | `{ transition, note }`: `submit`, `send_back`, `publish`, `unpublish`. A note is required to send back or unpublish | 200 product; 409 when the step does not fit the state, or when publishing an incomplete product (the detail lists what is missing) |
| `POST /admin/catalogue/products/:id/variants` | Add a size or pack with its price and terms | 200 product; 422 (`sku` in use) |
| `PATCH /admin/catalogue/variants/:id` | Change a size. Its code only while the product has never been public | 200 product; 422 |
| `POST /admin/catalogue/variants/:id/price-tiers` | `{ audience, minQuantity, maxQuantity, priceMinor }`: a lower price from a quantity upwards | 200 product; 422 (not lower than the pack price, overlapping quantities) |
| `DELETE /admin/catalogue/price-tiers/:id` | Remove a quantity price | 200 product |
| `POST /admin/catalogue/products/:id/media` | `{ fileName, contentBase64, altText, source, licence }`: a picture of at most 2 MB, PNG, JPEG or WebP | 200 product; 422 (not a picture, name and content disagree, too large, already attached, a stand-in where demo data is not allowed); 409 at eight pictures; 413 |
| `POST /admin/catalogue/media/:id/approve` | Approve a picture for the store | 200 product; 409 if already approved |
| `DELETE /admin/catalogue/media/:id` | Remove a picture and its file | 200 product |
| `GET /admin/catalogue/media/:id/file` | The file, approved or not, for the staff screen | The image |
| `GET /admin/imports?page=` | Files checked so far, newest first | 200 `{ items, page, pageSize, total }` |
| `POST /admin/imports` | `{ fileName, content }`: check a CSV file and store the result. Creates no product | 200 import job with its first rows; 422 when the file as a whole cannot be read |
| `GET /admin/imports/:id?outcome=&page=` | The job, how many products it would make, and a page of its rows with the reasons for each rejection | 200; 404 |
| `POST /admin/imports/:id/commit` | Check the stored rows again and create the products that pass, as drafts, in one transaction | 200 job; 409 when it was imported already, nothing passed, or the catalogue changed in between |
| `GET /admin/imports/:id/rejected` | The rejected rows as CSV text with a reason beside each | 200 `{ fileName, content, rowCount }` |

An import file has one row for each size. The columns `product_title`, `category` (its slug), `sku`, `pack_quantity`, `pack_unit` and `price` (rupees) must be there; `brand`, `description`, `variant_name`, `min_quantity`, `quantity_step`, `sale_mode` and `demo` may be; a specification is a column named `attr:` and its code. Any other column refuses the file, except `row` and `errors`, which the report of rejected rows adds and an import skips.

Built in Phase 10 (FR-21 to FR-23; [ADR 0023](adr/0023-back-office-and-dispatch-as-built.md)). The shapes are in `packages/contracts/src/backoffice.ts`, `tracking.ts`, `staff-routes.ts` and `orders-admin.ts`. Who may call each staff route, of every phase, is one table: `STAFF_ROUTE_ROLES` in `staff-routes.ts`, which a test holds to the routes of the running application.

| Method and path | Purpose | Roles | Answer |
|---|---|---|---|
| `GET /admin/dashboard` | What waits for staff: a number of records for each figure, counted when asked, with the address of the list that shows exactly those records and `includesDemo`. Only the figures whose list the caller may open. No money, no trend | Any staff | 200 `{ generatedAt, figures }` |
| `GET /admin/customers?q=&status=&page=` | Accounts, newest first. `q` is part of a name or of an email address (2 characters at least); a whole order number finds its buyer for a caller who may read orders | Support, orders, sales, admin | 200 `{ items, page, pageSize, total }`; 422 |
| `GET /admin/customers/:id` | One account: name, email address, whether it is verified, status, business, the ten newest orders, returns and quotations with their counts, the number of notes, and what the caller may do. `orders` and `returns` are `null` for a caller who may not read orders. No phone number, address, password or session data | Support, orders, sales, admin | 200; 404 |
| `POST /admin/customers/:id/suspend`, `POST /admin/customers/:id/reinstate` | `{ reason }`. Suspending ends every session of the account | Admin | 200 customer; 404; 409 for the caller's own account, an account with a staff role, or an account already in that state |
| `GET /admin/customers/:id/notes`, `POST /admin/customers/:id/notes` | Support notes about a customer, newest first; `{ body }` (3 to 2,000 characters) adds one. A note is never changed, removed or shown to the customer | Support, orders, sales, admin | 200 `{ items, page, pageSize, total }`; 200 note; 404; 422 |
| `GET /admin/orders/:id/notes`, `POST /admin/orders/:id/notes` | The same about an order | Support, orders, admin | As above |
| `POST /admin/orders/:id/tracking` | `{ kind, exceptionReason?, note? }`: record what the carrier reported for an order that was sent: `in_transit`, `out_for_delivery`, `delivered` (the order's own delivery step) or `exception` with its reason, which puts the shipment under review | Orders, admin | 200 order; 404; 409 when the event does not follow from the last one or the order was not sent; 422 |
| `POST /admin/orders/:id/tracking/resolve` | `{ resolution, note, carrier?, trackingRef? }` for a shipment under review: `send_again` books it again; `cancel_and_refund` cancels the order and refunds everything that was received. **Names no amount** | Orders, admin | 200 order; 404; 409 when the shipment is not under review; 422 |
| `GET /admin/exports` | The reports the caller may take, each with what it holds, its filter and its columns, and the most rows a file may have. Empty for support and catalogue staff | Any staff | 200 `{ rowLimit, reports }` |
| `GET /admin/exports/orders`, `/order-lines`, `/returns`, `/refunds` | A report as comma-separated text. `from`, `to` (days of the UTC calendar, both counted), `status` (one value of the report's filter), `check=1` (only count) | Orders, admin | 200 `{ status: "ready", fileName, content, rowCount, rowLimit, includesDemo, generatedAt }`, or `{ status: "counted", … }`, or `{ status: "too_many_rows", rowCount, rowLimit, message }` with no file; 422 on the field of a filter that makes no sense |
| `GET /admin/exports/quotes` | The same for quotations | Sales, admin | As above |
| `GET /admin/exports/stock`, `/stock-movements` | The same for stock as it stands (no dates) and for its movements | Inventory, admin | As above |
| `GET /admin/exports/audit` | The same for the audit log | Admin | As above |

A file that is made writes the audit event `report.exported` (who, which report, the filters, the number of rows; never a row). In a file, money is two columns (rupees with two decimals and whole paise), a moment is UTC in ISO 8601, a text that a spreadsheet could take for a formula begins with an apostrophe, and sample data says `yes` in the last column, `demo`. An order row has the town, the state and the PIN code and nothing else about its buyer.

Changed in Phase 10, by adding only:

- `POST /admin/orders/:id/ship` books the consignment through the carrier adapter (`CARRIER_PROVIDER`: `manual`, or `simulator`, which production refuses). By hand, `carrier` is required; the simulator takes `{}` and makes up a reference that begins `DEMO-`. `POST /admin/orders/:id/deliver` is refused with 409 while the shipment is under review.
- `GET /admin/orders/:id` also carries `dispatch` (the adapter in use and whether it is a simulator), the shipment's `provider`, `events` and `problem`, `actions.tracking`, `actions.resolveShipment` and `noteCount`. `GET /me/orders/:id` carries the shipment's `events` (kind and moment only) and `simulated`. No answer states a time of delivery.
- A shipment has two more states, `exception` (under review) and `undelivered`.
- New query parameters: `GET /admin/orders?refund=failed&buyerId=`; `GET /admin/shipments?q=` (order number or tracking reference) and `state=exception`; `GET /admin/returns?q=&buyerId=`; `GET /admin/users?q=&role=`; `GET /admin/businesses?q=` (part of a name, or a whole tax number); `GET /admin/audit?targetType=&targetId=&from=&to=`; `GET /admin/categories?q=&status=`; `GET /admin/brands?q=&status=&page=&pageSize=` (the answer carries `page`, `pageSize` and `total` only when a page was asked for).

### Stock, suppliers and delivery, for staff (Phase 6; FR-06, FR-12, FR-21)

Built ([ADR 0019](adr/0019-stock-suppliers-and-delivery-as-built.md)). Every route here is for inventory staff and administrators (`@RequireStaff('staff_inventory')`); the one exception is marked. Tested by `apps/api/test/inventory.int-spec.ts`, `suppliers.int-spec.ts`, `delivery.int-spec.ts` and `access.int-spec.ts`. The shapes are in `packages/contracts/src/inventory.ts`, `suppliers.ts` and `delivery.ts`.

| Method and path | Purpose | Answers |
|---|---|---|
| `GET /admin/warehouses` | Every warehouse | 200 `{ items }` |
| `POST /admin/warehouses` | `{ code, name, pincode }`: add a warehouse. The code cannot be changed afterwards | 200 warehouse; 422 (`code` in use) |
| `PATCH /admin/warehouses/:id` | `{ name, pincode, status }`. An `inactive` warehouse keeps its stock, which is then neither offered nor held | 200 warehouse; 404 |
| `GET /admin/inventory?q=&state=&warehouseId=&page=` | Stock records by product code. `state` is `low` or `out` | 200 `{ items, page, pageSize, total, counts: { low, out }, untracked }` |
| `GET /admin/inventory/untracked?q=&page=` | Sizes on sale in the store that have no stock record anywhere | 200 `{ items, page, pageSize, total }` |
| `GET /admin/inventory/reconciliation` | Every record checked against the sum of its history and against the holds in force | 200 `{ checkedAt, records, differences }`; `differences` is empty when all is well |
| `GET /admin/inventory/:id?page=` | One record with the holds in force, a page of its history (newest first) and what the whole history adds up to | 200 `AdminStockDetail`; 404 |
| `POST /admin/inventory` | `{ sku, warehouseId, openingQuantity, lowStockThreshold }`: start keeping stock of a size in a warehouse | 200 record; 422 (`sku` unknown, already kept there, warehouse not active) |
| `PATCH /admin/inventory/:id` | `{ lowStockThreshold }` | 200 record; 404 |
| `POST /admin/inventory/:id/adjust` | `{ kind, quantity, reason, note }`: `kind` is `add`, `remove` or `set`; `reason` is one of the staff reasons; `note` is 5 to 300 characters | 200 record; 422 (no change, fewer than are held, more than the store accepts) |
| `GET /admin/suppliers?q=&status=&page=` | Suppliers by name | 200 `{ items, page, pageSize, total }` |
| `GET /admin/suppliers/:id` | One supplier with what it supplies | 200; 404 |
| `POST /admin/suppliers` | `{ name, contactName, contactEmail, contactPhone, notes }`: put a supplier on record. It starts `pending` | 200 supplier; 422 (`name` in use) |
| `PATCH /admin/suppliers/:id` | The same fields | 200 supplier; 404; 422 |
| `POST /admin/suppliers/:id/decision` | `{ decision, reason }`: `approve` (from pending or suspended) or `suspend` (from approved). **Administrators only** | 200 supplier; 409 when the decision does not fit the status |
| `PUT /admin/suppliers/:id/items` | `{ sku, supplierSku, leadTimeDays, costMinor }`: put a size on an approved supplier's record, or change its terms | 200 supplier detail; 409 when the supplier is not approved; 422 (`sku` unknown) |
| `DELETE /admin/supplier-items/:id` | Take a size off a supplier's record | 200 supplier detail; 404 |
| `GET /admin/delivery/pincodes?q=&zone=&page=` | The PIN codes the store delivers to, with the areas they are grouped into | 200 `{ items, page, pageSize, total, zones }` |
| `POST /admin/delivery/pincodes` | `{ pincodes, city, state, zone }`: add up to 200 PIN codes of one place. One already on the list is left as it is | 200 `{ added, alreadyListed }` |
| `PATCH /admin/delivery/pincodes/:pincode` | `{ city, state, zone, active }` | 200 PIN code; 404 |
| `GET /admin/delivery/methods` | Every delivery method with its limits and how many charges it has | 200 `{ items }` |
| `GET /admin/delivery/methods/:id` | One method with its charges | 200; 404 |
| `POST /admin/delivery/methods` | `{ code, name, maxWeightG, maxLengthMm, sortOrder }`. The code cannot be changed afterwards | 200 method; 422 (`code` in use) |
| `PATCH /admin/delivery/methods/:id` | The same without the code, and `status` | 200 method; 404 |
| `PUT /admin/delivery/methods/:id/rates` | `{ zone, minOrderMinor, chargeMinor }`: the charge for an area from an order value upwards. The same area and order value again replaces the charge | 200 method detail |
| `DELETE /admin/delivery/rates/:id` | Remove a charge | 200 method detail; 404 |

A stock record is `{ id, item: { sku, productId, productTitle, variantName, demo, publicationState }, warehouse: { id, code, name, status }, onHand, reserved, available, lowStockThreshold, state, updatedAt }`. `available` is `onHand - reserved`, worked out when it is read. `state` is `out` when nothing is available, `low` when what is available is at or below the low-stock level, and `in_stock` otherwise.

A line of the history is `{ id, at, deltaOnHand, deltaReserved, reason, note, reference, by }`. The history is part of the record's own answer; there is no separate movements endpoint, and there is no way to change or remove a line.

Every change here writes an audit event in the same transaction (the `inventory.*`, `supplier.*` and `delivery.*` names of `packages/contracts/src/audit.ts`). An audit event of a supplier names the fields that changed and never holds a contact's name, address or number.

There is no route that holds or releases stock. Holding is done by the code that takes an order, through `StockService`, inside the transaction that creates the order (Phase 7). When stock is short that code answers 409 `INSUFFICIENT_STOCK`, with each product code that fell short and why (`INSUFFICIENT` or `NOT_TRACKED`) and no quantity.

#### The delivery answer

`GET /delivery/check` answers only from what staff have set:

```json
{
  "pincode": "560001",
  "serviceable": true,
  "area": { "city": "Bengaluru", "state": "Karnataka" },
  "demo": true,
  "methods": [
    {
      "code": "DEMO-PARCEL",
      "name": "Parcel carrier",
      "demo": true,
      "fits": "yes",
      "charges": [
        { "fromOrderValue": { "amountMinor": 0, "currency": "INR" }, "charge": { "amountMinor": 8000, "currency": "INR" } },
        { "fromOrderValue": { "amountMinor": 200000, "currency": "INR" }, "charge": { "amountMinor": 4000, "currency": "INR" } }
      ]
    }
  ]
}
```

- A PIN code that is not on the list, or is switched off, is `serviceable: false` with no methods. Nothing is guessed from a neighbouring PIN code.
- A method is listed only when it is active and has a charge set for the PIN code's area. `methods: []` for a serviceable PIN code means "no charge is set yet"; it never means that delivery is free.
- `fits` is `null` when the question named no size, or a size the public cannot see. Otherwise `yes`, `too_heavy`, `too_long`, or `unknown` when the method has a limit and the size has not been weighed or measured. The weight is that of `quantity` packs; the length is that of one.
- There is no delivery time and no delivery date in the answer, and none is stored.

Planned, with the phase that builds each:

| Path group | Purpose | Roles |
|---|---|---|
| `/admin/businesses`, `/admin/businesses/:id/review` | Verify businesses | Sales, admin |
| `/admin/quotes`, `/admin/quotes/:id/revisions`, `/publish` | Quote queue and revisions | Sales, admin |
| `/admin/customers` | Minimal customer lookup | Orders, support, admin |
| `/admin/reports/*` | Scoped exports | By area |
| `/admin/users/:id/roles`, `/admin/settings`, `/admin/audit` | Roles, configuration, audit log | Admin |

### Not exposed at launch

No `/seller/*` endpoints, no seller registration, no settlement or payout endpoints.

## Design decisions behind the contract

- **Not-found for foreign records:** returning 404 instead of 403 avoids confirming that another customer's order ID exists.
- **`pricingHash`:** the server hashes the order as it shows it (lines, prices, addresses, method, amounts); `POST /orders` must present the same hash, and the server works the order out again before comparing, so a buyer never pays a total they did not see. Built in Phase 7.
- **Webhooks are the authority for payment:** a redirect back from the provider only triggers a status check.
- **Problem format:** one error shape for every module keeps web and future mobile clients simple.
- **One answer where the difference would tell a stranger something:** an unknown address, a wrong password and a locked account are all `INVALID_CREDENTIALS`; registering, asking for a link and asking for a password reset answer the same for any address; a wrong, expired or used link is always `LINK_EXPIRED`.
- **`GET /auth/session` never fails for a visitor:** the page server asks it on every request, and "nobody is signed in" is an ordinary answer, not an error.
