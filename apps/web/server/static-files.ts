import { basename, resolve } from 'node:path';
import express, { type RequestHandler } from 'express';

/**
 * How long a browser, or a cache in front of the site, may keep a file without asking again.
 *
 *   hashed    a file whose name carries a hash of its content (the build's scripts, styles and
 *             fonts under /assets). Other content gets another name, so the copy is good for
 *             ever: a year, and `immutable` so that a reload does not ask either.
 *   unhashed  a file with a fixed name (everything from `public/`, such as the favicon). Its
 *             content can change with the next release under the same name, so an hour.
 *   missing   an address under /assets that names no file. During a release a page of the new
 *             build can ask a server that still runs the old one; that answer must not stick.
 *
 * Pages are not files: this handler passes them on untouched, and the page renderer forbids
 * caching them (`forbidCachingByDefault` in app/entry.server.tsx). Nothing here may ever give
 * a page a lifetime, least of all a page of an account.
 */
export const FILE_CACHE_CONTROL = {
  hashed: 'public, max-age=31536000, immutable',
  unhashed: 'public, max-age=3600',
  missing: 'no-store',
} as const;

/** `root-B5IJvK7h.css`, `manifest-ad6fa7fa.js`: a hyphen, eight characters, the extension. */
const HASH_BEFORE_EXTENSION = /-([A-Za-z0-9_-]{8})\.[a-z0-9]+$/;

/**
 * Whether a file name carries a content hash, as Vite writes them.
 *
 * A word of eight lower-case letters ("order-progress.js") is not taken for a hash. That
 * leaves out the rare hash that happens to consist of lower-case letters alone, which then
 * gets the short lifetime: the safe side to err on.
 */
export function hasContentHash(fileName: string): boolean {
  const hash = HASH_BEFORE_EXTENSION.exec(fileName)?.[1];
  return hash !== undefined && /[A-Z0-9_]/.test(hash);
}

/**
 * Serves what `react-router build` wrote to `build/client`: the hashed files under /assets
 * and the files copied from `public/`. Anything else is passed on to the pages.
 */
export function builtFiles(clientDir: string): RequestHandler {
  const files = express.Router();

  files.use(
    '/assets',
    express.static(resolve(clientDir, 'assets'), {
      index: false,
      // Set below, per file: only a name with a hash may be kept for good.
      cacheControl: false,
      setHeaders(response, filePath) {
        response.setHeader(
          'Cache-Control',
          hasContentHash(basename(filePath))
            ? FILE_CACHE_CONTROL.hashed
            : FILE_CACHE_CONTROL.unhashed,
        );
      },
    }),
  );
  // A missing asset is answered here, cheaply, instead of rendering a whole "not found" page.
  files.use('/assets', (_request, response) => {
    response
      .status(404)
      .set('Cache-Control', FILE_CACHE_CONTROL.missing)
      .type('text/plain')
      .send('Not found\n');
  });
  // Everything from `public/`, such as the favicon.
  files.use(
    express.static(clientDir, {
      index: false,
      cacheControl: false,
      setHeaders(response) {
        response.setHeader('Cache-Control', FILE_CACHE_CONTROL.unhashed);
      },
    }),
  );

  return files;
}
