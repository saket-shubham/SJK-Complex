# Monitoring

What to watch, with what, and what to do when it turns red. It is written from what the
application really offers today: two health addresses, structured logs, and its own tables.
It has no metrics endpoint, no dashboard and no alerting of its own.

No monitoring is set up anywhere, because there is no server. The probes and alerts below are
a specification for whoever sets up the staging server. `scripts/ops/healthcheck.mjs` is
built and was run against the production-like stack (section 6).

## 1. The addresses to probe

| Address | Answers | Means | Probe |
| --- | --- | --- | --- |
| `GET /api/v1/health` | 200 `{"status":"ok","version":…,"uptimeSeconds":…}` | the API process is alive. It asks nothing of the database | every 30 s from the container runtime; it restarts a process that hangs |
| `GET /api/v1/health/ready` | 200 `{"status":"ready","checks":{"database":"up","migrations":"applied"}}`, otherwise 503 with the same shape | the API reaches the database within 2 seconds and every migration it ships with is applied | every 60 s **from outside**, through the public name: it then also proves DNS, the certificate, the proxy, the web server and the API |
| `GET /` | 200, HTML | the web server renders, and the catalogue can be read. 503 when the API cannot be reached | every 60 s from outside |
| `GET /robots.txt` | 200 | the web server process is alive. It needs no API | the container health check of `web` |

Both health addresses are public and say nothing but the above (and the time).
The worker has no address: it serves no HTTP. It is watched through its work (the outbox,
section 3) and through its container's state.

Compose already probes `db` (`pg_isready`), `api` (readiness) and `web` (`/robots.txt`) and
restarts a container whose process ends. It does not restart one that is merely unhealthy;
somebody has to look.

## 2. The logs

Every process writes one JSON object per line to standard output: `level` (30 info, 40
warning, 50 error, 60 fatal), `time`, `service` (`api`, `worker` or `web`), `env`, `version`,
`msg`, and for a request `req.id`, `req.method`, `req.path` and `res.statusCode`. The request
id is also the `X-Request-Id` header of every answer, the `requestId` of an API error and the
"Reference" on the web server's own error page, so a customer's report can be matched to a
line.

By rule the logs hold no headers, cookies, query strings or bodies, and identifiers instead
of names and addresses. They may be shipped to a log service on that basis. Keep them for 30
days unless the owner decides otherwise.

With Compose: `node scripts/ops/stack.mjs <settings file> logs --since 1h api worker web`.
On a server the Docker log driver must be given a size limit (`max-size`, `max-file`), or the
logs fill the disk; the staging runbook says so.

The messages worth an alert or a look. Each is the exact `msg`:

| `msg` | `service` | Level | Means |
| --- | --- | --- | --- |
| `Readiness check failed` | api | 40 | the answer to the readiness probe was 503; `checks` says which part |
| `Database check failed` | api | 50 | the database did not answer within 2 s |
| `Request failed with a server error` | api | 50 | a fault in the API: an answer 500, with `requestId` and `code`. Never expected |
| `Unhandled error while serving a request` | web | 50 | a fault in the web server: an answer 500. Never expected |
| `request completed` with `res.statusCode` of 500 or more | web | 50 | a page or a forwarded API call failed |
| `API request could not be forwarded` | web | 40 | the web server cannot reach the API |
| `Outbox poll failed` | worker | 50 | the worker cannot read the outbox, usually because the database is away. `consecutiveFailures` counts |
| `Outbox event failed and will be retried` | worker | 40 | one side effect (a mail, a message to the payment simulator) failed; it is tried again later |
| `Outbox event moved to dead letter after its final attempt` | worker | 50 | given up. **Somebody did not get a mail, or a refund was not sent** |
| `Outbox event moved to dead letter: its final attempt never finished` | worker | 50 | the same, after a worker died in the middle |
| `Outbox handler finished after its lease was taken over; the event may be delivered again` | worker | 40 | a handler was slow; harmless once, a sign of trouble when repeated |
| `Stock records do not agree with their history` | worker | 50 | the stock invariant is broken. See [RUNBOOK.md](RUNBOOK.md), section 6 |
| `The holds of a stock record cannot be given back: its figures do not cover them` | worker | 50 | the same family |
| `Stock sweep failed`, `Order sweep failed` | worker | 50 | the periodic job could not run, usually the database |
| `Stock holds ran out of time and were released`, `Orders were not paid for in time and lapsed` | worker | 30 | normal work. A sudden rise means buyers cannot pay |
| `Invalid environment configuration:` | any, at start | on standard error | a setting is missing or refused; the process ends. The lines after it name the setting, never its value |
| `Worker started`, `API listening`, `Web server listening` | each | 30 | a start. Many in an hour is a process that keeps dying |

Seen in the drills of section 6, word for word as above: `API request could not be forwarded`
and `request completed` with 502 when the API was stopped; `Database check failed`,
`Readiness check failed`, `Order sweep failed` and `Outbox poll failed` when the database was
stopped.

## 3. The alerts

"Page" means somebody is told at once, at any hour, once the store takes real orders. On
staging everything is "look in working hours". Who that somebody is, the owner decides
([STAGING_RUNBOOK.md](STAGING_RUNBOOK.md), prerequisites); until then the answer is "nobody",
and this table is a plan.

| Alert | Condition | How it is measured | Urgency | What to do |
| --- | --- | --- | --- | --- |
| Site not ready | the readiness probe from outside fails 3 times in a row (3 minutes) | external probe, or `healthcheck.mjs` | page | [RUNBOOK.md](RUNBOOK.md) 1, then 2 |
| Errors | more than 1 in 100 requests answered 500 or more over 5 minutes, or more than 5 `Request failed with a server error` or `Unhandled error while serving a request` in 5 minutes | from the logs: `request completed` lines of `web` by `res.statusCode` | page | RUNBOOK 1; if it began with a deployment, RUNBOOK 9 |
| Outbox not draining | an event is due for more than 10 minutes | `healthcheck.mjs --container … ` (the outbox check) | page: mails and refunds are not going out | RUNBOOK 3 |
| Outbox gave up | any event in state `dead`, or either "moved to dead letter" message | the same check, and the logs | same day | RUNBOOK 4 |
| Payment waits for review | any order on the order desk's "Needs attention" list | the payments check; the list is on `/admin/orders` | same day: a customer's money is held | RUNBOOK 5 |
| Stock does not reconcile | any stock record whose movements do not add up to its figures | the stock check; the worker logs `Stock records do not agree with their history` | same day; stop adjusting that record | RUNBOOK 6 |
| Disk of the database | less than 15% free on the volume of `db` | `healthcheck.mjs --disk <path>` on the server, or the provider's metric | page below 5%: PostgreSQL stops when the disk is full | RUNBOOK 7 |
| Disk of the pictures | less than 15% free on the volume behind `MEDIA_DIR` | the same | same day | RUNBOOK 7 |
| Certificate | fewer than 14 days left | `healthcheck.mjs` (the certificate check) | same day. Caddy renews 30 days before the end, so this means renewal is failing | RUNBOOK 1, "certificate" |
| Backup too old | the newest finished backup is older than 26 hours | `healthcheck.mjs --backup-dir <folder>` | same day | RUNBOOK 10, "the backup did not run" |
| Process keeps restarting | more than 3 starts of one service in an hour | the start messages, or the runtime's restart count | same day | the lines before each start say why |
| Sign-in under attack | a sharp rise of answers 429 on `/api/v1/auth/…` | from the logs, by `req.path` and `res.statusCode` | look | the limit is doing its work; see known issue 2 before adding a second API process |

Two things the store cannot tell by itself and a person must check from time to time: that
mail really arrives in an inbox (send the "forgot password" mail to a real address after each
deployment), and that the second place for backups still receives them.

## 4. The health check command

`scripts/ops/healthcheck.mjs` puts the checks above into one command for a scheduler. It
prints one line, `OK …` or `PROBLEM …` with every problem named, and ends with exit code 0 or
1. With `--json` a second line gives each check by name.

On the server, every 5 minutes:

```
node scripts/ops/healthcheck.mjs --base https://<the name> --container <db container> --database <name> --backup-dir <backup folder> --disk <path of the database volume> --disk <path of the pictures volume>
```

From another machine, every minute, the part that needs no access to the server:

```
node scripts/ops/healthcheck.mjs --base https://<the name>
```

| Check | Needs | Problem when |
| --- | --- | --- |
| `live` | `--base` | `/api/v1/health` is not 200 `ok`; with `--expect-version`, another version answers |
| `ready` | `--base` | `/api/v1/health/ready` is not 200 `ready`; says whether the database or the migrations |
| `home` | `--base` | `/` is not 200 |
| `certificate` | an `https` base | fewer than `--cert-days` (14) days are left |
| `outbox` | `--container` and `--database`, or `DATABASE_URL` | an event is in state `dead`, or one has been due for more than `--outbox-minutes` (10) |
| `payments` | the same | an order has a payment that waits for staff |
| `stock` | the same | a stock record does not agree with its history (the same query as `StockService.reconcile`) |
| `backup` | `--backup-dir` | no finished backup, or the newest is older than `--backup-hours` (26) |
| `disk` | `--disk <path>`, may be repeated | less than `--disk-free-percent` (15) free |

`--skip <check>` leaves one out. The database checks read only; they run `psql` inside the
database container, or connect with the address in `DATABASE_URL` when no container is named.

The command tells; it does not alert. Something must run it and send its line somewhere when
the exit code is 1: a cron job that mails, or a monitoring service that runs a command. Which
one is part of choosing the server.

It does not replace a probe from outside the server: when the server is gone, a check that
runs on it says nothing at all. The monitor must treat silence as a problem.

## 5. What the application does not offer

So that nobody looks for it:

- **No metrics** (request counts, durations, queue length as numbers over time). The error
  rate has to be counted from the logs. A `/metrics` endpoint would be an application change.
- **No health address for the worker.** A worker that is alive and stuck shows only as an
  outbox that does not drain.
- **No count of failed sign-ins or of rate-limit refusals**, except as log lines.
- **No alert when the outbox and session tables grow.** Done events and ended sessions are
  never cleaned up (known issues 4 and 24); the tables grow slowly for ever. Watch the size of
  the database.
- **No mail-delivery feedback.** The store knows that the mail server accepted a message, not
  that it arrived.
- **No error tracker** (grouping of faults, notification on a new one).

## 6. What was run

On the production-like stack, 22 December 2026, images `0.1.0-e8cdfe8`:

| Case | The line it printed | Exit |
| --- | --- | --- |
| Everything running | `OK https://localhost:8443: version 0.1.0-e8cdfe8, ready, home page in 113 ms, outbox 0 due, no payment waits, stock agrees, backup 0 h old, C:/ 28% free` | 0 |
| The certificate of the local stack | `PROBLEM …: the certificate ends in 0 days (2026-12-23)` | 1 |
| Another version expected | `PROBLEM …: version 0.1.0-e8cdfe8 is answering, not 0.1.0-next` | 1 |
| Worker stopped, one account registered, 75 s later, `--outbox-minutes 1` | `PROBLEM …: the outbox is not draining: 1 due, the oldest for 1 minutes (is the worker running?)` | 1 |
| Worker started again, 12 s later | `OK …` | 0 |
| API stopped | `PROBLEM …: the API does not answer (liveness 502); not ready (readiness answered 502); the home page answers 503` | 1 |
| Database stopped | `PROBLEM …: not ready: the database does not answer; the home page answers 503; the database checks could not start: …` | 1 |
| Database started again, 15 s later | `OK …`: the API and the worker found the database again by themselves | 0 |

The certificate case is real and expected on the local stack: Caddy's own authority gives
certificates that last 12 hours and renews them itself. Run the check there with
`--skip certificate`. On a server with a public certificate (90 days) the check stands.

Not run: the payments check and the stock check with something to find (on this stack no
order was placed; the same stock query did find a tampered record in the restore drill,
[BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) 3.2), the backup-age check with an old backup,
the disk check below its limit, and the direct connection through `DATABASE_URL`.
