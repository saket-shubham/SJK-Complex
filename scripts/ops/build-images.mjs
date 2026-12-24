// Builds the two production images of deploy/Dockerfile on this machine, one after the other:
// `app` (API, worker and web server) and `migrate` (the job that applies the migrations).
// Nothing is pushed anywhere.
//
//   node scripts/ops/build-images.mjs [options]
//
//   --version <text>     the build's name, reported by the health endpoint and on every log
//                        line. Default: the version in package.json and the commit, for
//                        example 0.1.0-e8cdfe8, with "-dirty" when files are not committed
//   --tag <tag>          the images' tag. Default: the version
//   --env-file <file>    afterwards, write APP_IMAGE and MIGRATE_IMAGE into this settings file
//                        (deploy/production-like.env), so that the next `docker compose up`
//                        runs what was just built
//   --context <folder>   build from another copy of the repository. Default: this one
//   --node-image <ref>   another base image, for example one pinned by digest
//                        (node:26.14.0-bookworm-slim@sha256:...)
//   --no-cache           build every step again
//
// The Node version comes from .nvmrc, so the images run what developers and CI run.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT, Refusal, readArgs, readableBytes, run, say, secondsSince } from './lib/cli.mjs';

const USAGE = `
Usage: node scripts/ops/build-images.mjs [--version <text>] [--tag <tag>] [--env-file <file>]
         [--context <folder>] [--node-image <ref>] [--no-cache]`;

export const IMAGE_NAMES = { app: 'hardware-commerce/app', migrate: 'hardware-commerce/migrate' };

function git(context, args) {
  const result = spawnSync('git', ['-C', context, ...args], {
    encoding: 'utf8',
    windowsHide: true,
  });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

/** `0.1.0-e8cdfe8`, or `0.1.0-e8cdfe8-dirty` when the working folder has uncommitted changes. */
function defaultVersion(context) {
  const { version } = JSON.parse(readFileSync(resolve(context, 'package.json'), 'utf8'));
  const commit = git(context, ['rev-parse', '--short=7', 'HEAD']);
  if (commit === undefined) return version;
  const dirty = (git(context, ['status', '--porcelain']) ?? '') !== '';
  return `${version}-${commit}${dirty ? '-dirty' : ''}`;
}

function docker(args) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn('docker', args, {
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
    });
    child.on('error', (error) =>
      reject(error.code === 'ENOENT' ? new Refusal('"docker" was not found on the PATH.') : error),
    );
    child.on('close', (code) => resolvePromise(code ?? 1));
  });
}

function inspect(image) {
  const result = spawnSync('docker', ['image', 'inspect', '--format', '{{.Id}} {{.Size}}', image], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) throw new Refusal(`The image ${image} was not found after the build.`);
  const [id, size] = result.stdout.trim().split(' ');
  return { id, bytes: Number(size) };
}

/** Sets `NAME=value` lines in a settings file, replacing a line of that name or adding one. */
function setInEnvFile(file, entries) {
  let text = readFileSync(file, 'utf8');
  for (const [name, value] of Object.entries(entries)) {
    const line = new RegExp(`^${name}=.*$`, 'm');
    text = line.test(text)
      ? text.replace(line, `${name}=${value}`)
      : `${text.replace(/\n*$/, '\n')}${name}=${value}\n`;
  }
  writeFileSync(file, text);
}

async function main() {
  const values = readArgs(
    {
      version: { type: 'string' },
      tag: { type: 'string' },
      'env-file': { type: 'string' },
      context: { type: 'string' },
      'node-image': { type: 'string' },
      'no-cache': { type: 'boolean', default: false },
    },
    USAGE,
  );
  const context = resolve(values.context ?? REPO_ROOT);
  const dockerfile = resolve(context, 'deploy/Dockerfile');
  if (!existsSync(dockerfile)) throw new Refusal(`There is no deploy/Dockerfile in ${context}`);

  const nodeVersion = readFileSync(resolve(context, '.nvmrc'), 'utf8').trim().replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(nodeVersion))
    throw new Refusal('.nvmrc does not hold a Node version.');

  const version = values.version ?? defaultVersion(context);
  if (!/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,63}$/.test(version)) {
    throw new Refusal(
      '--version must be 1 to 64 letters, digits, dots, dashes, underscores or plus signs.',
    );
  }
  const tag = values.tag ?? version.replaceAll('+', '-');
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(tag))
    throw new Refusal('--tag is not an image tag.');
  if (values['env-file'] !== undefined && !existsSync(values['env-file'])) {
    throw new Refusal(`The settings file does not exist: ${resolve(values['env-file'])}`);
  }

  const revision = git(context, ['rev-parse', 'HEAD']) ?? 'unknown';
  const built = {};
  const started = performance.now();
  // One at a time: the second build reuses the first one's install and build steps.
  for (const target of ['app', 'migrate']) {
    const image = `${IMAGE_NAMES[target]}:${tag}`;
    const targetStarted = performance.now();
    say(`\nBuilding ${image} (target "${target}", Node ${nodeVersion}, version ${version})`);
    const code = await docker([
      'build',
      '--file',
      dockerfile,
      '--target',
      target,
      '--build-arg',
      `NODE_VERSION=${nodeVersion}`,
      ...(values['node-image'] === undefined
        ? []
        : ['--build-arg', `NODE_IMAGE=${values['node-image']}`]),
      '--build-arg',
      `APP_VERSION=${version}`,
      '--build-arg',
      `GIT_REVISION=${revision}`,
      '--tag',
      image,
      '--progress',
      'plain',
      ...(values['no-cache'] ? ['--no-cache'] : []),
      context,
    ]);
    if (code !== 0) {
      throw new Refusal(
        `The build of ${image} failed (exit ${code}). The lines above say where. Nothing was tagged for this target.`,
      );
    }
    built[target] = { image, ...inspect(image), seconds: secondsSince(targetStarted) };
  }

  say(`\nBuilt in ${secondsSince(started)} s:`);
  for (const target of ['app', 'migrate']) {
    const { image, id, bytes, seconds } = built[target];
    say(`  ${image}  ${readableBytes(bytes)}  ${id.slice(0, 19)}  (${seconds} s)`);
  }
  if (values['env-file'] !== undefined) {
    setInEnvFile(values['env-file'], {
      APP_IMAGE: built.app.image,
      MIGRATE_IMAGE: built.migrate.image,
    });
    say(`Wrote APP_IMAGE and MIGRATE_IMAGE into ${resolve(values['env-file'])}`);
  } else {
    say('To run them, put these two lines into the settings file of the stack:');
    say(`  APP_IMAGE=${built.app.image}`);
    say(`  MIGRATE_IMAGE=${built.migrate.image}`);
  }
  return 0;
}

run(main);
