# Deploying a version, and going back

The order in which a new version is put on a server, how a database change is reviewed before
it goes, and the two ways back. Both ways back were carried out on the production-like stack
on the development machine on 22 December 2026 (sections 4 and 5).

Nothing has been deployed to a server. A deployment to a public address needs the owner's
approval first (hard rule of [AGENTS.md](../../AGENTS.md)).

## 1. What a version is

A version is the pair of images `hardware-commerce/app:<v>` and
`hardware-commerce/migrate:<v>`, built from one commit by `scripts/ops/build-images.mjs`.
The settings file names the two:

```
APP_IMAGE=hardware-commerce/app:<v>
MIGRATE_IMAGE=hardware-commerce/migrate:<v>
```

`APP_IMAGE` is the code that runs. `MIGRATE_IMAGE` is the newest set of migrations the
database has been given. **`MIGRATE_IMAGE` follows the database, not the code:** it moves
forward with a deployment and moves back only when the database itself is put back.

## 2. Deploying

Before the day:

1. The commit passed `npm run check` and `npm run test:e2e`, and CI is green, including the
   job that builds the images and brings the stack up.
2. If the version has a migration, it went through the checklist of section 3 and is marked
   either **compatible** (the previous code runs on the changed database) or
   **not compatible**. That mark decides which way back exists.
3. The settings file has every new setting (compare `.env.example` of the two commits). The
   API refuses to start with a setting it cannot accept and says which
   (`Invalid environment configuration:`).
4. Somebody is named who decides to go back, and by when.

On the day, in this order:

| Step | Command | Why in this place |
| --- | --- | --- |
| 1. Note what runs | `node scripts/ops/healthcheck.mjs --base <origin>` and keep the `APP_IMAGE` and `MIGRATE_IMAGE` lines of the settings file | the way back needs the old names |
| 2. Back up | `node scripts/ops/backup.mjs --container <db> --database <name> --out <folder> --media-container <api> --digests` | the only way back from a migration that is not compatible. Take it immediately before, so that little is lost |
| 3. Build or fetch the images | `node scripts/ops/build-images.mjs --env-file <settings file>` | writes the two new names into the settings file |
| 4. Bring it up | `node scripts/ops/stack.mjs <settings file> up -d --wait` | Compose runs `migrate` first. If it fails, `api` and `worker` of the new version never start. What to do then is in [RUNBOOK.md](RUNBOOK.md), section 9 |
| 5. Smoke test | `node scripts/ops/smoke.mjs --base <origin> --expect-version <v>` | proves the new version answers, with its headers and cookies |
| 6. Watch | `node scripts/ops/healthcheck.mjs …` and the logs for 30 minutes: errors of level 50, `Outbox event failed and will be retried`, sign-in, one order with the payment simulator on staging | most bad deployments show in the first minutes |
| 7. Decide | stay, or go back by section 4 or 5 | |

During step 4 the site is down for as long as the three containers take to be replaced:
25 to 35 seconds in the drills. One server cannot do better. Zero downtime needs two copies
of the application behind the proxy, which is not built.

During step 4 the old code still runs while the migration is applied. A migration that the
old code cannot live with (a dropped column it reads) breaks the site for those seconds too.
The checklist is there to see that before the day.

## 3. Reviewing a migration

For every new folder under `apps/api/prisma/migrations`, before it is merged:

**Can the previous code run on the database after it?** That is what "compatible" means.

| The migration | Compatible | How to make it so |
| --- | --- | --- |
| adds a table | yes | |
| adds a column that may be empty or has a default | yes | |
| adds an index, a constraint the data already meets, a value to an enum | yes | check the data on a copy first; a constraint the data breaks fails the migration |
| adds a column that must be filled, without a default | no: the old code's inserts fail | add it with a default, or empty first and required one version later |
| drops or renames a column or table the old code uses | no | two versions: first stop using it, then drop it |
| changes a type, tightens a constraint, changes a trigger the old code depends on | usually no | treat as not compatible unless shown otherwise on a copy |
| rewrites data (an `UPDATE` of existing rows) | the structure may be, the data is not: going back does not undo it | say in the pull request what the rows were |

Then:

- [ ] **It was made by `prisma migrate dev` and reviewed as SQL**, and
      `npm run db:deploy` applies it to an empty database (CI does this).
- [ ] **It was applied to a copy of real data**: restore the newest backup into a scratch
      database (`restore.mjs`), run the `migrate` image against it, and note how long it
      took. An empty database says nothing about duration.
- [ ] **Locks.** A statement that rewrites a big table, or `CREATE INDEX` without
      `CONCURRENTLY`, holds every order back while it runs. The tables that grow are
      `orders`, `order_items`, `stock_movements`, `audit_events`, `outbox_events`,
      `provider_events` and `sessions`. A migration file with several statements is sent
      to PostgreSQL as one piece and runs as one transaction, and `CONCURRENTLY` cannot run
      in one: such an index needs a migration file of its own, written by hand, with that
      one statement. Try it on a copy first.
- [ ] **The append-only tables stay append-only.** `audit_events`, `stock_movements`,
      `order_items`, `order_status_history` and the order's own columns are guarded by
      triggers. A migration that has to switch one off needs an ADR.
- [ ] **Search.** A change to `product_search_refresh` or `search_normalise` comes with the
      matching change to `search-terms.ts` in the same commit, and says whether existing rows
      must be refreshed.
- [ ] **Enums.** A new order step, stock reason or audit action changes the contract, the
      database and the code together; the old code may meet a value it does not know.
- [ ] **The way back is written in the pull request**: "code only" or "restore the backup".
- [ ] **The applied migration is never edited.** The readiness check and Prisma both compare
      what is in the folder with what was applied. A correction is a new migration.

There are no "down" migrations in this project. Prisma does not make them, and a hand-written
one that nobody ran is worse than a backup that was restored in a drill.

## 4. Going back: code only

**When:** the new code misbehaves, and its migrations, if any, were compatible.

**What it does:** the previous `app` image runs against the database as the new version left
it. No data is lost. Rows the new version wrote stay.

1. In the settings file set `APP_IMAGE` back to the previous name. **Leave `MIGRATE_IMAGE`
   alone.**
2. `node scripts/ops/stack.mjs <settings file> up -d --wait`
3. `node scripts/ops/smoke.mjs --base <origin> --expect-version <previous v>`

The previous API still reports "ready" with a newer database: its readiness check asks that
every migration it knows is applied, and is content with more.

### As carried out

On the production-like stack. "Next" is the Phase 8 code with one additive migration made for
the drill (a new table, `ops_drill_marker`); it exists in no branch.

| Step | Result | Time |
| --- | --- | --- |
| Deploy next: both names set to `0.1.0-next`, `up -d --wait` | `migrate` applied the ninth migration; smoke test passed with `--expect-version 0.1.0-next`, "database up, migrations applied" | 27 s |
| Go back: `APP_IMAGE` set to `0.1.0-e8cdfe8`, `MIGRATE_IMAGE` left at next, `up -d --wait` | only `api`, `worker` and `web` were replaced; the database still had 9 migrations and the new table | 25 s |
| Smoke test, `--expect-version 0.1.0-e8cdfe8` | **Passed: 12 checks**; the previous code answered "ready" against the newer database | |
| The previous `migrate` image against the newer database | "8 migrations found … No pending migrations to apply.", exit code 0. It changes nothing and does not complain, which is why `MIGRATE_IMAGE` may be left or set back without harm; it must not be relied on to notice a mismatch | |

What this does not show: that a particular real migration is compatible. That is a property
of each migration, found by the checklist and by trying it.

## 5. Going back: code and data

**When:** the migration was not compatible, or the new version damaged data.

**What it costs:** everything written since the backup is gone: orders, payments, accounts,
stock changes. Money that came in during that time is still at the payment provider, and the
store no longer knows the order. Before doing it, save the evidence: take a second backup of
the damaged state (`backup.mjs` again, another `--out` folder), so that orders and payments of
the lost interval can be found and entered again or refunded by hand from the provider's
records.

1. Stop what writes: `node scripts/ops/stack.mjs <settings file> stop web worker api`
2. Back up the state you are leaving (see above).
3. Restore: `node scripts/ops/restore.mjs --from <backup> --container <db> --database <name> --overwrite <name> --media-container <api>`
4. Set **both** `APP_IMAGE` and `MIGRATE_IMAGE` to the previous names.
5. `node scripts/ops/stack.mjs <settings file> up -d --wait`
6. `node scripts/ops/verify-restore.mjs --from <backup> --container <db> --database <name> --media-container <api>`
   Do this before visitors are let in if the proxy can hold them back; on one server, do it at
   once. A fresh sign-in or a run of the worker changes a row or two, and the check will then
   name those tables. That is the store working, not a fault of the restore; rows missing from
   `orders` or `users` are a fault.
7. Smoke test with `--expect-version <previous v>`.
8. Tell the people affected. Everybody who signed in after the backup is signed out; an order
   placed after it is unknown to the store.

Pictures: the restore puts back every picture of the backup and deletes none. A picture
uploaded after the backup stays in the folder with no row pointing to it and is shown nowhere.

### As carried out

`node scripts/ops/rollback-drill.mjs --settings deploy/production-like.env --out <folder>`
does the whole of it on the local stack and refuses to run against anything else. Run of
22 December 2026:

| Step | Result | Time |
| --- | --- | --- |
| 1. A first account registered and confirmed through the site; a first sample file written to the pictures volume | | |
| 2. Backup with `--digests`, pictures from the volume of the running API | 46 tables, 1 picture | 11.3 s |
| 3. A second account and a second file, after the backup | | |
| 4. Both accounts sign in | 200 and 200 | |
| 5. `stop web worker api` | | 8.1 s |
| 6. Restore with `--overwrite`, pictures into the volume of the stopped API | checksums matched | 22.3 s |
| 7. `up -d --wait` | all healthy | 27.9 s |
| 8. `verify-restore` | passed: rows and contents of 46 tables, migrations, stock, pictures | 10.5 s |
| 9. The first account signs in | **200** | |
| 10. The second account signs in | **401**: it does not exist any more | |
| 11. The first file is there; the second is still there | as stated above: no picture is deleted | |
| 12. Smoke test | passed | |

The site was down for 58 seconds (steps 5 to 7); the whole drill took 103 seconds.

A second run the same day passed as well: backup 5.3 s, stop 2.2 s, restore 10.3 s, start
23.7 s, site down for 36 seconds, the whole drill 73 seconds. In that run the smoke test
signed in as the first account and passed all 13 checks, the session cookie among them
(`__Host-session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure`; signed in and out again).

### Across a migration

Then the same steps by hand, to go back across a change of structure. The database had the
ninth migration of the "next" version (section 4); the backup was the one taken before that
version was deployed.

| Step | Result | Time |
| --- | --- | --- |
| Before | 9 migrations applied, the table `ops_drill_marker` there | |
| `stop web worker api` | | |
| `restore.mjs … --overwrite hardware_prodlike` with the earlier backup | "removed the database that was there (435 tables, indexes and functions)", database restored | 11 s (database 2.9 s) |
| `up -d --wait`, both names the previous version | all healthy; **8 migrations applied, the table `ops_drill_marker` absent** | 22 s |
| `verify-restore` | passed: the restored copy agrees with the backup | 5.7 s |
| Smoke test, `--expect-version 0.1.0-e8cdfe8` | Passed: 12 checks | 3 s |

The site was down for 41 seconds.

What this does not show: the time with real data (see
[BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md), section 6). And the migration of the drill
was a harmless one: the restore drops the database and builds the old one whatever the new
one looked like, but that was shown with one added table, not with a migration that rewrote
data.
