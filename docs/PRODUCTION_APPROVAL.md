# Production approval

The separate, explicit gate before any public launch or any real payment. For the business owner.

**Nothing has been approved. No production deployment, no live payment and no public launch has been made.** Finishing a build phase, passing a test or accepting the pilot does not approve any of them. Only a filled-in sign-off at the end of this document does, and only for what it names.

This document is not legal or tax advice and claims compliance with no law or standard. Advice from qualified advisers (legal, tax, and whoever else the owner needs) is the owner's to obtain.

Status of the build: [PROJECT_STATUS.md](PROJECT_STATUS.md).

## 1. What is switched off until then

| What | Setting | Until approval | What enforces it |
|---|---|---|---|
| Real payments | `PAYMENT_PROVIDER` (`simulator` or `none`) | Only a simulator exists. No real provider is connected | Production refuses `simulator`. With `none` nothing can be paid for |
| Real carrier | `CARRIER_PROVIDER` (`manual` or `simulator`) | Staff type the carrier and reference; no carrier is contacted | Production refuses `simulator`. No real carrier is built |
| Search engines | `SEARCH_INDEXING` (default off) | Every page asks not to be indexed | Refused unless `APP_ENV=production` |
| Demo accounts | `DEMO_USER_PASSWORD` | Local and test only | Refused in staging and production |
| Sample catalogue, stock, PIN codes, delivery charges, suppliers | Seeding | Local and test only; all marked "Demo" | A real database starts with no sample goods and delivers nowhere |
| Staff two-step sign-in | `STAFF_MFA_REQUIRED` | Off on a developer's machine | Must be on in staging and production |
| The local stack script | `scripts/ops/stack.mjs` | Refuses `APP_ENV=production` | Removing the refusal is a recorded change that names who approved it |

## 2. What must be decided, and by whom

"Owner" is the business owner. "Adviser" means a qualified person the owner chooses.

| What | Who | Decision ids |
|---|---|---|
| The operating entity: legal name, who is responsible, who holds the accounts | Owner, with adviser | D12 |
| Name, domain | Owner | D1 |
| Payment provider and its merchant account; a real adapter is then built and tested in the provider's test mode first | Owner | D5 |
| Tax treatment, HSN codes, invoice fields. Today the store charges and shows no tax and issues no tax invoice | Owner, with a tax adviser | D6 |
| Terms of sale, quotation terms, privacy policy, returns policy. All are drafts today | Owner, with a legal adviser | D8, D26, D30 |
| Product scope: what is sold, restricted and dangerous goods, real brands, products, prices, pictures and the right to use them | Owner | D3, D19, D20 |
| Serviceable PIN codes and delivery charges; where stock is held | Owner | D2, D4, D7 |
| Carrier, and how dispatch is recorded | Owner | none (ADR [0023](adr/0023-back-office-and-dispatch-as-built.md)) |
| Mail provider and sender address. Without it nobody can confirm an account | Owner | D10 |
| Hosting, storage for pictures, and where the data lies | Owner | D11 |
| Support contact and hours. The contact page has none | Owner | D15 |
| Data retention: orders, addresses, support notes, audit log, account closure | Owner, with a legal adviser | D36 for support notes; none for the rest (known issues 23 and 53, ADR 0023) |
| When search engines may index the site | Owner | D14 |
| Who is told when the site fails, and who answers | Owner | none ([ops/MONITORING.md](ops/MONITORING.md)) |

### Open decisions, D1 to D42

Each was built at a default where one was needed. Full text: [PROJECT_PLAN.md](PROJECT_PLAN.md) and [PROJECT_STATUS.md](PROJECT_STATUS.md); D30 and D31: [ADR 0022](adr/0022-business-purchasing-and-quotations-as-built.md).

| Id | Question | Default in the build |
|---|---|---|
| D1 | Brand name and domain | Name chosen by the owner: "KP", short for "Krishna Ply", shown as "KP (demo)". The logo and the domain are open |
| D2 | Launch city and PIN codes | Sample Bengaluru codes locally; none elsewhere |
| D3 | Real catalogue and its owner | Demo catalogue |
| D4 | Stock held locally or by suppliers | One demo warehouse |
| D5 | Payment provider | Simulator only |
| D6 | GST, HSN codes, invoice fields | No tax; "not a tax invoice" |
| D7 | Delivery charges and service levels | Sample charges locally; no delivery time |
| D8 | Returns policy and window | 7 days; goods' value without delivery |
| D9 | Refund approval: one person or two | One, with a reason, audited |
| D10 | Email and SMS provider | Local mail catcher; no SMS |
| D11 | Hosting and object storage | Docker Compose; pictures on disk |
| D12 | Legal entity and account holders | None assumed |
| D13 | Keep the original .docx files in the repository | Text copies only (not needed for launch) |
| D14 | When search engines may index | Hidden |
| D15 | Support contact and hours | None shown |
| D16 | What staff check before verifying a business | Checked outside the system, note recorded |
| D17 | First administrator and staff roles | Demo accounts locally |
| D18 | Second person to approve a product | No |
| D19 | Which pictures, and who confirms the right | Each upload states source and right; approval needed. The pictures on the development computer are stand-ins from other sites, without permission. Staging and production refuse them: the owner's own photographs must be added before the store is opened (ADR 0028) |
| D20 | Real brands, products, prices | Demo only |
| D21 | Search synonyms and spelling tolerance | Written for the sample catalogue |
| D22 | Which filters; price used in lists | Filterable specifications; first size's price |
| D23 | Who approves suppliers | Administrators |
| D24 | Order a size with no stock record | No |
| D25 | Payment window, cart life, one waiting order | 15 minutes, 30 days, one |
| D26 | Terms and returns policy a buyer accepts | Draft pages |
| D27 | Until when a paid order can be cancelled | Buyer until packing; staff until sent; full refund |
| D28 | A payment that could not be used | Staff refund it; nothing automatic or reminded |
| D29 | When stock leaves the count; returns restocked | At dispatch; by a person |
| D30 | Terms of a quotation | Draft, version `draft-1` |
| D31 | Who writes quotations | Sales staff and administrators |
| D32 | Who may ask for a quotation | Any signed-in customer |
| D33 | Buying privately as a member of a verified business | Not possible: a member always buys for the business |
| D34 | What follows an acceptance that waits for staff ("assisted review") | Staff record that they followed up; nothing further in the system |
| D35 | Who may keep purchase lists | Every signed-in account |
| D36 | How long support notes are kept | No period set |
| D37 | The agreed test load | Proposed: 25 visitors at once for two minutes |
| D38 | How large the catalogue will become | Not stated; decides whether performance findings P1 to P3 come before launch |
| D39 | Recovery targets (RPO 24 hours, RTO 8 hours) | Proposed and unproven |
| D40 | Review of ADRs 0022 to 0025 | Awaiting the owner |
| D41 | This approval gate | Nothing in it is approved |
| D42 | User acceptance | Not performed ([ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md)) |

D32 to D42 are worded in full in [PROJECT_STATUS.md](PROJECT_STATUS.md), under "Decisions needed from the owner".

## 3. Technical preconditions

### From the operations documents

See [ops/README.md](ops/README.md). What is proven there was proven on one development machine, never on a server.

- [ ] The staging runbook run once from an empty server, timed ([ops/STAGING_RUNBOOK.md](ops/STAGING_RUNBOOK.md)).
- [ ] A real mail provider, seen delivering to an inbox.
- [ ] Daily backups to a second place, encrypted, and a restore on a server ([ops/BACKUP_AND_RESTORE.md](ops/BACKUP_AND_RESTORE.md)). None is scheduled today.
- [ ] Monitoring that runs and tells somebody. Today nothing runs the checks.
- [ ] A public certificate, and a base image pinned and scanned.
- [ ] A way to let staff back in after `APP_SECRET` is replaced; a way to end every session and retry a given-up event; clean-up of finished outbox rows and ended sessions; a health address for the worker. None is built.
- [ ] The CI workflow run on the current code, including the image job.

### Security review findings

From [qa/SECURITY_REVIEW.md](qa/SECURITY_REVIEW.md), measured on the Phase 8 build. That review is the builder's own tooling, not an independent audit. Its probe was run again on the build of Phases 9 to 11 on 23 December 2026: 41 checks passed, none failed, 1 could not be made. The probe's check that one account cannot reach another's records covers addresses, cart lines, orders and returns; it does not cover quotations, the wish list or purchase lists, which were checked by reading the code and by the tests of their phases. The code of Phases 9 to 11 was read by three reviewers (its section 17): nothing critical or high, one medium finding that is fixed, and three low points that are open as known issues 97, 108 and 109 of [PROJECT_STATUS.md](PROJECT_STATUS.md). Of the findings below only F1 was fixed; the others stand.

| Id | Level | Finding |
|---|---|---|
| F1 | low | A cell beginning with a minus sign was not disarmed in the rejected-rows file. **Fixed:** `csv.ts` of the catalogue disarms it, and the probe's check passed on 23 December 2026 |
| F2 | low | Passwords can be guessed through the account's own password and two-step routes at the general limit |
| F3 | low | "Forgot password" answers slightly faster for an unknown address |
| F4 | low, not reproduced | A refused mail may put the recipient's address into a log and the outbox |
| F5 | low | `npm audit` reports a `mysql2` advisory brought in by the Prisma command-line tool |
| F6 | low | Anyone who knows an address can lock its sign-in for 15 minutes at a time |
| F7 | low | A name typed at registration is mailed to an unconfirmed address |
| F8 | note | Changing `APP_SECRET` makes stored authenticator keys unreadable |
| F9 | note | Request limits hold only if the API is reachable through the web server alone |
| F10 | note | Request counters are in one process |
| F11 | note | A new sign-in does not end the browser's earlier session |
| F12 | note | Pictures are stored with their hidden data |
| F13 | note | A removed public picture may be cached for a day |
| F14 | note | Built files have no Content-Security-Policy of their own |
| F15 | note | The simulator's page opens by its reference, which is in request logs |
| F16 | note | The health answer states version and uptime |
| F17 | note | A database driver deprecation warning |
| F18 | note | The session answer says `authenticated: true` while the two-step code is owed |
| F19 | note | Readiness depends on the migrations folder on disk |

- [ ] A security review by someone other than the builder.

### Performance findings

From [qa/PERFORMANCE_BASELINE.md](qa/PERFORMANCE_BASELINE.md). The stated load was held with 40 sample products and not with 10,000 in one category.

| Id | Level | Finding |
|---|---|---|
| P1 | high at 10,000 products | Filtered and ordered lists and search read up to 5,000 products into the API on each request |
| P2 | medium | The cap of 5,000 cuts long lists short without saying so |
| P3 | medium | A misspelt search rebuilds the whole vocabulary |
| P4 | note | One API process: a slow request delays the others |

Page weight: [PERFORMANCE.md](PERFORMANCE.md).

### Before any real payment

- [ ] A real payment adapter, approved, built and tested in the provider's test mode.
- [ ] A daily check of the provider's report against the store's payments and refunds. It does not exist (finding F14 of the [marketplace and mobile review](FUTURE_MARKETPLACE_AND_MOBILE.md), which is not the security finding F14).
- [ ] A way to ask again for a refused refund of a return. It does not exist.
- [ ] Someone who is told when a payment waits for review. Nobody is.
- [ ] Shared request limits before real traffic (finding F12 of the same review).

### Acceptance

- [ ] [ACCEPTANCE_CHECKLIST.md](ACCEPTANCE_CHECKLIST.md) performed and signed. It has not been performed.

## 4. Not part of this approval

The marketplace and mobile apps were only reviewed. Nothing of either is built or enabled.

## 5. Sign-off

Left empty on purpose. A row approves only what it names.

| What is approved | Name and role | Date | Conditions | Signature |
|---|---|---|---|---|
| A staging store on the internet | | | | |
| Product scope and catalogue | | | | |
| Policies and terms | | | | |
| Tax and invoicing | | | | |
| Payment provider, test mode | | | | |
| Live payments | | | | |
| Production deployment | | | | |
| Public launch | | | | |
| Search engine indexing | | | | |
