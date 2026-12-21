import { randomBytes, randomUUID } from 'node:crypto';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import helmet from 'helmet';
import {
  API_BASE_PATH,
  PROBLEM_CONTENT_TYPE,
  PROBLEM_DEFINITIONS,
  REQUEST_ID_HEADER,
  type ErrorCode,
  type ProblemDetails,
} from '@app/contracts';
import type { WebConfig } from './env.ts';
import type { Logger } from './logger.ts';

/** Values this server attaches to a response while handling its request. */
interface RequestState {
  requestId?: string;
  cspNonce?: string;
}

function stateOf(response: Response): RequestState {
  return response.locals as RequestState;
}

/** Paths under /api belong to the API and are forwarded to it. */
export function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

/** The path without its query string, which may carry tokens or personal data. */
function pathOf(request: Request): string {
  return request.originalUrl.split('?', 1)[0] ?? '';
}

/**
 * A caller-supplied reference is accepted only in this shape, so it cannot inject line breaks
 * or other content into logs. The API applies the same rule.
 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Gives every request a reference. It is returned in the `X-Request-Id` header, written on
 * every log line, and passed on to the API, so one visit can be followed through both services.
 */
export function requestId(): RequestHandler {
  return (request, response, next) => {
    const supplied = request.get(REQUEST_ID_HEADER);
    const id = supplied !== undefined && SAFE_REQUEST_ID.test(supplied) ? supplied : randomUUID();
    stateOf(response).requestId = id;
    response.setHeader(REQUEST_ID_HEADER, id);
    next();
  };
}

export function requestIdOf(response: Response): string {
  return stateOf(response).requestId ?? 'unknown';
}

/** The nonce of this response's Content Security Policy, when it has one. */
export function cspNonceOf(response: Response): string | undefined {
  return stateOf(response).cspNonce;
}

/** A header that may be sent once. If it was repeated, the first value is taken. */
export function singleHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The cookies of a request, by name. Values are kept exactly as sent: they are only ever
 * passed on to the API, never read here. If a name is sent twice the first one counts, which
 * is the one a browser lists first because its path is the more specific.
 */
export function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (header === undefined) return cookies;

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const name = part.slice(0, separator).trim();
    if (name !== '' && !cookies.has(name)) cookies.set(name, part.slice(separator + 1).trim());
  }
  return cookies;
}

const HEALTH_PATH = `${API_BASE_PATH}/health`;
/** Built files, Vite's development modules and health probes: far too frequent to log each one. */
const QUIET_PREFIXES = ['/assets/', '/@', '/node_modules/', '/app/', '/favicon', HEALTH_PATH];

/** One line per request: method, path, status and duration. Never headers, bodies or queries. */
export function accessLog(log: Logger): RequestHandler {
  return (request, response, next) => {
    const started = performance.now();
    response.on('finish', () => {
      const path = pathOf(request);
      const status = response.statusCode;
      const routine = QUIET_PREFIXES.some((prefix) => path.startsWith(prefix));
      const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : routine ? 'debug' : 'info';
      log[level](
        {
          req: { id: requestIdOf(response), method: request.method, path },
          res: { statusCode: status },
          responseTime: Math.round(performance.now() - started),
        },
        'request completed',
      );
    });
    next();
  };
}

/**
 * Headers for every response. The Content Security Policy is not set here: pages get one per
 * request (below), and responses forwarded from the API carry the API's own, stricter policy.
 */
export function baseSecurityHeaders(): RequestHandler {
  return helmet({
    contentSecurityPolicy: false,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
}

/**
 * While search indexing is switched off, every response says so in a header as well.
 *
 * Pages already say it in their own tags. The header also covers files and error answers,
 * which have no tags, and it still holds if a page were ever to leave its tag out. With
 * indexing on, nothing is added and each page decides for itself.
 */
export function searchVisibility(config: WebConfig): RequestHandler {
  if (config.searchIndexing) {
    return (_request, _response, next) => next();
  }
  return (_request, response, next) => {
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  };
}

/**
 * Content Security Policy for pages. Everything loads from this origin only, and the inline
 * scripts React Router needs to start the page are allowed by a nonce that changes on every
 * request. Inline styles are not allowed, so components must use classes, not `style`.
 *
 * Development has no policy: Vite's hot-reload client injects inline scripts and styles.
 * The browser tests run against the production build, where the policy is enforced.
 */
export function pageSecurityPolicy(config: WebConfig): RequestHandler {
  if (config.mode !== 'production') {
    return (_request, _response, next) => next();
  }

  const policy = helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: {
      'default-src': ["'self'"],
      'script-src': [
        "'self'",
        (_request, response) => `'nonce-${cspNonceOf(response as Response)}'`,
      ],
      'style-src': ["'self'"],
      'img-src': ["'self'", 'data:'],
      'font-src': ["'self'"],
      'connect-src': ["'self'"],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
    },
  });

  return (request, response, next) => {
    stateOf(response).cspNonce = randomBytes(16).toString('base64');
    policy(request, response, next);
  };
}

/** Sends the API's standard error body, for failures this server reports on the API's behalf. */
export function sendProblem(response: Response, code: ErrorCode): void {
  const { status, title, detail } = PROBLEM_DEFINITIONS[code];
  const body: ProblemDetails = {
    type: 'about:blank',
    title,
    status,
    code,
    detail,
    requestId: requestIdOf(response),
  };
  response
    .status(status)
    .set('Cache-Control', 'no-store')
    .type(PROBLEM_CONTENT_TYPE)
    .send(JSON.stringify(body));
}

/**
 * Last resort for errors nothing else handled. The cause goes to the log; the visitor gets a
 * short message and the reference to quote, never a stack trace.
 */
export function errorHandler(log: Logger): ErrorRequestHandler {
  // Express recognises an error handler by its four parameters, so `next` must stay.
  return (error: unknown, request, response, _next) => {
    const reference = requestIdOf(response);
    log.error(
      { err: error, req: { id: reference, method: request.method, path: pathOf(request) } },
      'Unhandled error while serving a request',
    );

    if (response.headersSent) {
      // Part of a response is already on the wire; closing the connection is all that is left.
      response.destroy();
      return;
    }
    if (isApiPath(request.path)) {
      sendProblem(response, 'INTERNAL_ERROR');
      return;
    }
    response
      .status(500)
      .set('Cache-Control', 'no-store')
      .type('text/plain')
      .send(`Something went wrong on our side. Please try again.\nReference: ${reference}\n`);
  };
}
