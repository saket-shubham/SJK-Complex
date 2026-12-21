import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { RequestHandler } from 'express';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { problemDetailsSchema } from '@app/contracts';
import { createApp } from './create-app.ts';
import type { WebConfig, WebMode } from './env.ts';
import { cspNonceOf } from './http.ts';

/** What the stand-in API received. */
interface Received {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()));
});

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      closers.push(
        () =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      );
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    });
  });
}

/** A stand-in for the API: answers every request by describing what it received. */
async function startUpstream(): Promise<{ origin: string; received: Received[] }> {
  const received: Received[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const seen: Received = {
        method: request.method ?? '',
        url: request.url ?? '',
        headers: request.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      received.push(seen);
      response.writeHead(request.url?.startsWith('/api/v1/teapot') ? 418 : 200, {
        'Content-Type': 'application/json',
        'Content-Security-Policy': "default-src 'none'",
        'Set-Cookie': 'sid=abc123; Path=/; HttpOnly; SameSite=Lax',
        'X-Request-Id': String(request.headers['x-request-id']),
      });
      response.end(JSON.stringify(seen));
    });
  });
  return { origin: await listen(server), received };
}

/** An address on this machine where nothing is listening. */
async function closedOrigin(): Promise<string> {
  const server = createServer();
  const origin = await listen(server);
  await closers.pop()?.();
  return origin;
}

interface WebOptions {
  apiOrigin: string;
  mode?: WebMode;
  trustProxyHops?: number;
  searchIndexing?: boolean;
}

/** The real web server with stand-ins for the two parts that come from Vite or the build. */
async function startWeb({
  apiOrigin,
  mode = 'production',
  trustProxyHops = 0,
  searchIndexing = false,
}: WebOptions) {
  const config: WebConfig = {
    mode,
    appEnv: 'test',
    version: 'test',
    host: '127.0.0.1',
    port: 0,
    apiOrigin,
    trustProxyHops,
    publicOrigin: 'http://shop.test',
    searchIndexing,
    log: { level: 'debug', pretty: false },
  };
  const logs: Record<string, unknown>[] = [];
  const log = pino(
    { level: 'debug' },
    { write: (line: string) => logs.push(JSON.parse(line) as Record<string, unknown>) },
  );

  const assets: RequestHandler = (request, response, next) => {
    if (request.path === '/assets/app.css') {
      response.type('text/css').send('body{}');
      return;
    }
    next();
  };
  const pages: RequestHandler = (request, response) => {
    if (request.path === '/boom') {
      throw new Error('database password is hunter2');
    }
    const filler = request.path === '/long' ? 'x'.repeat(20_000) : '';
    response
      .set('X-Seen-Nonce', cspNonceOf(response) ?? 'none')
      .type('text/html')
      .send(`<p>page ${request.path}</p>${filler}`);
  };

  const server = createServer(createApp({ config, log, assets, pages }));
  return { origin: await listen(server), logs };
}

describe('API forwarding', () => {
  it('forwards a request under /api unchanged and returns the answer unchanged', async () => {
    const upstream = await startUpstream();
    const web = await startWeb({ apiOrigin: upstream.origin });

    const response = await fetch(`${web.origin}/api/v1/teapot/7?page=2&q=hinge%20brass`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: 'sid=visitor-1' },
      body: JSON.stringify({ quantity: 4 }),
    });
    const seen = (await response.json()) as Received;

    expect(response.status).toBe(418);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(seen).toMatchObject({
      method: 'POST',
      url: '/api/v1/teapot/7?page=2&q=hinge%20brass',
      body: '{"quantity":4}',
    });
    expect(seen.headers['content-type']).toBe('application/json');
    expect(seen.headers.cookie).toBe('sid=visitor-1');
    // Cookies set by the API reach the browser, on the page's own origin.
    expect(response.headers.get('set-cookie')).toBe('sid=abc123; Path=/; HttpOnly; SameSite=Lax');
  });

  it('tells the API who the caller really is, whatever the caller claims', async () => {
    const upstream = await startUpstream();
    const web = await startWeb({ apiOrigin: upstream.origin });

    await fetch(`${web.origin}/api/v1/items`, {
      headers: {
        'X-Forwarded-For': '6.6.6.6',
        'X-Forwarded-Host': 'evil.example',
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Port': '1',
        Forwarded: 'for=6.6.6.6;host=evil.example',
      },
    });
    const [{ headers } = { headers: {} as IncomingHttpHeaders }] = upstream.received;

    // The address of the connection itself: this test's own loopback socket.
    expect(headers['x-forwarded-for']).toMatch(/^(::ffff:)?127\.0\.0\.1$/);
    expect(headers['x-forwarded-host']).toBe(new URL(web.origin).host);
    expect(headers['x-forwarded-proto']).toBe('http');
    expect(headers['x-forwarded-port']).toBeUndefined();
    expect(headers.forwarded).toBeUndefined();
    // The API itself is addressed by its own host name.
    expect(headers.host).toBe(new URL(upstream.origin).host);
  });

  it('believes one proxy in front of it when configured to, and no more than one', async () => {
    const upstream = await startUpstream();
    const web = await startWeb({ apiOrigin: upstream.origin, trustProxyHops: 1 });

    // "198.51.100.9" is what the visitor claimed; "203.0.113.7" is what the load balancer saw.
    await fetch(`${web.origin}/api/v1/items`, {
      headers: {
        'X-Forwarded-For': '198.51.100.9, 203.0.113.7',
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'shop.example',
      },
    });
    const [{ headers } = { headers: {} as IncomingHttpHeaders }] = upstream.received;

    expect(headers['x-forwarded-for']).toBe('203.0.113.7');
    expect(headers['x-forwarded-proto']).toBe('https');
    expect(headers['x-forwarded-host']).toBe('shop.example');
  });

  it('passes its request reference on, so both services log the same one', async () => {
    const upstream = await startUpstream();
    const web = await startWeb({ apiOrigin: upstream.origin });

    const response = await fetch(`${web.origin}/api/v1/items`);

    const reference = response.headers.get('x-request-id');
    expect(reference).toMatch(/^[0-9a-f-]{36}$/);
    expect(upstream.received[0]?.headers['x-request-id']).toBe(reference);
  });

  it('keeps the policy the API set on its own responses', async () => {
    const upstream = await startUpstream();
    const web = await startWeb({ apiOrigin: upstream.origin });

    const response = await fetch(`${web.origin}/api/v1/items`);

    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'");
  });

  it('answers 502 in the API error format when the API cannot be reached', async () => {
    const apiOrigin = await closedOrigin();
    const web = await startWeb({ apiOrigin });

    const response = await fetch(`${web.origin}/api/v1/items?token=abc123`);
    const text = await response.text();
    const problem = problemDetailsSchema.parse(JSON.parse(text));

    expect(response.status).toBe(502);
    expect(response.headers.get('content-type')).toBe('application/problem+json; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(problem).toMatchObject({ code: 'UPSTREAM_UNAVAILABLE', status: 502 });
    expect(problem.requestId).toBe(response.headers.get('x-request-id'));
    // Nothing about where the API lives, or why it failed, reaches the caller.
    expect(text).not.toContain(new URL(apiOrigin).port);
    expect(text).not.toContain('ECONNREFUSED');

    const warning = web.logs.find((line) => line.msg === 'API request could not be forwarded');
    expect(warning).toMatchObject({ req: { id: problem.requestId, path: '/api/v1/items' } });
    expect(JSON.stringify(web.logs)).not.toContain('abc123');
  }, 15_000);

  it.each(['/', '/apiary', '/api-docs', '/checkout/api/v1'])(
    'does not forward %s: only paths under /api belong to the API',
    async (path) => {
      const upstream = await startUpstream();
      const web = await startWeb({ apiOrigin: upstream.origin });

      const response = await fetch(`${web.origin}${path}`);

      expect(await response.text()).toContain(`<p>page ${path}</p>`);
      expect(upstream.received).toHaveLength(0);
    },
  );
});

describe('request reference', () => {
  it('keeps a well-formed reference from the caller and replaces a malformed one', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin() });

    const kept = await fetch(`${web.origin}/`, { headers: { 'X-Request-Id': 'lb-0193a5b0c1' } });
    const replaced = await fetch(`${web.origin}/`, { headers: { 'X-Request-Id': 'no good!' } });

    expect(kept.headers.get('x-request-id')).toBe('lb-0193a5b0c1');
    expect(replaced.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('response headers for pages', () => {
  it('sets the baseline security headers and does not name the server software', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin() });

    const response = await fetch(`${web.origin}/`);

    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(response.headers.get('strict-transport-security')).toContain('max-age=');
    expect(response.headers.has('x-powered-by')).toBe(false);
  });

  it('gives each page its own Content Security Policy nonce and hands it to the renderer', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin(), mode: 'production' });

    const first = await fetch(`${web.origin}/`);
    const second = await fetch(`${web.origin}/`);
    const nonceOf = (response: Response) =>
      /script-src 'self' 'nonce-([A-Za-z0-9+/=]{22,})'/.exec(
        response.headers.get('content-security-policy') ?? '',
      )?.[1];

    expect(first.headers.get('content-security-policy')).toBe(
      `default-src 'self';script-src 'self' 'nonce-${nonceOf(first)}';style-src 'self';` +
        "img-src 'self' data:;font-src 'self';connect-src 'self';object-src 'none';" +
        "base-uri 'self';form-action 'self';frame-ancestors 'none'",
    );
    expect(nonceOf(first)).toBeDefined();
    expect(nonceOf(first)).not.toBe(nonceOf(second));
    expect(first.headers.get('x-seen-nonce')).toBe(nonceOf(first));
  });

  it('sets no page policy in development, where the hot-reload client needs inline code', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin(), mode: 'development' });

    const response = await fetch(`${web.origin}/`);

    expect(response.headers.has('content-security-policy')).toBe(false);
    expect(response.headers.get('x-seen-nonce')).toBe('none');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('compresses large responses for browsers that accept it', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin() });

    const response = await fetch(`${web.origin}/long`, { headers: { 'Accept-Encoding': 'gzip' } });

    expect(response.headers.get('content-encoding')).toBe('gzip');
    expect((await response.text()).length).toBeGreaterThan(20_000);
  });
});

describe('search engines', () => {
  it('are told to stay away from every kind of response while indexing is off', async () => {
    const upstream = await startUpstream();
    const web = await startWeb({ apiOrigin: upstream.origin });

    for (const path of ['/', '/assets/app.css', '/boom', '/api/v1/anything']) {
      const response = await fetch(`${web.origin}${path}`);
      expect(response.headers.get('x-robots-tag'), path).toBe('noindex, nofollow');
    }
  });

  it('get no header once indexing is on, so each page decides for itself', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin(), searchIndexing: true });

    const response = await fetch(`${web.origin}/`);

    expect(response.headers.has('x-robots-tag')).toBe(false);
  });
});

describe('static files', () => {
  it('are served before pages are considered', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin() });

    const response = await fetch(`${web.origin}/assets/app.css`);

    expect(response.headers.get('content-type')).toContain('text/css');
    expect(await response.text()).toBe('body{}');
  });
});

describe('unexpected errors', () => {
  it('answer 500 with the reference and nothing about the cause', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin() });

    const response = await fetch(`${web.origin}/boom`);
    const text = await response.text();

    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(text).toContain(`Reference: ${response.headers.get('x-request-id')}`);
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('at ');

    // The cause is in the server log, with the same reference.
    const logged = web.logs.find((line) => line.msg === 'Unhandled error while serving a request');
    expect(logged).toMatchObject({
      level: 50,
      req: { id: response.headers.get('x-request-id'), path: '/boom' },
      err: { message: 'database password is hunter2' },
    });
  });
});

describe('access log', () => {
  it('records method, path, status and duration, and never the query string', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin() });

    const response = await fetch(`${web.origin}/account/orders?token=s3cret&email=a%40b.example`);
    await response.text();
    // The line is written when the response has finished, just after the client sees it.
    await new Promise((done) => setTimeout(done, 50));

    const line = web.logs.find((entry) => entry.msg === 'request completed');
    expect(line).toMatchObject({
      level: 30,
      req: { id: response.headers.get('x-request-id'), method: 'GET', path: '/account/orders' },
      res: { statusCode: 200 },
    });
    expect(typeof line?.responseTime).toBe('number');
    expect(JSON.stringify(web.logs)).not.toContain('s3cret');
    expect(JSON.stringify(web.logs)).not.toContain('b.example');
  });

  it('keeps routine requests for built files out of the normal log level', async () => {
    const web = await startWeb({ apiOrigin: await closedOrigin() });

    await (await fetch(`${web.origin}/assets/app.css`)).text();
    await new Promise((done) => setTimeout(done, 50));

    expect(web.logs.find((entry) => entry.msg === 'request completed')).toMatchObject({
      level: 20,
    });
  });
});
