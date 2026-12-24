# From an empty server to a running staging store

The steps, in order, and before each one what the owner must decide or supply.

**This has not been done.** There is no server, no domain and no provider account. Every step
below was carried out on the development machine against the production-like stack
([PRODUCTION_LIKE_RUN.md](PRODUCTION_LIKE_RUN.md)) as far as a laptop allows; what could not
be tried there is marked "not tried". A staging server reachable from the internet is a public
deployment and needs the owner's approval before step 1 (hard rule of
[AGENTS.md](../../AGENTS.md)).

Staging is `APP_ENV=staging`: checked as strictly as production, but the payment simulator is
allowed, no live money can move, and search engines are always turned away.

## 0. What the owner decides or supplies first

Nothing below can start before the rows marked "before step 1".

| # | Decision or thing | Needed | Notes |
| --- | --- | --- | --- |
| 1 | **Approval** to put a staging store on the internet | before step 1 | in writing; say who may see it |
| 2 | **A server, and who pays for it** | before step 1 | one Linux machine (x86-64) with Docker Engine and the Compose plugin. A guess to start from: 2 CPUs, 4 GB of memory, 40 GB of disk; the `app` image alone is 0.9 GB. Not measured under load. In which country the data lies is part of this decision (personal data of Indian customers) |
| 3 | **Who has access** to the server, and who is told when it fails | before step 1 | named people, each with their own key; no shared password. See [MONITORING.md](MONITORING.md) section 3 |
| 4 | **A test domain name** and access to its DNS | before step 5 | for example `staging.<the shop's domain>`. Not `shop.example`: that name can never get a certificate |
| 5 | **Certificate** | before step 5 | nothing to buy: the proxy (Caddy) asks Let's Encrypt for one. It needs the name to point at the server, ports 80 and 443 open, and an email address for the authority's notices. Accepting that authority's terms is the owner's |
| 6 | **Where the secrets are kept** | before step 3 | the settings file holds `APP_SECRET`, the database password and the mail password. One copy on the server (readable by root only), one in the owner's password manager. Never in the repository, a chat or an email |
| 7 | **Mail provider (decision D10)** | before step 3 | an SMTP service with a host, port, user name and password, and a sender address on a domain whose SPF and DKIM records the owner can set. Without it the store cannot confirm an account, and nobody can sign in |
| 8 | **Where backups go** | before step 8 | a second place that is not this server: object storage or another machine, and who may read it ([BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) section 5) |
| 9 | **Pictures** | before step 3 | for now a volume on the server, which the backup includes. Object storage is decision D11 and needs a new storage adapter in the application: not built |
| 10 | **Payment provider's test keys (decision D5)** | not for the first staging | staging starts with `PAYMENT_PROVIDER=simulator`, which moves no money and says so on every page. A real provider, even in its test mode, is a new adapter and needs the owner's approval first |
| 11 | **The first administrator (decision D17)** | before step 7 | one person with a real mailbox and an authenticator app on their phone |
| 12 | **Real PIN codes and delivery charges (decisions D2, D7)** | before anybody tests an order | a new database delivers nowhere: the sample PIN codes exist only on a developer's machine |
| 13 | **Who the site says it is (decisions D6, D12)** | before anybody outside sees it | the site is called "Fixwell Supply (demo)" and states no legal name, tax or tax number |

## 1. Prepare the server

*Owner: rows 1, 2, 3.*

1. Install Docker Engine and the Compose plugin from Docker's own package repository. Compose
   must know `env_file` with `path:` and `required:` and `up --wait` (2.24 or newer; the
   drills ran on 5.8.1).
2. Install Node 26.14 (the version in `.nvmrc`) for the scripts in `scripts/ops`. They have
   no dependencies; `npm install` is not needed on the server.
3. Firewall: let in 22 (from known addresses only), 80 and 443. Nothing else. The database
   has no published port and must never get one.
4. Switch on unattended security updates of the operating system, and set the clock by NTP
   (sign-in codes and payment messages depend on the time).
5. Create a folder for backups on a disk other than Docker's if the server has one.

Not tried: all of it. The laptop ran Docker Desktop on Windows.

## 2. Get the code and build the images

```
git clone <the repository> hardware-commerce
cd hardware-commerce
git checkout <the commit that passed CI>
```

The images are built on the server from that commit (step 4). There is no registry and no
image is pushed anywhere; setting one up is a later improvement.

## 3. Write the settings file

*Owner: rows 6, 7, 9.*

```
node scripts/ops/make-env.mjs --to deploy/staging.env --set PUBLIC_ORIGIN=https://<name> --set CORS_ALLOWED_ORIGINS=https://<name> --set SITE_ADDRESS=<name> --set TLS_ISSUER=<email for the authority> --set HTTPS_BIND=0.0.0.0:443 --set COMPOSE_PROFILES= --set SMTP_HOST=<host> --set SMTP_PORT=<port> --set SMTP_SECURE=<true or false> --set MAIL_FROM="<Name> <address@the domain>"
```

It writes a new random `APP_SECRET` and database password and prints neither. Then, in an
editor on the server:

- add `SMTP_USER` and `SMTP_PASSWORD` (not on a command line: it would stay in the shell's
  history);
- leave `APP_ENV=staging`, `PAYMENT_PROVIDER=simulator`, `STAFF_MFA_REQUIRED=true`,
  `SEARCH_INDEXING=false`;
- do not add `DEMO_USER_PASSWORD`: staging refuses to start with it;
- `chmod 600 deploy/staging.env`, and put a copy into the password manager now.

`deploy/*.env` is ignored by git. The API checks every setting when it starts and names the
one it refuses (`Invalid environment configuration:`), without printing its value.

**`APP_SECRET` is for keeps.** Sessions, emailed links, and the sealed secrets of two-step
sign-in depend on it. Losing it is described in [RUNBOOK.md](RUNBOOK.md) section 8.

Tried on the laptop: `make-env.mjs` and the refusal of settings that still hold the
example's values. Not tried: a real SMTP service; `SMTP_SECURE=true`.

## 4. Build

```
node scripts/ops/build-images.mjs --env-file deploy/staging.env
```

About two minutes on the laptop. It writes the two image names into the settings file. On a
server with 4 GB of memory the build may be tight; if it fails for memory, build on a larger
machine and move the images with `docker save` and `docker load`. Not tried.

## 5. Point the name at the server and start

*Owner: rows 4, 5.*

1. Create the DNS record (A, and AAAA if the server has IPv6) for the name. Wait until it
   answers from outside.
2. Start:

   ```
   node scripts/ops/stack.mjs deploy/staging.env --with deploy/compose.staging.yml up -d --wait
   ```

   In order: the database; the migration job, which must end with success; the API and the
   worker; the web server; the proxy, which asks for the certificate on its first start.
3. Load what every installation needs (the launch categories and their specifications, the
   search synonyms). Once, for a new database:

   ```
   node scripts/ops/stack.mjs deploy/staging.env --with deploy/compose.staging.yml run --rm seed
   ```

   It makes no demo product, no demo account and no PIN code: those are refused outside a
   developer's machine.

Tried on the laptop: the same start and seed with `compose.production-like.yml` alone and
Caddy's own certificate (35 seconds from empty volumes). Not tried: `compose.staging.yml`
beyond `docker compose config`; a certificate from a public authority; ports 80 and 443.

## 6. Check that it came up whole

```
node scripts/ops/smoke.mjs --base https://<name> --expect-version <the version build-images printed>
node scripts/ops/healthcheck.mjs --base https://<name> --container hardware-staging-db-1 --database <POSTGRES_DB>
```

The smoke test must pass every check without `--ca-from-container`: on a server the
certificate must be one that any machine trusts. Then, by hand, in a browser:

- the padlock, and that `http://<name>` goes to `https://`;
- `https://<name>/robots.txt` turns every crawler away (staging is never indexed);
- register an account with a real mailbox: **the confirmation mail must arrive**, not in the
  spam folder, with a link that starts with `https://<name>/`. This is the first proof of
  the mail provider and of `PUBLIC_ORIGIN`.

## 7. Make the first administrator

*Owner: row 11.*

1. The person registers on the site like any customer and confirms their address.
2. On the server:

   ```
   node scripts/ops/stack.mjs deploy/staging.env --with deploy/compose.staging.yml run --rm api node apps/api/dist/create-admin.js <their address>
   ```

   This is what `npm run admin:create` runs on a developer's machine; the image has no npm
   scripts. It answers "Account … is now an administrator." and writes an audit event. A
   second time it refuses: "An administrator already exists. Roles are now given in the back
   office, under Settings."
3. The person signs in and is taken to switch on two-step sign-in before the back office
   opens. There are no recovery codes: two-step sign-in is reset by another administrator,
   with a reason, and nobody can reset their own
   ([ADR 0016](../adr/0016-authentication-as-built.md)).
4. They give the other staff their roles in the back office (`/admin/settings`), each with a
   reason. **Make a second administrator on the first day.** A store with one administrator
   who loses their phone has nobody who can let them back in.

Tried on the laptop: step 2 in the image, both answers. Not tried there: steps 3 and 4 in the
containers (the browser tests cover them against the production build).

## 8. Backups, before any real data

*Owner: row 8.*

1. Schedule, daily (a systemd timer or cron, as root):

   ```
   node scripts/ops/backup.mjs --container hardware-staging-db-1 --database <POSTGRES_DB> --out <backup folder> --media-container hardware-staging-api-1 --prune-days 14
   ```

   followed by the copy of the new folder to the second place.
2. Schedule the health check every 5 minutes with `--backup-dir` and `--disk`
   ([MONITORING.md](MONITORING.md) section 4), and something that tells a person when it
   prints `PROBLEM`.
3. **Restore one backup** into a scratch database on the server and verify it
   ([BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md) section 2), and write down how long it
   took. Until this is done on the server, staging has no proven backup.

Tried on the laptop: backup, restore and verification, by hand. Not tried: a schedule; a copy
to a second place.

## 9. Put in what a shop needs

*Owner: rows 12, 13.* In the back office, by staff, each change with its audit event:

- a warehouse, and stock for the sizes that are to be orderable (a size with no stock record
  cannot be ordered);
- delivery methods, the PIN codes that are served, and a rate for each area
  (`/admin/delivery`). Without a rate a method is not offered and the charge is "not known";
- real products: drafts by import or by hand, pictures approved, then published. Only
  approved, non-restricted, non-dangerous products.

Then place one order as a customer and pay it with the simulator. Follow it through packing,
handing over and delivery in `/admin/orders`, and check the mails at each step.

## 10. What staging then is, and is not

It is the store in production mode on a real name with real mail, sample or real catalogue,
and simulated payments.

It is not production. Before a production deployment, at least: the owner's decisions D5, D6
and D12 and a real payment adapter with its own review; `APP_ENV=production` (which refuses
the simulator, and which `stack.mjs` refuses to start on purpose, see
[README.md](README.md)); a second API process only after known issue 2; point-in-time
recovery if 24 hours of lost orders is too much; a load test; a security review of the
server.
