import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getMigrationStatus, listShippedMigrations } from './migration-status.js';

type Row = { migration_name: string; finished_at: Date | null; rolled_back_at: Date | null };

/** Stands in for the database: answers the "does the history table exist" query, then the rows. */
function database(history: Row[] | 'no history table') {
  const answers: unknown[][] =
    history === 'no history table' ? [[{ exists: false }]] : [[{ exists: true }], history];
  return {
    $queryRaw: (() => Promise.resolve(answers.shift() ?? [])) as never,
  };
}

const done = (name: string): Row => ({
  migration_name: name,
  finished_at: new Date('2026-12-18T10:00:00Z'),
  rolled_back_at: null,
});

describe('getMigrationStatus', () => {
  const shipped = ['20261218151539_init', '20270105090000_accounts'];

  it('is applied when every shipped migration has finished', async () => {
    const status = await getMigrationStatus(database(shipped.map(done)), shipped);
    expect(status).toBe('applied');
  });

  it('is applied when the database is ahead of this build (an older build during a rollout)', async () => {
    const status = await getMigrationStatus(
      database([...shipped, '20270201000000_catalogue'].map(done)),
      shipped,
    );
    expect(status).toBe('applied');
  });

  it('is pending when a shipped migration is missing from the history', async () => {
    const status = await getMigrationStatus(database([done('20261218151539_init')]), shipped);
    expect(status).toBe('pending');
  });

  it('is pending when the database has never been migrated', async () => {
    expect(await getMigrationStatus(database('no history table'), shipped)).toBe('pending');
  });

  it('is failed when a migration started and never finished', async () => {
    const status = await getMigrationStatus(
      database([
        done('20261218151539_init'),
        { migration_name: '20270105090000_accounts', finished_at: null, rolled_back_at: null },
      ]),
      shipped,
    );
    expect(status).toBe('failed');
  });

  it('does not count a rolled-back attempt as applied, or as failed', async () => {
    const status = await getMigrationStatus(
      database([
        done('20261218151539_init'),
        {
          migration_name: '20270105090000_accounts',
          finished_at: null,
          rolled_back_at: new Date('2027-01-05T09:05:00Z'),
        },
      ]),
      shipped,
    );
    expect(status).toBe('pending');
  });
});

describe('listShippedMigrations', () => {
  let directory: string | undefined;

  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it('lists migration folders oldest first and ignores everything else', () => {
    directory = mkdtempSync(join(tmpdir(), 'migrations-'));
    for (const name of ['20270105090000_accounts', '20261218151539_init']) {
      mkdirSync(join(directory, name));
      writeFileSync(join(directory, name, 'migration.sql'), '-- sql');
    }
    mkdirSync(join(directory, 'empty_folder'));
    writeFileSync(join(directory, 'migration_lock.toml'), 'provider = "postgresql"');

    expect(listShippedMigrations(directory)).toEqual([
      '20261218151539_init',
      '20270105090000_accounts',
    ]);
  });

  it('returns nothing for a folder that does not exist', () => {
    expect(listShippedMigrations(join(tmpdir(), 'no-such-migrations-folder'))).toEqual([]);
  });

  it('finds the migrations shipped with this repository', () => {
    expect(listShippedMigrations().length).toBeGreaterThan(0);
  });
});
