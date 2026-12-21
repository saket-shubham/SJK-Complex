import compression from 'compression';
import express, { type Express, type RequestHandler } from 'express';
import { apiProxy } from './api-proxy.ts';
import type { WebConfig } from './env.ts';
import {
  accessLog,
  baseSecurityHeaders,
  errorHandler,
  pageSecurityPolicy,
  requestId,
  searchVisibility,
} from './http.ts';
import type { Logger } from './logger.ts';

export interface AppParts {
  config: WebConfig;
  log: Logger;
  /** Serves files: Vite's development middleware, or the built client files in production. */
  assets: RequestHandler;
  /** Renders pages with React Router. */
  pages: RequestHandler;
}

/**
 * The web server: one origin for pages, static files and the API.
 *
 *   /api/...     forwarded to the API
 *   files        client JavaScript, CSS and everything in `public/`
 *   anything else  a page, rendered on the server
 *
 * `server.ts` supplies the two parts that differ between development and production; the
 * tests supply stand-ins for them.
 */
export function createApp({ config, log, assets, pages }: AppParts): Express {
  const app = express();
  app.disable('x-powered-by');
  // How many proxies to believe when working out the caller's address.
  app.set('trust proxy', config.trustProxyHops);

  app.use(requestId());
  app.use(accessLog(log));
  app.use(compression());
  app.use(baseSecurityHeaders());
  app.use(searchVisibility(config));
  app.use(...apiProxy(config, log));
  app.use(assets);
  app.use(pageSecurityPolicy(config));
  app.use(pages);
  app.use(errorHandler(log));

  return app;
}
