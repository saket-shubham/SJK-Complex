// Renders a page to HTML on the server. This is React Router's default Node entry with three
// additions: the Content Security Policy nonce is put on every inline script, failures go to
// the structured server log instead of the console, and pages are not cached unless a route
// says otherwise.
import { PassThrough } from 'node:stream';
import { createReadableStreamFromReadable } from '@react-router/node';
import { isbot } from 'isbot';
import { renderToPipeableStream, type RenderToPipeableStreamOptions } from 'react-dom/server';
import {
  ServerRouter,
  isRouteErrorResponse,
  type EntryContext,
  type HandleDataRequestFunction,
  type HandleErrorFunction,
  type RouterContextProvider,
} from 'react-router';
import { isRefusedCrossSitePost } from './lib/refused-post';
import { serverContext } from './server-context';

/** How long a page may keep streaming late content before the rest is abandoned. */
export const streamTimeout = 5_000;

/**
 * Pages are built for one request: they carry that request's script nonce, and from Phase 3
 * the signed-in visitor's own details. So nothing may keep a copy, unless a route's own
 * `headers` says that its page is safe to cache.
 */
function forbidCachingByDefault(headers: Headers): void {
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'no-store');
}

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  loadContext: RouterContextProvider,
): Response | Promise<Response> {
  forbidCachingByDefault(responseHeaders);

  // https://httpwg.org/specs/rfc9110.html#HEAD
  if (request.method.toUpperCase() === 'HEAD') {
    return new Response(null, { status: responseStatusCode, headers: responseHeaders });
  }

  const { nonce, reportError } = loadContext.get(serverContext);

  return new Promise((resolve, reject) => {
    let shellRendered = false;
    const userAgent = request.headers.get('user-agent');

    // Crawlers get the whole page in one piece; browsers get the shell first and the rest as
    // it becomes ready.
    const readyOption: keyof RenderToPipeableStreamOptions =
      (userAgent !== null && isbot(userAgent)) || routerContext.isSpaMode
        ? 'onAllReady'
        : 'onShellReady';

    // Abort a little after the stream timeout so rejected boundaries still reach the browser.
    let timeoutId: ReturnType<typeof setTimeout> | undefined = setTimeout(
      () => abort(),
      streamTimeout + 1_000,
    );

    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter context={routerContext} url={request.url} nonce={nonce} />,
      {
        nonce,
        [readyOption]() {
          shellRendered = true;
          const body = new PassThrough({
            final(callback) {
              clearTimeout(timeoutId);
              timeoutId = undefined;
              callback();
            },
          });

          responseHeaders.set('Content-Type', 'text/html; charset=utf-8');
          pipe(body);
          resolve(
            new Response(createReadableStreamFromReadable(body), {
              headers: responseHeaders,
              status: responseStatusCode,
            }),
          );
        },
        onShellError(error: unknown) {
          // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- whatever was thrown goes to React Router unchanged; it decides how to answer
          reject(error);
        },
        onError(error: unknown) {
          responseStatusCode = 500;
          // Errors before the shell reject above and are reported through handleError.
          if (shellRendered) {
            reportError(error, 'Page rendering failed after the response had started');
          }
        },
      },
    );
  });
}

/**
 * Called for the data requests the browser makes when it moves between pages without a full
 * reload. They carry the same content as the pages, so the same caching rule applies.
 */
export const handleDataRequest: HandleDataRequestFunction = (response) => {
  forbidCachingByDefault(response.headers);
  return response;
};

/** Called by React Router for every error thrown in a loader, an action or while rendering. */
export const handleError: HandleErrorFunction = (error, { request, context }) => {
  // A visitor who navigated away aborts the request; that is not a failure.
  if (request.signal.aborted) return;
  // Neither is an address that does not exist, or any other answer in the 4xx range: the
  // visitor gets the matching page and the access log records the status.
  if (isRouteErrorResponse(error) && error.status < 500) return;
  // Nor is a form posted from another site, which React Router refuses before any action
  // runs: the answer is 400 and the access log has it.
  if (isRefusedCrossSitePost(error, request)) return;
  context.get(serverContext).reportError(error, 'Page request failed');
};
