# 0012. Dependencies as installed, and the install-script policy

Date: 18 December 2026. Status: Implemented in Phase 1; owner review pending. Amends [0003](0003-dependency-pins.md); the rule in 0003 (exact pins, committed lockfile) is unchanged. Phase 2 added three font packages, listed in [0013](0013-fonts-icons-and-drawings.md); nothing else in this record changed.

## Context

ADR 0003 chose versions from registry metadata before anything was installed, and said a real install in Phase 1 would be the proof. That install has now happened. This record lists what differs from 0003 and adds two rules the install showed were needed.

## Result of the real install

`npm ci` from the lockfile succeeds on Node 26.14.0 with npm 11.21.3. `npm ls --all` reports no missing, invalid or conflicting packages, and `npm audit` reports no known vulnerabilities (both run on 18 December 2026).

## Changes from the table in 0003

| Package | 0003 said | Now | Reason |
|---|---|---|---|
| `@vitejs/plugin-react` | 6.3.1 | Not installed | React Router's Vite plugin does the React transform itself; its official template does not use this plugin |
| `@nestjs/cli` | 12.0.15 | Not installed | The API is built with `tsc` and run with `node --watch`. The CLI added a large dependency tree for no benefit here |
| `react-hook-form` | 7.93.0 | Pin kept, not installed yet | The first form arrives in Phase 3 |
| `argon2` | 0.45.3 | Pin kept, not installed yet | Passwords arrive in Phase 3. It compiles native code on install, so it needs an entry in the script policy below |

Packages added in Phase 1, all pinned exactly:

| Area | Packages |
|---|---|
| API | `@nestjs/platform-express` 12.7.3, `@nestjs/throttler` 6.8.0, `pino-http` 11.0.0, `pino-pretty` 13.2.0, `reflect-metadata` 0.2.2, `rxjs` 7.8.2 |
| Web server | `express` 5.3.0, `@react-router/express` 8.5.5, `http-proxy-middleware` 4.2.2, `compression` 1.8.2, `helmet` 9.0.0, `pino` 10.4.0, `isbot` 5.2.6 |
| Tests | `@testing-library/dom` 10.4.2, `@testing-library/jest-dom` 8.0.0, `@testing-library/user-event` 14.6.15, `jsdom` 31.3.0 |
| Tooling | `prettier` 3.10.3, `@eslint/js` 10.0.1, `eslint-plugin-react-hooks` 7.1.1, `globals` 17.15.0, `concurrently` 10.1.0 |
| Types | `@types/node` 26.6.12, `@types/express` 5.0.6, `@types/compression` 1.8.1, `@types/react` 19.3.4, `@types/react-dom` 19.3.0 |

Considered and left out:

- `eslint-plugin-jsx-a11y`: its supported range stops at ESLint 9. Accessibility is checked with axe in the browser tests instead.
- `@nestjs/observe` and `@nestjs/mau`: listed in the NestJS starter template. They report to a hosted service, which this project has not approved.
- `dotenv`, `tsx`, `supertest`, `cross-env`: Node 26 covers their jobs (`process.loadEnvFile`, running TypeScript, `fetch`).

## Decisions

1. **One override.** `@prisma/config` 7.10.1 pulls in a version of `effect` with a published denial-of-service advisory. The root `package.json` overrides it to `effect` 3.22.6. Remove the override when a Prisma release depends on a fixed version.
2. **Install scripts run only when listed.** `.npmrc` sets `strict-allow-scripts=true`, and `allowScripts` in the root `package.json` is the list:

   | Package | Decision | Reason |
   |---|---|---|
   | `prisma@7.10.1`, `@prisma/engines@7.10.1` | Allowed, for this version only | A Node version check, and the download of the migration engine |
   | `@scarf/scarf` | Denied | Install-time usage analytics, brought in by `swagger-ui-dist` |
   | `fsevents` | Denied | macOS only; it ships a ready-built binary, so nothing needs compiling |

   A new dependency with an install script fails `npm ci` until someone reviews it and adds a line. Upgrading Prisma means re-approving the new version.
3. **Tools outside npm are pinned too.** The database image is `postgres:18.7`. GitHub Actions are referenced by commit id, with the release in a comment. The CI runner image is `ubuntu-24.04`.

## Consequences

- An unreviewed package cannot run code on a developer machine or in CI at install time.
- A Prisma upgrade is three edits: the three Prisma pins, the two `allowScripts` lines, and a check of whether the `effect` override is still needed.
- The first install in the original working copy happened before the script policy existed, so the analytics script ran once on that machine. It has been blocked since.
