// The designer's own logic, loaded for the specs of this folder.
//
// docs/design/landing/logic.js.txt is the behaviour the owner approved: a class the design's
// canvas ran. Here it runs in a context of its own (node:vm), with the stand-in base class of
// the design's support.js, and what it answers is read into plain, checked values. The specs
// compare the port with it. Page code never imports this file: it reads the disk.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createContext, Script } from 'node:vm';

/** The folder of the approved design's sources, in this repository. */
export const DESIGN_DIR = resolve(import.meta.dirname, '../../../../../../docs/design/landing');

/** The token logic.js leaves for build.cjs to fill in: how far the door stands open. */
const DOOR_TOKEN = '__OA__';

/** The choices of chapter 5, as the designer's state names them. */
export const SEGMENTS = ['all', 'home', 'office', 'project'] as const;
export type Segment = (typeof SEGMENTS)[number];

/** What the designer's instance holds and answers, as far as the specs use it. */
export interface DesignerInstance {
  props: Record<string, unknown>;
  state: { p: number; seg: string; flash: boolean; reduced: boolean; tick: number };
  live: boolean;
  wide: boolean;
  H: number;
  pNow: number | null | undefined;
  clock: number;
  px: number;
  py: number;
  tx: number;
  ty: number;
  wake: number;
  last: number;
  flashEnd: number;
  goal: number | null;
  goalY: number;
  goalAt: number;
  root: unknown;
  CAM_WIDE: number[][];
  CAM_COMPACT: number[][];
  LABELS: unknown;
  renderVals(): unknown;
  scene(p: number, amb: number, cam: number[]): unknown;
  pOf(y: number): number;
  curOf(p: number): number;
  restY(k: number): number;
  from(): number;
  toChapter(k: number): void;
  onScroll(): void;
  onMove(event: { clientX: number; clientY: number; currentTarget: unknown }): void;
  tickFn(t: number): void;
  go: { back(): void; next(): void };
  pick: Record<string, () => void>;
}

const MEMBERS: Readonly<Record<string, string>> = {
  state: 'object',
  CAM_WIDE: 'object',
  CAM_COMPACT: 'object',
  LAY_WIDE: 'object',
  LAY_COMPACT: 'object',
  LABELS: 'object',
  FOCUS: 'object',
  KIND: 'object',
  OFF: 'object',
  TONES: 'object',
  BOLT: 'object',
  go: 'object',
  pick: 'object',
  renderVals: 'function',
  scene: 'function',
  pOf: 'function',
  curOf: 'function',
  restY: 'function',
  from: 'function',
  toChapter: 'function',
  onScroll: 'function',
  onMove: 'function',
  tickFn: 'function',
};

/** The designer's tables, as plain data. */
export interface DesignerTables {
  cameras: { wide: number[][]; compact: number[][] };
  units: { wide: number; compact: number };
  labels: { id: string; k: number; at: string; d: unknown[]; dc?: unknown[]; kind?: string }[];
  focus: Record<string, number[][]>;
  kind: Record<string, string>;
  off: Record<Segment, Record<string, number>>;
  tones: Record<string, { l: string; m: string; d: string }>;
  bolt: Record<string, string>;
  scroll: { R0: number; FL: number; RS: number; CH: number };
}

export interface FrameInput {
  p: number;
  compact: boolean;
  /** Left out: a still frame (the design's `at`). Given: the live page with clock and pointer. */
  live?: { clock: number; px: number; py: number };
  seg?: Segment;
  flash?: boolean;
  reduced?: boolean;
}

export interface DesignerPart {
  t?: string;
  vis: string;
  clip?: string;
}

export interface DesignerLabel {
  t: string;
  o: number;
  vis: string;
  len: number;
  rot: string;
  at: string;
  txt: string;
  deco: string;
  fg: string;
  dot: string;
}

/** One answer of the designer's `renderVals`, with what its `scene` worked out on the way. */
export interface DesignerFrame {
  /** Every name `renderVals` answered with, and every name `scene` did. */
  keys: string[];
  sceneKeys: string[];
  unit: number;
  cam: string;
  v: Record<string, DesignerPart>;
  bolts: { t: string; vis: string }[];
  boltImg: string;
  c: Record<string, { l: string; m: string; d: string }>;
  sd: Record<string, number>;
  count: number;
  lb: Record<string, DesignerLabel>;
  lk: Record<string, boolean>;
  gl: Record<string, { t: string; len: number; vis: string }>;
  /** The points the labels name, and the two ends of each assembly line. */
  A: Record<string, number[]>;
  lines: number[][][];
}

export interface Designer {
  /** The door's angle that build.cjs writes in place of the token. */
  doorOpen: number;
  /** The clock the designer's code reads (`performance.now`), in ms. Set it to move time. */
  clock: { now: number };
  tables: DesignerTables;
  /** A fresh instance, for the specs that drive its handlers. */
  make(props: Record<string, unknown>): DesignerInstance;
  /** What the design shows for this input. */
  frame(input: FrameInput): DesignerFrame;
  /**
   * Puts a camera row of the build's into the designer's table, for a row that is a listed
   * deviation: everything else is then compared under the same camera.
   */
  setCamera(camera: 'wide' | 'compact', chapter: number, row: readonly number[]): void;
  /** The same for a label the design does not draw in its compact framing: where it stands. */
  setCompactLabel(id: string, offset: readonly unknown[]): void;
}

function fail(what: string): never {
  throw new Error(`The designer's logic (docs/design/landing/logic.js.txt): ${what}`);
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) fail(`${what} is not an object`);
  return value as Record<string, unknown>;
}

function text(value: unknown, what: string): string {
  if (typeof value !== 'string') fail(`${what} is not text`);
  return value;
}

function figure(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${what} is not a number`);
  return value;
}

function list(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) fail(`${what} is not a list`);
  return Array.from(value as unknown[]);
}

function mapOf<T>(
  value: unknown,
  what: string,
  read: (entry: unknown, what: string) => T,
): Record<string, T> {
  const source = record(value, what);
  const names = Object.keys(source);
  if (names.length === 0) fail(`${what} is empty`);
  return Object.fromEntries(names.map((name) => [name, read(source[name], `${what}.${name}`)]));
}

/**
 * Fails when the design answers with something the specs would not look at: a new property is
 * a new behaviour, and it must not pass uncompared.
 */
function only(source: Record<string, unknown>, known: readonly string[], what: string): void {
  const strangers = Object.keys(source).filter((name) => !known.includes(name));
  if (strangers.length > 0) fail(`${what} also holds ${strangers.join(', ')}`);
}

const numbers = (value: unknown, what: string): number[] =>
  list(value, what).map((entry, index) => figure(entry, `${what}[${String(index)}]`));

function part(value: unknown, what: string): DesignerPart {
  const source = record(value, what);
  only(source, ['t', 'vis', 'clip'], what);
  const read: DesignerPart = { vis: text(source.vis, `${what}.vis`) };
  if (source.t !== undefined) read.t = text(source.t, `${what}.t`);
  if (source.clip !== undefined) read.clip = text(source.clip, `${what}.clip`);
  return read;
}

function label(value: unknown, what: string): DesignerLabel {
  const source = record(value, what);
  only(source, ['t', 'o', 'vis', 'len', 'rot', 'at', 'txt', 'deco', 'fg', 'dot'], what);
  return {
    t: text(source.t, `${what}.t`),
    o: figure(source.o, `${what}.o`),
    vis: text(source.vis, `${what}.vis`),
    len: figure(source.len, `${what}.len`),
    rot: text(source.rot, `${what}.rot`),
    at: text(source.at, `${what}.at`),
    txt: text(source.txt, `${what}.txt`),
    deco: text(source.deco, `${what}.deco`),
    fg: text(source.fg, `${what}.fg`),
    dot: text(source.dot, `${what}.dot`),
  };
}

function tone(value: unknown, what: string): { l: string; m: string; d: string } {
  const source = record(value, what);
  only(source, ['l', 'm', 'd'], what);
  return {
    l: text(source.l, `${what}.l`),
    m: text(source.m, `${what}.m`),
    d: text(source.d, `${what}.d`),
  };
}

/** A copy made of this realm's own plain objects and lists, for tables of numbers and text. */
function plain(value: unknown, what: string): unknown {
  const written = JSON.stringify(value);
  if (written === undefined) fail(`${what} is missing`);
  return JSON.parse(written);
}

/**
 * Loads the designer's class. Throws, and so fails the spec that asked, when a file is
 * missing, is not the class the design ran, or no longer leaves the door's angle to build.cjs.
 * The folder is an argument only so that a spec can show those failures.
 */
export function loadDesigner(directory: string = DESIGN_DIR): Designer {
  const source = readFileSync(join(directory, 'logic.js.txt'), 'utf8');
  const builder = readFileSync(join(directory, 'build.cjs.txt'), 'utf8');

  // build.cjs: const OA = 108;  ...  .replace('/*LOGIC*/', () => logic.trim().replace(/__OA__/g, String(OA)))
  const stated = /^const OA = (\d+(?:\.\d+)?);/m.exec(builder);
  if (stated?.[1] === undefined) fail('build.cjs.txt no longer states the door angle OA');
  const doorOpen = Number(stated[1]);
  if (!source.includes(DOOR_TOKEN)) fail(`the token ${DOOR_TOKEN} is gone`);
  const logic = source.replaceAll(DOOR_TOKEN, String(doorOpen));

  // The base class is the one of the design's support.js, without its page.
  const program = `(function () {
    class DCLogic {
      constructor(props) { this.props = props || {}; this.state = {}; }
      setState(update) {
        const next = typeof update === 'function' ? update(this.state, this.props) : update;
        if (next) this.state = Object.assign({}, this.state, next);
      }
    }
    ${logic}
    ;return Component;
  })()`;
  const clock = { now: 0 };
  const context = createContext({ performance: { now: () => clock.now } });
  const made: unknown = new Script(program, { filename: 'logic.js.txt' }).runInContext(context);
  if (typeof made !== 'function') fail('it did not give a class');
  const Component = made as new (props: Record<string, unknown>) => unknown;

  const make = (props: Record<string, unknown>): DesignerInstance => {
    const instance = record(new Component(props), 'the instance');
    for (const [name, kind] of Object.entries(MEMBERS)) {
      if (typeof instance[name] !== kind || instance[name] === null) {
        fail(`it has no ${name} (${kind})`);
      }
    }
    return instance as unknown as DesignerInstance;
  };

  // One instance for each layout. `scene` is watched, so that what it works out on the way
  // (the points and lines that `renderVals` turns into labels) can be compared as well.
  const watched = (compact: boolean): { instance: DesignerInstance; last: () => unknown } => {
    const instance = make({ compact });
    const scene = instance.scene.bind(instance);
    let last: unknown;
    instance.scene = (p, amb, cam) => {
      last = scene(p, amb, cam);
      return last;
    };
    return { instance, last: () => last };
  };
  const layouts = { wide: watched(false), compact: watched(true) };

  const first = record(layouts.wide.instance, 'the instance');
  const lay = (name: string): number => figure(record(first[name], name).unit, `${name}.unit`);
  const tables = {
    cameras: {
      wide: plain(first.CAM_WIDE, 'CAM_WIDE'),
      compact: plain(first.CAM_COMPACT, 'CAM_COMPACT'),
    },
    units: { wide: lay('LAY_WIDE'), compact: lay('LAY_COMPACT') },
    labels: plain(first.LABELS, 'LABELS'),
    focus: plain(first.FOCUS, 'FOCUS'),
    kind: plain(first.KIND, 'KIND'),
    off: plain(first.OFF, 'OFF'),
    tones: plain(first.TONES, 'TONES'),
    bolt: plain(first.BOLT, 'BOLT'),
    scroll: {
      R0: figure(first.R0, 'R0'),
      FL: figure(first.FL, 'FL'),
      RS: figure(first.RS, 'RS'),
      CH: figure(first.CH, 'CH'),
    },
  } as DesignerTables;

  const frame = (input: FrameInput): DesignerFrame => {
    const { instance, last } = input.compact ? layouts.compact : layouts.wide;
    instance.props = input.live
      ? { compact: input.compact }
      : { at: input.p, compact: input.compact };
    instance.state = {
      ...instance.state,
      p: input.p,
      seg: input.seg ?? 'all',
      flash: input.flash ?? false,
      reduced: input.reduced ?? false,
    };
    instance.clock = input.live?.clock ?? 0;
    instance.px = input.live?.px ?? 0;
    instance.py = input.live?.py ?? 0;

    const vals = record(instance.renderVals(), 'renderVals()');
    const scene = record(last(), 'scene()');
    return {
      keys: Object.keys(vals),
      sceneKeys: Object.keys(scene),
      unit: figure(vals.unit, 'unit'),
      cam: text(vals.cam, 'cam'),
      v: mapOf(vals.v, 'v', part),
      bolts: list(vals.bolts, 'bolts').map((entry, index) => {
        const read = part(entry, `bolts[${String(index)}]`);
        return { t: text(read.t, `bolts[${String(index)}].t`), vis: read.vis };
      }),
      boltImg: text(vals.boltImg, 'boltImg'),
      c: mapOf(vals.c, 'c', tone),
      sd: mapOf(vals.sd, 'sd', figure),
      count: figure(vals.count, 'count'),
      lb: mapOf(vals.lb, 'lb', label),
      lk: mapOf(vals.lk, 'lk', (entry, what) => {
        if (typeof entry !== 'boolean') fail(`${what} is not true or false`);
        return entry;
      }),
      gl: mapOf(vals.gl, 'gl', (entry, what) => {
        const source = record(entry, what);
        only(source, ['t', 'len', 'vis'], what);
        return {
          t: text(source.t, `${what}.t`),
          len: figure(source.len, `${what}.len`),
          vis: text(source.vis, `${what}.vis`),
        };
      }),
      A: mapOf(scene.A, 'A', numbers),
      lines: list(scene.lines, 'lines').map((line, index) =>
        list(line, `lines[${String(index)}]`).map((end) => numbers(end, 'an end of a line')),
      ),
    };
  };

  const setCamera: Designer['setCamera'] = (camera, chapter, row) => {
    for (const { instance } of [layouts.wide, layouts.compact]) {
      const table = camera === 'wide' ? instance.CAM_WIDE : instance.CAM_COMPACT;
      if (table[chapter] === undefined) fail(`there is no camera ${camera} ${String(chapter)}`);
      table[chapter] = [...row];
    }
  };

  const setCompactLabel: Designer['setCompactLabel'] = (id, offset) => {
    for (const { instance } of [layouts.wide, layouts.compact]) {
      const named = list(instance.LABELS, 'LABELS')
        .map((entry) => record(entry, 'a label'))
        .find((entry) => entry.id === id);
      if (named === undefined) fail(`there is no label ${id}`);
      if (named.dc !== undefined) fail(`the label ${id} has a place in the compact framing`);
      named.dc = [...offset];
    }
  };

  return { doorOpen, clock, tables, make, frame, setCamera, setCompactLabel };
}
