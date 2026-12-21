// Server only. The `.server` in the file name keeps this module out of the browser bundle:
// the build fails if browser code tries to import it.
import {
  API_BASE_PATH,
  CSRF_HEADER,
  problemDetailsSchema,
  REQUEST_ID_HEADER,
} from '@app/contracts';
import type { z } from 'zod';
import type { ServerContext } from '~/server-context';
import type { ApiResult, ApiSendResult } from './api-result';

/** How long the API may take before the page gives up and says the content is unavailable. */
const READ_TIMEOUT_MS = 4_000;
/**
 * A change is given longer. Giving up early on one would tell the visitor that it failed
 * while it may still be carried out.
 */
const SEND_TIMEOUT_MS = 10_000;

type SendMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Thrown inside this module only, to carry what went wrong to the log. */
class ApiFailure extends Error {
  override name = 'ApiFailure';
}

interface Exchange {
  method: 'GET' | SendMethod;
  path: string;
  body?: unknown;
  csrfToken?: string | undefined;
  headers?: Readonly<Record<string, string>> | undefined;
}

interface Answer {
  status: number;
  /** The parsed JSON body, or `undefined` when the answer had none. */
  body: unknown;
}

/** `name=value` of a `Set-Cookie` header, and whether the header removes the cookie. */
function readSetCookie(header: string): { name: string; value: string; removed: boolean } | null {
  const pair = header.split(';', 1)[0] ?? '';
  const separator = pair.indexOf('=');
  if (separator < 1) return null;
  const value = pair.slice(separator + 1).trim();
  return {
    name: pair.slice(0, separator).trim(),
    value,
    removed: value === '' || /;\s*max-age=0\s*(;|$)/i.test(header),
  };
}

/**
 * One request to the API, made for the visitor whose page is being rendered.
 *
 * The visitor's cookies go with it, so the API knows who is asking; the page server itself
 * never reads them. Cookies the API sets in its answer are passed on to the browser and
 * remembered for the rest of this request.
 */
async function exchange(server: ServerContext, request: Exchange): Promise<Answer> {
  const { browser } = server;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    [REQUEST_ID_HEADER]: server.requestId,
  };
  // The API counts requests per caller address. Without this, every visitor's page would
  // count against the web server's own address.
  if (server.clientAddress !== undefined) headers['X-Forwarded-For'] = server.clientAddress;
  if (browser.cookies.size > 0) {
    headers.Cookie = [...browser.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  const sending = request.method !== 'GET';
  if (sending) {
    // What the API needs to decide whether the form really came from this site: where the
    // browser says it came from, and the token that was in the form.
    if (browser.origin !== undefined) headers.Origin = browser.origin;
    if (browser.fetchSite !== undefined) headers['Sec-Fetch-Site'] = browser.fetchSite;
    if (request.csrfToken !== undefined) headers[CSRF_HEADER] = request.csrfToken;
    headers['Content-Type'] = 'application/json';
    // Headers a change needs beyond these, such as the key that names one attempt. They
    // are added first-come: none may replace what was set above.
    for (const [name, value] of Object.entries(request.headers ?? {})) headers[name] ??= value;
  }

  const response = await fetch(`${server.apiOrigin}${API_BASE_PATH}${request.path}`, {
    method: request.method,
    headers,
    ...(sending ? { body: JSON.stringify(request.body ?? {}) } : {}),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(sending ? SEND_TIMEOUT_MS : READ_TIMEOUT_MS),
  });

  for (const header of response.headers.getSetCookie()) {
    browser.setCookie(header);
    const cookie = readSetCookie(header);
    if (cookie === null) continue;
    if (cookie.removed) browser.cookies.delete(cookie.name);
    else browser.cookies.set(cookie.name, cookie.value);
  }

  const type = response.headers.get('Content-Type') ?? '';
  if (!type.includes('json')) {
    // Free the connection; a body that is not JSON is of no use here.
    await response.body?.cancel();
    return { status: response.status, body: undefined };
  }
  return { status: response.status, body: (await response.json()) as unknown };
}

/** The query string is left out of anything logged: it can hold what a visitor typed. */
function loggedPathOf(path: string): string {
  return path.split('?', 1)[0] ?? path;
}

async function read<T>(
  server: ServerContext,
  path: string,
  schema: z.ZodType<T>,
): Promise<ApiResult<T>> {
  const loggedPath = loggedPathOf(path);

  try {
    const answer = await exchange(server, { method: 'GET', path });
    if (answer.status === 404) return { status: 'not_found' };
    if (answer.status < 200 || answer.status > 299) {
      throw new ApiFailure(`The API answered ${answer.status} for GET ${loggedPath}`);
    }

    const parsed = schema.safeParse(answer.body);
    if (!parsed.success) {
      throw new ApiFailure(`The API's answer for GET ${loggedPath} does not fit the contract`);
    }
    return { status: 'ok', data: parsed.data };
  } catch (error) {
    server.reportError(error, `API request failed: GET ${loggedPath}`);
    return { status: 'unavailable', reference: server.requestId };
  }
}

/**
 * Asks the API for something (`GET /api/v1{path}`) and checks the answer against its schema.
 *
 * It never throws. Within one page request the same question is asked only once: loaders of
 * nested routes that need the same thing share the answer.
 */
export function apiGet<T>(
  server: ServerContext,
  path: string,
  schema: z.ZodType<T>,
): Promise<ApiResult<T>> {
  const cached = server.cache.get(path);
  if (cached !== undefined) return cached as Promise<ApiResult<T>>;

  const pending = read(server, path, schema);
  server.cache.set(path, pending);
  return pending;
}

export interface ApiSend<T> {
  method: SendMethod;
  path: string;
  /** Sent as JSON. An empty object when left out. */
  body?: unknown;
  /** The token from the form that was submitted. The API refuses the change without it. */
  csrfToken: string | undefined;
  /** Further request headers the change needs, such as `Idempotency-Key`. */
  headers?: Readonly<Record<string, string>>;
  /** The shape of the answer when the change is made. */
  schema: z.ZodType<T>;
}

/**
 * Sends a change to the API for the visitor (`POST`, `PUT`, `PATCH` or `DELETE`).
 *
 * It never throws. When the API says no, the result carries the API's own explanation
 * (`refused`), which is written to be shown to the visitor. What was read from the API
 * earlier in this request is forgotten afterwards, because the change may have altered it.
 */
export async function apiSend<T>(
  server: ServerContext,
  send: ApiSend<T>,
): Promise<ApiSendResult<T>> {
  const loggedPath = loggedPathOf(send.path);
  const what = `${send.method} ${loggedPath}`;

  try {
    const answer = await exchange(server, send);

    if (answer.status >= 200 && answer.status <= 299) {
      const parsed = send.schema.safeParse(answer.body);
      if (!parsed.success) {
        throw new ApiFailure(`The API's answer for ${what} does not fit the contract`);
      }
      return { status: 'ok', data: parsed.data };
    }

    if (answer.status >= 400 && answer.status <= 499) {
      const problem = problemDetailsSchema.safeParse(answer.body);
      if (problem.success) return { status: 'refused', problem: problem.data };
    }
    throw new ApiFailure(`The API answered ${answer.status} for ${what}`);
  } catch (error) {
    server.reportError(error, `API request failed: ${what}`);
    return { status: 'unavailable', reference: server.requestId };
  } finally {
    server.cache.clear();
  }
}
