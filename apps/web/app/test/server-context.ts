import type { ServerContext } from '~/server-context';

interface Reported {
  error: unknown;
  message: string;
}

interface TestServer {
  server: ServerContext;
  /** What page code wrote to the server log. */
  reported: Reported[];
  /** The `Set-Cookie` headers page code passed on to the browser. */
  sentCookies: string[];
}

/**
 * A stand-in for what the web server tells page code about a request. `cookies` are the
 * cookies the browser is pretending to have sent.
 */
export function testServer(
  overrides: Partial<ServerContext> = {},
  cookies: Record<string, string> = {},
): TestServer {
  const reported: Reported[] = [];
  const sentCookies: string[] = [];
  const server: ServerContext = {
    apiOrigin: 'http://api.internal:3000',
    requestId: 'req-123',
    nonce: undefined,
    clientAddress: '203.0.113.7',
    browser: {
      cookies: new Map(Object.entries(cookies)),
      origin: undefined,
      fetchSite: undefined,
      setCookie: (header) => sentCookies.push(header),
    },
    site: { origin: 'http://127.0.0.1:5173', indexing: false },
    cache: new Map(),
    reportError: (error, message) => reported.push({ error, message }),
    ...overrides,
  };
  return { server, reported, sentCookies };
}
