# 0026. The landing page as built: a cabinet that assembles as the visitor scrolls

Date: 25 December 2026. Status: Implemented in Phase 15; the owner approved the look and the pinned header on 25 December 2026, review of this record pending. Amends [0013](0013-fonts-icons-and-drawings.md) (a fourth font package).

## Context

On 24 December 2026 the owner approved a design for the home page ([docs/design/landing](../design/landing/README.md)): one kitchen cabinet, drawn in 3D, that puts itself together while the visitor scrolls, in peacock blue and orange. The site's Content Security Policy refuses styles written as text ([0011](0011-web-server-single-origin.md)), the page has to work without scripts, and nothing about a product may be invented.

## Decision

1. **The scene is HTML and CSS 3D, without an animation library or a new dependency for it.** One pure function (`scene/pose.ts`) says where every part stands at a point of the story. The page's script writes that to the elements one property at a time (`style-writer.ts`), and only what changed. The browser accepts this under `style-src 'self'`, on the production build. It refuses a `style` attribute, `setAttribute('style', ...)` and a `<style>` element. Chromium does not refuse `cssText` and `insertRule`; lint keeps them out.

2. **The geometry is written once and generated.** `scene/scene-def.ts` describes the cabinet. `scripts/make-landing-scene.mjs` (part of `npm run assets`) makes `scene.generated.css` and `scene.generated.ts` from it, with the opening picture in the stylesheet, so that the cabinet stands there before any script runs. `npm run assets:check` fails when they no longer match.

3. **Each chapter is an ordinary section with a real heading.** The design faded six texts in and out in one box. Here the words of a chapter are pinned while the cabinet moves where they fit the free part of the window, and scroll like normal text where they do not; the cabinet then waits for the last line. One `h1`, headings in document order, and the page reads in full without scripts.

4. **The story runs in one of three ways.** `live`: the scroll drives the cabinet. `steps`: one still picture for each chapter, for visitors who ask for less motion and for a device the frame guard finds too slow. `plain`: the page as the server sent it, without scripts and in a window too low for a pinned scene. The setting `kp-story` in the browser's local storage forces one of them, for support and tests.

5. **Motion that starts by itself ends within 4.5 seconds.** The design floated the parts for 8 seconds; motion of more than 5 needs a control to stop it (WCAG 2.2.2).

6. **The header's band stays on the screen on the home page.** The owner asked for this on 25 December. The band holds the name, search, account and cart (one row at every width; the owner asked for one row on phones on 25 December, after seeing two). The demo strip and the category bar scroll away. In a low window nothing is pinned. Other pages keep their header as it was. `--kps-head` in `app.css` is the one place that says how high the band is.

7. **The palette is a scope, not a new theme.** A route asks for it with `handle = { palette: 'peacock' }`; the document puts `palette-peacock` on `<body>`, where the design tokens get other values. Only the home page asks. One token was added, `--color-band`, so that the header band can differ from the text colour.

8. **The typeface is Archivo**, one variable file with weight and width, served by the site from `@fontsource-variable/archivo` 5.3.1. Other pages do not request it.

9. **Products come from the store, by the API that exists.** The web app names which products a chapter shows (`site/landing-story.ts`) and reads them with `GET /compare`, twice, four at a time. A product the public may not see is left out. "Fifty means fifty" and its counter appear only while the store's pack of hex bolts holds 50. No API route, contract or migration was changed.

## Alternatives considered

- **Paused CSS keyframes, or scroll-driven animations.** The site's reduced-motion rule collides with both, both need several hundred kB of keyframes, and scroll timelines do not work in every browser.
- **A 3D library or a film.** A large download, and a film cannot show the store's present products and prices.
- **The new palette on the whole site.** Not asked for at the time. Asked for on 26 December 2026 and done in [ADR 0030](0030-peacock-palette-for-the-store.md), which changes point 7 above.

## Consequences

- A home page view asks the API five times instead of three.
- Changing the cabinet means editing `scene-def.ts` or `pose.ts` and running `npm run assets`, never editing a generated file.
- Not built: a story on a phone held sideways, scroll snapping, the cabinet as an example on `/design-system`.
- Not proven: smoothness on a real phone, and the look in Safari (known issues 118 and 119 of [PROJECT_STATUS.md](../PROJECT_STATUS.md)).

## Amended on 26 December 2026: the phone layout

The owner asked for the remaining problems of the phone layout to be put right.

- **Back and Next on a phone.** While the story runs they take the place of the number marks, with the name of the chapter and a bar of six parts between them. Without scripts the marks are shown, because they are plain links.
- **Parts are named on a phone in the chapters 1 to 5.** Their places are the `compact` offsets of `LABELS` in `pose.ts`, a listed deviation from the design (`compact-labels` in `pose.reference.spec.ts`).
- **Less empty room between chapters.** `--kps-gap` is 0.12 of the view instead of 0.3 and `--kps-step` 0.72 instead of 0.9, in the compact layout only.
- **The drawing order of the cabinet's parts is fixed by the generator** (`CABINET_ORDER` in `scripts/make-landing-scene.mjs`). Firefox hid the handles of the drawers in the old order.
