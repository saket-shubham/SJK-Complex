// Shared by the operations scripts in this folder: reading the command line, refusing with
// one plain line, and timing a step. No dependency; Node's own modules only.
import { existsSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** The repository, worked out from where this file is (scripts/ops/lib). */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * An example settings file marks with this word every value that must be replaced before
 * use. scripts/ops/make-env.mjs replaces them; scripts/ops/stack.mjs refuses a file that
 * still holds one.
 */
export const EXAMPLE_MARKER = 'EXAMPLE-ONLY';

/** A refusal or a failed check: said in one line, without a stack trace. */
export class Refusal extends Error {
  constructor(message) {
    super(message);
    this.name = 'Refusal';
  }
}

/**
 * Reads the command line. `options` is the shape `node:util` `parseArgs` takes. Anything that
 * is not a listed option is refused, so that a mistyped flag never turns into a default.
 */
export function readArgs(options, usage) {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2),
      options: { ...options, help: { type: 'boolean', short: 'h' } },
      allowPositionals: false,
      strict: true,
    });
    if (values.help) {
      process.stdout.write(`${usage.trim()}\n`);
      process.exit(0);
    }
    return values;
  } catch (error) {
    throw new Refusal(
      `${error instanceof Error ? error.message : String(error)}\n\n${usage.trim()}`,
    );
  }
}

/** Runs a script's `main` and turns what it throws into an exit code and one message. */
export function run(main) {
  main().then(
    (code) => {
      process.exitCode = typeof code === 'number' ? code : 0;
    },
    (error) => {
      if (error instanceof Refusal) {
        process.stderr.write(`${error.message}\n`);
      } else {
        process.stderr.write(
          `Failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
      }
      process.exitCode = 1;
    },
  );
}

/** Seconds since `started` (a `performance.now()` value), to one decimal place. */
export function secondsSince(started) {
  return Math.round((performance.now() - started) / 100) / 10;
}

/** `20261221T101500Z`: sorts by time and is safe in a file name on every system. */
export function stamp(date = new Date()) {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/** A size a person can read: `12.3 MB`. The exact number of bytes is always given as well. */
export function readableBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 2 : 1)} ${units[unit]}`;
}

/** True when `path` is the repository or lies inside it. */
export function insideRepository(path) {
  const fromRoot = relative(REPO_ROOT, resolve(path));
  return (
    fromRoot === '' ||
    (!fromRoot.startsWith('..') && !fromRoot.startsWith(sep) && !/^[A-Za-z]:/.test(fromRoot))
  );
}

/**
 * A folder these scripts write into must not be in the repository: a copy of a database holds
 * personal data and must never be committed by accident.
 */
export function outsideRepository(path, what) {
  const absolute = resolve(path);
  if (insideRepository(absolute)) {
    throw new Refusal(
      `${what} must be outside the repository (${REPO_ROOT}): a copy of a database must never be committed. Got ${absolute}`,
    );
  }
  return absolute;
}

/** A database name these scripts are willing to put on a command line. */
export function checkedDatabaseName(name, what = 'The database name') {
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name)) {
    throw new Refusal(`${what} must be letters, digits and underscores, at most 63 characters.`);
  }
  return name;
}

/** A container name as Docker allows it. */
export function checkedContainerName(name, what = 'The container name') {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(name)) {
    throw new Refusal(`${what} is not a container name.`);
  }
  return name;
}

/** The folder must be there: said plainly when it is not. */
export function existingDirectory(path, what) {
  const absolute = resolve(path);
  if (!existsSync(absolute)) throw new Refusal(`${what} does not exist: ${absolute}`);
  return absolute;
}

/** Prints one line of progress to stderr, so that stdout stays clean for `--json`. */
export function say(message) {
  process.stderr.write(`${message}\n`);
}
