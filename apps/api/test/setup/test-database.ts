/**
 * Guards against the most expensive testing mistake: running tests, which delete data,
 * against a database that holds data somebody wants.
 *
 * Tests read their database from TEST_DATABASE_URL only, never from DATABASE_URL, and the
 * database name must end in `_test`. Anything else stops the run before a connection is made.
 */
export function resolveTestDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const value = env.TEST_DATABASE_URL;
  if (value === undefined || value === '') {
    throw new Error(
      'TEST_DATABASE_URL is not set. Copy .env.example to .env, or set it in the environment.',
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('TEST_DATABASE_URL is not a valid connection URL.');
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${database}": the name must end in "_test".`,
    );
  }
  return value;
}

/** Host and port only, for error messages. Never includes credentials. */
export function describeDatabase(connectionUrl: string): string {
  const url = new URL(connectionUrl);
  return `${url.hostname}:${url.port || '5432'}`;
}
