# 0030. The peacock palette for the whole store

Date: 26 December 2026. Status: Implemented at the owner's request; review of this record pending. Amends [0026](0026-landing-page-cabinet-story-as-built.md) (point 7) and [0029](0029-the-plywood-header.md) (point 1). Answers decision D45.

## Context

Since Phase 15 the home page was peacock blue and orange, in Archivo and with square corners. Every other page kept the navy, the amber, Barlow and Inter of Phase 2, so the look changed when a visitor went on to a category. The owner asked for the shopping pages to have the look of the home page.

## Decision

1. **Every page in the store's frame is drawn in the peacock palette**: home, categories, products, search, brands, cart, checkout, sign-in, account, help, `/design-system` and the error pages. The frame decides (`paletteOf` in `apps/web/app/site/palette.ts`); a route no longer asks.
2. **The back office keeps the theme's own colours and typefaces.** The request was about the shop, and a member of staff sees at once which of the two they are in. So the palette stays a class on `<body>` that gives the tokens other values, and is not moved into the theme.
3. **The pinned band is a separate matter.** Only the home page keeps the header's band on screen. Its route says `handle = { band: 'pinned' }`, and the document adds the class `band-pinned`.
4. **The favicon and the share picture** take the same colours.

## Consequences

- A page of the store fetches one font file for its text and headings in place of three, and the code typeface where a code is shown. Inter and Barlow are fetched by the back office only.
- Contrast is held by `palette.spec.ts` for the palette's own pairs and by the accessibility pass of the browser tests on every page.
- `/design-system` shows the store's colours. The back office's values stand in `docs/UI_UX_SPEC.md`, section 2, and in `app.css`.
- Emails are unchanged.
