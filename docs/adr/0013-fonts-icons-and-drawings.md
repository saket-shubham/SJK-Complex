# 0013. Fonts, icons and drawings: self-hosted and original

Date: 19 December 2026. Status: Implemented in Phase 2; owner review pending. Adds three packages to the list in [0012](0012-dependencies-as-installed.md).

## Context

Phase 2 gives the store its look. The master prompt asks for an original identity, for imagery "from authorised sources or original generated assets", and forbids hotlinked images, competitor screenshots and irrelevant stock photos. The Content Security Policy from [0011](0011-web-server-single-origin.md) already refuses anything loaded from another site.

There are no real products yet, and no photographs of any. The brand is a placeholder (decision D1).

## Decision

1. **Fonts are served by the site itself.** Three open-licence families, taken from the `@fontsource` packages and pinned exactly:

   | Package | Version | Used for | Licence |
   |---|---|---|---|
   | `@fontsource/inter` | 5.3.2 | Body text and controls, weights 400 and 600 | SIL Open Font License 1.1 |
   | `@fontsource/barlow-semi-condensed` | 5.3.1 | Headings, weight 600 | SIL Open Font License 1.1 |
   | `@fontsource/jetbrains-mono` | 5.3.1 | Product codes, weight 500 | SIL Open Font License 1.1 |

   They are development dependencies of the web app: the build copies seven font files into the site's own `/assets/` folder, and nothing from the packages runs. None has an install script. Only the Latin and Latin Extended ranges are bundled; the extended files hold the rupee sign and are downloaded only by pages that show a price. Three files are preloaded. Text shows in a system font until a file arrives (`font-display: swap`).

2. **The licence texts are published with the fonts.** `apps/web/public/font-licences.txt` is linked from the footer. It is generated from the installed packages by `npm run assets`, and `npm run assets:check` (part of `npm run check` and of CI) fails when the file no longer matches them.

3. **Icons, the brand mark and every drawing are original SVG, written in this repository.** There is no icon package and no image file from anywhere else:

   | Asset | Where |
   |---|---|
   | 21 line icons | `apps/web/app/components/ui/icon.tsx` |
   | Placeholder brand mark (a hexagonal nut) and the site icon | `apps/web/app/components/layout/brand.tsx`, `apps/web/public/favicon.svg` |
   | One drawing for each of the eight launch categories, and a carton for a category without one | `apps/web/app/components/catalogue/category-illustration.tsx` |
   | The hinge drawing on the home page | `apps/web/app/components/catalogue/hinge-drawing.tsx` |
   | The picture shown when a page is shared (1200 by 630 pixels) | `apps/web/public/share-image.png`, drawn by `scripts/make-web-assets.mjs` |

4. **A drawing is never passed off as a photograph.** A product is shown with its category's drawing, and the product page says so in words. Drawings inside cards are decoration and are hidden from screen readers.

## Alternatives considered

- **A font service on another site.** One more party sees every visitor, the content policy would have to be opened for it, and the page would depend on its uptime.
- **System fonts only.** No cost at all, but no identity either: the condensed heading face is most of what makes the pages look like a hardware catalogue.
- **An icon library.** A dependency to maintain for about twenty shapes.
- **Stock or generated photographs.** There is nothing real to photograph yet. A stock photo of a hinge next to a made-up product would be exactly the "irrelevant stock photo" the brief rules out, and it would suggest a product that does not exist.

## Consequences

- No visitor's browser contacts any other site. A browser test fails if a page requests anything from another origin or a font from outside `/assets/`.
- Upgrading a font package means running `npm run assets` and committing the regenerated licence file; the check fails until that is done.
- Changing the brand (decision D1) means editing `apps/web/app/lib/site.ts` and `brand.tsx`, replacing `favicon.svg`, and running `npm run assets` to redraw the share picture. The script needs Playwright's Chromium; the check does not.
- Text in scripts other than Latin (Hindi, for example) would fall back to the device's own fonts. The interface is English only at launch.
- Real product photographs arrive with the catalogue in Phase 4, each with its source and licence recorded (`product_media` in [DATA_MODEL.md](../DATA_MODEL.md)). Until then every product picture is a category drawing.

## Note of 25 December 2026 (Phase 15)

- There are four font packages now. `@fontsource-variable/archivo` 5.3.1 (SIL Open Font License 1.1, a variable font with weight and width, no install script) serves the home page. The other three serve every other page. Its licence text is in `font-licences.txt` with the others.
- The hinge drawing left the home page and `hinge-drawing.tsx` was removed. The cabinet and the pack symbols that took its place are original drawings in `apps/web/app/components/landing/`.

The reasons are in [0026](0026-landing-page-cabinet-story-as-built.md).
