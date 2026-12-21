import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, raw, type RequestHandler } from 'express';
import { Logger } from 'nestjs-pino';
import { API_BASE_PATH, REQUEST_ID_HEADER } from '@app/contracts';
import type { AppConfig } from './platform/config/app-config.js';
import { requestIdMiddleware } from './platform/http/request-id.js';
import { securityHeaders } from './platform/http/security-headers.js';
import { setupOpenApi } from './platform/openapi/openapi.js';

/**
 * The two requests that carry a file inside their JSON: a product picture and a catalogue
 * import. Every other request keeps the small default limit.
 */
const LARGE_BODY_ROUTES: readonly RegExp[] = [
  new RegExp(`^${API_BASE_PATH}/admin/imports/?$`),
  new RegExp(`^${API_BASE_PATH}/admin/catalogue/products/[^/]+/media/?$`),
];

/** Room for a 2 MB picture written as base64, with its other fields. */
const LARGE_BODY_LIMIT = '4mb';

/**
 * Reads the body of the requests listed above with a higher size limit. The default parser,
 * which runs afterwards, leaves a body that has already been read alone.
 */
function largeBodyParser(): RequestHandler {
  const parse = json({ limit: LARGE_BODY_LIMIT });
  return (request, response, next) => {
    if (request.method === 'POST' && LARGE_BODY_ROUTES.some((route) => route.test(request.path))) {
      parse(request, response, next);
      return;
    }
    next();
  };
}

/** Where a payment provider sends its messages. */
const WEBHOOK_ROUTE = new RegExp(`^${API_BASE_PATH}/webhooks/payments/[^/]+/?$`);

/** A provider's message is a few hundred bytes. */
const WEBHOOK_BODY_LIMIT = '64kb';

/**
 * Keeps the body of a provider's message as the bytes that arrived, whatever its content
 * type says. Its signature is over those bytes: a body parsed and written out again would
 * not be the same text. The default parser leaves a body that has already been read alone.
 */
function webhookBodyReader(): RequestHandler {
  const read = raw({ type: () => true, limit: WEBHOOK_BODY_LIMIT });
  return (request, response, next) => {
    if (request.method === 'POST' && WEBHOOK_ROUTE.test(request.path)) {
      read(request, response, next);
      return;
    }
    next();
  };
}

/**
 * Everything about the HTTP application that is not a module: logger, proxy trust, request
 * reference, security headers, CORS, URL versioning and the API reference.
 *
 * `main.ts` and the integration tests both call this, so the tests exercise the application
 * exactly as it is served.
 */
export function configureApp(app: NestExpressApplication, config: AppConfig): void {
  app.useLogger(app.get(Logger));
  app.disable('x-powered-by');
  // How many proxies to believe when working out the caller's address for rate limiting.
  app.set('trust proxy', config.http.trustProxyHops);

  // Registered before the body parsers, so even a request that cannot be parsed has a
  // reference and security headers on its error response.
  app.use(requestIdMiddleware);
  app.use(securityHeaders(config));
  app.use(largeBodyParser());
  app.use(webhookBodyReader());

  // Browsers normally reach the API through the web server on the same origin, where CORS
  // does not apply. This allow-list covers the cases where they call it directly.
  app.enableCors({
    origin: [...config.http.corsAllowedOrigins],
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key', REQUEST_ID_HEADER],
    exposedHeaders: [REQUEST_ID_HEADER, 'Retry-After'],
    maxAge: 600,
  });

  // Routes are served under /api/v1. A breaking change is introduced as /api/v2 next to it.
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  app.enableShutdownHooks();

  if (config.openapi.enabled) {
    setupOpenApi(app, config);
  }
}
