// Runs once before the integration project: brings the test database up to date.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { loadEnvFile } from '../../src/platform/config/load-env.js';
import { describeDatabase, resolveTestDatabaseUrl } from './test-database.js';

const API_ROOT = resolve(import.meta.dirname, '../..');

export default function setup(): void {
  loadEnvFile();
  const databaseUrl = resolveTestDatabaseUrl(process.env);
  const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');

  try {
    // The same command a deployment runs, so the tests use exactly the schema that ships.
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: API_ROOT,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
      encoding: 'utf8',
    });
  } catch (error) {
    const output = error as { stdout?: string; stderr?: string };
    const reason = [output.stderr, output.stdout]
      .filter((text): text is string => typeof text === 'string' && text.trim() !== '')
      .join('\n')
      .trim();
    throw new Error(
      [
        `Could not prepare the test database at ${describeDatabase(databaseUrl)}.`,
        'Is it running? Start it with: npm run db:up',
        reason,
      ].join('\n'),
      { cause: error },
    );
  }
}
