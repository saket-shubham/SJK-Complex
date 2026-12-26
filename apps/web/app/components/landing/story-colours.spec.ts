// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STORY_COLOURS } from './story-colours';

const HERE = import.meta.dirname;
const withoutComments = (css: string): string => css.replaceAll(/\/\*[\s\S]*?\*\//g, '');
const site = withoutComments(readFileSync(join(HERE, '..', '..', 'app.css'), 'utf8'));
const story = withoutComments(readFileSync(join(HERE, 'landing.css'), 'utf8'));

/** The story's own properties as the palette's class sets them, by name. */
const palette = new Map(
  [
    ...(/\.palette-peacock \{([^{}]*)\}/.exec(site)?.[1] ?? '').matchAll(
      /--(kps-[\w-]+):\s*([^;]+);/g,
    ),
  ].map(([, name, value]) => [name ?? '', (value ?? '').trim()]),
);

describe('the swatches of the story’s own colours', () => {
  it('are the properties the palette sets, every one of them and in its order', () => {
    expect(palette.size).toBeGreaterThanOrEqual(8);
    expect(STORY_COLOURS.map(({ name }) => name)).toEqual([...palette.keys()]);
  });

  it('state the value the stylesheet has', () => {
    for (const { name, hex } of STORY_COLOURS) {
      expect(hex, name).toMatch(/^#[0-9A-F]{6}$/);
      expect(hex.toLowerCase(), name).toBe(palette.get(name));
    }
  });

  it('are each painted by a class of the story’s stylesheet that reads the property', () => {
    for (const { name, swatch } of STORY_COLOURS) {
      expect(swatch, name).toBe(name.replace(/^kps-/, 'kps-swatch-'));
      const rule = new RegExp(String.raw`\.${swatch} \{([^{}]*)\}`).exec(story)?.[1];
      expect(rule?.replaceAll(/\s+/g, ' ').trim(), swatch).toBe(
        `background-color: var(--${name});`,
      );
    }
    // And no class for a colour that is not in the list.
    const classes = [...story.matchAll(/\.(kps-swatch-[\w-]+)\b/g)].map(([, name]) => name);
    expect(classes).toEqual(STORY_COLOURS.map(({ swatch }) => swatch));
  });

  it('are not utilities of the site’s stylesheet, which every page would carry', () => {
    for (const { swatch } of STORY_COLOURS) expect(swatch).not.toMatch(/^bg-/);
  });
});
