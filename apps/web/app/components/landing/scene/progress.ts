// How far the story has been scrolled, as the progress p that `poseAt` takes.
//
// Each chapter is a section of the page. Where a chapter rests (the place its link in the rail
// jumps to) the scene holds that chapter's key frame; between two rests it flies from one key
// frame to the next. The sizes come from the page (see StoryMeasure) and are measured when the
// layout changes, never per frame; per frame there is only `progressAt`.
//
// With pinned chapters 1.12 screens apart this is the designer's `pOf` of
// docs/design/landing/logic.js.txt from chapter 1 on; the opening holds 0.065 screens longer
// than the design's, because it holds as long as every other chapter (`progress.spec.ts`).
// Pure, and run by Node as it stands: erasable TypeScript only, imports with the `.ts`
// extension.

import { LAST_CHAPTER } from './pose.ts';

/** Screens that a key frame holds after its chapter's rest, before the next flight starts. */
export const HOLD = 0.165;

/** Screens before a rest at which the flight to it has landed. */
export const ARRIVE = 0.135;

/**
 * Holding and landing together take at most this share of the way from one rest to the next,
 * so that a flight always has the other two fifths of it.
 */
export const HOLD_LIMIT = 0.6;

/** What is measured on the page, in px. Each list has one entry for each chapter, in order. */
export interface StoryMeasure {
  /** The height of the screen as the story counts it. */
  readonly screen: number;
  /** The top of each chapter in the document, less its scroll margin. */
  readonly rests: readonly number[];
  /** The height of each chapter's words. */
  readonly bodies: readonly number[];
  /** Whether each chapter's words are pinned and stand still while the cabinet moves. */
  readonly pinned: readonly boolean[];
  /** The height of the free part of the screen that the words stand in. */
  readonly slot: number;
}

/** A flight: the scroll positions where the scene leaves one key frame and reaches the next. */
export type Flight = readonly [start: number, end: number];

/** The story laid out along the page. `flights[k]` leads from chapter k to chapter k + 1. */
export interface StoryTrack {
  readonly rests: readonly number[];
  readonly flights: readonly Flight[];
}

const sane = (value: number | undefined): number =>
  value !== undefined && Number.isFinite(value) ? value : 0;

/**
 * Lays the story out. A chapter whose words are higher than the slot scrolls like any text,
 * and its key frame holds until its last line has come into the slot; only then does the
 * usual hold begin.
 */
export function trackOf(measure: StoryMeasure): StoryTrack {
  const screen = Math.max(0, sane(measure.screen));
  const slot = sane(measure.slot);
  const rests: number[] = [];
  // a chapter never rests above the one before it
  for (const top of measure.rests) rests.push(Math.max(0, sane(top), rests.at(-1) ?? 0));

  const flights: Flight[] = [];
  for (let k = 0; k + 1 < rests.length; k++) {
    const from = sane(rests[k]);
    const to = sane(rests[k + 1]);
    const read = measure.pinned[k] === true ? 0 : Math.max(0, sane(measure.bodies[k]) - slot);
    let hold = read + HOLD * screen;
    let arrive = ARRIVE * screen;
    const span = to - from;
    if (hold + arrive > HOLD_LIMIT * span) {
      const scale = (HOLD_LIMIT * span) / (hold + arrive);
      hold *= scale;
      arrive *= scale;
    }
    flights.push([from + hold, to - arrive]);
  }
  return { rests, flights };
}

/**
 * Progress at scroll position `y`: 0 before the first rest; k from the rest of chapter k to
 * the start of its flight; eased inside the flight; k + 1 from the flight's end; the last
 * chapter from its rest on. A jump to a rest lands exactly on a key frame.
 *
 * A story without any length (a page that is not laid out) stays at its opening, which is the
 * picture the stylesheet already shows.
 */
export function progressAt(track: StoryTrack, y: number): number {
  const { rests, flights } = track;
  const first = rests[0];
  const last = rests.at(-1);
  if (first === undefined || last === undefined || !(last > first) || !(y >= first)) return 0;
  for (let k = 0; k + 1 < rests.length; k++) {
    const next = rests[k + 1];
    const flight = flights[k];
    if (next === undefined || flight === undefined) break;
    if (y >= next) continue;
    const [start, end] = flight;
    if (y <= start) return k;
    if (y >= end) return k + 1;
    const t = (y - start) / (end - start);
    return k + t * t * (3 - 2 * t);
  }
  return rests.length - 1;
}

/** Progress where nothing may move (reduced motion, a device too slow): whole chapters only. */
export function stepped(p: number): number {
  return Math.round(p);
}

/** The chapter that is current at progress p: the one whose words are, or are about to be, read. */
export function chapterOf(p: number): number {
  return p < 0.2 ? 0 : Math.min(LAST_CHAPTER, Math.floor(p - 0.2) + 1);
}

// ---------- Back and Next ----------
//
// A press of Back or Next scrolls smoothly, which takes a while. A second press before the
// page has arrived starts from where the first is heading, so that two quick presses go two
// chapters. These are the rules; the page keeps the goal and does the scrolling.

/** Where a press is taking the page. */
export interface Goal {
  readonly chapter: number;
  /** The scroll position that was asked for, px. */
  readonly y: number;
  /** When it was pressed, ms. */
  readonly at: number;
}

/** A goal counts as "still heading there" for this long, in ms. */
export const GOAL_MS = 2500;

/** A goal is reached, and forgotten, once the page is closer to it than this, in px. */
export const GOAL_NEAR = 3;

/** The chapter a press starts from: where an earlier press is still heading, or where the page is. */
export function pressFrom(goal: Goal | null, now: number, current: number): number {
  return goal !== null && now - goal.at < GOAL_MS ? goal.chapter : current;
}

/** True when the page has arrived where the goal asked it to go. */
export function isReached(goal: Goal, y: number): boolean {
  return Math.abs(y - goal.y) < GOAL_NEAR;
}

/** Where Back leads from a chapter. */
export function backFrom(chapter: number): number {
  return Math.max(0, chapter - 1);
}

/** Where Next leads from a chapter, or `null` from the last one: on, out of the story. */
export function nextFrom(chapter: number): number | null {
  return chapter >= LAST_CHAPTER ? null : chapter + 1;
}
