// The rollback drill, on the local production-like stack only: proves that restoring the
// backup taken before a deployment brings back exactly what was there, and what is lost.
//
//   node scripts/ops/rollback-drill.mjs --settings deploy/production-like.env --out <folder>
//
// The stack must be up (scripts/ops/stack.mjs ... up -d --wait) and seeded. What it does:
//
//   1. Registers an account through the site and confirms it with the link from the stack's
//      own mail catcher; puts a sample file into the pictures' volume.        (the first record)
//   2. Takes a backup with scripts/ops/backup.mjs.
//   3. Registers and confirms a second account; a second sample file.        (the second record)
//   4. Shows that both accounts can sign in.
//   5. Rolls back: stops the web server, the worker and the API, restores the backup over the
//      database with scripts/ops/restore.mjs --overwrite, starts them again.
//   6. Checks the restored database against the backup (scripts/ops/verify-restore.mjs),
//      shows that the first account can sign in and the second no longer exists, and runs the
//      smoke test.
//
// It refuses any settings file that is not the local stack's (PUBLIC_ORIGIN on localhost and
// mail going to the stack's catcher): step 5 throws away everything written after the backup.
// The accounts' addresses end in .example, which reaches nobody; their password is made up
// for the run and kept nowhere. --out must be outside the repository.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT, Refusal, outsideRepository, readArgs, run, secondsSince } from './lib/cli.mjs';
import { listBackups } from './lib/backup-format.mjs';
import { extraAuthority, httpClient, jsonOf } from './lib/http.mjs';

const USAGE = `
Usage: node scripts/ops/rollback-drill.mjs --settings deploy/production-like.env --out <folder outside the repository>`;

const PROJECT = 'hardware-prodlike';
const CONTAINER = {
  db: `${PROJECT}-db-1`,
  api: `${PROJECT}-api-1`,
  mail: `${PROJECT}-mail-1`,
  proxy: `${PROJECT}-proxy-1`,
};
const API = '/api/v1';

const print = (text) => process.stdout.write(`${text}\n`);

/** Runs one of the scripts beside this one, showing what it prints. Returns its exit code. */
function script(name, args, env = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [resolve(REPO_ROOT, 'scripts/ops', name), ...args], {
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
      env: { ...process.env, ...env },
    });
    child.on('error', reject);
    child.on('close', (code) => resolvePromise(code ?? 1));
  });
}

async function mustPass(name, args, env) {
  const code = await script(name, args, env);
  if (code !== 0) throw new Refusal(`The drill stopped: ${name} ended with exit code ${code}.`);
}

function docker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) {
    throw new Refusal(
      `docker ${args.slice(0, 2).join(' ')} failed: ${(result.stderr ?? '').trim().split('\n')[0]}`,
    );
  }
  return result.stdout;
}

function settingsOf(file) {
  const settings = new Map();
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (match !== null) settings.set(match[1], match[2]);
  }
  return settings;
}

/** The newest emailed link to /verify-email for an address, read from the stack's mail catcher. */
async function confirmationToken(address) {
  const query = encodeURIComponent(`to:"${address}"`);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const found = JSON.parse(
      docker([
        'exec',
        CONTAINER.mail,
        'wget',
        '-qO-',
        `http://127.0.0.1:8025/api/v1/search?query=${query}`,
      ]),
    );
    for (const message of found.messages ?? []) {
      const opened = JSON.parse(
        docker([
          'exec',
          CONTAINER.mail,
          'wget',
          '-qO-',
          `http://127.0.0.1:8025/api/v1/message/${message.ID}`,
        ]),
      );
      const token = /\/verify-email\?token=([\w-]+)/.exec(opened.Text ?? '')?.[1];
      if (token !== undefined) return token;
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Refusal(`No confirmation email arrived for ${address}. Is the worker running?`);
}

async function main() {
  const values = readArgs({ settings: { type: 'string' }, out: { type: 'string' } }, USAGE);
  if (values.settings === undefined || values.out === undefined) {
    throw new Refusal(`--settings and --out are required.\n${USAGE}`);
  }
  const settingsFile = resolve(values.settings);
  if (!existsSync(settingsFile))
    throw new Refusal(`The settings file does not exist: ${settingsFile}`);
  const out = outsideRepository(values.out, 'The backup folder (--out)');
  const settings = settingsOf(settingsFile);
  const base = settings.get('PUBLIC_ORIGIN') ?? '';
  const database = settings.get('POSTGRES_DB') ?? '';
  let host = '';
  try {
    host = new URL(base).hostname;
  } catch {
    // refused below
  }
  if (
    host !== 'localhost' ||
    settings.get('SMTP_HOST') !== 'mail' ||
    settings.get('APP_ENV') === 'production'
  ) {
    throw new Refusal(
      'Refused: this drill throws data away and is for the local stack only (PUBLIC_ORIGIN on localhost, SMTP_HOST=mail).',
    );
  }

  const caPem = extraAuthority({ caFromContainer: CONTAINER.proxy });
  const visitor = () => httpClient({ base, caPem });
  const password = `Drill-${randomBytes(15).toString('base64url')}`;
  const run_ = randomBytes(4).toString('hex');
  const started = performance.now();
  const seconds = {};

  /** Sends a change the way the site's own pages do: with the form token and the site's origin. */
  async function send(site, method, path, json) {
    const token = jsonOf(await site.get(`${API}/auth/csrf`))?.csrfToken;
    if (typeof token !== 'string') throw new Refusal('The site gave no form token.');
    return site.send(method, `${API}${path}`, {
      headers: { origin: base, 'x-csrf-token': token },
      json,
    });
  }

  /** Registers an account and confirms its address. Returns the address. */
  async function makeAccount(label) {
    const email = `drill.${label}.${run_}@shop.example`;
    const site = visitor();
    const registered = await send(site, 'POST', '/auth/register', {
      email,
      fullName: `Rollback Drill ${label}`,
      password,
    });
    if (registered.status !== 202)
      throw new Refusal(
        `Registering ${email} answered ${registered.status}: ${registered.body.slice(0, 200)}`,
      );
    const confirmed = await send(site, 'POST', '/auth/verify-email', {
      token: await confirmationToken(email),
    });
    if (confirmed.status !== 200)
      throw new Refusal(`Confirming ${email} answered ${confirmed.status}.`);
    return email;
  }

  /** Tries to sign in. Returns the status: 200 when the account exists, 401 when it does not. */
  async function signIn(email) {
    const site = visitor();
    const response = await send(site, 'POST', '/auth/session', { email, password });
    if (response.status === 200) await send(site, 'DELETE', '/auth/session');
    return response.status;
  }

  /** Writes a small sample file into the pictures' volume, as the API's own user. */
  function sampleFile(name) {
    const image = docker(['inspect', '--format', '{{.Image}}', CONTAINER.api]).trim();
    docker([
      'run',
      '--rm',
      '--network',
      'none',
      '--volumes-from',
      CONTAINER.api,
      '--entrypoint',
      'sh',
      image,
      '-c',
      `head -c 4096 /dev/urandom > /data/media/${name}`,
    ]);
  }
  function mediaFiles() {
    const image = docker(['inspect', '--format', '{{.Image}}', CONTAINER.api]).trim();
    return docker([
      'run',
      '--rm',
      '--network',
      'none',
      '--volumes-from',
      `${CONTAINER.api}:ro`,
      '--entrypoint',
      'ls',
      image,
      '-1',
      '/data/media',
    ])
      .split(/\r?\n/)
      .filter((name) => name !== '');
  }

  const stack = (args) => mustPass('stack.mjs', [settingsFile, ...args]);
  const where = [
    '--container',
    CONTAINER.db,
    '--database',
    database,
    '--media-container',
    CONTAINER.api,
  ];

  print(`Rollback drill on ${base} (database "${database}"), run ${run_}`);
  const before = jsonOf(await visitor().get(`${API}/health/ready`));
  if (before?.status !== 'ready') throw new Refusal('The stack is not ready. Bring it up first.');

  print('\n== 1. The first record: an account, and a sample file among the pictures');
  const first = await makeAccount('first');
  const firstFile = `drill-${run_}-first.png`;
  sampleFile(firstFile);
  print(`   registered and confirmed ${first}; wrote ${firstFile}`);

  print('\n== 2. Backup');
  let step = performance.now();
  await mustPass('backup.mjs', [...where, '--out', out, '--digests']);
  seconds.backup = secondsSince(step);
  const backup = (await listBackups(out, database)).at(-1);

  print('\n== 3. The second record, after the backup');
  const second = await makeAccount('second');
  const secondFile = `drill-${run_}-second.png`;
  sampleFile(secondFile);
  print(`   registered and confirmed ${second}; wrote ${secondFile}`);

  print('\n== 4. Before the rollback, both can sign in');
  const beforeFirst = await signIn(first);
  const beforeSecond = await signIn(second);
  print(`   sign in as the first: ${beforeFirst}; as the second: ${beforeSecond}`);
  if (beforeFirst !== 200 || beforeSecond !== 200)
    throw new Refusal('The drill stopped: both accounts should sign in before the rollback.');

  print('\n== 5. Roll back to the backup');
  const downtime = performance.now();
  step = performance.now();
  await stack(['stop', 'web', 'worker', 'api']);
  seconds.stop = secondsSince(step);
  step = performance.now();
  await mustPass('restore.mjs', ['--from', backup.directory, ...where, '--overwrite', database]);
  seconds.restore = secondsSince(step);
  step = performance.now();
  await stack(['up', '-d', '--wait']);
  seconds.start = secondsSince(step);
  seconds.downtime = secondsSince(downtime);

  print('\n== 6. After the rollback');
  step = performance.now();
  await mustPass('verify-restore.mjs', ['--from', backup.directory, ...where]);
  seconds.verify = secondsSince(step);
  const afterFirst = await signIn(first);
  const afterSecond = await signIn(second);
  const files = mediaFiles();
  print(`   sign in as the first: ${afterFirst} (expected 200: it was in the backup)`);
  print(
    `   sign in as the second: ${afterSecond} (expected 401: it was made after the backup and is gone)`,
  );
  print(`   ${firstFile}: ${files.includes(firstFile) ? 'there' : 'MISSING'}`);
  print(
    `   ${secondFile}: ${files.includes(secondFile) ? 'still there (a restore never deletes a picture; no product names it)' : 'not there'}`,
  );
  // With the first account, so that the smoke test looks at the real session cookie as well.
  await mustPass('smoke.mjs', ['--base', base, '--ca-from-container', CONTAINER.proxy], {
    SMOKE_EMAIL: first,
    SMOKE_PASSWORD: password,
  });

  const passed = afterFirst === 200 && afterSecond === 401 && files.includes(firstFile);
  seconds.total = secondsSince(started);
  print(
    `\nSeconds: backup ${seconds.backup}, stop ${seconds.stop}, restore ${seconds.restore}, start ${seconds.start} (site down for ${seconds.downtime}), verify ${seconds.verify}, whole drill ${seconds.total}`,
  );
  print(
    passed
      ? 'Rollback drill PASSED: the first record is there and the second is not.'
      : 'Rollback drill FAILED.',
  );
  return passed ? 0 : 1;
}

run(main);
