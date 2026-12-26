import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Story } from '~/lib/landing';
import type { StoryChoiceCode } from '~/site/landing-story';
import { createFrameGuard } from './frame-guard';
import { fitLabels } from './label-fit';
import {
  AMBIENT_STEP_MS,
  FLASH_MS,
  FLOAT_MS,
  LABELS,
  LAST_CHAPTER,
  isFloating,
  isTurning,
  leaderOf,
  poseAt,
  turnStep,
  turnTowards,
  type LabelPose,
  type Point2,
  type Turn,
} from './scene/pose';
import {
  backFrom,
  chapterOf,
  isReached,
  nextFrom,
  pressFrom,
  progressAt,
  stepped,
  trackOf,
  type Goal,
  type StoryTrack,
} from './scene/progress';
import { SHORT_QUERY, WIDE_QUERY } from './scene/queries';
import { hasAmbientMotion, SERVER_STORY_MODE, storyMode, type StoryMode } from './story-mode';
import { readGuardTripped, readStorySwitch, writeGuardTripped } from './story-switch';
import { StyleWriter } from './style-writer';
import { sceneWriterOf } from './use-scene-pose';

// The story in the browser: the page's scroll position drives the cabinet, and the rail and the
// choices of the last chapter work. The page measures itself when its layout changes; a frame
// reads only the scroll position and writes only what moved.

// ---------- how the story runs in this window ----------

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';

const listeners = new Set<() => void>();
/** The guard's verdict of this page, for a browser that keeps nothing for the session. */
let tripped = false;

function subscribe(onChange: () => void): () => void {
  const lists = [WIDE_QUERY, SHORT_QUERY, REDUCED_QUERY].map((query) => window.matchMedia(query));
  for (const list of lists) list.addEventListener('change', onChange);
  listeners.add(onChange);
  return () => {
    for (const list of lists) list.removeEventListener('change', onChange);
    listeners.delete(onChange);
  };
}

const matches = (query: string): boolean => window.matchMedia(query).matches;

/** What the browser says, as one text, so that React sees when nothing has changed. */
function snapshot(): string {
  const reduced = matches(REDUCED_QUERY);
  const forced = readStorySwitch(() => window.localStorage, navigator.webdriver);
  const guardTripped = tripped || readGuardTripped(() => window.sessionStorage);
  const mode = storyMode({ short: matches(SHORT_QUERY), reduced, guardTripped, forced });
  return [
    mode,
    matches(WIDE_QUERY) ? 'wide' : 'compact',
    hasAmbientMotion(mode, forced) ? 'ambient' : 'still',
    reduced ? 'reduced' : 'free',
  ].join(' ');
}

const serverSnapshot = (): string => `${SERVER_STORY_MODE} compact still free`;

// ---------- the page's own numbers ----------

/** How far a label's words are moved from their designed place, in em; `null`: not shown. */
type Shifts = ReadonlyMap<string, Point2 | null>;

interface Layout {
  readonly track: StoryTrack;
  /** What the opening adds when the top of the page has left: a move down, px, and a zoom. */
  readonly drop: number;
  readonly zoom: number;
  /** The labels before the cabinet has grown, and after. */
  readonly early: Shifts;
  readonly late: Shifts;
}

/** Free space between the words of a label and what they must not touch, in px. */
const WIDE_MARGIN = 12;
const COMPACT_MARGIN = 6;

const smooth = (t: number): number => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};

interface Parts {
  readonly layer: HTMLElement;
  readonly scene: HTMLElement;
  readonly labels: HTMLElement;
  readonly scrim: HTMLElement;
  readonly flow: HTMLElement;
  readonly rail: HTMLElement;
  readonly probe: HTMLElement;
  readonly rulerView: HTMLElement;
  readonly rulerUnit: HTMLElement;
  readonly chapters: readonly HTMLElement[];
  readonly bodies: readonly HTMLElement[];
}

function partsOf(root: HTMLElement): Parts | null {
  const one = (selector: string) => root.querySelector<HTMLElement>(selector);
  const layer = one('.kps-scene-layer');
  const scene = one('.kps-scene');
  const labels = one('.kps-labels');
  const scrim = one('.kps-scrim-a');
  const flow = one('.kps-flow');
  const rail = one('.kps-rail');
  const probe = one('.kps-probe');
  const rulerView = one('.kps-ruler-view');
  const rulerUnit = one('.kps-ruler-unit');
  const chapters = [...root.querySelectorAll<HTMLElement>('.kps-chapter')];
  const bodies = [...root.querySelectorAll<HTMLElement>('.kps-body')];
  if (!layer || !scene || !labels || !scrim || !flow || !rail) return null;
  if (!probe || !rulerView || !rulerUnit || bodies.length !== chapters.length) return null;
  return {
    layer,
    scene,
    labels,
    scrim,
    flow,
    rail,
    probe,
    rulerView,
    rulerUnit,
    chapters,
    bodies,
  };
}

const heightOf = (element: HTMLElement): number => element.getBoundingClientRect().height;

/** Where the page has to be scrolled to for a chapter to rest. */
function restOf(chapter: HTMLElement): number {
  const margin = parseFloat(getComputedStyle(chapter).scrollMarginTop) || 0;
  return Math.max(0, chapter.getBoundingClientRect().top + window.scrollY - margin);
}

interface StoryRun {
  readonly mode: Exclude<StoryMode, 'plain'>;
  readonly wide: boolean;
  readonly ambient: boolean;
  readonly reduced: boolean;
}

/** `null` for a page that is not laid out: the stylesheet's opening then stays. */
function measure(parts: Parts, run: StoryRun): Layout | null {
  const { scene, labels, chapters, bodies } = parts;
  const { wide } = run;
  const view = heightOf(parts.rulerView);
  const rail = heightOf(parts.rail);
  const unit = parseFloat(getComputedStyle(scene).fontSize);
  if (!(view > 0) || !(unit > 0)) return null;

  // The free part of the window that the words stand in. In the compact layout the cabinet's
  // window is above it.
  const windowHeight = wide ? 0 : parts.layer.offsetHeight;
  const slot = view - windowHeight - rail;
  const heights = bodies.map(heightOf);
  const pinned = heights.map((height) => !run.reduced && height <= slot);
  chapters.forEach((chapter, k) => chapter.toggleAttribute('data-pin', pinned[k] === true));
  const track = trackOf({
    screen: view,
    rests: chapters.map(restOf),
    bodies: heights,
    pinned,
    slot,
  });

  const anchorX = labels.offsetLeft;
  const anchorY = labels.offsetTop;
  const zoom = wide ? heightOf(parts.rulerUnit) / unit : 1;
  const drop = wide ? (view - rail) / 2 - anchorY : 0;

  // The words keep their size while the cabinet grows, so they are measured at that size.
  const chipZoom = Number(labels.style.getPropertyValue('--kps-zoom')) || 1;
  const sizes = new Map<string, { width: number; height: number }>();
  for (const label of labels.querySelectorAll<HTMLElement>('.kps-lb')) {
    const chip = label.querySelector<HTMLElement>('.kps-lb-chip');
    if (chip === null) continue;
    sizes.set(label.dataset.lb ?? '', {
      width: chip.offsetWidth * chipZoom,
      height: chip.offsetHeight * chipZoom,
    });
  }
  const margin = wide ? WIDE_MARGIN : COMPACT_MARGIN;
  const boxLeft = parts.layer.getBoundingClientRect().left + scene.offsetLeft;
  const column = wide ? (bodies[0]?.getBoundingClientRect().right ?? 0) - boxLeft : 0;

  const fit = (grown: boolean): Shifts => {
    const px = unit * (grown ? zoom : 1);
    const y = anchorY + (grown ? drop : 0);
    // Before the page is scrolled its top part takes room from the stage.
    const stage = wide ? (grown ? view - rail : anchorY * 2) : windowHeight;
    const free = {
      left: column + margin - anchorX,
      right: scene.clientWidth - margin - anchorX,
      top: margin - y,
      bottom: stage - margin - y,
    };
    const shifts = new Map<string, Point2 | null>();
    for (let k = 0; k <= LAST_CHAPTER; k++) {
      const shown = poseAt(k, wide ? 'wide' : 'compact').labels.filter(
        (label) => label.visible && sizes.has(label.id),
      );
      const fitted = fitLabels(
        shown.map((label) => ({
          dot: [label.dot[0] * px, label.dot[1] * px],
          offset: [label.chip[0] * px, label.chip[1] * px],
          place: label.place,
          width: sizes.get(label.id)?.width ?? 0,
          height: sizes.get(label.id)?.height ?? 0,
        })),
        free,
      );
      shown.forEach((label, index) => {
        const chip = fitted?.[index]?.chip;
        shifts.set(
          label.id,
          chip === undefined ? null : [chip[0] / px - label.chip[0], chip[1] / px - label.chip[1]],
        );
      });
    }
    return shifts;
  };
  const late = fit(true);
  return { track, drop, zoom, early: wide ? fit(false) : late, late };
}

/** A label with its words moved to where they fit, or taken out where they do not. */
function placed(label: LabelPose, layout: Layout, grown: number): LabelPose {
  if (!label.visible) return label;
  const late = layout.late.get(label.id);
  // Only the opening is seen before the cabinet has grown.
  const early = LABELS.find(({ id }) => id === label.id)?.chapter === 0;
  const from = early ? layout.early.get(label.id) : late;
  if (!late || !from) return { ...label, opacity: 0, visible: false };
  const chip: Point2 = [
    label.chip[0] + from[0] + (late[0] - from[0]) * grown,
    label.chip[1] + from[1] + (late[1] - from[1]) * grown,
  ];
  return { ...label, chip, ...leaderOf(chip) };
}

// ---------- the counter of the bolt chapter ----------

/** Writes the number while the bolts land. Otherwise what the server wrote stands. */
function counterOf(root: HTMLElement): (p: number, landed: number) => void {
  const number = root.querySelector('.kps-count')?.firstChild;
  const label = root.querySelector('.kps-count-label')?.firstChild;
  if (!number || !label) return () => undefined;
  const total = number.nodeValue ?? '';
  const done = label.nodeValue ?? '';
  const put = (node: ChildNode, text: string) => {
    if (node.nodeValue !== text) node.nodeValue = text;
  };
  return (p, landed) => {
    const counting = p > 3 && p < 4 && landed < Number(total);
    put(number, counting ? String(landed) : total);
    put(label, counting ? `counted so far, of the ${total} in this pack` : done);
  };
}

// ---------- the running story ----------

/** How long the float takes to come in and to go out again, in ms. */
const FLOAT_EASE_MS = 900;
/** A scroll has ended when no scroll was reported for so long, in ms. */
const SCROLL_END_MS = 150;

interface Running {
  /** Draws again although the page was not scrolled: another choice was made. */
  redraw: (flash: boolean) => void;
  stop: () => void;
}

interface StoryOptions extends StoryRun {
  readonly unlit: () => Story['unlit'][StoryChoiceCode]['kinds'];
  readonly onChapter: (chapter: number) => void;
  /** The chapter that was current before the layout changed, or `null` on a new page. */
  readonly resume: number | null;
}

function runStory(root: HTMLElement, options: StoryOptions): Running | null {
  const found = partsOf(root);
  if (found === null) return null;
  const parts: Parts = found;
  const first = measure(parts, options);
  if (first === null) return null;
  let layout: Layout = first;

  const { mode, wide, ambient } = options;
  const scene = sceneWriterOf(parts.scene);
  const writer = new StyleWriter();
  const count = counterOf(root);
  const guard = createFrameGuard(() => performance.now());

  let frame = 0;
  let drawnP = Number.NaN;
  let drawnGrown = Number.NaN;
  let chapter = -1;
  let dirty = true;
  let scrolled = false;
  let scrollEnd = 0;
  let flashUntil = 0;
  let floatStart: number | null = null;
  let wasAway = false;
  let ambientAt = 0;
  let turn: Turn = [0, 0];
  let target: Turn = [0, 0];

  const report = () => {
    parts.probe.dataset.rests = layout.track.rests.map(Math.round).join(' ');
    parts.probe.dataset.flights = layout.track.flights
      .map((flight) => flight.map(Math.round).join('-'))
      .join(' ');
  };

  const draw = (now: number) => {
    const y = window.scrollY;
    const rest = layout.track.rests[0] ?? 0;
    const real = progressAt(layout.track, y);
    const p = mode === 'steps' ? stepped(real) : real;
    let grown = 0;
    if (wide) {
      if (mode === 'steps') grown = p > 0 ? 1 : 0;
      else grown = rest > 0 ? smooth(y / rest) : 1;
    }

    // The float starts with the page, and again when the visitor is back at the top.
    if (p > 0.5) wasAway = true;
    if (ambient && y <= 1 && (floatStart === null || wasAway)) {
      floatStart = now;
      wasAway = false;
    }
    const since = floatStart === null ? FLOAT_MS : now - floatStart;
    const floating = ambient && isFloating(p, since);
    const turning = isTurning(turn, target);
    const flash = now < flashUntil;

    const moved = p !== drawnP || grown !== drawnGrown;
    if (moved || dirty || ((floating || turning) && now - ambientAt > AMBIENT_STEP_MS)) {
      if (turning) turn = turnStep(turn, target);
      ambientAt = now;
      // one more picture after the last step of the float, which is the still one
      dirty = floating || flash;
      drawnP = p;
      drawnGrown = grown;
      const pose = poseAt(p, wide ? 'wide' : 'compact', {
        ...(floating
          ? {
              floatClock: since / 1000,
              floatStrength: smooth(Math.min(since, FLOAT_MS - since) / FLOAT_EASE_MS),
            }
          : {}),
        turn,
        unlit: options.unlit(),
        flash,
      });
      if (wide) {
        const zoom = 1 + grown * (layout.zoom - 1);
        const drop = Math.round(grown * layout.drop * 100) / 100;
        writer.transform(parts.scene, `translateY(${String(drop)}px) scale(${zoom.toFixed(4)})`);
        // The shade behind the words stays where the words are.
        writer.transform(
          parts.scrim,
          `scale(${(1 / zoom).toFixed(4)}) translateY(${String(-drop)}px)`,
        );
        writer.custom(parts.labels, '--kps-zoom', zoom.toFixed(4));
      }
      scene.write({ ...pose, labels: pose.labels.map((label) => placed(label, layout, grown)) });
      count(p, pose.count);
      if (moved) parts.probe.dataset.p = p.toFixed(3);
    }
    const current = mode === 'steps' ? p : chapterOf(p);
    if (current !== chapter) {
      chapter = current;
      options.onChapter(current);
    }
    if (floating || turning || dirty) request();
  };

  const onFrame = (now: number) => {
    frame = 0;
    if (scrolled && ambient) {
      scrolled = false;
      const onStage = drawnP < LAST_CHAPTER;
      if (onStage && guard.frame()) {
        tripped = true;
        writeGuardTripped(() => window.sessionStorage);
        for (const listener of listeners) listener();
        return;
      }
    }
    draw(now);
  };
  function request() {
    if (frame === 0) frame = requestAnimationFrame(onFrame);
  }
  const onScroll = () => {
    scrolled = true;
    window.clearTimeout(scrollEnd);
    scrollEnd = window.setTimeout(() => guard.rest(), SCROLL_END_MS);
    request();
  };
  const onResize = () => {
    const next = measure(parts, options);
    if (next === null) return;
    layout = next;
    dirty = true;
    report();
    request();
  };
  const onPointer = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const stage = parts.layer.getBoundingClientRect();
    const over = event.clientY >= stage.top && event.clientY <= stage.bottom;
    target = over ? turnTowards(event.clientX, event.clientY, stage) : [0, 0];
    request();
  };
  const onPointerGone = () => {
    target = [0, 0];
    request();
  };

  // The layout changed while the visitor was in the story: the same chapter comes back.
  if (options.resume !== null && options.resume > 0) {
    window.scrollTo({ top: layout.track.rests[options.resume] ?? 0, behavior: 'instant' });
  }
  report();
  // A page that opens in mid-story shows the opening until now: the change reads as one refresh.
  let swap = 0;
  if (progressAt(layout.track, window.scrollY) > 0.2) {
    parts.scene.classList.add('kps-swap');
    swap = requestAnimationFrame(() => {
      swap = requestAnimationFrame(() => parts.scene.classList.remove('kps-swap'));
    });
  }
  draw(performance.now());

  const turns = ambient && wide && matches(FINE_POINTER_QUERY);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  if (turns) {
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerGone);
  }
  const observer = new ResizeObserver(onResize);
  observer.observe(parts.flow);
  let stopped = false;
  void document.fonts.ready.then(() => {
    if (!stopped) onResize();
  });

  return {
    redraw(flash) {
      dirty = true;
      if (flash && mode === 'live') flashUntil = performance.now() + FLASH_MS;
      request();
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(swap);
      window.clearTimeout(scrollEnd);
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onPointerGone);
      parts.scene.classList.remove('kps-swap');
      for (const element of parts.chapters) element.removeAttribute('data-pin');
      count(0, 0);
      writer.clear();
      scene.clear();
    },
  };
}

// ---------- the hook ----------

export interface StoryControls {
  ref: React.RefObject<HTMLElement | null>;
  mode: StoryMode;
  /** The chapter the visitor is in, or `null` while no script knows it. */
  current: number | null;
  choice: StoryChoiceCode;
  choose: (choice: StoryChoiceCode) => void;
  /** Goes to a chapter and puts the focus on its heading. */
  open: (chapter: number) => void;
  back: () => void;
  /** On to the next chapter, and from the last one to the shopping sections. */
  next: () => void;
}

export function useStory(unlit: Story['unlit']): StoryControls {
  const ref = useRef<HTMLElement | null>(null);
  const state = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const [mode, size, motion, wish] = state.split(' ') as [StoryMode, string, string, string];
  const [chapter, setChapter] = useState<number | null>(null);
  const [choice, setChoice] = useState<StoryChoiceCode>('all');
  const running = useRef<Running | null>(null);
  const lit = useRef(unlit.all.kinds);
  const goal = useRef<Goal | null>(null);
  const last = useRef<number | null>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (root === null || mode === 'plain') return undefined;
    const box = root.getBoundingClientRect();
    const story = runStory(root, {
      mode,
      wide: size === 'wide',
      ambient: motion === 'ambient',
      reduced: wish === 'reduced',
      unlit: () => lit.current,
      onChapter(value) {
        last.current = value;
        setChapter(value);
      },
      resume: box.bottom > window.innerHeight / 2 ? last.current : null,
    });
    running.current = story;
    return () => {
      running.current = null;
      story?.stop();
    };
  }, [mode, size, motion, wish]);

  // Another choice, or the store's data read again.
  useLayoutEffect(() => {
    if (lit.current === unlit[choice].kinds) return;
    lit.current = unlit[choice].kinds;
    running.current?.redraw(true);
  }, [choice, unlit]);

  const scrollTo = useCallback(
    (top: number) => {
      window.scrollTo({ top, behavior: wish === 'reduced' ? 'instant' : 'smooth' });
    },
    [wish],
  );
  const goTo = useCallback(
    (index: number): HTMLElement | null => {
      const section = ref.current?.querySelector<HTMLElement>(`[data-chapter="${String(index)}"]`);
      if (!section) return null;
      const y = restOf(section);
      goal.current = { chapter: index, y, at: performance.now() };
      scrollTo(y);
      return section;
    },
    [scrollTo],
  );
  /** Where a press of Back or Next starts from. */
  const from = useCallback((): number => {
    if (goal.current !== null && isReached(goal.current, window.scrollY)) goal.current = null;
    return pressFrom(goal.current, performance.now(), last.current ?? 0);
  }, []);

  const open = useCallback(
    (index: number) => {
      goTo(index)?.querySelector<HTMLElement>('.kps-title')?.focus({ preventScroll: true });
    },
    [goTo],
  );
  const back = useCallback(() => void goTo(backFrom(from())), [goTo, from]);
  const next = useCallback(() => {
    const index = nextFrom(from());
    if (index !== null) {
      goTo(index);
      return;
    }
    goal.current = null;
    const shop = document.getElementById('categories');
    if (shop === null) return;
    scrollTo(restOf(shop));
    // The heading is a plain one of the page: it takes the focus this once.
    const heading = shop.querySelector('h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }, [goTo, from, scrollTo]);

  const choose = useCallback(
    (code: StoryChoiceCode) => {
      // Between two still pictures the press would show nothing until the last one stands.
      if (mode === 'steps' && last.current !== LAST_CHAPTER) goTo(LAST_CHAPTER);
      setChoice(code);
    },
    [mode, goTo],
  );

  const current = mode === 'plain' ? null : chapter;
  return { ref, mode, current, choice, choose, open, back, next };
}
