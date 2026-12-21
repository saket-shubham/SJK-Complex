import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Repository root, resolved from this file. The depth is the same from `src` and from `dist`. */
export const REPO_ROOT = resolve(import.meta.dirname, '../../../../..');

/**
 * Loads the repository-level `.env` file for local development and tests.
 *
 * Production never reads an env file: its settings must come from the real environment, so a
 * stray file cannot change how a deployed service behaves. Variables that are already set
 * always take precedence over the file.
 *
 * @returns the path that was loaded, or undefined when nothing was loaded.
 */
export function loadEnvFile(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.NODE_ENV === 'production') return undefined;
  const path = resolve(REPO_ROOT, '.env');
  if (!existsSync(path)) return undefined;
  process.loadEnvFile(path);
  return path;
}
