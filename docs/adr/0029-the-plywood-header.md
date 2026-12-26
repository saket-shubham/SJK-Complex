# 0029. The plywood header

Date: 26 December 2026. Status: Implemented; the look was chosen by the owner from three drawings, review of this record pending. Amends [0026](0026-landing-page-cabinet-story-as-built.md).

## Context

The header was a dark band with a search box as wide as the window, and a row of category links under it. The owner found that it looked like a copy of Amazon and asked for another design. Three were drawn; the owner chose the first, "The plywood shelf".

## Decision

1. **The header is a sheet of plywood on the wall**, with its plies at the lower edge. It is the same on every page. The wall behind it is the colour of the page's palette: peacock (at first on the home page only; on every store page since [ADR 0030](0030-peacock-palette-for-the-store.md)). The accent (the mark and the cart) follows the palette too.
2. **No category bar.** From 1024 px the categories are under "Products", each with its drawing, and the three kinds of buyer and the collections under "Shop by need". Both are the browser's own disclosure (`<details>`), so they open without scripts. Scripts close them: Escape, a press or the focus elsewhere, a link that was followed. The drawings are drawn when a menu is first opened, so that no page carries them for nothing.
3. **No long search box.** There is one search form, a short field, or a magnifier on a phone. While it is in use it is a panel under the board. The stylesheet alone does this (`:focus-within`), so it needs no script.
4. **Below 1024 px** the board holds the name, search, account, "Menu" and the cart. The drawer behind "Menu" is unchanged.
5. **The colours of the plywood are tokens** of the theme (`ply`, `ply-pale`, `ply-mid`, `ply-line`), the same in both palettes.

## Consequences

- Reaching a category from the header takes one press more than the bar did. The home page and "All categories" list them as before.
- The search is as many presses as before: the panel opens with the press that starts the typing.
- The board is 72 px high with the wall above it from 768 px (68 before) and 60 px below that (unchanged). `--kps-head` says so.
- The colour a phone gives its own bars is still `band`.
