// @vitest-environment node
// Scroll to progress, beside the approved design.
//
// The design scrolls an element of its own, six fixed screens long, and `pOf` turns its scroll
// position into progress. The build scrolls the document and measures where each chapter
// stands (plan, section C). Where the chapters stand as the design's do, the two must agree.
//
// The tolerance is a billionth of a chapter. The design first divides by the height of the
// screen and then by the length of a flight in screens; the build divides by the length of the
// flight in px. That is the same sum in another order, so the answers differ in their last
// binary digits (about 1e-13 here) and no further. A slip of a thousandth of a screen in one
// constant would move progress by about a thousandth: a million times the tolerance.
import { describe, expect, it } from 'vitest';
import { loadDesigner, type DesignerInstance } from './designer-logic.ts';
import { LAST_CHAPTER } from './pose.ts';
import {
  ARRIVE,
  backFrom,
  chapterOf,
  GOAL_MS,
  GOAL_NEAR,
  HOLD,
  HOLD_LIMIT,
  isReached,
  nextFrom,
  pressFrom,
  progressAt,
  stepped,
  trackOf,
  type Goal,
  type StoryMeasure,
} from './progress.ts';

const NEAR = 1e-9;

const designer = loadDesigner();
const { R0, FL, RS, CH } = designer.tables.scroll;
const CHAPTERS = [0, 1, 2, 3, 4, 5] as const;

/** The design's page, `screen` px high. Its `pOf` reads only this height. */
function designedPage(screen: number): DesignerInstance {
  const page = designer.make({});
  page.H = screen;
  return page;
}

/**
 * The design's page as the build would measure it: six chapters whose words are pinned, each
 * resting where the design scrolls to for it (`restY`, before it is rounded to a whole px).
 */
function measureOfDesign(screen: number): StoryMeasure {
  return {
    screen,
    rests: CHAPTERS.map((k) => (k === 0 ? 0 : (R0 + k * CH - RS * 0.55) * screen)),
    bodies: CHAPTERS.map(() => 0.5 * screen),
    pinned: CHAPTERS.map(() => true),
    slot: 0.77 * screen,
  };
}

/** Scroll positions from `from` to `to` in `count` steps, both ends exactly as given. */
function positions(from: number, to: number, count: number): number[] {
  return Array.from({ length: count + 1 }, (_, i) =>
    i === count ? to : from + ((to - from) * i) / count,
  );
}

const SCREENS = [900, 844, 616, 1080, 733.5];

describe('the constants', () => {
  it("are the design's: a rest of 0.3 screens, of which 0.55 after the place it is jumped to", () => {
    expect([R0, FL, RS, CH]).toEqual([0.1, 0.82, 0.3, 1.12]);
    expect(CH - FL).toBeCloseTo(RS, 12);
    expect(HOLD).toBeCloseTo(RS * 0.55, 12);
    expect(ARRIVE).toBeCloseTo(RS * 0.45, 12);
    expect(HOLD + ARRIVE).toBeCloseTo(RS, 12);
    expect(HOLD_LIMIT).toBe(0.6);
  });
});

describe("where the chapters stand as the design's do", () => {
  it('flies where the design flies: from each rest after 0.165 screens, for 0.82 screens', () => {
    for (const screen of SCREENS) {
      const track = trackOf(measureOfDesign(screen));
      expect(track.flights).toHaveLength(LAST_CHAPTER);
      for (const k of [1, 2, 3, 4] as const) {
        const flight = track.flights[k] ?? [Number.NaN, Number.NaN];
        expect(flight[0]).toBeCloseTo((R0 + k * CH) * screen, 8);
        expect(flight[1]).toBeCloseTo((R0 + k * CH + FL) * screen, 8);
      }
    }
  });

  it("is the design's pOf from chapter 1 to the end", () => {
    let compared = 0;
    let widest = 0;
    for (const screen of SCREENS) {
      const page = designedPage(screen);
      const track = trackOf(measureOfDesign(screen));
      // from where the first flight has landed, to a screen below the last rest
      for (const y of positions((R0 + FL) * screen, (R0 + 5 * CH + 1) * screen, 12000)) {
        const theirs = page.pOf(y);
        const ours = progressAt(track, y);
        widest = Math.max(widest, Math.abs(ours - theirs));
        compared += 1;
        if (Math.abs(ours - theirs) > NEAR) {
          throw new Error(
            `At ${String(y)} px of a ${String(screen)} px screen the design is at ${String(theirs)} and the build at ${String(ours)}`,
          );
        }
      }
      // and the whole way is walked: from chapter 1 to chapter 5
      expect(progressAt(track, (R0 + FL) * screen + 0.001)).toBe(1);
      expect(progressAt(track, (R0 + 5 * CH + 1) * screen)).toBe(5);
    }
    expect(compared).toBe(SCREENS.length * 12001);
    expect(widest).toBeLessThan(NEAR);
  });

  it('holds the opening for 0.065 screens longer than the design, and lands with it', () => {
    for (const screen of SCREENS) {
      const page = designedPage(screen);
      const track = trackOf(measureOfDesign(screen));
      const flight = track.flights[0] ?? [Number.NaN, Number.NaN];
      // the design leaves the opening 0.1 screens down; the build 0.165, as it leaves every rest
      expect(flight[0]).toBeCloseTo(HOLD * screen, 8);
      expect(flight[0] - R0 * screen).toBeCloseTo(0.065 * screen, 8);
      expect(flight[1]).toBeCloseTo((R0 + FL) * screen, 8);
      expect(page.pOf(R0 * screen + 1)).toBeGreaterThan(0);
      expect(progressAt(track, HOLD * screen)).toBe(0);
      let behind = 0;
      for (const y of positions(0, (R0 + FL) * screen, 2000)) {
        const theirs = page.pOf(y);
        const ours = progressAt(track, y);
        expect(ours).toBeLessThanOrEqual(theirs + NEAR);
        if (ours < theirs - 0.01) behind += 1;
      }
      // it is behind for most of that flight, not by a rounding
      expect(behind).toBeGreaterThan(1000);
    }
  });

  it("is the design's pOf from end to end, moved down the page, when every chapter is 1.12 screens after the one before", () => {
    let compared = 0;
    for (const screen of SCREENS) {
      const page = designedPage(screen);
      // the store's header stands above the story: the first chapter rests where it has left
      for (const header of [0, 152, 200.5]) {
        const track = trackOf({
          screen,
          rests: CHAPTERS.map((k) => header + k * CH * screen),
          bodies: CHAPTERS.map(() => 0.4 * screen),
          pinned: CHAPTERS.map(() => true),
          slot: 0.8 * screen,
        });
        const moved = header + (HOLD - R0) * screen;
        for (const y of positions(-0.5 * screen, header + (5 * CH + 1) * screen, 9000)) {
          const theirs = page.pOf(y - moved);
          const ours = progressAt(track, y);
          compared += 1;
          if (Math.abs(ours - theirs) > NEAR) {
            throw new Error(
              `At ${String(y)} px of a ${String(screen)} px screen under a header of ${String(header)} px the design is at ${String(theirs)} and the build at ${String(ours)}`,
            );
          }
        }
      }
    }
    expect(compared).toBe(SCREENS.length * 3 * 9001);
  });

  it('rests on a key frame wherever the design scrolls to', () => {
    for (const screen of SCREENS) {
      const page = designedPage(screen);
      // measured as the page would be: at the whole px the design scrolls to
      const rests = CHAPTERS.map((k) => page.restY(k));
      const track = trackOf({ ...measureOfDesign(screen), rests });
      for (const k of CHAPTERS) {
        expect([screen, k, page.pOf(page.restY(k))]).toEqual([screen, k, k]);
        expect([screen, k, progressAt(track, page.restY(k))]).toEqual([screen, k, k]);
      }
    }
  });
});

// ---------- pages of the build ----------

/**
 * A phone as plan section D lays it out: the scene in a window above the words, the rail
 * below, each chapter at least 0.9 screens high with 0.3 screens of room after its words.
 */
function phone(screen: number, bodies: readonly number[], header = 132): StoryMeasure {
  const window = Math.min(448, Math.max(216, 0.42 * screen));
  const rail = 66;
  const rests: number[] = [];
  let top = header;
  for (const body of bodies) {
    rests.push(top);
    top += Math.max(0.9 * screen, 16 + body + 0.3 * screen);
  }
  return { screen, rests, bodies, pinned: bodies.map(() => false), slot: screen - window - rail };
}

/** Words of six chapters on a phone, in px: three of them higher than the slot of a 740 px screen. */
const PHONE_WORDS = [520, 300, 640, 660, 340, 500];

const PAGES: readonly { readonly name: string; readonly measure: StoryMeasure }[] = [
  { name: "the design's page, 900 px high", measure: measureOfDesign(900) },
  { name: "the design's page, 844 px high", measure: measureOfDesign(844) },
  { name: 'a phone, 360 by 740', measure: phone(740, PHONE_WORDS) },
  { name: 'a phone, 360 by 616', measure: phone(616, [520, 300, 640, 900, 380, 500]) },
  {
    name: 'a wide window with the header above the story',
    measure: {
      screen: 900,
      rests: [152, 1232, 2312, 3392, 4472, 5552],
      bodies: [520, 610, 700, 760, 430, 640],
      pinned: [true, true, false, false, true, true],
      slot: 680,
    },
  },
  {
    name: 'chapters too close together for their holds',
    measure: {
      screen: 800,
      rests: [0, 120, 260, 300, 1500, 1501],
      bodies: [90, 100, 30, 1100, 1, 700],
      pinned: [false, false, false, false, false, false],
      slot: 400,
    },
  },
  {
    name: 'two chapters at one place',
    measure: {
      screen: 700,
      rests: [100, 600, 600, 1400, 2200, 2200],
      bodies: [300, 300, 300, 300, 300, 300],
      pinned: [true, true, true, true, true, true],
      slot: 420,
    },
  },
  {
    name: 'figures that make no sense',
    measure: {
      screen: Number.NaN,
      rests: [Number.NaN, -40, 300, 200, Number.POSITIVE_INFINITY, 900],
      bodies: [Number.NaN, -5, Number.POSITIVE_INFINITY],
      pinned: [false],
      slot: Number.NaN,
    },
  },
];

describe.each(PAGES)('progress along $name', ({ measure }) => {
  const track = trackOf(measure);
  const end = (track.rests.at(-1) ?? 0) + 2000;
  const walk = positions(-500, end, Math.round((end + 500) * 2));

  it('never goes back, and stays between the first chapter and the last', () => {
    let before = 0;
    for (const y of walk) {
      const p = progressAt(track, y);
      if (!(p >= before) || !(p <= track.rests.length - 1)) {
        throw new Error(`At ${String(y)} px progress is ${String(p)}, after ${String(before)}`);
      }
      before = p;
    }
    expect(walk.length).toBeGreaterThan(4000);
    expect(progressAt(track, -500)).toBe(0);
    expect(before).toBe(track.rests.length - 1);
  });

  it('lays the chapters out in order, with a flight between every two', () => {
    expect(track.rests).toHaveLength(measure.rests.length);
    expect(track.flights).toHaveLength(measure.rests.length - 1);
    track.rests.forEach((rest, k) => {
      expect(Number.isFinite(rest) && rest >= 0).toBe(true);
      expect(rest).toBeGreaterThanOrEqual(track.rests[k - 1] ?? 0);
    });
    track.flights.forEach(([start, end], k) => {
      const from = track.rests[k] ?? Number.NaN;
      const to = track.rests[k + 1] ?? Number.NaN;
      expect(start).toBeGreaterThanOrEqual(from);
      expect(end).toBeGreaterThanOrEqual(start);
      expect(end).toBeLessThanOrEqual(to);
      // the flight keeps at least two fifths of the way from rest to rest
      expect(end - start).toBeGreaterThanOrEqual((1 - HOLD_LIMIT) * (to - from) - 1e-9);
    });
  });

  it('is a whole number at every rest, and from where a flight lands to where the next starts', () => {
    track.rests.forEach((rest, k) => {
      const next = track.rests[k + 1];
      // a chapter with no room of its own is passed over for the one that stands there too
      const here = next === rest ? progressAt(track, rest) : k;
      expect(Number.isInteger(progressAt(track, rest))).toBe(true);
      expect([k, progressAt(track, rest)]).toEqual([k, here]);
    });
    track.flights.forEach(([start, end], k) => {
      const from = track.rests[k] ?? Number.NaN;
      const to = track.rests[k + 1] ?? Number.NaN;
      if (to === from) return;
      for (const y of positions(from, start, 20)) {
        expect([k, y, progressAt(track, y)]).toEqual([k, y, k]);
      }
      for (const y of positions(end, to, 20)) {
        // where the chapter after the next stands at the same place, that one is current there
        if (y === to && track.rests[k + 2] === to) continue;
        expect([k, y, progressAt(track, y)]).toEqual([k, y, k + 1]);
      }
      if (end > start) {
        const middle = progressAt(track, (start + end) / 2);
        expect(middle).toBeCloseTo(k + 0.5, 9);
      }
    });
  });

  it('moves smoothly: no jump inside a flight', () => {
    track.flights.forEach(([start, end], k) => {
      if (end - start < 1) return;
      // Where the flight lands on the next rest and the chapter after that stands there too,
      // that one is current at once: the end of such a flight is not looked at.
      const to = track.rests[k + 1];
      const passedOver = end === to && track.rests[k + 2] === to;
      // the steepest place of the easing is the middle, at one and a half times the average
      const steepest = 1.5 / (end - start);
      let before = k;
      for (const y of positions(start, end, 400)) {
        if (passedOver && y === end) continue;
        const p = progressAt(track, y);
        expect(p - before).toBeLessThanOrEqual((steepest * (end - start)) / 400 + 1e-9);
        before = p;
      }
      if (!passedOver) expect(before).toBe(k + 1);
    });
  });
});

describe('a chapter whose words are higher than the slot', () => {
  const screen = 740;
  const measure = phone(screen, PHONE_WORDS);
  const track = trackOf(measure);
  const { slot } = measure;

  it('holds its key frame until its last line is inside the slot, and then for the usual hold', () => {
    let tall = 0;
    measure.bodies.forEach((body, k) => {
      const rest = track.rests[k] ?? Number.NaN;
      const flight = track.flights[k];
      if (flight === undefined || body <= slot) return;
      tall += 1;
      // the words' last line reaches the lower edge of the slot when the page has moved on by
      // what did not fit
      const lastLineIn = rest + (body - slot);
      expect(progressAt(track, lastLineIn)).toBe(k);
      expect(flight[0]).toBeCloseTo(lastLineIn + HOLD * screen, 8);
      expect(progressAt(track, flight[0])).toBe(k);
      expect(progressAt(track, flight[0] + 2)).toBeGreaterThan(k);
      // and the next chapter is reached before its rest, as everywhere
      expect(flight[1]).toBeCloseTo((track.rests[k + 1] ?? Number.NaN) - ARRIVE * screen, 8);
    });
    expect(tall).toBe(3);
  });

  it('holds only for the usual hold when the words fit, pinned or not', () => {
    const pinned = trackOf({ ...measure, pinned: measure.bodies.map(() => true) });
    for (const k of [1, 4]) {
      expect(measure.bodies[k]).toBeLessThan(slot);
      const rest = track.rests[k] ?? Number.NaN;
      expect(track.flights[k]?.[0]).toBeCloseTo(rest + HOLD * screen, 8);
      expect(pinned.flights[k]).toEqual(track.flights[k]);
    }
  });

  it('does not wait for words that are pinned: they stand still and are all in view', () => {
    const pinned = trackOf({ ...measure, pinned: measure.bodies.map(() => true) });
    pinned.flights.forEach(([start], k) => {
      expect(start).toBeCloseTo((pinned.rests[k] ?? Number.NaN) + HOLD * screen, 8);
    });
  });

  it('waits longer the more of the words did not fit', () => {
    const short = trackOf(phone(screen, [400, 300]));
    const long = trackOf(phone(screen, [600, 300]));
    const waitOf = (made: typeof short): number =>
      (made.flights[0]?.[0] ?? 0) - (made.rests[0] ?? 0);
    expect(waitOf(long) - waitOf(short)).toBeCloseTo(200, 8);
  });
});

describe('the limit of 0.6', () => {
  it('scales holding and landing down together when they would take more than 0.6 of the way', () => {
    // 165 px to hold and 135 px to land, on a way of 400 px: 240 px are allowed
    const track = trackOf({
      screen: 1000,
      rests: [0, 400],
      bodies: [100, 100],
      pinned: [true, true],
      slot: 500,
    });
    const [start, end] = track.flights[0] ?? [Number.NaN, Number.NaN];
    expect(start).toBeCloseTo(132, 9);
    expect(400 - end).toBeCloseTo(108, 9);
    expect(start + (400 - end)).toBeCloseTo(HOLD_LIMIT * 400, 9);
    expect(start / (400 - end)).toBeCloseTo(HOLD / ARRIVE, 9);
    expect(end - start).toBeCloseTo(0.4 * 400, 9);
  });

  it('leaves them alone when they take less', () => {
    const track = trackOf({
      screen: 1000,
      rests: [0, 500.0001],
      bodies: [100, 100],
      pinned: [true, true],
      slot: 500,
    });
    expect(track.flights[0]?.[0]).toBeCloseTo(165, 9);
    expect(track.flights[0]?.[1]).toBeCloseTo(365.0001, 9);
  });

  it('counts the words that did not fit as part of the hold', () => {
    // 500 px did not fit; with the hold that is 665 px, and 135 px to land: 800 px on a way of 700
    const track = trackOf({
      screen: 1000,
      rests: [0, 700],
      bodies: [900, 100],
      pinned: [false, true],
      slot: 400,
    });
    const [start, end] = track.flights[0] ?? [Number.NaN, Number.NaN];
    expect(start).toBeCloseTo(665 * (420 / 800), 9);
    expect(700 - end).toBeCloseTo(135 * (420 / 800), 9);
    expect(end - start).toBeCloseTo(0.4 * 700, 9);
  });

  it('shortens the hold after the last line of very high words, and for higher ones moves on before it', () => {
    // On a phone a chapter is its words and 0.3 screens of room after them.
    const facts = (
      screen: number,
      body: number,
    ): { afterLastLine: number; share: number; atLastLine: number } => {
      const page = phone(screen, [body, 300]);
      const track = trackOf(page);
      const rest = track.rests[0] ?? Number.NaN;
      const [start, end] = track.flights[0] ?? [Number.NaN, Number.NaN];
      const lastLineIn = rest + (body - page.slot);
      return {
        afterLastLine: start - lastLineIn,
        share: (end - start) / ((track.rests[1] ?? Number.NaN) - rest),
        atLastLine: progressAt(track, lastLineIn),
      };
    };
    /** The height of words from which the cabinet moves on before their last line is in. */
    const tooHigh = (screen: number): number => {
      let low = phone(screen, [0]).slot;
      let high = 4000;
      for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (facts(screen, middle).afterLastLine > 0) low = middle;
        else high = middle;
      }
      return low;
    };

    const screen = 740;
    const slot = phone(screen, [0]).slot;
    // up to about two and a half slots, less 0.3 screens: the whole hold after the last line
    const whole = 2.5 * slot - 0.3 * screen + 1.5 * 16;
    expect(whole).toBeCloseTo(710, 0);
    expect(facts(screen, whole - 1).afterLastLine).toBeCloseTo(HOLD * screen, 6);
    expect(facts(screen, whole - 1).share).toBeGreaterThan(0.4);
    // higher: the flight keeps its two fifths, and the hold after the last line gets shorter
    const high = facts(screen, 1000);
    expect(high.share).toBeCloseTo(0.4, 9);
    expect(high.afterLastLine).toBeGreaterThan(0);
    expect(high.afterLastLine).toBeLessThan((HOLD * screen) / 2);
    expect(high.atLastLine).toBe(0);
    // higher still: the cabinet moves on before the last line is in
    const higher = facts(screen, 1200);
    expect(higher.share).toBeCloseTo(0.4, 9);
    expect(higher.afterLastLine).toBeLessThan(0);
    expect(higher.atLastLine).toBeGreaterThan(0);
    expect(higher.atLastLine).toBeLessThan(0.05);

    // where that begins, in px of words: on the plan's smallest phone and on two larger ones
    expect(Math.round(tooHigh(616))).toBe(853);
    expect(Math.round(tooHigh(740))).toBe(1053);
    expect(Math.round(tooHigh(844))).toBe(1220);
    expect(2.5 * phone(616, [0]).slot - 0.3 * 616 + 24).toBeCloseTo(567.4, 1);
  });

  it('has nothing to scale where two chapters stand at one place', () => {
    const track = trackOf({
      screen: 700,
      rests: [100, 600, 600, 1400],
      bodies: [300, 300, 300, 300],
      pinned: [true, true, true, true],
      slot: 420,
    });
    expect(track.flights[1]).toEqual([600, 600]);
    expect(progressAt(track, 599.999)).toBe(1);
    expect(progressAt(track, 600)).toBe(2);
  });
});

describe('a story that is not there', () => {
  it('stays at its opening', () => {
    const none = trackOf({ screen: 800, rests: [], bodies: [], pinned: [], slot: 400 });
    expect(none).toEqual({ rests: [], flights: [] });
    expect(progressAt(none, 500)).toBe(0);

    const one = trackOf({ screen: 800, rests: [120], bodies: [300], pinned: [true], slot: 400 });
    expect(progressAt(one, 5000)).toBe(0);

    // a page that is not laid out: every chapter at the top, a screen of no height
    const flat = trackOf({
      screen: 0,
      rests: [0, 0, 0, 0, 0, 0],
      bodies: [0, 0, 0, 0, 0, 0],
      pinned: [false, false, false, false, false, false],
      slot: 0,
    });
    for (const y of [-10, 0, 10, 5000]) expect(progressAt(flat, y)).toBe(0);
  });

  it('answers 0 for a place that is not a number', () => {
    const track = trackOf(measureOfDesign(900));
    expect(progressAt(track, Number.NaN)).toBe(0);
    expect(progressAt(track, Number.NEGATIVE_INFINITY)).toBe(0);
    expect(progressAt(track, Number.POSITIVE_INFINITY)).toBe(5);
  });

  it('takes a screen of less than no height as one of no height', () => {
    // A height below 0 would turn the hold and the landing round: a flight would begin before
    // its chapter's rest and end after the next one.
    const measure = measureOfDesign(900);
    const bare = trackOf({ ...measure, screen: 0 });
    for (const screen of [-800, -0.5, Number.NEGATIVE_INFINITY, Number.NaN]) {
      expect([screen, trackOf({ ...measure, screen })]).toEqual([screen, bare]);
    }
    // with no height to hold in or to land in, each flight runs from one rest to the next
    expect(bare.rests).toHaveLength(6);
    expect(bare.flights).toEqual(
      bare.rests.slice(0, -1).map((rest, k) => [rest, bare.rests[k + 1]]),
    );
    // and words that do not fit their slot are still waited for
    const high = { ...measure, pinned: CHAPTERS.map(() => false), bodies: CHAPTERS.map(() => 900) };
    const waited = trackOf({ ...high, screen: -800 });
    expect(waited).toEqual(trackOf({ ...high, screen: 0 }));
    expect(waited.flights[0]?.[0]).toBe(900 - measure.slot);
    for (const y of [-1, 0, 100, 2000, 9000]) {
      const p = progressAt(waited, y);
      expect(p >= 0 && p <= 5).toBe(true);
    }
  });
});

describe('the chapter that is current', () => {
  it("is the design's curOf", () => {
    const page = designedPage(900);
    let compared = 0;
    for (let i = -1000; i <= 6000; i++) {
      const p = i / 1000;
      expect([p, chapterOf(p)]).toEqual([p, page.curOf(p)]);
      compared += 1;
    }
    expect(compared).toBe(7001);
  });

  it('changes a fifth of the way into a flight', () => {
    expect([0, 0.19, 0.21, 1, 1.19, 1.21, 4.19, 4.21, 5].map(chapterOf)).toEqual([
      0, 0, 1, 1, 1, 2, 4, 5, 5,
    ]);
    expect(chapterOf(-3)).toBe(0);
    expect(chapterOf(12)).toBe(LAST_CHAPTER);
  });

  it('is the chapter at every rest', () => {
    for (const { measure } of PAGES.slice(0, 5)) {
      const track = trackOf(measure);
      track.rests.forEach((rest, k) => {
        expect(chapterOf(progressAt(track, rest))).toBe(k);
      });
    }
  });
});

describe('progress where nothing may move', () => {
  it('is the nearest key frame, as the design rounds it', () => {
    expect([0, 0.49, 0.5, 1.4, 2.5, 3.51, 4.49, 4.5, 5].map(stepped)).toEqual([
      0, 0, 1, 1, 3, 4, 4, 5, 5,
    ]);
  });

  it('shows the chapter that is current, and no other', () => {
    for (let i = 0; i <= 5000; i++) {
      const p = stepped(i / 1000);
      expect(chapterOf(p)).toBe(p);
    }
  });
});

// ---------- Back and Next ----------

/** The element the design scrolls, as far as its Back and Next use it. */
interface Scroller {
  scrollTop: number;
  asked: number[];
  scrollTo(to: { top: number }): void;
}

/** The design's page, live, with something to scroll. */
function livePage(): { page: DesignerInstance; scroller: Scroller } {
  designer.clock.now = 0;
  const page = designer.make({});
  page.renderVals(); // the design learns here that it is live
  const scroller: Scroller = {
    scrollTop: 0,
    asked: [],
    scrollTo(to) {
      this.asked.push(to.top);
    },
  };
  page.root = scroller;
  return { page, scroller };
}

/** The page's part of Back and Next, played with the rules of progress.ts. */
function buttons(rests: readonly number[]) {
  let goal: Goal | null = null;
  const asked: number[] = [];
  return {
    asked,
    heading: (): number | null => (goal === null ? null : goal.chapter),
    press(which: 'back' | 'next', now: number, current: number): void {
      const from = pressFrom(goal, now, current);
      const to = which === 'back' ? backFrom(from) : nextFrom(from);
      if (to === null) {
        // on, out of the story: no chapter is being headed for
        goal = null;
        return;
      }
      const y = rests[to] ?? Number.NaN;
      goal = { chapter: to, y, at: now };
      asked.push(y);
    },
    scrolled(y: number): void {
      if (goal !== null && isReached(goal, y)) goal = null;
    },
  };
}

describe('Back and Next', () => {
  it('start from where an earlier press is heading, as in the design', () => {
    const { page, scroller } = livePage();
    const rests = CHAPTERS.map((k) => page.restY(k));
    const mine = buttons(rests);
    const at = (k: number): number => rests[k] ?? Number.NaN;

    const steps: readonly (readonly [ms: number, does: 'back' | 'next' | number, why: string])[] = [
      [0, 'next', 'from the start to chapter 1'],
      [100, 'next', 'pressed again before the page has moved: on to chapter 2'],
      [150, at(2) - 10, 'nearly there'],
      [200, 'back', 'back from where it was heading, not from where it is'],
      [900, at(1) + 2, 'arrived, to within 3 px: the goal is forgotten'],
      [1000, 'next', 'from where the page is'],
      [1000 + GOAL_MS - 1, 'next', 'the earlier press still counts'],
      [1000 + 2 * GOAL_MS - 1, 'back', 'the earlier press no longer counts'],
      [6100, 0, 'at the top'],
      [6200, 'back', 'Back at the start stays at the start'],
      [9000, at(5), 'scrolled to the last chapter by hand'],
      [9100, 'next', 'Next from the last chapter leads out of the story'],
      [9200, 'back', 'Back from the last chapter'],
      [9300, at(4) - GOAL_NEAR, 'three px away is not yet there'],
      [9400, at(4) - GOAL_NEAR + 0.5, 'a little nearer is'],
    ];

    const headings: (number | null)[] = [];
    for (const [ms, does, why] of steps) {
      designer.clock.now = ms;
      if (typeof does === 'number') {
        scroller.scrollTop = does;
        page.onScroll();
        page.renderVals(); // the design's canvas draws again after a scroll
        mine.scrolled(does);
      } else {
        page.go[does]();
        mine.press(does, ms, chapterOf(page.pOf(scroller.scrollTop)));
      }
      expect([why, mine.heading(), mine.asked]).toEqual([why, page.goal, scroller.asked]);
      headings.push(mine.heading());
    }
    // what the rules amount to, step by step
    expect(headings).toEqual([1, 2, 2, 1, null, 2, 3, 0, null, 0, 0, null, 4, 4, null]);
    expect(mine.asked).toEqual([at(1), at(2), at(1), at(2), at(3), at(0), at(0), at(4)]);
  });

  it('follow these rules', () => {
    const goal: Goal = { chapter: 2, y: 1958, at: 5000 };
    expect(pressFrom(null, 5000, 3)).toBe(3);
    expect(pressFrom(goal, 5000 + GOAL_MS - 1, 4)).toBe(2);
    expect(pressFrom(goal, 5000 + GOAL_MS, 4)).toBe(4);
    expect(GOAL_MS).toBe(2500);

    expect(isReached(goal, 1958)).toBe(true);
    expect(isReached(goal, 1958 - 2.99)).toBe(true);
    expect(isReached(goal, 1958 + 3)).toBe(false);
    expect(GOAL_NEAR).toBe(3);

    expect([0, 1, 2, 3, 4, 5].map(backFrom)).toEqual([0, 0, 1, 2, 3, 4]);
    expect([0, 1, 2, 3, 4, 5].map(nextFrom)).toEqual([1, 2, 3, 4, 5, null]);
  });
});
