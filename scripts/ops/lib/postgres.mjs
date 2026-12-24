// How the operations scripts reach PostgreSQL. There are two ways, and every script takes both:
//
//   direct      pg_dump, pg_restore and psql are on the PATH (a server). The connection comes
//               from an environment variable that holds a postgresql:// address (DATABASE_URL
//               unless another is named), or from the standard PG* variables.
//   container   the tools are run inside a named Docker container (`docker exec`), over the
//               container's own socket, as the user in its POSTGRES_USER.
//
// A password is never put on a command line and never printed. In the direct way it travels
// in the child process's environment (PGPASSWORD); in the container way none is needed for
// the socket of the official image, and a PGPASSWORD already in this process's environment
// is handed on by name only (`docker exec -e PGPASSWORD`).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { Refusal, checkedContainerName, checkedDatabaseName } from './cli.mjs';

/** Settings that make text read from the database the same wherever it is read. */
const SESSION_SETTINGS = [
  "SET TimeZone = 'UTC';",
  "SET DateStyle = 'ISO, YMD';",
  "SET IntervalStyle = 'postgres';",
  "SET bytea_output = 'hex';",
  'SET extra_float_digits = 1;',
].join('\n');

/** Runs a program and collects what it prints. Never uses a shell. */
function collect(command, args, { env, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: env ?? process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const out = [];
    const err = [];
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => err.push(chunk));
    child.on('error', (error) => {
      reject(
        error.code === 'ENOENT' ? new Refusal(`"${command}" was not found on the PATH.`) : error,
      );
    });
    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

/** What a failed tool said, kept short. It names no password: the tools never print one. */
function firstLines(text, lines = 6) {
  return text.trim().split(/\r?\n/).slice(0, lines).join('\n');
}

/** The parts of a postgresql:// address, as the PG* variables libpq reads. */
function environmentFromUrl(value, variable) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Refusal(`${variable} is not a postgresql:// address.`);
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new Refusal(`${variable} is not a postgresql:// address.`);
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  const env = {
    PGHOST: url.hostname,
    PGPORT: url.port === '' ? '5432' : url.port,
    PGUSER: decodeURIComponent(url.username),
  };
  if (url.password !== '') env.PGPASSWORD = decodeURIComponent(url.password);
  const sslmode = url.searchParams.get('sslmode');
  if (sslmode !== null) env.PGSSLMODE = sslmode;
  return { env, database };
}

/**
 * Works out which server a script talks to from its options.
 *
 * @param {{ container?: string, urlEnv?: string, dbUser?: string }} options
 * @returns {Promise<Server>} `database` is the one the address names, when there is one.
 */
export async function serverFrom({ container, urlEnv, dbUser }) {
  if (container !== undefined) {
    checkedContainerName(container);
    let user = dbUser;
    if (user === undefined) {
      const asked = await collect('docker', ['exec', container, 'printenv', 'POSTGRES_USER']);
      if (asked.code !== 0) {
        throw new Refusal(
          `Could not ask the container "${container}" for its database user: ${firstLines(asked.stderr, 2) || 'is it running?'}`,
        );
      }
      user = asked.stdout.trim();
    }
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(user ?? '')) {
      throw new Refusal('The database user is not a plain name. Give it with --db-user.');
    }
    return {
      kind: 'container',
      container,
      user,
      label: `container ${container}`,
      database: undefined,
    };
  }

  const variable = urlEnv ?? 'DATABASE_URL';
  const address = process.env[variable];
  if (address !== undefined && address !== '') {
    const { env, database } = environmentFromUrl(address, variable);
    return {
      kind: 'direct',
      env,
      label: `${env.PGHOST}:${env.PGPORT}`,
      database: database === '' ? undefined : database,
    };
  }
  if (process.env.PGHOST !== undefined && process.env.PGHOST !== '') {
    return {
      kind: 'direct',
      env: {},
      label: `${process.env.PGHOST}:${process.env.PGPORT ?? '5432'}`,
      database: process.env.PGDATABASE,
    };
  }
  throw new Refusal(
    `Say where the database is: --container <name> for a Docker container, or set ${variable} (or PGHOST and the other PG* variables) in the environment.`,
  );
}

/**
 * The command line and environment that run one PostgreSQL tool against a server.
 * `interactive` keeps standard input open (needed whenever something is piped in).
 */
export function toolInvocation(server, tool, args, { interactive = false } = {}) {
  if (server.kind === 'container') {
    const exec = ['exec'];
    if (interactive) exec.push('-i');
    // By name only: Docker copies the value from this process's environment.
    if (process.env.PGPASSWORD !== undefined && process.env.PGPASSWORD !== '') {
      exec.push('-e', 'PGPASSWORD');
    }
    return {
      command: 'docker',
      args: [...exec, server.container, tool, '-U', server.user, ...args],
      env: process.env,
    };
  }
  return { command: tool, args, env: { ...process.env, ...server.env } };
}

/** Starts a tool and hands back the child process, for callers that pipe data through it. */
export function spawnTool(server, tool, args, { interactive = false, stdio } = {}) {
  const invocation = toolInvocation(server, tool, args, { interactive });
  return spawn(invocation.command, invocation.args, {
    env: invocation.env,
    stdio: stdio ?? ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
}

/** Runs a tool to its end. Throws with what the tool said when it fails. */
export async function runTool(server, tool, args, { input, what } = {}) {
  const invocation = toolInvocation(server, tool, args, { interactive: input !== undefined });
  const result = await collect(invocation.command, invocation.args, {
    env: invocation.env,
    input,
  });
  if (result.code !== 0) {
    throw new Refusal(
      `${what ?? tool} failed (exit ${result.code}) on ${server.label}:\n${firstLines(result.stderr) || firstLines(result.stdout)}`,
    );
  }
  return result.stdout;
}

/** The version line of a tool as the server's side has it: `pg_dump (PostgreSQL) 18.7`. */
export async function toolVersion(server, tool) {
  const invocation =
    server.kind === 'container'
      ? { command: 'docker', args: ['exec', server.container, tool, '--version'], env: process.env }
      : { command: tool, args: ['--version'], env: process.env };
  const result = await collect(invocation.command, invocation.args, { env: invocation.env });
  if (result.code !== 0) {
    throw new Refusal(
      `${tool} could not be run on ${server.label}: ${firstLines(result.stderr, 2)}`,
    );
  }
  return result.stdout.trim();
}

const PSQL_ARGS = ['-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1'];

/** Runs SQL through psql (sent on standard input) and returns what it printed. */
export function runSql(server, database, text, what) {
  return runTool(server, 'psql', [...PSQL_ARGS, '-d', checkedDatabaseName(database)], {
    input: `${SESSION_SETTINGS}\n${text}\n`,
    what: what ?? 'A query',
  });
}

/** Runs one SELECT and returns its rows as objects. */
export async function queryRows(server, database, select, what) {
  const printed = await runSql(
    server,
    database,
    `SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (${select}) AS t;`,
    what,
  );
  return JSON.parse(printed);
}

/**
 * One psql session that stays open inside a read-only transaction with a fixed view of the
 * data. `pg_dump --snapshot` can be given the same view, so that what is counted here is
 * exactly what the dump holds, even while the application keeps writing.
 */
export class SnapshotSession {
  #child;
  #buffer = '';
  #stderr = '';
  #waiting;
  #closed = false;
  #closing = false;
  #counter = 0;
  #tag = randomBytes(6).toString('hex');

  /** The name to give `pg_dump --snapshot`. */
  snapshot = '';

  static async open(server, database) {
    const session = new SnapshotSession();
    session.#child = spawnTool(
      server,
      'psql',
      [...PSQL_ARGS, '-d', checkedDatabaseName(database)],
      {
        interactive: true,
      },
    );
    session.#child.stdout.setEncoding('utf8');
    session.#child.stderr.setEncoding('utf8');
    session.#child.stdout.on('data', (chunk) => {
      session.#buffer += chunk;
      session.#settle();
    });
    session.#child.stderr.on('data', (chunk) => {
      session.#stderr += chunk;
    });
    session.#child.stdin.on('error', () => {});
    session.#child.on('error', (error) => {
      session.#closed = true;
      session.#fail(
        error.code === 'ENOENT'
          ? new Refusal('psql (or docker) was not found on the PATH.')
          : error,
      );
    });
    session.#child.on('close', (code) => {
      session.#closed = true;
      if (session.#closing) return;
      session.#fail(
        new Refusal(
          `The database session ended early (exit ${code ?? 1}) on ${server.label}:\n${firstLines(session.#stderr) || 'no message'}`,
        ),
      );
    });

    const [row] = await session.rows(
      'SELECT pg_export_snapshot() AS snapshot, to_char(now() AT TIME ZONE \'UTC\', \'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"\') AS taken_at',
      `${SESSION_SETTINGS}\nBEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;`,
    );
    session.snapshot = row.snapshot;
    session.takenAt = row.taken_at;
    return session;
  }

  #fail(error) {
    if (this.#waiting !== undefined) {
      const { reject } = this.#waiting;
      this.#waiting = undefined;
      reject(error);
    }
  }

  #settle() {
    if (this.#waiting === undefined) return;
    const { marker, resolve } = this.#waiting;
    const end = this.#buffer.indexOf(marker);
    if (end === -1) return;
    const before = this.#buffer.slice(0, end);
    this.#buffer = this.#buffer.slice(end + marker.length).replace(/^\r?\n/, '');
    this.#waiting = undefined;
    resolve(before);
  }

  /** Runs one SELECT inside the session's transaction and returns its rows as objects. */
  async rows(select, before = '') {
    if (this.#closed) throw new Refusal('The database session is closed.');
    if (this.#waiting !== undefined) throw new Error('One query at a time');
    this.#counter += 1;
    const marker = `@@ops-${this.#tag}-${this.#counter}@@`;
    const answered = new Promise((resolve, reject) => {
      this.#waiting = { marker, resolve, reject };
    });
    this.#child.stdin.write(
      `${before}\nSELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (${select}) AS t;\n\\echo ${marker}\n`,
    );
    return JSON.parse(await answered);
  }

  /** Ends the transaction (it changed nothing) and the session. */
  async close() {
    if (this.#closed) return;
    this.#closing = true;
    this.#waiting = undefined;
    const ended = new Promise((resolve) => this.#child.once('close', resolve));
    this.#child.stdin.end('ROLLBACK;\n\\q\n');
    await ended;
  }
}

// --- What a database holds, read the same way from a source and from a restored copy -------

const USER_TABLES = `
  SELECT n.nspname AS schema, c.relname AS name
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p')
    AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'`;

/** Every table with the number of rows in it, and optionally a fingerprint of its content. */
function tablesSelect(withDigests) {
  // query_to_xml runs the count inside this transaction, so one statement covers every table
  // without a function having to be created in the database.
  const perTable = withDigests
    ? `format('SELECT count(*) AS c, coalesce(encode(sha256(convert_to(string_agg(h, '''' ORDER BY h), ''UTF8'')), ''hex''), '''') AS d FROM (SELECT encode(sha256(convert_to(t::text, ''UTF8'')), ''hex'') AS h FROM %I.%I AS t) AS s', schema, name)`
    : `format('SELECT count(*) AS c FROM %I.%I', schema, name)`;
  return `
    SELECT schema || '.' || name AS "table",
           (xpath('/row/c/text()', x))[1]::text::bigint AS rows
           ${withDigests ? `, coalesce((xpath('/row/d/text()', x))[1]::text, '') AS digest` : ''}
    FROM (
      SELECT schema, name, query_to_xml(${perTable}, false, true, '') AS x
      FROM (${USER_TABLES}) AS u
    ) AS counted
    ORDER BY 1`;
}

const SEQUENCES_SELECT = `
  SELECT schemaname || '.' || sequencename AS "sequence", last_value AS "lastValue"
  FROM pg_sequences
  WHERE schemaname <> 'information_schema' AND schemaname !~ '^pg_'
  ORDER BY 1`;

const HAS_MIGRATIONS = `SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS present`;

const MIGRATIONS_SELECT = `
  SELECT migration_name AS name,
         checksum,
         finished_at IS NOT NULL AS finished,
         rolled_back_at IS NOT NULL AS "rolledBack"
  FROM _prisma_migrations
  ORDER BY migration_name, started_at`;

const HAS_STOCK = `
  SELECT to_regclass('public.inventory') IS NOT NULL
     AND to_regclass('public.stock_movements') IS NOT NULL
     AND to_regclass('public.stock_reservations') IS NOT NULL AS present`;

/**
 * The check `StockService.reconcile` makes (apps/api/src/modules/inventory/stock.service.ts),
 * in SQL: a stock record's packs on hand and packs reserved must be the sums of its
 * movements, and its reserved packs must be what its holds in force add up to.
 */
export const STOCK_DIFFERENCES_SELECT = `
  SELECT i.id AS "inventoryId",
         i.on_hand AS "onHand",
         COALESCE(m.on_hand, 0) AS "historyOnHand",
         i.reserved,
         COALESCE(m.reserved, 0) AS "historyReserved",
         COALESCE(r.held, 0) AS "heldByReservations"
  FROM inventory i
  LEFT JOIN (
    SELECT inventory_id,
           SUM(delta_on_hand)::int AS on_hand,
           SUM(delta_reserved)::int AS reserved
    FROM stock_movements
    GROUP BY inventory_id
  ) m ON m.inventory_id = i.id
  LEFT JOIN (
    SELECT inventory_id, SUM(qty)::int AS held
    FROM stock_reservations
    WHERE status = 'active'
    GROUP BY inventory_id
  ) r ON r.inventory_id = i.id
  WHERE i.on_hand <> COALESCE(m.on_hand, 0)
     OR i.reserved <> COALESCE(m.reserved, 0)
     OR i.reserved <> COALESCE(r.held, 0)
  ORDER BY i.id`;

const STOCK_TOTALS_SELECT = `
  SELECT (SELECT count(*) FROM inventory)::int AS records,
         (SELECT COALESCE(SUM(on_hand), 0) FROM inventory)::bigint AS "onHand",
         (SELECT COALESCE(SUM(reserved), 0) FROM inventory)::bigint AS reserved,
         (SELECT count(*) FROM stock_movements)::bigint AS movements,
         (SELECT COALESCE(SUM(qty), 0) FROM stock_reservations WHERE status = 'active')::bigint AS "heldByActiveReservations",
         (SELECT count(*) FROM (${STOCK_DIFFERENCES_SELECT}) AS d)::int AS differences`;

/**
 * Reads everything the verification compares, through `rows`, which is either a
 * `SnapshotSession`'s method (a source being backed up) or a plain query (a restored copy).
 *
 * @param {(select: string) => Promise<any[]>} rows
 */
export async function describeDatabase(rows, { digests = false } = {}) {
  const tables = await rows(tablesSelect(digests));
  const sequences = await rows(SEQUENCES_SELECT);

  const [{ present: hasMigrations }] = await rows(HAS_MIGRATIONS);
  const migrations = hasMigrations ? await rows(MIGRATIONS_SELECT) : [];

  const [{ present: hasStock }] = await rows(HAS_STOCK);
  const stock = hasStock
    ? { checked: true, ...(await rows(STOCK_TOTALS_SELECT))[0] }
    : { checked: false };

  const [{ version }] = await rows(`SELECT current_setting('server_version') AS version`);

  return {
    serverVersion: version,
    tableCount: tables.length,
    rowsTotal: tables.reduce((sum, table) => sum + Number(table.rows), 0),
    tables: Object.fromEntries(tables.map((table) => [table.table, Number(table.rows)])),
    ...(digests
      ? { digests: Object.fromEntries(tables.map((table) => [table.table, table.digest])) }
      : {}),
    sequences: Object.fromEntries(sequences.map((row) => [row.sequence, row.lastValue])),
    migrationsTablePresent: hasMigrations,
    migrations,
    migrationCount: migrations.filter((row) => row.finished && !row.rolledBack).length,
    stock,
  };
}

/** `describeDatabase` for a database that nothing is writing to (a restored copy). */
export function describeQuietDatabase(server, database, options) {
  return describeDatabase((select) => queryRows(server, database, select), options);
}

/** True when the server has a database of this name. */
export async function databaseExists(server, name, maintenanceDatabase = 'postgres') {
  const rows = await queryRows(
    server,
    maintenanceDatabase,
    `SELECT 1 AS found FROM pg_database WHERE datname = '${checkedDatabaseName(name)}'`,
    'Looking for the database',
  );
  return rows.length > 0;
}

/**
 * How many things somebody made are in a database: tables, views, sequences, functions and
 * types outside PostgreSQL's own schemas. Zero means it is empty and safe to restore into.
 */
export async function userObjectCount(server, database) {
  const [row] = await queryRows(
    server,
    database,
    `SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_')
          + (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_')
          AS objects`,
    'Looking into the database',
  );
  return Number(row.objects);
}
