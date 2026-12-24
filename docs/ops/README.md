# Operations

How the store is built into images, run, watched, backed up, restored, deployed and rolled
back.

**The store is not deployed anywhere.** There is no server, no domain, no registry and no
provider account. What exists is the groundwork: scripts and documents, and a record of what
was actually carried out on the development machine on 22 and 23 December 2026. A deployment to an
address the public can reach needs the owner's approval first.

## The documents

| Document | What it is |
| --- | --- |
| [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) | what a backup holds, the three commands, the drill and its numbers, the schedule for "RPO 24 hours", where backups are kept, what the numbers say about "RTO 8 hours" |
| [PRODUCTION_LIKE_RUN.md](PRODUCTION_LIKE_RUN.md) | the images, the stack behind HTTPS on this machine, how to run it again, what the smoke test found |
| [DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md) | the order of a deployment, the checklist for a migration, the two ways back and the drills that proved them |
| [MONITORING.md](MONITORING.md) | the addresses to probe, the log messages that matter, the alerts and who acts on them, the health check command |
| [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md) | from an empty server to a running staging store, with what the owner must decide or supply before each step |
| [RUNBOOK.md](RUNBOOK.md) | ten things that go wrong: how to tell, what to do, what to check |

## The files

| File | What it is |
| --- | --- |
| `deploy/Dockerfile` | two images from one build: `app` (API, worker, web server) and `migrate` (applies the migrations) |
| `deploy/compose.production-like.yml` | the stack: database, migration job, API, worker, web server, HTTPS proxy; a mail catcher and a seed job on request |
| `deploy/compose.staging.yml` | what a server adds: its own project name, port 80, a limit on container logs. Checked with `docker compose config` only |
| `deploy/Caddyfile` | the proxy: HTTPS in front of the web server, with its own certificate locally or a public one for a real name |
| `deploy/production-like.env.example` | the settings of the stack, with example values that the stack refuses to start with |
| `.dockerignore` | keeps `.env` files, tests, documents and build output out of the images |
| `scripts/ops/make-env.mjs` | writes a settings file from the example, with a new random `APP_SECRET` and database password |
| `scripts/ops/build-images.mjs` | builds the two images and names them by version and commit |
| `scripts/ops/stack.mjs` | `docker compose` for the stack, with the settings file given once; refuses example values and `APP_ENV=production` |
| `scripts/ops/smoke.mjs` | 13 checks that a deployment came up whole |
| `scripts/ops/healthcheck.mjs` | one line, `OK` or `PROBLEM`, for a scheduler |
| `scripts/ops/backup.mjs`, `restore.mjs`, `verify-restore.mjs` | backup, restore and the proof that the restore is complete |
| `scripts/ops/rollback-drill.mjs` | the data rollback from start to finish, on the local stack only |
| `scripts/ops/lib/` | what the scripts share |

The scripts need Node 26.14 and Docker, and nothing from `node_modules`. Each prints its
usage when called with a wrong argument.

## Proven on this machine, or only written down

"Proven" means: carried out on the development machine (Windows 11, Docker Desktop) on
22 December 2026, with the result recorded in the document named. It never means "on a
server". The production-like run, the rollback drill of code and data, the health check and
the backup, restore and verification were carried out again on 23 December 2026 on the built
store of Phases 9 to 11 (12 migrations, 58 tables), and passed:
[PRODUCTION_LIKE_RUN.md](PRODUCTION_LIKE_RUN.md) section 4.3.

| | Proven here | Only written down |
| --- | --- | --- |
| **Backup** | a consistent backup of the development database and of a pictures folder or volume, with a manifest; 1.9 s for 12 MB, 20.7 s for 186 MB | a schedule; a copy to a second place; encryption; pruning on a server |
| **Restore** | into a new database and over an existing one; the refusals (not empty, protected name, damaged backup); verification that fails when a row, a stock figure or a picture differs | on a new machine; with real data and real pictures; with the tools outside Docker (`pg_dump` on the `PATH`) |
| **RPO 24 h** | that a backup can be taken while the store runs | that one is taken every day; anything shorter than 24 hours (point-in-time recovery) |
| **RTO 8 h** | restore and verification in seconds on sample data; the site down for 36 to 58 s in the drills | everything around the restore: noticing, a new server, fetching the backup, DNS, the certificate; restore time with real data |
| **Images** | built from the last commit and from the working folder; non-root, read-only file system, no capabilities | a registry; a scan for known vulnerabilities; a pinned base image digest in use |
| **Stack** | up from empty volumes in about 30 s; the migration job first; HTTPS with Caddy's own certificate; smoke test 12 of 12, 13 of 13 with a sign-in | a public certificate; ports 80 and 443; `compose.staging.yml` beyond a syntax check; load |
| **Rollback, code only** | the previous image against a database with one more, additive migration: ready, smoke test passed, 25 s | with a real migration of the project |
| **Rollback, code and data** | six times (three on 22 December for [DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md), three in the runs of [PRODUCTION_LIKE_RUN.md](PRODUCTION_LIKE_RUN.md)), once across the added migration: the record made before the backup is there, the one made after is gone | with real data; across a migration that rewrote data |
| **Monitoring** | `healthcheck.mjs` with everything running and with the worker, the API and the database stopped in turn; the log messages it relies on, seen | every alert: nothing runs the check, and nobody is told |
| **First administrator** | `create-admin.js` in the image, and its refusal the second time | enrolling in two-step sign-in in the containers |
| **CI** | nothing: the job is written and was not run, because nothing was pushed | the job `images` of `.github/workflows/ci.yml` |
| **Mail** | to the catcher inside the stack (the drill's confirmation links) | a real mail provider (decision D10) |
| **Staging** | nothing | all of [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md) |

## What stands between this and a staging server

In the order they block:

1. The owner's approval, a server and who pays for it, a test domain, and who is told when it
   fails ([STAGING_RUNBOOK.md](STAGING_RUNBOOK.md) section 0).
2. A mail provider (decision D10). Without one nobody can confirm an account.
3. A second place for backups.
4. One run of the staging runbook with a stopwatch, and a restore on the server.

And what the application itself lacks for operations, none of it built:

- a way to let staff back in after `APP_SECRET` had to be replaced ([RUNBOOK.md](RUNBOOK.md)
  section 8);
- a way to end every session, and to retry a given-up outbox event, without a statement in
  the database;
- clean-up of finished outbox rows and ended sessions (known issues 4 and 24);
- metrics, and a health address for the worker ([MONITORING.md](MONITORING.md) section 5);
- pictures anywhere but on the API's own disk (known issue 26, decision D11).

## Two choices worth knowing

- **`stack.mjs` refuses `APP_ENV=production`, and has no flag to make it go on.** A
  production deployment needs the owner's approval, a real payment adapter and a review of
  this folder. When that day comes, the refusal is removed on purpose, in a commit that says
  who approved it.
- **Nothing here pushes, publishes or uploads.** Images stay in the local Docker; backups go
  where `--out` says, which must be outside the repository; the CI job builds and throws
  away.
