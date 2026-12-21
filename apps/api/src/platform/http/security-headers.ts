import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { API_BASE_PATH } from '@app/contracts';
import type { AppConfig } from '../config/app-config.js';

export const DOCS_PATH = `${API_BASE_PATH}/docs`;

/**
 * Security response headers.
 *
 * The API serves data, never pages, so its Content Security Policy forbids everything: if a
 * response were ever rendered by a browser, nothing in it could run or be framed.
 * The interactive API reference is the one exception. It needs its own scripts and styles and
 * is only mounted outside production.
 */
export function securityHeaders(config: AppConfig): RequestHandler {
  const forApi = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'none'"],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'none'"],
        'form-action': ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
  });

  const forDocs = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'", "'unsafe-inline'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:'],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'none'"],
        'form-action': ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
  });

  return (request, response, next) => {
    const isDocs =
      config.openapi.enabled &&
      (request.path === DOCS_PATH ||
        request.path.startsWith(`${DOCS_PATH}/`) ||
        request.path.startsWith(`${DOCS_PATH}-`));
    (isDocs ? forDocs : forApi)(request, response, next);
  };
}
