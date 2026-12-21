// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { testServer } from '~/test/server-context';
import { apiGet, apiSend } from './api.server';

const thingSchema = z.object({ name: z.string() });

function json(body: unknown, status = 200, headers: [string, string][] = []): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: [
      ['Content-Type', status >= 400 ? 'application/problem+json' : 'application/json'],
      ...headers,
    ],
  });
}

function problem(code: string, status: number, extra: object = {}): Response {
  return json(
    { type: 'about:blank', title: 'Refused', status, code, requestId: 'api-req-1', ...extra },
    status,
  );
}

/** Replaces `fetch` and returns the mock, so a test can read what was asked. */
function stubFetch(answer: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn((url: string, init: RequestInit) => Promise.resolve(answer(url, init)));
  vi.stubGlobal('fetch', mock);
  return mock;
}

const headersOf = (mock: ReturnType<typeof stubFetch>, call = 0): Headers =>
  new Headers(mock.mock.calls[call]?.[1].headers);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the visitor's cookies", () => {
  it('go to the API with every request, exactly as the browser sent them', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = testServer({}, { session: 'abc.def', csrf: 'browser-1' });

    await apiGet(server, '/things/1', thingSchema);

    expect(headersOf(fetchMock).get('Cookie')).toBe('session=abc.def; csrf=browser-1');
  });

  it('are left out altogether when the browser sent none', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = testServer();

    await apiGet(server, '/things/1', thingSchema);

    expect(headersOf(fetchMock).has('Cookie')).toBe(false);
  });

  it('set by the API are passed on to the browser and used for the rest of the request', async () => {
    const fetchMock = stubFetch((url) =>
      url.endsWith('/first')
        ? json({ name: 'a' }, 200, [
            ['Set-Cookie', 'session=new-token; Path=/; HttpOnly; SameSite=Lax'],
            ['Set-Cookie', 'csrf=browser-9; Path=/; HttpOnly; SameSite=Lax'],
          ])
        : json({ name: 'b' }),
    );
    const { server, sentCookies } = testServer({}, { session: 'old-token' });

    await apiGet(server, '/first', thingSchema);
    await apiGet(server, '/second', thingSchema);

    expect(sentCookies).toEqual([
      'session=new-token; Path=/; HttpOnly; SameSite=Lax',
      'csrf=browser-9; Path=/; HttpOnly; SameSite=Lax',
    ]);
    expect(headersOf(fetchMock, 1).get('Cookie')).toBe('session=new-token; csrf=browser-9');
  });

  it('removed by the API are passed on as removed and no longer sent', async () => {
    const fetchMock = stubFetch((url) =>
      url.endsWith('/first')
        ? json({ name: 'a' }, 200, [['Set-Cookie', 'session=; Path=/; Max-Age=0; HttpOnly']])
        : json({ name: 'b' }),
    );
    const { server, sentCookies } = testServer({}, { session: 'ended', csrf: 'browser-1' });

    await apiGet(server, '/first', thingSchema);
    await apiGet(server, '/second', thingSchema);

    expect(sentCookies).toHaveLength(1);
    expect(headersOf(fetchMock, 1).get('Cookie')).toBe('csrf=browser-1');
  });
});

describe('apiGet', () => {
  it('sends neither an origin nor a form token: reading changes nothing', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = testServer();
    server.browser.origin = 'http://127.0.0.1:5173';
    server.browser.fetchSite = 'same-origin';

    await apiGet(server, '/things/1', thingSchema);

    const headers = headersOf(fetchMock);
    expect(headers.has('Origin')).toBe(false);
    expect(headers.has('X-CSRF-Token')).toBe(false);
    expect(fetchMock.mock.calls[0]?.[1].method).toBe('GET');
  });
});

describe('apiSend', () => {
  const send = {
    method: 'POST',
    path: '/things',
    csrfToken: 'token-1',
    schema: thingSchema,
  } as const;

  it('sends the change as JSON with the form token and where the browser says the form came from', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }, 201));
    const { server } = testServer({}, { csrf: 'browser-1' });
    server.browser.origin = 'http://127.0.0.1:5173';
    server.browser.fetchSite = 'same-origin';

    const result = await apiSend(server, { ...send, body: { name: 'hinge' } });

    expect(result).toEqual({ status: 'ok', data: { name: 'hinge' } });
    const init = fetchMock.mock.calls[0]?.[1];
    const headers = headersOf(fetchMock);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"name":"hinge"}');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-CSRF-Token')).toBe('token-1');
    expect(headers.get('Origin')).toBe('http://127.0.0.1:5173');
    expect(headers.get('Sec-Fetch-Site')).toBe('same-origin');
    expect(headers.get('X-Forwarded-For')).toBe('203.0.113.7');
  });

  it('invents neither an origin nor a token that the browser did not send', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = testServer();

    await apiSend(server, { ...send, csrfToken: undefined });

    const headers = headersOf(fetchMock);
    expect(headers.has('Origin')).toBe(false);
    expect(headers.has('Sec-Fetch-Site')).toBe(false);
    expect(headers.has('X-CSRF-Token')).toBe(false);
  });

  it("returns the API's own explanation when the API says no", async () => {
    stubFetch(() =>
      problem('VALIDATION_FAILED', 422, {
        errors: [{ path: 'name', code: 'TOO_SMALL', message: 'Enter a name' }],
      }),
    );
    const { server, reported } = testServer();

    const result = await apiSend(server, send);

    expect(result.status).toBe('refused');
    if (result.status !== 'refused') return;
    expect(result.problem.code).toBe('VALIDATION_FAILED');
    expect(result.problem.errors).toEqual([
      { path: 'name', code: 'TOO_SMALL', message: 'Enter a name' },
    ]);
    // A refusal is an answer, not a fault: nothing is written to the error log.
    expect(reported).toEqual([]);
  });

  it.each([
    ['a server error', () => problem('INTERNAL_ERROR', 500)],
    ['a refusal that does not say why', () => new Response('nope', { status: 403 })],
    ['an answer that does not fit the contract', () => json({ wrong: true })],
  ])('reports "unavailable" for %s, and logs it', async (_name, answer) => {
    stubFetch(answer);
    const { server, reported } = testServer();

    await expect(apiSend(server, send)).resolves.toEqual({
      status: 'unavailable',
      reference: 'req-123',
    });
    expect(reported).toHaveLength(1);
    expect(reported[0]?.message).toBe('API request failed: POST /things');
  });

  it('reports "unavailable" when the API cannot be reached, without throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    );
    const { server } = testServer();

    await expect(apiSend(server, send)).resolves.toMatchObject({ status: 'unavailable' });
  });

  it('forgets what was read before, because the change may have altered it', async () => {
    let name = 'before';
    const fetchMock = stubFetch((_url, init) => {
      if (init.method === 'POST') name = 'after';
      return json({ name });
    });
    const { server } = testServer();

    await expect(apiGet(server, '/things/1', thingSchema)).resolves.toMatchObject({
      data: { name: 'before' },
    });
    await apiSend(server, send);
    await expect(apiGet(server, '/things/1', thingSchema)).resolves.toMatchObject({
      data: { name: 'after' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('never follows a redirect from the API', async () => {
    const fetchMock = stubFetch(() => json({ name: 'hinge' }));
    const { server } = testServer();

    await apiSend(server, send);

    expect(fetchMock.mock.calls[0]?.[1].redirect).toBe('error');
  });
});
