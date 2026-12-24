// A small reader and writer of tar archives (the POSIX "ustar" layout), for the archive of the
// folder that holds uploaded pictures. Node has no tar of its own, and the `tar` programs on
// Windows and Linux disagree about drive letters and options, so the scripts do it themselves.
// What is written here opens with any tar program (`tar -tzf media.tar.gz`).
//
// The reader is strict on purpose. An archive is refused if it holds anything but plain files
// and folders, or a name that could land outside the folder it is unpacked into.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { Refusal } from './cli.mjs';

const BLOCK = 512;
/** The largest size the classic header can state: eleven octal digits. */
const MAX_FILE_BYTES = 0o77777777777;

function octal(value, length) {
  return value.toString(8).padStart(length - 1, '0') + '\0';
}

/** Splits a long name into ustar's `prefix` (155) and `name` (100) at a slash. */
function splitName(name) {
  if (Buffer.byteLength(name) <= 100) return { name, prefix: '' };
  for (let at = name.indexOf('/'); at !== -1; at = name.indexOf('/', at + 1)) {
    const prefix = name.slice(0, at);
    const rest = name.slice(at + 1);
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(rest) <= 100 && rest !== '') {
      return { name: rest, prefix };
    }
  }
  throw new Refusal(`A file name is too long for the archive: ${name}`);
}

function header(entryName, size, mtimeSeconds) {
  const block = Buffer.alloc(BLOCK);
  const { name, prefix } = splitName(entryName);
  block.write(name, 0, 100, 'utf8');
  block.write(octal(0o644, 8), 100, 8, 'latin1');
  block.write(octal(0, 8), 108, 8, 'latin1');
  block.write(octal(0, 8), 116, 8, 'latin1');
  block.write(octal(size, 12), 124, 12, 'latin1');
  block.write(octal(Math.max(0, Math.floor(mtimeSeconds)), 12), 136, 12, 'latin1');
  block.fill(0x20, 148, 156); // the checksum is worked out with spaces in its own place
  block.write('0', 156, 1, 'latin1'); // a plain file
  block.write('ustar\0', 257, 6, 'latin1');
  block.write('00', 263, 2, 'latin1');
  block.write(prefix, 345, 155, 'utf8');
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1');
  return block;
}

/** Every plain file under `root`, as paths with forward slashes, in a fixed order. */
async function filesUnder(root, relative = '') {
  const found = [];
  const entries = await readdir(join(root, relative), { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const path = relative === '' ? entry.name : `${relative}/${entry.name}`;
    if (entry.isDirectory()) {
      found.push(...(await filesUnder(root, path)));
    } else if (entry.isFile()) {
      found.push(path);
    } else {
      throw new Refusal(`Not a plain file, so it cannot be archived: ${join(root, path)}`);
    }
  }
  return found;
}

async function* archiveOf(root) {
  for (const path of await filesUnder(root)) {
    const full = join(root, path);
    const { size, mtimeMs } = await stat(full);
    if (size > MAX_FILE_BYTES) throw new Refusal(`A file is too large for the archive: ${full}`);
    yield header(path, size, mtimeMs / 1000);
    let written = 0;
    for await (const chunk of createReadStream(full)) {
      written += chunk.length;
      yield chunk;
    }
    if (written !== size) {
      throw new Refusal(`A file changed while it was being archived: ${full}`);
    }
    const padding = (BLOCK - (size % BLOCK)) % BLOCK;
    if (padding > 0) yield Buffer.alloc(padding);
  }
  yield Buffer.alloc(BLOCK * 2);
}

/** A tar archive of every file under `root`, as a stream of bytes. */
export function tarStreamOf(root) {
  return Readable.from(archiveOf(resolve(root)), { objectMode: false });
}

function text(block, start, length) {
  const end = block.indexOf(0, start);
  return block.toString('utf8', start, end === -1 || end > start + length ? start + length : end);
}

function numberAt(block, start, length) {
  const raw = block
    .toString('latin1', start, start + length)
    .replace(/[\0 ]+$/g, '')
    .trim();
  if (raw === '') return 0;
  if (!/^[0-7]+$/.test(raw))
    throw new Refusal('The archive is damaged: a number in it cannot be read.');
  return Number.parseInt(raw, 8);
}

function checksumHolds(block) {
  const stated = numberAt(block, 148, 8);
  let sum = 0;
  for (let index = 0; index < BLOCK; index += 1) {
    sum += index >= 148 && index < 156 ? 0x20 : block[index];
  }
  return sum === stated;
}

/**
 * The name of an entry as a path that is safe to join to a folder: forward slashes, no
 * leading slash, no drive, no `..`. Returns '' for the folder itself (`.` or `./`).
 */
export function safeEntryName(raw) {
  let name = raw;
  while (name.startsWith('./')) name = name.slice(2);
  if (name === '.' || name === '') return '';
  name = name.replace(/\/+$/, '');
  const unsafe =
    name.startsWith('/') ||
    name.includes('\\') ||
    name.includes('\0') ||
    /^[A-Za-z]:/.test(name) ||
    name.split('/').some((part) => part === '..' || part === '.' || part === '');
  if (unsafe)
    throw new Refusal(`The archive holds a name that is not allowed: ${JSON.stringify(raw)}`);
  return name;
}

/**
 * Reads a tar archive from a stream of bytes and calls `handler` for what is in it:
 *
 *   file(name, size)   a plain file begins; may return a promise
 *   data(chunk)        some of its bytes; may return a promise
 *   end()              the file is complete; may return a promise
 *
 * Folders are passed over (a file's folder is implied by its name). Anything else (a link, a
 * device) is refused. Returns `{ entries, bytes, listDigest, lines }`, where the digest is a SHA-256
 * over the sorted list of "sha256 size name" lines: two archives with the same files have the
 * same digest whatever order and whatever tar program wrote them.
 */
export async function readTar(stream, handler = {}) {
  let pending = Buffer.alloc(0);
  let state = 'header';
  let remaining = 0;
  let padding = 0;
  let longName;
  let collecting;
  let current;
  let finished = false;
  const lines = [];
  let bytes = 0;

  const take = (count) => {
    const piece = pending.subarray(0, count);
    pending = pending.subarray(count);
    return piece;
  };

  for await (const chunk of stream) {
    if (finished) continue; // whatever follows the end marker is padding
    pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk]);

    for (;;) {
      if (state === 'header') {
        if (pending.length < BLOCK) break;
        const block = take(BLOCK);
        if (block.every((byte) => byte === 0)) {
          finished = true;
          break;
        }
        if (!checksumHolds(block))
          throw new Refusal('The archive is damaged: a header does not add up.');

        const type = String.fromCharCode(block[156] === 0 ? 0x30 : block[156]);
        const size = numberAt(block, 124, 12);
        padding = (BLOCK - (size % BLOCK)) % BLOCK;
        remaining = size;

        if (type === 'L' || type === 'x' || type === 'g') {
          // A long name written by GNU tar ('L'), or extended attributes ('x', 'g').
          collecting = { type, parts: [] };
          state = 'meta';
        } else if (type === '5') {
          safeEntryName(longName ?? text(block, 0, 100));
          longName = undefined;
          state = 'skip';
        } else if (type === '0' || type === '7') {
          const prefix = text(block, 345, 155);
          const plain = text(block, 0, 100);
          const name = safeEntryName(longName ?? (prefix === '' ? plain : `${prefix}/${plain}`));
          longName = undefined;
          if (name === '') throw new Refusal('The archive holds a file without a name.');
          current = { name, size, hash: createHash('sha256') };
          await handler.file?.(name, size);
          state = 'body';
        } else {
          throw new Refusal(
            `The archive holds something that is not a plain file or a folder (type "${type}"): ${text(block, 0, 100)}`,
          );
        }
        if (remaining === 0 && state !== 'header') {
          // An empty file or a folder: nothing follows its header.
          if (state === 'body') {
            lines.push(`${current.hash.digest('hex')}  ${current.size}  ${current.name}`);
            await handler.end?.();
            current = undefined;
          } else if (state === 'meta') {
            collecting = undefined;
          }
          state = 'header';
        }
        continue;
      }

      if (state === 'body' || state === 'meta' || state === 'skip') {
        if (remaining > 0) {
          if (pending.length === 0) break;
          const piece = take(Math.min(remaining, pending.length));
          remaining -= piece.length;
          if (state === 'body') {
            current.hash.update(piece);
            bytes += piece.length;
            await handler.data?.(piece);
          } else if (state === 'meta') {
            collecting.parts.push(Buffer.from(piece));
          }
          if (remaining > 0) break;
        }
        if (pending.length < padding) break;
        take(padding);
        if (state === 'body') {
          lines.push(`${current.hash.digest('hex')}  ${current.size}  ${current.name}`);
          await handler.end?.();
          current = undefined;
        } else if (state === 'meta') {
          if (collecting.type === 'L') {
            longName = Buffer.concat(collecting.parts).toString('utf8').replace(/\0+$/, '');
          } else {
            // "length path=value\n" records; only the path matters here.
            const record = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(
              Buffer.concat(collecting.parts).toString('utf8'),
            );
            if (record !== null && collecting.type === 'x') longName = record[1];
          }
          collecting = undefined;
        }
        state = 'header';
        continue;
      }
    }
  }

  if (!finished && (state !== 'header' || pending.length > 0)) {
    throw new Refusal('The archive is cut short.');
  }

  lines.sort();
  return {
    entries: lines.length,
    bytes,
    listDigest: createHash('sha256').update(lines.join('\n')).digest('hex'),
    /** One line for each file, sorted: its SHA-256, its size and its name. */
    lines,
  };
}

/**
 * Unpacks a tar stream into `directory`. A file that is already there is left alone and
 * refused unless `overwrite` is set. Returns what `readTar` returns.
 */
export async function extractTar(stream, directory, { overwrite = false } = {}) {
  const root = resolve(directory);
  await mkdir(root, { recursive: true });
  let file;
  return readTar(stream, {
    async file(name) {
      const target = resolve(root, ...name.split('/'));
      if (target !== root && !target.startsWith(root + sep)) {
        throw new Refusal(`The archive holds a name that leaves the folder: ${name}`);
      }
      await mkdir(dirname(target), { recursive: true });
      try {
        file = await open(target, overwrite ? 'w' : 'wx');
      } catch (error) {
        if (error.code === 'EEXIST') {
          throw new Refusal(`A file is already there and was not replaced: ${target}`);
        }
        throw error;
      }
    },
    async data(chunk) {
      await file.write(chunk);
    },
    async end() {
      await file.close();
      file = undefined;
    },
  }).catch(async (error) => {
    await file?.close().catch(() => {});
    throw error;
  });
}
