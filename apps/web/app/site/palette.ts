// Which colours and typeface a page is drawn in.
//
// Every page has the store's own: the tokens of app.css. A route can ask for another with
// `export const handle = { palette: 'peacock' } as const;`. The document (root.tsx) then puts
// the class `palette-peacock` on <body>, where app.css gives the tokens their other values,
// names the colour of the browser's own bars to match, and asks early for that palette's font
// file in place of the three the other pages need. Nothing else in a page knows about it.
//
// Only the home page asks (Phase 15). To give the whole site that look, move the values of
// `.palette-peacock` into the theme of app.css and delete the class, the handle and this file.

export type Palette = 'default' | 'peacock';

/**
 * The colour of the header's band in each palette: `--color-band` in app.css. The document
 * tells the browser this colour (`theme-color`), so that a phone tints its bars to match.
 */
export const BAND_COLOUR: Readonly<Record<Palette, string>> = {
  default: '#14213d',
  peacock: '#00464e',
};

/**
 * The palette the matched routes ask for. One route that asks is enough: the document has
 * one <body>, so a page and the layouts around it cannot be drawn in different palettes.
 */
export function paletteOf(matches: readonly { handle?: unknown }[]): Palette {
  const asked = matches.some(
    (match) => (match.handle as { palette?: unknown } | null | undefined)?.palette === 'peacock',
  );
  return asked ? 'peacock' : 'default';
}
