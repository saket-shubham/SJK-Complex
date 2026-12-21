// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkSystemStatus } from './system-status';

const READY = {
  status: 'ready',
  checks: { database: 'up', migrations: 'applied' },
  timestamp: '2026-12-18T15:45:04.000Z',
};
const NOT_READY = {
  status: 'not_ready',
  checks: { database: 'down', migrations: 'unknown' },
  timestamp: '2026-12-18T15:45:04.000Z',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(implementation: typeof fetch) {
  const mock = vi.fn(implementation);
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('checkSystemStatus', () => {
  it('reports a ready API', async () => {
    stubFetch(() => Promise.resolve(json(READY)));

    const status = await checkSystemStatus();

    expect(status).toMatchObject({ api: 'reachable', database: 'up', migrations: 'applied' });
    expect(new Date(status.checkedAt).toISOString()).toBe(status.checkedAt);
  });

  it('reports an API that answers "not ready" (503) as reachable, with what is wrong', async () => {
    stubFetch(() => Promise.resolve(json(NOT_READY, 503)));

    expect(await checkSystemStatus()).toMatchObject({
      api: 'reachable',
      database: 'down',
      migrations: 'unknown',
    });
  });

  it('asks the page origin in the browser, and the given address on the server', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(READY)));

    await checkSystemStatus();
    await checkSystemStatus({ baseUrl: 'http://api.internal:3000', requestId: 'req-12345678' });

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/health/ready');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://api.internal:3000/api/v1/health/ready');
    expect(fetchMock.mock.calls[0]?.[1]?.headers).not.toHaveProperty('X-Request-Id');
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({ 'X-Request-Id': 'req-12345678' });
  });

  it.each([
    [
      'the web server reports that the API is down',
      () =>
        json(
          {
            type: 'about:blank',
            title: 'Service unreachable',
            status: 502,
            code: 'UPSTREAM_UNAVAILABLE',
            requestId: 'r',
          },
          502,
        ),
    ],
    ['the answer is not JSON', () => new Response('<html>Bad gateway</html>', { status: 502 })],
    ['the answer is JSON of another shape', () => json({ status: 'ok' })],
  ])('reports the API as unreachable when %s', async (_case, respond) => {
    stubFetch(() => Promise.resolve(respond()));

    expect(await checkSystemStatus()).toMatchObject({ api: 'unreachable' });
  });

  it('reports the API as unreachable when the request fails', async () => {
    stubFetch(() => Promise.reject(new TypeError('fetch failed')));

    const status = await checkSystemStatus();

    expect(status.api).toBe('unreachable');
    expect(new Date(status.checkedAt).toISOString()).toBe(status.checkedAt);
  });

  it('gives up on an API that does not answer in time', async () => {
    // Never answers; settles only when the caller aborts.
    stubFetch(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
        }),
    );

    const started = Date.now();
    const status = await checkSystemStatus({ timeoutMs: 30 });

    expect(status.api).toBe('unreachable');
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
