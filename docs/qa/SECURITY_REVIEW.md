# Security review

## What this is, and what it is not

This is a review of the store's own code by the tooling that built it. It was written from reading the code as it stood at the end of Phase 8 (commit `e8cdfe8`), from the tests that are already in the repository, and from probes run against the Phase 8 build on 22 December 2026. The probe, the two inventories and the bundle scan were run again on the final build on 23 December 2026 (section 16); the tables of results in this document are those of the Phase 8 build.

It is **not an independent audit** and **not a penetration test**. Nobody outside the project has looked at this code. It makes **no claim of compliance** with any standard, law or scheme (PCI DSS, ISO 27001, OWASP ASVS, the DPDP Act or any other). A statement here that something "is protected" means: the code does this, and the evidence named shows it doing so. It does not mean that the protection is sufficient for a live shop.

What it does not cover at all:

- The code of Phases 9 to 11, which was being written while this review was made. The three static scripts were run once over the unfinished working tree (see section 16). That code was read afterwards, on 23 December 2026: see section 17, which is a code reading and not a probe.
- A deployed site: TLS, the reverse proxy, the host, the database's own access rules, backups, the mail provider. The files in `deploy/` belong to another stream and were not reviewed.
- A real payment provider. Only the simulator exists.
- The browser side beyond what a request shows (no scripted browser was used for this review; the repository's own browser tests are named where they apply).
- Denial of service beyond the request limits, and anything that needs more than one machine.

## How to run the evidence again

Every probe is a script in `scripts/qa/`. None changes application code. The probe writes to the database it is pointed at, so point it at a test database only.

```
# The build to probe, on ports of its own, against a private test database
# (seed once; it does not apply migrations):
node scripts/qa/serve.mjs seed  --database hardware_qa_test
node scripts/qa/serve.mjs start --database hardware_qa_test --state <folder>

# Static: every route, its access rule, its schemas; every hand-written SQL statement
node scripts/qa/route-inventory.mjs
node scripts/qa/raw-sql-inventory.mjs

# The probe (42 checks; exit 1 when one fails)
node scripts/qa/security-probe.mjs http://127.0.0.1:4273 http://127.0.0.1:3200 --logs <folder>

# The part that needs HTTPS cookies and staff two-step sign-in
node scripts/qa/serve.mjs stop  --state <folder>
node scripts/qa/serve.mjs start --profile https --database hardware_qa_test --state <folder>
node scripts/qa/security-probe.mjs http://127.0.0.1:4273 http://127.0.0.1:3200 \
     --public-origin https://qa.shop.example --only headers,cors,sessions,mfa,csrf,access
node scripts/qa/serve.mjs stop  --state <folder>

# What the browser is sent
node scripts/qa/bundle-scan.mjs

# Dependencies
npm audit
npm ls --all
```

`--routes-ref <commit>` makes the probe and the inventory read the route list of a commit instead of the working tree. The probe compares the list with the running server's own (its OpenAPI document) and fails when they differ, so a probe of one build with the route list of another is noticed.

## Result of the probes on the Phase 8 build

| Run | Result |
| --- | --- |
| `security-probe.mjs`, ordinary profile (HTTP, staff two-step sign-in off, as the browser tests run) | 42 checks: **40 passed, 1 failed, 1 could not be made** in this profile |
| `security-probe.mjs --only headers,cors,sessions,mfa,csrf,access`, https profile | 18 checks: **16 passed, 0 failed, 2 could not be made** in this profile (they need staff without two-step sign-in and pass in the ordinary profile) |
| `route-inventory.mjs --ref HEAD` | 137 routes in 22 controller files; 0 without an access rule; 0 reading a body, query or parameter without a schema; 1 exempt from the form token |
| `raw-sql-inventory.mjs --ref HEAD` | 50 hand-written statements in 13 files; 0 built from a string |
| `bundle-scan.mjs` | 138 files, 1133 kB; nothing found |

The one failing check is finding F1 (a formula in the report of rejected import rows). The check that could not be made in the ordinary profile (staff without two-step sign-in are kept out of staff routes) passed in the https profile.

In what follows, "probe: *name*" is a check of `security-probe.mjs`; a test is given as file and name. A test named here was **not run for this review**: the review's rules forbade the test commands while other streams were using the shared test database. The names were read from the files at commit `e8cdfe8`; the project's status file records their last run.

---

## 1. Sessions and sign-in

**What protects it**

- The session is 32 random bytes in a cookie that scripts cannot read (`HttpOnly`), `SameSite=Lax`, `Path=/`, no `Domain`. When the site's address is HTTPS the cookie is `Secure` and named `__Host-session`. Only the SHA-256 of the token is stored (`session.service.ts`).
- Every sign-in makes a new token; a cookie value the server did not make is ignored. Completing two-step sign-in replaces the token again.
- Signing out deletes the session row. A password reset, a password change and a suspension end the account's sessions.
- A session ends after a day without a request and thirty days after sign-in; a staff session after an hour and twelve hours. Roles are read from the database on every request.
- Passwords: Argon2id through `node:crypto` (19 MiB of memory, 2 passes, 1 lane, 16-byte salt, 32-byte tag), stored as a PHC string; at least 12 characters, at most 128; a stored hash that asks for unreasonable cost is refused; an unknown address costs the time of a real check.
- Five wrong passwords lock the account for fifteen minutes. The lock is silent: the answer is the one a wrong password gets. It is counted per account, not per caller address.
- Sign-in, registration, the emailed links and the code step share the strict request limit (section 13).
- Registration, "forgot password" and "send the confirmation again" answer `202` with one body whether or not the address has an account.
- An emailed link holds a secret made from a key derived from `APP_SECRET`; only its SHA-256 is stored; it is used by a conditional update, so two uses at once cannot both succeed. A confirmation link lasts 24 hours, a reset link 30 minutes. A newer link ends the older one. One mail a minute per address.
- Two-step sign-in is TOTP (RFC 6238, SHA-1, six digits, thirty seconds, one step either side). The key is stored encrypted (AES-256-GCM, key derived from `APP_SECRET`). A code is accepted once (`mfaLastStep`). Five wrong codes end the half-finished session. Until the code is given, the session opens nothing. Staging and production refuse to start with `STAFF_MFA_REQUIRED=false`; staff without an authenticator then reach no staff route, and staff cannot switch theirs off.

**Evidence**

| Point | Probe | Test at `e8cdfe8` |
| --- | --- | --- |
| Cookie flags | probe: *the session cookie is HttpOnly, SameSite=Lax, for the whole site and no other*: `session=<token>; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` | `auth.int-spec.ts`: "signs in with the right password and sets an HttpOnly, SameSite cookie", "stores only a hash of the session token" |
| `__Host-` and `Secure` over HTTPS | same check, https profile: `__Host-session=<token>; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=2592000` | `access.int-spec.ts`: "marks its cookies Secure and ties them to the host with the __Host- prefix"; `app-config.spec.ts`: "marks cookies Secure exactly when the site is on https" |
| New session at sign-in, planted cookie | probe: *every sign-in makes a new session, and a cookie planted beforehand is not adopted* | `auth.int-spec.ts`: "starts a new session at every sign-in: a token from before is never reused", "ignores a session cookie the server did not issue" |
| Sign-out on the server | probe: *signing out ends the session on the server* (old cookie: 401 `SESSION_EXPIRED`) | `auth.int-spec.ts`: "ends the session on the server, not just in the browser" |
| Hashing | not probed (nothing to see from outside) | `security.spec.ts`: "stores an Argon2id PHC string, never the password", "salts: …", "refuses a stored hash that asks for an unreasonable amount of memory", "spends the time of a real check for an address with no account" |
| Lockout | probe: *five wrong passwords lock the account without saying so; the lock does not depend on the caller's address* (each wrong password from another address) | `auth.int-spec.ts`: "locks sign-in after five wrong passwords, silently, and records it", "forgets earlier wrong passwords after a right one" |
| One answer | probe: *sign-in says the same for an unknown address and a wrong password* (both 401 `INVALID_CREDENTIALS`; median 111 ms against 120 ms); probe: *registering, asking for a reset and asking for the confirmation again say the same …* | `auth.int-spec.ts`: "gives a wrong password and an unknown address exactly the same answer", "answers the same for an address that already has an account, and changes nothing about it" |
| Links: once, expiry, stored hashed | probe: *a confirmation link works once* (second use and an invented link: 410 `LINK_EXPIRED`, the same answer); probe: *a reset link works once, sets the password, ends every session and lifts the lock* | `auth.int-spec.ts`: "stores the link so that the stored form cannot be used", "accepts a confirmation link once only", "lets exactly one of two simultaneous uses of a link succeed", "refuses an expired link and a link that was never issued, with one answer", "refuses a link that is older than half an hour", "does not accept a password link as a confirmation link" |
| Two-step sign-in | probe: *two-step sign-in: nothing is open until the code is given, a wrong or used code is refused, the session token is replaced* (code owed: 401 `MFA_REQUIRED` on `/me`, `/me/addresses`, `/me/orders`, `/checkout` and on a change; wrong code 403 `MFA_CODE_INVALID`; used code 403) | `auth.int-spec.ts`: "asks for the code after the password, and tells nothing about the account until it is given", "refuses a code that has already been used, even in another browser", "ends the half-finished session after five wrong codes"; `security.spec.ts`: "matches the published test vectors" |
| Staff must use it | probe (https profile): *where staff must use two-step sign-in, a member of staff without it reaches no staff route* (403 `MFA_ENROLMENT_REQUIRED`) | `access.int-spec.ts`: "keeps a member of staff out of the back office until they have switched it on", "does not let staff switch it off again"; `app-config.spec.ts`: "makes staff use two-step sign-in in a deployed environment, and refuses to switch it off" |

**Not covered.** Session expiry by time was not probed (it needs hours; the tests "ends a customer session after a day without a request" and its neighbours do it with a moved clock). The expiry of an emailed link likewise. Timing was measured with three requests each, on a busy machine: enough to see a gross difference, not a subtle one. See findings F2, F3, F6, F7, F11 and F18.

## 2. Forged requests

**What protects it**

- Every request that changes something needs `X-CSRF-Token`: a random part and an HMAC over that part, the browser's id (a cookie of its own) and the session's id. A token therefore belongs to one browser and one session; a token from before sign-in stops working at sign-in.
- The guard is global (`CsrfGuard`, after the access guard). One route is exempt: the payment webhook, which carries a signature instead (section 8).
- `Origin`, when sent, must be the site's own (`PUBLIC_ORIGIN` or `CORS_ALLOWED_ORIGINS`). Without `Origin`, a request that says `Sec-Fetch-Site: cross-site` is refused.
- Cookies are `SameSite=Lax`, so a form posted from another site arrives without them.
- Nothing is changed by a `GET`.

**Evidence**

- probe: *a change needs the form token of this browser and this session, from the site's own origin*: no token, another browser's token, a token from before sign-in, a token with one character changed, the right token from another origin, the right token with `Origin: null`, the right token with no `Origin` and `Sec-Fetch-Site: cross-site`: each 403 `CSRF_FAILED`.
- probe: *every route that changes something refuses a request without the form token*: all 79 changing routes of the build, each called by someone who may call it, each 403 `CSRF_FAILED`. Exempt: `POST /webhooks/payments/:provider`.
- `access.int-spec.ts`: "refuses a request that changes something without a form token", "refuses a request from another site even when it carries a valid token", "refuses a cross-site request that hides where it came from", "refuses a token that was issued to another browser", "refuses a token from before sign-in once the browser is signed in, and the other way round", "protects sign-in itself, so another site cannot sign a visitor in to its own account", "issues a token only together with the cookie it is tied to, and keeps both out of caches".
- Pages: a form is `ValidatedForm` or `ActionButton`, which carry the token (AGENTS.md, Phase 3); the browser tests in `e2e/access.spec.ts` cover the pages.

**Not covered.** A request with the right token and **no `Origin` header at all** is accepted (the probe reports `200`). That is how a program that is not a browser calls the API, and the token is still required; a browser always sends `Origin` on a cross-site `POST`. It is recorded here so that nobody is surprised by it.

## 3. Other origins, and the web server in front of the API

**What protects it**

- The API answers CORS only for the origins in `CORS_ALLOWED_ORIGINS`, with credentials; any other origin gets no `Access-Control-Allow-Origin`. Staging and production refuse an empty list and an origin that is not HTTPS.
- The browser never needs CORS: the web server forwards `/api/…` to the API on the page's own origin (`apps/web/server/api-proxy.ts`). It forwards only paths under `/api`, unchanged in both directions, and it **removes** `Forwarded`, `X-Forwarded-For`, `-Host`, `-Port` and `-Proto` as sent by the caller and writes its own. The API believes exactly one such hop (`TRUST_PROXY_HOPS=1`).

**Evidence**

- probe: *another origin is given no permission, the site's own is*: a preflight and a plain request from `https://evil.example`, from `null` and from `<site>.evil.example` get no permission, directly and through the web server; the site's own origin gets `Access-Control-Allow-Origin` with credentials.
- probe: *the web server does not pass on a caller address sent by the browser*: four requests, each naming another address in `X-Forwarded-For` and `Forwarded`, were counted as one caller (the remaining allowance fell 273, 272, 271, 270). In the https profile, where the web server itself trusts one proxy, an address invented by the browser in front of the proxy's own is ignored in the same way.
- `http.int-spec.ts`: "allows a listed origin, with credentials", "gives an unlisted origin no access"; `apps/web/server/app.spec.ts`: "forwards a request under /api unchanged and returns the answer unchanged", "tells the API who the caller really is, whatever the caller claims", "believes one proxy in front of it when configured to, and no more than one".

**Not covered.** Whether the API is reachable from outside in a deployment: see finding F9. The web server forwards every path under `/api`, including the staff routes; what protects those is the API's own access rule, not the proxy.

## 4. Roles and ownership

**What protects it**

- A global guard (`AccessGuard`) reads `@Public()`, `@RequireUser()` or `@RequireStaff(...roles)` from every route. A route that says nothing is refused for everyone. A handler never checks a role itself. `admin` passes every staff rule.
- A record that belongs to an account is read and changed with the account's id in the query; a cart line with the cart's id. Another account's record is a 404, the same answer as for a reference that does not exist.

**Evidence**

- `route-inventory.mjs --ref HEAD`: 137 routes, none without a rule. `access.int-spec.ts`: "every route of the application declares who may call it", "refuses everyone on a route that declares nothing, even an administrator".
- probe: *the route list of the source is the route list of the running server* (137 on both sides).
- probe: *nobody who is not signed in reaches a route that is not public*: 106 routes, each 401 `UNAUTHENTICATED`.
- probe: *a customer reaches no staff route*: 79 routes, each 403 `FORBIDDEN`.
- probe: *a member of staff reaches only the routes of their own role*: the five demo staff accounts against every staff route their role does not open: sales 74 refused, catalogue 51, inventory 54, orders 66, support 72; each 403 `FORBIDDEN`.
- probe: *another account's address, cart line, order, payment, summary and return are "not found"*: two accounts registered by the probe; the first saves an address, places an order, pays for it with the simulator, has it delivered and asks for a return; the second asks for each record. Each answer was 404 `NOT_FOUND` and identical to the answer for an invented reference, and the first account's records were unchanged afterwards.
- probe: *another visitor's cart line cannot be changed or removed*.
- `access.int-spec.ts`: "reads roles from the database on every request: a removed role stops working at once", "takes no notice of a role the caller claims for themselves"; `staff.int-spec.ts`: "lets nobody change their own roles, not even an administrator", "needs a reason, and refuses the reserved seller role and roles that do not exist".

### Every route that takes a reference, and how it is scoped

71 of the 137 routes of the Phase 8 build have a parameter in their address. `scripts/qa/route-inventory.mjs --ids` prints the list for any later build.

**Owned by an account.** The caller's id is part of the query; the probe asked for each as another account.

| Route | Scoped by | Evidence |
| --- | --- | --- |
| `GET`, `PUT`, `DELETE /me/addresses/:id` | `userId` in every query of `addresses.service.ts` | probe (404 each); `account.int-spec.ts`: "cannot read, change or remove an address that is not theirs, and cannot tell that it exists", "cannot save an address into another account by naming it in the request" |
| `GET /me/orders/:id`, `GET /me/orders/:id/summary` | `buyerId` in the read | probe (404 each, before and after payment) |
| `POST /me/orders/:id/cancel`, `POST /me/orders/:id/payment`, `POST /me/orders/:id/returns` | the order's row is locked with the buyer's id (`OrderTransitions.lock`) | probe (404 each; the order was still `pending_payment` afterwards); `payments.int-spec.ts`: "needs the order's own buyer" |
| `GET /me/returns/:id` | the return's order must be the buyer's | probe (404) |
| `PUT /checkout` (address ids in the body, not the address) | the addresses are looked up with the caller's id | probe (another account's address is not taken); `checkout.int-spec.ts`: "does not let a checkout use another account…" |

**Owned by a cart.** The cart is found by the account or by the cart cookie (of which the server keeps the SHA-256); the line is read with the cart's id.

| Route | Evidence |
| --- | --- |
| `PATCH`, `DELETE /cart/items/:id` | probe (404 for another guest and for a signed-in customer; the line was unchanged); `cart.int-spec.ts`: "is named by a cookie that scripts cannot read, of which the server keeps only a hash" |

**Public, by a name.** No account is involved; what may be read is decided by the catalogue's one condition.

| Route | Scoped by |
| --- | --- |
| `GET /categories/:slug`, `GET /categories/:slug/filters` | a category that is shown and not restricted |
| `GET /products/:slug`, `GET /products/:slug/related` | `PUBLIC_PRODUCT` |
| `GET /media/:key` | the key must match `^[a-z0-9-]{1,60}\.(png\|jpg\|webp)$`; the picture must be approved and its product public (section 6) |

**Open to whoever holds the reference.**

| Route | Scoped by |
| --- | --- |
| `GET /payments/simulator/sessions/:ref`, `POST /payments/simulator/sessions/:ref/outcome` | the reference is 24 random bytes that the buyer's browser was sent to. The simulator moves no money and production refuses it. See finding F15. |
| `POST /webhooks/payments/:provider` | the name must be a provider the store has; then the signature (section 8) |

**Staff routes.** A record here belongs to the store, not to a member of staff: any member of staff with the role reads and changes any such record. The scope is the role, and the change is audited.

| Role | Routes with a reference |
| --- | --- |
| `staff_sales` | `GET /admin/businesses/:id`; `POST /admin/businesses/:id/review`; `POST /admin/businesses/:id/members`; `DELETE /admin/businesses/:id/members/:userId` |
| `staff_catalogue` | `GET /admin/imports/:id`; `POST /admin/imports/:id/commit`; `GET /admin/imports/:id/rejected`; `GET`, `PATCH`, `DELETE /admin/catalogue/products/:id`; `POST …/products/:id/transition`; `POST …/products/:id/variants`; `PATCH …/variants/:id`; `POST …/variants/:id/price-tiers`; `DELETE …/price-tiers/:id`; `POST …/products/:id/media`; `POST …/media/:id/approve`; `DELETE …/media/:id`; `GET …/media/:id/file`; `GET`, `PATCH /admin/categories/:id`; `POST /admin/categories/:id/attributes`; `PATCH`, `DELETE /admin/category-attributes/:id`; `PATCH /admin/brands/:id` |
| `admin` only | `POST /admin/categories/:id/availability`; `PUT /admin/users/:id/roles`; `POST /admin/users/:id/mfa/reset`; `POST /admin/suppliers/:id/decision` |
| `staff_inventory` | `PATCH /admin/delivery/pincodes/:pincode`; `GET`, `PATCH /admin/delivery/methods/:id`; `PUT /admin/delivery/methods/:id/rates`; `DELETE /admin/delivery/rates/:id`; `PATCH /admin/warehouses/:id`; `GET`, `PATCH /admin/inventory/:id`; `POST /admin/inventory/:id/adjust`; `GET`, `PATCH /admin/suppliers/:id`; `PUT /admin/suppliers/:id/items`; `DELETE /admin/supplier-items/:id` |
| `staff_orders`, `staff_support`, `admin` (read) | `GET /admin/orders/:id`; `GET /admin/returns/:id` |
| `staff_orders`, `admin` (write) | `POST /admin/orders/:id/start-packing`, `/ship`, `/deliver`, `/cancel`; `POST /admin/payments/:id/refund`; `POST /admin/returns/:id/receive` |
| `staff_orders`, `staff_support`, `admin` (decide) | `POST /admin/returns/:id/accept`, `/reject` |

For all of these the probe showed: 401 without a session, 403 for a customer, 403 for staff of another role. Across all 71 routes with a parameter it showed 422 for a reference that is not a reference (the 63 routes whose parameter is an id or a PIN code) and 404 for one that does not exist (the 21 routes that read with `GET`).

**Not covered.** The probe proves refusal, not that every permitted staff action does only what it should. Whether a member of staff should see every import, every order and every business of the store is a decision of the owner, not something a probe can find wrong.

## 5. What is typed in

**What protects it**

- A global pipe (`SchemaValidationPipe`) checks every `@Body`, `@Query` and `@Param` against a Zod schema of `packages/contracts`. A failure is 422 `VALIDATION_FAILED` naming the field.
- Bodies above 100 kB are refused (413). Two routes take up to 4 MB: `POST /admin/imports` and `POST /admin/catalogue/products/:id/media`. The webhook takes 64 kB of raw bytes.

**Evidence**

- `route-inventory.mjs --ref HEAD`: no route reads a body, a query or a parameter without a schema. No test of the repository states this rule for every route; this script is the evidence.
- probe: *a reference that is not a reference is "not valid" on every route that takes one* (63 routes, 422); *lists refuse a page size, a page number and a filter outside their limits* (8 requests, 422); *a body above the limit is refused, on ordinary routes and on the webhook* (150 kB sign-in and 70 kB webhook: 413 `PAYLOAD_TOO_LARGE`); *an error answer is a problem document and shows no stack or path* (broken JSON: 400 `MALFORMED_REQUEST`).
- `http.int-spec.ts`: "a body over the size limit is a 413 problem", "rejects an invalid body with a 422 problem that lists each field", "an unexpected error is a generic 500 that reveals nothing internal".

**Routes that read something past the schemas.** 70 of the 137 routes take the whole request or a header as a parameter. What each does with it, read from the source by `route-inventory.mjs`:

| Use | Routes |
| --- | --- |
| The request's reference only (`requestIdOf(request)`), for the audit event | 48 staff and account routes |
| The cart cookie (`this.caller(request)`, `readCookie`) | the 7 cart routes and `POST /cart/merge` |
| The browser-id cookie for the form token (`csrf.ensureBrowserId`) | `GET /auth/csrf`, `GET /auth/session`, `POST /auth/session`, `POST /auth/session/mfa` |
| The caller's address and user agent, stored as a keyed hash with the session | `POST /auth/session` |
| The acting member of staff (`actorOf(request)`) | the 8 staff order routes |
| The `Idempotency-Key` header, checked with `idempotencyKeySchema.safeParse` in the handler | `POST /orders` |
| The signature header and the raw body, checked before anything is parsed | `POST /webhooks/payments/:provider` |

None of these reads a value that reaches a query or a page without a check.

**Not covered.** The web server's own forms are checked by the same schemas (`checkForm`), which the browser tests exercise; this review did not probe the pages' forms.

## 6. Uploads and pictures

**What protects it**

- A picture's kind is read from its bytes (`image-probe.ts`): PNG, JPEG or WebP. SVG is never accepted. At most 2 MB and 4000 px a side, eight pictures a product.
- The uploaded name is kept as a label only, and may hold no path character. The file is stored as `<random UUID>.<extension of the kind found>`, through `MediaStorage`, in `MEDIA_DIR`. No request names a path.
- `GET /media/:key` serves a file only when the key has the stored form, the picture is approved and its product is public; with the kind that was found in the bytes, `X-Content-Type-Options: nosniff` and `Content-Disposition: inline`.
- The import takes CSV text of at most 1 MB and 500 rows, makes drafts only, and changes no existing product.

**Evidence**

- probe: *a picture is judged by its bytes, stored under a name the server makes up, and stays private until approved*. Refused (422 or 413): an SVG named `.png`, an SVG named `.svg`, a web page named `.jpg`, a program named `.png`, a PNG whose header claims 5000 px, a name with a folder in it, a name with a backslash, a file above 2 MB, a body of 5 MB. A real PNG was accepted; the one new file in the media folder was named `<random reference>.png`, not after the upload; the answer to staff did not name the stored file; asked for publicly under its stored name before approval: 404; after approval, as the picture of a draft product: 404. Staff preview: `image/png`, `nosniff`, `Cache-Control: no-store`; a customer 403; a visitor 401.
- probe: *the picture route serves nothing but a stored picture*: 14 addresses on the API (`..%2F`, `%2e%2e%2f`, `..%5C`, a NUL byte, `.svg`, an absolute Windows path, `/etc/passwd` and others) and 7 on the web server (`/.env`, `/package.json`, `/assets/..%2F..%2Fpackage.json` and others): none served a file.
- `catalogue-admin.int-spec.ts`: "are shown to the public only once approved, and only while the product is public", "accepts JPEG and WebP under their own endings", "answers 413 to a request far larger than any picture may be", "refuses the same picture twice on one product, and more than eight pictures"; `catalogue-helpers.spec.ts`: "recognises PNG, JPEG and WebP from their bytes and reads the size".

**Not covered.** The positive case, an approved picture of a published product being served, was left to the test named above: the probe publishes nothing. A picture is stored as it was sent: see finding F12. Public pictures may be cached for a day: finding F13.

## 7. Injection

**SQL.** Prisma builds almost every statement. The hand-written ones are listed by `scripts/qa/raw-sql-inventory.mjs`, which fails on any `$queryRawUnsafe`, `$executeRawUnsafe` or `Prisma.raw`.

At `e8cdfe8`: 50 statements, all tagged templates (every `${…}` is a bound parameter), none built from a string.

| File (`apps/api/src/…`) | Statements | Notes |
| --- | --- | --- |
| `modules/inventory/stock.service.ts` | 15 | row locks, holds, the sweep. The parts put together in code (`due`, `filter`, `limit`, `lock`) are `Prisma.sql` pieces chosen by the code, never text from a request |
| `modules/inventory/inventory-admin.service.ts` | 11 | the staff stock list. Its conditions are `Prisma.sql` pieces joined with `Prisma.join`; the search text is a bound parameter with its `%` and `_` escaped (the probe searched for `%` and found 0 of 73 records) |
| `modules/payments/payments.service.ts` | 6 | `provider_events … ON CONFLICT DO NOTHING`, the refund's conditional update |
| `modules/outbox/outbox.worker.ts` | 5 | claiming and finishing outbox rows |
| `modules/cart/cart.service.ts` | 3 | locking the cart's row |
| `modules/catalogue/search.provider.ts` | 2 | the search; `to_tsquery('simple', $1)` with a query text that `search-terms.ts` builds from letters and digits only; the inner text of `ts_stat('…')` is a constant |
| `platform/database/migration-status.ts` | 2 | constants |
| `addresses.service.ts`, `taxonomy.service.ts`, `order-mailer.ts`, `order-transitions.ts`, `orders.service.ts`, `simulator.service.ts` | 1 each | row locks and one conditional update |

- probe: *text with SQL, search-language and pattern characters is treated as text*: 15 texts (quotes, `DROP TABLE`, `& | ! ( ) : * <->`, `%_`, a backslash, a NUL byte, template syntax, an emoji) on the search, the suggestions and the product list, and 5 on five staff lists: every answer 200 or 422, never an error of the server.

**HTML.** React escapes what it prints. A lint rule refuses `dangerouslySetInnerHTML` and `style` attributes in page code (`eslint.config.mjs`, the `JSXAttribute` selectors), and the page's Content Security Policy allows scripts only with the page's nonce and no inline style.

- probe: *text from the address is escaped in a page*: a search for `<script>alert(…)</script><img src=x onerror=alert(1)>` came back only as `&lt;script&gt;…`.
- `apps/web/server/app.spec.ts`: "gives each page its own Content Security Policy nonce and hands it to the renderer".

**CSV.** The store writes one CSV: the report of rejected import rows (`GET /admin/imports/:id/rejected`, text inside a JSON answer, turned into a download by the page). `csv.ts` puts an apostrophe in front of a cell that a spreadsheet would run.

- probe: *the report of rejected rows cannot start a formula in a spreadsheet*: **fails**. Cells that begin with `=`, `+`, `@` or a tab, and `-cmd…`, come back disarmed. A cell that begins with a minus sign and a digit does not: `-2+3+cmd|' /C calc'!A0` and `-1-1` came back as they were sent. Finding F1.
- `catalogue-helpers.spec.ts`: "stops a value from being run as a formula by a spreadsheet program" covers `=`, `+1`, `@SUM`, `-cmd` and `-12.5`, and not this case.

**Not covered.** Mail: a registered name is printed in the confirmation mail as text (finding F7). Stored text shown on staff pages was not probed with markup (React's escaping applies there as everywhere).

## 8. The payment webhook

**What protects it**

- `POST /webhooks/payments/:provider` reads the raw bytes (`webhookBodyReader`, 64 kB). The signature (`X-Payment-Signature: t=<unix seconds>,v1=<hex HMAC-SHA-256 of "<t>.<body>">`) is checked before the body is parsed, in constant time (`safeEqual`), and the time must be within 300 seconds either way.
- A message is filed in `provider_events` with `INSERT … ON CONFLICT (provider, event_id) DO NOTHING` inside the transaction that acts on it; the same message again answers `duplicate: true` and changes nothing.
- Only `OrderTransitions.captured`, reached only from a verified message, marks an order as paid.

**Evidence**

- probe: *a payment message needs a fresh signature over its exact bytes, and is taken in once*. Refused with 401 `WEBHOOK_SIGNATURE_INVALID`: no signature; a signature made with another key; a right signature ten minutes old; one dated ten minutes ahead; a body changed after signing; a body with one space added; a signature with its time changed; a wrong signature on a body that is not JSON (401, not 400: the signature comes first); a signature in upper case. A rightly signed message: `received: true, duplicate: false`; again: `duplicate: true`. Rightly signed but not JSON: 422. A provider the store does not have: 404.
- probe: *an order is paid only by a signed message: no buyer request changes its state*.
- `payments.int-spec.ts`: "is refused when it is signed but says nothing the store understands", "is filed as unmatched when it names a payment the store does not know", "is processed once when the simulator reports a payment twice", "changes nothing when a second message, with another id, reports the same payment", "confirms nothing when the currency is another".

**Not covered.** That a refused message leaves no row was not looked at in the database by the probe. The key is derived from `APP_SECRET`: a real provider needs a secret of its own (AGENTS.md says so). A real provider's messages would fall under the general request limit (finding F10).

## 9. Secrets

- **In the repository.** The scan script named in the brief (`secret-scan2.mjs`, 791 committable text files) reported lines in 19 files. Every one was read: they are the placeholders of `.env.example` and `deploy/production-like.env.example` (marked `local-dev-only`, `EXAMPLE-ONLY-…`), the CI's throwaway database password, values invented inside tests (`hunter2`, `not-a-real-password`, the RFC test key `JBSWY3DPEHPK3PXP`) and two form labels (`password: 'Password'`). No real credential. `.env` is ignored by git and only `.env.example` is tracked.
- **In the browser bundle.** `scripts/qa/bundle-scan.mjs`: 138 files, nothing found (no secret setting's name, none of the values in this checkout's `.env`, no database address, no `process.env`, no source map). The scan script of the brief looked at the same folder and reported only the word `reportError`.
- **Settings.** `apps/api/src/platform/config/env.schema.ts` refuses, in staging and production: the published example secret, a secret shorter than 43 characters, `STAFF_MFA_REQUIRED=false`, demo accounts, an HTTP public address, an empty or HTTP origin list, readable logs, the API reference in production, the payment simulator in production. An error names the setting and never repeats its value.
  - `app-config.spec.ts`: "refuses the published example secret, and a short one, in a deployed environment", "refuses demo accounts in a deployed environment", "requires the public address to be https in a deployed environment", "never repeats a value in its error, so a mistyped secret cannot leak", "keeps the API reference off in production and refuses to turn it on".
- Keys for separate uses are derived from `APP_SECRET` with a label each (`security.spec.ts`: "gives each purpose a different key, the same every time").

**Not covered.** The scan reads the working tree, not the history of the repository (two commits). Starting the built API with a production environment was not tried. Rotation of `APP_SECRET`: finding F8.

## 10. Logs

**What protects it**

- The API's request log is built from an allow-list: a request is its reference, its method and its path without the query string; an answer is its status. A list of sensitive key names is censored as a second line. The web server's access log holds method, path without query, status and duration.
- The 20 log calls of the application's own code name identifiers (an order's id, an event's id), not people.

**Evidence**

- probe: *the logs hold no cookie, token, password, address, name, query string or body*: after everything above (sign-ins, registrations, an order, a payment, a return, uploads), the three log files of the run (about 22,000 lines) were searched for every email address, password, name, phone number and address line the probe typed, every cookie value and form token it was given, the emailed secrets, the authenticator key; and for any field named `cookie`, `authorization`, `headers`, `body`, `query`, `password`; any address with a query string; anything shaped like an email address or an Indian mobile number. Nothing was found.
- `redaction.spec.ts`: "logs the path without its query string", "writes only the allow-listed request fields", "censors payment card fields and connection strings"; `apps/web/server/app.spec.ts`: "records method, path, status and duration, and never the query string".

**Not covered.** Only what this run caused to be logged. An error path that logs an exception was not provoked; see finding F4 (a refused mail) and F15 (the simulator's reference is part of an address and so is in the request log).

## 11. What answers hold about people

- **Public answers** (catalogue, search, delivery check): nothing about a person, no stock number, no supplier, no cost, no business price. probe: *public answers carry no stock number, supplier, cost or personal detail* (37 answers, by field name).
- **An account's own answers**: `GET /me` is the account's email, name, phone, roles and two-step state. `account.int-spec.ts`: "shows the caller their own details and nothing that should stay on the server".
- **Staff answers**: the staff list (`admin`) is id, email, name, roles, two-step state, suspended. An order shown to staff carries the buyer's id and name and the order's own copy of the delivery address; **not** the buyer's email (`orders-admin.ts`). An import names who uploaded it, by name.
- probe: *no answer carries a password hash, a token hash, a sealed key or an address hash*: all 990 JSON answers of the run, by field name.
- **The audit log** (`admin` only; append-only, the database refuses changes): actor, action, target, request reference and a small data object. The data of the 17 kinds of event in the probe's database hold: counts, slugs, an order number, a carrier and tracking reference, roles before and after with the reason, a picture's id and kind. No address of a caller is stored in the table. probe: *the audit log holds references, not secrets or contact details*.

**Not covered.** This is a list of what is sent, not a judgement of whether each role needs it. A supplier's contact details are personal data shown to inventory staff by design. Retention and deletion of personal data are not built and were not reviewed.

## 12. Security headers

| Kind of answer | Content-Security-Policy | Framing | `nosniff` | Referrer-Policy | HSTS |
| --- | --- | --- | --- | --- | --- |
| Page, missing page | `default-src 'self'`, scripts by nonce, no inline style, `frame-ancestors 'none'`, `base-uri`, `form-action` | `X-Frame-Options: DENY` | yes | `strict-origin-when-cross-origin` | `max-age=31536000; includeSubDomains` |
| Redirect (`/account` when not signed in) | yes | yes | yes | yes | yes |
| API answer and API error, directly and through the web server | `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` | `DENY` | yes | `no-referrer` | yes |
| File of the build (`/favicon.svg`, a script) | **none of its own** (finding F14) | `DENY` | yes | yes | yes |

- probe: *every kind of answer carries the security headers* (11 kinds; `X-Powered-By` is never sent); *the script nonce of a page is new on every request*; *private pages and private API answers are not stored by caches*: signed in as a customer, the pages `/account`, `/account/orders`, `/cart` and `/checkout` (all four answered 200) and the API answers `/me`, `/auth/session`, `/cart`, `/me/orders`, `/me/addresses` and `/checkout` carry `no-store` or `private`.
- `http.int-spec.ts`: "are set on successful and failed responses alike"; `apps/web/server/app.spec.ts`: "sets the baseline security headers and does not name the server software".

**Not covered.** The policy was read, not attacked: no browser was used to try to get a script past it. HSTS is sent on HTTP answers as well, which browsers ignore; there is no `preload`.

## 13. Request limits

| Limit | Routes | Default |
| --- | --- | --- |
| General | every route except the two health routes | 300 requests a minute for one caller address |
| Strict, **one counter shared by all of them** | `POST /auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/session`, `/auth/session/mfa`, `/auth/password/forgot`, `/auth/password/reset` | 10 a minute for one caller address |
| None | `GET /health`, `GET /health/ready` | |

A caller over a limit gets 429 `RATE_LIMITED` as a problem document with `Retry-After`. Every answer says what is left (`X-RateLimit-Limit`, `-Remaining`, `-Reset`; the strict ones with `-auth` appended). The caller's address is the one the web server reports.

- probe: *the strict limit is shared by the sign-in routes, counted per caller, and says when to come back*: request 11 was 429 with `Retry-After: 60`; "forgot password" from the same caller was 429 too; an ordinary request from that caller and a sign-in from another caller were not affected.
- probe: *the health routes are not limited and say nothing about the machine* (they do state a version and an uptime: finding F16).
- `auth.int-spec.ts`: "answers 429 with Retry-After after three attempts, without touching other routes"; `http.int-spec.ts`: "never limits health probes".

**Not covered.** The counters live in the API's memory: findings F9 and F10. `POST /me/password` and `POST /me/mfa/disable` check a password under the general limit only: finding F2.

## 14. Dependencies

Run on 22 December 2026 in this checkout:

- `npm audit`: exit 1. **2 advisories of high severity, both the same one**: `mysql2 <= 3.24.6`, "SQL injection under the server's NO_BACKSLASH_ESCAPES SQL mode" (GHSA-f763-mv98-7rv9), present as `prisma@7.10.1 → mysql2@3.24.4`. 622 packages (312 production, 310 development). The only fix npm offers is to go back to `prisma@6.19.3`, a major version down. Finding F5.
- `npm ls --all`: exit 0 (1,099 lines; no missing, extraneous or invalid package).
- Install scripts: `.npmrc` has `strict-allow-scripts=true`, and `package.json` allows exactly `prisma@7.10.1` and `@prisma/engines@7.10.1` and refuses `@scarf/scarf` and `fsevents` (ADR 0012).
- Versions are pinned exactly (ADR 0003).

**Not covered.** No licence review. No check of the packages' own contents.

## 15. Findings

Severity is this review's own judgement for this project as it stands: a single shop, sandbox payments, not deployed. Most severe first. Nothing below was fixed while this review was written: the code belongs to other streams, and a finding the lead has not seen is not to be patched silently. Since then only F1 was fixed; the others stand.

No finding was rated critical, high or medium for security. The measurement of the catalogue API found problems of that weight for performance and for the correctness of long lists; they are in `docs/qa/PERFORMANCE_BASELINE.md` (P1 to P3).

| No. | Severity | Finding |
| --- | --- | --- |
| F1 | low | The report of rejected import rows does not disarm a cell that begins with a minus sign and a digit |
| F2 | low | A password can be guessed through `POST /me/password` and `POST /me/mfa/disable` at the general limit |
| F3 | low | "Forgot password" answers a little faster for an address with no account |
| F4 | low (not reproduced) | A refused mail may put the recipient's address into the worker's log and into `outbox_events.last_error` |
| F5 | low | `npm audit` reports a high-severity advisory in `mysql2`, which the Prisma command-line tool brings in |
| F6 | low | Anyone who knows an address can keep its owner from signing in |
| F7 | low | The name typed at registration is mailed, as typed, to an address nobody has confirmed |
| F8 | note | Changing `APP_SECRET` makes every stored authenticator key unreadable |
| F9 | note | The request limits hold only if the API cannot be reached except through the web server |
| F10 | note | The request counters live in one process; a real provider's messages share the general limit |
| F11 | note | A new sign-in does not end the browser's earlier session |
| F12 | note | A picture is stored as it was sent, hidden data included |
| F13 | note | A public picture may be kept by caches for a day after it is removed |
| F14 | note | Files of the build are sent without a Content-Security-Policy of their own |
| F15 | note | The simulator's page is open to whoever holds the payment reference, and the reference is in the request log |
| F16 | note | The health answer states the version and how long the process has run |
| F17 | note | The API logs a deprecation warning: a query was started on a connection that was still running one |
| F18 | note | `GET /auth/session` says `authenticated: true` while the two-step code is still owed |
| F19 | note | Readiness and seeding compare the database with the migrations folder on disk |

### F1. A formula survives in the report of rejected import rows (low)

**Fixed after this review, on 22 December 2026.** `FORMULA_START` in `apps/api/src/modules/catalogue/csv.ts` now disarms every cell that begins with a minus sign unless the whole cell is a plain number, and the test named below has the two cases. What follows is the finding as it was made on the Phase 8 build. The probe was run again on the final build on 23 December 2026: 41 checks passed, none failed, 1 could not be made, and the check for this finding passed (8 rows with formula text, every such cell disarmed).

- **Why low.** It needs a member of catalogue staff to upload a file that someone else prepared, download the report and open it in a spreadsheet program that still runs such cells; the damage would be on that person's machine, not in the store.
- **Where.** `apps/api/src/modules/catalogue/csv.ts`, `FORMULA_START = /^[=+@\t\r]|^-(?![\d.])/`: a leading minus is let through when a digit or a full stop follows, so that `-12.5` stays a number.
- **Reproduce.** `node scripts/qa/security-probe.mjs <web> <api> --only injection`: the check "the report of rejected rows cannot start a formula in a spreadsheet" fails with `"-2+3+cmd|' /C calc'!A0"` and `"-1-1"`.
- **Fix proposed.** Disarm every cell that begins with `-` unless the whole cell is a plain number (`/^-\d+(\.\d+)?$/`), and add the two cases to the test "stops a value from being run as a formula by a spreadsheet program".

### F2. Password guessing through the account's own routes (low)

- **Why low.** It needs a session of the account first (a stolen cookie, an unlocked computer). With it, the attacker learns the password, which lets them keep the account and try the password elsewhere.
- **Where.** `account.controller.ts`: `POST /me/password` and `POST /me/mfa/disable` check the current password. They carry the general limit (300 a minute), not `@AuthRateLimited()`, and a wrong password there is not counted towards the lock (read in the code; the route inventory shows the limit).
- **Reproduce.** Signed in, post wrong `currentPassword` values to `/me/password`: each is refused, none is counted, up to 300 a minute.
- **Fix proposed.** Put `@AuthRateLimited()` on both routes and count a wrong password there as sign-in does (ending the session at five).

### F3. Timing of "forgot password" (low)

- **Why low.** The difference is a few milliseconds and the strict limit allows ten tries a minute from one address; it would take patience and many addresses to learn whether a few addresses have accounts, which registration would not reveal either.
- **Where.** `auth.service.ts`, `forgotPassword` and `resendVerification`: an unknown address returns at once; a known one reads its recent mail and writes a token and an outbox row.
- **Reproduce.** The probe's check "registering, asking for a reset …" reports the medians of three requests each: `/auth/password/forgot` known 12 ms, unknown 7 ms on the Phase 8 build (a busy machine; three samples).
- **Fix proposed.** Do the same work in both cases (a decoy write, or answer after handing the work to the outbox in both), or wait a fixed time before answering.

### F4. A refused mail and the recipient's address (low, not reproduced)

- **Why low, and why "not reproduced".** This comes from reading the code, not from a probe: no mail was refused during the review. If it happens, an email address is written where the project's rule says none may be.
- **Where.** `apps/api/src/modules/outbox/outbox.worker.ts` logs `{ err: error, … }` and stores `describeError(error)` in `outbox_events.last_error`. An SMTP error for a refused recipient carries the address in its message and in its `rejected` list; the censored key names do not include those.
- **Reproduce (proposed).** Point `SMTP_HOST` at a server that answers 550 to `RCPT TO`, register an account, read the worker's log and `SELECT last_error FROM outbox_events`.
- **Fix proposed.** Log and store the error's class, code and SMTP status only; add a test with a transport that fails with an address in its message.

### F5. The `mysql2` advisory (low)

- **Why low.** The store connects to PostgreSQL through `pg`; nothing of the application loads `mysql2`. It is in the tree because the Prisma command-line tool depends on it. It still fails `npm audit`, which a release gate may run.
- **Where.** `apps/api/package.json`: `prisma@7.10.1` → `mysql2@3.24.4` (`npm ls mysql2`).
- **Reproduce.** `npm audit`.
- **Fix proposed.** Do not take npm's offer (Prisma 6). Upgrade Prisma, with `@prisma/client` and the engines together and the allow-list entry, when a 7.x release depends on `mysql2` above 3.24.6; until then record the advisory as accepted, with this reason, in the project's status file.

### F6. Locking an account from outside (low)

- **Why low.** It costs the owner time, not data: five wrong passwords lock the account for fifteen minutes, and a password reset lifts the lock at once (the probe showed both). A session that is already open keeps working.
- **Where.** `auth.service.ts`, the failure count. The lock is per account by design, so that guessing from many addresses is stopped.
- **Reproduce.** The probe's lockout check.
- **Fix proposed.** None is needed for launch. If it is ever abused: lock per account and address pair first, and the account as a whole only at a higher count; tell the owner by mail when the account is locked.

### F7. A stranger's text in the store's mail (low)

- **Why low.** The mail goes to an address the sender chose, carries the store's name, and begins with up to 100 characters of the sender's choosing ("Hello <name>"). It could be used to send a short misleading line to somebody in the store's name. It is plain text; a link in it is not made clickable by the store.
- **Where.** `identity.mailer.ts`, the confirmation mail; `fullNameSchema` allows any 2 to 100 characters.
- **Fix proposed.** Do not greet by name in a mail to an unconfirmed address, or refuse `:`, `/`, `@` and `.` followed by letters in a name.

### F8 to F19. Notes

- **F8.** Authenticator keys are sealed with a key derived from `APP_SECRET` (`sealed.ts`, `app-keys.ts`). After a change of the secret no member of staff can pass two-step sign-in, and with `STAFF_MFA_REQUIRED` on, `admin:create` refuses while an administrator exists. *Proposed:* write the rotation procedure into the runbook (reset two-step sign-in for all staff, then rotate), or keep the previous key for reading.
- **F9.** The API believes one forwarding hop (`TRUST_PROXY_HOPS=1`). Called directly, a caller writes its own `X-Forwarded-For` and so gets a new allowance with every request; this review's own probe and load script do exactly that. The lock on an account does not depend on it. If a second proxy stands in front of the web server, `WEB_TRUST_PROXY_HOPS` must say so, or every visitor shares one counter. *Proposed:* state in the deployment notes that the API listens on a private address only, and check it in the staging smoke test.
- **F10.** `RateLimitGuard` counts in the process's memory: two API processes mean twice the allowance, and a restart forgets. The webhook has the general limit, which a real provider's burst could meet. *Proposed:* a shared store when a second process is added; a limit of its own for the webhook with the real provider.
- **F11.** Signing in again in the same browser leaves the earlier session valid until it times out or is signed out. It cannot be fixed on (the token is always the server's), so this is tidiness. *Proposed:* end the session named by the incoming cookie when a new one is made.
- **F12.** Only the header of a picture is read; the file is stored as sent, so a photograph keeps its EXIF data (place, device). Staff choose what to upload, and SVG is refused. *Proposed:* re-encode or strip metadata on upload when a library for it is approved.
- **F13.** `GET /media/:key` answers `Cache-Control: public, max-age=86400`. A picture that was removed or whose product left the store can be shown from a cache for a day. *Proposed:* an hour, or a key that changes when the picture does (it already does).
- **F14.** `/favicon.svg` and the scripts under `/assets` carry `nosniff`, `X-Frame-Options` and HSTS but no `Content-Security-Policy`. A file is not a document, and the store accepts no uploaded SVG, so nothing follows from it today. *Proposed:* apply the header middleware before the static files, so that an SVG opened by its own address has a policy too.
- **F15.** Whoever holds a simulator reference (24 random bytes) can choose the outcome of that simulated payment; the reference is in the path of the request log (`/api/v1/payments/simulator/sessions/<ref>/outcome`, and `/sandbox/payment/<ref>` on the web server). The simulator moves no money and production refuses it; staging may run it. *Proposed:* nothing for the simulator; for a real provider make sure no secret of a payment is ever part of an address.
- **F16.** `GET /health` answers `{"status":"ok","version":"0.0.0-dev","uptimeSeconds":…}` to anyone. *Proposed:* keep it if the health route is reachable only inside the deployment; otherwise drop the two fields from the public answer.
- **F17.** `api.log` of the Phase 8 build holds, once per start: `DeprecationWarning: Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0`. Somewhere two statements are started at once on one connection (a transaction that runs queries with `Promise.all` is the usual cause). It works today because the driver queues them. *Proposed:* find it with `node --trace-deprecation apps/api/dist/main.js` and make the statements follow one another.
- **F18.** With the code still owed, `GET /auth/session` answers `authenticated: true, mfaPending: true, user: null`. The API itself opens nothing in that state (the probe checked). A page or client that read only `authenticated` would be misled. *Proposed:* say `authenticated: false` until the code is given, or document the field as "the password was accepted".
- **F19.** `/health/ready` and the seeder compare the database with `apps/api/prisma/migrations` as it is on disk when the process starts. A build that runs beside a newer folder says "not ready" (503) and refuses to seed although it works; this happened during the review, when other streams added migrations. In a deployment the folder ships with the build. *Proposed:* nothing, beyond knowing it when a rollback is rehearsed.

## 16. The unfinished Phases 9 to 11, as far as the static scripts see

Run over the working tree on 22 December 2026, while those phases were being written, to show that the scripts already read the new code. This is not a review of it.

- `route-inventory.mjs`: 200 routes in 31 controller files; 0 without an access rule; 0 reading a body, query or parameter without a schema; 1 exempt from the form token; 93 reading a header or the whole request, to be read by hand as in section 5.
- `raw-sql-inventory.mjs`: 72 hand-written statements in 22 files; 0 built from a string.

**Repeated on the final build, 23 December 2026.** Those phases are built now. The probe was run without `--routes-ref`, so its walks covered all 200 routes: 41 checks passed, none failed, 1 could not be made (it needs the HTTPS profile). With the HTTPS profile: 16 passed, none failed, 2 could not be made (the demo staff have no two-step sign-in). The first run failed one check through a mistake of the probe itself, which sent an id where a revision number belongs; the probe was corrected and run again. Both inventories gave the figures above, and the bundle scan found nothing of the server in the 177 files of the browser bundle.

Still to do: the ownership check of `security-probe.mjs` knows addresses, cart lines, orders and returns. It was not extended to the account-owned records of Phases 9 and 11 (quotations, the wish list, purchase lists). For those there are the code reading of section 17 and the API's and browser tests of those phases. The 93 routes that read a header or the whole request were not read again by hand for this repeat.

## 17. Code review of Phases 9 to 11 (23 December 2026)

After those phases were built, their code was read by three reviewers, one phase each, who changed nothing and ran nothing. "Confirmed" below means traced in the code, not reproduced against a running server. It is a reading by reviewers working for this project, not an independent audit, and it probed nothing.

**Result: nothing critical or high. One medium finding and twelve low ones; all but three are fixed, each with a test.** The three that are open are known issues 97, 108 and 109 of [PROJECT_STATUS.md](../PROJECT_STATUS.md).

| # | Phase | Rating | Finding | State |
| --- | --- | --- | --- | --- |
| R1 | 9 | medium | A quotation could still become an order after staff changed what one pack of a size holds: the order said the pack that was quoted, and the store would have held and sent the new one | Fixed. Accepting is refused with `QUOTE_LINE_UNAVAILABLE` and names the line (`quote.store.ts`, `quote.rows.ts`, `quote.pricing.ts`); unit test and a test in `quotes.int-spec.ts` |
| R2 | 9 | low | An acceptance sent again after its order had closed unpaid, or an address ending in `?notice=accepted`, made the page say "You accepted the quotation" when it was open | Fixed. The sentence is shown only while it is true of the quotation the server sent (`quoteNoticeOf` in `apps/web/app/lib/quotes.ts`) |
| R3 | 9 | low | Two members of staff saving one draft at the same moment: the later save wins | Open: known issue 97 |
| R4 | 9 | low | A return holds at most 50 lines and 9,999 packs a line; an order made from a quotation can be larger | Open: known issue 108 |
| R5 | 10 | low | "Send it again" with another carrier named and no reference kept the old carrier's reference, on the buyer's page as well | Fixed (`shipment-tracking.ts`); two tests in `dispatch.int-spec.ts` |
| R6 | 10 | low | A buyer whose parcel was sent and never arrived was told that the goods "have been released" | Fixed (`goodsAfterCancellation` in `apps/web/app/lib/orders.ts`) |
| R7 | 10 | low | A report cell with a semicolon or a tab inside was written without quotes, so a program that splits at those could start a cell with `=` in the middle of a buyer's text | Fixed: such a cell is quoted (`backoffice/csv.ts`) |
| R8 | 10 | low | A link on another site could make a signed-in administrator's browser take a report file, which writes an audit entry in their name. The other site could not read the file | Fixed: a request the browser marks `cross-site` gets the reports page, and no file is made (`admin-report-file.ts`, `report-file.spec.ts`) |
| R9 | 10, 11 | low | A NUL character in any text (a search of a staff list, a note, the name of a purchase list) was refused by the database and answered 500 | Fixed for every route at once: the validation pipe answers 422 and says which field (`platform/http/validation.ts`). The public search page takes a control character for a space |
| R10 | 10 | low | The back-office footer said that carriers are simulated, which is untrue with `CARRIER_PROVIDER=manual` | Fixed: it says so of payments only; the carrier simulator's own note stands where it is used |
| R11 | 10 | low | The dashboard's stock figures did not mark a real product in a sample warehouse as sample data, where the stock report does | Fixed (`dashboard.service.ts`); test in `backoffice.int-spec.ts` |
| R12 | 11 | low | The comparison table could keep a stale row after "Remove" when two rows share a specification code | Fixed: a row's key is its code, label and unit (`compare.tsx`) |
| R13 | 9 | low | Not tested: a late payment for the first order after a quotation was accepted a second time; accepting after being removed from a business (suspension is tested) | Open: known issue 109 |

Also added from the review: a test that two decisions about one shipment at the same moment leave one decision (one refund of everything, or none).

What the reviewers found sound, in short: every staff route's roles agree between the API, `STAFF_ROUTE_ROLES` and the pages; every record under `/me` is read with its owner's id; saved lists, brand pages, collections, the comparison and search read products only through `PUBLIC_PRODUCT`, and no business price reaches them; reordering only fills the cart; `cancelUndelivered` cannot refund twice or touch a delivered order; report cells go through `csv.ts` by type; search text reaches SQL as parameters only; structured data is built from what the page shows and escapes every `<`.

Not covered by this reading: the reviewers ran nothing; browser tests and web component tests were read in part; `runSeeders`, the rate-limit values and four page components of Phase 11 were not re-read. The probe of this document was run again on the final build on 23 December 2026: 41 checks passed, none failed, 1 could not be made (section 16).
