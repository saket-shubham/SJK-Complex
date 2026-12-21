# 0011. Web tier: server rendering confirmed, one origin, strict content policy

Date: 18 December 2026. Status: Implemented in Phase 1; owner review pending. Confirms and completes [0002](0002-react-vite-rendering.md).

## Context

ADR 0002 chose React Router's Vite plugin with server rendering for public pages, on condition that a spike in Phase 1 showed it working. Building that spike also forced four questions that 0002 left open: which process serves the pages, how the browser reaches the API, what the Content Security Policy is, and how the server's own code is built.

## Spike result

Passed. One page (`/`) is rendered on the server with data fetched from the NestJS API, built for production with `react-router build` and run under Node.

- The HTML arrives with the live data already in it, and the page works with JavaScript switched off.
- The same page then becomes interactive in the browser and refreshes its data through the API.
- Both are covered by the browser tests in `e2e/foundation.spec.ts`, which run against the production build.

The fallback in 0002 (client rendering with build-time prerendering) is not needed.

## Decision

1. **One web server.** `apps/web/server.ts` (Express 5) answers everything the browser asks for: built files, pages rendered through React Router's request handler, and `/api/*`, which it forwards to the API.
2. **One origin.** Browser code only calls relative `/api/v1/...` addresses. The API's address is a server setting (`API_ORIGIN`) and never reaches the browser bundle. Cross-origin rules do not come into play in normal use, and the session cookies of Phase 3 will be first-party. While rendering a page, the server calls the API directly and passes the request reference along.
3. **The proxy states who the caller is.** It discards any `Forwarded` and `X-Forwarded-*` headers sent by the client and writes them from the connection it actually saw. The API trusts exactly one proxy (`TRUST_PROXY_HOPS=1`). Without this a client could choose the address that rate limiting sees.
4. **Content Security Policy from the first page.** In production mode every page is sent with `default-src 'self'`; scripts need a nonce that changes on every response; inline styles, plugins, framing and form posts to other sites are not allowed. Development mode sends no policy, because Vite's hot-reload client injects inline code.
5. **Server code runs as TypeScript.** Node 26 removes the type annotations itself, so `server.ts` and `server/` have no build step. The compiler option `erasableSyntaxOnly` keeps that code to syntax Node can run. Page code is built by Vite as usual.
6. **Development uses the same server**, with Vite attached as middleware. The proxy, the headers and the request reference therefore behave in development as they do in production.

## Consequences

- Production runs two Node processes for requests (web and API) plus the worker. Any reverse proxy placed in front of the web server must be counted in `WEB_TRUST_PROXY_HOPS`.
- Components must not use the `style` attribute or raw HTML injection. ESLint rejects both. A third-party script or font can only be added by changing the policy on purpose.
- A page that carries a nonce must not be stored by a shared cache as it is. Caching catalogue pages (Phase 11) needs a decision at that point: a hash-based policy, or caching the data and not the page.
- The web server is a few hundred lines of our own code. `apps/web/server/app.spec.ts` tests forwarding, header replacement, error answers and security headers over real local HTTP.
- Running TypeScript directly needs Node 26.14 or later, which `.nvmrc` and `engines` already require. If that ever has to change, the same files compile with `tsc` unchanged.
