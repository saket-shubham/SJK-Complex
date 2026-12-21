import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// The Prisma CLI does not read env files by itself. For local work, load the repository-level
// .env; anything already set in the environment (CI, staging, production) takes precedence.
const envFile = resolve(import.meta.dirname, '../../.env');
if (process.env.NODE_ENV !== 'production' && existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Run `npm run db:seed`, which builds first. `prisma db seed` works after a build.
    seed: 'node --enable-source-maps dist/seed.js',
  },
  datasource: {
    // Left undefined when DATABASE_URL is not set, so commands that need no database
    // (generate, validate, format) still work; commands that need one fail with a clear message.
    url: process.env.DATABASE_URL,
  },
});
