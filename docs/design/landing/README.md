# The approved landing page design

These are the sources of the design the owner approved on 24 December 2026 for the home page: one kitchen cabinet that assembles itself as the visitor scrolls (the "cabinet story", in the colours called "Peacock wall"). Phase 15 builds it into the web app.

Nothing in this folder is run by the site. Each source file is a byte copy of the design's file with `.txt` added to its name, so that the formatter and the linter leave it alone.

| File | What it is |
| --- | --- |
| `BRIEF.md` | The brief the design was drawn from. It was written for the designers; the folders it names are those of the design work, not of this repository. |
| `Landing.dc.html.txt` | The finished design as one file (a component of a design canvas). It loads its typeface from another site; the built page does not. |
| `build.cjs.txt` | The scene: every panel, fitting and bolt, and how they are put together. |
| `logic.js.txt` | The behaviour: where every part is at each point of the scroll, the camera, the counter and the labels. |
| `ui.cjs.txt` | The words, the header, the chapter rail and the shopping sections. |
| `Main.dc.html.txt` | The first, flat design. The pack symbols were taken from it. |
| `sortcheck.cjs.txt`, `chips.cjs.txt`, `fit.cjs.txt` | The designer's checks of drawing order, label chips and fit. |
| `shoot.cjs.txt`, `support.js.txt` | The script and the stand-in runtime that rendered the pictures. |
| `shots/sheet-desktop.png`, `shots/sheet-phone.png` | Contact sheets of the approved pictures at desktop size (1440 x 900) and at phone size (390 x 844). |

## What the owner decided

- 24 December 2026: this design is approved.
- 25 December 2026, after pictures of the built page standing still: the look is approved, and the header stays on the screen of the home page while scrolling.

## Where the built page differs

The store's own header is kept, in these colours. The words of a chapter slide instead of fading in one place. The parts float for 4.5 seconds, not 8. On a phone the bar has number marks and no arrows, and the cabinet is smaller than drawn, because the header stays. Some words were changed so that they stay true. The reasons are in [ADR 0026](../../adr/0026-landing-page-cabinet-story-as-built.md); the built page is described in [UI_UX_SPEC.md](../../UI_UX_SPEC.md) section 20.
