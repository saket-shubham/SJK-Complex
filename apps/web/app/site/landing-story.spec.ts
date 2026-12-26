// @vitest-environment node
import { readFileSync } from 'node:fs';
import { COMPARE_MAX_PRODUCTS, packSchema, SEGMENT_CODES, slugSchema } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  BULK_EXAMPLES,
  CATEGORY_SYMBOL,
  CHAPTERS,
  COUNTED_PACK,
  COUNTED_PRODUCTS,
  FITTING_KINDS,
  GROUP_KIND,
  KIND_CATEGORY,
  PACK_SYMBOLS,
  PRODUCT_SYMBOL,
  STORY_CHOICES,
  TONE_GROUPS,
  type ChapterDefinition,
} from './landing-story';
import { SEGMENTS } from './navigation';

// What the web app writes about the cabinet story. Whether a product or a category named
// here exists is the store's business and is not checked here: one that does not is left out
// of the page (lib/landing.spec.ts). What is checked is that every address could be one, and
// that the tables agree with each other and with the approved design.

const chapters: readonly ChapterDefinition[] = CHAPTERS;
const storyProducts = chapters.flatMap((chapter) => chapter.products);
const linkedCategories = chapters.flatMap((chapter) => chapter.categories);

const SOURCE = readFileSync(new URL('./landing-story.ts', import.meta.url), 'utf8');
/** The behaviour of the approved design, kept in the repository as text. */
const DESIGN = readFileSync(
  new URL('../../../../docs/design/landing/logic.js.txt', import.meta.url),
  'utf8',
);

/** The text of one table of the design: what stands between `this.NAME = ` and `;`. */
function designTable(name: string): string {
  const found = new RegExp(`this\\.${name} = ([^;]+);`).exec(DESIGN);
  if (found?.[1] === undefined) throw new Error(`The design has no table called ${name}.`);
  return found[1];
}

/** Every `first: second` of a text, as the pattern captures the two. */
function pairsIn(text: string, pattern: RegExp): [string, string][] {
  return [...text.matchAll(pattern)].map((match) => [match[1] ?? '', match[2] ?? '']);
}

const isSlug = (text: string): boolean => slugSchema.safeParse(text).success;

describe('every address written for the story', () => {
  it('could be a product of the catalogue', () => {
    const products = [
      ...storyProducts,
      ...Object.keys(PRODUCT_SYMBOL),
      ...BULK_EXAMPLES.map((example) => example.slug),
      ...COUNTED_PRODUCTS,
    ];
    expect(products.length).toBeGreaterThan(0);
    for (const slug of products) expect(isSlug(slug), slug).toBe(true);
  });

  it('could be a category of the catalogue', () => {
    const categories = [
      ...linkedCategories,
      ...Object.values(KIND_CATEGORY),
      ...Object.keys(CATEGORY_SYMBOL),
    ];
    expect(categories.length).toBeGreaterThan(0);
    for (const slug of categories) expect(isSlug(slug), slug).toBe(true);
  });
});

describe('the chapters', () => {
  it('are the opening and five chapters, under the names of the approved design', () => {
    expect(chapters.map(({ id, name }) => [id, name])).toEqual([
      ['start', 'Start'],
      ['doors', 'Doors'],
      ['drawers', 'Drawers'],
      ['sink-and-wall', 'Sink and wall'],
      ['bolts', 'Bolts'],
      ['your-room', 'Your room'],
    ]);
    const designed = [...designTable('NAMES').matchAll(/'([^']+)'/g)].map((match) => match[1]);
    expect(chapters.map((chapter) => chapter.name)).toEqual(designed);
  });

  it('have ids that can stand in an address, each once', () => {
    const ids = chapters.map((chapter) => chapter.id);
    for (const id of ids) expect(isSlug(id), id).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('name each product once, so that a product has one place in the story', () => {
    expect(new Set(storyProducts).size).toBe(storyProducts.length);
    for (const chapter of chapters) {
      expect(new Set(chapter.categories).size, chapter.id).toBe(chapter.categories.length);
    }
  });

  it('leave the opening and the last chapter without products and links', () => {
    for (const chapter of [chapters[0], chapters.at(-1)]) {
      expect(chapter?.products).toEqual([]);
      expect(chapter?.categories).toEqual([]);
    }
  });

  it('name no more products than four requests of the comparison answer', () => {
    // Eight places, each with the store's own product and the sample that stands in for it.
    expect(storyProducts.length).toBeLessThanOrEqual(4 * COMPARE_MAX_PRODUCTS);
    for (const chapter of chapters) expect(chapter.products.length % 2, chapter.id).toBe(0);
  });

  it('count out a product of the bolt chapter, in a pack the store could sell', () => {
    expect(chapters.find((chapter) => chapter.id === 'bolts')?.products).toEqual(COUNTED_PRODUCTS);
    expect(packSchema.safeParse(COUNTED_PACK).success).toBe(true);
    expect(COUNTED_PACK).toEqual({ quantity: 50, unit: 'piece' });
    // The approved design sets as many bolts on the sheet, and its counter ends there.
    expect(DESIGN).toContain(`for (let i = 0; i < ${COUNTED_PACK.quantity}; i++)`);
    expect(DESIGN).toContain(`sc.count >= ${COUNTED_PACK.quantity};`);
  });
});

describe('the kinds of fitting', () => {
  it('each stand for a category of their own', () => {
    expect(Object.keys(KIND_CATEGORY)).toEqual([...FITTING_KINDS]);
    expect(new Set(Object.values(KIND_CATEGORY)).size).toBe(FITTING_KINDS.length);
  });

  it('are the categories the chapters link to, and no others', () => {
    expect([...new Set(linkedCategories)].sort()).toEqual(Object.values(KIND_CATEGORY).sort());
  });

  it('colour the groups of parts as the approved design does', () => {
    const designed = pairsIn(designTable('KIND'), /(\w+): '(\w+)'/g);
    expect(designed).toHaveLength(9);
    expect(GROUP_KIND).toEqual(Object.fromEntries(designed));
    expect(Object.keys(GROUP_KIND)).toEqual([...TONE_GROUPS]);
    // The same groups, in the same order, as the table that says when each is in focus.
    const focused = [...designTable('FOCUS').matchAll(/(\w+): \[\[/g)].map((match) => match[1]);
    expect([...TONE_GROUPS]).toEqual(focused);
  });

  it('are all used by a group of parts', () => {
    expect([...new Set(Object.values(GROUP_KIND))].sort()).toEqual([...FITTING_KINDS].sort());
  });
});

describe('the choices of the last chapter', () => {
  it('are "Everything" and one for each segment of the store', () => {
    expect(STORY_CHOICES.map(({ code, label }) => [code, label])).toEqual([
      ['all', 'Everything'],
      ['home', 'A home'],
      ['office', 'An office'],
      ['project', 'A project'],
    ]);
    const segments = STORY_CHOICES.flatMap(({ segment }) => (segment === null ? [] : [segment]));
    expect([...segments].sort()).toEqual([...SEGMENT_CODES].sort());
    expect(STORY_CHOICES.filter(({ segment }) => segment === null)).toHaveLength(1);
  });

  it('take "A project" to be the segment for businesses', () => {
    expect(STORY_CHOICES.find(({ label }) => label === 'A project')?.segment).toBe('business');
    expect(STORY_CHOICES.find(({ code }) => code === 'all')?.segment).toBeNull();
  });

  it('each have a page of the store to take their line from', () => {
    for (const { segment } of STORY_CHOICES) {
      if (segment === null) continue;
      expect(SEGMENTS.find((entry) => entry.code === segment)?.summary, segment).toBeTruthy();
    }
  });
});

describe('the drawings', () => {
  it('are all known symbols', () => {
    for (const symbol of [...Object.values(CATEGORY_SYMBOL), ...Object.values(PRODUCT_SYMBOL)]) {
      expect(PACK_SYMBOLS, symbol).toContain(symbol);
    }
  });

  it('stand for one category each, and for one own and one sample product each', () => {
    expect(Object.values(CATEGORY_SYMBOL).sort()).toEqual([...PACK_SYMBOLS].sort());
    const fittings = PACK_SYMBOLS.filter((symbol) => symbol !== 'board');
    expect(Object.values(PRODUCT_SYMBOL).sort()).toEqual([...fittings, ...fittings].sort());
  });

  it('give every kind of fitting a drawing', () => {
    for (const slug of Object.values(KIND_CATEGORY)) {
      expect(CATEGORY_SYMBOL[slug], slug).toBeDefined();
    }
  });
});

describe('the example list of the bulk card', () => {
  it('names four places, with an own and a sample product each', () => {
    const slugs = BULK_EXAMPLES.map((example) => example.slug);
    expect(slugs).toHaveLength(8);
    expect(new Set(slugs).size).toBe(8);
  });

  it('asks for whole packs, more than one of each, and names no amount', () => {
    expect(BULK_EXAMPLES.map((example) => example.packs)).toEqual([20, 20, 50, 50, 24, 24, 6, 6]);
    for (const example of BULK_EXAMPLES) {
      expect(Number.isInteger(example.packs) && example.packs >= 2, example.slug).toBe(true);
      expect(Object.keys(example)).toEqual(['slug', 'packs']);
    }
  });
});

describe('the file', () => {
  it('is plain data: it takes only types from elsewhere, and nothing from the server', () => {
    const imports = SOURCE.match(/^import\b[^;]*;/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const statement of imports) {
      expect(statement).toMatch(/^import type /);
      expect(statement).not.toMatch(/\.server/);
    }
    expect(SOURCE).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
    // `export … from` names a module as well, and is no `import` statement. A value handed
    // on from a server-only module would break the build of every component that reads this
    // file, and nothing but the build would say so. So such a module is named in no form,
    // and no module at all is named outside the statements above.
    expect(SOURCE).not.toMatch(/\bfrom\s*['"][^'"]*\.server\b/);
    expect(SOURCE.match(/\bfrom\s*['"]/g)).toHaveLength(imports.length);
  });

  it('states no amount of money', () => {
    expect(SOURCE).not.toMatch(/₹|amountMinor|Minor\b/);
  });
});
