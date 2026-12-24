// Starts and stops the built application for the QA scripts in this folder, on ports of its
// own and against a test database, so that a probe or a load run never meets a development
// server or the browser tests' servers.
//
//   node scripts/qa/serve.mjs seed   [options]   demo accounts and the demo catalogue
//   node scripts/qa/serve.mjs start  [options]   API, worker and web server, in the background
//   node scripts/qa/serve.mjs status [options]   what is recorded as running, and what answers
//   node scripts/qa/serve.mjs stop   [options]   stops exactly the processes `start` recorded
//
// Options:
//   --database <name>   database in the test container; its name must end in _test
//                       (default hardware_qa_test). Taken from TEST_DATABASE_URL of .env with
//                       the database name replaced. Migrations are NOT applied by this script.
//   --profile <name>    probe (default): the rate limits a deployed site has (300 and 10 a minute)
//                       load:            the limits raised, because every virtual visitor of a
//                                        load run comes from this one machine
//                       https:           as probe, with the site told that its address is
//                                        https://qa.shop.example, which makes the API mark its
//                                        cookies Secure and give them the __Host- prefix, and
//                                        with two-step sign-in required of staff
//   --api-port <n>      default 3200
//   --web-port <n>      default 4273
//   --state <folder>    where process ids, logs and uploaded pictures go
//                       (default: <temp folder>/sjk-qa-servers)
//   --no-worker         do not start the worker
//   --log-level <name>  default info, which is what a deployed service logs
//
// It builds nothing: `apps/api/dist` and `apps/web/build` must exist (npm run build).
// Nothing here is a secret. The key and the password below exist only for a test database on
// the machine that runs this script; they are the browser tests' own values.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DEMO_PASSWORD, TEST_APP_SECRET } from '../../e2e/settings.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const HTTPS_PUBLIC_ORIGIN = 'https://qa.shop.example';
const PROFILES = ['probe', 'load', 'https'];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readOptions() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      database: { type: 'string', default: 'hardware_qa_test' },
      profile: { type: 'string', default: 'probe' },
      'api-port': { type: 'string', default: '3200' },
      'web-port': { type: 'string', default: '4273' },
      state: { type: 'string', default: join(tmpdir(), 'sjk-qa-servers') },
      'no-worker': { type: 'boolean', default: false },
      'log-level': { type: 'string', default: 'info' },
    },
  });
  const [command] = positionals;
  if (!['seed', 'start', 'status', 'stop'].includes(command ?? '')) {
    fail('Usage: node scripts/qa/serve.mjs <seed|start|status|stop> [options]');
  }
  if (!PROFILES.includes(values.profile)) {
    fail(`--profile must be one of: ${PROFILES.join(', ')}`);
  }
  if (!values.database.endsWith('_test')) {
    fail(`Refusing database "${values.database}": the name must end in "_test".`);
  }
  for (const name of ['api-port', 'web-port']) {
    const port = Number(values[name]);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) fail(`--${name} is not a port.`);
    // The ports of `npm run dev` and of the browser tests. A QA run must never stand in for them.
    if ([3000, 3100, 3199, 4173, 4174, 4175, 5173].includes(port)) {
      fail(`--${name} ${port} belongs to the development or the browser-test servers.`);
    }
  }
  return {
    command,
    database: values.database,
    profile: values.profile,
    apiPort: values['api-port'],
    webPort: values['web-port'],
    state: resolve(values.state),
    worker: !values['no-worker'],
    logLevel: values['log-level'],
  };
}

/** One setting of the repository's `.env`, read without loading the file into this process. */
function envFileValue(name) {
  const path = join(REPO_ROOT, '.env');
  if (!existsSync(path)) return undefined;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    if (line.startsWith(`${name}=`)) return line.slice(name.length + 1).trim();
  }
  return undefined;
}

function databaseUrl(database) {
  const base = process.env.TEST_DATABASE_URL ?? envFileValue('TEST_DATABASE_URL');
  if (base === undefined || base === '') {
    fail('TEST_DATABASE_URL is not set, in the environment or in .env.');
  }
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.href;
}

function settings(options) {
  const apiOrigin = `http://127.0.0.1:${options.apiPort}`;
  const webOrigin = `http://127.0.0.1:${options.webPort}`;
  const publicOrigin = options.profile === 'https' ? HTTPS_PUBLIC_ORIGIN : webOrigin;
  const generous = options.profile === 'load';

  // Every setting that changes what a probe or a measurement sees is stated here, so that a
  // developer's own .env cannot change it. (Both services read .env for what is left out.)
  const api = {
    NODE_ENV: 'test',
    APP_ENV: 'test',
    DATABASE_URL: databaseUrl(options.database),
    API_HOST: '127.0.0.1',
    API_PORT: options.apiPort,
    PUBLIC_ORIGIN: publicOrigin,
    CORS_ALLOWED_ORIGINS: publicOrigin,
    APP_SECRET: TEST_APP_SECRET,
    DEMO_USER_PASSWORD: DEMO_PASSWORD,
    // Staging and production must have it on; the browser tests' demo staff have no
    // authenticator, so only the https profile turns it on.
    STAFF_MFA_REQUIRED: options.profile === 'https' ? 'true' : 'false',
    SESSION_IDLE_MINUTES: '1440',
    SESSION_ABSOLUTE_DAYS: '30',
    STAFF_SESSION_IDLE_MINUTES: '60',
    STAFF_SESSION_ABSOLUTE_HOURS: '12',
    MEDIA_DIR: join(options.state, 'media'),
    // The mail catcher of docker-compose.yml. Nothing leaves this machine.
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: process.env.SMTP_PORT ?? envFileValue('SMTP_PORT') ?? '1025',
    SMTP_SECURE: 'false',
    OUTBOX_POLL_INTERVAL_MS: '200',
    STOCK_RESERVATION_TTL_SECONDS: '900',
    ORDER_SWEEP_INTERVAL_MS: '2000',
    // The simulator moves no money.
    PAYMENT_PROVIDER: 'simulator',
    PAYMENT_WEBHOOK_TOLERANCE_SECONDS: '300',
    PAYMENT_SIMULATOR_LATE_SECONDS: '20',
    RETURN_WINDOW_DAYS: '7',
    // One proxy in front of the API: the web server.
    TRUST_PROXY_HOPS: '1',
    OPENAPI_ENABLED: 'true',
    RATE_LIMIT_WINDOW_SECONDS: '60',
    RATE_LIMIT_MAX_REQUESTS: generous ? '100000' : '300',
    AUTH_RATE_LIMIT_WINDOW_SECONDS: '60',
    AUTH_RATE_LIMIT_MAX_REQUESTS: generous ? '100000' : '10',
    LOG_LEVEL: options.logLevel,
    LOG_PRETTY: 'false',
  };
  const web = {
    APP_ENV: 'test',
    WEB_HOST: '127.0.0.1',
    WEB_PORT: options.webPort,
    API_ORIGIN: apiOrigin,
    PUBLIC_ORIGIN: publicOrigin,
    SEARCH_INDEXING: 'false',
    // With the https profile the probe plays the proxy that ends TLS in front of the site.
    WEB_TRUST_PROXY_HOPS: options.profile === 'https' ? '1' : '0',
    LOG_LEVEL: options.logLevel,
    LOG_PRETTY: 'false',
  };
  return { api, web, apiOrigin, webOrigin, publicOrigin };
}

function statePath(options) {
  return join(options.state, 'servers.json');
}

function readState(options) {
  const path = statePath(options);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined;
}

function isListening(port) {
  return new Promise((done) => {
    const socket = connect({ host: '127.0.0.1', port: Number(port) });
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
    socket.setTimeout(2000, () => {
      socket.destroy();
      done(false);
    });
  });
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function stopProcess(pid) {
  if (!isAlive(pid)) return;
  if (process.platform === 'win32') {
    // The whole tree, because a Node process started here has no children of its own to
    // outlive it, but `taskkill` without /T leaves a console host behind.
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    process.kill(pid, 'SIGTERM');
  }
}

async function waitFor(what, test, seconds) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    if (await test()) return;
    if (Date.now() > deadline) throw new Error(`${what} did not answer within ${seconds} seconds.`);
    await new Promise((done) => setTimeout(done, 300));
  }
}

async function answers(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    await response.arrayBuffer();
    return response.status;
  } catch {
    return undefined;
  }
}

function launch(name, args, cwd, env, options) {
  const log = join(options.state, `${name}.log`);
  const out = openSync(log, 'a');
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', out, out],
    windowsHide: true,
  });
  child.unref();
  return { name, pid: child.pid, log };
}

function requireBuild() {
  for (const path of ['apps/api/dist/main.js', 'apps/web/build/server/index.js']) {
    if (!existsSync(join(REPO_ROOT, path))) fail(`${path} is missing. Build first: npm run build`);
  }
}

function seed(options) {
  requireBuild();
  const { api } = settings(options);
  const result = spawnSync(
    process.execPath,
    ['--enable-source-maps', join(REPO_ROOT, 'apps/api/dist/seed.js')],
    { cwd: REPO_ROOT, env: { ...process.env, ...api }, stdio: 'inherit' },
  );
  process.exit(result.status ?? 1);
}

async function start(options) {
  requireBuild();
  const previous = readState(options);
  if (previous?.processes.some((entry) => isAlive(entry.pid))) {
    fail(`Servers recorded in ${statePath(options)} are still running. Stop them first.`);
  }
  for (const port of [options.apiPort, options.webPort]) {
    if (await isListening(port)) fail(`Port ${port} is in use by something else.`);
  }
  mkdirSync(join(options.state, 'media'), { recursive: true });

  const { api, web, apiOrigin, webOrigin, publicOrigin } = settings(options);
  const processes = [
    launch(
      'api',
      ['--enable-source-maps', join(REPO_ROOT, 'apps/api/dist/main.js')],
      REPO_ROOT,
      api,
      options,
    ),
  ];
  if (options.worker) {
    processes.push(
      launch(
        'worker',
        ['--enable-source-maps', join(REPO_ROOT, 'apps/api/dist/worker.js')],
        REPO_ROOT,
        api,
        options,
      ),
    );
  }
  // What `npm run start -w @app/web` runs, started directly so that the process id recorded
  // is the server's own and not npm's.
  processes.push(launch('web', ['server.ts'], join(REPO_ROOT, 'apps/web'), web, options));

  const state = {
    startedAt: new Date().toISOString(),
    profile: options.profile,
    database: options.database,
    apiOrigin,
    webOrigin,
    publicOrigin,
    rateLimit: {
      windowSeconds: Number(api.RATE_LIMIT_WINDOW_SECONDS),
      maxRequests: Number(api.RATE_LIMIT_MAX_REQUESTS),
      authWindowSeconds: Number(api.AUTH_RATE_LIMIT_WINDOW_SECONDS),
      authMaxRequests: Number(api.AUTH_RATE_LIMIT_MAX_REQUESTS),
    },
    logLevel: options.logLevel,
    processes,
  };
  writeFileSync(statePath(options), `${JSON.stringify(state, null, 2)}\n`);

  try {
    // Liveness, not readiness: readiness compares the database with the migrations folder,
    // and says "pending" for a build that is older than a migration somebody has just added.
    await waitFor('The API', async () => (await answers(`${apiOrigin}/api/v1/health`)) === 200, 60);
    await waitFor(
      'The web server',
      async () => (await answers(`${webOrigin}/favicon.svg`)) === 200,
      60,
    );
  } catch (error) {
    for (const entry of processes) stopProcess(entry.pid);
    rmSync(statePath(options), { force: true });
    fail(`${error.message} Everything was stopped again. Logs are in ${options.state}`);
  }

  const ready = await answers(`${apiOrigin}/api/v1/health/ready`);
  console.log(JSON.stringify({ ...state, readiness: ready }, null, 2));
  if (ready !== 200) {
    console.log(
      `Note: ${apiOrigin}/api/v1/health/ready answered ${ready}. The database and the ` +
        'migrations folder of this build do not match; pages may still be served.',
    );
  }
}

async function status(options) {
  const state = readState(options);
  if (state === undefined) {
    console.log(`Nothing is recorded in ${statePath(options)}.`);
  } else {
    for (const entry of state.processes) {
      console.log(`${entry.name}: process ${entry.pid} ${isAlive(entry.pid) ? 'running' : 'gone'}`);
    }
    console.log(`profile ${state.profile}, database ${state.database}, since ${state.startedAt}`);
  }
  for (const port of [options.apiPort, options.webPort]) {
    console.log(`port ${port}: ${(await isListening(port)) ? 'in use' : 'free'}`);
  }
}

async function stop(options) {
  const state = readState(options);
  if (state === undefined) {
    console.log(`Nothing is recorded in ${statePath(options)}.`);
  } else {
    for (const entry of state.processes) {
      stopProcess(entry.pid);
      console.log(`${entry.name}: process ${entry.pid} stopped`);
    }
    rmSync(statePath(options), { force: true });
  }
  let busy = false;
  for (const port of [options.apiPort, options.webPort]) {
    await waitFor(`Port ${port}`, async () => !(await isListening(port)), 15).catch(() => {
      busy = true;
    });
    console.log(`port ${port}: ${(await isListening(port)) ? 'STILL IN USE' : 'free'}`);
  }
  if (busy) process.exit(1);
}

const options = readOptions();
if (options.command === 'seed') seed(options);
else if (options.command === 'start') await start(options);
else if (options.command === 'status') await status(options);
else await stop(options);
