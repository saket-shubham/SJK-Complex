// Web server entry point. Node runs this file directly (it strips the types itself), so there
// is no build step for the server code in `server/`.
//
//   node server.ts --dev    development: pages and modules come from Vite, with hot reload
//   node server.ts          production: serves what `react-router build` wrote to `build/`
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import express, { type RequestHandler } from 'express';
import { createApp } from './server/create-app.ts';
import { ConfigError, loadWebConfig, type WebConfig, type WebMode } from './server/env.ts';
import { cspNonceOf, parseCookies, requestIdOf, singleHeader } from './server/http.ts';
import { createLogger, type Logger } from './server/logger.ts';
import type { RenderModule } from './server/render.ts';

const WEB_ROOT = import.meta.dirname;
const BUILD_DIR = resolve(WEB_ROOT, 'build');
const mode: WebMode = process.argv.includes('--dev') ? 'development' : 'production';

// On a developer machine the settings come from the repository's `.env` file. A deployment
// sets NODE_ENV=production in the real environment, and then the file is never read.
// Variables that are already set always win over the file.
if (process.env.NODE_ENV !== 'production') {
  const envFile = resolve(WEB_ROOT, '../../.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
// React and React Router pick their development or production code from NODE_ENV when they
// are first loaded. How this server was started decides that, not the `.env` file.
process.env.NODE_ENV = mode;

interface Parts {
  assets: RequestHandler;
  pages: RequestHandler;
  close(): Promise<void>;
}

/** Builds the page handler from a loaded render module. */
function pageHandlerFrom(render: RenderModule, config: WebConfig, log: Logger): RequestHandler {
  const site = { origin: config.publicOrigin, indexing: config.searchIndexing };
  return render.createPageHandler((request, response) => ({
    apiOrigin: config.apiOrigin,
    requestId: requestIdOf(response),
    nonce: cspNonceOf(response),
    // Worked out by Express from the connection, believing forwarding headers only from as
    // many proxies as WEB_TRUST_PROXY_HOPS allows.
    clientAddress: request.ip,
    browser: {
      cookies: parseCookies(request.headers.cookie),
      origin: singleHeader(request.headers.origin),
      fetchSite: singleHeader(request.headers['sec-fetch-site']),
      setCookie(header) {
        response.append('Set-Cookie', header);
      },
    },
    site,
    cache: new Map(),
    reportError(error, message) {
      log.error({ err: error, req: { id: requestIdOf(response) } }, message);
    },
  }));
}

async function developmentParts(config: WebConfig, log: Logger): Promise<Parts> {
  const { createServer } = await import('vite');
  const vite = await createServer({ root: WEB_ROOT, server: { middlewareMode: true } });

  // Vite reloads the render module when a source file changes. One handler is kept per
  // loaded copy, so an edit takes effect on the next request without a restart.
  const handlers = new WeakMap<RenderModule, RequestHandler>();
  const pages: RequestHandler = async (request, response, next) => {
    try {
      const render = (await vite.ssrLoadModule('./server/render.ts')) as RenderModule;
      let handler = handlers.get(render);
      if (handler === undefined) {
        handler = pageHandlerFrom(render, config, log);
        handlers.set(render, handler);
      }
      await handler(request, response, next);
    } catch (error) {
      if (error instanceof Error) vite.ssrFixStacktrace(error);
      next(error);
    }
  };

  return { assets: vite.middlewares, pages, close: () => vite.close() };
}

async function productionParts(config: WebConfig, log: Logger): Promise<Parts> {
  const entry = resolve(BUILD_DIR, 'server/index.js');
  if (!existsSync(entry)) {
    throw new Error('The web app has not been built yet. Run: npm run build');
  }
  const render = (await import(pathToFileURL(entry).href)) as RenderModule;

  const assets = express.Router();
  // File names under /assets contain a hash of their content, so they can be cached for good.
  assets.use(
    '/assets',
    express.static(resolve(BUILD_DIR, 'client/assets'), { immutable: true, maxAge: '1y' }),
  );
  // A missing asset is answered here, cheaply, instead of rendering a whole "not found" page.
  assets.use('/assets', (_request, response) => {
    response.status(404).type('text/plain').send('Not found\n');
  });
  // Everything from `public/`, such as the favicon.
  assets.use(express.static(resolve(BUILD_DIR, 'client'), { index: false, maxAge: '1h' }));

  return { assets, pages: pageHandlerFrom(render, config, log), close: () => Promise.resolve() };
}

async function main(): Promise<void> {
  const config = loadWebConfig(process.env, mode);
  const log = createLogger(config);
  const parts =
    mode === 'development'
      ? await developmentParts(config, log)
      : await productionParts(config, log);

  const app = createApp({ config, log, assets: parts.assets, pages: parts.pages });
  const server = app.listen(config.port, config.host, (error) => {
    if (error !== undefined) {
      log.fatal({ err: error }, 'Web server could not start listening');
      process.exit(1);
    }
    log.info(
      { url: `http://${config.host}:${config.port}`, mode, api: config.apiOrigin },
      'Web server listening',
    );
  });

  // On Ctrl+C or a stop signal: finish the requests in progress, then exit.
  const shutdown = (signal: NodeJS.Signals): void => {
    log.info({ signal }, 'Web server shutting down');
    // If something keeps a connection open, do not wait for it for ever.
    setTimeout(() => process.exit(0), 10_000).unref();
    server.close(() => {
      void parts.close().finally(() => process.exit(0));
    });
    server.closeIdleConnections();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((error: unknown) => {
  // A configuration error is a list of what to fix; a stack trace would only bury it.
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
});
