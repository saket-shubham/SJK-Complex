# 0016. Authentication, roles and business accounts as built

Date: 19 December 2026. Status: Implemented in Phase 3; owner review pending. Carries out [0004](0004-authentication-sessions.md), amends [0003](0003-dependency-pins.md), and builds on [0007](0007-outbox-and-jobs.md), [0010](0010-marketplace-boundaries.md) and [0011](0011-web-server-single-origin.md).

## Context

[0004](0004-authentication-sessions.md) set the direction: server-side sessions in an HttpOnly cookie, Argon2id passwords, single-use emailed links, CSRF defence, role and ownership checks, and two-step sign-in for staff. Building it meant deciding the details that record left open, and changing two things it and [0003](0003-dependency-pins.md) assumed. This record states what was built so that later phases keep to it.

## Decisions

### 1. Passwords: Argon2id from Node itself, not the `argon2` package

[0003](0003-dependency-pins.md) listed the `argon2` package. Node 26 has Argon2id in `node:crypto`, so the package is not installed. That removes a native module and its install script ([0012](0012-dependencies-as-installed.md)) from the code that guards every account.

- Cost: 19 MiB of memory, 2 passes, 1 lane (OWASP's minimum). Hashes are stored in the standard `$argon2id$v=19$m=...,t=...,p=...$salt$hash` form, so the cost can be raised later; a password is re-hashed at the next sign-in when its cost is below the current one.
- A stored hash that asks for more than 256 MiB or 10 passes is refused instead of computed, so a tampered row cannot be used to exhaust memory.
- A password is 12 to 128 characters. Nothing else is required of it.
- Sign-in runs the same hashing work whether or not the account exists, so the time taken does not show which addresses are registered.

### 2. One secret, with a separate key derived for each use

The API has one secret, `APP_SECRET`. Four keys are derived from it with HKDF-SHA-256, one each for form tokens, emailed links, hashes of network addresses and the encryption of authenticator keys. A value made with one key means nothing to another.

The API refuses to start in staging or production when the secret is the example value or shorter than 43 characters. Changing the secret signs nobody out (sessions do not depend on it) but ends every open form and unused emailed link, and makes stored authenticator keys unreadable: staff then set up two-step sign-in again.

### 3. Sessions

- The cookie holds 32 random bytes. The database holds only their SHA-256 hash, so a copy of the `sessions` table cannot be used to sign in.
- The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`. When `PUBLIC_ORIGIN` is `https` it is also `Secure` and named `__Host-session`, which browsers accept only from the exact host over HTTPS. On a developer's machine it is `session`.
- A customer's session ends after 24 hours without a request and at the latest 30 days after sign-in. A staff session ends after 60 minutes without a request and at the latest after 12 hours. All four are settings. The staff limits are applied when the session is read, so they hold from the moment an account is given a role.
- A new session is issued at sign-in and when the authenticator code is accepted. Changing or resetting a password, switching two-step sign-in on, and an administrator's reset each end every other session of the account.
- Roles, account status and business status are read from the database on every request. A change takes effect on the next request, not at the next sign-in.
- No JWT is used anywhere.

### 4. Forged requests (CSRF): two checks on every request that changes something

1. **Where it came from.** The `Origin` header must be `PUBLIC_ORIGIN` or one of `CORS_ALLOWED_ORIGINS`. A request with no `Origin` is refused when the browser marks it `Sec-Fetch-Site: cross-site`.
2. **A token only this site's pages can have.** `X-CSRF-Token` must hold an HMAC over a random number, the id in the browser's `csrf` cookie and the id of the session. A token from another browser, or from before sign-in, fails. Nothing is stored on the server.

Both apply to routes that need no sign-in as well. Without that, another site could sign a visitor in to an account of its own choosing.

Guards run in a fixed order on every route: rate limit, then access, then CSRF. Access is "deny unless the route says otherwise": a controller method with no access decorator fails a test.

React Router adds a third check of its own in front of these: it refuses a form posted to a page from another origin before the page's code runs. It compares the `Origin` header with the host the request arrived at, so **a proxy in front of the web server must pass the public host name through** (see [0011](0011-web-server-single-origin.md)).

### 5. The page server keeps no session of its own

The web server passes the browser's cookies, `Origin` and `Sec-Fetch-Site` to the API with every call and passes `Set-Cookie` back. It holds no secret and no session store, so there is one place where sign-in can be wrong.

- A page that belongs to one person calls `requireUser` first in its loader and in its action; a staff page calls `requireStaff` with the roles that may use it. Route middleware on the two layouts sends a visitor who is not signed in to the sign-in page for every address under `/account` and `/admin`, including pages that are still placeholders.
- Hiding a link is never the control. A customer who types a staff address gets "403" in the store's frame and never sees the back-office menu.
- After sign-in the visitor goes back to the page that asked for it. The address is accepted only when it is a path on this site (`safeNext`).

### 6. Emailed links

- Confirming an address: 24 hours. Choosing a new password: 30 minutes. Each works once; asking again ends the earlier link; only a hash is stored.
- A link is used up only by a form the visitor sends. Opening it does nothing, because mail scanners open every link in a message.
- Registration, "send it again" and "forgotten password" give the same answer whether or not the address has an account. An address that is already registered gets an email saying so instead.
- At most one link of each kind is sent to an account per minute.
- Mail leaves through the outbox ([0007](0007-outbox-and-jobs.md)), in the same transaction as the change that caused it. The transport is `nodemailer` 10.6.7 over SMTP. Development, tests and CI send to Mailpit (`axllent/mailpit:v1.35.1`), which keeps everything on the machine. A real mail provider is a later decision and needs only `SMTP_*` settings.

### 7. Guessing

- Sign-in, registration and the email routes share a stricter rate limit: 10 requests a minute per caller by default.
- Five wrong passwords or codes in a row lock sign-in to that account for 15 minutes. While it lasts every attempt gets the same answer as a wrong password. The lock is recorded in the audit log.
- The cost of this choice: somebody who knows an address can keep its owner locked out by guessing every quarter of an hour. Resetting the password by email still works during a lock and clears it.

### 8. Two-step sign-in

- Time-based codes (RFC 6238: HMAC-SHA-1, six digits, 30 seconds), written on `node:crypto` and checked against the RFC's test values. Any authenticator app works.
- The key is stored encrypted (AES-256-GCM, key from point 2). It is shown once, as text and as an `otpauth://` link. There is no QR code yet: drawing one needs a library, and that is left to a later phase.
- A code is accepted for the current half minute and the one on either side, and never twice.
- `STAFF_MFA_REQUIRED` decides whether a member of staff without it is kept out of the back office and sent to switch it on. It defaults to on in staging and production, where the API refuses to start with it off. Locally it is off so that the demo accounts can be used without a phone.
- An administrator can reset it for another account, with a reason. Nobody can reset their own. There are no recovery codes.

### 9. Roles

- Being a customer is not a role. Staff roles are `staff_catalogue`, `staff_inventory`, `staff_orders`, `staff_sales`, `staff_support` and `admin`. An administrator passes every role check.
- Only an administrator gives or removes a role, never their own, and always with a reason of at least five characters. Because nobody can change their own roles, the store cannot be left without an administrator.
- `seller` exists in the database type so that a marketplace would not need a schema change ([0010](0010-marketplace-boundaries.md)). A CHECK constraint refuses any row that holds it, and no request shape accepts it.
- The first administrator is created from the command line (`npm run admin:create -- <email>`), for an account that has already registered and confirmed its address. That is the only way a role appears without an administrator giving it, and it is recorded.

### 10. Business accounts

- A signed-in customer applies; the status is `submitted`. Staff with `staff_sales` or `admin` approve it, send it back (`rejected`) or later suspend and reinstate it. Every decision needs a note, which the applicant sees.
- An account belongs to at most one business. The applicant is its owner; staff can add other accounts as buyers.
- **Whether an account is a business buyer is computed by the API on every request: an active member of a business whose status is `approved`.** The answer is `pricingAudience`, `business` or `all`. It is never stored on the account and never taken from a request. Phase 4 and later read it when choosing a price.
- A GSTIN is checked for its form and check character only. That is not proof of registration, and the staff page says so.
- Not built: uploading documents, an owner inviting buyers themselves, and saving an application as a draft.

### 11. The audit log

`audit_events` records privileged changes: role changes, administrator resets, password and two-step changes, locks, and every business decision and membership change. A row is written in the same transaction as the change it describes.

- A database trigger refuses `UPDATE`, `DELETE` and `TRUNCATE` on the table (SQLSTATE `AUD01`). The application has no code path that tries.
- Rows hold identifiers, statuses and the reason given. They hold no names, addresses or passwords, and have no foreign keys, so they outlive what they describe.
- Only an administrator can read it.

### 12. Forms

`react-hook-form` 7.93.0 runs the same Zod schema in the browser that the page server and the API run. The resolver is a few lines in this repository instead of the `@hookform/resolvers` package. Every form is an ordinary `<form method="post">` that works with scripts switched off; the API is the authority in either case. A refused form comes back with what was typed, except passwords, codes and link secrets.

## Consequences

- No native module and no third-party code touches a password, a session or a one-time code. The cost is that these few hundred lines are this project's to maintain; they are covered by unit tests, including the published test values for Argon2 and RFC 6238.
- Each request to a private page costs two indexed lookups (session and roles). Acceptable at pilot scale.
- A mobile app can use the same sessions with the token in a header; the CSRF checks apply to cookie sessions only. Nothing for that is built.
- Email or SMS one-time-password sign-in, social sign-in and changing an account's email address are not built.
- Before real customers: a mail provider, `STAFF_MFA_REQUIRED=true`, a generated `APP_SECRET`, and an owner decision on the lockout trade-off in point 7.
