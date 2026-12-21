// Entry of the server bundle. Unlike its neighbours in this folder, which Node runs directly,
// this file is built by Vite (see vite.config.ts) together with the application in `app/`.
import { createRequestHandler } from '@react-router/express';
import type { Request, RequestHandler, Response } from 'express';
import { RouterContextProvider } from 'react-router';
import { serverContext, type ServerContext } from '~/server-context';

/** What `server.ts` gets when it loads this module, from Vite in development or from `build/`. */
export interface RenderModule {
  /**
   * Returns the Express handler that renders pages.
   * `describe` supplies the per-request values that loaders read through `serverContext`.
   */
  createPageHandler(
    describe: (request: Request, response: Response) => ServerContext,
  ): RequestHandler;
}

export const createPageHandler: RenderModule['createPageHandler'] = (describe) =>
  createRequestHandler({
    build: () => import('virtual:react-router/server-build'),
    getLoadContext(request, response) {
      const context = new RouterContextProvider();
      context.set(serverContext, describe(request, response));
      return context;
    },
  });
