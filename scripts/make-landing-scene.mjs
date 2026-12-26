// Makes the two files that the cabinet scene of the home page is drawn from.
//
//   scene.generated.css   Every face of the cabinet as classes, and where every part stands
//                         when the story opens: what the page shows before its script runs,
//                         and without it.
//   scene.generated.ts    The tree of elements that carries those classes. This is what the
//                         page renders.
//
// Both are written to apps/web/app/components/landing/scene, from the files beside them:
// scene-def.ts (what the scene is made of, ported from the approved design), pose.ts (where
// every part stands at progress p), label-style.ts and queries.ts.
//
//   node scripts/make-landing-scene.mjs           write both
//   node scripts/make-landing-scene.mjs --check   fail if either is missing, or is not what
//                                                 this script makes of the files above
//
// Run it (npm run assets) after changing one of those files or this script.
//
// The site's Content-Security-Policy refuses a style attribute. So every declaration of the
// definition becomes a class here, and every value that the design's logic sets while the
// story runs becomes a hook: an attribute by which the page's script finds the element, and
// a class that holds the value of the opening.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import {
  CHIP_TRANSFORMS,
  guideStyle,
  labelStyle,
  LENGTH_PROPERTY,
} from '../apps/web/app/components/landing/scene/label-style.ts';
import {
  BOLT_COUNT,
  boltImage,
  cameraAt,
  GROUP_KIND,
  GROUPS,
  LABELS,
  LAST_CHAPTER,
  PERSPECTIVE,
  poseAt,
  SHADOWS,
  TONES,
  WRAPPERS,
} from '../apps/web/app/components/landing/scene/pose.ts';
import { WIDE_QUERY } from '../apps/web/app/components/landing/scene/queries.ts';
import {
  KIND_LABEL_LOOK,
  LABEL_WORDS,
  SCENE_DEF,
  WORDS_FROM_THE_STORE,
} from '../apps/web/app/components/landing/scene/scene-def.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCENE_DIR = 'apps/web/app/components/landing/scene';
const CSS_FILE = `${SCENE_DIR}/scene.generated.css`;
const TS_FILE = `${SCENE_DIR}/scene.generated.ts`;

// ---------- the layouts this script has to know ----------
//
// The numbers of this part repeat the layout of the plan (section D), which landing.css
// writes. They decide only how much wall and floor is drawn, never where a part stands. If
// the layout's formulas change, change them here too: scene-def.spec.ts holds both against
// each other.

/** In the wide layout the scene is not in a box: `data-box` asks for the compact camera. */
const WIDE_SCENE = '.kps-scene:not([data-box])';

/**
 * Before the script runs, the labels of the wide opening come from the stylesheet. Their words
 * do not shrink with the scene, so below this size they could run into each other.
 */
const LABELS_QUERY = `${WIDE_QUERY} and (min-width: 80rem) and (min-height: 45rem)`;

/** The compact scene is seen through a window, and stands 49 % down it. */
const COMPACT_ANCHOR = 0.49;

/**
 * Where the scene's anchor is in the box of `.kps-scene`: the point the cameras are hung at,
 * the labels are measured from and the eye looks at. The layout sets the two properties (a
 * length or a share of the box); left alone they are the compact layout's. One pair feeds all
 * three, because a picture whose vanishing point is not its anchor is not the pose's picture.
 */
const ANCHOR = [
  'var(--kps-ax, 50%)',
  `var(--kps-ay, ${String(Math.round(COMPACT_ANCHOR * 100))}%)`,
];

/**
 * The windows of the compact layout, in em of the scene: [width, height].
 *
 * A window is 16.25 em wide where the width of the screen sets the scene's size, and then up
 * to 23 em high (a narrow, very long phone, or large text). It is 12.8 em high where the
 * height sets the size, and then up to 48 em wide. A phone held upright never comes near
 * 48 em; a window that wide needs a wall of over 100 em, which costs a weak phone memory for
 * nothing. So there are two sizes of room.
 */
const TALL_WINDOW = [16.25, 23];
const NARROW_ROOM = [[25, 12.8], TALL_WINDOW];
const BROAD_ROOM = [[48, 12.8], TALL_WINDOW];

/**
 * Which windows get the broad room. A window narrower than 7 to 10 and under 46 rem wide is at
 * most 21.4 em wide by the layout's formula; the narrow room covers 25 em, which leaves room
 * for a phone whose address bar hides (the query then sees a taller window than the layout).
 */
const BROAD_QUERY = '(min-aspect-ratio: 7/10), (min-width: 46rem)';

// ---------- small tools ----------

/** A number as the design writes it: at most three decimals, no zeros at the end. */
const n = (x) => String(Number(x.toFixed(3)));

/** A declaration `property:value` as its two parts. */
function split(declaration) {
  const at = declaration.indexOf(':');
  return [declaration.slice(0, at), declaration.slice(at + 1)];
}
const propertyOf = (declaration) => split(declaration)[0];

/** A value the design's logic sets: a name between two pairs of braces, and nothing else. */
const BOUND = /^\{\{ ([^{}]+) \}\}$/;
const boundIn = (value) => BOUND.exec(value)?.[1];

const rule = (selector, declarations) => `${selector} { ${declarations.join('; ')} }`;
const media = (query, rules) => (rules.length === 0 ? [] : [`@media ${query} {`, ...rules, '}']);

/** Names for the classes that are numbered in the order the definition first needs them. */
function numbered(prefix) {
  const known = new Map();
  return {
    of(text) {
      if (!known.has(text)) known.set(text, `${prefix}${known.size + 1}`);
      return known.get(text);
    },
    entries: () => [...known],
  };
}

/** A length of the definition in em. A bare 0 is a length too. */
function emOf(text) {
  if (text === '0') return 0;
  const found = /^(-?\d+(?:\.\d+)?)em$/.exec(text);
  if (found === null) throw new Error(`"${text}" is not a length in em`);
  return Number(found[1]);
}

// ---------- the opening ----------

/** The still picture at p = 0, through each camera. Nothing floats in it. */
const OPENING = { compact: poseAt(0, 'compact'), wide: poseAt(0, 'wide') };

// ---------- the tree, and the classes it needs ----------

/** The shared start of a face, and of a part that moves as one. */
const FACE = ['position:absolute', 'left:0', 'top:0', 'transform-origin:0 0'];
const WRAPPER = ['position:absolute', 'left:0', 'top:0', 'transform-style:preserve-3d'];
/** What says where a face is and how large: one class for each distinct set of these. */
const SHAPE = ['width', 'height', 'transform'];

/** The attributes of a drawing, by the names React gives them. */
const REACT_NAMES = {
  viewBox: 'viewBox',
  d: 'd',
  cx: 'cx',
  cy: 'cy',
  r: 'r',
  fill: 'fill',
  stroke: 'stroke',
  href: 'href',
  'fill-opacity': 'fillOpacity',
  'fill-rule': 'fillRule',
  'stroke-width': 'strokeWidth',
  'stroke-opacity': 'strokeOpacity',
  'stroke-dasharray': 'strokeDasharray',
};

/** How a fitting takes its colour: as a ground, or as the fill or the stroke of a drawing. */
const TONE_KINDS = { t: 'background-color', tf: 'fill', ts: 'stroke' };
const LEVELS = ['l', 'm', 'd'];
const toneProperty = (group, level) => `--kps-${group}-${level}`;

const faces = numbered('kps-f');
const materials = numbered('kps-m');
/** The tone classes the definition uses, by name. */
const tones = new Map();
/** The numbers the counting sheet shows. */
const laneNumbers = [];
/** The room's two planes as the design draws them. */
const planes = {};
/** What was found on the way, to be held against the pose afterwards. */
const found = { wrappers: [], shadows: new Set(), bolts: 0, clips: 0, looseCups: new Set() };
let boltRule;

/** Every class given to an element, with the properties its rule sets. */
const classProperties = new Map();
function declare(name, declarations) {
  classProperties.set(name, declarations.map(propertyOf));
  return name;
}

function toneClass(kind, name) {
  const [, group, level] = /^c\.([a-z]+)\.([lmd])$/.exec(name) ?? [];
  if (!GROUPS.includes(group)) throw new Error(`"${name}" is not the tone of a group of fittings`);
  const className = `kps-${kind}-${group}-${level}`;
  tones.set(className, { kind, group, level });
  return declare(className, [`${TONE_KINDS[kind]}:x`, 'transition:x']);
}

/** The design's declarations of a plane, taken apart so that a smaller plane can be made. */
function designedPlane(kind, fixed) {
  const take = (property) => {
    const at = fixed.findIndex((declaration) => propertyOf(declaration) === property);
    if (at < 0) throw new Error(`the ${kind} has no ${property}`);
    return split(fixed.splice(at, 1)[0])[1];
  };
  const width = emOf(take('width'));
  const height = emOf(take('height'));
  const transform = take('transform');
  const placed =
    kind === 'wall'
      ? /^translate3d\((-?[\d.]+)em,(-?[\d.]+)em,0\)$/.exec(transform)
      : /^translate3d\((-?[\d.]+)em,0,0\) rotateX\(90deg\)$/.exec(transform);
  if (placed === null || (kind === 'wall' && Number(placed[2]) !== -height)) {
    throw new Error(`the ${kind} does not stand where this script expects it: ${transform}`);
  }
  const size = take('background-size');
  const position = take('background-position');
  const repeat = fixed.find((declaration) => propertyOf(declaration) === 'background-repeat');
  if (repeat === undefined) throw new Error(`the ${kind} does not say how its ground repeats`);
  const repeats = split(repeat)[1].split(',');
  const layers = size.split(',').map((text, i) => ({
    size: text.split(' '),
    position: position.split(',')[i].split(' ').map(emOf),
    repeats: (repeats[i] ?? repeats[0]) === 'repeat',
  }));
  return {
    kind,
    left: Number(placed[1]),
    width,
    height,
    layers,
    designed: [
      `width:${n(width)}em`,
      `height:${n(height)}em`,
      `transform:${transform}`,
      `background-size:${size}`,
      `background-position:${position}`,
    ],
  };
}

/** The scene's elements for a node of the definition: one, or one for each bolt. */
function elementsOf(node, bolt) {
  if (node.tag === 'when') throw new Error('a switch of the design stands only among the labels');
  if (node.tag !== 'each') return [elementOf(node, bolt)];
  if (node.list !== 'bolts' || node.as !== 'b' || node.count !== BOLT_COUNT) {
    throw new Error(`the list "${node.list}" is not the pose's ${BOLT_COUNT} bolts`);
  }
  return Array.from({ length: node.count }, (_, i) => elementOf(node.children[0], i));
}

function elementOf(node, bolt) {
  const structure = [];
  const toned = [];
  const hooks = [];
  const data = {};
  const attrs = {};

  /** The declarations that never change, in the design's order; and those the logic sets. */
  const fixed = [];
  const bound = new Map();
  for (const declaration of node.decl) {
    const [property, value] = split(declaration);
    const name = boundIn(value);
    if (name !== undefined) bound.set(property, name);
    else if (value.includes('{{')) throw new Error(`"${declaration}" is bound in part only`);
    else fixed.push(declaration);
  }
  const drop = (declaration) => {
    const at = fixed.indexOf(declaration);
    if (at < 0) throw new Error(`"${declaration}" was expected among "${node.decl.join(';')}"`);
    fixed.splice(at, 1);
  };
  const use = (property) => {
    const name = bound.get(property);
    bound.delete(property);
    return name;
  };

  for (const [name, value] of node.attrs) {
    const tone = boundIn(value);
    if (tone === undefined) {
      if (value.includes('{{')) throw new Error(`the attribute ${name} is bound in part only`);
      if (REACT_NAMES[name] === undefined) throw new Error(`no name in React for "${name}"`);
      attrs[REACT_NAMES[name]] = value;
      continue;
    }
    const kind = Object.keys(TONE_KINDS).find((key) => TONE_KINDS[key] === name && key !== 't');
    if (kind === undefined) throw new Error(`the attribute ${name} cannot follow a tone`);
    drop(`transition:${name} .3s`);
    toned.push(toneClass(kind, tone));
  }

  const moved = /^v\.([a-z0-9]+)\.t$/.exec(bound.get('transform') ?? '')?.[1];
  if (moved !== undefined) {
    // a part that moves as one
    use('transform');
    if (use('visibility') !== `v.${moved}.vis`) throw new Error(`${moved} moves but never hides`);
    if (fixed.join(';') !== WRAPPER.join(';')) throw new Error(`${moved} is more than a wrapper`);
    fixed.length = 0;
    found.wrappers.push(moved);
    structure.push('kps-w', declare(`kps-w-${moved}`, ['transform:x', 'visibility:x']));
    data['data-k'] = moved;
  } else if (bound.get('visibility') === 'v.hu.vis') {
    // the cup a hinge carries while it is on its own
    use('visibility');
    WRAPPER.forEach(drop);
    if (fixed.length !== 1 || propertyOf(fixed[0]) !== 'transform') {
      throw new Error('a loose cup is a wrapper with a place of its own, and nothing else');
    }
    found.looseCups.add(fixed.pop());
    structure.push('kps-w', 'kps-hu');
    data['data-hu'] = '';
  } else if (bound.get('transform') === 'b.t') {
    if (bolt === undefined) throw new Error('a bolt outside the list of bolts');
    if (bound.get('visibility') !== 'b.vis' || bound.get('background-image') !== 'boltImg') {
      throw new Error('a bolt is moved, shown and coloured by the pose');
    }
    // the tone of a bolt's shank is a picture in three colours: they come from the group's own
    const image = boltImage(
      Object.fromEntries(LEVELS.map((level) => [level, `var(${toneProperty('bolt', level)})`])),
    );
    const text = node.decl
      .filter((declaration) => !['transform', 'visibility'].includes(propertyOf(declaration)))
      .map((declaration) =>
        propertyOf(declaration) === 'background-image' ? `background-image:${image}` : declaration,
      );
    boltRule ??= text;
    if (boltRule.join(';') !== text.join(';')) throw new Error('the bolts are not all alike');
    bound.clear();
    fixed.length = 0;
    found.bolts += 1;
    structure.push('kps-bolt', declare(`kps-b${bolt}`, ['transform:x', 'visibility:x']));
    data['data-b'] = String(bolt);
  }

  const shadow = /^sd\.([a-z0-9]+)$/.exec(bound.get('opacity') ?? '')?.[1];
  if (shadow !== undefined) {
    use('opacity');
    if (!SHADOWS.includes(shadow)) throw new Error(`the pose has no shadow "${shadow}"`);
    found.shadows.add(shadow);
    hooks.push('kps-sd');
    data['data-sd'] = shadow;
  }
  if (bound.get('clip-path') === 'v.el.clip') {
    use('clip-path');
    found.clips += 1;
    hooks.push('kps-clip');
    data['data-clip'] = '';
  }
  if (bound.has('background-color')) {
    drop('transition:background-color .3s');
    toned.push(toneClass('t', use('background-color')));
  }
  if (bound.size > 0) {
    throw new Error(`this script has no hook for ${[...bound.values()].join(', ')}`);
  }

  if (FACE.every((declaration) => fixed.includes(declaration))) {
    FACE.forEach(drop);
    structure.push('kps-f');
    if (node.plane !== undefined) {
      planes[node.plane] = designedPlane(node.plane, fixed);
      structure.push(`kps-${node.plane}`);
    } else {
      const shape = fixed.filter((declaration) => SHAPE.includes(propertyOf(declaration)));
      shape.forEach(drop);
      if (shape.length > 0) structure.push(declare(faces.of(shape.join(';')), shape));
    }
  } else if (node.plane !== undefined) {
    throw new Error(`the ${node.plane} is not a face`);
  }
  if (fixed.length > 0) structure.push(declare(materials.of(fixed.join(';')), fixed));

  if (node.text !== undefined) {
    // the scene holds no words: a number of the counting sheet is drawn by the stylesheet
    if (!/^\d+$/.test(node.text)) throw new Error(`"${node.text}" is not a lane's number`);
    if (!laneNumbers.includes(node.text)) laneNumbers.push(node.text);
    structure.push(declare(`kps-n${node.text}`, []));
  }

  const classes = [...structure, ...toned, ...hooks];
  noPropertyTwice(classes, node);
  const children = node.children.flatMap((child) => elementsOf(child, bolt));
  return {
    tag: node.tag,
    ...(classes.length > 0 ? { classes: classes.join(' ') } : {}),
    ...(Object.keys(data).length > 0 ? { data } : {}),
    ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
    ...(children.length > 0 ? { children } : {}),
  };
}

// The classes of one element may be written in any order only if no two of them set the
// same property. `background` also sets every `background-...`.
const SHARED = {
  'kps-f': FACE,
  'kps-w': WRAPPER,
  'kps-hu': ['transform:x', 'visibility:x'],
  'kps-sd': ['opacity:x'],
  'kps-clip': ['clip-path:x'],
  'kps-wall': [...SHAPE, 'background-size', 'background-position'].map((name) => `${name}:x`),
  'kps-floor': [...SHAPE, 'background-size', 'background-position'].map((name) => `${name}:x`),
};
for (const [name, declarations] of Object.entries(SHARED)) declare(name, declarations);

function noPropertyTwice(classes, node) {
  const set = new Map();
  for (const name of classes) {
    // the bolt's own rule is known only once a bolt was read
    const properties = name === 'kps-bolt' ? boltRule.map(propertyOf) : classProperties.get(name);
    if (properties === undefined) throw new Error(`the class ${name} has no rule`);
    for (const property of properties) {
      for (const [other, by] of set) {
        const clash =
          other === property ||
          (other === 'background' && property.startsWith('background-')) ||
          (property === 'background' && other.startsWith('background-'));
        if (clash) {
          throw new Error(
            `${name} and ${by} both set ${property} on one element: ${node.decl.join(';')}`,
          );
        }
      }
      set.set(property, name);
    }
  }
}

/** A camera root: one of the three steps the scene is drawn in. */
const camera = (name, nodes) => ({
  tag: 'div',
  classes: 'kps-cam',
  data: { 'data-cam': name },
  children: nodes.flatMap((node) => elementsOf(node, undefined)),
});

/** The part of the cabinet that hangs in a wrapper of the pose: its name, or undefined. */
const wrapperOf = (node) =>
  /transform:\{\{ v\.(\w+)\.t \}\}/.exec((node.decl ?? []).join(';'))?.[1];

/**
 * The order of the cabinet's parts in the document. Where every part has its own depth the
 * order should mean nothing, and in Chrome it does not. Firefox sorts faces that are cut by
 * others in the order it is given them, and in the design's order it drew the fronts of the
 * upper two drawers over their own handles. With this order, found by comparing Firefox with
 * Chrome picture by picture, it draws them all.
 */
const CABINET_ORDER = 'sl sr bt bk wt dr hp1 el dv hp2 d2 s1 s2 d1 sm s3 d3'.split(' ');

/** The same node with its parts in `CABINET_ORDER`, and a drawer's top edge before its front. */
function sortable(node) {
  if (wrapperOf(node) !== 'cab') return node;
  const parts = new Map(node.children.map((part) => [wrapperOf(part), part]));
  if (parts.size !== CABINET_ORDER.length || !CABINET_ORDER.every((name) => parts.has(name))) {
    throw new Error(`The cabinet is made of ${[...parts.keys()].join(' ')}`);
  }
  return {
    ...node,
    children: CABINET_ORDER.map((name) => {
      const part = parts.get(name);
      if (name !== 'd2') return part;
      const [front, top, ...rest] = part.children;
      return { ...part, children: [top, front, ...rest] };
    }),
  };
}

/**
 * What stands in `.kps-scene`, in the order it is drawn: the room, the first scrim, the
 * cabinet and the wall's things, what stands in front, the second scrim. The labels come
 * after it; the page writes them, because their words are the page's.
 */
const SCENE = [
  camera('room', SCENE_DEF.room),
  { tag: 'div', classes: 'kps-scrim-a' },
  camera('objects', SCENE_DEF.objects.map(sortable)),
  camera('front', SCENE_DEF.front),
  { tag: 'div', classes: 'kps-scrim-b' },
];

// ---------- the definition held against the pose ----------

{
  const twice = found.wrappers.filter((name, i) => found.wrappers.indexOf(name) !== i);
  const missing = WRAPPERS.filter((name) => !found.wrappers.includes(name));
  const strange = found.wrappers.filter((name) => !WRAPPERS.includes(name));
  if (twice.length + missing.length + strange.length > 0) {
    throw new Error(
      `The definition's wrappers are not the pose's: twice ${twice.join(' ')}; missing ${missing.join(' ')}; unknown ${strange.join(' ')}`,
    );
  }
  const unused = SHADOWS.filter((name) => !found.shadows.has(name));
  if (unused.length > 0) throw new Error(`no element for the shadows ${unused.join(' ')}`);
  if (found.bolts !== BOLT_COUNT) throw new Error(`${found.bolts} bolts, not ${BOLT_COUNT}`);
  if (found.clips !== 1) throw new Error(`${found.clips} hoses, not one`);
  if (found.looseCups.size !== 1) throw new Error('the loose cups do not stand alike');
  if (planes.wall === undefined || planes.floor === undefined) {
    throw new Error('the room needs a wall and a floor');
  }

  // What the stylesheet cannot say for one camera only, or says in one way only.
  const { compact, wide } = OPENING;
  for (const pose of [compact, wide]) {
    if (Object.values(pose.tones).some((tone) => tone !== 'on')) {
      throw new Error('the story opens with a fitting out of focus: the stylesheet opens them lit');
    }
    if (Object.values(pose.shadows).some((opacity) => opacity !== 0)) {
      throw new Error('the story opens with a shadow: the stylesheet opens without any');
    }
  }
  if (compact.hoseClip !== wide.hoseClip || compact.looseCups !== wide.looseCups) {
    throw new Error('the hose or the loose cups open differently through the two cameras');
  }
  if (compact.labels.some((label) => label.visible)) {
    throw new Error('the compact story opens with a label: this script writes none for it');
  }
  if (compact.guides.some((guide) => guide.visible)) {
    throw new Error('the compact story opens with a guide: this script writes none for it');
  }
}

// ---------- how much wall and floor a window can show ----------

/**
 * The ray along which a point of the window is seen: where in the scene (x, y upwards, z) it
 * is after `t` of its way from the eye. It undoes what `projectorOf` of pose.ts does.
 */
function rayOf(cam, sx, sy) {
  const yaw = (cam[0] * Math.PI) / 180;
  const pitch = (-cam[1] * Math.PI) / 180;
  const at = (t) => {
    const x1 = (sx * t - cam[6]) / cam[2];
    const y2 = (sy * t - cam[7]) / cam[2];
    const z2 = (PERSPECTIVE * (1 - t)) / cam[2];
    const y = y2 * Math.cos(pitch) + z2 * Math.sin(pitch);
    const z1 = -y2 * Math.sin(pitch) + z2 * Math.cos(pitch);
    const x = x1 * Math.cos(yaw) - z1 * Math.sin(yaw);
    const z = x1 * Math.sin(yaw) + z1 * Math.cos(yaw);
    return [x + cam[3], cam[4] - y, z + cam[5]];
  };
  const from = at(0);
  const to = at(1);
  return (t) => from.map((start, i) => start + (to[i] - start) * t);
}

/** What a point of the window shows: the wall (z = 0) or the floor (y = 0), and where on it. */
function seenAt(cam, sx, sy) {
  const ray = rayOf(cam, sx, sy);
  const [x0, y0, z0] = ray(0);
  const [x1, y1, z1] = ray(1);
  const hits = [];
  // the wall stands on the floor: only what is at or above it counts, and the floor only in
  // front of the wall
  if (z1 !== z0) {
    const t = -z0 / (z1 - z0);
    const height = y0 + (y1 - y0) * t;
    if (t > 0 && height >= 0) hits.push({ t, on: 'wall', x: x0 + (x1 - x0) * t, reach: height });
  }
  if (y1 !== y0) {
    const t = -y0 / (y1 - y0);
    const depth = z0 + (z1 - z0) * t;
    if (t > 0 && depth >= 0) hits.push({ t, on: 'floor', x: x0 + (x1 - x0) * t, reach: depth });
  }
  return hits.sort((a, b) => a.t - b.t)[0];
}

/** The steps of p at which the room is measured: a hundred to a chapter. */
const MEASURED_STEPS = LAST_CHAPTER * 100;
/** How many points along each edge of a window are tried. */
const EDGE_POINTS = 96;
/** What a plane is given beyond the outermost point found, at least; then it is rounded up. */
const PLANE_MARGIN = 0.5;
const PLANE_GRID = 0.5;

/**
 * The part of the wall and of the floor that the compact camera shows through these windows
 * at any moment of the story. What a window shows of a plane is bounded by what its edge
 * shows, so the edges are tried.
 */
function roomSeenThrough(windows) {
  const seen = {
    wall: { left: Infinity, right: -Infinity, reach: 0 },
    floor: { left: Infinity, right: -Infinity, reach: 0 },
  };
  for (let step = 0; step <= MEASURED_STEPS; step += 1) {
    const cam = cameraAt((step * LAST_CHAPTER) / MEASURED_STEPS, 'compact');
    for (const [width, height] of windows) {
      const top = -COMPACT_ANCHOR * height;
      for (let i = 0; i <= EDGE_POINTS; i += 1) {
        const across = -width / 2 + (width * i) / EDGE_POINTS;
        const down = top + (height * i) / EDGE_POINTS;
        const edge = [
          [across, top],
          [across, top + height],
          [-width / 2, down],
          [width / 2, down],
        ];
        for (const [sx, sy] of edge) {
          const hit = seenAt(cam, sx, sy);
          if (hit === undefined) {
            throw new Error(`a window ${width} em by ${height} em sees past the room`);
          }
          const plane = seen[hit.on];
          plane.left = Math.min(plane.left, hit.x);
          plane.right = Math.max(plane.right, hit.x);
          plane.reach = Math.max(plane.reach, hit.reach);
        }
      }
    }
  }
  const outwards = (x, sign) =>
    sign * Math.ceil((sign * x + PLANE_MARGIN) / PLANE_GRID - 1e-9) * PLANE_GRID;
  return Object.fromEntries(
    Object.entries(seen).map(([kind, plane]) => [
      kind,
      {
        left: outwards(plane.left, -1),
        right: outwards(plane.right, 1),
        reach: outwards(plane.reach, 1),
      },
    ]),
  );
}

/**
 * A plane of the room in another size: from `left` to `right`, and `reach` em up the wall or
 * out over the floor. The light and the pegboard's holes stay where they are in the scene.
 */
function fitted(plane, { left, right, reach }) {
  const wall = plane.kind === 'wall';
  const within = (value, period) => ((value % period) + period) % period;
  const sizes = plane.layers.map(({ size }) =>
    // the floor's shade is drawn over its whole depth as designed, whatever depth is drawn here
    size.map((length, i) => (length === '100%' && i === 1 ? `${n(plane.height)}em` : length)),
  );
  const positions = plane.layers.map(({ size, position, repeats }, i) => {
    const moved = [
      // a layer as wide as its plane is the same all the way across: it has no place to keep
      size[0] === '100%' ? position[0] : position[0] + plane.left - left,
      wall ? position[1] - (plane.height - reach) : position[1],
    ];
    return moved.map((length, axis) => {
      const kept = repeats ? within(length, emOf(sizes[i][axis])) : length;
      return kept === 0 ? '0' : `${n(kept)}em`;
    });
  });
  return [
    `width:${n(right - left)}em`,
    `height:${n(reach)}em`,
    wall
      ? `transform:translate3d(${n(left)}em,${n(-reach)}em,0)`
      : `transform:translate3d(${n(left)}em,0,0) rotateX(90deg)`,
    `background-size:${sizes.map((size) => size.join(' ')).join(',')}`,
    `background-position:${positions.map((position) => position.join(' ')).join(',')}`,
  ];
}

/** The rules of the two planes for one size of room. */
function roomRules(windows, scope = '') {
  const seen = roomSeenThrough(windows);
  return ['wall', 'floor'].map((kind) =>
    rule(`${scope}.kps-${kind}`, fitted(planes[kind], seen[kind])),
  );
}

// ---------- the labels and the guides ----------

/** A label of the page, by its id. */
const labelled = (id) => `.kps-lb[data-lb='${id}']`;

/** The declarations of an element of a label, without those the logic sets. */
function fixedOf(node, set) {
  const fixed = [];
  const bound = [];
  for (const declaration of node.decl) {
    if (declaration.includes('{{')) bound.push(propertyOf(declaration));
    else fixed.push(declaration);
  }
  if (bound.join(' ') !== set.join(' ')) {
    throw new Error(`a label sets ${bound.join(' ')} where this script expects ${set.join(' ')}`);
  }
  return fixed;
}

/** Text sizes of the design in rem, so that they follow the reader's own text size. */
const inRem = (declaration) =>
  declaration.replace(/^(font-size|line-height):(\d+)px$/, (_, property, px) => {
    return `${property}:${String(Number(px) / 16)}rem`;
  });

/** The one text a list of texts holds; a list that holds two is not what this script expects. */
function alike(texts, what) {
  const distinct = [...new Set(texts)];
  if (distinct.length !== 1) throw new Error(`${what} are not all alike: ${distinct.join(' | ')}`);
  return distinct[0].split(';');
}

function labelRules() {
  const definitions = SCENE_DEF.overlay.flatMap((group) => group.children);
  const guides = definitions.filter((node) => node.tag === 'span');
  const labels = definitions.filter((node) => node.tag === 'div');
  if (labels.length !== LABELS.length || labels.length !== LABEL_WORDS.length) {
    throw new Error('the labels of the definition are not the labels of the pose');
  }
  const ofKind = LABELS.filter((label) => label.kind !== undefined);
  const plain = (label) => !ofKind.includes(label);
  const each = (role, set) =>
    LABELS.map((label, i) => {
      const node = role === undefined ? labels[i] : labels[i].children[role];
      return fixedOf(node, set(label)).join(';');
    });

  const length = `calc(var(${LENGTH_PROPERTY}, 0) * 1em)`;
  const root = alike(
    each(undefined, () => ['transform', 'opacity', 'visibility']),
    'the labels',
  );
  const line = alike(
    each(0, () => ['width', 'transform']),
    'the leaders',
  );
  const dot = alike(
    each(1, (label) => (plain(label) ? [] : ['background'])).filter((_, i) => plain(LABELS[i])),
    'the dots',
  );
  const chip = alike(
    each(2, (label) => (plain(label) ? ['transform'] : ['transform', 'color', 'text-decoration']))
      .filter((_, i) => plain(LABELS[i]))
      .map((text) => text.split(';').map(inRem).join(';')),
    'the words',
  );
  const guide = alike(
    guides.map((node) => fixedOf(node, ['width', 'transform', 'visibility']).join(';')),
    'the guides',
  );
  if (!chip.includes(KIND_LABEL_LOOK.lit.words.split(';')[0])) {
    throw new Error('the words of a lit kind are not drawn as every other label is');
  }

  // Where the words stand at the end of their leader. A label without a place in the compact
  // layout is never shown there.
  const placed = (camera, place, scope = '') =>
    LABELS.filter((label, i) => {
      if (OPENING[camera].labels[i].place !== place) return false;
      return camera === 'wide' ? true : label.compact !== undefined;
    }).map((label) => `${scope}${labelled(label.id)} .kps-lb-chip`);
  const places = (camera, scope) =>
    ['centre', 'left', 'right'].flatMap((place) => {
      const selectors = placed(camera, place, scope);
      // beside the leader, to its right, is where the words stand unless a rule says otherwise
      if (selectors.length === 0 || (place === 'right' && camera === 'compact')) return [];
      return [rule(selectors.join(', '), [`transform:${CHIP_TRANSFORMS[place]}`])];
    });

  const base = [
    rule('.kps-labels', [
      'position:absolute',
      `left:${ANCHOR[0]}`,
      `top:${ANCHOR[1]}`,
      'width:0',
      'height:0',
    ]),
    rule('.kps-lb', [...root, 'opacity:0', 'visibility:hidden']),
    rule('.kps-lb-line', [...line, `width:${length}`]),
    rule('.kps-lb-dot', dot),
    rule('.kps-lb-end', ['position:absolute', 'left:0', 'top:0']),
    rule('.kps-lb-chip', [...chip, `transform:${CHIP_TRANSFORMS.right}`]),
    ...places('compact', ''),
    rule('.kps-gl', [...guide, `width:${length}`, 'visibility:hidden']),
    // a kind of fitting is lit, or the visitor's choice leaves it out: then its group is steel
    rule(ofKind.map((label) => `${labelled(label.id)} .kps-lb-dot`).join(', '), [
      KIND_LABEL_LOOK.lit.dot,
    ]),
    ...ofKind.flatMap((label) => {
      const group = GROUPS.find((name) => GROUP_KIND[name] === label.kind);
      const out = `.kps-scene[data-tone-${group}='steel'] ${labelled(label.id)}`;
      return [
        rule(`${out} .kps-lb-dot`, [KIND_LABEL_LOOK.out.dot]),
        rule(`${out} .kps-lb-chip`, KIND_LABEL_LOOK.out.words.split(';')),
      ];
    }),
  ];

  const scope = `${WIDE_SCENE} `;
  const opening = [
    ...OPENING.wide.guides.flatMap((pose, i) => {
      if (!pose.visible) return [];
      const style = guideStyle(pose);
      return [
        rule(`${scope}.kps-gl[data-gl='${i}']`, [
          `${LENGTH_PROPERTY}:${style.length}`,
          `transform:${style.transform}`,
          `visibility:${style.visibility}`,
        ]),
      ];
    }),
    ...OPENING.wide.labels.flatMap((pose) => {
      if (!pose.visible) return [];
      const style = labelStyle(pose);
      const label = `${scope}${labelled(pose.id)}`;
      return [
        rule(label, [
          `transform:${style.transform}`,
          `opacity:${style.opacity}`,
          `visibility:${style.visibility}`,
        ]),
        rule(`${label} .kps-lb-line`, [
          `${LENGTH_PROPERTY}:${style.length}`,
          `transform:${style.turn}`,
        ]),
        rule(`${label} .kps-lb-end`, [`transform:${style.end}`]),
      ];
    }),
  ];
  return { base, wide: places('wide', scope), opening };
}

// ---------- the stylesheet ----------

function styleSheet() {
  const part = ({ transform, visibility }) => [
    `transform:${transform}`,
    `visibility:${visibility}`,
  ];
  const same = (a, b) => a.transform === b.transform && a.visibility === b.visibility;
  const labels = labelRules();
  const toneOrder = (name) => {
    const { kind, group, level } = tones.get(name);
    return (
      Object.keys(TONE_KINDS).indexOf(kind) * 100 +
      GROUPS.indexOf(group) * 10 +
      LEVELS.indexOf(level)
    );
  };
  const toneValues = (tone, group) =>
    LEVELS.map((level) => `${toneProperty(group, level)}:${TONES[tone][level]}`);

  const lines = [
    `/*
 * Generated by scripts/make-landing-scene.mjs from scene-def.ts and pose.ts. Do not edit it by
 * hand: change the definition, the pose or the script, then run "npm run assets".
 *
 * The cabinet of the home page: every face as a class, and where every part stands when the
 * story opens (p = 0). That is what the page shows before its script runs, and without it.
 * scene.generated.ts holds the tree of elements that carries these classes.
 *
 * What the page's script changes, it finds by an attribute and sets as one property:
 *
 *   data-cam="room | objects | front"   transform (the same for all three)
 *   data-k="<part>"                     transform and visibility
 *   data-b="<0 to ${BOLT_COUNT - 1}>"                  transform and visibility
 *   data-sd="<shadow>"                  opacity (one name can stand on several elements)
 *   data-clip                           clip-path (the hose)
 *   data-hu                             visibility (the cup a hinge carries while on its own)
 *   data-tone-<group> on .kps-scene     "steel" or "hi"; without it the group is lit
 *
 * The page writes the labels itself, inside .kps-labels, after the guides:
 *
 *   <span class="kps-gl" data-gl="<n>"></span>
 *   <div class="kps-lb" data-lb="<id>">
 *     <span class="kps-lb-line"></span>
 *     <span class="kps-lb-dot"></span>
 *     <span class="kps-lb-end"><span class="kps-lb-chip">words</span></span>
 *   </div>
 *
 * and label-style.ts says what its script sets on them.
 *
 * What belongs to the layout and is in landing.css: the box of .kps-scene (it has to be a
 * positioned box) and its font-size, which is the scene's em; the two scrims; and the scene's
 * anchor, as --kps-ax and --kps-ay (a length or a share of that box; left alone: 50% and
 * ${String(Math.round(COMPACT_ANCHOR * 100))}%). The cameras hang at the anchor, the labels are measured from it and the eye looks at
 * it: all three read the same two properties here.
 */`,
    '',
    '/* --- The scene: its depth, and the colours of the fittings while they are lit --- */',
    rule('.kps-scene', [
      `perspective:${PERSPECTIVE}em`,
      `perspective-origin:${ANCHOR.join(' ')}`,
      ...GROUPS.flatMap((group) => toneValues('on', group)),
    ]),
    '',
    '/* A group out of focus, and the flash after a choice */',
    ...['steel', 'hi'].flatMap((tone) =>
      GROUPS.map((group) =>
        rule(`.kps-scene[data-tone-${group}='${tone}']`, toneValues(tone, group)),
      ),
    ),
    ...[...tones.keys()]
      .sort((a, b) => toneOrder(a) - toneOrder(b))
      .map((name) => {
        const { kind, group, level } = tones.get(name);
        const property = TONE_KINDS[kind];
        return rule(`.${name}`, [
          `${property}:var(${toneProperty(group, level)})`,
          `transition:${property} .3s`,
        ]);
      }),
    '',
    '/* --- What every element of a kind shares --- */',
    rule('.kps-cam', [
      'position:absolute',
      `left:${ANCHOR[0]}`,
      `top:${ANCHOR[1]}`,
      'transform-style:preserve-3d',
      `transform:${OPENING.compact.camera}`,
    ]),
    rule('.kps-w', WRAPPER),
    rule('.kps-f', FACE),
    rule('.kps-bolt', boltRule),
    rule('.kps-hu', [...found.looseCups, `visibility:${OPENING.compact.looseCups}`]),
    rule('.kps-sd', ['opacity:0']),
    rule('.kps-clip', [`clip-path:${OPENING.compact.hoseClip}`]),
    '',
    '/* --- The room: as much wall and floor as a narrow window can show at any moment --- */',
    ...roomRules(NARROW_ROOM),
    '',
    '/* ... and as much as any window of the compact layout can show */',
    ...media(BROAD_QUERY, roomRules(BROAD_ROOM)),
    '',
    '/* --- Where each face is, and how large --- */',
    ...faces.entries().map(([text, name]) => rule(`.${name}`, text.split(';'))),
    '',
    '/* --- What each face is made of --- */',
    ...materials.entries().map(([text, name]) => rule(`.${name}`, text.split(';'))),
    '',
    '/* --- The numbers of the counting sheet --- */',
    ...laneNumbers.map((number) => rule(`.kps-n${number}::after`, [`content:'${number}'`])),
    '',
    '/* --- The opening: where every part stands at p = 0 --- */',
    ...WRAPPERS.map((name) => rule(`.kps-w-${name}`, part(OPENING.compact.wrappers[name]))),
    ...OPENING.compact.bolts.map((bolt, i) => rule(`.kps-b${i}`, part(bolt))),
    '',
    '/* --- Labels and guides: there, and not shown until the script or a rule below shows them --- */',
    ...labels.base,
    '',
    '/* --- The wide layout: its camera, the room as designed, and what differs in the opening --- */',
    ...media(WIDE_QUERY, [
      rule(`${WIDE_SCENE} .kps-cam`, [`transform:${OPENING.wide.camera}`]),
      rule(`${WIDE_SCENE} .kps-wall`, planes.wall.designed),
      rule(`${WIDE_SCENE} .kps-floor`, planes.floor.designed),
      ...WRAPPERS.filter(
        (name) => !same(OPENING.compact.wrappers[name], OPENING.wide.wrappers[name]),
      ).map((name) => rule(`${WIDE_SCENE} .kps-w-${name}`, part(OPENING.wide.wrappers[name]))),
      ...OPENING.wide.bolts.flatMap((bolt, i) =>
        same(bolt, OPENING.compact.bolts[i]) ? [] : [rule(`${WIDE_SCENE} .kps-b${i}`, part(bolt))],
      ),
      ...labels.wide,
    ]),
    '',
    '/* --- The labels and guides of the wide opening, where there is room for their words --- */',
    ...media(LABELS_QUERY, labels.opening),
  ];
  return lines.join('\n');
}

// ---------- the tree as a file ----------

/** A value as TypeScript source. Prettier lays it out afterwards. */
function literal(value) {
  if (typeof value === 'string') {
    return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
  }
  if (Array.isArray(value)) return `[${value.map(literal).join(',')}]`;
  return `{${Object.entries(value)
    .map(([key, part]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : literal(key)}:${literal(part)}`)
    .join(',')}}`;
}

function treeFile() {
  const labels = LABEL_WORDS.map(([id, words]) =>
    words === null || WORDS_FROM_THE_STORE.includes(id) ? { id } : { id, words },
  );
  return `// Generated by scripts/make-landing-scene.mjs from scene-def.ts. Do not edit it by hand:
// change the definition or the script, then run "npm run assets".
//
// The cabinet of the home page as a tree of elements. The tree holds names only: the tag of
// each element, its classes (scene.generated.css says what they mean), the attributes by which
// the page's script finds what it moves, and the attributes of the drawings. It holds no style
// and no words. After it comes the list of the labels, with the words the design gives them.

/** By which attribute the page's script finds an element that it moves or colours. */
export interface SceneHooks {
  /** A camera root, one of the three steps the scene is drawn in: room, objects, front. */
  readonly 'data-cam'?: string;
  /** A part that moves as one, by its name in the pose. */
  readonly 'data-k'?: string;
  /** A bolt, by its place in the pose's list. */
  readonly 'data-b'?: string;
  /** What lies dark on a surface, by its name in the pose. One name can be on several. */
  readonly 'data-sd'?: string;
  /** The hose, which the pose draws by cutting it. */
  readonly 'data-clip'?: string;
  /** The cup a hinge carries while it is on its own. */
  readonly 'data-hu'?: string;
}

/** The attributes of a drawing, by the names React gives them. */
export interface SceneAttributes {
${[...new Set(Object.values(REACT_NAMES))].map((name) => `  readonly ${name}?: string;`).join('\n')}
}

/** One element of the scene. */
export interface SceneNode {
  readonly tag: 'div' | 'span' | 'svg' | 'path' | 'circle' | 'use';
  /** Its classes, with one space between them. */
  readonly classes?: string;
  readonly data?: SceneHooks;
  readonly attrs?: SceneAttributes;
  readonly children?: readonly SceneNode[];
}

/**
 * A leader label of the scene, in the order of the pose's list. \`words\` is what the design
 * calls the part; a label without it takes its words from the store (the pack, and the six
 * kinds of fitting of the last chapter).
 */
export interface SceneLabel {
  readonly id: string;
  readonly words?: string;
}

/**
 * What stands in the scene, in the order it is drawn: the room, the first scrim, the cabinet
 * with the things on the wall, what stands in front of them, the second scrim. The labels
 * come after these.
 */
export const SCENE: readonly SceneNode[] = ${literal(SCENE)};

export const SCENE_LABELS: readonly SceneLabel[] = ${literal(labels)};
`;
}

// ---------- writing and checking ----------

/** The two files as this script makes them, laid out by the repository's Prettier. */
async function made() {
  const files = [
    [CSS_FILE, styleSheet()],
    [TS_FILE, treeFile()],
  ];
  return Promise.all(
    files.map(async ([file, text]) => {
      const path = resolve(ROOT, file);
      const options = (await prettier.resolveConfig(path, { editorconfig: true })) ?? {};
      return [file, await prettier.format(text, { ...options, filepath: path })];
    }),
  );
}

/** A file's text with the line ends of the repository, whatever the disk gave it. */
const read = (file) => readFileSync(resolve(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

async function check() {
  const problems = [];
  for (const [file, text] of await made()) {
    if (!existsSync(resolve(ROOT, file))) {
      problems.push(`${file} is missing.`);
    } else if (read(file) !== text) {
      problems.push(`${file} is not what the scene's definition and its pose make.`);
    }
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error('Run "npm run assets" to rebuild them.');
    process.exit(1);
  }
  console.log("The generated scene files match the scene's definition and its pose.");
}

if (process.argv.includes('--check')) {
  await check();
} else {
  for (const [file, text] of await made()) {
    // a file that is already right is left alone, so that nothing watching it starts work
    if (existsSync(resolve(ROOT, file)) && read(file) === text) {
      console.log(`Unchanged ${file}`);
    } else {
      writeFileSync(resolve(ROOT, file), text);
      console.log(`Wrote ${file}`);
    }
  }
}
