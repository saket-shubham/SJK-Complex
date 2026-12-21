import type { Request, RequestHandler, Response } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { REQUEST_ID_HEADER } from '@app/contracts';
import type { WebConfig } from './env.ts';
import { isApiPath, requestIdOf, sendProblem } from './http.ts';
import type { Logger } from './logger.ts';

/** How long the API may take to start answering before the request is given up on. */
const UPSTREAM_TIMEOUT_MS = 30_000;

/** Headers that tell the API who the caller is. This server is their only trusted author. */
const FORWARDING_HEADERS = [
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-port',
  'x-forwarded-proto',
] as const;

/**
 * Forwards `/api/...` to the API, unchanged in both directions.
 *
 * This is what lets the browser talk to the API on the page's own origin: no cross-origin
 * requests, no API address in the client bundle, and (from Phase 3) session cookies that are
 * never sent to another site.
 *
 * Request bodies are streamed, so nothing in front of this middleware may read them.
 */
export function apiProxy(config: WebConfig, log: Logger): RequestHandler[] {
  const describeCaller: RequestHandler = (request, response, next) => {
    if (!isApiPath(request.path)) {
      next();
      return;
    }

    // Express works these out from the connection, believing forwarding headers only from
    // as many proxies as WEB_TRUST_PROXY_HOPS says stand in front of this server. They must
    // be read before the headers are removed below.
    const { ip, host, protocol } = request;

    // Replace, never append. The API limits requests per caller address and takes that address
    // from these headers, so a value sent by the browser must not survive: a caller could
    // otherwise pretend to be a new visitor on every request.
    for (const header of FORWARDING_HEADERS) {
      delete request.headers[header];
    }
    if (ip !== undefined) request.headers['x-forwarded-for'] = ip;
    if (host !== undefined) request.headers['x-forwarded-host'] = host;
    request.headers['x-forwarded-proto'] = protocol;
    request.headers[REQUEST_ID_HEADER.toLowerCase()] = requestIdOf(response);
    next();
  };

  const forward = createProxyMiddleware<Request, Response>({
    target: config.apiOrigin,
    pathFilter: (pathname) => isApiPath(pathname),
    // The API sees its own host name; the public one travels in X-Forwarded-Host.
    changeOrigin: true,
    // Set above. The proxy's own option keeps a caller-supplied X-Forwarded-For.
    xfwd: false,
    proxyTimeout: UPSTREAM_TIMEOUT_MS,
    on: {
      error(error, request, response) {
        const failure = error as NodeJS.ErrnoException;
        const answerable = 'writeHead' in response;
        log.warn(
          {
            err: { code: failure.code, message: failure.message },
            req: {
              id: answerable ? requestIdOf(response) : undefined,
              method: request.method,
              path: request.originalUrl.split('?', 1)[0],
            },
          },
          'API request could not be forwarded',
        );

        // A raw socket, or a response that has already started: nothing can be added to it.
        if (!answerable || response.headersSent) {
          response.destroy();
          return;
        }
        sendProblem(response, 'UPSTREAM_UNAVAILABLE');
      },
    },
  });

  return [describeCaller, forward as RequestHandler];
}
