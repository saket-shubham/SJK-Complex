// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHORT_QUERY, WIDE_QUERY } from './queries.ts';

describe('the layout queries', () => {
  it('are the texts of the plan, to the letter', () => {
    expect(WIDE_QUERY).toBe(
      '(min-width: 64rem) and (min-height: 30rem) and (min-aspect-ratio: 5/4)',
    );
    expect(SHORT_QUERY).toBe('(max-height: 29.9375rem)');
  });

  it('leave no height to chance: the short layout ends one px below where the wide one begins', () => {
    const wideFrom = /\(min-height: ([\d.]+)rem\)/.exec(WIDE_QUERY)?.[1];
    const shortTo = /\(max-height: ([\d.]+)rem\)/.exec(SHORT_QUERY)?.[1];
    expect(wideFrom).toBeDefined();
    expect(shortTo).toBeDefined();
    // at the usual text size of 16 px to the rem
    expect(Number(wideFrom) * 16 - Number(shortTo) * 16).toBe(1);
  });

  it('are whole conditions, so that a stylesheet can add its own with "and"', () => {
    for (const query of [WIDE_QUERY, SHORT_QUERY]) {
      expect(query).toMatch(/^\([^()]+\)(?: and \([^()]+\))*$/);
    }
  });
});

// ---------- the stylesheet asks the same two questions ----------
//
// The stylesheet, the scene generator and the page's script decide each for itself which layout
// a window gets. They agree only while all three ask with the same words. A rule that asks
// about the size of the window in words of its own draws a line of its own. A window 479.5 px
// high, for one, is not short by `SHORT_QUERY`, and is not `(min-height: 30rem)` either.

/** The condition of every `@media` rule of a stylesheet, without comments, each on one line. */
function mediaOf(css: string): string[] {
  const rules = css.replaceAll(/\/\*[\s\S]*?\*\//g, ' ');
  return [...rules.matchAll(/@media\b([^{;]*)[{;]/gi)].map((match) =>
    (match[1] ?? '').replaceAll(/\s+/g, ' ').trim(),
  );
}

/** A question about the size or the shape of the window, in any of the ways CSS has to ask. */
const SIZED = /\b(?:width|height|aspect-ratio|orientation|inline-size|block-size)\b/i;

/**
 * What a condition asks about the window's size in words of its own: every alternative of it
 * (the parts between commas) that asks, and holds neither of the two queries to the letter.
 * An alternative that holds one may narrow it further with "and", or turn it round with "not".
 */
function ownQuestions(condition: string): string[] {
  return condition
    .split(',')
    .map((alternative) => alternative.trim())
    .filter(
      (alternative) =>
        SIZED.test(alternative) &&
        !alternative.includes(WIDE_QUERY) &&
        !alternative.includes(SHORT_QUERY),
    );
}

describe('the stylesheet of the story', () => {
  const sheet = readFileSync(join(import.meta.dirname, '../landing.css'), 'utf8');

  it('asks about the size of the window with the two queries only, to the letter', () => {
    const sized = mediaOf(sheet).filter((condition) => SIZED.test(condition));
    // it does ask: a window too low for the story is laid out plainly
    expect(sized.length).toBeGreaterThan(0);
    // and it has a wide layout, asked for by the same words
    expect(sized).toContain(WIDE_QUERY);
    expect(sized.flatMap(ownQuestions)).toEqual([]);
  });

  it('is read whatever form a rule has, and every question of its own is found', () => {
    const kept = [
      `@media ${SHORT_QUERY} { .kps-a { opacity: 1; } }`,
      `@media ${WIDE_QUERY} { .kps-a { opacity: 1; } }`,
      // other questions beside it, and the query over several lines
      `@media (prefers-reduced-motion: no-preference) and ${WIDE_QUERY.replaceAll(' and ', '\n    and ')}\n{ .kps-a { opacity: 1; } }`,
      // narrowed further, and turned round
      `@media ${WIDE_QUERY} and (min-width: 80rem) and (min-height: 45rem) { .kps-a { opacity: 1; } }`,
      `@media not ${SHORT_QUERY} { .kps-a { opacity: 1; } }`,
      `@media ${SHORT_QUERY}, print { .kps-a { opacity: 1; } }`,
      // no question about the size at all
      '@media print { .kps-a { opacity: 1; } }',
      '@media (prefers-reduced-motion: reduce) and (hover: hover) { .kps-a { opacity: 1; } }',
      '@supports (height: 100svh) { .kps-a { height: 100svh; } }',
      '/* @media (max-width: 10rem) { a rule inside a comment is no rule } */',
    ];
    const own = [
      // the other side of the short layout, in words of its own
      '(min-height: 30rem)',
      '(prefers-reduced-motion: no-preference) and (min-height: 30rem)',
      // one condition of the wide layout without the others
      '(min-width: 64rem)',
      // not to the letter
      '(max-height:29.9375rem)',
      '(MAX-HEIGHT: 29.9375rem)',
      '(max-height: 29.94rem)',
      '(min-height: 30rem) and (min-width: 64rem) and (min-aspect-ratio: 5/4)',
      // the same question asked another way
      '(height <= 29.9375rem)',
      '(orientation: landscape)',
      'screen and (max-device-height: 29.9375rem)',
    ];
    const css = [
      ...kept,
      ...own.map((condition) => `@media ${condition} { .kps-a { opacity: 1; } }`),
      // an alternative of its own beside a query
      `@media ${SHORT_QUERY}, (max-width: 20rem) { .kps-a { opacity: 1; } }`,
    ].join('\n');
    expect(mediaOf(css)).toHaveLength(kept.length - 2 + own.length + 1);
    expect(mediaOf(css).flatMap(ownQuestions)).toEqual([...own, '(max-width: 20rem)']);
  });
});
