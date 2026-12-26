// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BAND_COLOUR, paletteOf } from './palette';

const APP = join(import.meta.dirname, '..');
const stylesheet = readFileSync(join(APP, 'app.css'), 'utf8').replaceAll(/\/\*[\s\S]*?\*\//g, '');

/** The custom properties a piece of a stylesheet sets, by name. */
function propertiesOf(css: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)) {
    if (name !== undefined && value !== undefined) {
      found.set(name, value.replaceAll(/\s+/g, ' ').trim());
    }
  }
  return found;
}

/** The theme: everything the stylesheet declares before the palette's class. */
const theme = propertiesOf(stylesheet.slice(0, stylesheet.indexOf('.palette-peacock {')));
/** The declarations of the palette's class. It holds no rule inside it. */
const peacock = propertiesOf(/\.palette-peacock \{([^{}]*)\}/.exec(stylesheet)?.[1] ?? '');

/** The relative luminance of a colour written as `#rrggbb` (WCAG 2.2). */
function luminance(hex: string): number {
  const channels = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (channels === null) throw new Error(`Not a colour of six digits: ${hex}`);
  const [red = 0, green = 0, blue = 0] = channels.slice(1).map((channel) => {
    const share = Number.parseInt(channel, 16) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The contrast of two colours, from 1 (none) to 21 (black on white). */
function contrast(one: string, other: string): number {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

/** A colour of the peacock palette, or of the theme where the palette leaves it alone. */
function colour(name: string): string {
  const value = peacock.get(`--color-${name}`) ?? theme.get(`--color-${name}`);
  if (value === undefined) throw new Error(`No colour is called ${name}`);
  return value;
}

describe('paletteOf', () => {
  it('is the store’s own palette unless a matched route asks for another', () => {
    expect(paletteOf([])).toBe('default');
    expect(paletteOf([{}, { handle: undefined }, { handle: null }])).toBe('default');
    // the back office says which frame it has, and nothing about colours
    expect(paletteOf([{ handle: { chrome: 'admin' } }])).toBe('default');
    expect(paletteOf([{ handle: 'peacock' }, { handle: { palette: 'navy' } }])).toBe('default');
    expect(paletteOf([{ handle: { palette: true } }])).toBe('default');
  });

  it('is the peacock palette when a matched route asks for it, wherever it stands', () => {
    const asks = { handle: { palette: 'peacock' } };
    expect(paletteOf([asks])).toBe('peacock');
    expect(paletteOf([{ handle: undefined }, asks])).toBe('peacock');
    expect(paletteOf([asks, { handle: { chrome: 'admin' } }])).toBe('peacock');
  });
});

describe('which pages ask', () => {
  it('is the home page and no other', () => {
    const routes = join(APP, 'routes');
    const asking = readdirSync(routes)
      .filter((file) => /\.tsx?$/.test(file) && !/\.spec\./.test(file))
      .filter((file) => /\bpalette\s*:/.test(readFileSync(join(routes, file), 'utf8')));
    expect(asking).toEqual(['home.tsx']);
  });
});

describe('the peacock palette in the stylesheet', () => {
  it('names the band’s colour as the document tells it to the browser', () => {
    expect(theme.get('--color-band')).toBe(BAND_COLOUR.default);
    expect(peacock.get('--color-band')).toBe(BAND_COLOUR.peacock);
    // Outside the palette the band is the ink, as it was before the band had a name.
    expect(theme.get('--color-band')).toBe(theme.get('--color-ink'));
  });

  it('gives new values to tokens the theme has, and to no name of its own by mistake', () => {
    const tokens = [...peacock.keys()].filter((name) => !name.startsWith('--kps-'));
    expect(tokens).toEqual([
      '--color-canvas',
      '--color-surface',
      '--color-sunken',
      '--color-ink',
      '--color-ink-muted',
      '--color-band',
      '--color-border',
      '--color-border-strong',
      '--color-accent',
      '--color-accent-hover',
      '--color-link',
      '--color-focus',
      '--font-sans',
      '--font-heading',
      '--radius-sm',
      '--radius-lg',
    ]);
    for (const name of tokens) expect(theme.has(name), name).toBe(true);
  });

  it('leaves the status colours, white, the code typeface and the shadows alone', () => {
    for (const name of peacock.keys()) {
      expect(name).not.toMatch(
        /^--color-(white|success|warning|danger|info|neutral)|^--font-mono|^--shadow|^--text/,
      );
    }
  });

  it('sets its text in Archivo, with the stand-in face next and a face every device has last', () => {
    for (const name of ['--font-sans', '--font-heading']) {
      expect(peacock.get(name)).toBe("'Archivo', 'Archivo Fallback', Arial, sans-serif");
    }
  });

  it('keeps every pair of text and ground at 4.5 to 1 or more', () => {
    const stage = peacock.get('--kps-peacock') ?? '';
    const soft = peacock.get('--kps-soft') ?? '';
    // Each with its figure to two places, so that a changed colour is noticed here and its
    // contrast is looked at again.
    const pairs: [text: string, ground: string, ratio: number][] = [
      // text and headings
      [colour('ink'), colour('canvas'), 13.59],
      [colour('ink'), colour('surface'), 15.57],
      [colour('ink'), colour('sunken'), 11.48],
      // secondary text
      [colour('ink-muted'), colour('canvas'), 6.96],
      [colour('ink-muted'), colour('surface'), 7.97],
      [colour('ink-muted'), colour('sunken'), 5.88],
      // white on the header's band, on the footer and the dark band, and on the story's stage
      [colour('white'), colour('band'), 10.57],
      [colour('white'), colour('ink'), 15.57],
      [colour('white'), stage, 8.91],
      // pale text on the stage and on the bar under it
      [soft, stage, 7.1],
      [soft, peacock.get('--kps-rail-bg') ?? '', 8.43],
      // the main action, at rest and pointed at
      [colour('ink'), colour('accent'), 5.51],
      [colour('ink'), colour('accent-hover'), 6.97],
      // links in text
      [colour('link'), colour('canvas'), 7.78],
      [colour('link'), colour('surface'), 8.91],
      [colour('link'), colour('sunken'), 6.57],
      // the "Demo" label, which the palette leaves as it is
      [colour('warning'), colour('warning-surface'), 6.34],
      // a label chip of the story
      [colour('white'), peacock.get('--kps-deep') ?? '', 13.84],
    ];
    for (const [text, ground, ratio] of pairs) {
      expect(contrast(text, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(Math.round(contrast(text, ground) * 100) / 100, `${text} on ${ground}`).toBe(ratio);
    }
  });

  it('draws the search button on the band in the deep ink, and white under the pointer', () => {
    // The one rule of the palette that names an element: the tokens alone would make the
    // button the pale mist. White on the ink and the ink on white are in the list above.
    const button = String.raw`\.palette-peacock \.on-inverse form\[role='search'\] > button\[type='submit'\]`;
    const declarationsOf = (block: string | undefined): Record<string, string> => {
      const found: Record<string, string> = {};
      for (const [, name, value] of (block ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
        if (name !== undefined && value !== undefined) found[name] = value.trim();
      }
      return found;
    };
    const atRest = new RegExp(String.raw`${button} \{([^{}]*)\}`).exec(stylesheet)?.[1];
    const pointedAt = new RegExp(
      String.raw`@media \(hover: hover\) \{\s*${button}:hover \{([^{}]*)\}\s*\}`,
    ).exec(stylesheet)?.[1];

    expect(declarationsOf(atRest)).toEqual({
      'background-color': 'var(--color-ink)',
      color: 'var(--color-white)',
    });
    expect(declarationsOf(pointedAt)).toEqual({
      'background-color': 'var(--color-white)',
      color: 'var(--color-ink)',
    });
    // Outside the layers, or the button's own utilities would win.
    const before = stylesheet.slice(0, stylesheet.search(new RegExp(String.raw`${button} \{`)));
    const opened = (before.match(/\{/g) ?? []).length;
    const closed = (before.match(/\}/g) ?? []).length;
    expect(opened).toBe(closed);
  });

  it('keeps the focus ring and the edge of a field visible against every light ground', () => {
    for (const ground of ['canvas', 'surface', 'sunken']) {
      expect(contrast(colour('focus'), colour(ground)), ground).toBeGreaterThanOrEqual(3);
    }
    // the ring is white on the dark grounds
    for (const ground of [colour('band'), colour('ink'), peacock.get('--kps-peacock') ?? '']) {
      expect(contrast(colour('white'), ground), ground).toBeGreaterThanOrEqual(3);
    }
    for (const ground of ['canvas', 'surface']) {
      expect(contrast(colour('border-strong'), colour(ground)), ground).toBeGreaterThanOrEqual(3);
    }
  });
});
