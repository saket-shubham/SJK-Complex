# The production-like run

The store was built into container images and run in production mode on the development
machine, behind HTTPS, on 22 December 2026 and again on 23 December 2026. This page says what the stack is, how to run it
again and what was seen.

It ran on one laptop, reachable from that laptop only, and was taken down afterwards. The
store is not deployed anywhere.

## 1. What runs

`deploy/compose.production-like.yml`, Compose project `hardware-prodlike`:

| Service | Image | What it does |
| --- | --- | --- |
| `db` | `postgres:18.7` | the database, in its own volume |
| `migrate` | `hardware-commerce/migrate` | applies the migrations once and ends. `api` and `worker` start only after it ended with success |
| `api` | `hardware-commerce/app` | `node apps/api/dist/main.js`, port 3000 inside the stack |
| `worker` | `hardware-commerce/app` | `node apps/api/dist/worker.js`: outbox, stock sweep, order sweep |
| `web` | `hardware-commerce/app` | `node apps/web/server.ts`, port 8080 inside the stack; forwards `/api` to `api` |
| `proxy` | `caddy:2.11.9-alpine` | HTTPS; the only published port, `127.0.0.1:8443` |
| `mail` | `axllent/mailpit:v1.35.1` | a mail catcher with no published port (profile `mailcatcher`). It stands in for the mail provider, which is decision D10 |
| `seed` | `hardware-commerce/app` | one-off job (profile `setup`): the launch categories and the search synonyms. No demo data: that is refused outside `local` and `test` |

`api`, `worker` and `web` run as the user `node`, with a read-only file system, no Linux
capabilities and `no-new-privileges`. The only place they can write is `/tmp` and, for `api`
and `worker`, the pictures volume at `/data/media`.

The settings are those of `APP_ENV=staging`, which the application checks as strictly as
production except in three places: the payment simulator is allowed, the API reference is
served, and search engines are always turned away. `NODE_ENV=production`, JSON logs, secure
cookies, HSTS and the Content Security Policy are as in production.

## 2. The images

`deploy/Dockerfile` builds two images from one set of stages:

- **`app`** holds the API, the worker and the web server. One image and not three: the three
  are one version of one code base, share the installed packages and must be deployed and
  rolled back together. One image makes "which version is running" one answer, and there is
  no way to run the web server of one version against the API of another by mistake. It holds
  the production dependencies only, the built code, and the migration files (the readiness
  check compares them with the database). No tests, no documents, no `.env`.
- **`migrate`** holds the Prisma command line and the migrations. It is separate because that
  tool is a development dependency, which the `app` image does not carry. It is what the
  `migrate` job runs.

Node comes from `.nvmrc` (26.14.0, `node:26.14.0-bookworm-slim`), dependencies from `npm ci`,
and both images run as a user that is not root. Images are built by
`scripts/ops/build-images.mjs` and named `hardware-commerce/app:<version>` and
`hardware-commerce/migrate:<version>`, where the version is the package version and the
commit (`0.1.0-e8cdfe8`), with `-dirty` when the folder has changes that are not committed.
The API and the pages report that version, so a smoke test can ask for it.

Measured: both images build in 117 to 125 seconds with a warm base image, of which `npm ci`
(twice: with and without development dependencies) is about 83 seconds. `app` is 0.9 GB and
`migrate` 1.4 GB as `build-images.mjs` reports them (`docker images` counts 0.94 and 1.52).
That is large; see section 6.

## 3. Running it again

From the repository's folder. Docker Desktop must be running. Nothing below touches the
development or test containers.

```
node scripts/ops/make-env.mjs
node scripts/ops/build-images.mjs --env-file deploy/production-like.env
node scripts/ops/stack.mjs deploy/production-like.env up -d --wait
node scripts/ops/stack.mjs deploy/production-like.env run --rm seed
node scripts/ops/smoke.mjs --base https://localhost:8443 --ca-from-container hardware-prodlike-proxy-1
node scripts/ops/stack.mjs deploy/production-like.env down -v
```

1. `make-env.mjs` copies `deploy/production-like.env.example` to `deploy/production-like.env`
   and puts a new random `APP_SECRET` and database password into it. It prints neither. The
   file is ignored by git. It refuses to write over a file that is there.
2. `build-images.mjs` builds the two images and writes their names into the settings file.
3. `stack.mjs` is `docker compose` with the settings file, the compose file and the project
   name filled in. It refuses to start anything while a value in the settings file is still
   the example's, while an image is not built, or when `APP_ENV` is `production`.
4. The seed is a step of its own because it is done once for a new database, not at every
   start.
5. The smoke test trusts the certificate authority that Caddy made inside the stack
   (`--ca-from-container`), and nothing else it would not trust anyway. It never switches
   certificate checking off.
6. `down -v` removes the containers, the network and the four volumes of this project.

To look at the site in a browser, open <https://localhost:8443>. The browser will warn about
the certificate, because the authority exists only inside the stack. That is expected here
and must never be seen on a real server.

## 4. What was seen

Three runs. The first with images `0.1.0-e8cdfe8`, built from a clean copy of the last commit
(Phase 8), because the working folder did not build at first. The second, later the same
day, with images built from the working folder as it then was (section 4.2). The third, on
23 December 2026, with the built store of Phases 9 to 11 (section 4.3).

### 4.1 The last commit (Phase 8)

| Step | Result | Time |
| --- | --- | --- |
| `up -d --wait` on empty volumes | `migrate` ended with code 0: "All migrations have been successfully applied" (8 migrations). `db`, `api`, `web` and `mail` healthy, `proxy` on `127.0.0.1:8443` | 35 s |
| Smoke test before the seed | 11 passed, 1 failed: "category page", because a new database has no categories | |
| `run --rm seed` | "Seeded reference data: launch categories", "Search synonyms: 19 groups added." | |
| Smoke test, `--expect-version 0.1.0-e8cdfe8` | **Passed: 12 checks**, 1 skipped | 3 s |
| Smoke test without `--ca-from-container` | failed, as it should: "certificate is not from an authority this machine trusts" | |

What the smoke test checks, and what it found:

| Check | Found |
| --- | --- |
| live | `/api/v1/health` 200, version `0.1.0-e8cdfe8` |
| ready | `/api/v1/health/ready` 200: database up, migrations applied |
| home page | 200, title "Fixwell Supply (demo)" |
| category page | `/c/door-window-fittings` 200 with its heading |
| built files | a hashed file under `/assets` answers 200 and is cached for good |
| page headers | Content-Security-Policy with a nonce, `nosniff`, frame `DENY`, `Strict-Transport-Security: max-age=31536000; includeSubDomains` |
| API headers | `default-src 'none'`, `nosniff`, `no-store` |
| form token cookie | `__Host-csrf`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` |
| session cookie | skipped unless `SMOKE_EMAIL` and `SMOKE_PASSWORD` name an account; checked in the rollback drill (section 5 of [DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md)) |
| robots.txt | every crawler is turned away, and pages carry `X-Robots-Tag: noindex, nofollow` |
| page not found | 404 with the designed page, header and footer |
| API error shape | 404 `NOT_FOUND` as `application/problem+json` |
| API reference | on (200), as it is outside production |

The same stack then served for the rollback drills
([DEPLOY_AND_ROLLBACK.md](DEPLOY_AND_ROLLBACK.md)), for the health check with the worker,
the API and the database stopped in turn ([MONITORING.md](MONITORING.md), section 6), and
for making the first administrator with the command of the image
([STAGING_RUNBOOK.md](STAGING_RUNBOOK.md), step 7). It was then taken down with `down -v`.

### 4.2 The working folder, the same day

Images `0.1.0-e8cdfe8-dirty`: the last commit plus everything not yet committed, which was
the work of Phases 9 to 11 while it was still being written. It shows that the images, the
stack and the scripts carry the newer code and its four further migrations. It is not a run
of a finished version.

| Step | Result | Time |
| --- | --- | --- |
| `build-images.mjs` | both images built | 118 s |
| `up -d --wait` on empty volumes | `migrate`: "12 migrations found", "All migrations have been successfully applied."; all services healthy | 27 s |
| `run --rm seed` | launch categories, 19 groups of search synonyms | |
| Smoke test, `--expect-version 0.1.0-e8cdfe8-dirty` | **Passed: 12 checks**, 1 skipped | 3 s |
| `rollback-drill.mjs` | **passed**: first account 200, second 401; verify passed; smoke test with sign-in passed 13 checks | 70 s, the site down for 38 s |
| `healthcheck.mjs` with the database, backup and disk checks | `OK` | |
| Logs of the whole run | no line of level 50 in `api`, `worker` or `web`; the warnings were the 401 and 404 answers the drill and the smoke test ask for | |
| `down -v` | 7 containers, 4 volumes and the network removed | 6 s |

The six commands of section 3 were then run once more in one go, from no settings file and
no images, exactly as written there and as the CI job runs them, with the rollback drill and
the health check added: settings 1 s, build 151 s, start 40 s, seed 19 s, smoke test 4 s
(12 passed), rollback drill 76 s (passed, 13 checks in its smoke test), health check `OK`,
`down -v` 14 s. About five and a half minutes in all.

### 4.3 The built store of Phases 9 to 11, 23 December 2026

Images `0.1.0-e8cdfe8-dirty` again: the last commit plus the work of Phases 9 to 11, this time
after those phases were built and their code reviewed (it was still uncommitted, hence the
name). Run from no settings file and no images, with the commands of section 3 and the
rollback drill and health check after them, while browser tests ran on the same machine.

| Step | Result | Time |
| --- | --- | --- |
| `make-env.mjs` | settings written | 4 s |
| `build-images.mjs` | both images built (app 944 MB, migrations 1.52 GB) | 185 s |
| `up -d --wait` on empty volumes | 12 migrations applied; `db`, `api`, `worker`, `web`, `mail` and `proxy` healthy | 50 s |
| `run --rm seed` | launch categories, 19 groups of search synonyms | 20 s |
| Smoke test | **Passed: 12 checks**, 1 skipped (no sign-in given) | 8 s |
| `rollback-drill.mjs` | **passed**: first account 200, second 401; verify passed (12 migrations in the backup and in the restored copy); smoke test with sign-in passed 13 checks | 100 s, the site down for 49 s |
| `healthcheck.mjs` with the database check | `OK`: ready, outbox 0 due, no payment waits, stock agrees | 11 s |
| `down -v` | containers, 4 volumes and the network removed | 11 s |

The two images and the settings file were removed afterwards. The building of the images
is also the one clean installation that was made of this code: the build starts from the
files of the repository alone and runs `npm ci` and `npm run build` inside the image.

## 5. What was not proven

- **No committed version beyond Phase 8 was run.** The first run shows the Phase 8 store, the
  second unfinished work, the third (section 4.3) the built store of Phases 9 to 11 before it
  was committed. Run the commands of section 3 again on the commit that is to be deployed;
  they take about five minutes, seven with the rollback drill.
- **No sign-in, order or payment was made by the smoke test.** It is a check that a
  deployment came up whole, not a test of the store. The browser tests (`npm run test:e2e`)
  test the store, against the production build but not against these containers.
- **The certificate is Caddy's own**, from an authority made inside the stack. A certificate
  from a public authority needs a real name and a server reachable from the internet. The
  Caddy configuration for that case was checked with `caddy validate` only.
- **One machine, one user, no load.** Nothing here says how many visitors the stack carries.
- **Mail went to the catcher** inside the stack. No real mail provider was used.

## 6. Known weaknesses of the images

- **Size.** `app` is 0.94 GB: the production dependencies of the whole workspace, including the
  build-time parts of packages that the running code never loads. It could be brought down by
  bundling the API. Not done: it changes the build of the application, and the size costs
  time at deployment and nothing else. `migrate` is 1.52 GB because it is the full
  development install; it runs for seconds and is never exposed.
- **Prisma warns** in the `migrate` job that it cannot find OpenSSL and assumes a version. The
  migrations apply all the same. Installing `openssl` in that image would silence it.
- **The base image is named by tag**, `node:26.14.0-bookworm-slim`. The digest that was used
  is `sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c`. For a real
  deployment, pin the digest (`--node-image`) and rebuild when the base image gets security
  fixes.
- **No image was scanned** for known vulnerabilities, and none was pushed to a registry.
