// The cabinet of the home page as numbers: where every part stands at progress p.
//
// This is the behaviour of the approved design, ported from docs/design/landing/logic.js.txt
// (`scene`, and the scene's share of `renderVals`). The numbers, the easing and the order of
// every sum are the designer's, so the values come out the same to the last digit the design
// writes: `pose.reference.spec.ts` runs the designer's file beside this one and compares them.
// A number changes here only together with an entry in that spec's DEVIATIONS. The short names
// inside `sceneAt` are the designer's too, so that the two files can be read side by side.
//
// Pure: no DOM, no window, no clock of its own. Time, the pointer and the visitor's choice come
// in as arguments. Node runs this file as it stands (the scene generator imports it): erasable
// TypeScript only, imports with the `.ts` extension, never `~/`.
//
// What comes in from the page is not trusted to be a number. Progress, the float's strength and
// the pointer's turn are kept inside their range. Progress that is not a number counts as the
// start; a clock, a strength or a turn that is not a finite number counts as left out; over a
// stage without a size the pointer turns nothing. No text of a pose ever holds "NaN".

// ---------- what the scene is made of ----------

/**
 * A table that nothing can change: frozen, with everything in it, once, when this file is
 * loaded. The types say "read only" to TypeScript alone; a script that runs untyped (the scene
 * generator is one) could otherwise move a camera or a label for every pose that follows,
 * without a word. Now such a write changes nothing; in a module, which always runs in strict
 * mode, it also throws where it is made.
 */
function frozen<T>(table: T): T {
  if (typeof table === 'object' && table !== null) {
    for (const part of Object.values(table) as unknown[]) frozen(part);
    Object.freeze(table);
  }
  return table;
}

/** The story runs from p = 0 to p = 5. Whole numbers are the key frames where a chapter rests. */
export const LAST_CHAPTER = 5;

/** A point of the scene in em: x to the right, y up from the floor, z out from the wall. */
export type Point3 = readonly [x: number, y: number, z: number];

/** A place on the screen in em, measured from the scene's anchor: x to the right, y downwards. */
export type Point2 = readonly [x: number, y: number];

/** The two framings: beside the words on a wide screen, in a window above them otherwise. */
export type CameraName = 'wide' | 'compact';

/** Yaw and pitch in degrees, zoom, the point looked at (x, height, z) and the pan, in em. */
export type CameraRow = readonly [
  yaw: number,
  pitch: number,
  zoom: number,
  x: number,
  height: number,
  z: number,
  panX: number,
  panY: number,
];

type CameraTable = readonly [CameraRow, CameraRow, CameraRow, CameraRow, CameraRow, CameraRow];

/**
 * The camera of each chapter's key frame, as the designer fitted it. One row is the build's:
 * the compact camera of the last chapter. The designer's, [24, 34, 0.8, 4.6, 5, 6, -0.37, 1.72],
 * cuts the sheet of counted bolts off at the lower edge of a phone's scene window. This one
 * looks from the same side at the same point, from further away (zoom and pan only), so that
 * the cabinet with the shelf above it, the whole sheet and the pack stand inside a window of
 * 16.25 em by 12.8 em: `scene-def.spec.ts` holds every corner at least 0.3 em inside. It is
 * entered in DEVIATIONS of `pose.reference.spec.ts`.
 */
export const CAMERAS: Readonly<Record<CameraName, CameraTable>> = frozen({
  wide: [
    [31, 17, 0.74, 5, 7, 4.5, -1.18, 0.18],
    [36, 14, 0.94, 6, 4.4, 5, 0.3, -0.43],
    [27, 26, 1.15, 4, 5, 6, 1.0, 0.3],
    [30, 16, 0.96, 5, 6.5, 3.5, -0.84, -0.35],
    [13, 41, 0.67, 4.4, 2.5, 8, -0.45, 2.1],
    [24, 34, 0.68, 4.6, 4.5, 6, -0.65, 0],
  ],
  compact: [
    [31, 17, 0.63, 5, 7, 4.5, -1.1, 0.03],
    [40, 12, 1.25, 8.2, 4.7, 5.6, 0.2, 0.2],
    [27, 28, 1.14, 3, 6.4, 7, 0.53, -0.45],
    [30, 16, 0.79, 5, 7.2, 3.5, -0.8, -1],
    [13, 50, 1.01, 3.4, 0.5, 10.4, -1.43, 1.2],
    [24, 34, 0.56, 4.6, 5, 6, -0.68, -0.1],
  ],
});

/**
 * The px to the em each framing was drawn at. The designer placed the labels in px at these
 * sizes; here they are in em (the px divided by this), so that they scale with the scene.
 */
export const DESIGN_UNIT: Readonly<Record<CameraName, number>> = frozen({ wide: 50, compact: 24 });

/** The scene's CSS perspective, in em. `projectorOf` has to agree with it. */
export const PERSPECTIVE = 48;

/** How far the door stands open at rest, in degrees (`OA` of the design's build.cjs). */
export const DOOR_OPEN = 108;

/** Thickness of the door and of the drawer fronts, in em (`FT` of build.cjs). */
export const FRONT_THICKNESS = 0.26;

/** How many bolts the pack holds, and so how many the scene draws. */
export const BOLT_COUNT = 50;

/** Every wrapper the pose moves, by the design's name. */
export const WRAPPERS = frozen([
  // the cabinet; everything down to `el` hangs in it
  'cab',
  // carcass: left side, right side, bottom, back, divider
  'sl',
  'sr',
  'bt',
  'bk',
  'dv',
  // the door and the pull on it
  'dr',
  'hd',
  // each hinge: the plate on the carcass, the arm, the cup on the door
  'hp1',
  'ha1',
  'hc1',
  'hp2',
  'ha2',
  'hc2',
  // the drawers from the top: box, handle, the slide on the divider
  'd1',
  'g1',
  's1',
  'd2',
  'g2',
  's2',
  'd3',
  'g3',
  's3',
  // the middle stage of the top drawer's slide; the cutlery tray
  'sm',
  'tr',
  // worktop with sink and tap; the supply under it (pipe, elbow, hose)
  'wt',
  'el',
  // on the wall: brackets, shelf, towel rail, and the towel on the rail
  'b1',
  'b2',
  'sh',
  'tl',
  'tw',
  // in front: the counting sheet and the pack of bolts
  'bs',
  'pk',
] as const);

export type WrapperName = (typeof WRAPPERS)[number];

/**
 * The shadows whose opacity the pose sets: of the cabinet, the shelf, each bracket, the towel
 * rail and the pack; and what an open drawer keeps the light from: the door beside the top
 * and the middle drawer (`dt`, `dm`) and the fronts below them (`f2`, `f3`).
 */
export const SHADOWS = frozen([
  'cab',
  'sh',
  'b1',
  'b2',
  'tl',
  'pk',
  'dt',
  'dm',
  'f2',
  'f3',
] as const);

export type ShadowName = (typeof SHADOWS)[number];

/** The fittings that change colour together. */
export const GROUPS = frozen([
  'hinge',
  'slide',
  'handle',
  'pull',
  'tray',
  'plumb',
  'bracket',
  'rail',
  'bolt',
] as const);

export type Group = (typeof GROUPS)[number];

/** `on`: in focus (orange). `hi`: the flash after a choice. `steel`: not in focus. */
export type Tone = 'on' | 'hi' | 'steel';

/** A tone's colours: light for a top, mid for a front, dark for a side. */
export interface ToneColours {
  readonly l: string;
  readonly m: string;
  readonly d: string;
}

export const TONES: Readonly<Record<Tone, ToneColours>> = frozen({
  on: { l: '#ff8f6d', m: '#ff6b42', d: '#d6532e' },
  hi: { l: '#ffd9cc', m: '#ffb199', d: '#ff8f6d' },
  steel: { l: '#dfe9e8', m: '#9fb4b6', d: '#5d7275' },
});

/** A bolt's shank in a tone's colours: the head's band, the shank and the thread. */
export function boltImage({ l, m, d }: ToneColours): string {
  return `linear-gradient(90deg,${d} 0 18%,${m} 18% 82%,${d} 82%),linear-gradient(90deg,${l} 0 34%,${m} 34% 72%,${d} 72%),repeating-linear-gradient(180deg,${m} 0 0.055em,${d} 0.055em 0.1em)`;
}

/**
 * When each group is the one in focus, as stretches of p (from, up to but not including),
 * before the choice of chapter 5 lights them all.
 */
export const FOCUS: Readonly<Record<Group, readonly (readonly [from: number, to: number])[]>> =
  frozen({
    hinge: [[0, 1.42]],
    slide: [[0, 2.3]],
    handle: [[0, 2.3]],
    pull: [
      [0, 0.3],
      [1.86, 2.3],
    ],
    tray: [[0, 2.3]],
    plumb: [[0, 3.3]],
    bracket: [[0, 3.3]],
    rail: [[0, 3.3]],
    bolt: [[0, 9]],
  });

/** The six kinds of fitting, which the store sells as six categories. */
export const KINDS = frozen(['cab', 'kit', 'plu', 'sto', 'bat', 'fas'] as const);

export type Kind = (typeof KINDS)[number];

/** The kind each group of fittings belongs to. */
export const GROUP_KIND: Readonly<Record<Group, Kind>> = frozen({
  hinge: 'cab',
  slide: 'cab',
  handle: 'cab',
  pull: 'cab',
  tray: 'kit',
  plumb: 'plu',
  bracket: 'sto',
  rail: 'bat',
  bolt: 'fas',
});

/** The points of the scene that labels name. */
export const ANCHORS = frozen([
  'hinge',
  'cup',
  'plate',
  'handle0',
  'handle2',
  'slide0',
  'slide2',
  'tray',
  'trayMid',
  'wt',
  'wtHome',
  'elbow',
  'hose',
  'bracket',
  'rail',
  'pack',
  'sheet',
  'bolt0',
] as const);

export type AnchorName = (typeof ANCHORS)[number];

/** Where each named point is. `bolt0` exists only while the opening shows its loose bolts. */
export type Anchors = Readonly<Record<Exclude<AnchorName, 'bolt0'>, Point3>> & {
  readonly bolt0: Point3 | null;
};

/**
 * Where a label's words stand, in px from the point it names, as drawn at `DESIGN_UNIT`. With
 * `'c'` the words are centred over the end of the line; otherwise they stand to the side the
 * line leans to.
 */
export type LabelOffset = readonly [x: number, y: number, centred?: 'c'];

export interface LabelSpec {
  readonly id: string;
  /** The chapter at whose key frame the label shows. */
  readonly chapter: number;
  /** The point it names. */
  readonly at: AnchorName;
  readonly wide: LabelOffset;
  /** Left out: the label is not shown in the compact framing. */
  readonly compact?: LabelOffset;
  /** For the labels of chapter 5: the kind of fitting, which the choice may leave out. */
  readonly kind?: Kind;
}

/** The leader labels. Their words are not here: the markup has them, or the store's API. */
export const LABELS: readonly LabelSpec[] = frozen([
  { id: 'a0', chapter: 0, at: 'hinge', wide: [54, -110, 'c'] },
  { id: 'a1', chapter: 0, at: 'slide0', wide: [-90, 120] },
  { id: 'a2', chapter: 0, at: 'handle0', wide: [-150, 46] },
  { id: 'a3', chapter: 0, at: 'elbow', wide: [110, -14] },
  { id: 'a4', chapter: 0, at: 'bolt0', wide: [70, 44] },
  { id: 'a5', chapter: 0, at: 'bracket', wide: [70, -40] },
  { id: 'b0', chapter: 1, at: 'cup', wide: [-44, 118], compact: [-30, 70] },
  { id: 'b1', chapter: 1, at: 'plate', wide: [-150, -150], compact: [-10, -40, 'c'] },
  { id: 'c0', chapter: 2, at: 'slide2', wide: [-120, 90] },
  { id: 'c1', chapter: 2, at: 'trayMid', wide: [150, -130], compact: [74, -34] },
  { id: 'c2', chapter: 2, at: 'handle2', wide: [80, 110], compact: [56, 22] },
  { id: 'd0', chapter: 3, at: 'elbow', wide: [-70, 190], compact: [-40, 62] },
  { id: 'd1', chapter: 3, at: 'hose', wide: [112, 120] },
  { id: 'd2', chapter: 3, at: 'bracket', wide: [90, -30], compact: [52, -4] },
  { id: 'd3', chapter: 3, at: 'rail', wide: [-56, 52] },
  { id: 'e0', chapter: 4, at: 'pack', wide: [4, -80], compact: [-6, -44, 'c'] },
  { id: 'f0', chapter: 5, at: 'cup', wide: [70, -60], compact: [34, -30], kind: 'cab' },
  { id: 'f1', chapter: 5, at: 'tray', wide: [-130, -50], compact: [-46, -26], kind: 'kit' },
  { id: 'f2', chapter: 5, at: 'elbow', wide: [80, 10], compact: [60, 10], kind: 'plu' },
  { id: 'f3', chapter: 5, at: 'bracket', wide: [80, -40], compact: [44, -8], kind: 'sto' },
  { id: 'f4', chapter: 5, at: 'rail', wide: [-130, -40], compact: [-36, -10], kind: 'bat' },
  { id: 'f5', chapter: 5, at: 'sheet', wide: [-56, 6], compact: [-40, 14], kind: 'fas' },
]);

/** The dashed assembly lines of the opening: from a part to where it will sit. */
export const GUIDE_COUNT = 4;

/**
 * The gap, in px, between the end of a leader and words that stand beside it. Such words are
 * centred on the end by their height; centred words stand on it with their lower edge.
 */
export const CHIP_GAP = 6;

// ---------- what a pose is ----------

/** `inherit`: shown when the wrapper it hangs in is shown. No part is ever faded. */
export type Visibility = 'visible' | 'hidden' | 'inherit';

/** What is written to one element: its `transform` and its `visibility`. */
export interface Part {
  readonly transform: string;
  readonly visibility: Visibility;
}

/** `centre`: over the end of the leader. `left`, `right`: beside it, on that side. */
export type LabelPlace = 'centre' | 'left' | 'right';

/** One label. Lengths are in em and not rounded: round them when they are written. */
export interface LabelPose {
  readonly id: string;
  /** 0 to 1, to three decimals. Labels are the one thing of the scene that fades. */
  readonly opacity: number;
  readonly visible: boolean;
  /** Where the point it names lands on the screen. */
  readonly dot: Point2;
  /** From the dot to the end of the leader, where the words stand. */
  readonly chip: Point2;
  /**
   * The leader's length, and its angle in degrees (clockwise from "to the right"): those of
   * `chip` as it is here, not rounded. The design rounds the two px of its offset to three
   * decimals first, so while the pointer turns the camera its leader can differ from this one
   * in the third decimal (less than 0.002 px and 0.002 degrees). Without a turn they are equal.
   */
  readonly length: number;
  readonly angle: number;
  readonly place: LabelPlace;
  /** True when the choice of chapter 5 leaves this label's kind out. */
  readonly struck: boolean;
}

/** One assembly line of the opening, in em and not rounded. */
export interface GuidePose {
  /** The two ends in the scene: on the part, and where the part will sit. */
  readonly line: readonly [Point3, Point3];
  /** The same two ends on the screen. */
  readonly from: Point2;
  readonly to: Point2;
  readonly length: number;
  readonly angle: number;
  readonly visible: boolean;
}

export interface Pose {
  readonly wrappers: Readonly<Record<WrapperName, Part>>;
  /**
   * The cup each hinge carries while it is on its own, before the door takes it (`hu` in the
   * design). Both elements share this.
   */
  readonly looseCups: Visibility;
  /** The `clip-path` that draws the hose from the elbow up to the sink. */
  readonly hoseClip: string;
  /** The bolts in counting order: five rows of ten. */
  readonly bolts: readonly Part[];
  /** How many bolts have landed on the sheet: the counter's number. */
  readonly count: number;
  readonly shadows: Readonly<Record<ShadowName, number>>;
  /** The one `transform` of the three camera roots: room, objects and front. */
  readonly camera: string;
  readonly tones: Readonly<Record<Group, Tone>>;
  readonly anchors: Anchors;
  /** One for each entry of `LABELS`, in its order. */
  readonly labels: readonly LabelPose[];
  readonly guides: readonly GuidePose[];
}

/** The pointer's eased place over the stage: -1 to 1 across, -1 to 1 down. */
export type Turn = readonly [x: number, y: number];

export interface PoseOptions {
  /**
   * Seconds on the clock of the opening's idle float. Left out, nothing floats: that is the
   * still picture of a key frame, of the stylesheet, and of every mode but the full one.
   *
   * The design is afloat from its first frame (clock 0), and when its float stops it keeps the
   * last clock, so the parts stay where they hang. A page that starts from the still picture,
   * or goes back to it, moves the parts by up to 0.14 em at once unless it eases
   * `floatStrength`.
   *
   * A clock that is not a finite number counts as left out.
   */
  readonly floatClock?: number;
  /**
   * How much of the float is applied, 0 to 1. Left out, or not a finite number: all of it, as
   * designed. A number below 0 counts as 0 and one above 1 as 1.
   */
  readonly floatStrength?: number;
  /**
   * Turns the wide camera towards the pointer. The compact camera never turns. A turn with a
   * part that is not a finite number counts as left out; a part beyond the stage's edge (below
   * -1 or above 1) counts as on it.
   */
  readonly turn?: Turn;
  /** The kinds of fitting that the choice of chapter 5 leaves out. Left out: none. */
  readonly unlit?: readonly Kind[];
  /** True for the moment after a choice is pressed (`FLASH_MS`): the lit fittings flash. */
  readonly flash?: boolean;
}

// ---------- easing ----------

const cl = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const eio = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const soft = (t: number): number => 1 - Math.pow(1 - t, 3.4);
const sm = (t: number): number => {
  const u = cl(t);
  return u * u * (3 - 2 * u);
};

/** To three decimals: how the design writes every length, angle and opacity. */
export const round3 = (x: number): number => Math.round(x * 1000) / 1000;
const r = round3;

// ---------- the camera ----------

/**
 * The camera at progress p: between two key frames it settles first (in the first five
 * eighths of the way), then the parts arrive.
 */
export function cameraAt(progress: number, camera: CameraName): CameraRow {
  const p = within(progress);
  const K = CAMERAS[camera];
  const ci = Math.min(4, Math.floor(p)) as 0 | 1 | 2 | 3 | 4;
  const cf = eio(cl((p - ci) * 1.6));
  const a = K[ci];
  const b = K[(ci + 1) as 1 | 2 | 3 | 4 | 5];
  const mix = (j: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7): number => a[j] + (b[j] - a[j]) * cf;
  return [mix(0), mix(1), mix(2), mix(3), mix(4), mix(5), mix(6), mix(7)];
}

/** The `transform` of a camera root. `yaw` and `pitch` differ from the camera's while it turns. */
export function cameraTransform(cam: CameraRow, yaw = cam[0], pitch = cam[1]): string {
  const zoom = r(cam[2]);
  return `translate3d(${r(cam[6])}em,${r(cam[7])}em,0) scale3d(${zoom},${zoom},${zoom}) rotateX(${r(-pitch)}deg) rotateY(${r(yaw)}deg) translate3d(${r(-cam[3])}em,${r(cam[4])}em,${r(-cam[5])}em)`;
}

/**
 * Where a point of the scene lands on the screen through this camera, in em from the scene's
 * anchor. It repeats what the browser does with `cameraTransform` under `PERSPECTIVE`.
 */
export function projectorOf(
  cam: CameraRow,
  yaw = cam[0],
  pitch = cam[1],
): (point: Point3) => Point2 {
  const ya = (yaw * Math.PI) / 180;
  const pa = (-pitch * Math.PI) / 180;
  const cya = Math.cos(ya);
  const sya = Math.sin(ya);
  const cpa = Math.cos(pa);
  const spa = Math.sin(pa);
  return (q) => {
    const x = q[0] - cam[3];
    const y = -q[1] + cam[4];
    const z = q[2] - cam[5];
    const x1 = x * cya + z * sya;
    const z1 = -x * sya + z * cya;
    const y2 = y * cpa - z1 * spa;
    const z2 = y * spa + z1 * cpa;
    const f = PERSPECTIVE / (PERSPECTIVE - z2 * cam[2]);
    return [(x1 * cam[2] + cam[6]) * f, (y2 * cam[2] + cam[7]) * f];
  };
}

/** A leader from the origin to this point: its length, and its angle in degrees. */
export function leaderOf(to: Point2): { length: number; angle: number } {
  const [x, y] = to;
  return { length: Math.sqrt(x * x + y * y), angle: (Math.atan2(y, x) * 180) / Math.PI };
}

/** Progress kept inside the story. What is not a number counts as the start. */
const within = (p: number): number =>
  typeof p === 'number' && !Number.isNaN(p) ? Math.max(0, Math.min(LAST_CHAPTER, p)) : 0;

/** A place across the stage, kept on it: -1 at one edge, 1 at the other, 0 for what is no place. */
const onStage = (v: number): number => (Number.isNaN(v) ? 0 : Math.max(-1, Math.min(1, v)));

/** The turn that was asked for, kept on the stage. One that is not two finite numbers is none. */
function turnOf(turn: Turn | undefined): Turn | undefined {
  const x = turn?.[0];
  const y = turn?.[1];
  if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) {
    return undefined;
  }
  return [onStage(x), onStage(y)];
}

/** How much of the float was asked for, 0 to 1. Left out or not a finite number: all of it. */
const strengthOf = (strength: number | undefined): number =>
  strength !== undefined && Number.isFinite(strength) ? cl(strength) : 1;

// ---------- every part's place ----------

type Vec3 = [number, number, number];

interface Scene {
  wrappers: Record<WrapperName, Part>;
  looseCups: Visibility;
  hoseClip: string;
  bolts: Part[];
  count: number;
  shadows: Record<ShadowName, number>;
  anchors: Anchors;
  lines: [Vec3, Vec3][];
}

const HY = [2.12, 7.08] as const;
const HINGE_PLATES = ['hp1', 'hp2'] as const;
const HINGE_ARMS = ['ha1', 'ha2'] as const;
const HINGE_CUPS = ['hc1', 'hc2'] as const;
const DY = [6.58, 3.8, 1.02] as const;
const GY = [0.71, 1.28, 1.28] as const;
const SY = [0.48, 0.56, 0.56] as const;
const DZ = [3.6, 4.5, 5.4] as const;
const DWIN = [
  [1.58, 1.84],
  [1.49, 1.75],
  [1.4, 1.66],
] as const;
const DRAWERS = ['d1', 'd2', 'd3'] as const;
const HANDLES = ['g1', 'g2', 'g3'] as const;
const SLIDES = ['s1', 's2', 's3'] as const;
const BRACKETS = ['b1', 'b2'] as const;

/**
 * Every part's place at progress p. `amb` is how strongly the opening floats and `ck` its
 * clock; `cam` is the camera, because parts come from, and leave to, places off the stage that
 * are worked out from it. Nothing is ever faded: a part is solid or hidden.
 */
function sceneAt(p: number, amb: number, ck: number, cam: CameraRow): Scene {
  const wrappers = {} as Record<WrapperName, Part>;
  const OA = DOOR_OPEN;
  const FT = FRONT_THICKNESS;
  const w = (a: number, b: number): number => cl((p - a) / (b - a));
  const bob = (i: number): number => (amb !== 0 ? Math.sin(ck * 0.9 + i * 1.7) * 0.14 * amb : 0);
  const yw = (cam[0] * Math.PI) / 180;
  const pt = (cam[1] * Math.PI) / 180;
  const cy = Math.cos(yw);
  const sy = Math.sin(yw);
  const cp = Math.cos(pt);
  const sp = Math.sin(pt);
  const zm = cam[2];
  // A move of so many em on the screen: to the right, downwards, towards the camera.
  const off = (rx: number, dn: number, tw: number): Vec3 => [
    (rx * cy - dn * sp * sy - tw * cp * sy) / zm,
    (-dn * cp + tw * sp) / zm,
    (rx * sy + dn * sp * cy + tw * cp * cy) / zm,
  ];
  const put = (
    name: WrapperName,
    x: number,
    y: number,
    z: number,
    vis: boolean,
    more = '',
    child = false,
  ): void => {
    wrappers[name] = {
      transform: `translate3d(${r(x)}em,${r(-y)}em,${r(z)}em)${more}`,
      visibility: vis ? (child ? 'inherit' : 'visible') : 'hidden',
    };
  };
  const opening = p < 0.5;
  // the later chapters' parts step off the stage, one after another
  const exit = (i: number): number => eio(w(0.06 + 0.02 * i, 0.24 + 0.02 * i));

  // The carcass closes up and settles on the floor.
  const e0 = 1 - eio(w(0.04, 0.36));
  const g0 = 1 - eio(w(0.04, 0.4));
  const CY = 0.8 * g0;
  const CZ = 1.6 * g0;
  const C = (x: number, y: number, z: number): Vec3 => [x, y + CY, z + CZ];
  put('cab', 0, CY, CZ, true);
  put('sl', -2.0 * e0, bob(1) * e0, 0.1, true, '', true);
  put('sr', 8.7 + 2.0 * e0, bob(2) * e0, 0.1, true, '', true);
  put('bt', 0.3, 1.0 - 0.6 * e0, 0.1, true, '', true);
  put('bk', 0.3, 1.3 + 0.4 * e0, 0.1 - 1.2 * e0, true, '', true);
  put('dv', 4.35, 1.3 + (1.5 + bob(3)) * e0, 0.3, true, '', true);

  // The door stands open beside the carcass, takes its hinges, hangs, swings, and shuts softly.
  const d0 = 1 - eio(w(0.05, 0.34));
  const hang = eio(w(0.72, 0.82));
  const open =
    OA -
    56 * Math.sin(Math.PI * eio(w(0.84, 0.985))) -
    OA * soft(w(1.03, 1.32)) +
    OA * eio(w(2.26, 2.46)) -
    OA * soft(w(3.07, 3.29)) +
    OA * eio(w(4.2, 4.6));
  const ddx = (0.2 + 1.8 * d0) * (1 - hang);
  const ddz = (0.45 + 0.95 * d0) * (1 - hang);
  put('dr', 8.98 + ddx, 1.02 + bob(4) * d0, 5.52 + ddz, true, ` rotateY(${r(open)}deg)`, true);
  put('hd', -3.56, 2.3, FT, open < 66, '', true);
  const taken = p >= 0.82;
  const shut = p > 1 && open < 1;
  const rad = (Math.min(open, 90) * Math.PI) / 180;
  const hinge = (i: 0 | 1): Vec3 => {
    const q = w(0.36 + 0.1 * i, 0.62 + 0.1 * i);
    const f = 1 - eio(q);
    // once the carcass has closed, each hinge waits well clear of it (one above, one out in
    // front), so that its flight to the cabinet side is plain to see
    const far = 1 - d0;
    const hx = 8.7 + (-0.5 + 2.1 * d0 - (i === 1 ? 0.4 : 1.7) * far) * f;
    const hy = HY[i] + ((i === 1 ? 0.5 : -0.3) + bob(16 + i) + (i === 1 ? 2.7 : -0.9) * far) * f;
    const hz = 5.5 + (3.0 - 0.8 * d0 + (i === 1 ? -0.6 : 1.9) * far) * f;
    put(
      HINGE_PLATES[i],
      hx,
      hy,
      hz,
      !shut,
      ` rotateY(${r(34 * f)}deg) rotateZ(${r((i === 1 ? -16 : 14) * f)}deg)`,
      true,
    );
    // the arm draws back into the cabinet as the door closes
    wrappers[HINGE_ARMS[i]] = {
      transform: `translate3d(0,0,${r(p < 0.84 ? 0 : -0.8 * (1 - Math.sin(rad)))}em)`,
      visibility: p < 0.9 || open > 20 ? 'inherit' : 'hidden',
    };
    put(HINGE_CUPS[i], -0.62, HY[i] - 1.02, 0, taken, '', true);
    return [hx, hy, hz];
  };
  hinge(0);
  const upper = hinge(1);
  const orad = (open * Math.PI) / 180;

  // Drawers ride in on their slides; the top one stays out for the tray.
  const pullTop = 2.9 * ((p > 1.2 ? 1 : 0) - eio(w(2.04, 2.26))) + 1.6 * eio(w(4.3, 4.7));
  const pullMid = 1.1 * ((p > 1.2 ? 1 : 0) - eio(w(2.04, 2.26)));
  const PULL = [pullTop, pullMid, 0] as const;
  const drawer = (i: 0 | 1 | 2): { at: Vec3; grip: Vec3; home: number } => {
    let x = 0.02;
    let y: number = DY[i];
    let z = 5.52;
    let vis: boolean;
    let home = 0;
    if (opening) {
      const o = exit(1 + i);
      const X = off(1.5, 16, 2);
      x += -0.3 + X[0] * o;
      y += bob(5 + i) + X[1] * o;
      z += DZ[i] + X[2] * o;
      vis = o < 1;
    } else {
      const q = w(DWIN[i][0], DWIN[i][1]);
      const fa = 1 - eio(cl(q / 0.62)); // from off the stage to a place straight in front
      const fb = 1 - eio(cl((q - 0.3) / 0.7)); // then straight in, on the slide
      const N = off(2, 13, 1);
      x += N[0] * fa;
      y += N[1] * fa;
      z += PULL[i] + 5.2 * fb + N[2] * fa;
      vis = q > 0;
      home = 1 - fb;
      if (i === 0) {
        put(
          'sm',
          0.29 + N[0] * fa,
          DY[0] + 0.38 + N[1] * fa,
          0.75 + pullTop * 0.5 + 5.2 * fb + N[2] * fa,
          vis && pullTop > 0.05,
          '',
          true,
        );
      }
    }
    put(DRAWERS[i], x, y, z, vis, '', true);
    // the handle on its front
    let gx = 1.28;
    let gy: number = GY[i];
    let gz = FT;
    let gv = true;
    let gr = '';
    if (opening) gz += 1.4;
    else {
      const q = w(1.7 + 0.06 * (2 - i), 1.9 + 0.06 * (2 - i));
      const f = 1 - eio(q);
      const N = off(13, -1.5, 1.5);
      gx += N[0] * f;
      gy += N[1] * f;
      gz += N[2] * f;
      gr = ` rotateZ(${r(-40 * f)}deg)`;
      gv = q > 0;
    }
    put(HANDLES[i], gx, gy, gz, gv, gr, true);
    // the slide's cabinet member drops in from above, onto the divider
    const sq = w(1.12 + 0.07 * i, 1.36 + 0.07 * i);
    const sf = 1 - eio(sq);
    const SN = off(0.5, -14, 0);
    put(
      SLIDES[i],
      4.19 + SN[0] * sf,
      DY[i] + SY[i] + SN[1] * sf,
      0.6 + SN[2] * sf,
      !opening && sq > 0,
      '',
      true,
    );
    return { at: [x, y, z], grip: [gx, gy, gz], home };
  };
  const top = drawer(0);
  const mid = drawer(1);
  const low = drawer(2);
  if (opening) put('sm', 0, 0, 0, false, '', true);
  const handle = C(
    low.at[0] + low.grip[0] + 0.95,
    low.at[1] + low.grip[1] + 0.09,
    low.at[2] + low.grip[2] + 0.5,
  );

  // The cutlery tray drops into the open top drawer.
  {
    let x = 0.66;
    let y = 0.38;
    let z = -4.3;
    let vis = true;
    if (opening) y += 1.2;
    else {
      const q = w(1.86, 1.99);
      const f = 1 - soft(q);
      const N = off(0, -13, 0);
      x += N[0] * f;
      y += N[1] * f;
      z += N[2] * f;
      vis = q > 0;
    }
    put('tr', x, y, z, vis, '', true);
  }

  // Worktop with sink and tap, then the supply under it.
  let worktop: Vec3;
  {
    let x = -0.2;
    let y = 8.2;
    let z = 0;
    let vis: boolean;
    if (opening) {
      const o = exit(3);
      const X = off(0, -17, 0);
      x += X[0] * o;
      y += 2.0 + bob(9) + X[1] * o;
      z += X[2] * o;
      vis = o < 1;
    } else {
      const q = w(2.06, 2.42);
      const f = 1 - eio(q);
      const N = off(0, -16, 0);
      x += N[0] * f;
      y += N[1] * f;
      z += N[2] * f;
      vis = q > 0;
    }
    put('wt', x, y, z, vis, '', true);
    worktop = C(x, y, z + 5.9);
  }
  let elbow: Vec3;
  let hose: Vec3;
  {
    let x: number;
    let y: number;
    let z: number;
    let vis: boolean;
    if (opening) {
      const o = exit(2);
      const X = off(2, 16, 3);
      x = -0.5 + X[0] * o;
      y = 0.7 + bob(10) + X[1] * o;
      z = 2.8 + X[2] * o;
      vis = o < 1;
    } else {
      const q = w(2.34, 2.72);
      const fa = 1 - eio(cl(q / 0.62));
      const fb = 1 - eio(cl((q - 0.3) / 0.7));
      const N = off(5, 12, 1);
      x = N[0] * fa;
      y = N[1] * fa;
      z = 4.6 * fb + N[2] * fa;
      vis = q > 0 && !(p > 3.3 && p < 4.2); // nothing to see while the door is shut
    }
    put('el', x, y, z, vis, '', true);
    elbow = C(x + 7.25, y + 3.4, z + 3.9);
    hose = C(x + 8.15, y + 6.2, z + 3.6);
  }
  const hoseClip = `inset(${r(opening ? 0 : 100 * (1 - eio(w(2.76, 2.93))))}% 0 0 0)`;

  // On the wall: brackets, the shelf on them, the towel rail.
  const bracket = (i: 0 | 1): Vec3 => {
    let x = i === 1 ? 7.3 : 2.5;
    let y = 10.6;
    let z = 0;
    let vis: boolean;
    if (opening) {
      const o = exit(1);
      const X = off(0, -13, 0);
      x += X[0] * o;
      y += 2.1 + bob(11 + i) + X[1] * o;
      z += 0.8 + X[2] * o;
      vis = o < 1;
    } else {
      const q = w(2.26 + 0.07 * i, 2.54 + 0.07 * i);
      const f = 1 - eio(q);
      const N = off(0, -13, 0);
      x += N[0] * f;
      y += N[1] * f;
      z += N[2] * f;
      vis = q > 0;
    }
    put(BRACKETS[i], x, y, z, vis);
    return [x, y, z];
  };
  bracket(0);
  const right = bracket(1);
  {
    let x = 1.6;
    let y = 12.6;
    let z = 0;
    let vis: boolean;
    if (opening) {
      const o = exit(0);
      const X = off(0, -13, 0);
      x += X[0] * o;
      y += 2.9 + bob(13) + X[1] * o;
      z += 0.8 + X[2] * o;
      vis = o < 1;
    } else {
      const q = w(2.56, 2.82);
      const f = 1 - eio(q);
      const N = off(0, -12, 0);
      x += N[0] * f;
      y += N[1] * f;
      z += N[2] * f;
      vis = q > 0;
    }
    put('sh', x, y, z, vis);
  }
  let rail: Vec3;
  {
    let x = 0.6;
    let y = 10.2;
    let z = 0;
    let vis: boolean;
    if (opening) {
      const o = exit(2);
      const X = off(0, -13, 0);
      x += X[0] * o;
      y += 1.7 + bob(14) + X[1] * o;
      z += 0.5 + X[2] * o;
      vis = o < 1;
    } else {
      const q = w(2.6, 2.86);
      const f = 1 - eio(q);
      const N = off(16, 0, 0.5);
      x += N[0] * f;
      y += N[1] * f;
      z += N[2] * f;
      vis = q > 0;
    }
    put('tl', x, y, z, vis);
    const drop = r(opening ? 1 : Math.max(0.001, eio(w(2.86, 2.98))));
    put('tw', 0, 0.22, 0, true, ` scale3d(1,${drop},1)`, true);
    rail = [x + 0.45, y + 0.1, z + 0.4];
  }

  // One pack of fifty: the sheet slides in, the pack arrives and tips, and the bolts land in
  // five rows of ten.
  put('bs', 0, 0, 9 * (1 - eio(w(3.04, 3.3))), p > 3.04);
  const PX = 9.8;
  const PZ = 12.4;
  let tip = 0;
  const kx = off(1, 15, 1);
  const ko = opening ? exit(0) : 0;
  if (opening) {
    put(
      'pk',
      9.4 + kx[0] * ko,
      0.2 + bob(15) + kx[1] * ko,
      11.6 + kx[2] * ko,
      ko < 1,
      ' rotateZ(-14deg)',
    );
  } else {
    const q = w(3.1, 3.3);
    const f = 1 - eio(q);
    const N = off(3, 12, 0);
    tip = eio(w(3.28, 3.4)) - eio(w(3.9, 3.99));
    put(
      'pk',
      PX + N[0] * f + 0.9 * tip,
      0.03 + N[1] * f + 2.2 * tip,
      PZ + N[2] * f,
      q > 0,
      ` rotateZ(${r(-118 * tip)}deg)`,
    );
  }
  const mx = PX - 0.9;
  const my = 2.4;
  const mz = PZ + 0.5;
  let count = 0;
  let bolt0: Vec3 | null = null;
  const bolts: Part[] = [];
  for (let i = 0; i < BOLT_COUNT; i++) {
    const row = Math.floor(i / 10);
    const col = i % 10;
    const bx = -1.2 + 0.9 * col + (col >= 5 ? 0.3 : 0);
    const bz = 7.5 + 1.45 * row;
    let t: string;
    let vis: Visibility = 'visible';
    if (opening) {
      if (i >= 5 || ko >= 1) vis = 'hidden';
      const x = 8.6 - 0.72 * i + kx[0] * ko;
      const y = 0.3 + (i % 2) * 0.3 + bob(20 + i) + kx[1] * ko;
      const z = 12.4 - 0.4 * (i % 2) + kx[2] * ko;
      t = `translate3d(${r(x)}em,${r(-y)}em,${r(z)}em) rotateZ(${i % 2 === 1 ? 9 : -7}deg)`;
      if (i === 2) bolt0 = [x, y + 0.5, z];
    } else {
      const t0 = 3.36 + 0.5 * (i / 49);
      const q = w(t0, t0 + 0.05);
      if (q <= 0) vis = 'hidden';
      if (q >= 0.85) count++;
      const e = 1 - (1 - q) * (1 - q);
      const arc = 4 * q * (1 - q) * 1.2;
      t =
        `translate3d(${r(mx + (bx - mx) * e)}em,${r(-(my + (0.04 - my) * e + arc))}em,${r(mz + (bz - mz) * e)}em)` +
        (q < 1
          ? ` rotateX(${r(-160 * (1 - e))}deg) rotateZ(${r((1 - e) * (90 + ((i * 47) % 150)))}deg)`
          : '');
    }
    bolts.push({ transform: t, visibility: vis });
  }

  return {
    wrappers,
    looseCups: taken ? 'hidden' : 'inherit',
    hoseClip,
    bolts,
    count,
    shadows: {
      cab: r(1 - g0),
      sh: opening ? 0 : r(eio(w(2.74, 2.84))),
      b1: opening ? 0 : r(eio(w(2.48, 2.56))),
      b2: opening ? 0 : r(eio(w(2.55, 2.63))),
      tl: opening ? 0 : r(eio(w(2.78, 2.88))),
      pk: opening ? 0 : r(w(3.26, 3.3) * (1 - 0.7 * tip)),
      // an open drawer keeps the light from the door beside it and from the front below it
      dt: r(cl(pullTop / 2.9) * top.home * (1 - cl(open / 25))),
      dm: r(cl(pullMid / 1.1) * mid.home * (1 - cl(open / 25))),
      f2: r(cl((pullTop - pullMid) / 1.6) * top.home * mid.home),
      f3: r(cl(pullMid / 1.1) * mid.home * low.home),
    },
    anchors: {
      hinge: C(upper[0] - 0.1, upper[1], upper[2] + 0.2),
      // on the door, wherever it stands
      cup: C(8.98 + ddx - 0.62 * Math.cos(orad), 7.08, 5.52 + ddz + 0.62 * Math.sin(orad)),
      plate: C(8.7, 7.44, 4.5),
      handle0: handle,
      handle2: handle,
      slide0: C(mid.at[0] + 0.3, mid.at[1] + 0.83, mid.at[2] - 2.2),
      slide2: C(0.32, DY[0] + 0.75, 5.52 + pullTop - 1.3),
      // labels name the tray where it rests, not where it flies
      tray: C(top.at[0] + 2.26, top.at[1] + 0.82, top.at[2] - 1.1),
      trayMid: C(top.at[0] + 2.235, top.at[1] + 0.82, top.at[2] - 2.8),
      wt: worktop,
      wtHome: C(-0.2, 8.2, 5.9),
      elbow,
      hose,
      bracket: [right[0] + 0.15, right[1] + 1.0, right[2] + 1.3],
      rail,
      pack: [PX + 0.7, 1.7, PZ + 0.5],
      sheet: [-1.2, 0.9, 13.3], // the first bolt of the last row
      bolt0,
    },
    // the dashed assembly lines of the opening: from a part to where it will sit
    lines: [
      [C(-2.0 * e0, 8.2, 5.5), C(0, 8.2, 5.5)],
      [C(9 + 2.0 * e0, 8.2, 5.5), C(9, 8.2, 5.5)],
      [C(4.5, 8.2 + 1.5 * e0, 5.5), C(4.5, 8.2, 5.5)],
      [C(8.98 + ddx, 8.18, 5.52 + ddz), C(8.98, 8.18, 5.52)],
    ],
  };
}

// ---------- the pose ----------

/** A guide not longer than this is not drawn, in px as its framing was drawn (`DESIGN_UNIT`). */
const GUIDE_MIN = 6;

const ORIGIN: Point2 = Object.freeze([0, 0] as const);

/**
 * Everything the scene shows at progress `p` (0 to 5, fractions included) through one of the
 * two cameras. Without options it is the still picture: the one the stylesheet holds for
 * p = 0 and the one a key frame shows.
 */
export function poseAt(progress: number, camera: CameraName, options: PoseOptions = {}): Pose {
  const p = within(progress);
  const wide = camera === 'wide';
  const cam = cameraAt(p, camera);
  const turn = wide ? turnOf(options.turn) : undefined;
  const yaw = cam[0] + (turn ? turn[0] * 3.5 : 0);
  const pitch = cam[1] - (turn ? turn[1] * 2 : 0);

  // the float fades out as the cabinet starts to close
  const clock = options.floatClock;
  const afloat = clock !== undefined && Number.isFinite(clock);
  const amb = afloat ? strengthOf(options.floatStrength) * (1 - cl(p / 0.3)) : 0;
  const scene = sceneAt(p, amb, afloat ? clock : 0, cam);

  // Colours of the fittings: the choice lights them from the moment its buttons could be
  // pressed in the design, which is when the sixth text was more than six tenths there.
  const unlit = options.unlit ?? [];
  const lit = cl((p - 5 + 0.84) / 0.09) > 0.6;
  const tones = {} as Record<Group, Tone>;
  for (const group of GROUPS) {
    let tone: Tone = 'steel';
    if (lit) tone = unlit.includes(GROUP_KIND[group]) ? 'steel' : options.flash ? 'hi' : 'on';
    else if (FOCUS[group].some((f) => p >= f[0] && p < f[1])) tone = 'on';
    tones[group] = tone;
  }

  // Where a point of the scene lands on the screen: for the leader labels and the guides.
  // While the pointer turns the camera, a label's dot follows its part and its words stay
  // where they stand without the turn.
  const project = projectorOf(cam, yaw, pitch);
  const still = turn ? projectorOf(cam) : project;
  const unit = DESIGN_UNIT[camera];
  const labels = LABELS.map((d): LabelPose => {
    const k = d.chapter;
    let o: number;
    if (k === 0) o = 1 - sm((p - 0.04) / 0.12);
    else if (k === LAST_CHAPTER) o = sm((p - 4.5) / 0.1);
    // once the chapter's parts have landed, and gone before the next ones move
    else o = sm((p - k + 0.1) / 0.08) * (1 - sm((p - k - 0.012) / 0.05));
    const e = wide ? d.wide : d.compact;
    if (e === undefined) o = 0;
    const point = o > 0.01 ? scene.anchors[d.at] : null;
    const dot = point ? project(point) : ORIGIN;
    const rest = point && turn ? still(point) : dot;
    const chip: Point2 = e
      ? [e[0] / unit + (rest[0] - dot[0]), e[1] / unit + (rest[1] - dot[1])]
      : ORIGIN;
    return {
      id: d.id,
      opacity: r(o),
      visible: o > 0.01,
      dot,
      chip,
      ...leaderOf(chip),
      place: e?.[2] === 'c' ? 'centre' : e && e[0] < 0 ? 'left' : 'right',
      struck: d.kind !== undefined && unlit.includes(d.kind),
    };
  });
  const guides = scene.lines.map((line): GuidePose => {
    const from = project(line[0]);
    const to = project(line[1]);
    const leader = leaderOf([to[0] - from[0], to[1] - from[1]]);
    // Whether a guide is drawn is decided on the design's own sum: both ends in px first, then
    // the difference. The length in em, compared with 6 px in em, is the same number but for
    // its last binary digits, and those decide at the one p where a guide is exactly 6 px long
    // (it went one step of p earlier than in the design: wide, guide 1, p = 0.26938...).
    const dx = to[0] * unit - from[0] * unit;
    const dy = to[1] * unit - from[1] * unit;
    const drawn = Math.sqrt(dx * dx + dy * dy);
    return { line, from, to, ...leader, visible: wide && drawn > GUIDE_MIN && p < 0.4 };
  });

  return {
    wrappers: scene.wrappers,
    looseCups: scene.looseCups,
    hoseClip: scene.hoseClip,
    bolts: scene.bolts,
    count: scene.count,
    shadows: scene.shadows,
    camera: cameraTransform(cam, yaw, pitch),
    tones,
    anchors: scene.anchors,
    labels,
    guides,
  };
}

// ---------- the idle float and the pointer's turn ----------
//
// The design's frame loop in pure pieces. The loop itself, which holds the clock and the
// pointer's place, belongs to the page.

/** The opening floats only while progress is below this. */
export const FLOAT_BELOW = 0.36;

/**
 * How long the opening floats once its float has been started, in ms.
 *
 * Two things differ from the design here, and both are the plan's (sections 0, D and L). The
 * design floats for 8000 ms; motion that starts by itself and lasts more than five seconds
 * needs a control to stop it (WCAG 2.2.2), so this stays under five. And the design starts
 * its float again with every scroll and every pointer move; the build starts it when the page
 * has loaded and when the visitor has scrolled back to the top, and with nothing else.
 */
export const FLOAT_MS = 4500;

/** The float and the turn take a step only when more than this many ms have passed. */
export const AMBIENT_STEP_MS = 30;

/** How long the lit fittings flash after a choice is pressed, in ms. */
export const FLASH_MS = 260;

/**
 * True while the opening goes on floating. `sinceStart`: ms since the float was last started
 * (by the page's load, or by a scroll back to the top; see `FLOAT_MS`).
 */
export function isFloating(p: number, sinceStart: number): boolean {
  return p < FLOAT_BELOW && sinceStart < FLOAT_MS;
}

/** A length the pointer's place can be measured against: a number above 0. */
const hasSize = (length: number): boolean => Number.isFinite(length) && length > 0;

/**
 * The pointer's place over the stage as a turn: -1 at its left and top edge, 1 at the others,
 * and never beyond. Over a stage without a size (one that is not laid out, or not shown) the
 * pointer has no place: the answer is the middle, no turn. So is a place that is not a number.
 */
export function turnTowards(
  x: number,
  y: number,
  stage: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  },
): Turn {
  if (!hasSize(stage.width) || !hasSize(stage.height)) return [0, 0];
  return [
    onStage(((x - stage.left) / stage.width - 0.5) * 2),
    onStage(((y - stage.top) / stage.height - 0.5) * 2),
  ];
}

/** A turn as two numbers: a part that is not one counts as the middle. */
const settled = (turn: Turn): Turn => [
  Number.isFinite(turn[0]) ? turn[0] : 0,
  Number.isFinite(turn[1]) ? turn[1] : 0,
];

/** True while the camera has not caught up with the pointer. */
export function isTurning(turn: Turn, target: Turn): boolean {
  const [x, y] = settled(turn);
  const [toX, toY] = settled(target);
  return Math.abs(toX - x) + Math.abs(toY - y) > 0.004;
}

/** One step of the camera towards the pointer. */
export function turnStep(turn: Turn, target: Turn): Turn {
  const [x, y] = settled(turn);
  const [toX, toY] = settled(target);
  return [x + (toX - x) * 0.14, y + (toY - y) * 0.14];
}
