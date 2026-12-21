import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { PrismaClient } from '../../generated/prisma/client.js';

/** `apps/api/prisma/migrations`. The depth is the same from `src` and from `dist`. */
export const MIGRATIONS_DIR = resolve(import.meta.dirname, '../../../prisma/migrations');

export type MigrationStatus = 'applied' | 'pending' | 'failed';

interface MigrationRow {
  migration_name: string;
  finished_at: Date | null;
  rolled_back_at: Date | null;
}

/** Names of the migrations shipped with this build, oldest first. */
export function listShippedMigrations(directory: string = MIGRATIONS_DIR): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && existsSync(join(directory, entry.name, 'migration.sql')),
    )
    .map((entry) => entry.name)
    .sort();
}

/**
 * Compares the migrations shipped with this build against the database's migration history.
 * `failed` means a migration started and never finished, which needs a person to resolve.
 */
export async function getMigrationStatus(
  prisma: Pick<PrismaClient, '$queryRaw'>,
  shipped: readonly string[] = listShippedMigrations(),
): Promise<MigrationStatus> {
  const [history] = await prisma.$queryRaw<{ exists: boolean }[]>`
    SELECT to_regclass('_prisma_migrations') IS NOT NULL AS "exists"`;
  if (history?.exists !== true) return shipped.length === 0 ? 'applied' : 'pending';

  const rows = await prisma.$queryRaw<MigrationRow[]>`
    SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations`;

  if (rows.some((row) => row.finished_at === null && row.rolled_back_at === null)) return 'failed';

  const applied = new Set(
    rows
      .filter((row) => row.finished_at !== null && row.rolled_back_at === null)
      .map((row) => row.migration_name),
  );
  return shipped.every((name) => applied.has(name)) ? 'applied' : 'pending';
}
