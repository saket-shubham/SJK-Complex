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
      'apps/api/src/store-catalogue.ts',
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
          selector: "JSXOpeningElement[name.name='style']",
          message:
            'A <style> element is blocked by the Content-Security-Policy. Put the rules in a stylesheet file.',
        },
        {
          // The attribute's name is the first argument, and the second one after a namespace.
          // It is found written in quotes or in backticks, and the method written after a dot
          // or in brackets. A name that comes from a variable cannot be seen here.
          selector: [
            "CallExpression:matches([callee.property.name='setAttribute'], [callee.property.value='setAttribute']):matches([arguments.0.value=/^style$/i], [arguments.0.quasis.0.value.raw=/^style$/i])",
            "CallExpression:matches([callee.property.name='setAttributeNS'], [callee.property.value='setAttributeNS']):matches([arguments.1.value=/^style$/i], [arguments.1.quasis.0.value.raw=/^style$/i])",
          ].join(', '),
          message:
            'A style attribute set as text is blocked by the Content-Security-Policy. Use a class, or set single properties on element.style.',
        },
        {
          // The browser does not refuse these two (Chromium takes them under `style-src 'self'`),
          // so only this rule keeps them out. They are style text all the same, one step from
          // the attribute: apps/web/app/components/landing/style-writer.ts says why.
          selector: [
            "AssignmentExpression:matches([left.property.name='cssText'], [left.property.value='cssText'])",
            'CallExpression:matches([callee.property.name=/^(insertRule|replaceSync)$/], [callee.property.value=/^(insertRule|replaceSync)$/])',
            "NewExpression[callee.name='CSSStyleSheet']",
          ].join(', '),
          message:
            'Styles written as text (cssText, insertRule, a style sheet made by script) are not allowed in page code, although the browser takes them. Use a class, or set single properties on element.style.',
        },
        {
          // A <style> element made by script: by the document, or by React without JSX.
          selector: [
            'CallExpression:matches([callee.property.name=/^createElement$/], [callee.name=/^createElement$/])[arguments.0.value=/^style$/i]',
            "CallExpression[callee.property.name='createElementNS'][arguments.1.value=/^style$/i]",
          ].join(', '),
          message:
            'A <style> element is blocked by the Content-Security-Policy. Put the rules in a stylesheet file.',
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Render text as text. Raw HTML from data is a cross-site scripting risk.',
        },
        {
          // The same without React. Markup written this way can also carry a style attribute.
          selector: [
            'AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]',
            'CallExpression[callee.property.name=/^(insertAdjacentHTML|setHTMLUnsafe)$/]',
          ].join(', '),
          message:
            'Build elements, or render text as text. Raw HTML set by script is a cross-site scripting risk, and its style attributes are blocked by the Content-Security-Policy.',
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
