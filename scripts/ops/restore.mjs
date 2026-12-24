// Restores one backup made by scripts/ops/backup.mjs: the database, and the pictures.
//
//   node scripts/ops/restore.mjs --from <backup folder> --database <name> \
//        [where the database server is] [where the pictures go]
//
// Where the database server is (one of):
//   --container <name>       pg_restore runs inside this Docker container (docker exec)
//   (nothing)                pg_restore and psql are on the PATH; the server's address is read
//                            from DATABASE_URL (or the variable named by --url-env), or from
//                            the standard PG* variables. Only the server is taken from it:
//                            the database to write is always the one named by --database
//
// Where the pictures go (exactly one of):
//   --media-dir <folder>         a folder on this machine
//   --media-container <name>     the folder as that container sees it (its MEDIA_DIR)
//   --no-media                   do not restore the pictures, on purpose
//
// What it does, in this order, and it stops at the first thing that is not right:
//   1. Checks the size and SHA-256 of every file of the backup against its manifest.
//   2. Refuses a database that is not empty, the names hardware_dev and hardware_test, a name
//      that looks like a live site's (prod, production, live, staging, main), and the database
//      the environment's own DATABASE_URL names; and refuses a pictures folder that is not
//      empty. Each of these needs --overwrite <the database's name>, typed out again.
//   3. With --overwrite: removes the database and makes it again, empty. Stop the API, the
//      worker and the web server first: anything still connected is disconnected.
//   4. Restores the dump in one transaction (all of it or none), then the pictures.
//
// It never touches the backup. No password is given on the command line, and none is printed.
// Check the result with scripts/ops/verify-restore.mjs.
import { createReadStream } from 'node:fs';
import { join, resolve } from 'node:path';
import { createGunzip } from 'node:zlib';
import { DUMP_FILE, MEDIA_FILE, readManifest, verifyFiles } from './lib/backup-format.mjs';
import {
  Refusal,
  checkedDatabaseName,
  existingDirectory,
  readArgs,
  readableBytes,
  run,
  say,
  secondsSince,
} from './lib/cli.mjs';
import { MEDIA_OPTIONS, mediaFrom, summariseMedia, writeMedia } from './lib/media.mjs';
import {
  databaseExists,
  runSql,
  serverFrom,
  spawnTool,
  toolVersion,
  userObjectCount,
} from './lib/postgres.mjs';

const USAGE = `
Usage: node scripts/ops/restore.mjs --from <backup folder> --database <name> [--container <name>]
         (--media-dir <folder> | --media-container <name> | --no-media)
         [--overwrite <name>] [--url-env <NAME>] [--db-user <name>] [--json]

--overwrite <name> must repeat the name given to --database. It is needed to restore into a
database that is not empty, into a pictures folder that is not empty, or into a database whose
name is protected (hardware_dev, hardware_test, anything that looks like a live site).`;

/** Never restored into, whatever is said: PostgreSQL's own databases. */
const NEVER = new Set(['postgres', 'template0', 'template1']);
/** The development and the shared test database of this project. */
const PROJECT_DATABASES = new Set(['hardware_dev', 'hardware_test']);
/** A name that reads like a site people use. */
const LOOKS_LIVE = /(^|_)(prod|production|live|staging|stage|main|primary)(_|$)/i;

/** Why a name needs --overwrite, or undefined when it does not. */
function protectionOf(database, server) {
  if (PROJECT_DATABASES.has(database)) return "it is one of this project's working databases";
  if (LOOKS_LIVE.test(database)) return "its name looks like a live site's";
  if (server.kind === 'direct' && server.database === database) {
    return "it is the database the environment's own address names";
  }
  return undefined;
}

function majorOf(versionLine) {
  const match = /(\d+)(?:\.\d+)?/.exec(versionLine.replace(/^.*\)\s*/, ''));
  return match === null ? Number.NaN : Number(match[1]);
}

/** Runs pg_restore: from standard input in a container, from the file otherwise. */
async function restoreDump(server, database, file) {
  const args = [
    '-d',
    database,
    '--exit-on-error',
    '--single-transaction',
    '--no-owner',
    '--no-privileges',
  ];
  const viaStdin = server.kind === 'container';
  const child = spawnTool(server, 'pg_restore', viaStdin ? args : [...args, file], {
    interactive: viaStdin,
  });
  const errors = [];
  child.stderr.on('data', (chunk) => errors.push(chunk));
  child.stdout.resume();
  child.stdin.on('error', () => {});
  if (viaStdin) createReadStream(file).pipe(child.stdin);
  else child.stdin.end();

  const code = await new Promise((resolvePromise, reject) => {
    child.on('error', (error) =>
      reject(
        error.code === 'ENOENT'
          ? new Refusal('pg_restore (or docker) was not found on the PATH.')
          : error,
      ),
    );
    child.on('close', resolvePromise);
  });
  if (code !== 0) {
    const said = Buffer.concat(errors)
      .toString('utf8')
      .trim()
      .split(/\r?\n/)
      .slice(0, 8)
      .join('\n');
    throw new Refusal(
      `pg_restore failed (exit ${code ?? 1}) on ${server.label}. Nothing was restored: it runs in one transaction.\n${said}`,
    );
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
      overwrite: { type: 'string' },
      json: { type: 'boolean', default: false },
      ...MEDIA_OPTIONS,
    },
    USAGE,
  );
  if (values.from === undefined) throw new Refusal(`--from <backup folder> is required.\n${USAGE}`);
  if (values.database === undefined) {
    throw new Refusal(`--database <name> is required: say which database to write.\n${USAGE}`);
  }
  const from = existingDirectory(values.from, 'The backup folder (--from)');
  const database = checkedDatabaseName(values.database, '--database');
  if (NEVER.has(database)) {
    throw new Refusal(
      `"${database}" is one of PostgreSQL's own databases and is never restored into.`,
    );
  }
  if (values.overwrite !== undefined && values.overwrite !== database) {
    throw new Refusal(
      `--overwrite must repeat the database's name exactly ("${database}"). Nothing was changed.`,
    );
  }
  const mayOverwrite = values.overwrite === database;
  const started = performance.now();

  // 1. The backup itself, before anything is touched.
  const manifest = await readManifest(from);
  say(`Backup ${manifest.name}, taken ${manifest.createdAt} from "${manifest.source.database}"`);
  const verifyStarted = performance.now();
  for (const file of await verifyFiles(from, manifest)) {
    say(`  ${file.name.padEnd(14)}  ${readableBytes(file.bytes)}  SHA-256 matches the manifest`);
  }
  const verifySeconds = secondsSince(verifyStarted);

  // 2. Everything that could refuse, before anything is written.
  const server = await serverFrom({
    container: values.container,
    urlEnv: values['url-env'],
    dbUser: values['db-user'],
  });
  const media = await mediaFrom(values);

  const protection = protectionOf(database, server);
  if (protection !== undefined && !mayOverwrite) {
    throw new Refusal(
      `Refused: "${database}" is protected (${protection}). To restore into it all the same, add --overwrite ${database}. Nothing was changed.`,
    );
  }

  const pgRestoreVersion = await toolVersion(server, 'pg_restore');
  if (majorOf(pgRestoreVersion) < majorOf(manifest.tools.pgDump)) {
    throw new Refusal(
      `The backup was made with ${manifest.tools.pgDump}, and this pg_restore is ${pgRestoreVersion}. Use a pg_restore of the same or a newer version. Nothing was changed.`,
    );
  }

  const exists = await databaseExists(server, database);
  const objects = exists ? await userObjectCount(server, database) : 0;
  if (objects > 0 && !mayOverwrite) {
    throw new Refusal(
      `Refused: the database "${database}" on ${server.label} is not empty (${objects} tables, indexes and functions). To replace it, add --overwrite ${database}. Nothing was changed.`,
    );
  }

  const backupHasMedia = manifest.media?.included === true;
  let mediaBefore;
  if (backupHasMedia && media.kind !== 'none') {
    mediaBefore = await summariseMedia(media);
    if (mediaBefore.entries > 0 && !mayOverwrite) {
      throw new Refusal(
        `Refused: the pictures folder (${media.label}) is not empty (${mediaBefore.entries} files). To write into it, add --overwrite ${database}. Nothing was changed.`,
      );
    }
  }

  // 3. An empty database of that name.
  say(`Restoring into database "${database}" on ${server.label}`);
  const databaseStarted = performance.now();
  if (exists && objects > 0) {
    await runSql(
      server,
      'postgres',
      `DROP DATABASE "${database}" WITH (FORCE);`,
      'Removing the database that was there',
    );
    say(`  removed the database that was there (${objects} tables, indexes and functions)`);
  }
  if (!exists || objects > 0) {
    await runSql(
      server,
      'postgres',
      `CREATE DATABASE "${database}" TEMPLATE template0;`,
      'Making the database',
    );
  }

  // 4. The dump, then the pictures.
  await restoreDump(server, database, join(from, DUMP_FILE));
  // The dump carries no planner statistics; without them the first queries are slow.
  await runSql(server, database, 'ANALYZE;', 'ANALYZE');
  const databaseSeconds = secondsSince(databaseStarted);
  say(`  database restored in ${databaseSeconds} s`);

  let mediaSeconds = 0;
  let mediaResult = { restored: false, reason: 'the backup holds no pictures' };
  if (backupHasMedia && media.kind === 'none') {
    mediaResult = { restored: false, reason: 'left out (--no-media)' };
    say(
      `  pictures NOT restored (--no-media): the backup holds ${manifest.media.pictures}. Products show without them until they are.`,
    );
  } else if (backupHasMedia) {
    const mediaStarted = performance.now();
    const archive = resolve(from, MEDIA_FILE);
    const summary = await writeMedia(media, () => createReadStream(archive).pipe(createGunzip()), {
      overwrite: mayOverwrite,
    });
    mediaSeconds = secondsSince(mediaStarted);
    mediaResult = {
      restored: true,
      pictures: summary.entries,
      pictureBytes: summary.bytes,
      alreadyThere: mediaBefore?.entries ?? 0,
    };
    say(
      `  pictures restored: ${summary.entries}, into ${media.label} in ${mediaSeconds} s${
        (mediaBefore?.entries ?? 0) > 0
          ? ` (${mediaBefore.entries} files were already there; any with a name from the backup was replaced, the others were left)`
          : ''
      }`,
    );
  } else {
    say('  the backup holds no pictures (it was made with --no-media)');
  }

  const result = {
    backup: manifest.name,
    database,
    server: server.label,
    replacedExisting: exists && objects > 0,
    media: mediaResult,
    seconds: {
      verifyBackup: verifySeconds,
      database: databaseSeconds,
      media: mediaSeconds,
      total: secondsSince(started),
    },
  };
  say(
    `Restore complete in ${result.seconds.total} s. Check it with scripts/ops/verify-restore.mjs.`,
  );
  if (values.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return 0;
}

run(main);
