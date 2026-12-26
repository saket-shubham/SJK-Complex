// Which colours and typeface a page is drawn in (ADR 0030).
//
// The store is drawn in the peacock palette: the document (root.tsx) puts the class
// `palette-peacock` on <body>, where app.css gives the tokens of the theme other values. The
// back office keeps the theme's own. The document also names the colour of the browser's bars
// to match and asks early for that palette's font files. Nothing else in a page knows about it.

export type Palette = 'default' | 'peacock';

/**
 * The colour of the header's band in each palette: `--color-band` in app.css. The document
 * tells the browser this colour (`theme-color`), so that a phone tints its bars to match.
 */
export const BAND_COLOUR: Readonly<Record<Palette, string>> = {
  default: '#14213d',
  peacock: '#00464e',
};

/** The palette of a frame. The document has one <body>, so a page has one palette. */
export function paletteOf(chrome: 'store' | 'admin'): Palette {
  return chrome === 'admin' ? 'default' : 'peacock';
}

/**
 * Whether the header's band stays in the window while the page scrolls. A route asks for it
 * with `export const handle = { band: 'pinned' } as const;`. Only the home page does: its
 * cabinet hangs from the band (app.css, `body.band-pinned`).
 */
export function isBandPinned(matches: readonly { handle?: unknown }[]): boolean {
  return matches.some(
    (match) => (match.handle as { band?: unknown } | null | undefined)?.band === 'pinned',
  );
}
