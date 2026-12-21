// @ts-check
// One ESLint configuration for the whole repository. Run it with: npm run lint
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const TEST_FILES = ['**/*.spec.{ts,tsx}', '**/*.int-spec.ts', 'apps/*/test/**', 'e2e/**'];

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/build/',
    '**/coverage/',
    '**/.react-router/',
    'apps/api/src/generated/',
    'playwright-report/',
    'test-results/',
    'blob-report/',
  ]),

  { linterOptions: { reportUnusedDisableDirectives: 'error' } },

  js.configs.recommended,

  {
    name: 'repo/typescript',
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      eqeqeq: ['error', 'always'],
      // Application code writes to the structured log, which removes secrets and personal
      // data. The console does neither.
      'no-console': 'error',
      // A leading underscore marks a parameter that has to be there but is not used.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },

  {
    name: 'repo/scripts',
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },

  {
    // These run before the logger exists, or are command-line tools whose output is the console.
    name: 'repo/console-allowed',
    files: [
      'apps/api/src/platform/bootstrap/startup.ts',
      'apps/api/src/seed.ts',
      'apps/api/src/create-admin.ts',
      'apps/web/server.ts',
    ],
    rules: { 'no-console': 'off' },
  },

  {
    name: 'repo/web-app',
    files: ['apps/web/app/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='style']",
          message:
            'Inline styles are blocked by the Content-Security-Policy. Use a class from app.css or a Tailwind utility.',
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Render text as text. Raw HTML from data is a cross-site scripting risk.',
        },
      ],
    },
  },

  {
    // Settings reach pages through the server context (app/server-context.ts), never through
    // the process environment, so nothing from it can end up in the browser bundle.
    name: 'repo/web-app-no-process',
    files: ['apps/web/app/**/*.{ts,tsx}'],
    ignores: TEST_FILES,
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'process', message: 'Read settings from the server context instead.' },
      ],
    },
  },

  {
    name: 'repo/tests',
    files: TEST_FILES,
    rules: {
      'no-console': 'off',
    },
  },
);
