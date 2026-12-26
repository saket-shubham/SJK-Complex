import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support.js';

// Helpers for the cabinet story of the home page (Phase 15). They read what the story tells
// tests about itself: `data-story` on the story (how it runs), and on its probe `data-p` (the
// progress, a whole number where a chapter rests), `data-rests` (where in the page each
// chapter rests) and `data-flights` (where the cabinet moves on from each, "start-end").

export const CHAPTERS = [
  { id: 'start', mark: '00 Start', title: 'The right fitting, in the quantity the job needs' },
  { id: 'doors', mark: '01 Doors', title: 'Hinges first' },
  { id: 'drawers', mark: '02 Drawers', title: 'Slides, handles, a tray' },
  { id: 'sink-and-wall', mark: '03 Sink and wall', title: 'Water in, towels up' },
  { id: 'bolts', mark: '04 Bolts', title: 'Fifty means fifty' },
  { id: 'your-room', mark: '05 Your room', title: 'What are you fitting out?' },
] as const;

export interface StoryNumbers {
  p: number;
  rests: number[];
  flights: number[];
}

/** The numbers the story gives of itself, or `null` while it does not run. */
export function storyNumbers(page: Page): Promise<StoryNumbers | null> {
  return page.evaluate(() => {
    const probe = document.querySelector<HTMLElement>('.kps [data-p]');
    if (probe === null || document.querySelector('.kps[data-story]') === null) return null;
    const list = (text = '') => (text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
    return {
      p: Number(probe.dataset.p),
      rests: list(probe.dataset.rests),
      flights: list(probe.dataset.flights),
    };
  });
}

/** Waits until the story runs and has measured the page with its own typeface. */
export async function storyReady(page: Page): Promise<StoryNumbers> {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(async () => (await storyNumbers(page))?.rests.length).toBe(CHAPTERS.length);
  await settled(page);
  const numbers = await storyNumbers(page);
  if (numbers === null) throw new Error('The story does not run');
  return numbers;
}

/** Waits until the page has stopped scrolling and the frame after that is drawn. */
export function settled(page: Page): Promise<void> {
  return page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    let still = 0;
    let before = window.scrollY;
    while (still < 4) {
      await frame();
      still = window.scrollY === before ? still + 1 : 0;
      before = window.scrollY;
    }
  });
}

/** Scrolls straight to a place in the page and waits for the story to draw it. */
export async function scrollToPlace(page: Page, top: number): Promise<void> {
  await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), top);
  await settled(page);
}

export async function expectProgress(page: Page, p: number): Promise<void> {
  await expect
    .poll(async () => (await storyNumbers(page))?.p, { message: 'progress', timeout: 10_000 })
    .toBe(p);
  await settled(page);
}

interface Box {
  label: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** What the window shows of a chapter, as laid out now. */
function sightOf(page: Page, chapter: number) {
  return page.evaluate((k) => {
    const one = (selector: string): HTMLElement => {
      const found = document.querySelector<HTMLElement>(selector);
      if (found === null) throw new Error(`Nothing matches ${selector}`);
      return found;
    };
    const boxOf = (element: Element): Box => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      const label = (element.textContent ?? '').replace(/\s+/g, ' ').trim();
      return { label, left, right, top, bottom };
    };
    const shown = (element: Element): boolean =>
      element.getClientRects().length > 0 &&
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const shownBoxes = (selector: string) =>
      [...document.querySelectorAll(selector)].filter(shown).map(boxOf);

    const section = one(`.kps-chapter[data-chapter="${k}"]`);
    const heading = one(`.kps-chapter[data-chapter="${k}"] :is(h1, h2)`);
    const title = boxOf(heading);
    const there = document.elementFromPoint(
      (title.left + title.right) / 2,
      (title.top + title.bottom) / 2,
    );
    const scene = boxOf(one('.kps-scene-layer'));
    const rail = boxOf(one('.kps-rail'));
    // In the wide layout the scene is a whole screen behind the words; in the compact one the
    // words come to stand under it. Above both stands the header's band.
    const wide = scene.bottom > rail.top + 1;
    return {
      windowWidth: document.documentElement.clientWidth,
      windowHeight: document.documentElement.clientHeight,
      pinned: section.hasAttribute('data-pin'),
      slot: {
        top: wide ? Math.max(0, boxOf(one('.store-band')).bottom) : scene.bottom,
        bottom: rail.top,
      },
      wide,
      title,
      titleOnTop: there !== null && heading.contains(there),
      railControls: shownBoxes('.kps-rail :is(a, button)'),
      controls: shownBoxes(`.kps-chapter[data-chapter="${k}"] :is(a, button)`),
      words: shownBoxes(`.kps-chapter[data-chapter="${k}"] .kps-body > *`),
      labels: shownBoxes('.kps-lb-chip'),
    };
  }, chapter);
}

const overlap = (a: Box, b: Box): boolean =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;

function overlapsIn(boxes: readonly Box[]): string[] {
  return boxes.flatMap((a, index) =>
    boxes
      .slice(index + 1)
      .filter((b) => overlap(a, b))
      .map((b) => `${a.label} / ${b.label}`),
  );
}

/**
 * Chapter `k` at rest: its heading can be read, the rail can be used, every control of the
 * chapter can be reached before the cabinet moves on, and no label covers another or a word.
 */
export async function expectChapterAtRest(page: Page, k: number): Promise<void> {
  await expectProgress(page, k);
  const sight = await sightOf(page, k);
  const { slot } = sight;
  const outsideSlot = (boxes: readonly Box[]) =>
    boxes
      .filter((box) => box.top < slot.top - 1 || box.bottom > slot.bottom + 1)
      .map(
        (box) => `${box.label}: ${box.top} to ${box.bottom}, slot ${slot.top} to ${slot.bottom}`,
      );

  expect(outsideSlot([sight.title]), `heading of chapter ${k}`).toEqual([]);
  expect(sight.titleOnTop, `nothing covers the heading of chapter ${k}`).toBe(true);

  // Back, Next and Skip; where there is room, a link to every chapter as well.
  expect(sight.railControls).toHaveLength(sight.wide ? CHAPTERS.length + 3 : 3);
  for (const box of sight.railControls) {
    expect(box.right - box.left, `width of ${box.label}`).toBeGreaterThanOrEqual(43.9);
    expect(box.bottom - box.top, `height of ${box.label}`).toBeGreaterThanOrEqual(43.9);
    expect(box.left, box.label).toBeGreaterThanOrEqual(0);
    expect(box.right, box.label).toBeLessThanOrEqual(sight.windowWidth + 0.5);
    expect(box.bottom, box.label).toBeLessThanOrEqual(sight.windowHeight + 0.5);
  }
  expect(overlapsIn(sight.railControls), 'controls of the rail').toEqual([]);

  // Every chapter names the parts it is about; the opening of a phone has no room for it.
  if (sight.wide || k > 0) expect(sight.labels.length, `labels of ${k}`).toBeGreaterThan(0);
  expect(overlapsIn(sight.labels), `labels of chapter ${k}`).toEqual([]);
  if (sight.wide) {
    const covered = sight.labels.flatMap((label) =>
      sight.words.filter((words) => overlap(label, words)).map(() => label.label),
    );
    expect(covered, `labels over the words of chapter ${k}`).toEqual([]);
  }
  // Words that scroll pass under the rail, and the rule then measures only the part of a link
  // that the rail leaves free. So the whole size is asked for here, and more of it (44 px, the
  // rule wants 24), and below that each control comes to stand free.
  for (const box of sight.controls) {
    expect(box.right - box.left, `width of ${box.label}`).toBeGreaterThanOrEqual(43.9);
    expect(box.bottom - box.top, `height of ${box.label}`).toBeGreaterThanOrEqual(43.9);
  }
  await expectNoAccessibilityViolations(page, sight.pinned ? [] : ['target-size']);

  if (sight.pinned) {
    expect(outsideSlot(sight.controls), `controls of chapter ${k}`).toEqual([]);
    return;
  }
  // Words higher than the free part of the window scroll, and the cabinet waits for them: on
  // the way to the place where it moves on, every control has stood free to be used.
  const { rests, flights } = (await storyNumbers(page)) ?? { rests: [], flights: [] };
  const rest = rests[k] ?? 0;
  // The numbers of all flights stand in one list, the start and the end of each in turn.
  const end =
    k < CHAPTERS.length - 1
      ? (flights[2 * k] ?? rest) - 1
      : await page.evaluate((last) => {
          const chapter = document.querySelector(`.kps-chapter[data-chapter="${last}"]`);
          const bottom = chapter?.getBoundingClientRect().bottom ?? 0;
          const rail = document.querySelector('.kps-rail')?.getBoundingClientRect().height ?? 0;
          return window.scrollY + bottom + rail - document.documentElement.clientHeight;
        }, k);
  const unseen = new Set(sight.controls.map((box) => box.label));
  for (const part of [0, 0.25, 0.5, 0.75, 1]) {
    await scrollToPlace(page, rest + Math.max(0, end - rest) * part);
    expect((await storyNumbers(page))?.p, `chapter ${k} is held`).toBe(k);
    const now = await sightOf(page, k);
    for (const box of now.controls) {
      if (box.top >= now.slot.top - 1 && box.bottom <= now.slot.bottom + 1)
        unseen.delete(box.label);
    }
  }
  expect([...unseen], `controls of chapter ${k} that never stand free`).toEqual([]);
}
