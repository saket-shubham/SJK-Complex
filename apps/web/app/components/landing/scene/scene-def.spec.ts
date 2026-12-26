// @vitest-environment node
// The scene's definition, the two files the generator makes from it, and what a phone sees.
//
// `scene-def.ts` is the designer's markup as data. `scripts/make-landing-scene.mjs` turns it
// into `scene.generated.ts` (the tree the page draws) and `scene.generated.css` (every size,
// place and colour, and the opening pose). `npm run assets:check` holds that the two files are
// what the script makes. This spec holds what the script cannot know by itself:
//
//   - the definition is the approved design, to the letter;
//   - the tree gives the pose every element it moves, by the pose's own names, and nothing
//     that is a style;
//   - on a phone, the last chapter shows the cabinet, the whole sheet of counted bolts and the
//     pack inside the scene window (the one camera row that is the build's, see `CAMERAS`);
//   - the wall and the floor of the compact layout, which are smaller than the design's, cover
//     the window at every moment of the story.
//
// The arithmetic below repeats what a browser does with the definition's transforms. It was
// laid beside a browser's own boxes when it was written (the two agree to 0.001 em).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOLT_COUNT,
  CAMERAS,
  GROUPS,
  LABELS,
  LAST_CHAPTER,
  PERSPECTIVE,
  SHADOWS,
  WRAPPERS,
  cameraAt,
  cameraTransform,
  poseAt,
  projectorOf,
  type CameraRow,
  type Point2,
  type Point3,
  type Pose,
} from './pose.ts';
import {
  LABEL_WORDS,
  SCENE_DEF,
  WORDS_FROM_THE_STORE,
  markupOfAll,
  type DefElement,
  type DefNode,
} from './scene-def.ts';
import { SCENE, SCENE_LABELS, type SceneNode } from './scene.generated.ts';

const FOLDER = import.meta.dirname;
const DESIGN = readFileSync(
  resolve(FOLDER, '../../../../../../docs/design/landing/Landing.dc.html.txt'),
  'utf8',
).replaceAll('\r\n', '\n');
const STYLESHEET = readFileSync(join(FOLDER, 'scene.generated.css'), 'utf8');
const TREE_SOURCE = readFileSync(join(FOLDER, 'scene.generated.ts'), 'utf8');

/** The three steps the scene is drawn in, each under a camera root of its own. */
const STEPS = ['room', 'objects', 'front'] as const;
type Step = (typeof STEPS)[number];

// ---------- the definition ----------

/** Every element of a list of nodes, the bolt once (as the definition holds it). */
function elementsOf(nodes: readonly DefNode[]): DefElement[] {
  return nodes.flatMap((node) =>
    node.tag === 'each' || node.tag === 'when'
      ? elementsOf(node.children)
      : [node, ...elementsOf(node.children)],
  );
}

/** How many elements a list of nodes puts on the page: the bolt as often as it is drawn. */
function drawnBy(nodes: readonly DefNode[]): number {
  return nodes.reduce((sum, node) => {
    if (node.tag === 'each') return sum + node.count * drawnBy(node.children);
    if (node.tag === 'when') return sum + drawnBy(node.children);
    return sum + 1 + drawnBy(node.children);
  }, 0);
}

/** The names the design binds to the pose, as they stand between its double braces. */
function bindingsOf(elements: readonly DefElement[]): string[] {
  const texts = elements.flatMap((element) => [
    ...element.decl,
    ...element.attrs.map(([, value]) => value),
  ]);
  return texts.flatMap((text) =>
    [...text.matchAll(/\{\{ ([^}]+) \}\}/g)].map((found) => found[1] ?? ''),
  );
}

const SCENE_ELEMENTS = STEPS.flatMap((step) => elementsOf(SCENE_DEF[step]));
const BINDINGS = bindingsOf(SCENE_ELEMENTS);

/** The names that stand in bindings of one form, e.g. `v.<name>.t`, in the design's order. */
const boundAs = (form: RegExp): string[] =>
  BINDINGS.flatMap((binding) => {
    const name = form.exec(binding)?.[1];
    return name === undefined ? [] : [name];
  });

const sorted = (names: readonly string[]): string[] => [...names].sort();

describe("the scene's definition", () => {
  it.each(['room', 'objects', 'front', 'overlay'] as const)(
    'writes the %s as the approved design does, to the letter',
    (part) => {
      const markup = markupOfAll(SCENE_DEF[part]);
      expect(markup.length).toBeGreaterThan(2000);
      expect(DESIGN.includes(markup)).toBe(true);
    },
  );

  it("moves the pose's wrappers, each once, and nothing the pose does not know", () => {
    // `hu` is no wrapper: the pose calls it `looseCups`
    const moved = boundAs(/^v\.(\w+)\.t$/);
    expect(sorted(moved)).toEqual(sorted(WRAPPERS));
    expect(sorted(boundAs(/^v\.(\w+)\.vis$/).filter((name) => name !== 'hu'))).toEqual(
      sorted(WRAPPERS),
    );
    expect(boundAs(/^v\.(hu)\.vis$/)).toHaveLength(2);
    expect(boundAs(/^v\.(el)\.clip$/)).toEqual(['el']);
  });

  it("names the pose's shadows and groups of fittings, and draws its bolts", () => {
    expect(sorted([...new Set(boundAs(/^sd\.(\w+)$/))])).toEqual(sorted(SHADOWS));
    const toned = new Set(boundAs(/^c\.(\w+)\.[lmd]$/));
    // the shank of a bolt takes its colours as a picture of its own
    expect(BINDINGS).toContain('boltImg');
    expect(sorted([...toned])).toEqual(sorted(GROUPS));
    const each = SCENE_DEF.front.filter((node) => node.tag === 'each');
    expect(each.map((node) => node.count)).toEqual([BOLT_COUNT]);
    expect(sorted([...new Set(boundAs(/^b\.(t|vis)$/))])).toEqual(['t', 'vis']);
  });

  it('binds nothing else', () => {
    const known = [
      /^v\.\w+\.(?:t|vis)$/,
      /^v\.el\.clip$/,
      /^sd\.\w+$/,
      /^c\.\w+\.[lmd]$/,
      /^b\.(?:t|vis)$/,
      /^boltImg$/,
    ];
    expect(BINDINGS.filter((binding) => !known.some((form) => form.test(binding)))).toEqual([]);
  });
});

// ---------- the tree the page draws ----------

function flat(nodes: readonly SceneNode[]): SceneNode[] {
  return nodes.flatMap((node) => [node, ...flat(node.children ?? [])]);
}

const TREE = flat(SCENE);

/** The values of one hook, in the order of the tree. */
const hooked = (hook: keyof NonNullable<SceneNode['data']>): string[] =>
  TREE.flatMap((node) => {
    const value = node.data?.[hook];
    return value === undefined ? [] : [value];
  });

const classesOf = (node: SceneNode): string[] => (node.classes ?? '').split(' ').filter(Boolean);

/** The code without its comments, which say what the file does not hold. */
const codeOf = (source: string): string =>
  source.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/^\s*\/\/.*$/gm, '');

describe('the generated tree', () => {
  it('holds as many elements as the plan allows a scene: 300 to 520', () => {
    expect(TREE.length).toBeGreaterThanOrEqual(300);
    expect(TREE.length).toBeLessThanOrEqual(520);
    // what the definition draws, a root for each step, and the two scrims
    const defined = STEPS.reduce((sum, step) => sum + drawnBy(SCENE_DEF[step]), 0);
    expect(TREE.length).toBe(defined + STEPS.length + 2);
  });

  it('stands in the order the scene is drawn in', () => {
    expect(SCENE.map((node) => node.data?.['data-cam'] ?? node.classes)).toEqual([
      'room',
      'kps-scrim-a',
      'objects',
      'front',
      'kps-scrim-b',
    ]);
    expect(hooked('data-cam')).toEqual([...STEPS]);
  });

  it("gives the pose every element it moves, by the pose's own names", () => {
    const wrappers = hooked('data-k');
    expect(sorted(wrappers)).toEqual(sorted(WRAPPERS));
    expect(hooked('data-b')).toEqual(Array.from({ length: BOLT_COUNT }, (_, bolt) => String(bolt)));
    expect(sorted([...new Set(hooked('data-sd'))])).toEqual(sorted(SHADOWS));
    expect(hooked('data-clip')).toHaveLength(1);
    // the cup each hinge carries while it is on its own: `looseCups` of the pose
    expect(hooked('data-hu')).toHaveLength(2);
    // a part the pose moves also carries the class its opening pose is written for
    for (const node of TREE) {
      const name = node.data?.['data-k'];
      if (name !== undefined) expect(classesOf(node)).toContain(`kps-w-${name}`);
      const bolt = node.data?.['data-b'];
      if (bolt !== undefined) expect(classesOf(node)).toContain(`kps-b${bolt}`);
    }
  });

  it('uses no class the stylesheet does not know, and leaves none of its faces unused', () => {
    const used = new Set(TREE.flatMap(classesOf));
    const ruled = new Set([...STYLESHEET.matchAll(/\.(kps-[\w-]+)/g)].map((found) => found[1]));
    // the two scrims are the layout's to paint: the scene only says where they lie
    expect([...used].filter((name) => !ruled.has(name))).toEqual(['kps-scrim-a', 'kps-scrim-b']);
    // the scene's box and the labels are written by the page, not by the tree
    expect(
      sorted([...ruled].flatMap((name) => (name === undefined || used.has(name) ? [] : [name]))),
    ).toEqual([
      'kps-gl',
      'kps-labels',
      'kps-lb',
      'kps-lb-chip',
      'kps-lb-dot',
      'kps-lb-end',
      'kps-lb-line',
      'kps-scene',
    ]);
  });

  it('holds names and the attributes of drawings, and no style', () => {
    const allowed = ['tag', 'classes', 'data', 'attrs', 'children'];
    expect(
      [...new Set(TREE.flatMap((node) => Object.keys(node)))].filter(
        (key) => !allowed.includes(key),
      ),
    ).toEqual([]);
    const code = codeOf(TREE_SOURCE);
    // no declaration, no length, no angle, no binding of the design left over
    expect(
      code.match(
        /\bstyle\b|transform|translate|rotate|gradient|var\(|\{\{|\d(?:em|rem|px|deg|%)|;\s*'/gi,
      ),
    ).toBeNull();
    expect(TREE_SOURCE.startsWith('// Generated by scripts/make-landing-scene.mjs')).toBe(true);
  });

  it('lists the labels of the pose, with the words the design gives them', () => {
    expect(SCENE_LABELS.map((label) => label.id)).toEqual(LABELS.map((label) => label.id));
    expect(SCENE_LABELS.map((label) => [label.id, label.words ?? null])).toEqual(
      // a label whose words come from the store carries none: the design's are a sample
      LABEL_WORDS.map(([id, words]) => [id, WORDS_FROM_THE_STORE.includes(id) ? null : words]),
    );
  });
});

describe('the generated stylesheet', () => {
  it('says first that it is generated, and by what', () => {
    expect(STYLESHEET.startsWith('/*')).toBe(true);
    const first = STYLESHEET.slice(0, STYLESHEET.indexOf('*/'));
    expect(first).toContain('Generated by scripts/make-landing-scene.mjs');
    expect(first).toContain('npm run assets');
  });

  it('loads nothing: no file, no other stylesheet, no address', () => {
    expect(STYLESHEET.match(/url\(|@import|@font-face|https?:|\/\//gi)).toBeNull();
  });
});

// ---------- where the browser puts each element ----------

/** A point moved: one function of a `transform`, or all of an element's place. */
type Move = (point: Point3) => Point3;

const same: Move = (point) => point;

function lengthOf(text: string): number {
  if (text === '0') return 0;
  const found = /^(-?[\d.]+(?:e-?\d+)?)em$/.exec(text);
  if (found === null) throw new Error(`Not a length in em: ${text}`);
  return Number(found[1]);
}

function angleOf(text: string): number {
  const found = /^(-?[\d.]+(?:e-?\d+)?)deg$/.exec(text);
  if (found === null) throw new Error(`Not an angle: ${text}`);
  return (Number(found[1]) * Math.PI) / 180;
}

/** One function of a `transform`, as CSS defines it (y runs down the screen). */
function stepOf(name: string, values: readonly string[]): Move {
  const [a = '', b = '', c = ''] = values;
  if (name === 'translate3d') {
    const by: Point3 = [lengthOf(a), lengthOf(b), lengthOf(c)];
    return ([x, y, z]) => [x + by[0], y + by[1], z + by[2]];
  }
  if (name === 'scale3d') {
    return ([x, y, z]) => [x * Number(a), y * Number(b), z * Number(c)];
  }
  const cos = Math.cos(angleOf(a));
  const sin = Math.sin(angleOf(a));
  if (name === 'rotateX') return ([x, y, z]) => [x, cos * y - sin * z, sin * y + cos * z];
  if (name === 'rotateY') return ([x, y, z]) => [cos * x + sin * z, y, -sin * x + cos * z];
  if (name === 'rotateZ') return ([x, y, z]) => [cos * x - sin * y, sin * x + cos * y, z];
  throw new Error(`A transform function this spec cannot follow: ${name}`);
}

/** A whole `transform`: its functions apply from the last to the first. */
function moveOf(text: string | undefined): Move {
  if (text === undefined || text === 'none') return same;
  const steps: Move[] = [];
  let read = '';
  for (const [whole, name = '', inside = ''] of text.matchAll(/([a-zA-Z0-9]+)\(([^)]*)\)/g)) {
    steps.push(
      stepOf(
        name,
        inside.split(',').map((value) => value.trim()),
      ),
    );
    read += `${whole} `;
  }
  if (read.trim() !== text.trim()) throw new Error(`Could not read all of: ${text}`);
  return (point) => steps.reduceRight((at, step) => step(at), point);
}

/** What the pose gives for a binding of the design that decides a place or a visibility. */
function boundValue(binding: string, pose: Pose, bolt: number | undefined): string {
  if (binding === 'v.hu.vis') return pose.looseCups;
  if (binding === 'b.t' || binding === 'b.vis') {
    const part = bolt === undefined ? undefined : pose.bolts[bolt];
    if (part === undefined) throw new Error('A bolt outside the list of bolts');
    return binding === 'b.t' ? part.transform : part.visibility;
  }
  const found = /^v\.(\w+)\.(t|vis)$/.exec(binding);
  const name = WRAPPERS.find((wrapper) => wrapper === found?.[1]);
  if (name === undefined) throw new Error(`A binding this spec cannot follow: ${binding}`);
  return found?.[2] === 't' ? pose.wrappers[name].transform : pose.wrappers[name].visibility;
}

/** One declaration of an element, with the pose's value where the design binds one. */
function declared(
  element: DefElement,
  property: string,
  pose: Pose,
  bolt: number | undefined,
): string | undefined {
  const found = element.decl.find((text) => text.startsWith(`${property}:`));
  return found
    ?.slice(property.length + 1)
    .replaceAll(/\{\{ ([^}]+) \}\}/g, (_, binding: string) => boundValue(binding, pose, bolt));
}

/** An element with a size: where its four corners are, in the space of its camera root. */
interface Drawn {
  readonly step: Step;
  /** The wrappers it hangs in, from the outermost. */
  readonly within: readonly string[];
  readonly bolt: number | undefined;
  readonly visible: boolean;
  /** As CSS counts: y down. */
  readonly corners: readonly Point3[];
}

/** Every box of the scene for a pose, as the browser lays it out. */
function drawnAt(pose: Pose): Drawn[] {
  const out: Drawn[] = [];
  const walk = (
    node: DefNode,
    step: Step,
    place: Move,
    shown: boolean,
    box: Point2,
    within: readonly string[],
    bolt: number | undefined,
  ): void => {
    if (node.tag === 'each') {
      for (let index = 0; index < node.count; index += 1) {
        walk(node.children[0], step, place, shown, box, within, index);
      }
      return;
    }
    if (node.tag === 'when') throw new Error('The three steps of the scene hold no switch');
    // a span or a shape of a drawing lies inside its parent's box
    if (node.tag !== 'div' && node.tag !== 'svg') return;
    const value = (property: string): string | undefined => declared(node, property, pose, bolt);
    const visibility = value('visibility') ?? 'inherit';
    const visible = visibility === 'inherit' ? shown : visibility === 'visible';
    const sizeOf = (text: string | undefined, of: number): number => {
      if (text === undefined) return 0;
      return text.endsWith('%') ? (Number(text.slice(0, -1)) / 100) * of : lengthOf(text);
    };
    const width = sizeOf(value('width'), box[0]);
    const height = sizeOf(value('height'), box[1]);
    const left = lengthOf(value('left') ?? '0');
    const top = lengthOf(value('top') ?? '0');
    const origin = value('transform-origin');
    let pivot: Point2 = [width / 2, height / 2];
    if (origin === '0 0') pivot = [0, 0];
    else if (origin === '50% 100%') pivot = [width / 2, height];
    else if (origin !== undefined) throw new Error(`An origin this spec cannot follow: ${origin}`);
    const own = moveOf(value('transform'));
    const here: Move = (point) => {
      const [x, y, z] = own([point[0] - pivot[0], point[1] - pivot[1], point[2]]);
      return place([x + pivot[0] + left, y + pivot[1] + top, z]);
    };
    const wrapper = /^transform:\{\{ v\.(\w+)\.t \}\}$/.exec(
      node.decl.find((text) => text.startsWith('transform:')) ?? '',
    )?.[1];
    const inside = wrapper === undefined ? within : [...within, wrapper];
    if (width > 0 && height > 0) {
      out.push({
        step,
        within: inside,
        bolt,
        visible,
        corners: [
          here([0, 0, 0]),
          here([width, 0, 0]),
          here([width, height, 0]),
          here([0, height, 0]),
        ],
      });
    }
    for (const child of node.children)
      walk(child, step, here, visible, [width, height], inside, bolt);
  };
  for (const step of STEPS) {
    for (const node of SCENE_DEF[step]) walk(node, step, same, true, [0, 0], [], undefined);
  }
  return out;
}

/** The smallest box around some points of the screen. */
interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function boxAround(points: readonly Point2[]): Box {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

/** Where the corners of some elements land on the screen, in em from the scene's anchor. */
function onScreen(drawn: readonly Drawn[], cam: CameraRow): Point2[] {
  const project = projectorOf(cam);
  // the pose counts y upwards, CSS downwards
  return drawn.flatMap((item) => item.corners.map(([x, y, z]) => project([x, -y, z])));
}

// ---------- the last chapter on a phone ----------

/**
 * The scene window of a phone, in em of the scene: 16.25 em by 12.8 em (plan, section C), with
 * the scene's anchor at half its width and 49 % down it. The box on `/design-system` has the
 * same size.
 */
const PHONE_WINDOW = { width: 16.25, height: 12.8 } as const;
const ANCHOR_DOWN = 0.49;
/** How far inside the window every corner has to stay. */
const INSIDE = 0.3;
/** The lower scrim of the window is clear down to 92 % of it, then it fades the scene out. */
const CLEAR_DOWN_TO = 0.92;

const windowBox = (window: { readonly width: number; readonly height: number }): Box => ({
  left: -window.width / 2,
  right: window.width / 2,
  top: -ANCHOR_DOWN * window.height,
  bottom: (1 - ANCHOR_DOWN) * window.height,
});

/** The camera row the design has for the last chapter on a phone. The build's differs. */
const DESIGNERS_LAST_ROW: CameraRow = [24, 34, 0.8, 4.6, 5, 6, -0.37, 1.72];

describe('the last chapter on a phone', () => {
  const pose = poseAt(LAST_CHAPTER, 'compact');
  const row = CAMERAS.compact[LAST_CHAPTER];
  const shown = drawnAt(pose).filter((item) => item.visible && item.step !== 'room');
  const under = (wrapper: string): Drawn[] => shown.filter((item) => item.within.includes(wrapper));
  const bolts = shown.filter((item) => item.bolt !== undefined);
  const frame = windowBox(PHONE_WINDOW);

  it('is seen through the camera the pose writes', () => {
    expect(pose.camera).toBe(cameraTransform(row));
    // written to three decimals: the row has no more, so what is projected is what is drawn
    expect(row.map((value) => Math.round(value * 1000) / 1000)).toEqual([...row]);
  });

  it('shows the cabinet, the shelf and the rail, the sheet, the pack and all fifty bolts', () => {
    for (const wrapper of [
      'cab',
      'wt',
      'dr',
      'd1',
      'd2',
      'd3',
      'sh',
      'b1',
      'b2',
      'tl',
      'bs',
      'pk',
    ]) {
      expect(under(wrapper).length, wrapper).toBeGreaterThan(0);
    }
    expect(new Set(bolts.map((item) => item.bolt)).size).toBe(BOLT_COUNT);
    expect(pose.count).toBe(BOLT_COUNT);
  });

  it.each([
    ['the cabinet', ['cab']],
    ['the shelf, its brackets and the rail', ['sh', 'b1', 'b2', 'tl', 'tw']],
    ['the sheet', ['bs']],
    ['the pack', ['pk']],
  ] as const)('keeps %s at least 0.3 em inside the window', (_, wrappers) => {
    const box = boxAround(onScreen(wrappers.flatMap(under), row));
    expect(box.left - frame.left).toBeGreaterThanOrEqual(INSIDE);
    expect(frame.right - box.right).toBeGreaterThanOrEqual(INSIDE);
    expect(box.top - frame.top).toBeGreaterThanOrEqual(INSIDE);
    expect(frame.bottom - box.bottom).toBeGreaterThanOrEqual(INSIDE);
  });

  it('keeps everything that is drawn at least 0.3 em inside the window', () => {
    const box = boxAround(onScreen(shown, row));
    expect(box.left - frame.left).toBeGreaterThanOrEqual(INSIDE);
    expect(frame.right - box.right).toBeGreaterThanOrEqual(INSIDE);
    expect(box.top - frame.top).toBeGreaterThanOrEqual(INSIDE);
    expect(frame.bottom - box.bottom).toBeGreaterThanOrEqual(INSIDE);
    // and it does not float small in a corner: it fills over two thirds of the height
    expect(box.bottom - box.top).toBeGreaterThan((PHONE_WINDOW.height * 2) / 3);
  });

  it('ends the last row of bolts above the fade at the foot of the window', () => {
    const box = boxAround(onScreen(bolts, row));
    expect(box.bottom).toBeLessThan(frame.top + CLEAR_DOWN_TO * PHONE_WINDOW.height);
  });

  it('looks from where the designer looked, at the same point, from further away', () => {
    expect(row.slice(0, 2)).toEqual(DESIGNERS_LAST_ROW.slice(0, 2));
    expect(row.slice(3, 6)).toEqual(DESIGNERS_LAST_ROW.slice(3, 6));
    expect(row[2]).toBeLessThan(DESIGNERS_LAST_ROW[2]);
    expect(row[2]).toBeGreaterThanOrEqual(0.55);
  });

  // The reason for the build's row, as DEVIATIONS of pose.reference.spec.ts states it.
  it("would lose most of the bolts below the window through the designer's camera", () => {
    const lowest = (cam: CameraRow): number[] =>
      Array.from({ length: BOLT_COUNT }, (_, bolt) =>
        boxAround(
          onScreen(
            bolts.filter((item) => item.bolt === bolt),
            cam,
          ),
        ),
      ).map((box) => box.bottom);
    const highest = (cam: CameraRow): number[] =>
      Array.from({ length: BOLT_COUNT }, (_, bolt) =>
        boxAround(
          onScreen(
            bolts.filter((item) => item.bolt === bolt),
            cam,
          ),
        ),
      ).map((box) => box.top);
    expect(lowest(DESIGNERS_LAST_ROW).filter((y) => y > frame.bottom)).toHaveLength(36);
    expect(highest(DESIGNERS_LAST_ROW).filter((y) => y >= frame.bottom)).toHaveLength(25);
    expect(lowest(row).filter((y) => y > frame.bottom)).toHaveLength(0);
  });
});

// ---------- the room of the compact layout ----------

/** A plane of the room as the stylesheet draws it: from `left` to `right`, `reach` em deep. */
interface Plane {
  readonly left: number;
  readonly right: number;
  /** How high the wall stands, or how far the floor comes towards the eye. */
  readonly reach: number;
}

interface Room {
  readonly wall: Plane;
  readonly floor: Plane;
}

/** The rules of the two planes in a piece of the stylesheet, in the order they stand. */
function planesIn(css: string): Room[] {
  const rooms: Room[] = [];
  let wall: Plane | undefined;
  for (const [, kind, body = ''] of css.matchAll(/\.kps-(wall|floor) \{([^}]*)\}/g)) {
    const width = /width: ([\d.]+)em;/.exec(body)?.[1];
    const height = /height: ([\d.]+)em;/.exec(body)?.[1];
    const moved =
      /transform: translate3d\((-?[\d.]+)em, (-?[\d.]+em|0), 0\)( rotateX\(90deg\))?;/.exec(body);
    if (width === undefined || height === undefined || moved === null) {
      throw new Error(`A rule of the room this spec cannot read: ${body}`);
    }
    const plane: Plane = {
      left: Number(moved[1]),
      right: Number(moved[1]) + Number(width),
      reach: Number(height),
    };
    if (kind === 'wall') {
      // the wall stands on the floor: its lower edge is the line y = 0
      expect(moved[2]).toBe(`-${height}em`);
      expect(moved[3]).toBeUndefined();
      wall = plane;
    } else {
      // the floor is laid down from that line towards the eye
      expect(moved[2]).toBe('0');
      expect(moved[3]).toBe(' rotateX(90deg)');
      if (wall === undefined) throw new Error('A floor without a wall before it');
      rooms.push({ wall, floor: plane });
      wall = undefined;
    }
  }
  return rooms;
}

/** What a point of the window shows: the wall (z = 0) or the floor (y = 0), and where on it. */
interface Seen {
  readonly on: 'wall' | 'floor';
  readonly x: number;
  readonly reach: number;
  readonly point: Point3;
}

/**
 * The first thing of the room on the line of sight through a point of the window (em from the
 * anchor). It undoes `projectorOf`: a point of that line is where the projector's inner values
 * are (sx t - pan, sy t - pan, PERSPECTIVE (1 - t)) over the zoom, for a t above 0.
 */
function seenAt(cam: CameraRow, sx: number, sy: number): Seen | undefined {
  const yaw = (cam[0] * Math.PI) / 180;
  const pitch = (-cam[1] * Math.PI) / 180;
  const at = (t: number): Point3 => {
    const x1 = (sx * t - cam[6]) / cam[2];
    const y2 = (sy * t - cam[7]) / cam[2];
    const z2 = (PERSPECTIVE * (1 - t)) / cam[2];
    const y = y2 * Math.cos(pitch) + z2 * Math.sin(pitch);
    const z1 = -y2 * Math.sin(pitch) + z2 * Math.cos(pitch);
    const x = x1 * Math.cos(yaw) - z1 * Math.sin(yaw);
    const z = x1 * Math.sin(yaw) + z1 * Math.cos(yaw);
    return [x + cam[3], cam[4] - y, z + cam[5]];
  };
  const eye = at(0);
  const far = at(1);
  const along = (t: number): Point3 => [
    eye[0] + (far[0] - eye[0]) * t,
    eye[1] + (far[1] - eye[1]) * t,
    eye[2] + (far[2] - eye[2]) * t,
  ];
  const hits: (Seen & { readonly t: number })[] = [];
  if (far[2] !== eye[2]) {
    const t = -eye[2] / (far[2] - eye[2]);
    const point = along(t);
    if (t > 0 && point[1] >= -1e-9)
      hits.push({ t, on: 'wall', x: point[0], reach: point[1], point });
  }
  if (far[1] !== eye[1]) {
    const t = -eye[1] / (far[1] - eye[1]);
    const point = along(t);
    if (t > 0 && point[2] >= -1e-9)
      hits.push({ t, on: 'floor', x: point[0], reach: point[2], point });
  }
  return hits.sort((one, other) => one.t - other.t)[0];
}

/** The two sizes of room, and the windows each has to cover: [width, height] in em. */
const ROOM_SECTION = STYLESHEET.slice(
  STYLESHEET.indexOf('/* --- The room:'),
  STYLESHEET.indexOf('/* --- Where each face is'),
);
const BROAD_QUERY = '@media (min-aspect-ratio: 7/10), (min-width: 46rem) {';
const TALL_WINDOW = [16.25, 23] as const;
const NARROW_WINDOWS = [
  [PHONE_WINDOW.width, PHONE_WINDOW.height],
  [25, 12.8],
  TALL_WINDOW,
] as const;
const BROAD_WINDOWS = [[48, 12.8], TALL_WINDOW] as const;

/** How many points of a window are tried along each side: the edge and the inside. */
const POINTS = 24;

/** The points of a window that show something the room does not cover, for one camera. */
function uncovered(room: Room, cam: CameraRow, width: number, height: number): string[] {
  const frame = windowBox({ width, height });
  const holes: string[] = [];
  for (let i = 0; i <= POINTS; i += 1) {
    for (let j = 0; j <= POINTS; j += 1) {
      const sx = frame.left + (width * i) / POINTS;
      const sy = frame.top + (height * j) / POINTS;
      const seen = seenAt(cam, sx, sy);
      if (seen === undefined) {
        holes.push(`(${String(sx)}, ${String(sy)}) looks past the room`);
        continue;
      }
      const plane = room[seen.on];
      if (seen.x < plane.left || seen.x > plane.right || seen.reach > plane.reach) {
        holes.push(
          `(${String(sx)}, ${String(sy)}) shows the ${seen.on} at ${seen.x.toFixed(2)}, ${seen.reach.toFixed(2)}`,
        );
      }
    }
  }
  return holes;
}

describe('the room of the compact layout', () => {
  const rooms = planesIn(ROOM_SECTION);
  const [narrow, broad] = rooms;

  it('has two sizes: one for a narrow window, one for any other', () => {
    expect(rooms).toHaveLength(2);
    expect(ROOM_SECTION).toContain(BROAD_QUERY);
    expect(planesIn(ROOM_SECTION.slice(0, ROOM_SECTION.indexOf(BROAD_QUERY)))).toEqual([narrow]);
    if (narrow === undefined || broad === undefined) throw new Error('No room');
    // the narrow room is what keeps a phone from painting a wall of over 100 em
    expect(narrow.wall.right - narrow.wall.left).toBeLessThan(60);
    expect(broad.wall.right - broad.wall.left).toBeGreaterThan(
      narrow.wall.right - narrow.wall.left,
    );
  });

  it('is found where the line of sight is followed back from the screen', () => {
    // a point seen through the window lands on that point of the window again
    for (const p of [0, 1.3, 2.5, 4, 5]) {
      const cam = cameraAt(p, 'compact');
      const project = projectorOf(cam);
      for (const [sx, sy] of [
        [0, 0],
        [-8.125, -6.272],
        [8.125, 6.528],
        [24, -6.272],
        [-3, 11.73],
      ] as const) {
        const seen = seenAt(cam, sx, sy);
        if (seen === undefined) throw new Error('The window looks past the room');
        const [x, y] = project(seen.point);
        expect(x).toBeCloseTo(sx, 6);
        expect(y).toBeCloseTo(sy, 6);
        expect(seen.on === 'wall' ? seen.point[2] : seen.point[1]).toBeCloseTo(0, 9);
      }
    }
  });

  it.each([
    ['narrow', 0, NARROW_WINDOWS],
    ['broad', 1, BROAD_WINDOWS],
  ] as const)(
    'covers every window of the %s room at every p from 0 to 5 in steps of 0.05',
    (_, which, windows) => {
      const room = rooms[which];
      if (room === undefined) throw new Error('No room');
      const holes: string[] = [];
      let frames = 0;
      for (let step = 0; step <= LAST_CHAPTER * 20; step += 1) {
        const p = step / 20;
        const cam = cameraAt(p, 'compact');
        frames += 1;
        for (const [width, height] of windows) {
          for (const hole of uncovered(room, cam, width, height)) {
            holes.push(`p ${String(p)}, window ${String(width)} by ${String(height)}: ${hole}`);
          }
        }
      }
      expect(frames).toBe(101);
      expect(holes.slice(0, 5)).toEqual([]);
    },
  );

  it('would not cover the broadest window with the narrow room', () => {
    // so the test above can tell a room that is too small
    if (narrow === undefined) throw new Error('No room');
    const holes = [0, 1, 2, 3, 4, 5].flatMap((p) =>
      uncovered(narrow, cameraAt(p, 'compact'), 48, 12.8),
    );
    expect(holes.length).toBeGreaterThan(0);
  });
});
