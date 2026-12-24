// Makes one backup: a compressed pg_dump of one database (custom format), an archive of the
// folder of uploaded pictures, and a manifest that says what is in it.
//
//   node scripts/ops/backup.mjs --out <folder> [where the database is] [where the pictures are]
//
// Where the database is (one of):
//   --container <name>       pg_dump runs inside this Docker container (docker exec)
//   (nothing)                pg_dump is on the PATH; the address is read from the environment
//                            variable DATABASE_URL (or the one named by --url-env), or from
//                            the standard PG* variables
//   --database <name>        the database to copy; needed with --container, otherwise the one
//                            the address names
//
// Where the pictures are (exactly one of):
//   --media-dir <folder>         a folder on this machine (MEDIA_DIR of the API)
//   --media-container <name>     the folder as that container sees it (its MEDIA_DIR)
//   --no-media                   leave the pictures out, on purpose
//
// Other options:
//   --out <folder>           where backups are kept; each run makes a folder of its own in
//                            it. Must be outside the repository
//   --digests                also record a fingerprint of every table's content, so that a
//                            restore can be compared row for row (reads every row once more)
//   --compress <method>      passed to pg_dump --compress (default 6, which is gzip level 6)
//   --prune-days <n>         afterwards, remove finished backups of this database in --out
//                            that are older than n days. The newest is always kept
//   --json                   print the manifest on standard output
//
// The counts in the manifest are taken in the same view of the data as the dump itself
// (`pg_export_snapshot`), so they describe exactly what the dump holds even while the store is
// taking orders. The database is only read: the session is opened READ ONLY.
//
// No password is given on the command line, and none is printed. Exit code 0 means the backup
// is complete and its manifest is written; anything else means there is no backup.
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import {
  Refusal,
  checkedDatabaseName,
  outsideRepository,
  readArgs,
  readableBytes,
  run,
  say,
  secondsSince,
  stamp,
} from './lib/cli.mjs';
import { DUMP_FILE, MANIFEST_FILE, MEDIA_FILE, listBackups } from './lib/backup-format.mjs';
import { MEDIA_OPTIONS, mediaFrom, mediaTarStream } from './lib/media.mjs';
import {
  SnapshotSession,
  describeDatabase,
  serverFrom,
  spawnTool,
  toolVersion,
} from './lib/postgres.mjs';
import { readTar } from './lib/tar.mjs';

const USAGE = `
Usage: node scripts/ops/backup.mjs --out <folder> [--container <name>] [--database <name>]
         (--media-dir <folder> | --media-container <name> | --no-media)
         [--digests] [--compress <method>] [--prune-days <n>] [--url-env <NAME>] [--db-user <name>] [--json]

Without --container, pg_dump and psql must be on the PATH and the address of the database is
read from DATABASE_URL (or the variable named by --url-env).`;

/** Writes what pg_dump prints into a file, and returns its size and SHA-256. */
async function dumpDatabase(server, database, snapshot, compress, file) {
  const child = spawnTool(server, 'pg_dump', [
    '-d',
    database,
    '--format=custom',
    `--compress=${compress}`,
    `--snapshot=${snapshot}`,
    // Do not wait for ever behind a migration that holds a table.
    '--lock-wait-timeout=60000',
  ]);
  child.stdin.end();
  const hash = createHash('sha256');
  let bytes = 0;
  const errors = [];
  child.stderr.on('data', (chunk) => errors.push(chunk));
  child.stdout.on('data', (chunk) => {
    hash.update(chunk);
    bytes += chunk.length;
  });
  const out = createWriteStream(file, { flags: 'wx' });
  child.stdout.pipe(out);
  const [code] = await Promise.all([
    new Promise((resolve, reject) => {
      child.on('error', (error) =>
        reject(
          error.code === 'ENOENT'
            ? new Refusal('pg_dump (or docker) was not found on the PATH.')
            : error,
        ),
      );
      child.on('close', resolve);
    }),
    finished(out),
  ]);
  if (code !== 0) {
    const said = Buffer.concat(errors)
      .toString('utf8')
      .trim()
      .split(/\r?\n/)
      .slice(0, 6)
      .join('\n');
    throw new Refusal(`pg_dump failed (exit ${code ?? 1}) on ${server.label}:\n${said}`);
  }
  if (bytes === 0) throw new Refusal('pg_dump wrote nothing.');
  return { bytes, sha256: hash.digest('hex') };
}

/** Archives the pictures into a gzipped tar, and returns its size, SHA-256 and contents. */
async function archiveMedia(media, file) {
  const { stream, done, missing } = mediaTarStream(media);
  const gzip = createGzip({ level: 6 });
  const hash = createHash('sha256');
  let bytes = 0;
  gzip.on('data', (chunk) => {
    hash.update(chunk);
    bytes += chunk.length;
  });
  const out = createWriteStream(file, { flags: 'wx' });
  gzip.pipe(out);

  // The same bytes go to the file and through our own reader, which counts the pictures and
  // refuses an archive that holds anything but plain files.
  async function* through() {
    for await (const chunk of stream) {
      if (!gzip.write(chunk)) await once(gzip, 'drain');
      yield chunk;
    }
    gzip.end();
  }
  const [summary] = await Promise.all([readTar(through()), done]);
  await finished(out);
  return {
    bytes,
    sha256: hash.digest('hex'),
    pictures: summary.entries,
    pictureBytes: summary.bytes,
    listDigest: summary.listDigest,
    folderMissing: missing,
  };
}

/** Removes finished backups of `database` in `out` older than `days`; never the newest. */
async function prune(out, database, days) {
  const cutoff = Date.now() - days * 86_400_000;
  const backups = await listBackups(out, database);
  backups.pop(); // the newest stays whatever its age
  const removed = [];
  for (const backup of backups) {
    if (Number.isFinite(backup.takenAt) && backup.takenAt < cutoff) {
      await rm(backup.directory, { recursive: true, force: true });
      removed.push(backup.name);
    }
  }
  return removed;
}

async function main() {
  const values = readArgs(
    {
      out: { type: 'string' },
      database: { type: 'string' },
      container: { type: 'string' },
      'url-env': { type: 'string' },
      'db-user': { type: 'string' },
      digests: { type: 'boolean', default: false },
      compress: { type: 'string', default: '6' },
      'prune-days': { type: 'string' },
      json: { type: 'boolean', default: false },
      ...MEDIA_OPTIONS,
    },
    USAGE,
  );
  if (values.out === undefined) throw new Refusal(`--out <folder> is required.\n${USAGE}`);
  const out = outsideRepository(values.out, 'The backup folder (--out)');
  if (!/^[a-z0-9:]{1,20}$/.test(values.compress)) {
    throw new Refusal('--compress takes what pg_dump --compress takes, for example 6 or zstd:6.');
  }
  let pruneDays;
  if (values['prune-days'] !== undefined) {
    pruneDays = Number(values['prune-days']);
    if (!Number.isInteger(pruneDays) || pruneDays < 1) {
      throw new Refusal('--prune-days takes a whole number of days, at least 1.');
    }
  }

  const server = await serverFrom({
    container: values.container,
    urlEnv: values['url-env'],
    dbUser: values['db-user'],
  });
  const database = checkedDatabaseName(values.database ?? server.database ?? '', '--database');
  const media = await mediaFrom(values);

  const started = performance.now();
  const startedAt = new Date();
  const name = `${database}-${stamp(startedAt)}`;
  const work = join(out, `${name}.partial`);
  const final = join(out, name);
  await mkdir(work, { recursive: true });

  try {
    say(`Backing up database "${database}" on ${server.label}`);
    const pgDumpVersion = await toolVersion(server, 'pg_dump');

    // --- The database ---------------------------------------------------------------------
    const databaseStarted = performance.now();
    const session = await SnapshotSession.open(server, database);
    let dump;
    let described;
    try {
      dump = await dumpDatabase(
        server,
        database,
        session.snapshot,
        values.compress,
        join(work, DUMP_FILE),
      );
      const dumpSeconds = secondsSince(databaseStarted);
      say(`  database.dump   ${readableBytes(dump.bytes)} in ${dumpSeconds} s`);
      const describeStarted = performance.now();
      described = await describeDatabase((select) => session.rows(select), {
        digests: values.digests,
      });
      dump.seconds = dumpSeconds;
      described.seconds = secondsSince(describeStarted);
    } finally {
      await session.close();
    }
    say(
      `  counted         ${described.tableCount} tables, ${described.rowsTotal} rows, ${described.migrationCount} migrations in ${described.seconds} s`,
    );

    // --- The pictures ---------------------------------------------------------------------
    // After the database, so that every picture the dump names is in the archive (a picture
    // uploaded in between is in the archive and merely unused by the dump).
    let mediaFile;
    let mediaSeconds = 0;
    if (media.kind !== 'none') {
      const mediaStarted = performance.now();
      mediaFile = await archiveMedia(media, join(work, MEDIA_FILE));
      mediaSeconds = secondsSince(mediaStarted);
      say(
        `  media.tar.gz    ${readableBytes(mediaFile.bytes)}, ${mediaFile.pictures} pictures in ${mediaSeconds} s${mediaFile.folderMissing ? ' (the folder does not exist yet: no picture was ever uploaded)' : ''}`,
      );
    } else {
      say('  pictures        left out (--no-media)');
    }

    // --- The manifest ---------------------------------------------------------------------
    const { seconds: describeSeconds, ...snapshot } = described;
    const manifest = {
      format: 1,
      createdAt: startedAt.toISOString(),
      name,
      source: { database, server: server.label, serverVersion: snapshot.serverVersion },
      tools: { pgDump: pgDumpVersion, node: process.version, compress: values.compress },
      snapshot: { takenAt: session.takenAt, ...snapshot },
      media:
        media.kind === 'none'
          ? { included: false }
          : {
              included: true,
              from: media.kind === 'container' ? `container ${media.container}` : 'folder',
              pictures: mediaFile.pictures,
              pictureBytes: mediaFile.pictureBytes,
              listDigest: mediaFile.listDigest,
              folderMissing: mediaFile.folderMissing,
            },
      files: {
        [DUMP_FILE]: { bytes: dump.bytes, sha256: dump.sha256 },
        ...(mediaFile === undefined
          ? {}
          : { [MEDIA_FILE]: { bytes: mediaFile.bytes, sha256: mediaFile.sha256 } }),
      },
      seconds: {
        dump: dump.seconds,
        count: describeSeconds,
        media: mediaSeconds,
        total: secondsSince(started),
      },
    };
    const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
    await writeFile(join(work, MANIFEST_FILE), manifestText, { flag: 'wx' });
    await rename(work, final);

    say(`Backup complete in ${manifest.seconds.total} s: ${final}`);
    say(`  manifest.json   sha256 ${createHash('sha256').update(manifestText).digest('hex')}`);

    if (pruneDays !== undefined) {
      const removed = await prune(out, database, pruneDays);
      say(
        removed.length === 0
          ? `  pruned          nothing is older than ${pruneDays} days`
          : `  pruned          ${removed.length} older than ${pruneDays} days: ${removed.join(', ')}`,
      );
    }
    if (values.json) process.stdout.write(manifestText);
    return 0;
  } catch (error) {
    // Half a backup must never look like one.
    await rm(work, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

run(main);
