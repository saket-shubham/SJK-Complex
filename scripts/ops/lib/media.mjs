// The folder of uploaded product pictures (MEDIA_DIR), read and written as a tar stream.
// Like the database, it can be reached in two ways:
//
//   --media-dir <folder>         a folder on this machine
//   --media-container <name>     the folder as a Docker container sees it (its MEDIA_DIR, or
//                                --media-path). A short-lived helper container is started from
//                                the same image with the same volumes, so this works whether
//                                the named container is running or stopped.
//   --no-media                   leave the pictures out, said on purpose
//
// One of the three must be given: a copy of the database without its pictures shows products
// without them, and nobody should make such a copy by forgetting an option.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Refusal, checkedContainerName } from './cli.mjs';
import { extractTar, readTar, tarStreamOf } from './tar.mjs';

export const MEDIA_OPTIONS = {
  'media-dir': { type: 'string' },
  'media-container': { type: 'string' },
  'media-path': { type: 'string' },
  'no-media': { type: 'boolean', default: false },
};

function docker(args, { input } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const out = [];
    const err = [];
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => err.push(chunk));
    child.on('error', (error) =>
      reject(error.code === 'ENOENT' ? new Refusal('"docker" was not found on the PATH.') : error),
    );
    child.on('close', (code) =>
      resolvePromise({
        code: code ?? 1,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      }),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

/** Works out where the pictures are from a script's options. */
export async function mediaFrom(values) {
  const chosen = [
    values['media-dir'] !== undefined,
    values['media-container'] !== undefined,
    values['no-media'] === true,
  ].filter(Boolean).length;
  if (chosen !== 1) {
    throw new Refusal(
      'Say where the pictures are with exactly one of: --media-dir <folder>, --media-container <name>, --no-media.',
    );
  }
  if (values['no-media']) return { kind: 'none', label: 'left out (--no-media)' };

  if (values['media-dir'] !== undefined) {
    const directory = resolve(values['media-dir']);
    return { kind: 'directory', directory, label: directory };
  }

  const container = checkedContainerName(values['media-container'], 'The media container');
  const inspected = await docker([
    'inspect',
    '--format',
    '{{.Image}}{{"\\n"}}{{range .Config.Env}}{{println .}}{{end}}',
    container,
  ]);
  if (inspected.code !== 0) {
    throw new Refusal(
      `The container "${container}" was not found: ${inspected.stderr.trim().split('\n')[0]}`,
    );
  }
  const [image, ...environment] = inspected.stdout.split(/\r?\n/).map((line) => line.trim());
  const fromEnvironment = environment
    .find((line) => line.startsWith('MEDIA_DIR='))
    ?.slice('MEDIA_DIR='.length);
  const path = values['media-path'] ?? fromEnvironment;
  if (path === undefined) {
    throw new Refusal(
      `The container "${container}" has no MEDIA_DIR setting. Give the folder with --media-path.`,
    );
  }
  if (!/^\/[A-Za-z0-9_.\-/]{1,200}$/.test(path) || path.split('/').includes('..')) {
    throw new Refusal(
      'The media folder in a container must be an absolute path of plain characters.',
    );
  }
  return { kind: 'container', container, image, path, label: `${path} in container ${container}` };
}

/** Starts the helper container that runs `tar` beside the named container's volumes. */
function helper(media, { write, tarArgs }) {
  return spawn(
    'docker',
    [
      'run',
      '--rm',
      ...(write ? ['-i'] : []),
      '--network',
      'none',
      '--volumes-from',
      write ? media.container : `${media.container}:ro`,
      '--entrypoint',
      'tar',
      media.image,
      '-C',
      media.path,
      ...tarArgs,
    ],
    { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
  );
}

function exitOf(child, what) {
  const err = [];
  child.stderr.on('data', (chunk) => err.push(chunk));
  return new Promise((resolvePromise, reject) => {
    child.on('error', (error) =>
      reject(error.code === 'ENOENT' ? new Refusal('"docker" was not found on the PATH.') : error),
    );
    child.on('close', (code) => {
      if (code === 0) resolvePromise();
      else {
        const said = Buffer.concat(err)
          .toString('utf8')
          .trim()
          .split(/\r?\n/)
          .slice(0, 4)
          .join('\n');
        reject(new Refusal(`${what} failed (exit ${code ?? 1}):\n${said}`));
      }
    });
  });
}

/**
 * The pictures as a tar stream, and a promise that settles when the stream's source has
 * finished without an error. A folder that does not exist yet is an empty archive: the API
 * makes its folder when the first picture is uploaded.
 */
export function mediaTarStream(media) {
  if (media.kind === 'directory') {
    if (!existsSync(media.directory)) {
      return {
        stream: Readable.from([Buffer.alloc(1024)]),
        done: Promise.resolve(),
        missing: true,
      };
    }
    return { stream: tarStreamOf(media.directory), done: Promise.resolve(), missing: false };
  }
  if (media.kind === 'container') {
    const child = helper(media, { write: false, tarArgs: ['-cf', '-', '.'] });
    child.stdin.end();
    return { stream: child.stdout, done: exitOf(child, 'Reading the pictures'), missing: false };
  }
  throw new Error('No media to read');
}

/** How many pictures are there, how many bytes, and the digest of their list. */
export async function summariseMedia(media) {
  const { stream, done, missing } = mediaTarStream(media);
  const [summary] = await Promise.all([readTar(stream), done]);
  return { ...summary, missing };
}

/**
 * Unpacks an archive into the pictures' folder. `openTarStream` gives the archive's bytes
 * from the start each time it is called: the archive is read once to check every name in it
 * before anything is written, and once to write. Without `overwrite`, a file that is already
 * there stops the restore. Returns what `readTar` says about the archive.
 */
export async function writeMedia(media, openTarStream, { overwrite = false } = {}) {
  const summary = await readTar(openTarStream());

  if (media.kind === 'directory') {
    await extractTar(openTarStream(), media.directory, { overwrite });
    return summary;
  }
  if (media.kind === 'container') {
    const child = helper(media, {
      write: true,
      tarArgs: overwrite ? ['-xf', '-'] : ['-x', '--keep-old-files', '-f', '-'],
    });
    const exited = exitOf(child, 'Writing the pictures');
    const [piped, finished] = await Promise.allSettled([
      pipeline(openTarStream(), child.stdin),
      exited,
    ]);
    // What tar itself said is the better explanation when both failed.
    if (finished.status === 'rejected') throw finished.reason;
    if (piped.status === 'rejected') throw piped.reason;
    return summary;
  }
  throw new Error('No media to write');
}
