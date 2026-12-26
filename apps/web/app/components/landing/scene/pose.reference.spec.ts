// @vitest-environment node
// The port beside the approved design.
//
// The designer's logic (docs/design/landing/logic.js.txt) runs in node:vm behind the typed
// wrapper of `designer-logic.ts`, and every value it gives is compared with `pose.ts`.
//
// The tolerance is none. Both sides do the same sums in the same order and round as the
// design does, to three decimals, so texts and numbers must be equal as written: a difference
// of one in the third decimal of one part in one frame fails (the tests of "what the comparison
// catches" show that it does). The points that labels name, which the design does not round,
// must be equal as numbers. Label and guide values, which the port gives in em, are multiplied
// by the px the design drew an em at and then rounded as the design rounds them; after that
// they too must be equal as written. One thing has a tolerance, and it is named: the leader of
// a label while the pointer turns the camera (LEADER_NEAR; DEVIATIONS, label-units).
//
// Which frames are compared. Every hundredth of p, still and live (afloat, turned, with each
// choice). And between the hundredths, because something that happens at a moment (a part
// appears, a bolt is counted, the fittings light up) is held by the hundredths only to the
// hundredth it falls into:
//   - beside every place where the design switches something: the last p before it and the
//     first after it, found by halving on the design's own answer (`switchesOf`);
//   - one binary digit before and after every hundredth, where the design's own thresholds
//     with two decimals lie;
//   - p, the clock, the pointer and the choice from a generator with a fixed seed.
//
// The only differences allowed are the entries of DEVIATIONS.
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DESIGN_DIR,
  loadDesigner,
  SEGMENTS,
  type DesignerFrame,
  type DesignerInstance,
  type FrameInput,
  type Segment,
} from './designer-logic.ts';
import * as poseFile from './pose.ts';
import {
  AMBIENT_STEP_MS,
  ANCHORS,
  BOLT_COUNT,
  boltImage,
  cameraAt,
  CAMERAS,
  cameraTransform,
  CHIP_GAP,
  DESIGN_UNIT,
  DOOR_OPEN,
  FLASH_MS,
  FLOAT_BELOW,
  FLOAT_MS,
  FOCUS,
  GROUP_KIND,
  GROUPS,
  GUIDE_COUNT,
  isFloating,
  isTurning,
  KINDS,
  LABELS,
  LAST_CHAPTER,
  leaderOf,
  PERSPECTIVE,
  poseAt,
  projectorOf,
  round3,
  SHADOWS,
  TONES,
  turnStep,
  turnTowards,
  WRAPPERS,
  type CameraName,
  type Kind,
  type LabelPose,
  type Pose,
  type PoseOptions,
  type Turn,
} from './pose.ts';
import * as progressFile from './progress.ts';
import { stepped } from './progress.ts';
import * as queriesFile from './queries.ts';

/** A place where the build knowingly differs from the approved design. */
export interface Deviation {
  readonly id: string;
  readonly what: string;
  readonly why: string;
  /**
   * For a key frame's camera that was fitted again: which row. The spec puts the build's row
   * into the designer's table, so that everything else is still compared, under that camera.
   * Only one camera may be entered: `REFIT`.
   */
  readonly camera?: { readonly name: CameraName; readonly chapter: number };
  /**
   * For labels the build shows in the compact framing and the design does not: their ids. The
   * spec gives them the build's place in the designer's table. A label that the design does
   * place there cannot be entered.
   */
  readonly compactLabels?: readonly string[];
}

/** The only differences between `pose.ts` and the design that this spec lets through. */
export const DEVIATIONS: readonly Deviation[] = [
  {
    id: 'label-units',
    what: 'Labels and assembly lines are placed in em. The design places them in px: 50 px to the em in the wide framing, 24 in the compact one. The leader of a label (its length and its angle) is worked out from the offset in em as it is; the design works it out from the offset in px rounded to three decimals. While the pointer turns the camera the two leaders can differ in the third decimal, by less than 0.002 px and 0.002 degrees; without a turn they are equal as written.',
    why: 'The built scene has no fixed size: its em follows the window. A label placed in px would leave the part it names (plan, section C, "Labels"). A thousandth of a px of the design is no unit of the built scene, so the port does not round to it; whoever writes a value rounds it then.',
  },
  {
    id: 'idle-float',
    what: 'The opening floats for 4.5 seconds, and what starts the float is the load of the page and a scroll back to the top. The design floats for 8 seconds and starts its float again with every scroll and every pointer move.',
    why: 'Motion that starts by itself and lasts more than five seconds needs a control to stop it (WCAG 2.2.2; plan, section 0, point 4). The plan starts the float after load and after a scroll back to the top (sections D and L), so it ends 4.5 seconds later whatever the pointer does.',
  },
  {
    id: 'compact-last-chapter',
    camera: { name: 'compact', chapter: 5 },
    what: "The compact camera of the last chapter is [24, 34, 0.56, 4.6, 5, 6, -0.68, -0.1]. The design has [24, 34, 0.8, 4.6, 5, 6, -0.37, 1.72]. Yaw, pitch and the point looked at are the designer's; the zoom is 0.56 instead of 0.8, and the pan follows it. Everything in that key frame is drawn at seven tenths of the size the design draws it at.",
    why: 'On a phone the design cuts the sheet of counted bolts off: through its camera, in a scene window of 16.25 em by 12.8 em, 36 of the 50 bolts reach below the lower edge and 25 of them stand wholly below it (plan, section D, "Bolt sheet cut in chapter 5"). With this row the cabinet, the shelf and rail above it, the whole sheet and the pack are inside a window of 16.25 em by 12.8 em, each corner at least 0.3 em from its edge, and the last row of bolts ends above the fade at the foot of the window. scene-def.spec.ts projects the corners and holds that.',
  },
  {
    id: 'compact-labels',
    compactLabels: ['c1', 'c2', 'd0', 'd2', 'e0', 'f0', 'f1', 'f2', 'f3', 'f4', 'f5'],
    what: 'The compact framing names parts in the chapters 2 to 5 as well: the tray and the handle, the elbow and the bracket, the pack, and the six kinds of fitting. The design names parts there in the first chapter only.',
    why: 'Without names a phone showed little of what a chapter is about, and the choice of a room in the last chapter only changed the colour of small parts. The owner asked for the problems of the phone layout to be put right (26 December 2026).',
  },
];

/**
 * The entries this spec knows how to let through. Beside them it lets through one entry with a
 * `camera`, whatever its name, and only for the camera of `REFIT`.
 */
const KNOWN_DEVIATIONS = ['label-units', 'idle-float', 'compact-labels'];

/**
 * The one camera the plan lets the build fit again: the compact one of the last chapter, where
 * the design cuts the sheet of bolts off on a phone (plan, section D, "Bolt sheet cut in
 * chapter 5"). Every other key frame is the picture the owner approved.
 */
const REFIT = { name: 'compact', chapter: 5 } as const;

const allowed = (id: string): boolean => DEVIATIONS.some((deviation) => deviation.id === id);

const entryOf = (id: string): Deviation => {
  const entry = DEVIATIONS.find((deviation) => deviation.id === id);
  if (entry === undefined) throw new Error(`DEVIATIONS has no entry ${id}`);
  return entry;
};

const CAMERA_NAMES = ['wide', 'compact'] as const;
const refitted = DEVIATIONS.flatMap((deviation) => (deviation.camera ? [deviation.camera] : []));

// Loading throws when the design's file is missing or is not what it was: the whole spec fails.
const designer = loadDesigner();
const designed = structuredClone(designer.tables.cameras);
for (const { name, chapter } of refitted) {
  designer.setCamera(name, chapter, CAMERAS[name][chapter] ?? []);
}

const namedOnPhones = DEVIATIONS.flatMap((deviation) => deviation.compactLabels ?? []);
for (const id of namedOnPhones) {
  designer.setCompactLabel(id, LABELS.find((label) => label.id === id)?.compact ?? []);
}

/** The chip of a label as drawn: a 20 px line of text with 3 px above and below it. */
const CHIP_DRAWN = 26;

/**
 * How the design strikes a label out: the value of its text decoration. It is put together
 * here, because Tailwind reads this file too, and of the word written whole it makes a rule
 * in the stylesheet of every page of the site.
 */
const STRUCK = ['line', 'through'].join('-');

/**
 * How far the port's leader of a label may be from the design's while the pointer turns the
 * camera, in px for its length and in degrees for its angle (DEVIATIONS, label-units).
 *
 * The design rounds the two px of the offset to three decimals before it works the leader
 * out, and rounds the answer again; the port rounds nothing. Half a thousandth each way in
 * each of the two px moves the end of the leader by at most 0.00071 px. Its length changes by
 * no more than that, and the last rounding adds 0.0005: 0.00121 px at most. The angle of a
 * leader n px long changes by at most 0.0405 / n degrees, and the last rounding adds 0.0005.
 *
 * Measured on 25 December 2026. In the frames of this spec, 38,610 leaders under a turn: the
 * widest difference is 0.00108 px and 0.00105 degrees, and 540 lengths and 322 angles differ
 * as written. In a scan of 48,048 other turned frames: 0.00114 px and 0.00123 degrees, and no
 * leader shorter than 37 px, for which the sum above gives 0.0016 degrees.
 */
const LEADER_NEAR = 0.002;

const r = round3;

/** How far apart two angles are, in degrees, the short way round. */
const degreesApart = (a: number, b: number): number => {
  const apart = Math.abs(a - b) % 360;
  return Math.min(apart, 360 - apart);
};

// ---------- one frame of the design against one pose ----------

const ASPECTS = [
  'wrappers',
  'loose cups',
  'hose',
  'bolts',
  'shadows',
  'counter',
  'camera',
  'tones',
  'points',
  'lines',
  'labels',
  'guides',
  'label groups',
] as const;
type Aspect = (typeof ASPECTS)[number];

/** How many values of each kind one frame holds. A sweep must compare exactly this many. */
const PER_FRAME: Readonly<Record<Aspect, number>> = {
  wrappers: WRAPPERS.length,
  'loose cups': 1,
  hose: 1,
  bolts: BOLT_COUNT,
  shadows: SHADOWS.length,
  counter: 1,
  camera: 1,
  tones: GROUPS.length + 1, // and the bolt's picture
  points: ANCHORS.length,
  lines: GUIDE_COUNT,
  labels: LABELS.length,
  guides: GUIDE_COUNT,
  'label groups': 7, // the designer's `lk`: a to f for the labels, g for the guides
};

interface Tally {
  frames: number;
  compared: Record<Aspect, number>;
  differences: Record<Aspect, string[]>;
}

function emptyTally(): Tally {
  const tally: Tally = { frames: 0, compared: {}, differences: {} } as Tally;
  for (const aspect of ASPECTS) {
    tally.compared[aspect] = 0;
    tally.differences[aspect] = [];
  }
  return tally;
}

const show = (value: unknown): string => (value === undefined ? 'nothing' : JSON.stringify(value));

const sorted = (names: readonly string[]): string => [...names].sort().join(' ');

/**
 * Compares everything one frame of the design holds with one pose of the port. `turned`: the
 * pointer turns the camera in this frame, which is the one case with a tolerance (LEADER_NEAR).
 */
function compare(
  design: DesignerFrame,
  port: Pose,
  camera: CameraName,
  where: string,
  tally: Tally,
  turned = false,
): void {
  tally.frames += 1;
  const same = (aspect: Aspect, what: string, theirs: unknown, ours: unknown): void => {
    if (theirs !== ours) {
      tally.differences[aspect].push(
        `${where}, ${what}: the design has ${show(theirs)}, the port ${show(ours)}`,
      );
    }
  };
  const near = (
    aspect: Aspect,
    what: string,
    theirs: number,
    ours: number,
    apart: number,
  ): void => {
    // written so that a difference that is not a number fails too
    if (!(apart <= LEADER_NEAR)) {
      tally.differences[aspect].push(
        `${where}, ${what}: the design has ${show(theirs)}, the port ${show(ours)}, which is further than ${String(LEADER_NEAR)} away`,
      );
    }
  };
  const one = (aspect: Aspect): void => {
    tally.compared[aspect] += 1;
  };

  // wrappers: the design's `v`, which also holds the loose cups (`hu`) and the hose's clip
  const theirNames = Object.keys(design.v).filter((name) => name !== 'hu');
  same('wrappers', 'the names', sorted(theirNames), sorted(WRAPPERS));
  for (const name of WRAPPERS) {
    one('wrappers');
    same('wrappers', `${name} transform`, design.v[name]?.t, port.wrappers[name].transform);
    same('wrappers', `${name} visibility`, design.v[name]?.vis, port.wrappers[name].visibility);
  }
  one('loose cups');
  same('loose cups', 'visibility', design.v.hu?.vis, port.looseCups);
  one('hose');
  same('hose', 'clip-path', design.v.el?.clip, port.hoseClip);

  same('bolts', 'how many', design.bolts.length, port.bolts.length);
  design.bolts.forEach((bolt, index) => {
    one('bolts');
    same('bolts', `bolt ${String(index)} transform`, bolt.t, port.bolts[index]?.transform);
    same('bolts', `bolt ${String(index)} visibility`, bolt.vis, port.bolts[index]?.visibility);
  });

  same('shadows', 'the names', sorted(Object.keys(design.sd)), sorted(SHADOWS));
  for (const name of SHADOWS) {
    one('shadows');
    same('shadows', name, design.sd[name], port.shadows[name]);
  }

  one('counter');
  same('counter', 'count', design.count, port.count);

  one('camera');
  same('camera', 'transform', design.cam, port.camera);

  same('tones', 'the groups', sorted(Object.keys(design.c)), sorted(GROUPS));
  for (const group of GROUPS) {
    one('tones');
    same('tones', group, show(design.c[group]), show(TONES[port.tones[group]]));
  }
  one('tones');
  same('tones', "the bolt's picture", design.boltImg, boltImage(TONES[port.tones.bolt]));

  // the points that labels name: the design does not round them, so equal as numbers
  const strangers = Object.keys(design.A).filter((name) => !ANCHORS.some((a) => a === name));
  same('points', 'names the port does not have', sorted(strangers), '');
  for (const name of ANCHORS) {
    one('points');
    const theirs = design.A[name];
    const ours = port.anchors[name];
    if (theirs === undefined || ours === null) {
      same('points', `${name} is there`, theirs !== undefined, ours !== null);
      continue;
    }
    for (const axis of [0, 1, 2] as const) {
      same('points', `${name}[${String(axis)}]`, theirs[axis], ours[axis]);
    }
  }
  same('lines', 'how many', design.lines.length, port.guides.length);
  design.lines.forEach((line, index) => {
    one('lines');
    for (const end of [0, 1] as const) {
      for (const axis of [0, 1, 2] as const) {
        same(
          'lines',
          `line ${String(index)} end ${String(end)}[${String(axis)}]`,
          line[end]?.[axis],
          port.guides[index]?.line[end][axis],
        );
      }
    }
  });

  // Labels and guides. DEVIATIONS, label-units: the port's em times the px the design drew an
  // em at, rounded as the design rounds, is what the design has in px.
  const unit = allowed('label-units') ? DESIGN_UNIT[camera] : 1;
  same('labels', 'the px to the em', design.unit, DESIGN_UNIT[camera]);
  same('labels', 'the ids', Object.keys(design.lb).join(' '), LABELS.map((l) => l.id).join(' '));
  port.labels.forEach((label, index) => {
    one('labels');
    const theirs = design.lb[label.id];
    if (LABELS[index]?.id !== label.id || theirs === undefined) {
      same('labels', `label ${String(index)}`, LABELS[index]?.id, label.id);
      return;
    }
    const about = (what: string): string => `label ${label.id} ${what}`;
    const dot = `translate(${r(label.dot[0] * unit)}px,${r(label.dot[1] * unit)}px)`;
    same('labels', about('dot'), theirs.t, dot);
    same('labels', about('opacity'), theirs.o, label.opacity);
    same('labels', about('visibility'), theirs.vis, label.visible ? 'visible' : 'hidden');
    const ex = r(label.chip[0] * unit);
    const ey = r(label.chip[1] * unit);
    const leader = leaderOf([ex, ey]);
    same('labels', about('leader length'), theirs.len, r(leader.length));
    same('labels', about('leader angle'), theirs.rot, `rotate(${r(leader.angle)}deg)`);
    const words =
      label.place === 'centre'
        ? `translate(${ex}px,${ey - CHIP_DRAWN}px) translateX(-50%)`
        : `translate(${ex + (label.place === 'left' ? -CHIP_GAP : CHIP_GAP)}px,${ey - CHIP_DRAWN / 2}px)` +
          (label.place === 'left' ? ' translateX(-100%)' : '');
    same('labels', about('words'), theirs.at, words);
    same('labels', about('struck'), theirs.deco, label.struck ? STRUCK : 'none');
    same('labels', about('colour'), theirs.fg, label.struck ? TONES.steel.m : '#ffffff');
    same('labels', about('dot colour'), theirs.dot, label.struck ? TONES.steel.m : TONES.on.m);
    // the port's own leader is the one of its own chip
    const own = leaderOf(label.chip);
    same('labels', about('own length'), own.length, label.length);
    same('labels', about('own angle'), own.angle, label.angle);
    // And it is the design's leader. The port works it out from the offset as it is, the
    // design from the offset rounded to a thousandth of a px (DEVIATIONS, label-units): equal
    // as written while nothing turns the camera, and within LEADER_NEAR while the pointer does.
    const theirAngle = Number(/^rotate\((.+)deg\)$/.exec(theirs.rot)?.[1]);
    const ownLength = label.length * unit;
    if (turned) {
      const apart = Math.abs(ownLength - theirs.len);
      near('labels', about('own length, in px'), theirs.len, ownLength, apart);
      const turnedBy = degreesApart(label.angle, theirAngle);
      near('labels', about('own angle'), theirAngle, label.angle, turnedBy);
    } else {
      same('labels', about('own length, in px'), theirs.len, r(ownLength));
      same('labels', about('own angle, as written'), theirs.rot, `rotate(${r(label.angle)}deg)`);
    }
  });
  port.guides.forEach((guide, index) => {
    one('guides');
    const theirs = design.gl[`g${String(index)}`];
    const about = (what: string): string => `guide ${String(index)} ${what}`;
    const from = [guide.from[0] * unit, guide.from[1] * unit] as const;
    const to = [guide.to[0] * unit, guide.to[1] * unit] as const;
    const leader = leaderOf([to[0] - from[0], to[1] - from[1]]);
    same(
      'guides',
      about('place and angle'),
      theirs?.t,
      `translate(${r(from[0])}px,${r(from[1])}px) rotate(${r(leader.angle)}deg)`,
    );
    same('guides', about('length'), theirs?.len, r(leader.length));
    same('guides', about('visibility'), theirs?.vis, guide.visible ? 'visible' : 'hidden');
    const own = leaderOf([guide.to[0] - guide.from[0], guide.to[1] - guide.from[1]]);
    same('guides', about('own length'), own.length, guide.length);
    same('guides', about('own angle'), own.angle, guide.angle);
  });

  // The design draws a group of labels only while one of them shows, and the guides only at
  // the opening of the wide framing. The port keeps no such switch: it follows from the rest.
  same('label groups', 'the names', sorted(Object.keys(design.lk)), 'a b c d e f g');
  for (const [chapter, letter] of ['a', 'b', 'c', 'd', 'e', 'f'].entries()) {
    one('label groups');
    const shown = port.labels.some((label, at) => LABELS[at]?.chapter === chapter && label.visible);
    same('label groups', letter, design.lk[letter], shown);
  }
  one('label groups');
  const guideShown = port.guides.some((guide) => guide.visible);
  same('label groups', 'no guide outside g', design.lk.g === true || !guideShown, true);
}

interface Case {
  readonly where: string;
  readonly input: FrameInput;
  /** What the port is asked for: the same progress, unless the design rounds it. */
  readonly p: number;
  readonly options: PoseOptions;
}

const cameraOf = (test: Case): CameraName => (test.input.compact ? 'compact' : 'wide');

/** True when the pointer turns the camera in this frame: only the wide camera turns. */
const isTurned = (test: Case): boolean => {
  const turn = test.options.turn;
  return cameraOf(test) === 'wide' && turn !== undefined && (turn[0] !== 0 || turn[1] !== 0);
};

function run(cases: readonly Case[]): Tally {
  const tally = emptyTally();
  for (const test of cases) {
    const camera = cameraOf(test);
    const port = poseAt(test.p, camera, test.options);
    compare(designer.frame(test.input), port, camera, test.where, tally, isTurned(test));
  }
  return tally;
}

// ---------- the frames ----------

const hundredths = (from: number, to: number, step = 1): number[] => {
  const out: number[] = [];
  for (let i = Math.round(from * 100); i <= Math.round(to * 100); i += step) out.push(i / 100);
  return out;
};

/** The kinds a choice leaves out, from the designer's own table. */
function unlitFor(segment: Segment): Kind[] {
  return Object.keys(designer.tables.off[segment]).map((name) => {
    const kind = KINDS.find((known) => known === name);
    if (kind === undefined) throw new Error(`The design leaves out an unknown kind: ${name}`);
    return kind;
  });
}

const still = (p: number, camera: CameraName): Case => ({
  where: `${camera} p=${String(p)}`,
  input: { p, compact: camera === 'compact' },
  p,
  options: {},
});

interface Live {
  clock: number;
  turn: Turn;
  segment?: Segment;
  flash?: boolean;
}

const live = (p: number, camera: CameraName, state: Live): Case => ({
  where: `${camera} p=${String(p)} live ${JSON.stringify(state)}`,
  input: {
    p,
    compact: camera === 'compact',
    live: { clock: state.clock, px: state.turn[0], py: state.turn[1] },
    seg: state.segment,
    flash: state.flash,
  },
  p,
  options: {
    floatClock: state.clock,
    turn: state.turn,
    unlit: state.segment === undefined ? undefined : unlitFor(state.segment),
    flash: state.flash,
  },
});

const both = (make: (camera: CameraName) => Case[]): Case[] => CAMERA_NAMES.flatMap(make);

const NO_TURN: Turn = [0, 0];

const TURNS: readonly Turn[] = [
  [1, 1],
  [-1, 0.5],
  [0.3, -0.8],
  [-0.6, -1],
];

// ---------- between the hundredths ----------

/** A number as the design writes it into a text. */
const WRITTEN_NUMBER = /-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g;

/**
 * What a frame of the design is, apart from how far things have moved. Four lines of text:
 * the count; the colours of the fittings; which guides are drawn; and everything else that is
 * one thing or the other and never a little more or less: what is shown and what is not, which
 * labels are struck, which points there are, and the form of every text with its numbers taken
 * out (a bolt that has landed loses its two turns).
 */
function signatureOf(frame: DesignerFrame): string {
  const forms: string[] = [frame.cam];
  const facts: string[] = [Object.keys(frame.A).sort().join(' '), JSON.stringify(frame.lk)];
  for (const [name, part] of Object.entries(frame.v).sort(([a], [b]) => (a < b ? -1 : 1))) {
    forms.push(part.t ?? '', part.clip ?? '');
    facts.push(`${name} ${part.vis}`);
  }
  for (const bolt of frame.bolts) {
    forms.push(bolt.t);
    facts.push(bolt.vis);
  }
  for (const [id, label] of Object.entries(frame.lb)) {
    forms.push(label.t, label.rot, label.at);
    facts.push(`${id} ${label.vis} ${label.deco} ${label.fg} ${label.dot}`);
  }
  const guides: string[] = [];
  for (const [id, guide] of Object.entries(frame.gl)) {
    forms.push(guide.t);
    guides.push(`${id} ${guide.vis}`);
  }
  return [
    String(frame.count),
    `${JSON.stringify(frame.c)} ${frame.boltImg}`,
    guides.join(', '),
    `${facts.join('|')}|${forms.join('|').replaceAll(WRITTEN_NUMBER, '#')}`,
  ].join('\n');
}

const countIn = (signature: string): number => Number(signature.split('\n')[0]);
const tonesIn = (signature: string): string => signature.split('\n')[1] ?? '';
const guidesIn = (signature: string): string => signature.split('\n')[2] ?? '';

/**
 * A place where the design switches something: two neighbouring numbers, with no number
 * between them, and the design's signature on each side.
 */
interface Switch {
  readonly before: number;
  readonly after: number;
  readonly was: string;
  readonly is: string;
}

const switchesFound = new Map<CameraName, readonly Switch[]>();

/**
 * Every place between two hundredths where the design switches something, as seen through
 * this camera.
 *
 * Found on the design's own answer, by halving. Where two neighbouring hundredths have
 * different signatures, the frame half-way between them says which half the switch is in (or
 * that each half has one), and so on, until no number is left between the two sides. That
 * takes about 46 frames of the design for a switch, and a camera has some two hundred. So it
 * is done once for each camera, when it is first asked for. Most switches are at the same p in
 * both framings: the camera that is asked for second first tries the places of the first,
 * which costs it two frames a place, and halves only where that does not explain what it sees.
 */
function switchesOf(camera: CameraName): readonly Switch[] {
  const known = switchesFound.get(camera);
  if (known !== undefined) return known;

  const compact = camera === 'compact';
  const at = (p: number): string => signatureOf(designer.frame({ p, compact }));
  const places: Switch[] = [];
  const narrow = (low: number, lowIs: string, high: number, highIs: string): void => {
    const middle = low + (high - low) / 2;
    if (!(middle > low && middle < high)) {
      places.push({ before: low, after: high, was: lowIs, is: highIs });
      return;
    }
    const middleIs = at(middle);
    if (middleIs !== lowIs) narrow(low, lowIs, middle, middleIs);
    if (middleIs !== highIs) narrow(middle, middleIs, high, highIs);
  };

  const tried = [...switchesFound.values()].flat().flatMap((place) => [place.before, place.after]);
  const hints = [...new Set(tried)].sort((a, b) => a - b);
  let before = 0;
  let beforeIs = at(before);
  for (const here of hundredths(0, LAST_CHAPTER).slice(1)) {
    const hereIs = at(here);
    if (hereIs !== beforeIs) {
      const from = before;
      let low = before;
      let lowIs = beforeIs;
      for (const stop of [...hints.filter((hint) => hint > from && hint < here), here]) {
        const stopIs = stop === here ? hereIs : at(stop);
        if (stopIs !== lowIs) narrow(low, lowIs, stop, stopIs);
        low = stop;
        lowIs = stopIs;
      }
    }
    before = here;
    beforeIs = hereIs;
  }
  switchesFound.set(camera, places);
  return places;
}

const bits = new DataView(new ArrayBuffer(8));

/** The two numbers next to p, which is 0 or more: the last one before it, the first after. */
function beside(p: number): [before: number, after: number] {
  if (p === 0) return [-Number.MIN_VALUE, Number.MIN_VALUE];
  const moved = (by: bigint): number => {
    bits.setFloat64(0, p);
    bits.setBigUint64(0, bits.getBigUint64(0) + by);
    return bits.getFloat64(0);
  };
  return [moved(-1n), moved(1n)];
}

/** Numbers from 0 up to 1 that are the same on every run: the generator known as mulberry32. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** How many frames each camera gets from the generator. */
const SCATTERED = 500;

const SWEEPS: readonly { readonly name: string; readonly cases: () => Case[] }[] = [
  {
    name: 'every still frame: p from 0 to 5 in steps of 0.01, both cameras',
    cases: () => both((camera) => hundredths(0, 5).map((p) => still(p, camera))),
  },
  {
    name: 'the opening afloat, at four moments of its clock',
    cases: () =>
      both((camera) =>
        [0, 0.7, 3.3, 7.9].flatMap((clock) =>
          [...hundredths(0, 0.5), ...hundredths(0.6, 5, 10)].map((p) =>
            live(p, camera, { clock, turn: NO_TURN }),
          ),
        ),
      ),
  },
  {
    name: 'the pointer turning the camera, to four places',
    cases: () =>
      both((camera) =>
        TURNS.flatMap((turn) =>
          hundredths(0, 5, 2).map((p) => live(p, camera, { clock: 0, turn })),
        ),
      ),
  },
  {
    name: 'each choice of chapter 5, with and without its flash',
    cases: () =>
      both((camera) =>
        SEGMENTS.flatMap((segment) =>
          [false, true].flatMap((flash) =>
            [...hundredths(0, 3.75, 25), ...hundredths(4, 5)].flatMap((p): Case[] => [
              {
                where: `${camera} p=${String(p)} ${segment}${flash ? ' flash' : ''}`,
                input: { p, compact: camera === 'compact', seg: segment, flash },
                p,
                options: { unlit: unlitFor(segment), flash },
              },
              live(p, camera, { clock: 2.2, turn: NO_TURN, segment, flash }),
            ]),
          ),
        ),
      ),
  },
  {
    name: 'reduced motion: the design shows whole chapters, and neither floats nor turns',
    cases: () =>
      both((camera) =>
        hundredths(0, 5).map((p): Case => ({
          where: `${camera} p=${String(p)} reduced`,
          input: {
            p,
            compact: camera === 'compact',
            live: { clock: 1.5, px: 0.8, py: -0.6 },
            reduced: true,
          },
          p: stepped(p),
          options: {},
        })),
      ),
  },
  {
    name: 'everything at once: afloat, turned, "A project" chosen, flashing',
    cases: () =>
      both((camera) =>
        hundredths(0, 5).map((p) =>
          live(p, camera, { clock: 1.234, turn: [0.6, -0.4], segment: 'project', flash: true }),
        ),
      ),
  },
  // Between the hundredths. What happens at a moment is held here to the last digit of p.
  {
    name: 'beside every switch of the design: the last p before it and the first after, both cameras',
    cases: () =>
      both((camera) =>
        switchesOf(camera).flatMap((place) => [
          still(place.before, camera),
          still(place.after, camera),
        ]),
      ),
  },
  {
    name: 'one binary digit before and after every hundredth, both cameras',
    cases: () =>
      both((camera) =>
        hundredths(0, 5).flatMap((p) => beside(p).map((next) => still(next, camera))),
      ),
  },
  {
    name: 'anywhere between: p, the clock, the pointer and the choice from a generator with a fixed seed',
    cases: () =>
      both((camera) => {
        const next = seeded(camera === 'wide' ? 20261224 : 20261225);
        return Array.from({ length: SCATTERED }, (_, index): Case => {
          // every fourth frame in the opening, where the most is going on at once
          const p = next() * (index % 4 === 3 ? 0.5 : LAST_CHAPTER);
          if (index % 2 === 0) return still(p, camera);
          return live(p, camera, {
            clock: next() * 9,
            turn: [next() * 2 - 1, next() * 2 - 1],
            // one time in five no choice is made
            segment: SEGMENTS[Math.floor(next() * (SEGMENTS.length + 1))],
            flash: next() < 0.5,
          });
        });
      }),
  },
];

describe("the designer's logic", () => {
  it('loads, with the door angle that build.cjs writes into it', () => {
    expect(designer.doorOpen).toBe(108);
    expect(DOOR_OPEN).toBe(designer.doorOpen);
  });

  it('is, byte for byte, the design that was approved and copied', () => {
    // The port is compared with these files, so a change to one of them together with the same
    // change to the port would pass every other test of this spec. Here it shows as a changed
    // hash. They are byte copies of the designer's logic.js, build.cjs and ui.cjs (SHA-256,
    // taken on 25 December 2026); they hold no carriage return, and .gitattributes keeps text
    // at LF, so a checkout does not change them.
    const approved = {
      'logic.js.txt': 'b6f39e9baad411a1f4c6fa981c3c576240f9264f32a2b0de7cce2852ddafb89f',
      'build.cjs.txt': 'f86734eb784c80987f368530ca40cef3739f79091945cb30bd82a85aa07d38ad',
      'ui.cjs.txt': '76479e6dd0043d461a111d061c0c288361665af42211dab08974b90e858145fd',
    };
    const found = Object.fromEntries(
      Object.keys(approved).map((name) => [
        name,
        createHash('sha256')
          .update(readFileSync(join(DESIGN_DIR, name)))
          .digest('hex'),
      ]),
    );
    expect(found).toEqual(approved);
  });

  it('is loaded by specs only: the loader reads the disk, and no page code imports it', () => {
    const app = resolve(import.meta.dirname, '../../..');
    const sources = readdirSync(app, { recursive: true, encoding: 'utf8' }).filter(
      (name) => /\.tsx?$/.test(name) && !/\.spec\.tsx?$/.test(name),
    );
    expect(sources.length).toBeGreaterThan(100);
    const users = sources.filter((name) =>
      /from\s*['"][^'"]*designer-logic(?:\.ts)?['"]|import\s*\(\s*['"][^'"]*designer-logic/.test(
        readFileSync(join(app, name), 'utf8'),
      ),
    );
    expect(users).toEqual([]);
  });

  it('is seen through the perspective that the port projects with', () => {
    const page = readFileSync(join(DESIGN_DIR, 'ui.cjs.txt'), 'utf8');
    expect(page).toContain(`perspective:${String(PERSPECTIVE)}em`);
  });

  it('answers with nothing that this spec neither compares nor leaves to the page', () => {
    // Compared below, frame by frame.
    const compared = ['cam', 'v', 'bolts', 'boltImg', 'c', 'sd', 'count', 'lb', 'lk', 'gl', 'unit'];
    // Not the scene's pose. Each belongs to the page, which other slices build.
    const leftToThePage = [
      // handlers and element references of the mock-up; the rules inside them that are pure
      // (scroll to progress, Back and Next, the pointer, the float) are ported, and compared
      // below and in progress.spec.ts
      ...['rootRef', 'secRef', 'catRef', 'onScroll', 'onMove', 'onKey', 'go'],
      // what the port takes as arguments
      ...['live', 'wide', 'compact', 'reduced'],
      // the size of the design's fixed artboard: the stylesheet decides it in the build
      ...['L', 'H', 'trackH', 'flow'],
      // the six texts that cross-fade in one box: not built (plan, section 0, point 1). The
      // one thing taken from them is when the choice lights the fittings, compared as tones.
      ...['t0', 't1', 't2', 't3', 't4', 't5'],
      // words and states of the rail and of the choice, which follow from the chapter, the
      // count and the choice
      ...['countLabel', 'rail', 'curLabel', 'curNum', 'nextLabel', 'nextAria', 'nextTurn'],
      ...['backHid', 'backCur', 'backFg', 'backLine', 's', 'note', 'cue'],
      // the mock-up's menu, its message and its sample data
      ...['msgTop', 'menuOpen', 'menuOn', 'msg', 'msgVis', 'products', 'cats'],
    ];
    const frame = designer.frame({ p: 0, compact: false });
    expect(sorted(frame.keys)).toBe(sorted([...compared, ...leftToThePage]));
    // `e0` is how far the carcass still stands apart. The design itself never reads it.
    expect(sorted(frame.sceneKeys)).toBe(sorted(['A', 'bolts', 'count', 'e0', 'lines', 'sd', 'v']));
  });
});

describe('a design that cannot be compared', () => {
  const folders: string[] = [];
  const folderWith = (logic: string | null): string => {
    const folder = mkdtempSync(join(tmpdir(), 'kp-designer-'));
    folders.push(folder);
    copyFileSync(join(DESIGN_DIR, 'build.cjs.txt'), join(folder, 'build.cjs.txt'));
    if (logic !== null) writeFileSync(join(folder, 'logic.js.txt'), logic);
    return folder;
  };
  const real = readFileSync(join(DESIGN_DIR, 'logic.js.txt'), 'utf8');

  afterAll(() => {
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  });

  it('fails when the file is not there', () => {
    expect(() => loadDesigner(folderWith(null))).toThrow(/logic\.js\.txt/);
  });

  it('fails when the file no longer leaves the door angle to be filled in', () => {
    expect(() => loadDesigner(folderWith(real.replaceAll('__OA__', '108')))).toThrow(/__OA__/);
  });

  it('fails when the file is not the class the design ran', () => {
    const other = 'class Component extends DCLogic { /* __OA__ */ }';
    expect(() => loadDesigner(folderWith(other))).toThrow(/it has no /);
  });

  it('fails when the class answers with nothing', () => {
    const mute = `${real}\n;Component.prototype.renderVals = function () { return {}; };`;
    const loaded = loadDesigner(folderWith(mute));
    expect(() => loaded.frame({ p: 0, compact: false })).toThrow(/is not/);
  });

  it('fails when it answers with something this spec would not look at', () => {
    const more = `${real}\n;{ const scene = Component.prototype.scene; Component.prototype.scene = function (p, amb, cam) { const made = scene.call(this, p, amb, cam); made.v.cab.opacity = 0.5; return made; }; }`;
    const loaded = loadDesigner(folderWith(more));
    expect(() => loaded.frame({ p: 0, compact: false })).toThrow(/v\.cab also holds opacity/);
  });

  it('fails when a list it answers with is empty', () => {
    const bare = `${real}\n;{ const scene = Component.prototype.scene; Component.prototype.scene = function (p, amb, cam) { const made = scene.call(this, p, amb, cam); made.v = {}; return made; }; }`;
    const loaded = loadDesigner(folderWith(bare));
    expect(() => loaded.frame({ p: 0, compact: false })).toThrow(/v is empty/);
  });
});

/** Every object inside a value, the value included, that something could still change. */
function open(value: unknown, path: string, into: string[] = []): string[] {
  if (typeof value !== 'object' || value === null) return into;
  if (!Object.isFrozen(value)) into.push(path);
  for (const [name, part] of Object.entries(value)) open(part, `${path}.${name}`, into);
  return into;
}

/** A value as a script without types has it: nothing about it is read-only. */
const loose = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;
const looseList = (value: unknown): unknown[] => value as unknown[];

describe('the tables of the port', () => {
  it('cannot be changed by what imports them: each is frozen, with all it holds', () => {
    // Node runs these files for scripts without types (the scene generator), for which
    // "readonly" is no more than a word.
    const tables: string[] = [];
    const changeable: string[] = [];
    for (const file of [poseFile, progressFile, queriesFile]) {
      for (const [name, value] of Object.entries(file)) {
        if (typeof value !== 'object' || value === null) continue;
        tables.push(name);
        open(value, name, changeable);
      }
    }
    expect(changeable).toEqual([]);
    expect(tables).toEqual(
      expect.arrayContaining([
        'ANCHORS',
        'CAMERAS',
        'DESIGN_UNIT',
        'FOCUS',
        'GROUP_KIND',
        'GROUPS',
        'KINDS',
        'LABELS',
        'SHADOWS',
        'TONES',
        'WRAPPERS',
      ]),
    );
    // and the check itself sees an open row inside a frozen list
    expect(open(Object.freeze([Object.freeze([1]), [2]]), 'rows')).toEqual(['rows.1']);
  });

  it('refuse a write where it is made, and the next pose is what it was', () => {
    const at = 0.5;
    const before = poseAt(at, 'wide');
    // each of these is there to be written to: a failure below is the refusal, not a miss
    const targets = [CAMERAS.wide[0], TONES.on, FOCUS.tray, LABELS[0], LABELS[0]?.wide];
    expect(targets.map((target) => typeof target)).toEqual(targets.map(() => 'object'));
    const writes: readonly (() => void)[] = [
      () => {
        looseList(CAMERAS.wide[0])[0] = 99;
      },
      () => {
        loose(CAMERAS).wide = [];
      },
      () => {
        loose(DESIGN_UNIT).wide = 10;
      },
      () => {
        loose(TONES.on).m = '#000000';
      },
      () => {
        looseList(FOCUS.tray)[0] = [0, 5];
      },
      () => {
        loose(LABELS[0]).chapter = 3;
      },
      () => {
        looseList(LABELS[0]?.wide)[0] = 500;
      },
      () => {
        looseList(LABELS).push({});
      },
      () => {
        looseList(WRAPPERS).pop();
      },
      () => {
        delete loose(GROUP_KIND).tray;
      },
    ];
    for (const write of writes) expect(write).toThrow(TypeError);
    expect(CAMERAS.wide[0][0]).toBe(31);
    expect(poseAt(at, 'wide')).toEqual(before);
  });

  it('ignore a write from a script that is not in strict mode, which gets no error', () => {
    // A module is always in strict mode, and there a write throws (above). A script of the old
    // kind is told nothing; it must not get its way either.
    const at = 0.5;
    const before = poseAt(at, 'wide');
    const labels = LABELS.length;
    const script = [
      'tables.CAMERAS.wide[0][0] = 99;',
      'tables.CAMERAS.wide = [];',
      'tables.DESIGN_UNIT.wide = 10;',
      "tables.TONES.on.m = '#000000';",
      'tables.FOCUS.tray[0] = [0, 5];',
      'tables.LABELS[0].chapter = 3;',
      'tables.LABELS.length = 0;',
      'delete tables.GROUP_KIND.tray;',
      "'reached the end'",
    ].join('\n');
    const said: unknown = runInNewContext(script, { tables: poseFile });
    expect(said).toBe('reached the end');
    expect(CAMERAS.wide[0][0]).toBe(31);
    expect(DESIGN_UNIT.wide).toBe(50);
    expect(LABELS).toHaveLength(labels);
    expect(GROUP_KIND.tray).toBe('kit');
    expect(poseAt(at, 'wide')).toEqual(before);
    // and the same script does throw once it is in strict mode: the writes were real ones
    expect(() => {
      runInNewContext(`'use strict';\n${script}`, { tables: poseFile });
    }).toThrow(/read.only|not extensible|Cannot (?:assign|delete|add)/i);
  });

  it('hold the cameras the designer fitted, but for a camera listed in DEVIATIONS', () => {
    for (const name of CAMERA_NAMES) {
      expect(designed[name]).toHaveLength(LAST_CHAPTER + 1);
      expect(CAMERAS[name]).toHaveLength(designed[name].length);
      designed[name].forEach((row, chapter) => {
        const again = refitted.some((entry) => entry.name === name && entry.chapter === chapter);
        const ours = [name, chapter, CAMERAS[name][chapter]];
        if (again) expect(ours).not.toEqual([name, chapter, row]);
        else expect(ours).toEqual([name, chapter, row]);
      });
    }
  });

  it('hold the px to the em each framing was drawn at', () => {
    expect(DESIGN_UNIT).toEqual(designer.tables.units);
  });

  it('hold the labels: what each names, at which chapter, where its words stand', () => {
    expect(designer.tables.labels.length).toBeGreaterThan(0);
    expect(
      LABELS.map((label) => ({
        id: label.id,
        k: label.chapter,
        at: label.at,
        d: label.wide,
        dc: namedOnPhones.includes(label.id) ? undefined : label.compact,
        kind: label.kind,
      })),
    ).toEqual(
      designer.tables.labels.map((label) => ({
        id: label.id,
        k: label.k,
        at: label.at,
        d: label.d,
        dc: label.dc,
        kind: label.kind,
      })),
    );
  });

  it('hold the focus of each group of fittings, its kind and the three tones', () => {
    expect(FOCUS).toEqual(designer.tables.focus);
    expect(GROUP_KIND).toEqual(designer.tables.kind);
    expect(Object.keys(designer.tables.focus)).toEqual([...GROUPS]);
    expect([...new Set(Object.values(designer.tables.kind))]).toEqual([...KINDS]);
    expect(TONES).toEqual(designer.tables.tones);
    for (const [name, colours] of Object.entries(TONES)) {
      expect(boltImage(colours)).toBe(designer.tables.bolt[name]);
    }
  });
});

describe('the list of deviations', () => {
  it('gives each entry a name of its own, what differs and why', () => {
    expect(new Set(DEVIATIONS.map((deviation) => deviation.id)).size).toBe(DEVIATIONS.length);
    for (const deviation of DEVIATIONS) {
      expect(deviation.what.length, deviation.id).toBeGreaterThan(20);
      expect(deviation.why.length, deviation.id).toBeGreaterThan(20);
    }
  });

  it('holds nothing that this spec does not know how to let through', () => {
    const strangers = DEVIATIONS.filter(
      (deviation) => deviation.camera === undefined && !KNOWN_DEVIATIONS.includes(deviation.id),
    );
    expect(strangers.map((deviation) => deviation.id)).toEqual([]);
  });

  it('lets one camera be fitted again, the compact one of the last chapter, and no other', () => {
    // An entry with a camera makes this spec compare under the build's row instead of the
    // designer's. Open to any row, that would let any approved picture be changed by a line
    // in this list.
    const others = refitted.filter(
      (camera) => camera.name !== REFIT.name || camera.chapter !== REFIT.chapter,
    );
    expect(others).toEqual([]);
    expect(refitted.length).toBeLessThanOrEqual(1);
    expect(REFIT).toEqual({ name: 'compact', chapter: LAST_CHAPTER });
  });

  it('says of the float both things that differ: how long it lasts, and what starts it', () => {
    const { what } = entryOf('idle-float');
    expect(what).toMatch(/4\.5 seconds/);
    expect(what).toMatch(/8 seconds/);
    expect(what).toMatch(/load of the page/);
    expect(what).toMatch(/scroll back to the top/);
    expect(what).toMatch(/every scroll and every pointer move/);
  });

  it('says of the labels that their leader is not rounded as the design rounds it', () => {
    const { what } = entryOf('label-units');
    expect(what).toMatch(/leader/);
    expect(what).toContain(`${String(LEADER_NEAR)} px`);
    expect(what).toContain(`${String(LEADER_NEAR)} degrees`);
  });
});

describe('the places where the design switches something between two hundredths', () => {
  let places: Record<CameraName, readonly Switch[]> = { wide: [], compact: [] };

  // some ten thousand frames of the design, once; the sweep further down uses what is found
  beforeAll(() => {
    places = { wide: switchesOf('wide'), compact: switchesOf('compact') };
  }, 300_000);

  it.each(CAMERA_NAMES)(
    'are found for the %s camera, each narrowed down to two neighbouring numbers',
    (camera) => {
      const list = places[camera];
      expect(list.length).toBeGreaterThan(150);
      let last = 0;
      const wrong: string[] = [];
      for (const place of list) {
        const middle = place.before + (place.after - place.before) / 2;
        const neighbours = middle === place.before || middle === place.after;
        const inOrder = place.before >= last && place.after > place.before;
        if (!neighbours || !inOrder || place.after > LAST_CHAPTER || place.is === place.was) {
          wrong.push(`${String(place.before)} to ${String(place.after)}`);
        }
        last = place.after;
      }
      expect(wrong).toEqual([]);
    },
  );

  it.each(CAMERA_NAMES)('hold the moment each bolt is counted (%s camera)', (camera) => {
    const counted = places[camera].filter((place) => countIn(place.is) !== countIn(place.was));
    // fifty places, and at each of them the counter goes up by one
    expect(counted.map((place) => [countIn(place.was), countIn(place.is)])).toEqual(
      Array.from({ length: BOLT_COUNT }, (_, index) => [index, index + 1]),
    );
  });

  it.each(CAMERA_NAMES)(
    'hold the moments the fittings change colour, the last when the choice lights them (%s camera)',
    (camera) => {
      const recoloured = places[camera].filter((place) => tonesIn(place.is) !== tonesIn(place.was));
      // The focus leaves the door pull, then the hinges, comes back to the pull, leaves the
      // fittings of the drawers, then those of the sink and the wall: at the ends of the
      // stretches in the designer's own table, and each end is the first p of what follows.
      const ends = [...new Set(Object.values(designer.tables.focus).flat(2))]
        .filter((end) => end > 0 && end < LAST_CHAPTER)
        .sort((a, b) => a - b);
      expect(ends).toEqual([0.3, 1.42, 1.86, 2.3, 3.3]);
      expect(recoloured.slice(0, ends.length).map((place) => place.after)).toEqual(ends);
      // Then the choice lights them all, once: when the sixth text of the design is more than
      // six tenths there, which is a little after p = 4.214.
      expect(recoloured).toHaveLength(ends.length + 1);
      const lit = recoloured.at(-1);
      expect(lit?.before).toBeGreaterThan(4.2139);
      expect(lit?.after).toBeLessThan(4.2141);
    },
  );

  it('hold the moment a guide of the opening has shrunk to 6 px and goes', () => {
    const goes = (place: Switch, guide: string): boolean =>
      guidesIn(place.was).includes(`${guide} visible`) &&
      guidesIn(place.is).includes(`${guide} hidden`);
    // guide 1 runs from the right side of the carcass to where it will stand
    const gone = places.wide.filter((place) => goes(place, 'g1'));
    expect(gone).toHaveLength(1);
    const [place] = gone;
    if (place === undefined) return;
    expect(place.before).toBeGreaterThan(0.26);
    expect(place.after).toBeLessThan(0.27);
    // At this place the port once went one step of p early: it judged the guide by its length
    // in em, which is the design's length in px but for its last binary digits.
    for (const p of [place.before, place.after]) {
      const theirs = designer.frame({ p, compact: false }).gl.g1?.vis;
      expect([p, poseAt(p, 'wide').guides[1]?.visible]).toEqual([p, theirs === 'visible']);
    }
    expect(poseAt(place.before, 'wide').guides[1]?.visible).toBe(true);
    expect(poseAt(place.after, 'wide').guides[1]?.visible).toBe(false);
    // the compact framing draws no guide at any time
    expect(places.compact.filter((other) => guidesIn(other.is) !== guidesIn(other.was))).toEqual(
      [],
    );
  });

  it('are looked for with numbers that are what they are said to be', () => {
    expect(beside(1)).toEqual([1 - Number.EPSILON / 2, 1 + Number.EPSILON]);
    expect(beside(0)).toEqual([-Number.MIN_VALUE, Number.MIN_VALUE]);
    for (const p of hundredths(0.01, 5)) {
      const [before, after] = beside(p);
      expect(before < p && p < after).toBe(true);
      // no number lies between p and either of them
      expect([p, before + (p - before) / 2 === before || before + (p - before) / 2 === p]).toEqual([
        p,
        true,
      ]);
      expect([p, p + (after - p) / 2 === p || p + (after - p) / 2 === after]).toEqual([p, true]);
    }
    // the generator gives the same numbers on every run, all from 0 up to 1, and not one twice
    const first = Array.from({ length: 1000 }, seeded(7));
    expect(Array.from({ length: 1000 }, seeded(7))).toEqual(first);
    expect(first.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(new Set(first).size).toBe(1000);
    expect(Array.from({ length: 3 }, seeded(8))).not.toEqual(first.slice(0, 3));
  });
});

describe.each(SWEEPS)('$name', ({ cases }) => {
  let result = emptyTally();
  let frames = 0;

  // some thousand frames: more than a test's usual five seconds on a slow machine
  beforeAll(() => {
    const list = cases();
    frames = list.length;
    result = run(list);
  }, 300_000);

  it('has frames to compare, and compares every one', () => {
    expect(frames).toBeGreaterThan(200);
    expect(result.frames).toBe(frames);
  });

  it.each(ASPECTS)('%s: as the design has them', (aspect) => {
    // the first few say enough; the length says how many there are
    expect(result.differences[aspect].slice(0, 8)).toEqual([]);
    expect(result.differences[aspect]).toHaveLength(0);
    expect(result.compared[aspect]).toBe(frames * PER_FRAME[aspect]);
  });
});

describe('what the comparison catches', () => {
  // A frame in which the worktop is on its way down, so that most things are in motion.
  const AT = 2.2;
  const design = designer.frame({ p: AT, compact: false });
  const honest = poseAt(AT, 'wide');

  /** The first number inside the brackets of a CSS value, moved by one in its third decimal. */
  const nudged = (value: string): string =>
    value.replace(
      /\((-?\d+(?:\.\d+)?)/,
      (_all, figure: string) => `(${String(r(Number(figure) + 0.001))}`,
    );

  const found = (port: Pose): Record<Aspect, string[]> => {
    const tally = emptyTally();
    compare(design, port, 'wide', 'tampered', tally);
    return tally.differences;
  };

  it('nothing, in the honest pose', () => {
    expect(Object.values(found(honest)).flat()).toEqual([]);
    expect(nudged('translate3d(-0.2em,-8.2em,0em)')).toBe('translate3d(-0.199em,-8.2em,0em)');
    expect(nudged('inset(100% 0 0 0)')).toBe('inset(100.001% 0 0 0)');
  });

  const tampered: readonly (readonly [Aspect, string, Pose])[] = [
    [
      'wrappers',
      'a part a thousandth of an em off',
      {
        ...honest,
        wrappers: {
          ...honest.wrappers,
          wt: { ...honest.wrappers.wt, transform: nudged(honest.wrappers.wt.transform) },
        },
      },
    ],
    [
      'wrappers',
      'a part shown that should be hidden',
      {
        ...honest,
        wrappers: { ...honest.wrappers, bs: { ...honest.wrappers.bs, visibility: 'visible' } },
      },
    ],
    ['loose cups', 'the loose cups shown', { ...honest, looseCups: 'inherit' }],
    [
      'hose',
      'the hose drawn a thousandth further',
      { ...honest, hoseClip: nudged(honest.hoseClip) },
    ],
    [
      'bolts',
      'one bolt shown',
      {
        ...honest,
        bolts: honest.bolts.map((bolt, index) =>
          index === 7 ? { ...bolt, visibility: 'visible' } : bolt,
        ),
      },
    ],
    [
      'shadows',
      'a shadow a thousandth lighter',
      { ...honest, shadows: { ...honest.shadows, cab: honest.shadows.cab - 0.001 } },
    ],
    ['counter', 'one bolt too many counted', { ...honest, count: honest.count + 1 }],
    [
      'camera',
      'the camera a thousandth of an em off',
      { ...honest, camera: nudged(honest.camera) },
    ],
    ['tones', 'the tray out of focus', { ...honest, tones: { ...honest.tones, tray: 'steel' } }],
    [
      'points',
      'a point moved by a billionth of an em',
      {
        ...honest,
        anchors: {
          ...honest.anchors,
          cup: [honest.anchors.cup[0] + 1e-9, honest.anchors.cup[1], honest.anchors.cup[2]],
        },
      },
    ],
    [
      'labels',
      'a label a thousandth of a px off',
      {
        ...honest,
        labels: honest.labels.map((label, index) =>
          index === 0 ? { ...label, dot: [label.dot[0] + 0.001 / 50, label.dot[1]] } : label,
        ),
      },
    ],
    [
      'labels',
      'the words of a label a thousandth of a px off',
      {
        ...honest,
        labels: honest.labels.map((label, index) => {
          if (index !== 3) return label;
          const chip = [label.chip[0], label.chip[1] + 0.001 / 50] as const;
          return { ...label, chip, ...leaderOf(chip) };
        }),
      },
    ],
    [
      'labels',
      'the leader of a label a thousandth of a px longer than its words say',
      {
        ...honest,
        labels: honest.labels.map((label, index) =>
          index === 3 ? { ...label, length: label.length + 0.001 / 50 } : label,
        ),
      },
    ],
    [
      'labels',
      'the leader of a label a thousandth of a degree off its words',
      {
        ...honest,
        labels: honest.labels.map((label, index) =>
          index === 3 ? { ...label, angle: label.angle + 0.001 } : label,
        ),
      },
    ],
    [
      'guides',
      'a guide a thousandth of a px off',
      {
        ...honest,
        guides: honest.guides.map((guide, index) => {
          if (index !== 1) return guide;
          const from = [guide.from[0] + 0.001 / 50, guide.from[1]] as const;
          const leader = leaderOf([guide.to[0] - from[0], guide.to[1] - from[1]]);
          return { ...guide, from, ...leader };
        }),
      },
    ],
  ];

  it.each(tampered)('%s: %s', (aspect, _what, port) => {
    const differences = found(port);
    expect(differences[aspect].length).toBeGreaterThan(0);
    // and nothing else is blamed for it
    const others = ASPECTS.filter((other) => other !== aspect).flatMap(
      (other) => differences[other],
    );
    expect(others).toEqual([]);
  });

  describe('while the pointer turns the camera', () => {
    // The opening with the pointer in a corner of the stage. The design writes 115.839 px for
    // the leader of the first label there; the port's own, not rounded on the way, is a
    // thousandth of a px shorter when it is written (DEVIATIONS, label-units).
    const corner = live(0, 'wide', { clock: 0, turn: [1, 1] });
    const turnedDesign = designer.frame(corner.input);
    const turnedPort = poseAt(corner.p, 'wide', corner.options);
    const differ = (port: Pose, turned: boolean): string[] => {
      const tally = emptyTally();
      compare(turnedDesign, port, 'wide', 'turned', tally, turned);
      return Object.values(tally.differences).flat();
    };
    /** The pose with its first label, a0, changed. */
    const withLabel = (change: (label: LabelPose) => Partial<LabelPose>): Pose => ({
      ...turnedPort,
      labels: turnedPort.labels.map((label, index) =>
        index === 0 ? { ...label, ...change(label) } : label,
      ),
    });

    it('the one tolerance is needed, and only for the leader of a label', () => {
      expect(isTurned(corner)).toBe(true);
      expect(differ(turnedPort, true)).toEqual([]);
      // held to the design as written, the same pose differs: in leaders, and in nothing else
      const strict = differ(turnedPort, false);
      expect(strict.length).toBeGreaterThan(0);
      expect(strict.filter((line) => !/own (length, in px|angle, as written)/.test(line))).toEqual(
        [],
      );
      expect(strict.join('\n')).toContain(
        'label a0 own length, in px: the design has 115.839, the port 115.838',
      );
    });

    it('is no wider than it says: a leader 0.003 px or 0.003 degrees off the design is caught', () => {
      const far = `further than ${String(LEADER_NEAR)} away`;
      const tooFar = (change: Partial<LabelPose>): number =>
        differ(
          withLabel(() => change),
          true,
        ).filter((line) => line.includes(far)).length;
      // what the design has for the leader of a0, in the port's units
      const theirs = turnedDesign.lb.a0;
      const length = (theirs?.len ?? Number.NaN) / DESIGN_UNIT.wide;
      const angle = Number(/^rotate\((.+)deg\)$/.exec(theirs?.rot ?? '')?.[1]);
      expect([length > 0, Number.isFinite(angle)]).toEqual([true, true]);

      expect(tooFar({ length, angle })).toBe(0);
      for (const sign of [1, -1]) {
        // inside what is allowed, and outside it
        expect(tooFar({ length: length + (sign * 0.0015) / DESIGN_UNIT.wide })).toBe(0);
        expect(tooFar({ length: length + (sign * 0.003) / DESIGN_UNIT.wide })).toBe(1);
        expect(tooFar({ angle: angle + sign * 0.0015 })).toBe(0);
        expect(tooFar({ angle: angle + sign * 0.003 })).toBe(1);
      }
      // a leader that is no number is not "near" anything
      expect(tooFar({ length: Number.NaN, angle: Number.NaN })).toBe(2);
      // and a turn does not loosen anything else: the words a thousandth of a px off
      const moved = differ(
        withLabel((label) => {
          const chip = [label.chip[0] + 0.001 / 50, label.chip[1]] as const;
          return { chip, ...leaderOf(chip) };
        }),
        true,
      );
      expect(moved.some((line) => line.includes('label a0 words'))).toBe(true);
    });

    it('measures angles the short way round', () => {
      expect(degreesApart(179.9995, -179.9995)).toBeCloseTo(0.001, 9);
      expect(degreesApart(-90, 90)).toBe(180);
      expect(degreesApart(12.5, 12.5)).toBe(0);
      expect(Number.isNaN(degreesApart(Number.NaN, 0))).toBe(true);
    });
  });
});

describe('the camera and the projection, on their own', () => {
  it('give the transform and the dots that the pose gives', () => {
    let dots = 0;
    for (const camera of CAMERA_NAMES) {
      for (const p of hundredths(0, 5, 5)) {
        const pose = poseAt(p, camera);
        const cam = cameraAt(p, camera);
        expect(cameraTransform(cam)).toBe(pose.camera);
        const project = projectorOf(cam);
        LABELS.forEach((spec, index) => {
          const label = pose.labels[index];
          const point = pose.anchors[spec.at];
          if (label === undefined || !label.visible || point === null) return;
          expect(project(point)).toEqual(label.dot);
          dots += 1;
        });
      }
    }
    expect(dots).toBeGreaterThan(50);
  });

  it('rest on the key frames of the table', () => {
    for (const camera of CAMERA_NAMES) {
      expect(cameraAt(0, camera)).toEqual(CAMERAS[camera][0]);
      CAMERAS[camera].forEach((row, chapter) => {
        cameraAt(chapter, camera).forEach((value, index) => {
          expect(value).toBeCloseTo(row[index] ?? Number.NaN, 12);
        });
      });
    }
  });
});

/** Every text and every number a value holds, wherever it sits. */
function written(value: unknown, into: (string | number)[] = []): (string | number)[] {
  if (typeof value === 'string' || typeof value === 'number') into.push(value);
  else if (typeof value === 'object' && value !== null) {
    for (const part of Object.values(value) as unknown[]) written(part, into);
  }
  return into;
}

/** What in a pose should be a number and is none: in a text, or as a value. */
const unsound = (pose: Pose): (string | number)[] =>
  written(pose).filter((part) =>
    typeof part === 'number' ? !Number.isFinite(part) : /NaN|Infinity|undefined|null/.test(part),
  );

describe('the port, where the design has no say', () => {
  it('keeps progress inside the story, and takes what is not a number as the start', () => {
    expect(poseAt(-3, 'wide')).toEqual(poseAt(0, 'wide'));
    expect(poseAt(9, 'compact')).toEqual(poseAt(LAST_CHAPTER, 'compact'));
    expect(poseAt(Number.POSITIVE_INFINITY, 'wide')).toEqual(poseAt(LAST_CHAPTER, 'wide'));
    expect(poseAt(Number.NaN, 'wide')).toEqual(poseAt(0, 'wide'));
  });

  it('gives the same pose for the same input, and a new one each time', () => {
    const first = poseAt(1.37, 'wide', { floatClock: 2, turn: [0.2, 0.1] });
    const second = poseAt(1.37, 'wide', { floatClock: 2, turn: [0.2, 0.1] });
    expect(second).toEqual(first);
    expect(second.wrappers).not.toBe(first.wrappers);
    expect(second.bolts).not.toBe(first.bolts);
  });

  it('floats by the share it is asked for: none is the still picture, half is half the way', () => {
    const at = 0.1;
    const none = poseAt(at, 'wide');
    const all = poseAt(at, 'wide', { floatClock: 2.4 });
    const half = poseAt(at, 'wide', { floatClock: 2.4, floatStrength: 0.5 });
    expect(poseAt(at, 'wide', { floatClock: 2.4, floatStrength: 0 })).toEqual(none);
    expect(poseAt(at, 'wide', { floatClock: 2.4, floatStrength: 1 })).toEqual(all);
    // the worktop hangs in the air at the opening: its height follows the float in a line
    expect(all.anchors.wt[1]).not.toBe(none.anchors.wt[1]);
    expect(half.anchors.wt[1] - none.anchors.wt[1]).toBeCloseTo(
      (all.anchors.wt[1] - none.anchors.wt[1]) / 2,
      12,
    );
  });

  it('has a pose for every wrapper, bolt, label and guide of the tables', () => {
    const pose = poseAt(0, 'wide');
    expect(sorted(Object.keys(pose.wrappers))).toBe(sorted(WRAPPERS));
    expect(pose.bolts).toHaveLength(BOLT_COUNT);
    expect(pose.labels.map((label) => label.id)).toEqual(LABELS.map((label) => label.id));
    expect(pose.guides).toHaveLength(GUIDE_COUNT);
    expect(sorted(Object.keys(pose.anchors))).toBe(sorted(ANCHORS));
  });

  const NOT_FINITE = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

  it('takes a clock, a strength or a turn that is not a finite number as left out', () => {
    const at = 0.1;
    const none = poseAt(at, 'wide');
    const afloat = poseAt(at, 'wide', { floatClock: 2.4 });
    const turned = poseAt(at, 'wide', { turn: [0.5, -0.25] });
    expect(afloat).not.toEqual(none);
    expect(turned).not.toEqual(none);
    for (const not of NOT_FINITE) {
      // no clock: nothing floats, whatever strength comes with it
      expect(poseAt(at, 'wide', { floatClock: not })).toEqual(none);
      expect(poseAt(at, 'wide', { floatClock: not, floatStrength: 0.5 })).toEqual(none);
      // no strength: all of the float, as designed
      expect(poseAt(at, 'wide', { floatClock: 2.4, floatStrength: not })).toEqual(afloat);
      // half a turn is no turn
      expect(poseAt(at, 'wide', { turn: [not, 0.5] })).toEqual(none);
      expect(poseAt(at, 'wide', { turn: [0.5, not] })).toEqual(none);
      // and what is sound beside it still counts
      expect(poseAt(at, 'wide', { floatClock: not, turn: [0.5, -0.25] })).toEqual(turned);
      expect(poseAt(at, 'wide', { floatClock: 2.4, turn: [not, not] })).toEqual(afloat);
    }
  });

  it('keeps the strength of the float between none and all, and the turn on the stage', () => {
    const at = 0.1;
    const none = poseAt(at, 'wide');
    const afloat = poseAt(at, 'wide', { floatClock: 2.4 });
    expect(poseAt(at, 'wide', { floatClock: 2.4, floatStrength: 7 })).toEqual(afloat);
    expect(poseAt(at, 'wide', { floatClock: 2.4, floatStrength: 1.0001 })).toEqual(afloat);
    expect(poseAt(at, 'wide', { floatClock: 2.4, floatStrength: -7 })).toEqual(none);
    expect(poseAt(at, 'wide', { floatClock: 2.4, floatStrength: -0.0001 })).toEqual(none);
    // the pointer is never further out than an edge of the stage
    const corner = poseAt(at, 'wide', { turn: [1, -1] });
    expect(corner).not.toEqual(none);
    expect(poseAt(at, 'wide', { turn: [5, -5] })).toEqual(corner);
    expect(poseAt(at, 'wide', { turn: [1.0001, -1.0001] })).toEqual(corner);
    expect(poseAt(at, 'wide', { turn: [-3, 9] })).toEqual(poseAt(at, 'wide', { turn: [-1, 1] }));
    // the compact camera never turns
    expect(poseAt(at, 'compact', { turn: [1, -1] })).toEqual(poseAt(at, 'compact'));
  });

  it('takes whatever a script without types passes for a number as left out, and writes no "NaN"', () => {
    // what TypeScript refuses can still arrive: the scene generator is run by Node, untyped
    const junk: readonly unknown[] = [
      ...NOT_FINITE,
      undefined,
      null,
      '',
      'wide',
      '0.5',
      true,
      {},
      [],
      [1],
      [Number.NaN, 1],
      ['a', 'b'],
      [null, null],
      () => 1,
    ];
    const start = { wide: poseAt(0, 'wide'), compact: poseAt(0, 'compact') };
    const end = { wide: poseAt(LAST_CHAPTER, 'wide'), compact: poseAt(LAST_CHAPTER, 'compact') };
    expect(unsound(start.wide)).toEqual([]);
    // the check itself sees what it is there for
    expect(unsound({ ...start.wide, camera: 'rotateY(NaNdeg)', count: Number.NaN })).toEqual([
      Number.NaN,
      'rotateY(NaNdeg)',
    ]);
    let poses = 0;
    for (const camera of CAMERA_NAMES) {
      for (const value of junk) {
        const what = `${camera} ${show(value)} ${typeof value}`;
        // progress that is no number is the start; beyond either end it is that end
        const asProgress = poseAt(value as number, camera);
        const expected = value === Number.POSITIVE_INFINITY ? end[camera] : start[camera];
        expect([what, asProgress]).toEqual([what, expected]);
        for (const p of [0, 0.1, 0.27, 2.2, LAST_CHAPTER]) {
          const unmoved = poseAt(p, camera);
          const afloat = poseAt(p, camera, { floatClock: 2.4 });
          expect([what, p, ...unsound(unmoved), ...unsound(afloat)]).toEqual([what, p]);
          // Each of them counts as left out: the pose is the one without it. (The options are
          // typed as any object here, which is how they arrive from a script without types.)
          const asked: readonly (readonly [options: object, countsAs: Pose])[] = [
            [{ floatClock: value }, unmoved],
            [{ floatClock: 2.4, floatStrength: value }, afloat],
            [{ turn: value }, unmoved],
            [{ floatClock: value, floatStrength: value, turn: value }, unmoved],
          ];
          for (const [options, countsAs] of asked) {
            const pose = poseAt(p, camera, options);
            expect([what, p, pose]).toEqual([what, p, countsAs]);
            poses += 1;
          }
        }
      }
    }
    expect(poses).toBe(2 * junk.length * 5 * 4);
  });
});

// ---------- the design's frame loop: the idle float, the pointer, the flash ----------

/** The designer's page, live and wide, standing at progress p. */
function livePage(p: number): DesignerInstance {
  designer.clock.now = 0;
  const page = designer.make({});
  page.state = { ...page.state, p };
  page.renderVals(); // the design learns here that it is live and wide
  page.wake = 0;
  return page;
}

/** One animation frame every sixtieth of a second, as most screens give them. */
const FRAME = 1000 / 60;

/**
 * The gaps between two animation frames that the loop is tried at, in ms. Screens of 60, 144
 * and 120 frames a second; and gaps around the 30 ms the design waits between two steps, where
 * a step that waits a little shorter or longer falls on another frame: at 30 ms the design
 * steps on every second frame ("more than 30"), at 30.25 ms and at 31 ms on every frame.
 */
const FRAME_GAPS = [FRAME, 1000 / 144, 1000 / 120, 10, 30, 30.25, 31] as const;

describe('the idle float', () => {
  it('goes on for 8 seconds in the design and for 4.5 here (DEVIATIONS, idle-float)', () => {
    const page = livePage(0);
    let lastStep = 0;
    for (let t = FRAME; t < 12000; t += FRAME) {
      const before = page.clock;
      page.tickFn(t);
      if (page.clock !== before) lastStep = t;
    }
    // the design's last step falls just short of its eight seconds
    expect(lastStep).toBeLessThan(8000);
    expect(lastStep).toBeGreaterThan(8000 - 2 * FRAME - AMBIENT_STEP_MS);

    expect(allowed('idle-float')).toBe(true);
    expect(FLOAT_MS).toBe(4500);
    expect(isFloating(0, FLOAT_MS - 1)).toBe(true);
    expect(isFloating(0, FLOAT_MS)).toBe(false);
  });

  it('is started again in the design by every pointer move and every scroll', () => {
    // What the entry idle-float of DEVIATIONS says of the design, shown on the design. What
    // starts the float in the build is the page's to do (its load, and a scroll back to the
    // top): `isFloating` takes the time since then and knows of no pointer and no scroll.
    const page = livePage(0);
    page.root = { scrollTop: 0 };
    const stage = { left: 0, top: 0, width: 1000, height: 600 };
    const target = { getBoundingClientRect: () => stage };
    /** Runs the design's frames from one time to another: when did its float last step? */
    const lastStep = (from: number, to: number): number => {
      let at = 0;
      for (let t = from; t < to; t += FRAME) {
        const before = page.clock;
        page.tickFn(t);
        if (page.clock !== before) at = t;
      }
      return at;
    };
    const justShortOf = (end: number, at: number): boolean =>
      at < end && at > end - 2 * FRAME - AMBIENT_STEP_MS;

    // left alone, it stops after its 8 seconds and stays stopped
    expect(justShortOf(8000, lastStep(FRAME, 9000))).toBe(true);
    expect(lastStep(9000, 10000)).toBe(0);

    // the pointer moves, over the middle of the stage so that the camera has nowhere to turn
    designer.clock.now = 10000;
    page.onMove({ clientX: 500, clientY: 300, currentTarget: target });
    expect([page.tx, page.ty]).toEqual([0, 0]);
    expect(justShortOf(18000, lastStep(10000, 20000))).toBe(true);

    // the page is scrolled, without leaving the opening
    designer.clock.now = 20000;
    page.onScroll();
    expect(page.state.p).toBe(0);
    expect(justShortOf(28000, lastStep(20000, 30000))).toBe(true);
    expect(lastStep(30000, 31000)).toBe(0);

    // here the float has one length from its start, whatever happens meanwhile
    expect(isFloating(0, FLOAT_MS - 1)).toBe(true);
    expect(isFloating(0, FLOAT_MS)).toBe(false);
    expect(isFloating(0, 8000 - 1)).toBe(false);
  });

  it('stops where the design stops it: once the cabinet has begun to close', () => {
    for (const p of [0, 0.2, 0.35, 0.36, 0.37, 1]) {
      const page = livePage(p);
      page.tickFn(100);
      expect([p, page.clock !== 0]).toEqual([p, isFloating(p, 100)]);
    }
    expect(FLOAT_BELOW).toBe(0.36);
  });

  it('takes a step when more than 30 ms have passed, as the design does', () => {
    expect(AMBIENT_STEP_MS).toBe(30);
  });

  it.each(FRAME_GAPS)(
    'steps as the design steps, for as long as both float (a frame every %f ms)',
    (gap) => {
      const page = livePage(0.1);
      let last = 0;
      let clock = 0;
      let steps = 0;
      for (let t = gap; t < FLOAT_MS; t += gap) {
        page.tickFn(t);
        if (isFloating(0.1, t) && t - last > AMBIENT_STEP_MS) {
          last = t;
          clock = t / 1000;
          steps += 1;
        }
        expect([t, clock]).toEqual([t, page.clock]);
      }
      expect(clock).toBeGreaterThan(4);
      // a step on every frame that comes more than 30 ms after the last step
      const framesToAStep = Math.floor(AMBIENT_STEP_MS / gap) + 1;
      expect(Math.abs(steps - FLOAT_MS / (framesToAStep * gap))).toBeLessThan(2);
    },
  );
});

describe("the pointer's turn", () => {
  const stage = { left: 40, top: 72, width: 1400, height: 828 };

  it('reads the pointer as the design does, and never beyond the edges', () => {
    const page = livePage(1);
    const target = { getBoundingClientRect: () => stage };
    const places = [
      [40, 72],
      [740, 486],
      [1440, 900],
      [300, 700],
      [-50, 2000],
      // beyond the right edge and above the top one
      [5000, -5000],
      [1441, 71],
    ] as const;
    for (const [x, y] of places) {
      // the design keeps its reading of the stage for 400 ms: let it read anew each time
      designer.clock.now += 1000;
      page.onMove({ clientX: x, clientY: y, currentTarget: target });
      expect([x, y, ...turnTowards(x, y, stage)]).toEqual([x, y, page.tx, page.ty]);
    }
    expect(turnTowards(40, 72, stage)).toEqual([-1, -1]);
    expect(turnTowards(-50, 2000, stage)).toEqual([-1, 1]);
    expect(turnTowards(5000, -5000, stage)).toEqual([1, -1]);
    expect(turnTowards(1441, 71, stage)).toEqual([1, -1]);
    expect(turnTowards(740, 486, stage)).toEqual([0, 0]);
  });

  it('reads no turn over a stage without a size, and none from a place that is not a number', () => {
    const none: Turn = [0, 0];
    for (const size of [0, -1400, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect([size, turnTowards(300, 700, { ...stage, width: size })]).toEqual([size, none]);
      expect([size, turnTowards(300, 700, { ...stage, height: size })]).toEqual([size, none]);
    }
    // a stage that is not laid out measures 0 by 0, and the pointer can be on its very corner
    expect(turnTowards(0, 0, { left: 0, top: 0, width: 0, height: 0 })).toEqual(none);
    // one part that is no number is the middle; the other part is still read
    expect(turnTowards(Number.NaN, 72, stage)).toEqual([0, -1]);
    expect(turnTowards(1440, Number.NaN, stage)).toEqual([1, 0]);
    expect(turnTowards(1440, 72, { ...stage, left: Number.NaN })).toEqual([0, -1]);
    // further than any edge is the edge
    expect(turnTowards(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, stage)).toEqual([1, -1]);
  });

  it('comes back from a turn that is not a number, and steps on from the middle', () => {
    const lost: Turn = [Number.NaN, Number.NaN];
    const target: Turn = [0.5, -0.5];
    expect(isTurning(lost, target)).toBe(true);
    expect(turnStep(lost, target)).toEqual(turnStep([0, 0], target));
    expect(turnStep([Number.POSITIVE_INFINITY, 0.2], target)).toEqual(turnStep([0, 0.2], target));
    // a target that is not a number is the middle: the camera turns back to it
    expect(turnStep(target, lost)).toEqual(turnStep(target, [0, 0]));
    expect(isTurning(target, lost)).toBe(true);
    expect(isTurning([0, 0], lost)).toBe(false);
    // so a turn once lost is a turn again after one step
    expect(turnStep(lost, target).every((part) => Number.isFinite(part))).toBe(true);
  });

  it.each(FRAME_GAPS)(
    'follows the pointer in the same steps, and comes to rest at the same step (a frame every %f ms)',
    (gap) => {
      // past the opening, so that nothing floats and only the turn keeps the loop going
      const page = livePage(1);
      const target: Turn = [0.9, -0.45];
      page.tx = target[0];
      page.ty = target[1];
      let turn: Turn = [0, 0];
      let last = 0;
      let steps = 0;
      for (let t = gap; t < 4000; t += gap) {
        page.tickFn(t);
        if (isTurning(turn, target) && t - last > AMBIENT_STEP_MS) {
          last = t;
          turn = turnStep(turn, target);
          steps += 1;
        }
        expect([t, ...turn]).toEqual([t, page.px, page.py]);
      }
      // Each step takes the camera 14 % of what is left of the way, and it rests once the
      // two parts together are within 0.004: from 1.35 that is 39 steps, whatever the screen.
      expect(steps).toBe(39);
      expect(isTurning(turn, target)).toBe(false);
      expect(turn[0]).toBeCloseTo(target[0], 2);
    },
  );
});

describe('the flash after a choice', () => {
  it('lasts as long as in the design', () => {
    const page = livePage(5);
    designer.clock.now = 4000;
    page.pick.office?.();
    expect([page.state.seg, page.state.flash]).toEqual(['office', true]);
    expect(page.flashEnd - 4000).toBe(FLASH_MS);
    page.tickFn(4000 + FLASH_MS - 1);
    expect(page.state.flash).toBe(true);
    page.tickFn(4000 + FLASH_MS);
    expect(page.state.flash).toBe(false);
  });
});
