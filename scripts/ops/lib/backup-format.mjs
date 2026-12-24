// What a backup made by scripts/ops/backup.mjs looks like on disk, and how it is checked.
//
//   <out>/<database>-<UTC time>/
//     manifest.json    when, which database, what it held, and the size and SHA-256 of:
//     database.dump    pg_dump, custom format, compressed
//     media.tar.gz     the pictures' folder (absent when the backup was made with --no-media)
//
// A folder whose name ends in ".partial" is a backup that did not finish. It has no manifest
// and is never used.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Refusal } from './cli.mjs';

export const MANIFEST_FILE = 'manifest.json';
export const DUMP_FILE = 'database.dump';
export const MEDIA_FILE = 'media.tar.gz';

/** How a finished backup's folder is named: `<database>-<UTC time>`. */
export const BACKUP_FOLDER = /^([A-Za-z_][A-Za-z0-9_]*)-(\d{8}T\d{6}Z)$/;

/** The time in a backup folder's name, as milliseconds, or NaN. */
export function timeOfBackupName(name) {
  const match = BACKUP_FOLDER.exec(name);
  if (match === null) return Number.NaN;
  const time = match[2];
  return Date.parse(
    `${time.slice(0, 4)}-${time.slice(4, 6)}-${time.slice(6, 8)}T${time.slice(9, 11)}:${time.slice(11, 13)}:${time.slice(13, 15)}Z`,
  );
}

/** Reads and checks the shape of a backup's manifest. */
export async function readManifest(directory) {
  const path = join(resolve(directory), MANIFEST_FILE);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Refusal(`Not a finished backup (no ${MANIFEST_FILE}): ${resolve(directory)}`);
    }
    throw new Refusal(`The manifest cannot be read: ${path}`);
  }
  if (manifest?.format !== 1 || typeof manifest.files?.[DUMP_FILE]?.sha256 !== 'string') {
    throw new Refusal(`The manifest is not one these scripts wrote: ${path}`);
  }
  return manifest;
}

async function sha256Of(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * Compares every file the manifest lists with what is on disk: its size, then its SHA-256.
 * Throws at the first one that differs. Returns the files that were checked.
 */
export async function verifyFiles(directory, manifest) {
  const checked = [];
  for (const [name, expected] of Object.entries(manifest.files)) {
    if (name !== DUMP_FILE && name !== MEDIA_FILE) {
      throw new Refusal(`The manifest lists a file these scripts do not know: ${name}`);
    }
    const path = join(resolve(directory), name);
    let size;
    try {
      ({ size } = await stat(path));
    } catch {
      throw new Refusal(`The backup is incomplete: ${name} is missing.`);
    }
    if (size !== expected.bytes) {
      throw new Refusal(
        `The backup is damaged: ${name} is ${size} bytes, and the manifest says ${expected.bytes}.`,
      );
    }
    const actual = await sha256Of(path);
    if (actual !== expected.sha256) {
      throw new Refusal(
        `The backup is damaged: the SHA-256 of ${name} is not the one in the manifest.`,
      );
    }
    checked.push({ name, bytes: size, sha256: actual });
  }
  return checked;
}

/**
 * The finished backups in a folder, oldest first: `{ name, directory, takenAt, database }`.
 * `database` narrows the list to one database's backups.
 */
export async function listBackups(out, database) {
  let entries;
  try {
    entries = await readdir(resolve(out), { withFileTypes: true });
  } catch {
    throw new Refusal(`The backup folder does not exist: ${resolve(out)}`);
  }
  const found = [];
  for (const entry of entries) {
    const match = BACKUP_FOLDER.exec(entry.name);
    if (!entry.isDirectory() || match === null) continue;
    if (database !== undefined && match[1] !== database) continue;
    try {
      await stat(join(resolve(out), entry.name, MANIFEST_FILE));
    } catch {
      continue; // no manifest: not a finished backup
    }
    found.push({
      name: entry.name,
      directory: join(resolve(out), entry.name),
      takenAt: timeOfBackupName(entry.name),
      database: match[1],
    });
  }
  return found.sort((a, b) => a.takenAt - b.takenAt || (a.name < b.name ? -1 : 1));
}
