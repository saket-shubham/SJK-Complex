# 0025. The launch stays single-merchant; a marketplace or an app is a separate project

Date: 22 December 2026. Status: Proposed; owner review pending. Checks and confirms [0010](0010-marketplace-boundaries.md). Reviews [0004](0004-authentication-sessions.md) and [0016](0016-authentication-as-built.md) for use by an app, without changing them. This record changes no code.

## Context

[0010](0010-marketplace-boundaries.md) promised a store with one merchant whose data would allow independent sellers later, and a review of that promise in Phase 14. The owner also asked whether the API could serve a mobile app. The review is [FUTURE_MARKETPLACE_AND_MOBILE.md](../FUTURE_MARKETPLACE_AND_MOBILE.md), with every route in [MOBILE_API_INVENTORY.md](../MOBILE_API_INVENTORY.md).

It was done by reading the code. Phases 9 to 11 were being finished at the time, and part of them was reviewed from their contracts.

## Decision

1. **The launch stays single-merchant.** The barriers of 0010 stay: the database refuses another seller and the `seller` role, and there is no seller route, page, commission, ledger or payout. No hidden or unfinished version of these is added.
2. **A marketplace is a separate project.** It begins with the approvals in section 3 of the review: tax, payment and escrow rules, seller checks, consumer and data protection, contracts, the payment provider and daily operations. Until they are given in writing, no stage that serves other sellers is built or switched on.
3. **A mobile app is a separate project as well.** It begins with the store accounts, the privacy texts and the provider's rules for apps, and with the API changes of stage M1. It does not depend on a marketplace.
4. **If either begins, the plans of the review are the starting point**, not a commitment. Each project records its own decisions.

## What the check of 0010 found

| Promise of 0010 | Found |
|---|---|
| One seeded platform seller | Kept, and enforced by two constraints |
| `seller_id` on offers, order lines and shipments | Kept. Quotation lines have it too |
| Product, size and offer separate; price and stock on the offer | Kept |
| Suppliers are never sellers | Kept, and tested |
| No seller registration, sign-in, console or route | Kept, and tested on the website |
| One visible offer for each size | Kept |
| Independent sellers refused, `seller` role not assignable | Kept, by the database and the contract |
| "The later marketplace work is additive" | **Partly.** Stock is held by product code, not by offer. An order has one shipment, one delivery choice and one state. These must be changed. No existing order has to be rewritten |

For an app: the business rules are in the API and the kind of session fits. Sign-in with a token, the way back from paying, closing an account and rules for changing the API are missing.

## Consequences

- Nothing changes for buyers or staff.
- The review lists 18 findings. None lets a buyer see another's data or makes a wrong charge with one seller. Four are worth doing without either project: checking payments against the provider's report before live payments (F14), rate limits before real traffic (F12), closing an account (F11), and choosing an offer by one rule in the cart and in the stock hold (F1, with F2 and F5).
- Later phases keep to these rules, so that the way stays open:
  - new records that belong to a seller carry `seller_id`;
  - code that already knows an offer passes the offer, not the product code;
  - in `/api/v1`, fields are only added.
- If both projects are wanted, the shape of an order with several sellers is agreed before the first app is released. Installed apps cannot be changed afterwards.
