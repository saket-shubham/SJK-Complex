import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { builtFiles, FILE_CACHE_CONTROL, hasContentHash } from './static-files.ts';

const ONE_YEAR = 'public, max-age=31536000, immutable';
const ONE_HOUR = 'public, max-age=3600';

describe('hasContentHash', () => {
  it.each([
    'root-B5IJvK7h.css',
    'entry.client-Dz0Uy9ke.js',
    'manifest-ad6fa7fa.js',
    'policies--k6ig7Y-.js',
    'admin-settings-_Meuic1o.js',
    'inter-latin-400-normal-C38fXH4l.woff2',
  ])('finds the hash the build put into %s', (name) => {
    expect(hasContentHash(name)).toBe(true);
  });

  it.each([
    'favicon.svg',
    'share-image.png',
    'no-script.css',
    'font-licences.txt',
    // Eight lower-case letters after a hyphen are a word, not a hash.
    'order-progress.js',
    // Too short and too long.
    'app-B5IJvK7.js',
    'app-B5IJvK7hX.js',
    'B5IJvK7h',
  ])('finds none in %s', (name) => {
    expect(hasContentHash(name)).toBe(false);
  });
});

describe('builtFiles', () => {
  let clientDir: string;
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    clientDir = mkdtempSync(join(tmpdir(), 'web-static-files-'));
    mkdirSync(join(clientDir, 'assets'));
    writeFileSync(join(clientDir, 'assets/root-B5IJvK7h.css'), 'body{}');
    writeFileSync(join(clientDir, 'assets/manifest-ad6fa7fa.js'), 'export {};');
    writeFileSync(join(clientDir, 'assets/inter-latin-400-normal-C38fXH4l.woff2'), 'font');
    writeFileSync(join(clientDir, 'assets/order-progress.js'), 'export {};');
    writeFileSync(join(clientDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(join(clientDir, 'secret-B5IJvK7h.txt'), 'outside assets');

    const app = express();
    app.use(builtFiles(clientDir));
    // A stand-in for the page renderer: it says what it was asked for and sets no lifetime.
    app.use((request, response) => {
      response.type('text/html').send(`<p>page ${request.path}</p>`);
    });
    server = createServer(app);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    rmSync(clientDir, { recursive: true, force: true });
  });

  it.each([
    ['/assets/root-B5IJvK7h.css', 'text/css'],
    ['/assets/manifest-ad6fa7fa.js', 'text/javascript'],
    ['/assets/inter-latin-400-normal-C38fXH4l.woff2', 'font/woff2'],
  ])('lets %s be kept for a year without asking again', async (path, type) => {
    const response = await fetch(`${origin}${path}`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain(type);
    expect(response.headers.get('cache-control')).toBe(ONE_YEAR);
    expect(FILE_CACHE_CONTROL.hashed).toBe(ONE_YEAR);
  });

  it('answers a browser that asks again about a hashed file with "not modified"', async () => {
    const first = await fetch(`${origin}/assets/root-B5IJvK7h.css`);
    const etag = first.headers.get('etag') ?? '';
    expect(etag).not.toBe('');

    // Asked the way a browser asks. (`fetch` adds "Cache-Control: no-cache" to a request that
    // carries a validator of its own, which demands the whole file again.)
    const again = await new Promise<IncomingMessage>((done, failed) => {
      get(`${origin}/assets/root-B5IJvK7h.css`, { headers: { 'If-None-Match': etag } }, done).on(
        'error',
        failed,
      );
    });
    again.resume();

    expect(again.statusCode).toBe(304);
    expect(again.headers['cache-control']).toBe(ONE_YEAR);
  });

  it('gives a file under /assets whose name has no hash an hour, and never "immutable"', async () => {
    const response = await fetch(`${origin}/assets/order-progress.js`);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(ONE_HOUR);
  });

  it('gives a file from public/ an hour, also when its name looks hashed', async () => {
    for (const path of ['/favicon.svg', '/secret-B5IJvK7h.txt']) {
      const response = await fetch(`${origin}${path}`);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('cache-control'), path).toBe(ONE_HOUR);
    }
  });

  it('answers a missing asset 404 in plain text, and forbids keeping that answer', async () => {
    for (const path of ['/assets/gone-AbCd1234.js', '/assets/', '/assets/..%2Ffavicon.svg']) {
      const response = await fetch(`${origin}${path}`);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('content-type'), path).toContain('text/plain');
      expect(response.headers.get('cache-control'), path).toBe('no-store');
      expect(await response.text(), path).toBe('Not found\n');
    }
  });

  it.each([
    '/',
    '/account/orders',
    '/account/orders/root-B5IJvK7h.css',
    '/admin/orders',
    '/p/hinge-AbCd1234.html',
    '/assets-of-the-store',
  ])('passes the page %s on and gives it no lifetime of any kind', async (path) => {
    const response = await fetch(`${origin}${path}`);

    expect(await response.text()).toBe(`<p>page ${path}</p>`);
    expect(response.headers.has('cache-control')).toBe(false);
  });
});
