// Checks a restored database against the backup it came from, and optionally against the
// database the backup was taken of.
//
//   node scripts/ops/verify-restore.mjs --from <backup folder> --database <restored name> \
//        [where the restored database is] [where the restored pictures are]
//
// Where the restored database is: --container <name>, or nothing for the address in
// DATABASE_URL (or --url-env), as in restore.mjs.
// Where the restored pictures are: --media-dir, --media-container or --no-media.
//
// To compare with the source as it is now as well (only meaningful when nothing has been
// written to the source since the backup):
//   --source-container <name> --source-database <name>
//   or --source-url-env <NAME> [--source-database <name>]
//
// What is compared:
//   tables       the same tables, and the same number of rows in every one. The manifest's
//                counts were taken in the same view of the data as the dump
//   content      a fingerprint of every table's rows, when the backup was made with --digests
//   sequences    every sequence stands where it stood
//   migrations   the same migrations, with the same checksums, all finished
//   stock        what StockService.reconcile checks in the application: every stock record's
//                figures are the sums of its history and of its holds in force. The restored
//                copy must have the same totals as the backup and no difference
//   pictures     every picture of the archive is in the folder, with the same content
//
// Exit code 0: everything agrees. 1: something does not; each difference is named.
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { MEDIA_FILE, readManifest } from './lib/backup-format.mjs';
import {
  Refusal,
  checkedDatabaseName,
  existingDirectory,
  readArgs,
  run,
  say,
  secondsSince,
} from './lib/cli.mjs';
import { MEDIA_OPTIONS, mediaFrom, summariseMedia } from './lib/media.mjs';
import { describeQuietDatabase, serverFrom } from './lib/postgres.mjs';
import { readTar } from './lib/tar.mjs';

const USAGE = `
Usage: node scripts/ops/verify-restore.mjs --from <backup folder> --database <restored name>
         [--container <name>] (--media-dir <folder> | --media-container <name> | --no-media)
         [--source-container <name>] [--source-database <name>] [--source-url-env <NAME>]
         [--url-env <NAME>] [--db-user <name>] [--json]`;

/** Compares two descriptions made by `describeDatabase`. Returns the checks, each with its differences. */
function compare(expected, actual, { expectedName, actualName }) {
  const checks = [];

  // Tables and their row counts.
  const tableDifferences = [];
  const names = new Set([...Object.keys(expected.tables), ...Object.keys(actual.tables)]);
  for (const table of [...names].sort()) {
    const want = expected.tables[table];
    const have = actual.tables[table];
    if (want === undefined) tableDifferences.push(`${table}: only in ${actualName} (${have} rows)`);
    else if (have === undefined)
      tableDifferences.push(
        `${table}: missing from ${actualName} (${want} rows in ${expectedName})`,
      );
    else if (want !== have)
      tableDifferences.push(`${table}: ${want} rows in ${expectedName}, ${have} in ${actualName}`);
  }
  checks.push({
    name: 'tables',
    passed: tableDifferences.length === 0,
    summary: `${expected.tableCount} tables, ${expected.rowsTotal} rows in ${expectedName}; ${actual.tableCount} tables, ${actual.rowsTotal} rows in ${actualName}`,
    differences: tableDifferences,
  });

  // Content, when both sides have fingerprints.
  if (expected.digests !== undefined && actual.digests !== undefined) {
    const digestDifferences = Object.keys(expected.digests)
      .filter((table) => actual.digests[table] !== expected.digests[table])
      .map((table) => `${table}: the rows are not the same`);
    checks.push({
      name: 'content',
      passed: digestDifferences.length === 0,
      summary: `fingerprints of ${Object.keys(expected.digests).length} tables' rows`,
      differences: digestDifferences,
    });
  }

  // Sequences.
  const sequenceDifferences = [];
  for (const sequence of new Set([
    ...Object.keys(expected.sequences),
    ...Object.keys(actual.sequences),
  ])) {
    if (String(expected.sequences[sequence]) !== String(actual.sequences[sequence])) {
      sequenceDifferences.push(
        `${sequence}: ${expected.sequences[sequence] ?? 'absent'} in ${expectedName}, ${actual.sequences[sequence] ?? 'absent'} in ${actualName}`,
      );
    }
  }
  checks.push({
    name: 'sequences',
    passed: sequenceDifferences.length === 0,
    summary: `${Object.keys(expected.sequences).length} sequences`,
    differences: sequenceDifferences,
  });

  // Migrations.
  const migrationDifferences = [];
  const line = (row) =>
    `${row.name} ${row.checksum} finished=${row.finished} rolledBack=${row.rolledBack}`;
  const want = expected.migrations.map(line);
  const have = new Set(actual.migrations.map(line));
  for (const entry of want) {
    if (!have.has(entry))
      migrationDifferences.push(`missing or different in ${actualName}: ${entry.split(' ')[0]}`);
  }
  const wanted = new Set(want);
  for (const entry of have) {
    if (!wanted.has(entry))
      migrationDifferences.push(`only in ${actualName}, or different: ${entry.split(' ')[0]}`);
  }
  const unfinished = actual.migrations.filter((row) => !row.finished || row.rolledBack);
  for (const row of unfinished)
    migrationDifferences.push(`not finished in ${actualName}: ${row.name}`);
  checks.push({
    name: 'migrations',
    passed:
      migrationDifferences.length === 0 &&
      actual.migrationsTablePresent === expected.migrationsTablePresent,
    summary: `${expected.migrationCount} applied in ${expectedName}, ${actual.migrationCount} in ${actualName}`,
    differences: migrationDifferences,
  });

  // The stock invariant.
  const stockDifferences = [];
  if (expected.stock.checked !== actual.stock.checked) {
    stockDifferences.push(`the stock tables are in one and not in the other`);
  } else if (actual.stock.checked) {
    for (const key of ['records', 'onHand', 'reserved', 'movements', 'heldByActiveReservations']) {
      if (String(expected.stock[key]) !== String(actual.stock[key])) {
        stockDifferences.push(
          `${key}: ${expected.stock[key]} in ${expectedName}, ${actual.stock[key]} in ${actualName}`,
        );
      }
    }
    if (actual.stock.differences !== 0) {
      stockDifferences.push(
        expected.stock.differences === actual.stock.differences
          ? `stock records that do not agree with their history: ${actual.stock.differences}, and as many in ${expectedName}: the copy is faithful and the data was already unsound`
          : `stock records that do not agree with their history: ${actual.stock.differences} in ${actualName}, ${expected.stock.differences} in ${expectedName}`,
      );
    }
  }
  checks.push({
    name: 'stock',
    passed: stockDifferences.length === 0,
    summary: actual.stock.checked
      ? `${actual.stock.records} stock records, ${actual.stock.onHand} packs on hand, ${actual.stock.reserved} reserved, ${actual.stock.movements} movements, ${actual.stock.differences} that do not agree with their history`
      : 'no stock tables in this database: not checked',
    differences: stockDifferences,
  });

  return checks;
}

function report(title, checks) {
  say(title);
  for (const check of checks) {
    say(`  ${check.passed ? 'ok  ' : 'FAIL'}  ${check.name.padEnd(10)}  ${check.summary}`);
    for (const difference of check.differences.slice(0, 20)) say(`          - ${difference}`);
    if (check.differences.length > 20) say(`          - and ${check.differences.length - 20} more`);
  }
}

async function main() {
  const values = readArgs(
    {
      from: { type: 'string' },
      database: { type: 'string' },
      container: { type: 'string' },
      'url-env': { type: 'string' },
      'db-user': { type: 'string' },
      'source-container': { type: 'string' },
      'source-database': { type: 'string' },
      'source-url-env': { type: 'string' },
      json: { type: 'boolean', default: false },
      ...MEDIA_OPTIONS,
    },
    USAGE,
  );
  if (values.from === undefined || values.database === undefined) {
    throw new Refusal(
      `--from <backup folder> and --database <restored name> are required.\n${USAGE}`,
    );
  }
  const from = existingDirectory(values.from, 'The backup folder (--from)');
  const database = checkedDatabaseName(values.database, '--database');
  const manifest = await readManifest(from);
  const server = await serverFrom({
    container: values.container,
    urlEnv: values['url-env'],
    dbUser: values['db-user'],
  });
  const media = await mediaFrom(values);
  const started = performance.now();

  say(`Verifying "${database}" on ${server.label} against backup ${manifest.name}`);
  const withDigests = manifest.snapshot.digests !== undefined;
  const restored = await describeQuietDatabase(server, database, { digests: withDigests });

  const sections = [];
  const againstBackup = compare(manifest.snapshot, restored, {
    expectedName: 'the backup',
    actualName: 'the restored copy',
  });
  if (!withDigests) {
    againstBackup.push({
      name: 'content',
      passed: true,
      summary: 'not compared: the backup was made without --digests',
      differences: [],
    });
  }

  // The pictures.
  if (manifest.media?.included !== true) {
    againstBackup.push({
      name: 'pictures',
      passed: true,
      summary: 'the backup holds none (--no-media)',
      differences: [],
    });
  } else if (media.kind === 'none') {
    againstBackup.push({
      name: 'pictures',
      passed: true,
      summary: `not compared (--no-media); the backup holds ${manifest.media.pictures}`,
      differences: [],
    });
  } else {
    const archive = await readTar(createReadStream(join(from, MEDIA_FILE)).pipe(createGunzip()));
    const there = await summariseMedia(media);
    const present = new Set(there.lines);
    const missing = archive.lines.filter((entry) => !present.has(entry));
    const differences = missing.map(
      (entry) => `missing or changed: ${entry.split('  ').slice(2).join('  ')}`,
    );
    if (archive.listDigest !== manifest.media.listDigest) {
      differences.push('the archive does not hold the files the manifest lists');
    }
    againstBackup.push({
      name: 'pictures',
      passed: differences.length === 0,
      summary: `${archive.entries} in the backup, ${there.entries} in ${media.label}${there.entries > archive.entries ? ` (${there.entries - archive.entries} more than the backup holds)` : ''}`,
      differences,
    });
  }
  report('Against the backup:', againstBackup);
  sections.push({ against: 'backup', checks: againstBackup });

  // Optionally, the source as it is now.
  const wantsSource =
    values['source-container'] !== undefined || values['source-url-env'] !== undefined;
  if (wantsSource) {
    const sourceServer = await serverFrom({
      container: values['source-container'],
      urlEnv: values['source-url-env'],
      dbUser: values['db-user'],
    });
    const sourceDatabase = checkedDatabaseName(
      values['source-database'] ?? sourceServer.database ?? manifest.source.database,
      '--source-database',
    );
    const source = await describeQuietDatabase(sourceServer, sourceDatabase, {
      digests: withDigests,
    });
    const againstSource = compare(source, restored, {
      expectedName: `the source ("${sourceDatabase}" now)`,
      actualName: 'the restored copy',
    });
    report(
      `Against the source as it is now ("${sourceDatabase}" on ${sourceServer.label}):`,
      againstSource,
    );
    sections.push({ against: 'source', database: sourceDatabase, checks: againstSource });
  } else if (values['source-database'] !== undefined) {
    throw new Refusal(
      '--source-database needs --source-container or --source-url-env to say where it is.',
    );
  }

  const failed = sections.flatMap((section) => section.checks).filter((check) => !check.passed);
  const seconds = secondsSince(started);
  say(
    failed.length === 0
      ? `Verified in ${seconds} s: the restored copy agrees with ${wantsSource ? 'the backup and with the source' : 'the backup'}.`
      : `NOT verified (${seconds} s): ${failed.length} check${failed.length === 1 ? '' : 's'} failed (${[...new Set(failed.map((check) => check.name))].join(', ')}).`,
  );
  if (values.json) {
    process.stdout.write(
      `${JSON.stringify({ backup: manifest.name, database, server: server.label, verified: failed.length === 0, seconds, sections }, null, 2)}\n`,
    );
  }
  return failed.length === 0 ? 0 : 1;
}

run(main);
