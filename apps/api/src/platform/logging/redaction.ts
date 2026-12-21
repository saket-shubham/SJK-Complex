/**
 * What may and may not appear in logs (NFR-06).
 *
 * Request and response logging is allow-list based: only the fields returned by the
 * serializers below are written. Headers, cookies, query strings and bodies are never logged,
 * so session tokens, one-time links and personal data in them cannot leak through access logs.
 *
 * The redaction paths are a second line of defence for objects that application code logs.
 */

const SENSITIVE_KEYS = [
  'password',
  'passwordHash',
  'currentPassword',
  'newPassword',
  'token',
  'accessToken',
  'refreshToken',
  'sessionToken',
  'secret',
  'mfaSecret',
  'otp',
  'authorization',
  'cookie',
  'set-cookie',
  'x-csrf-token',
  'cardNumber',
  'cvv',
  'databaseUrl',
  'connectionString',
] as const;

function isIdentifier(key: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(key);
}

function at(prefix: string, key: string): string {
  if (isIdentifier(key)) return prefix === '' ? key : `${prefix}.${key}`;
  return `${prefix}["${key}"]`;
}

/** Sensitive keys at the top level and up to two levels down in any logged object. */
export const REDACT_PATHS: string[] = SENSITIVE_KEYS.flatMap((key) => [
  at('', key),
  at('*', key),
  at('*.*', key),
]);

export const REDACT_CENSOR = '[redacted]';

interface LoggedRequest {
  id?: unknown;
  method?: string;
  url?: string;
}

interface LoggedResponse {
  statusCode?: number;
}

/** Drops the query string: it can carry search terms, tokens and other personal data. */
export function pathOnly(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  const queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

export function serializeRequest(request: LoggedRequest): Record<string, unknown> {
  return { id: request.id, method: request.method, path: pathOnly(request.url) };
}

export function serializeResponse(response: LoggedResponse): Record<string, unknown> {
  return { statusCode: response.statusCode };
}
