# Backup and restore

What is backed up, how, how often, where it is kept, how it is put back, and what was measured
when all of that was done on the development machine on 22 December 2026.

Nothing here has run on a server. The store is not deployed anywhere. The schedule and the
storage in sections 4 to 6 are what a server must be given; they are written down, not set up.

## 1. What a backup is

The store keeps its state in two places, and a backup holds both:

| State | Where it lives | In the backup |
| --- | --- | --- |
| Everything else: accounts, catalogue, stock, orders, payments, audit log, outbox | PostgreSQL | `database.dump` (`pg_dump`, custom format, compressed) |
| Product pictures | the folder `MEDIA_DIR` on the API's disk (known issue 26) | `media.tar.gz` |

A backup is one folder, `<database>-<UTC time>`, for example `hardware_dev-20261222T161413Z`:

- `database.dump`
- `media.tar.gz`, unless `--no-media` was given
- `manifest.json`: when it was made, from what, with which version of the tools, the size and
  SHA-256 of the two files, and what the database held at that moment: the number of rows in
  every table, the list of applied migrations, the totals of the stock records and whether they
  agree with their history. With `--digests` it also holds a SHA-256 of the contents of every
  table.

The dump and the counts are read from the same database snapshot (`pg_export_snapshot`), so the
manifest describes exactly what is in the dump although the store keeps running. The folder is
written as `….partial` and renamed when it is complete; a backup that was interrupted is never
taken for a finished one.

Not in a backup, on purpose: the settings file with `APP_SECRET` and the passwords (section 5),
the certificates (the proxy asks for new ones), and logs.

## 2. The three commands

They are Node scripts with no dependency (`scripts/ops`). They need Node 26.14 and either
Docker (the usual way: the PostgreSQL tools inside the database container are used, so their
version always matches the server) or `pg_dump`, `pg_restore` and `psql` on the `PATH`.

Back up:

```
node scripts/ops/backup.mjs --container <db container> --database <name> --out <folder outside the repository> --media-container <api container> [--digests] [--prune-days <n>]
```

Restore, into a database that does not exist or is empty:

```
node scripts/ops/restore.mjs --from <backup folder> --container <db container> --database <name> --media-container <api container>
```

Check what was restored against the manifest:

```
node scripts/ops/verify-restore.mjs --from <backup folder> --container <db container> --database <name> --media-container <api container>
```

Pictures are named in exactly one way in each command: `--media-dir <folder>`, or
`--media-container <container>` (the folder is that container's `MEDIA_DIR`; the container may
be stopped), or `--no-media`. Without `--container` the scripts read the address of the
database from `DATABASE_URL` in the environment (`--url-env OTHER_NAME` for another variable).
A password is never given on a command line and is never printed: in container mode none is
needed, and otherwise it travels in the environment of the child process.

What `restore.mjs` refuses:

- a backup whose files do not have the size and SHA-256 that the manifest states. This is
  checked first, before anything is touched;
- a database that is not empty;
- `hardware_dev`, `hardware_test`, any name with `prod`, `production`, `live`, `staging`,
  `stage`, `main` or `primary` in it, and the database that the environment's own address
  names, unless `--overwrite <the same name again>` is given. With that flag the database is
  dropped and made again. `postgres`, `template0` and `template1` are refused always;
- a folder of pictures that is not empty, unless `--overwrite` is given. Even then no picture
  is deleted: files from the backup are written over files of the same name, and files that
  are only in the folder stay. A picture without a row in the database is shown nowhere;
- a `pg_restore` older than the `pg_dump` that wrote the backup.

The restore runs in one transaction with `--exit-on-error`: it either completes or leaves the
database empty. It restores without owners and privileges, so the tables belong to the role
that restores, which must be the role the store connects as.

`verify-restore.mjs` ends with exit code 0 only when every check passes: rows per table,
contents per table (when the backup has digests), migrations, stock totals and the stock
invariant, and the pictures by name, size and SHA-256. With `--source-container` and
`--source-database` it also compares with the database the backup was taken from, which only
makes sense while that database has not changed.

## 3. What was done and measured

On the development machine (Windows 11, Docker Desktop, PostgreSQL 18.7 in containers), on
22 December 2026. The numbers are in the logs of the session; the commands are in section 7.

### 3.1 The development database, restored into a new database

| Step | Result | Time |
| --- | --- | --- |
| Backup of `hardware_dev` (12 MB on disk; 46 tables, 756 rows, 8 migrations; 73 stock records, 83 movements, 0 that disagree), with `--digests` | `database.dump` 212.7 kB; no pictures (none was ever uploaded) | 1.9 s |
| Restore into `hardware_ops_restore_test` in the test server | checksums matched; database restored | 3.7 s (database 2.5 s) |
| Verify against the manifest and against `hardware_dev` | all checks passed: 46 tables, 756 rows, contents of 46 tables, 8 migrations, stock, pictures | 11.1 s |

Again on 23 December 2026, on the development database with the migrations of Phases 9 to 11
(58 tables, 760 rows, 12 migrations; 73 stock records, 83 movements, 0 that disagree) and
three test files of 50 kB as pictures: backup with `--digests` 4.9 s (`database.dump`
280.9 kB, `media.tar.gz` 146.9 kB), restore into a new database on the test server 8.6 s,
verification against the manifest and against `hardware_dev` 17.6 s, every check passed
(tables, contents of 58 tables, sequences, migrations, stock, pictures). Browser tests ran on
the machine at the same time, so the times are upper bounds.

### 3.2 That the checks can fail

| What was done to the copy or the backup | What happened |
| --- | --- |
| One row deleted from `search_synonyms`, one stock record's `on_hand` raised by 1 | `verify-restore` ended with exit code 1 and named the table, its contents and the stock record |
| Restore again into the same, now full, database | refused: "not empty (433 tables, indexes and functions)" |
| One byte of `database.dump` changed | refused: "The backup is damaged: the SHA-256 of database.dump is not the one in the manifest." |
| Restore into `hardware_dev` without the flag | refused as a protected name. Nothing was changed |
| Restore into `postgres` | refused |
| Restore with `--overwrite hardware_ops_restore_test` | database dropped, made again, restored (7.6 s); verify passed |

### 3.3 Pictures

A backup with three sample files of 50 kB each gave a `media.tar.gz` of 147 kB; restored into
an empty folder and verified. After one restored file was deleted and one changed,
`verify-restore` failed and named both. In the rollback drill
([DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md), section 5) the pictures were read from and
written to the Docker volume of a running and of a stopped container.

### 3.4 A larger database

To have one number that is not from a toy: a private database with 1,000,000 filler rows,
186 MB on disk.

| Step | Time |
| --- | --- |
| Backup (dump 60.7 MB) | 20.7 s |
| Restore | 15.2 s (database 11.5 s) |
| Verify | 3.1 s |

This flatters a real server: the test server keeps its data in memory and does not wait for
the disk. The filler rows have no indexes worth the name, and building indexes is what takes
the time in a real restore.

### 3.5 Not done

- The scripts were run with the tools inside the containers only. The other way, `pg_dump` on
  the `PATH`, uses the same code from the point where the command line is built, but it was
  not run: this machine has no PostgreSQL tools outside Docker.
- No backup was copied to another machine or to object storage, and none was encrypted.
- No backup was taken on a schedule.
- Point-in-time recovery (section 4) was not set up.

## 4. How often: "daily backups, RPO 24 hours"

The requirement is a daily backup and the loss of at most 24 hours of data (NFR, see
[REQUIREMENTS_TRACEABILITY.md](../REQUIREMENTS_TRACEABILITY.md)).

- **What meets it:** `backup.mjs` once a day, at an hour with few orders, started by the
  server's own scheduler (a systemd timer or cron), followed by the copy to the second place
  of section 5. The worst case is then a little over 24 hours: a failure just before the next
  backup. To stay inside 24 hours with room to spare, run it every 12 hours. A backup of the
  sample database takes two seconds and does not stop the store.
- **What tells that it stopped:** `healthcheck.mjs --backup-dir <folder>` reports a problem
  when the newest finished backup is older than 26 hours ([MONITORING.md](MONITORING.md)).
- **What 24 hours means for a shop:** orders and payments of the last day would be gone from
  the store while the payment provider still has the money. They would have to be entered
  again by hand from the provider's records and the emails that were sent. That is acceptable
  for a staging server. For a shop that takes money it is a decision for the owner.
- **What gives less than 24 hours:** continuous archiving of the write-ahead log (PostgreSQL's
  point-in-time recovery, with a tool such as pgBackRest or WAL-G, or a managed PostgreSQL
  that does it), which brings the loss down to minutes. It is not built and not proven here.
  It replaces `database.dump` as the main line of defence; the daily dump stays as the copy
  that can be read on any machine. Hourly dumps are the cheap middle way while the database is
  small.

The pictures change rarely (only when staff upload one). They go into the same daily backup.

## 5. Where backups are kept, and for how long

- **Never only on the disk the database is on.** A backup that sits beside the database is
  lost with it. The backup is written to a folder on the server and copied at once to a
  second place that fails separately: object storage of another provider or region, or another
  server. Which one is the owner's decision; it is a prerequisite in
  [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md).
- **Encrypted at the second place.** A backup holds personal data (names, addresses, phone
  numbers, order history) and password hashes. Use the storage's own encryption and a bucket
  that only the backup job may write and only an administrator may read; or encrypt before
  the copy (for example with `age`), and keep the key where the settings are kept, not beside
  the backups.
- **The settings are kept separately.** A restored database is of little use without the
  `APP_SECRET` it was written under: two-step sign-in secrets are sealed with a key derived
  from it and cannot be read with another. The settings file belongs in the owner's password
  manager or the provider's secret store, never in a backup folder. What a new `APP_SECRET`
  ends is in [RUNBOOK.md](RUNBOOK.md), section 8.
- **How long** (a proposal; the owner confirms it together with the privacy notice, because a
  deleted account lives on in backups for as long as they are kept):

  | Copies | Kept |
  | --- | --- |
  | Daily | 14 days |
  | One a week | 8 weeks |
  | One a month | 12 months |

  `backup.mjs --prune-days 14` removes the server's own copies older than 14 days, and only
  folders it recognises as its own finished backups of the same database. The weekly and
  monthly copies are kept by a lifecycle rule of the storage at the second place.
- **A backup nobody restored is a hope.** Once a month, and after every change to the
  database's structure, restore the newest backup into a scratch database and run
  `verify-restore.mjs` (section 7 is exactly that). Write down the time it took.

## 6. What the measurements say about "RTO 8 hours"

The requirement is that the store is back within 8 hours of a failure.

What was measured: the sample database (12 MB) restores in under 4 seconds and is verified in
11; a 186 MB database restored in 15 seconds on a server that does not wait for its disk. In
the rollback drill the whole site was down for 58 seconds while its database was put back
([DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md), section 5).

What that proves: the procedure works from end to end and the commands are known. On data of
this size, the restore itself is not what takes the time.

What it does not prove:

- **Real data.** Restore time grows with the size of the data and of its indexes, and the
  order and audit tables only ever grow. Measure it again on the staging server with a copy of
  realistic size, and again whenever the database has doubled.
- **Real pictures.** With none uploaded, the picture archive was 29 bytes. A catalogue with a
  few thousand pictures is gigabytes, and copying them back from another region may take
  longer than the database.
- **The rest of the 8 hours.** Somebody has to notice (monitoring), reach a person who may act
  (the owner names who), get a server if the old one is gone, fetch the backup from the second
  place, get the settings, restore, point the name at the new server and wait for the
  certificate. None of that was timed, and most of it cannot be timed on a laptop. The first
  honest number comes from doing [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md) once with a
  stopwatch, starting from an empty server.

So: 8 hours looks comfortable for the restore and is unproven for everything around it.

## 7. Doing the drill again

From the repository's folder, with the development and test databases running
(`npm run db:up`). `<S>` is any folder outside the repository.

```
node scripts/ops/backup.mjs --container hardware-commerce-db-1 --database hardware_dev --out <S>/backups --media-dir apps/api/var/media --digests
node scripts/ops/restore.mjs --from <S>/backups/<the folder it printed> --container hardware-commerce-db-test-1 --database hardware_ops_restore_test --media-dir <S>/media-restored
node scripts/ops/verify-restore.mjs --from <S>/backups/<the folder it printed> --container hardware-commerce-db-test-1 --database hardware_ops_restore_test --media-dir <S>/media-restored --source-container hardware-commerce-db-1 --source-database hardware_dev
docker exec hardware-commerce-db-test-1 psql -U app -d postgres -c "DROP DATABASE hardware_ops_restore_test"
```

The backup only reads `hardware_dev`. The restore makes its own database in the test server
and touches no other. A backup of the development database holds the demo accounts: keep it
out of the repository (the script refuses an `--out` inside it) and delete it afterwards.
