import { defineConfig } from 'vitest/config';

/**
 * Two projects:
 *   unit         no database, no network. Runs anywhere.
 *   integration  the real application against the separate test PostgreSQL database.
 *                Needs `npm run db:up`. Files run one at a time because they share that database.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts', 'test/architecture.spec.ts', 'test/setup/*.spec.ts'],
          setupFiles: ['test/setup/unit-env.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          globalSetup: ['test/setup/global-setup.ts'],
          setupFiles: ['test/setup/integration-env.ts'],
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
