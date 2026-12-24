// Runs `docker compose` for the production-like stack with one settings file, used both ways
// the stack needs it: for the ${...} in deploy/compose.production-like.yml and as the
// environment of the containers. Giving the file once, here, is what keeps the two the same.
//
//   node scripts/ops/stack.mjs <settings file> [--with <compose file>]... <docker compose arguments>
//
//   node scripts/ops/stack.mjs deploy/production-like.env up -d --wait
//   node scripts/ops/stack.mjs deploy/production-like.env run --rm seed
//   node scripts/ops/stack.mjs deploy/production-like.env ps
//   node scripts/ops/stack.mjs deploy/production-like.env logs --no-color --since 10m api
//   node scripts/ops/stack.mjs deploy/production-like.env down          # keeps the data
//   node scripts/ops/stack.mjs deploy/production-like.env down -v       # removes the data too
//
// --with adds another compose file on top, for example deploy/compose.staging.yml.
//
// It refuses to start anything when the settings file still holds a value marked
// EXAMPLE-ONLY, when the images were never built, or when the file says APP_ENV=production:
// a production site needs the owner's approval, which is a gate of its own (docs/ops/README.md).
// It prints no value of any setting.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXAMPLE_MARKER, REPO_ROOT, Refusal, run } from './lib/cli.mjs';

const USAGE = `
Usage: node scripts/ops/stack.mjs <settings file> [--with <compose file>]... <docker compose arguments>
Example: node scripts/ops/stack.mjs deploy/production-like.env up -d --wait`;

const COMPOSE_FILE = resolve(REPO_ROOT, 'deploy/compose.production-like.yml');

/** The `NAME=value` lines of a settings file. Comments and blank lines are passed over. */
function readSettings(file) {
  const settings = new Map();
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (match !== null) settings.set(match[1], match[2]);
  }
  return settings;
}

/** Everything that must be right before a container is started. Names only, never values. */
function checkSettings(file, settings) {
  const unreplaced = [...settings]
    .filter(([, value]) => value.includes(EXAMPLE_MARKER))
    .map(([name]) => name);
  if (unreplaced.length > 0) {
    throw new Refusal(
      `Refused: ${file} still holds the example's value for ${unreplaced.join(', ')}. Make the file with scripts/ops/make-env.mjs, or replace ${unreplaced.length === 1 ? 'it' : 'them'}. Nothing was started.`,
    );
  }
  if (settings.get('APP_ENV') === 'production') {
    throw new Refusal(
      "Refused: the settings file says APP_ENV=production. A production site needs the owner's approval of the operating entity, the provider accounts, taxes and invoicing, the policies, the products and fulfilment, which is a gate of its own (docs/ops/README.md). Nothing was started.",
    );
  }
  for (const name of ['APP_IMAGE', 'MIGRATE_IMAGE']) {
    const image = settings.get(name) ?? '';
    if (image === '' || image.endsWith(':not-built-yet')) {
      throw new Refusal(
        `Refused: ${name} in ${file} does not name a built image. Build first: node scripts/ops/build-images.mjs --env-file ${file}. Nothing was started.`,
      );
    }
  }
}

/** Compose commands that only look, or only take things away: they need no check. */
const HARMLESS = new Set([
  'ps',
  'logs',
  'down',
  'stop',
  'rm',
  'config',
  'images',
  'top',
  'port',
  'ls',
  'version',
  'kill',
]);

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    process.stdout.write(`${USAGE.trim()}\n`);
    return args.length === 0 ? 1 : 0;
  }
  const settingsFile = resolve(args.shift());
  if (!existsSync(settingsFile)) {
    throw new Refusal(
      `The settings file does not exist: ${settingsFile}\nMake it with: node scripts/ops/make-env.mjs`,
    );
  }
  if (settingsFile.endsWith('.example')) {
    throw new Refusal(
      'That is the committed example. Make a settings file from it: node scripts/ops/make-env.mjs',
    );
  }

  const composeFiles = [COMPOSE_FILE];
  while (args[0] === '--with') {
    args.shift();
    const extra = args.shift();
    if (extra === undefined || !existsSync(resolve(extra))) {
      throw new Refusal(`--with needs a compose file that exists. Got: ${extra ?? 'nothing'}`);
    }
    composeFiles.push(resolve(extra));
  }
  if (args.length === 0) throw new Refusal(`Say what to do, for example "up -d --wait".\n${USAGE}`);

  const command = args.find((argument) => !argument.startsWith('-'));
  if (!HARMLESS.has(command)) checkSettings(settingsFile, readSettings(settingsFile));

  const code = await new Promise((resolvePromise, reject) => {
    const child = spawn(
      'docker',
      [
        'compose',
        '--env-file',
        settingsFile,
        ...composeFiles.flatMap((file) => ['-f', file]),
        ...args,
      ],
      {
        stdio: 'inherit',
        windowsHide: true,
        // The compose file gives this same file to the containers as their environment.
        env: { ...process.env, SETTINGS_FILE: settingsFile },
      },
    );
    child.on('error', (error) =>
      reject(error.code === 'ENOENT' ? new Refusal('"docker" was not found on the PATH.') : error),
    );
    child.on('close', (exit) => resolvePromise(exit ?? 1));
  });
  return code;
}

run(main);
