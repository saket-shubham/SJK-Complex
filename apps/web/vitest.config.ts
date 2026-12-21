import { defineConfig } from 'vitest/config';

/**
 * Two projects:
 *   app     components and browser-side code, in a simulated browser (jsdom)
 *   server  the Node web server (proxy, headers, settings), over real local HTTP
 *
 * The React Router plugin is deliberately not loaded here: tests import components and
 * modules directly. Whole pages are exercised by the Playwright tests in /e2e.
 */
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          environment: 'jsdom',
          include: ['app/**/*.spec.{ts,tsx}'],
          setupFiles: ['app/test/setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          include: ['server/**/*.spec.ts'],
        },
      },
    ],
  },
});
