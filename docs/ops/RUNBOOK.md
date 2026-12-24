# Operations runbook

What to do when something is wrong. Each case says how to tell, what to do and what to check
afterwards, with the commands, log messages and pages the store really has.

No server exists yet. Where a step was carried out on the production-like stack on the
development machine, it says "tried"; everything else is written from the code and has not
been done.

Shorthand used below:

- `stack` is `node scripts/ops/stack.mjs <settings file> --with deploy/compose.staging.yml`,
  which is `docker compose` for this installation. Run from the repository's folder on the
  server.
- `<db>` and `<api>` are the container names, `hardware-staging-db-1` and
  `hardware-staging-api-1` on a staging server.
- `health` is `node scripts/ops/healthcheck.mjs --base https://<name> --container <db> --database <POSTGRES_DB> --backup-dir <backup folder>`.
- `psql` is `docker exec -it <db> sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'`. Read
  with it. Changing rows by hand goes around the store's rules (audit log, append-only
  tables, order steps): only where this page says so, and write down what was run.

First, always: `health`, then `stack ps`. The line that `health` prints names every problem
it sees, and most of the cases below start from it.

## 1. The site is down

**How to tell.** The probe from outside fails; `health` prints one of:

| It prints | Meaning | Go to |
| --- | --- | --- |
| a connection error or a timeout | the server, the proxy or DNS | below |
| `the certificate …` | the certificate is ending or not trusted | "Certificate" below |
| `the API does not answer (liveness 502)` and `the home page answers 503` | the API process is away; the web server is there | below |
| `not ready: the database does not answer` | the database | section 2 |
| `not ready: migrations are …` | the code and the database do not match | section 9 |

**What to do.**

1. `stack ps`. Every service but `migrate` should be "Up", and `db`, `api` and `web`
   "(healthy)". `migrate` should be "Exited (0)".
2. For a service that is not up: `stack logs --tail 100 <service>`. A process that ends at
   start says why. `Invalid environment configuration:` names a setting that is missing or
   refused: correct the settings file, then `stack up -d --wait`.
3. A service that is up and does not answer: `stack restart <service>`. Restarting `web` or
   `api` loses nothing: sessions, carts and orders are in the database. It does reset the
   rate-limit counters, which live in the API's memory.
4. The whole machine was restarted: Docker starts the services again by itself
   (`restart: unless-stopped`). If it did not, `stack up -d --wait`.
5. Nothing on the server is wrong: check that the name still points at the server and that
   the firewall lets 80 and 443 in.

**Certificate.** Caddy renews by itself a month before the end. If the check says days are
running out, renewal is failing: `stack logs --tail 200 proxy` says why. The usual causes are
port 80 closed, or the name no longer pointing here. After the cause is removed,
`stack restart proxy` makes it try again. The certificates are in the volume `proxy-data`;
do not delete it without need, because the authority limits how many certificates a name may
get in a week.

**What to check.** `health` prints `OK`. `node scripts/ops/smoke.mjs --base https://<name>`
passes. In the logs of `web`, no new `request completed` lines with a status of 500 or more.

Tried: stopping and starting `api` on the local stack. With the API stopped the web server
logs `API request could not be forwarded`, the home page answers 503 with the store's frame,
and `health` prints the third line of the table.

## 2. The database is down

**How to tell.** `health`: `not ready: the database does not answer`. The API logs
`Database check failed` and `Readiness check failed` with `"database":"down"`; the worker logs
`Outbox poll failed`, `Order sweep failed` and `Stock sweep failed` with a growing
`consecutiveFailures`. Every page that needs data answers 503.

**What to do.**

1. `stack ps db` and `stack logs --tail 100 db`.
2. Stopped or unhealthy: `stack up -d --wait db`. PostgreSQL recovers by itself after a
   crash; the log says "database system is ready to accept connections".
3. "No space left on device" in its log: section 7 first. Do not delete anything inside the
   database's volume by hand.
4. It does not start, or it reports damaged data: do not experiment on the only copy. Stop
   it, copy the volume aside if there is room, and restore the newest backup (section 10).
   That loses what was written since the backup; decide it with the owner.

**What to check.** `health` prints `OK`. The API and the worker need no restart: they find
the database again by themselves. `stack logs --since 10m worker` shows no new
`Outbox poll failed`. Orders that were waiting for payment while the database was away lapse
at their time as usual; nothing has to be repaired.

Tried: stopping the database of the local stack for about 20 seconds and starting it again.
The messages above appeared; 15 seconds after the start `health` printed `OK` without any
other service being restarted.

## 3. The worker has stopped

**How to tell.** `health`: `the outbox is not draining: N due, the oldest for M minutes (is
the worker running?)`. For visitors: no confirmation mail after registering, a payment with
the simulator never arrives, orders that were not paid for do not lapse, held stock is not
given back.

**What to do.**

1. `stack ps worker`, `stack logs --tail 100 worker`.
2. Not running: `stack up -d worker`. Running and silent: `stack restart worker`.
3. Running and logging `Outbox event failed and will be retried` for every event: the worker
   is fine and what it calls is not. Read `err` in those lines: mail is section 4.

Nothing is lost while the worker is away. The events wait in the database and are worked off
in order when it returns; every handler is written to be safe to run twice.

**What to check.** `Worker started` in its log; `health` no longer reports the outbox;
in `psql`:

```sql
SELECT state, count(*) FROM outbox_events GROUP BY state;
```

`pending` goes to 0 within a minute or two. `dead` is section 4.

Tried: with the worker of the local stack stopped and one account registered, `health
--outbox-minutes 1` printed the line above after 75 seconds; 12 seconds after the worker was
started it printed `OK`.

## 4. Mail does not arrive, or an event was given up

**How to tell.** A customer says so; or `health`: `N outbox events were given up on (state
"dead")`; or the worker logs `Outbox event failed and will be retried` and, after the last
attempt, `Outbox event moved to dead letter after its final attempt`.

**What to do.**

1. Is the store sending? In `psql`:

   ```sql
   SELECT type, state, attempts, last_error, created_at
   FROM outbox_events WHERE state <> 'done' ORDER BY created_at DESC LIMIT 20;
   ```

   `last_error` is the mail server's own answer: wrong user name or password, sender not
   allowed, connection refused.
2. Wrong setting (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`,
   `MAIL_FROM`): correct the settings file, `stack up -d --wait`. Events still `pending` are
   then sent by themselves.
3. The store sent and the mail did not arrive (state `done`): the mail provider's own log
   says what happened to it. Usual causes: the sender's domain has no SPF or DKIM record, or
   the message is in the spam folder.
4. Events in state `dead` are not tried again, and the store has no command to retry them
   (known issue 4). What that means depends on `type`:
   - an account mail (confirmation, password recovery): the person asks for a new one on the
     site;
   - an order mail: the order itself is right; tell the customer by hand;
   - a refund or a payment message: go to section 5 and check the order on `/admin/orders`
     before anything else.

   A developer can put one event back in the queue. Every handler is safe to run twice, so
   this sends at most what should have been sent. Not tried; write down the id:

   ```sql
   UPDATE outbox_events SET state = 'pending', attempts = 0, next_attempt_at = now()
   WHERE id = '<id>' AND state = 'dead';
   ```

**What to check.** Ask for a password-recovery mail for a real mailbox and see it arrive.
`health` no longer reports the outbox.

## 5. A payment waits for review

**How to tell.** `health`: `N orders have a payment that waits for staff`. On `/admin/orders`
the list "Needs attention" is not empty.

A payment waits when money came in and the store could not use it: the amount was not the
order's, the order was already closed, or it had been paid for already. It also waits when a
paid order was cancelled and the money has not yet gone back. The store never confirms,
reopens or refunds such an order by itself.

**What to do.** This is work for order staff in the back office, not for the server:

1. Open the order from "Needs attention". The page states the reason, the amounts and the
   provider's references. It never shows card or account details; the store has none.
2. Decide with the customer, then refund from the order's page, with a reason. Nobody types
   an amount to refund: the store works it out from what was received.
3. The refund is sent to the provider by the worker and becomes "processed" only when the
   provider says so. If it stays "requested": section 3 (the worker), then section 4 (a
   given-up event).

Never mark an order as paid by hand, in the back office or in the database. An order is paid
only by a message from the provider whose signature was verified.

**What to check.** The order leaves "Needs attention" once all of what was received has been
refunded. The audit log (`/admin/audit`) has the refund with its reason.

Not tried on the stack: the payment tests of the application cover it
(`apps/api/test`, `e2e`).

## 6. Stock does not reconcile

**How to tell.** `health`: `N stock records do not agree with their history`. The worker
logs `Stock records do not agree with their history`, or `The holds of a stock record cannot
be given back: its figures do not cover them`.

It means that for some stock record the movements do not add up to its `on_hand` and
`reserved`, or its active holds do not add up to `reserved`. The store's own code cannot
cause it: every change writes its movement in the same transaction, and the database refuses
changes to the movements. Expect a cause from outside: rows changed by hand, or a restore
that did not complete.

**What to do.**

1. Find which records: the worker's log line lists them, and `/admin/inventory/<id>` shows a
   record with its movements.
2. Do not adjust that record's stock in the back office "to make it right". An adjustment
   changes the figure and writes a movement of the same size: the difference stays.
3. Ask what happened just before: a manual statement in the database, a restore, a
   deployment with a migration. `verify-restore.mjs` against the newest backup says whether
   the difference was there at the time of the backup.
4. Give it to a developer with the record's id and its movements. A correction is a reviewed
   statement, with a note in the audit log of why.
5. Orders go on meanwhile. If the record's available stock is plainly wrong, staff can take
   the size off sale until it is settled.

**What to check.** `health` prints `stock agrees`.

Tried: the same query found a record whose `on_hand` had been changed by hand in a restored
copy ([BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) 3.2).

## 7. The disk is full, or nearly

**How to tell.** `health --disk <path>`: `the disk of <path> has N% free`. Or it has already
happened: PostgreSQL logs "No space left on device" and stops; uploads of pictures fail.

**What to do.** Look first: `df -h`, `docker system df`, and the size of the backup folder.

| What usually fills it | What to do |
| --- | --- |
| Old images, one pair per deployment | `docker image prune` removes images no container uses. Keep the pair before the current one: it is the way back (section 9) |
| Build cache | `docker builder prune` |
| Container logs without a size limit | `compose.staging.yml` sets the limit; check it is in use (`docker inspect --format '{{.HostConfig.LogConfig}}' <api>`) |
| Backups on the server | `backup.mjs --prune-days <n>` removes old ones. Only after checking that the second place has them |
| The database | finished outbox rows and ended sessions are never removed (known issues 4 and 24). Removing them needs a developer. Otherwise: a larger disk |
| Pictures | they only grow. A larger disk, or decision D11 |

Never: `docker system prune --volumes`, `docker volume prune` or `stack down -v` on a server.
The volumes are the database, the pictures and the certificates.

If PostgreSQL has stopped for lack of space: free space outside its volume first, then
`stack up -d --wait db`. It recovers by itself.

**What to check.** `health` with `--disk` for each volume; `stack ps`.

Not tried.

## 8. A secret has leaked, or `APP_SECRET` was replaced

**How to tell.** A settings file was seen by somebody who should not have (a chat, a
screenshot, a backup of the server, a lost laptop). Treat "possibly" as "yes".

**What to do.** Replace every secret in that file, not only the one that was noticed.

*The database password.* `POSTGRES_PASSWORD` in the settings file is only used when the
database is first created; changing the file alone does nothing. In `psql`:
`\password <POSTGRES_USER>`, then put the new one in the settings file, then
`stack up -d --wait`. Not tried.

*The mail password.* Make a new one at the mail provider and withdraw the old one; put it in
the settings file; `stack up -d --wait`.

*`APP_SECRET`.* Put a new random value of at least 43 characters into the settings file
(`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`), then
`stack up -d --wait`. Five keys are derived from it. What a new one ends:

| What | What happens with a new `APP_SECRET` | Who is affected |
| --- | --- | --- |
| Links in mails already sent (confirm an address, set a new password) | stop working | whoever has not used theirs yet asks for a new one on the site |
| Form tokens in pages that are open | the next form sent from an open page is refused once | reload the page |
| **Two-step sign-in of every staff account** | the stored secrets were sealed with the old key and cannot be read. No code from an authenticator app is accepted any more | **every member of staff is locked out of the back office**, see below |
| Messages of the payment simulator on their way | refused for a wrong signature | on staging: pay again with the simulator |
| Hashes of network addresses kept with sessions | new ones no longer match old ones | nobody |
| Sessions | **not ended**: a session is a random token whose hash is stored; it does not depend on `APP_SECRET` | see below |
| Passwords | not affected: they are hashed with their own salt | nobody |

*Staff after a new `APP_SECRET`.* Two-step sign-in is reset by an administrator for another
account, and no administrator can sign in. `create-admin.js` refuses while an administrator
exists. **The store has no built way out of this.** It needs a statement in the database,
written and reviewed by a developer, that clears the two-step sign-in of one administrator
(with a note of who did it and why, since it goes around the audit log); that administrator
then enrols again and resets the others in the back office. Not tried. Until a break-glass
command exists, replacing `APP_SECRET` is an outage of the back office, and it is planned
with a developer present. The storefront, the accounts of customers and their orders go on.

*Sessions after a leak.* If somebody may have had access to the server or the database and
not just to the file, end every session, so that everybody signs in again. The store has no
command for it. A developer's statement, not tried:

```sql
UPDATE sessions SET revoked_at = now(), revoked_reason = 'secret_replaced' WHERE revoked_at IS NULL;
```

(check the column names against `apps/api/prisma/schema.prisma` of the version that runs).

*Then:* put the new settings file into the password manager and remove the old copy. If the
leak was a backup, remember that it also holds personal data and password hashes: that is for
the owner, and possibly a matter to report.

**What to check.** The smoke test passes; a new confirmation mail has a link that works; an
old one is refused; an administrator can sign in with a newly enrolled authenticator.

## 9. A deployment went wrong

**How to tell.** Right after `stack up -d --wait` of a new version: it does not come back
with success, or the smoke test fails, or errors appear in the logs.

**What to do.** Decide which of three it is.

1. **The migration job failed.** `stack logs migrate` shows the statement that failed. The
   API and the worker of the new version did not start; if the old containers were already
   replaced, the site is down. Prisma has marked the migration as failed and will refuse to
   go on until that is settled.
   - If the backup taken before the deployment is minutes old and little was written since:
     go back with code and data ([DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md) section 5).
     It is the one way that is proven.
   - Otherwise a developer looks at what the failed migration left behind (a migration file
     with several statements leaves nothing; one that could not run in a transaction may),
     settles it with `prisma migrate resolve` from the `migrate` image, and deploys a
     corrected version. Not tried.
2. **`not ready: migrations are …`** although the job succeeded: the `app` image and the
   `migrate` image are not of the same version. Compare `APP_IMAGE` and `MIGRATE_IMAGE` in the
   settings file. The API is ready only when every migration it ships with is applied; the
   `checks` of its readiness answer say what it found.
3. **The new code misbehaves.** If its migrations were marked compatible: go back with the
   code only ([DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md) section 4), about half a
   minute. If not: section 5 there, with the loss it describes.

A process that ends at start with `Invalid environment configuration:` is not a bad
deployment but a missing setting: add it and `stack up -d --wait`.

**What to check.** The smoke test with `--expect-version` of the version you meant to end up
on; `health`; `stack ps` shows `migrate` as "Exited (0)".

Tried: both ways back, on the local stack, including across an added migration.

## 10. Restoring from a backup

**When.** The database is damaged or gone, data was destroyed by a mistake, or a deployment
has to be undone with its data.

**What to do.** The steps, the refusals and what each command prints are in
[BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) section 2 and
[DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md) section 5. In short:

1. Say out loud what will be lost: everything since the backup. Get the owner's word.
2. If there is anything left of the present state, back it up first, to another folder.
3. Fetch the backup folder from the second place if the server's copy is gone.
4. `stack stop web worker api`
5. `node scripts/ops/restore.mjs --from <backup folder> --container <db> --database <POSTGRES_DB> --overwrite <POSTGRES_DB> --media-container <api>`
6. `stack up -d --wait`
7. `node scripts/ops/verify-restore.mjs --from <backup folder> --container <db> --database <POSTGRES_DB> --media-container <api>`
8. Smoke test; then tell staff and, where orders were lost, the customers.

On a new server: do [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md) steps 1 to 5 with the **old**
settings file (the old `APP_SECRET` above all), skip the seed, then steps 4 to 8 here.

**The restore refuses.** "The backup is damaged": the files do not match the manifest; take
the copy from the second place, or the backup before. "not empty" or a protected name: it
wants `--overwrite <the same name>`, which is the moment to read the name once more.

**The backup did not run** (`health`: `the newest backup is N hours old`). Run `backup.mjs`
by hand and read what it says: the database container's name changed, the output folder is
full (section 7) or missing. Then see why the scheduler did not start it, or did not say that
it failed.

**What to check.** `verify-restore` ends with "the restored copy agrees with the backup".
`health` prints `OK`. Payments made after the backup: compare the provider's records with
`/admin/orders` and settle each one with the customer.

Tried: steps 4 to 8 on the local stack, six times, the site down for 36 to 58 seconds.
Not tried: a restore on a new machine, and step 3.
