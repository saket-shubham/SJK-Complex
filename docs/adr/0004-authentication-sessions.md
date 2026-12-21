# 0004. Server-side sessions, CSRF defence, staff MFA

Date: 18 December 2026. Status: Proposed; implemented in Phase 3. [0016](0016-authentication-as-built.md) records what was built and where it differs from this record (Argon2id comes from Node itself, and the session cookie is `__Host-` prefixed over HTTPS).

## Context

The master prompt asks for a session or short-lived token approach that works for the web now and a mobile app later, with HttpOnly cookies, CSRF defence, staff MFA before production, and role and ownership checks. NFR-03 requires password hashing, rate limits and staff MFA.

## Decision

- **Sessions:** opaque random token; only its SHA-256 hash is stored in `sessions`. Sent to browsers as an HttpOnly, Secure, SameSite=Lax cookie. Idle and absolute expiry; revocable; rotated at sign-in and privilege change.
- **Future mobile:** the same session table with the token sent as a bearer header. No JWTs, so revocation is immediate.
- **Passwords:** Argon2id. Recovery and verification tokens are single-use, hashed and short-lived. Responses do not reveal whether an account exists.
- **CSRF:** SameSite cookie, `Origin` allow-list check, and a CSRF token header on every state-changing request.
- **Authorisation:** role guards for staff endpoints plus per-record ownership or company-membership checks in services. Another user's record returns 404.
- **Staff MFA:** TOTP, built in Phase 3, controlled by `STAFF_MFA_REQUIRED`. The API refuses to start in staging or production with the flag off.
- **Rate limits:** on sign-in, registration, recovery and verification.

## Consequences

- Each request does one indexed session lookup; acceptable at pilot scale.
- Role or status changes take effect on the next request.
- Email or SMS one-time-password login is not included; it can be added later without changing the session model.
