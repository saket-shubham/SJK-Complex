# 0003. Exact dependency versions

Date: 18 December 2026. Status: Proposed; amended by [0012](0012-dependencies-as-installed.md), which lists what was actually installed in Phase 1.

## Context

The master prompt requires compatible stable dependencies with exact pins. Versions and peer requirements were read from the npm registry on 18 December 2026. Local runtime is Node 26.14.0 with npm 11.21.3.

Two `latest` tags are unsuitable:

- **TypeScript 7.1.2:** `@nestjs/swagger` 12.1.3 supports TypeScript 5.5 to 6.x, and `typescript-eslint` 8.76.0 supports versions below 6.1.
- **Prisma 8.0.0-rc.45:** the `latest` tag points at a release candidate, while `@prisma/client` latest is 7.10.1.

## Decision

Pin exact versions (no `^` or `~`) and commit the lockfile.

| Package | Version |
|---|---|
| typescript | 6.0.3 |
| react, react-dom | 19.3.1 |
| vite | 8.4.4 |
| @vitejs/plugin-react | 6.3.1 |
| react-router, @react-router/dev, @react-router/node | 8.5.5 |
| tailwindcss, @tailwindcss/vite | 4.3.5 |
| @tanstack/react-query | 5.108.8 |
| react-hook-form | 7.93.0 |
| zod | 4.6.7 |
| @nestjs/core, @nestjs/common, @nestjs/testing | 12.7.3 |
| @nestjs/swagger | 12.1.3 |
| @nestjs/cli | 12.0.15 |
| prisma, @prisma/client, @prisma/adapter-pg | 7.10.1 |
| pino, nestjs-pino | 10.4.0, 5.3.2 |
| helmet | 9.0.0 |
| argon2 | 0.45.3 |
| vitest | 5.1.2 |
| @testing-library/react | 16.3.3 |
| @playwright/test | 1.66.1 |
| @axe-core/playwright | 4.14.1 |
| eslint, typescript-eslint | 10.17.0, 8.76.0 |

Node is pinned to 26.14.0 through `.nvmrc` and the `engines` field. Every package above accepts Node 26.

## Consequences

- Installs are reproducible.
- Upgrades are deliberate: change the pin, run the full suite, record the change.
- Further packages added in later phases follow the same rule, with the official documentation checked first.
- Peer ranges were checked from registry metadata only. A real install in Phase 1 is the actual proof; any conflict found there is recorded here.
