// Probes one deployment and says in one line whether it is well. For an uptime checker or
// cron: exit code 0 and "OK ..." when everything asked for is fine, exit code 1 and one line
// that names every problem otherwise. It only reads.
//
//   node scripts/ops/healthcheck.mjs --base https://staging.example.org
//
// Always (needs only the address):
//   liveness, readiness (database reachable, migrations applied), the home page renders, and
//   over https the certificate has more than --cert-days days left (default 14).
//
// With the database (add --container <name> --database <name>, or set DATABASE_URL):
//   the outbox is draining (nothing has waited longer than --outbox-minutes, default 10, and
//   no event was given up on), no payment waits for staff, and every stock record agrees with
//   its history.
//
// With --backup-dir <folder>: the newest finished backup is younger than --backup-hours
// (default 26: a daily backup, with two hours' grace).
//
// With --disk <path> (may be repeated): the disk that holds the path has more than
// --disk-free-percent (default 15) free.
//
//   --expect-version <text>   the build that must be answering
//   --skip <name>             leave one check out (may be repeated): live, ready, home,
//                             certificate, outbox, payments, stock, backup, disk
//   --ca-file / --ca-from-container   as in smoke.mjs
//   --timeout-seconds <n>     for each request (default 10)
//   --json                    print every check as JSON as well
import { statfs } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { listBackups } from './lib/backup-format.mjs';
import { Refusal, checkedDatabaseName, run } from './lib/cli.mjs';
import { extraAuthority, httpClient, jsonOf } from './lib/http.mjs';
import { STOCK_DIFFERENCES_SELECT, queryRows, serverFrom } from './lib/postgres.mjs';

const USAGE = `Usage: node scripts/ops/healthcheck.mjs --base <origin> [--expect-version <text>]
         [--container <name>] [--database <name>] [--url-env <NAME>] [--outbox-minutes <n>]
         [--backup-dir <folder>] [--backup-database <name>] [--backup-hours <n>]
         [--disk <path>]... [--disk-free-percent <n>] [--cert-days <n>]
         [--skip <check>]... [--ca-file <pem> | --ca-from-container <name>] [--timeout-seconds <n>] [--json]`;

const CHECKS = [
  'live',
  'ready',
  'home',
  'certificate',
  'outbox',
  'payments',
  'stock',
  'backup',
  'disk',
];

function wholeNumber(value, name, fallback, min = 0) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min)
    throw new Refusal(`${name} takes a whole number, at least ${min}.`);
  return number;
}

/** Events that should have been delivered by now, and events the worker gave up on. */
const OUTBOX_SELECT = `
  SELECT (SELECT count(*) FROM outbox_events WHERE state = 'dead')::int AS dead,
         (SELECT count(*) FROM outbox_events
          WHERE state IN ('pending', 'processing') AND next_attempt_at <= now())::int AS due,
         (SELECT COALESCE(EXTRACT(EPOCH FROM now() - min(next_attempt_at)), 0)
          FROM outbox_events
          WHERE state IN ('pending', 'processing') AND next_attempt_at <= now())::int AS "oldestSeconds"`;

/** The order desk's "Needs attention" (PaymentsService.ordersNeedingAttention), as a count. */
const PAYMENTS_SELECT = `
  SELECT count(DISTINCT a.order_id)::int AS waiting
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  WHERE a.status = 'captured'
    AND a.refunded_minor < a.captured_minor
    AND (a.review IS NOT NULL OR o.status = 'cancelled')`;

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      args: process.argv.slice(2),
      options: {
        base: { type: 'string' },
        'expect-version': { type: 'string' },
        container: { type: 'string' },
        database: { type: 'string' },
        'url-env': { type: 'string' },
        'db-user': { type: 'string' },
        'outbox-minutes': { type: 'string' },
        'backup-dir': { type: 'string' },
        'backup-database': { type: 'string' },
        'backup-hours': { type: 'string' },
        disk: { type: 'string', multiple: true },
        'disk-free-percent': { type: 'string' },
        'cert-days': { type: 'string' },
        skip: { type: 'string', multiple: true },
        'ca-file': { type: 'string' },
        'ca-from-container': { type: 'string' },
        'timeout-seconds': { type: 'string' },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    throw new Refusal(`${error.message}\n${USAGE}`);
  }
  if (values.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (values.base === undefined) throw new Refusal(`--base <origin> is required.\n${USAGE}`);
  const skip = new Set(values.skip ?? []);
  for (const name of skip) {
    if (!CHECKS.includes(name)) throw new Refusal(`--skip takes one of: ${CHECKS.join(', ')}.`);
  }
  const certDays = wholeNumber(values['cert-days'], '--cert-days', 14);
  const outboxMinutes = wholeNumber(values['outbox-minutes'], '--outbox-minutes', 10, 1);
  const backupHours = wholeNumber(values['backup-hours'], '--backup-hours', 26, 1);
  const diskFreePercent = wholeNumber(values['disk-free-percent'], '--disk-free-percent', 15, 1);
  const timeoutMs = wholeNumber(values['timeout-seconds'], '--timeout-seconds', 10, 1) * 1000;

  const site = httpClient({
    base: values.base,
    timeoutMs,
    caPem: extraAuthority({
      caFile: values['ca-file'],
      caFromContainer: values['ca-from-container'],
    }),
  });

  const results = [];
  /** `body` returns what is fine in a few words, or throws a Refusal that says what is wrong. */
  async function check(name, body) {
    if (skip.has(name)) return;
    try {
      results.push({ name, ok: true, detail: await body() });
    } catch (error) {
      results.push({
        name,
        ok: false,
        detail:
          error instanceof Refusal
            ? error.message.split('\n')[0]
            : `the check itself failed: ${error.message}`,
      });
    }
  }
  const must = (condition, message) => {
    if (!condition) throw new Refusal(message);
  };

  // --- From outside ---------------------------------------------------------------------------
  let certificate;
  await check('live', async () => {
    const response = await site.get('/api/v1/health');
    certificate = response.certificate;
    const body = jsonOf(response);
    must(
      response.status === 200 && body?.status === 'ok',
      `the API does not answer (liveness ${response.status})`,
    );
    if (values['expect-version'] !== undefined) {
      must(
        body.version === values['expect-version'],
        `version ${body.version} is answering, not ${values['expect-version']}`,
      );
    }
    return `version ${body.version}`;
  });

  await check('ready', async () => {
    const response = await site.get('/api/v1/health/ready');
    const body = jsonOf(response);
    if (response.status === 200 && body?.status === 'ready') return 'ready';
    const checks = body?.checks;
    must(
      false,
      checks === undefined
        ? `not ready (readiness answered ${response.status})`
        : checks.database !== 'up'
          ? 'not ready: the database does not answer'
          : `not ready: migrations are ${checks.migrations}`,
    );
  });

  await check('home', async () => {
    const response = await site.get('/', { headers: { accept: 'text/html' } });
    must(response.status === 200, `the home page answers ${response.status}`);
    return `home page in ${response.ms} ms`;
  });

  if (site.secure) {
    await check('certificate', async () => {
      // The liveness check read it already, unless that check was skipped or never got an answer.
      certificate ??= (await site.get('/api/v1/health')).certificate;
      must(certificate !== undefined, 'the certificate could not be read');
      must(
        certificate.daysLeft > certDays,
        `the certificate ends in ${certificate.daysLeft} days (${certificate.expiresAt.slice(0, 10)})`,
      );
      return `certificate ${certificate.daysLeft} days left`;
    });
  }

  // --- From the database ------------------------------------------------------------------------
  const wantsDatabase =
    values.container !== undefined ||
    values.database !== undefined ||
    values['url-env'] !== undefined;
  if (wantsDatabase) {
    let server;
    let database;
    try {
      server = await serverFrom({
        container: values.container,
        urlEnv: values['url-env'],
        dbUser: values['db-user'],
      });
      database = checkedDatabaseName(values.database ?? server.database ?? '', '--database');
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      results.push({
        name: 'database',
        ok: false,
        detail: `the database checks could not start: ${error.message.split('\n')[0]}`,
      });
    }
    if (database !== undefined) {
      await check('outbox', async () => {
        const [row] = await queryRows(server, database, OUTBOX_SELECT, 'The outbox check');
        must(
          row.dead === 0,
          `${row.dead} outbox event${row.dead === 1 ? ' was' : 's were'} given up on (state "dead")`,
        );
        must(
          row.oldestSeconds <= outboxMinutes * 60,
          `the outbox is not draining: ${row.due} due, the oldest for ${Math.round(row.oldestSeconds / 60)} minutes (is the worker running?)`,
        );
        return `outbox ${row.due} due`;
      });
      await check('payments', async () => {
        const [row] = await queryRows(server, database, PAYMENTS_SELECT, 'The payments check');
        must(
          row.waiting === 0,
          `${row.waiting} order${row.waiting === 1 ? ' has' : 's have'} a payment that waits for staff`,
        );
        return 'no payment waits';
      });
      await check('stock', async () => {
        const rows = await queryRows(server, database, STOCK_DIFFERENCES_SELECT, 'The stock check');
        must(
          rows.length === 0,
          `${rows.length} stock record${rows.length === 1 ? ' does' : 's do'} not agree with ${rows.length === 1 ? 'its' : 'their'} history`,
        );
        return 'stock agrees';
      });
    }
  }

  // --- Backups and disks --------------------------------------------------------------------------
  if (values['backup-dir'] !== undefined) {
    await check('backup', async () => {
      const backups = await listBackups(values['backup-dir'], values['backup-database']);
      must(backups.length > 0, `there is no finished backup in ${values['backup-dir']}`);
      const newest = backups.at(-1);
      const hours = (Date.now() - newest.takenAt) / 3_600_000;
      must(
        hours <= backupHours,
        `the newest backup is ${Math.round(hours)} hours old (${newest.name})`,
      );
      return `backup ${Math.max(0, Math.round(hours))} h old`;
    });
  }
  for (const path of values.disk ?? []) {
    await check('disk', async () => {
      let stats;
      try {
        stats = await statfs(path);
      } catch {
        throw new Refusal(`the disk of ${path} cannot be read`);
      }
      const free = Math.floor((Number(stats.bavail) / Number(stats.blocks)) * 100);
      must(free > diskFreePercent, `the disk of ${path} has ${free}% free`);
      return `${path} ${free}% free`;
    });
  }

  const problems = results.filter((result) => !result.ok);
  const line =
    problems.length === 0
      ? `OK ${site.origin}: ${results.map((result) => result.detail).join(', ')}`
      : `PROBLEM ${site.origin}: ${problems.map((result) => result.detail).join('; ')}`;
  process.stdout.write(`${line}\n`);
  if (values.json)
    process.stdout.write(`${JSON.stringify({ ok: problems.length === 0, results })}\n`);
  return problems.length === 0 ? 0 : 1;
}

run(main);
