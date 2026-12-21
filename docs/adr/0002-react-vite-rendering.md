# 0002. React + Vite instead of Next.js; server rendering for public pages

Date: 18 December 2026. Status: Confirmed by the Phase 1 spike. See [0011](0011-web-server-single-origin.md) for the result and the web server design.

## Context

The architecture document specifies Next.js. The master prompt overrides this with React + Vite and React Router, and still requires indexable catalogue pages with metadata, canonical URLs and share previews, using a React-compatible prerender or SSR approach.

A purely client-rendered site would leave product and category pages empty until JavaScript runs. Adding server rendering in Phase 11 would mean reworking routing and data loading written in Phases 2 to 9.

## Decision

Use React Router 8.5.5 with its Vite plugin (`@react-router/dev`, which declares Vite 7 and 8 as supported peers).

- Public catalogue routes (home, categories, category listing, product, policies) are server-rendered, with data loaded from the NestJS API.
- Account, checkout and admin routes are client-rendered and marked `noindex`.
- TanStack Query remains the server-state layer for interactive data.
- The web app never holds business logic or secrets; it calls `/api/v1` like any other client.

## Verification and fallback

Phase 1 includes a small spike: one server-rendered page fetching from the API, built for production and run under Node. The exact configuration will be taken from the official React Router documentation at that point; it has not been verified in this repository yet.

If the spike fails, the fallback is a client-rendered application with build-time prerendering of public pages, and this record is superseded.

## Consequences

- The web app needs a Node process in production, not only static hosting.
- Indexing requirements are met from the first UI phase instead of retrofitted.
- Next.js is not introduced.
