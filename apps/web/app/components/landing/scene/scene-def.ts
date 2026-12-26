// The cabinet of the home page as a definition: every panel, fitting and bolt, and how they
// are put together.
//
// This is the scene of the approved design, ported from docs/design/landing/build.cjs.txt
// (lines 9 to 386). The helpers, their names, the measures and the order of the parts are the
// designer's, so that the two files can be read side by side. The one difference: where the
// design's helpers put markup together as text, these give back nodes. `markupOf` writes a node
// out again as the design wrote it, and `scene-def.spec.ts` holds the result against the
// designer's finished page, to the letter.
//
// A value that the page's script sets (where a part stands, whether it shows, the tone of a
// fitting) is left in the design's own form, a name between two pairs of braces: for example
// `{{ v.sl.t }}` for the place of the left side panel. The names are those of the pose
// (`pose.ts`). scripts/make-landing-scene.mjs turns each of them into a hook for the script and
// a class of the stylesheet, and every other declaration into classes.
//
// No page imports this file: what ships is `scene.generated.ts` and `scene.generated.css`, which
// the script writes from it (`npm run assets`). Node runs it as it stands: erasable TypeScript
// only, imports with the `.ts` extension, never `~/`.
import {
  BOLT_COUNT,
  DOOR_OPEN,
  FRONT_THICKNESS,
  type Group,
  type ShadowName,
  type WrapperName,
} from './pose.ts';

// ---------- what a definition is made of ----------

/** One element of the scene. */
export interface DefElement {
  readonly tag: 'div' | 'span' | 'svg' | 'path' | 'circle' | 'use';
  /** Its attributes but for the styles, in the design's order. */
  readonly attrs: readonly (readonly [name: string, value: string])[];
  /** Its own styles, one `property:value` each, in the design's order. */
  readonly decl: readonly string[];
  readonly children: readonly DefNode[];
  /** Words in the element: the number of a lane, the words of a label. */
  readonly text?: string;
  /** True where the design's markup gives each child a line of its own (every wrapper). */
  readonly lines?: boolean;
  /**
   * For the two planes of the room. The design draws them far larger than a small screen can
   * show, so the script fits them again for the compact layout and needs to know them.
   */
  readonly plane?: 'wall' | 'floor';
}

/** The same element many times over, one for each entry of a list of the pose: the bolts. */
export interface DefEach {
  readonly tag: 'each';
  readonly list: string;
  readonly as: string;
  readonly count: number;
  readonly children: readonly [DefElement];
}

/** Elements that the design draws only while a switch of its logic is on: labels and guides. */
export interface DefWhen {
  readonly tag: 'when';
  readonly flag: string;
  /** Whether the switch is on in the opening. */
  readonly first: boolean;
  readonly children: readonly DefNode[];
}

export type DefNode = DefElement | DefEach | DefWhen;

/** `l`: light, for a top. `m`: mid, for a front. `d`: dark, for a side. */
export type ToneLevel = 'l' | 'm' | 'd';

type Attrs = readonly (readonly [name: string, value: string])[];

/** Several declarations written as one text, taken apart. */
function declsOf(text: string): string[] {
  const list = text.split(';');
  for (const item of list) {
    if (!/^[a-z-]+:.+$/.test(item)) throw new Error(`"${item}" is not a declaration`);
  }
  return list;
}

function el(
  tag: DefElement['tag'],
  attrs: Attrs,
  decl: string,
  children: readonly DefNode[] = [],
  more: { readonly text?: string; readonly plane?: 'wall' | 'floor' } = {},
): DefElement {
  return { tag, attrs, decl: decl === '' ? [] : declsOf(decl), children, ...more };
}

const n = (x: number): string => String(Number(x.toFixed(3)));

// Plywood edge: layers across the thickness, with one light veneer in the middle.
const PLY5 = ['#b98d57', '#8a6238', '#f1dfbd', '#8a6238', '#b98d57'];
const PLY7 = ['#b98d57', '#8a6238', '#f1dfbd', '#8a6238', '#f1dfbd', '#8a6238', '#b98d57'];
function edge(dir: string, layers: readonly string[] = PLY5): string {
  const out = layers.map(
    (c, i) =>
      `${c} ${Number(((i * 100) / layers.length).toFixed(1))}% ${Number((((i + 1) * 100) / layers.length).toFixed(1))}%`,
  );
  return `background:linear-gradient(${dir},${out.join(',')})`;
}
// A faint grain for the large faces (dir is the direction across the grain).
const grain = (dir: string): string =>
  `repeating-linear-gradient(${dir},rgba(138,98,56,0) 0 0.46em,rgba(138,98,56,.04) 0.46em 0.5em,rgba(138,98,56,0) 0.5em 1.12em,rgba(138,98,56,.03) 1.12em 1.18em,rgba(138,98,56,0) 1.18em 1.7em)`;
const shade = (base: string, dir: string, a: number, b: number, g?: string): string =>
  `background-color:${base};background-image:linear-gradient(${dir},rgba(138,98,56,${a}),rgba(138,98,56,${b}))${g === undefined ? '' : ',' + grain(g)}`;
const lit = (base: string, dir: string, a: number, b: number, g?: string): string =>
  `background-color:${base};background-image:linear-gradient(${dir},rgba(255,255,255,${a}),rgba(255,255,255,${b}))${g === undefined ? '' : ',' + grain(g)}`;
// A fitting's colour comes from the pose: l = light (top), m = mid (front), d = dark (side).
const fc = (group: Group, tone: ToneLevel): string =>
  `background-color:{{ c.${group}.${tone} }};transition:background-color .3s`;
// The front of a round pipe: lit along one side, shaded along the other.
const round = (dir: string): string =>
  `background-image:linear-gradient(${dir},rgba(255,255,255,.34) 0 24%,rgba(255,255,255,0) 24% 66%,rgba(6,40,45,.26) 66%)`;

type FaceKind = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

// Where a face of a box sits. (x, y, z) is the box's left, bottom, back corner in em, y
// measured upwards.
function place(
  kind: FaceKind,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
): readonly [width: number, height: number, transform: string] {
  const top = -(y + h);
  if (kind === 'front') return [w, h, `translate3d(${n(x)}em,${n(top)}em,${n(z + d)}em)`];
  if (kind === 'back') {
    return [w, h, `translate3d(${n(x + w)}em,${n(top)}em,${n(z)}em) rotateY(180deg)`];
  }
  if (kind === 'left') {
    return [d, h, `translate3d(${n(x)}em,${n(top)}em,${n(z)}em) rotateY(-90deg)`];
  }
  if (kind === 'right') {
    return [d, h, `translate3d(${n(x + w)}em,${n(top)}em,${n(z + d)}em) rotateY(90deg)`];
  }
  if (kind === 'top') return [w, d, `translate3d(${n(x)}em,${n(top)}em,${n(z)}em) rotateX(90deg)`];
  return [w, d, `translate3d(${n(x)}em,${n(-y)}em,${n(z + d)}em) rotateX(-90deg)`];
}
/** The styles every face begins with: laid at the origin of what it hangs in, then placed. */
const placed = (W: number, H: number, tf: string): string =>
  `position:absolute;left:0;top:0;width:${n(W)}em;height:${n(H)}em;transform-origin:0 0;transform:${tf}`;
function face(
  kind: FaceKind,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  bg: string,
  more?: string,
): DefElement {
  const [W, H, tf] = place(kind, x, y, z, w, h, d);
  return el('div', [], `${placed(W, H, tf)};${bg}${more === undefined ? '' : ';' + more}`);
}
// A drawing on a face.
function art(
  kind: FaceKind,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  box: string,
  inner: readonly DefNode[],
): DefElement {
  const [W, H, tf] = place(kind, x, y, z, w, h, d);
  return el('svg', [['viewBox', `0 0 ${box}`]], placed(W, H, tf), inner);
}
/** A part that the pose moves as one: what is in it hangs in it. */
const wrap = (name: WrapperName, inner: readonly (DefNode | readonly DefNode[])[]): DefElement => ({
  ...el(
    'div',
    [],
    `position:absolute;left:0;top:0;transform-style:preserve-3d;transform:{{ v.${name}.t }};visibility:{{ v.${name}.vis }}`,
    inner.flat(),
  ),
  lines: true,
});
// A box of a fitting: the three faces the camera can see (front, top, left).
const fit3 = (
  g: Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  kinds: readonly FaceKind[] = ['front', 'top', 'left'],
): DefElement[] =>
  kinds.map((k) => face(k, x, y, z, w, h, d, fc(g, k === 'top' ? 'l' : k === 'left' ? 'd' : 'm')));

// ---------- the cabinet ----------
const T = 0.3; // board thickness of the carcass
const FT = FRONT_THICKNESS; // thickness of the door and the drawer fronts
const W = 9;

const sideL = wrap('sl', [
  face('left', 0, 0, 0, T, 8.2, 5.4, shade('#cfae7c', '90deg', 0.3, 0, '180deg')),
  face('front', 0, 0, 0, T, 8.2, 5.4, edge('90deg')),
  face('top', 0, 0, 0, T, 8.2, 5.4, edge('90deg')),
]);
const sideR = wrap('sr', [
  face('left', 0, 0, 0, T, 8.2, 5.4, shade('#cfae7c', '90deg', 0.6, 0.15)),
  face('front', 0, 0, 0, T, 8.2, 5.4, edge('90deg')),
  face('top', 0, 0, 0, T, 8.2, 5.4, edge('90deg')),
]);
const bottom = wrap('bt', [
  face('top', 0, 0, 0, W - 2 * T, T, 5.4, shade('#e7cfa4', '180deg', 0.55, 0.1)),
  face('front', 0, 0, 0, W - 2 * T, T, 5.4, edge('180deg')),
  face('left', 0, 0, 0, W - 2 * T, T, 5.4, edge('180deg')),
  // the kick board, set back under the front
  face('front', 0, -1, 4.86, W - 2 * T, 1, 0, 'background:linear-gradient(180deg,#00323a,#06282d)'),
  face('left', 0, -1, 0, W - 2 * T, 1, 4.86, 'background:#06282d'),
]);
const back = wrap('bk', [
  face('front', 0, 0, 0, W - 2 * T, 6.9, 0.2, shade('#cfae7c', '180deg', 0.25, 0.6)),
  face('top', 0, 0, 0, W - 2 * T, 6.9, 0.2, edge('180deg')),
]);
const divider = wrap('dv', [
  face('left', 0, 0, 0, T, 6.9, 5.2, shade('#cfae7c', '90deg', 0.6, 0.15)),
  face('front', 0, 0, 0, T, 6.9, 5.2, edge('90deg')),
  face('top', 0, 0, 0, T, 6.9, 5.2, edge('90deg')),
]);

// ---------- concealed hinge ----------
/** A stroke of a drawing in the colour of a fitting, which the pose changes. */
const TURNS_FILL = 'transition:fill .3s';
const TURNS_STROKE = 'transition:stroke .3s';
// The cup with its flange, as it shows on the inside of the door. The arm leaves the cup
// towards the hinge side.
const FLANGE: readonly DefElement[] = [
  el(
    'path',
    [
      ['d', 'M12 4H58a8 8 0 0 1 8 8V68a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8z'],
      ['fill', '{{ c.hinge.m }}'],
    ],
    TURNS_FILL,
  ),
  el(
    'circle',
    [
      ['cx', '35'],
      ['cy', '40'],
      ['r', '23'],
      ['fill', '{{ c.hinge.d }}'],
    ],
    TURNS_FILL,
  ),
  el(
    'circle',
    [
      ['cx', '35'],
      ['cy', '40'],
      ['r', '23'],
      ['fill', 'none'],
      ['stroke', '{{ c.hinge.l }}'],
      ['stroke-width', '4'],
    ],
    TURNS_STROKE,
  ),
  el(
    'path',
    [
      ['d', 'M0 29H38V51H0z'],
      ['fill', '{{ c.hinge.l }}'],
    ],
    TURNS_FILL,
  ),
  el(
    'path',
    [
      ['d', 'M35 9a4 4 0 1 0 .1 0zM35 63a4 4 0 1 0 .1 0z'],
      ['fill', '#06282d'],
      ['fill-opacity', '.55'],
    ],
    '',
  ),
];
// The mounting plate on the cabinet side: a cross with a screw in each wing.
const PLATE: readonly DefElement[] = [
  el(
    'path',
    [
      ['d', 'M0 22H38V0H78V22H115V62H78V84H38V62H0z'],
      ['fill', '{{ c.hinge.d }}'],
    ],
    TURNS_FILL,
  ),
  el(
    'path',
    [
      ['d', 'M58 6a5 5 0 1 0 .1 0zM58 68a5 5 0 1 0 .1 0z'],
      ['fill', '#06282d'],
      ['fill-opacity', '.6'],
    ],
    '',
  ),
];
const OA = DOOR_OPEN; // how far the door stands open at rest, in degrees
// On the door: origin is the centre of the cup on the door's inner face.
const cup = (name: WrapperName): DefElement =>
  wrap(name, [art('back', -0.35, -0.4, -0.02, 0.7, 0.8, 0, '70 80', FLANGE)]);
// On the carcass: origin is the front edge of the side panel's inner face, at the hinge's
// height.
const hinge = (i: 1 | 2): DefElement =>
  wrap(`hp${i}`, [
    art('left', -0.02, -0.42, -1.5, 0, 0.84, 1.15, '115 84', PLATE),
    wrap(`ha${i}`, [
      // the arm, with its crank towards the cup
      fit3('hinge', -0.3, -0.17, -1.35, 0.26, 0.34, 1.9),
      fit3('hinge', -0.04, -0.17, 0.33, 0.46, 0.34, 0.22, ['front', 'top']),
      // the cup while the hinge is on its own (before the door takes it)
      el(
        'div',
        [],
        `position:absolute;left:0;top:0;transform-style:preserve-3d;transform:translate3d(0.28em,0,0.02em) rotateY(${OA}deg);visibility:{{ v.hu.vis }}`,
        [art('back', -0.97, -0.4, -0.02, 0.7, 0.8, 0, '70 80', FLANGE)],
      ),
    ]),
  ]);

// Bar handle. Origin: one end of the bar on the front it is fixed to.
const handleH = (name: WrapperName, g: Group): DefElement =>
  wrap(name, [
    fit3(g, 0, 0, 0.34, 1.9, 0.18, 0.18),
    fit3(g, 0.16, 0, 0, 0.18, 0.18, 0.34, ['left', 'top']),
    fit3(g, 1.56, 0, 0, 0.18, 0.18, 0.34, ['left', 'top']),
  ]);
const handleV = (name: WrapperName, g: Group): DefElement =>
  wrap(name, [
    fit3(g, 0, 0, 0.34, 0.18, 1.9, 0.18),
    fit3(g, 0, 0.16, 0, 0.18, 0.18, 0.34, ['left', 'top']),
    fit3(g, 0, 1.56, 0, 0.18, 0.18, 0.34, ['left', 'top']),
  ]);

const DW = 4.46;
// What lies dark on a front (x, y from the wrapper's origin, y upwards): shown by its opacity,
// which the pose sets.
const cast = (
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  hole: ShadowName,
): DefElement =>
  el(
    'div',
    [],
    `position:absolute;left:0;top:0;width:${n(w)}em;height:${n(h)}em;transform-origin:0 0;transform:translate3d(${n(x)}em,${n(-(y + h))}em,${n(FT + 0.012)}em);background:${bg};opacity:{{ sd.${hole} }}`,
  );
const DARK = '108,74,38';
const door = wrap('dr', [
  face('front', -DW, 0, 0, DW, 7.16, FT, lit('#e7cfa4', '180deg', 0.16, 0, '90deg')),
  // what the open drawers beside the door keep the light from: one soft shape that starts at
  // the door's edge, a piece for each drawer, kept inside the door's outline
  el(
    'div',
    [],
    `position:absolute;left:0;top:0;width:3.3em;height:5.1em;overflow:hidden;transform-origin:0 0;transform:translate3d(${n(-DW)}em,-7.16em,${n(FT + 0.012)}em)`,
    [
      el('div', [], 'position:absolute;left:0;top:0;width:100%;height:100%;filter:blur(0.15em)', [
        el(
          'div',
          [],
          `position:absolute;left:-0.5em;top:-0.5em;width:3em;height:2.5em;background:rgba(${DARK},.56);opacity:{{ sd.dt }}`,
        ),
        el(
          'div',
          [],
          `position:absolute;left:-0.5em;top:2em;width:1.75em;height:2.75em;background:rgba(${DARK},.56);opacity:{{ sd.dm }}`,
        ),
      ]),
    ],
  ),
  face('back', -DW, 0, 0, DW, 7.16, FT, shade('#cfae7c', '180deg', 0.05, 0.3)),
  face('left', -DW, 0, 0, DW, 7.16, FT, edge('90deg')),
  face('top', -DW, 0, 0, DW, 7.16, FT, edge('180deg')),
  cup('hc1'),
  cup('hc2'),
  handleV('hd', 'pull'),
]);

// Drawer slide: a rail with a ball race along it.
const RACE =
  'background-image:radial-gradient(circle,rgba(255,255,255,.7) 0 0.045em,rgba(255,255,255,0) 0.06em),linear-gradient(180deg,rgba(6,40,45,0) 0 30%,rgba(6,40,45,.36) 30% 70%,rgba(6,40,45,0) 70%);background-size:0.3em 100%,100% 100%;background-position:0 50%,0 0;background-repeat:repeat-x,no-repeat';
const slideFace = (tone: ToneLevel): string => fc('slide', tone);

function drawer(
  name: WrapperName,
  handle: WrapperName,
  fh: number,
  by: number,
  bh: number,
  full: boolean,
  extra: DefElement | null,
  under?: readonly [height: number, hole: ShadowName],
): DefElement {
  const bx = 0.46;
  const bw = 3.5;
  const bd = 4.9;
  const wl = 0.14;
  const out: DefElement[] = [
    face(
      'front',
      0,
      0,
      0,
      DW,
      fh,
      FT,
      lit('#e7cfa4', '180deg', 0.16, 0, '180deg'),
      'box-shadow:inset -0.05em 0 0 #b98d57',
    ),
    face('top', 0, 0, 0, DW, fh, FT, edge('180deg')),
    face('left', 0, 0, 0, DW, fh, FT, edge('90deg')),
    // the box behind the front
    face('left', bx, by, -bd, bw, bh, bd, shade('#cfae7c', '90deg', 0.3, 0.05)),
    face('left', bx + bw - wl, by, -bd, wl, bh, bd, shade('#cfae7c', '90deg', 0.6, 0.3)),
    face(
      'front',
      bx + wl,
      by + wl,
      -bd,
      bw - 2 * wl,
      bh - wl,
      wl,
      shade('#cfae7c', '180deg', 0.3, 0.6),
    ),
    face(
      'top',
      bx + wl,
      by,
      -bd + wl,
      bw - 2 * wl,
      wl,
      bd - wl,
      shade('#e7cfa4', '180deg', 0.45, 0.12),
    ),
  ];
  if (full) {
    out.push(
      face('top', bx, by, -bd, wl, bh, bd, edge('90deg')),
      face('top', bx + bw - wl, by, -bd, wl, bh, bd, edge('90deg')),
      face('top', bx + wl, by, -bd, bw - 2 * wl, bh, wl, edge('180deg')),
    );
  }
  // the slide's drawer member, on the box's side
  out.push(
    face('left', 0.3, by + 0.26, -4.8, 0.16, 0.54, 4.7, slideFace('m') + ';' + RACE),
    face('top', 0.3, by + 0.26, -4.8, 0.16, 0.54, 4.7, slideFace('l')),
  );
  // what the drawer above keeps the light from, when that one stands further out
  if (under !== undefined) {
    out.push(
      cast(
        0,
        fh - under[0],
        DW,
        under[0],
        `linear-gradient(180deg,rgba(${DARK},.62),rgba(${DARK},0))`,
        under[1],
      ),
    );
  }
  out.push(handleH(handle, 'handle'));
  if (extra !== null) out.push(extra);
  return wrap(name, out);
}

// Cutlery tray: floor, four walls, three long dividers and one across.
const tray = wrap('tr', [
  face('top', 0, 0, 0, 3.1, 0.04, 3.9, fc('tray', 'l')),
  face('front', 0, 0, 0, 3.1, 0.44, 0.05, fc('tray', 'm')),
  face('front', 0, 0, 3.85, 3.1, 0.44, 0.05, fc('tray', 'm')),
  face('left', 0, 0, 0, 0.05, 0.44, 3.9, fc('tray', 'd')),
  face('left', 3.05, 0, 0, 0.05, 0.44, 3.9, fc('tray', 'd')),
  face('left', 0.78, 0, 0, 0.05, 0.44, 2.8, fc('tray', 'd')),
  face('left', 1.55, 0, 0, 0.05, 0.44, 2.8, fc('tray', 'd')),
  face('left', 2.32, 0, 0, 0.05, 0.44, 2.8, fc('tray', 'd')),
  face('front', 0, 0, 2.75, 3.1, 0.44, 0.05, fc('tray', 'm')),
]);

const d1 = drawer('d1', 'g1', 1.6, 0.22, 1.08, true, tray);
const d2 = drawer('d2', 'g2', 2.74, 0.3, 1.9, true, null, [1.25, 'f2']);
const d3 = drawer('d3', 'g3', 2.74, 0.3, 1.9, false, null, [0.85, 'f3']);

// The slide's cabinet member, on the divider. Origin: its back, lower, left corner.
const slide = (name: WrapperName): DefElement =>
  wrap(name, [
    face('left', 0, 0, 0, 0.16, 0.54, 4.8, slideFace('m') + ';' + RACE),
    face('top', 0, 0, 0, 0.16, 0.54, 4.8, slideFace('l')),
    face('front', 0, 0, 0, 0.16, 0.54, 4.8, slideFace('l')),
  ]);
// The middle stage of the top drawer's slide: it shows between cabinet and drawer when the
// drawer is out.
const slideMid = wrap('sm', [
  face(
    'left',
    0,
    0,
    0,
    0.03,
    0.74,
    4.7,
    slideFace('d') +
      ';background-image:linear-gradient(180deg,rgba(255,255,255,.28) 0 12%,rgba(255,255,255,0) 12% 88%,rgba(6,40,45,.3) 88%)',
  ),
  face('top', 0, 0, 0, 0.16, 0.74, 4.7, slideFace('l')),
  face('front', 0, 0, 0, 0.16, 0.74, 4.7, slideFace('l')),
]);

// Worktop with the sink cut out of it: four boards round the hole.
const ST_L = '#dfe9e8';
const ST_M = '#9fb4b6';
const ST_D = '#5d7275';
const HX = 5.8; // hole, in the worktop's own measure
const HZ = 1.7;
const HW = 3.0;
const HD = 2.8;
const TOPC = 'background:#f1dfbd';
const worktop = wrap('wt', [
  face('top', 0, 0, 0, 9.4, 0.4, HZ + 0.02, TOPC),
  face('top', 0, 0, HZ + HD - 0.02, 9.4, 0.4, 5.9 - HZ - HD + 0.02, TOPC),
  face('top', 0, 0, HZ, HX + 0.02, 0.4, HD, TOPC),
  face('top', HX + HW - 0.02, 0, HZ, 9.4 - HX - HW + 0.02, 0.4, HD, TOPC),
  face('front', 0, 0, 0, 9.4, 0.4, 5.9, edge('180deg', PLY7)),
  face('left', 0, 0, 0, 9.4, 0.4, 5.9, edge('180deg', PLY7)),
  // sink: rim, back and right walls seen from inside, left and front walls seen from below,
  // floor with drain
  el(
    'div',
    [],
    `position:absolute;left:0;top:0;box-sizing:border-box;width:${n(HW + 0.3)}em;height:${n(HD + 0.3)}em;transform-origin:0 0;transform:translate3d(${n(HX - 0.15)}em,-0.43em,${n(HZ - 0.15)}em) rotateX(90deg);border:0.15em solid ${ST_L}`,
  ),
  face('front', HX, -1.1, HZ, HW, 1.5, 0, `background:linear-gradient(180deg,${ST_M},${ST_D})`),
  face('left', HX + HW, -1.1, HZ, 0, 1.5, HD, `background:linear-gradient(180deg,${ST_D},#36565a)`),
  face('left', HX, -1.1, HZ, 0, 1.5, HD, `background:${ST_D}`),
  face('front', HX, -1.1, HZ + HD, HW, 1.5, 0, `background:${ST_M}`),
  face(
    'top',
    HX,
    -1.1,
    HZ,
    HW,
    0,
    HD,
    `background-color:${ST_L};background-image:radial-gradient(circle,#06282d 0 0.16em,${ST_D} 0.17em 0.26em,rgba(93,114,117,0) 0.27em)`,
  ),
  // tap: round base, slim post, spout, nozzle, lever
  face('top', 6.98, 0.4, 0.66, 0.64, 0.03, 0.64, `background:${ST_M}`, 'border-radius:50%'),
  face('front', 7.2, 0.4, 0.88, 0.2, 1.6, 0.2, `background-color:${ST_M};${round('90deg')}`),
  face('left', 7.2, 0.4, 0.88, 0.2, 1.6, 0.2, `background:${ST_D}`),
  face('top', 7.21, 1.84, 0.88, 0.18, 0.16, 1.8, `background:${ST_L}`),
  face('left', 7.21, 1.84, 0.88, 0.18, 0.16, 1.8, `background:${ST_D}`),
  face('front', 7.21, 1.84, 0.88, 0.18, 0.16, 1.8, `background:${ST_M}`),
  face('front', 7.21, 1.6, 2.5, 0.18, 0.24, 0.18, `background:${ST_M}`),
  face('left', 7.21, 1.6, 2.5, 0.18, 0.24, 0.18, `background:${ST_D}`),
  face('top', 7.4, 1.2, 0.93, 0.6, 0.1, 0.1, `background:${ST_L}`),
  face('front', 7.4, 1.2, 0.93, 0.6, 0.1, 0.1, `background:${ST_M}`),
  // waste pipe under the sink, at the back
  face('front', 6.3, -2.4, 2.0, 0.36, 1.3, 0.36, `background-color:#eaf1f0;${round('90deg')}`),
  face('left', 6.3, -2.4, 2.0, 0.36, 1.3, 0.36, 'background:#cfe1df'),
  face('left', 6.3, -2.76, 0.3, 0.36, 0.36, 2.06, 'background:#cfe1df'),
  face('top', 6.3, -2.76, 0.3, 0.36, 0.36, 2.06, 'background:#eaf1f0'),
  face('front', 6.3, -2.76, 0.3, 0.36, 0.36, 2.06, 'background:#eaf1f0'),
]);

// Supply, in the open bay: a pipe from the cabinet side, the elbow turning it up, the braided
// hose rising to the sink.
const HOSE = 'M35 222 C35 150 125 152 125 76 V0';
const plumbing = wrap('el', [
  // pipe from the side panel, and the plate it comes through
  face(
    'left',
    8.69,
    2.86,
    3.14,
    0,
    0.92,
    0.92,
    'box-sizing:border-box;background:#eaf1f0;border:0.07em solid #9fb4b6',
    'border-radius:50%',
  ),
  face('front', 8.28, 3.1, 3.38, 0.42, 0.44, 0.44, `background-color:#eaf1f0;${round('180deg')}`),
  face('top', 8.28, 3.1, 3.38, 0.42, 0.44, 0.44, 'background:#ffffff'),
  // elbow: level socket and its collar
  face('front', 7.55, 3.02, 3.3, 0.55, 0.6, 0.6, fc('plumb', 'm') + ';' + round('180deg')),
  face('top', 7.55, 3.02, 3.3, 0.55, 0.6, 0.6, fc('plumb', 'l')),
  face('front', 8.06, 2.93, 3.21, 0.24, 0.78, 0.78, fc('plumb', 'm') + ';' + round('180deg')),
  face('top', 8.06, 2.93, 3.21, 0.24, 0.78, 0.78, fc('plumb', 'l')),
  face('left', 8.06, 2.93, 3.21, 0.24, 0.78, 0.78, fc('plumb', 'd')),
  // elbow: the bend and the upright socket with its collar
  face(
    'front',
    6.95,
    3.02,
    3.3,
    0.6,
    1.2,
    0.6,
    fc('plumb', 'm') + ';' + round('90deg'),
    'border-radius:0 0 0 0.3em',
  ),
  face('left', 6.95, 3.02, 3.3, 0.6, 1.2, 0.6, fc('plumb', 'd')),
  face('front', 6.86, 4.12, 3.21, 0.78, 0.26, 0.78, fc('plumb', 'm') + ';' + round('90deg')),
  face('left', 6.86, 4.12, 3.21, 0.78, 0.26, 0.78, fc('plumb', 'd')),
  face('top', 6.86, 4.12, 3.21, 0.78, 0.26, 0.78, fc('plumb', 'l')),
  // hose: lower nut, braided line, upper nut
  face('front', 7.01, 4.38, 3.36, 0.48, 0.32, 0.48, fc('plumb', 'l')),
  face('left', 7.01, 4.38, 3.36, 0.48, 0.32, 0.48, fc('plumb', 'd')),
  face('top', 7.01, 4.38, 3.36, 0.48, 0.32, 0.48, fc('plumb', 'l')),
  el(
    'svg',
    [['viewBox', '0 0 160 240']],
    'position:absolute;left:0;top:0;width:1.6em;height:2.4em;transform-origin:0 0;transform:translate3d(6.9em,-7.1em,3.6em);clip-path:{{ v.el.clip }}',
    [
      el(
        'path',
        [
          ['d', HOSE],
          ['fill', 'none'],
          ['stroke', '{{ c.plumb.m }}'],
          ['stroke-width', '30'],
        ],
        TURNS_STROKE,
      ),
      el(
        'path',
        [
          ['d', HOSE],
          ['fill', 'none'],
          ['stroke', '#06282d'],
          ['stroke-opacity', '.36'],
          ['stroke-width', '30'],
          ['stroke-dasharray', '5 7'],
        ],
        '',
      ),
      el(
        'path',
        [
          ['d', 'M27 222 C27 146 117 148 117 76 V0'],
          ['fill', 'none'],
          ['stroke', '#ffffff'],
          ['stroke-opacity', '.4'],
          ['stroke-width', '5'],
        ],
        '',
      ),
      el(
        'path',
        [
          ['d', 'M103 0H147V24H103z'],
          ['fill', '{{ c.plumb.l }}'],
        ],
        TURNS_FILL,
      ),
    ],
  ),
]);

// ---------- the wall ----------
const shelf = wrap('sh', [
  face('top', 0, 0, 0, 7.0, 0.3, 2.6, lit('#f1dfbd', '180deg', 0, 0.12)),
  face('front', 0, 0, 0, 7.0, 0.3, 2.6, edge('180deg')),
  face('left', 0, 0, 0, 7.0, 0.3, 2.6, edge('180deg')),
]);
// Bracket: profile (an L with a brace) seen from the side, the upright's front, the arm's end.
const BR = 'M0 0H240V22H205L22 188V200H0zM22 22V146L160 22z';
const profile = (x: string, tone: ToneLevel): DefElement =>
  el(
    'svg',
    [['viewBox', '0 0 240 200']],
    `position:absolute;left:0;top:0;width:2.4em;height:2em;transform-origin:0 0;transform:translate3d(${x},-2em,0.02em) rotateY(-90deg)`,
    [
      el(
        'path',
        [
          ['fill-rule', 'evenodd'],
          ['fill', `{{ c.bracket.${tone} }}`],
          ['d', BR],
        ],
        TURNS_FILL,
      ),
    ],
  );
const bracket = (name: WrapperName): DefElement =>
  wrap(name, [
    profile('0', 'm'),
    profile('0.3em', 'd'),
    face('front', 0, 0, 0.02, 0.3, 2.0, 0.22, fc('bracket', 'l')),
    face('front', 0, 1.78, 0.02, 0.3, 0.22, 2.4, fc('bracket', 'l')),
  ]);
const towel = wrap('tw', [
  face(
    'front',
    1.0,
    -1.5,
    0.84,
    1.7,
    1.5,
    0,
    'background:linear-gradient(180deg,#eaf1f0 0 68%,#cfe1df 68% 76%,#eaf1f0 76% 82%,#cfe1df 82% 90%,#eaf1f0 90%)',
  ),
  face('left', 1.0, -1.5, 0.56, 0, 1.5, 0.28, 'background:#cfe1df'),
  face('top', 1.0, 0, 0.56, 1.7, 0.02, 0.3, 'background:#ffffff'),
]);
const rail = wrap('tl', [
  face('front', 0.1, -0.2, 0.03, 0.6, 0.6, 0, fc('rail', 'm'), 'border-radius:50%'),
  face('front', 5.3, -0.2, 0.03, 0.6, 0.6, 0, fc('rail', 'm'), 'border-radius:50%'),
  fit3('rail', 0.3, 0, 0.03, 0.2, 0.2, 0.6, ['left', 'top']),
  fit3('rail', 5.5, 0, 0.03, 0.2, 0.2, 0.6, ['left', 'top']),
  fit3('rail', 0, 0, 0.62, 6.0, 0.2, 0.2),
  towel,
]);

// ---------- one pack of fifty ----------
// The counting sheet: five lanes of ten places, a rule between the lanes, a gap after the
// fifth place.
const PAD =
  'background-image:radial-gradient(circle,#cfe1df 0 0.33em,rgba(207,225,223,0) 0.35em);background-size:0.9em 1.45em';
const lane = (i: number): DefElement =>
  el(
    'div',
    [],
    `position:absolute;left:0;top:0;width:1.3em;height:1.45em;transform-origin:0 0;transform:translate3d(8.08em,-0.05em,${n(6.775 + 1.45 * i)}em) rotateX(90deg);display:flex;align-items:center;justify-content:center`,
    [
      el(
        'span',
        [],
        'font-size:0.7em;line-height:1;font-weight:800;font-stretch:112%;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:#36565a',
        [],
        { text: String((i + 1) * 10) },
      ),
    ],
  );
const sheet = wrap('bs', [
  face(
    'top',
    -1.85,
    0,
    6.6,
    11.35,
    0.03,
    7.6,
    'background-color:#eaf1f0;background-image:linear-gradient(180deg,rgba(159,180,182,0) 0 1.41em,#9fb4b6 1.41em 1.45em);background-size:100% 1.45em;background-position:0 0.175em;background-repeat:repeat-y',
    'box-shadow:0 0 0.5em 0.1em rgba(0,35,41,.45)',
  ),
  face('top', -1.65, 0.01, 6.775, 4.5, 0.03, 7.25, PAD),
  face('top', 3.15, 0.01, 6.775, 4.5, 0.03, 7.25, PAD),
  [0, 1, 2, 3, 4].map(lane),
]);
const PK = '#b98d57';
const pack = wrap('pk', [
  el(
    'div',
    [],
    `position:absolute;left:0;top:0;width:1.4em;height:1.7em;transform-origin:0 0;transform:translate3d(0,-1.7em,1em);background:${PK};color:#06282d`,
    [
      el(
        'svg',
        [['viewBox', '0 0 100 100']],
        'position:absolute;left:0.25em;top:0.4em;width:0.9em;height:0.9em',
        [el('use', [['href', '#kp-bolt']], '')],
      ),
    ],
  ),
  face('back', 0, 0, 0, 1.4, 1.7, 1.0, 'background:#8a6238'),
  face('left', 0, 0, 0, 1.4, 1.7, 1.0, 'background:#8a6238'),
  face('right', 0, 0, 0, 1.4, 1.7, 1.0, 'background:#8a6238'),
  face('bottom', 0, 0, 0, 1.4, 1.7, 1.0, 'background:#8a6238'),
  face(
    'top',
    0,
    0,
    0,
    1.4,
    1.7,
    1.0,
    `box-sizing:border-box;border:0.09em solid ${PK};background:#06282d`,
  ),
]);
// A bolt stands on its head: a hexagon on the sheet, and the shank with its thread rising
// from it.
const bolts: DefEach = {
  tag: 'each',
  list: 'bolts',
  as: 'b',
  count: BOLT_COUNT,
  children: [
    el(
      'div',
      [],
      'position:absolute;left:-0.3em;top:-1.05em;width:0.6em;height:1.05em;transform-origin:50% 100%;transform-style:preserve-3d;transform:{{ b.t }};visibility:{{ b.vis }};background-image:{{ boltImg }};background-size:100% 0.2em,0.24em 0.34em,0.24em 0.52em;background-position:0 100%,50% 0.52em,50% 0;background-repeat:no-repeat',
      [
        el(
          'div',
          [],
          'position:absolute;left:0;top:0;width:0.6em;height:0.52em;transform-origin:0 0;transform:translate3d(0,0.85em,-0.26em) rotateX(90deg);background-color:{{ c.bolt.l }};transition:background-color .3s;clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)',
        ),
      ],
    ),
  ],
};

// ---------- the room: wall, floor, and what lies dark on them (drawn first, apart) ----------
const SH = '0,35,41';
/** What the cabinet and the things on the wall keep the light from, on the wall or the floor. */
const dark = (w: string, h: string, tf: string, look: string, hole: ShadowName): DefElement =>
  el(
    'div',
    [],
    `position:absolute;left:0;top:0;width:${w};height:${h};transform-origin:0 0;transform:${tf};${look};opacity:{{ sd.${hole} }}`,
  );
const room: readonly DefElement[] = [
  // the wall: peacock, with a pegboard's holes and one pool of light behind the cabinet
  el(
    'div',
    [],
    'position:absolute;left:0;top:0;width:110em;height:44em;transform-origin:0 0;transform:translate3d(-48em,-44em,0);background-color:#00525b;background-image:radial-gradient(closest-side,rgba(207,225,223,.16),rgba(207,225,223,0)),radial-gradient(circle,#00323a 0 0.075em,rgba(0,50,58,0) 0.095em);background-size:34em 30em,1.2em 1.2em;background-position:35.6em 22em,0.1em 0.2em;background-repeat:no-repeat,repeat',
    [],
    { plane: 'wall' },
  ),
  // the floor: paler, lit in front of the cabinet
  el(
    'div',
    [],
    'position:absolute;left:0;top:0;width:110em;height:40em;transform-origin:0 0;transform:translate3d(-48em,0,0) rotateX(90deg);background-color:#2c6f76;background-image:linear-gradient(180deg,rgba(0,50,58,.55),rgba(0,50,58,0) 10%),radial-gradient(closest-side,rgba(207,225,223,.2),rgba(207,225,223,0));background-size:100% 100%,44em 30em;background-position:0 0,32em -4em;background-repeat:no-repeat',
    [],
    { plane: 'floor' },
  ),
  // the cabinet's on the wall and on the floor
  dark(
    '8em',
    '7.4em',
    'translate3d(1.6em,-7.4em,0.05em)',
    `background:rgba(${SH},.3);box-shadow:0 0 1.5em 1em rgba(${SH},.3)`,
    'cab',
  ),
  dark(
    '9.4em',
    '5.6em',
    'translate3d(0.1em,-0.04em,0.1em) rotateX(90deg)',
    `background:rgba(${SH},.62);box-shadow:0.5em 0.3em 0.9em 0.45em rgba(${SH},.62)`,
    'cab',
  ),
  // on the wall: under the shelf, beside each bracket, behind the rail
  dark(
    '7.2em',
    '1.1em',
    'translate3d(1.75em,-12.62em,0.04em)',
    `background:linear-gradient(180deg,rgba(${SH},.6),rgba(${SH},0))`,
    'sh',
  ),
  dark(
    '0.34em',
    '2.1em',
    'translate3d(2.86em,-12.6em,0.04em)',
    `background:rgba(${SH},.5);box-shadow:0 0 0.2em 0.04em rgba(${SH},.5)`,
    'b1',
  ),
  dark(
    '0.34em',
    '2.1em',
    'translate3d(7.66em,-12.6em,0.04em)',
    `background:rgba(${SH},.5);box-shadow:0 0 0.2em 0.04em rgba(${SH},.5)`,
    'b2',
  ),
  dark(
    '6.3em',
    '0.2em',
    'translate3d(0.9em,-9.95em,0.04em)',
    `background:rgba(${SH},.45);box-shadow:0 0 0.25em 0.08em rgba(${SH},.45)`,
    'tl',
  ),
  dark(
    '0.66em',
    '0.66em',
    'translate3d(0.82em,-10.52em,0.04em)',
    `border-radius:50%;background:rgba(${SH},.5)`,
    'tl',
  ),
  dark(
    '0.66em',
    '0.66em',
    'translate3d(6.02em,-10.52em,0.04em)',
    `border-radius:50%;background:rgba(${SH},.5)`,
    'tl',
  ),
  // under the pack
  dark(
    '1.5em',
    '1.1em',
    'translate3d(9.85em,-0.04em,12.4em) rotateX(90deg)',
    `background:rgba(${SH},.55);box-shadow:0.2em 0.1em 0.5em 0.2em rgba(${SH},.55)`,
    'pk',
  ),
];

const objects: readonly DefElement[] = [
  wrap('cab', [
    sideL,
    sideR,
    bottom,
    back,
    divider,
    door,
    hinge(1),
    hinge(2),
    slide('s1'),
    slide('s2'),
    slide('s3'),
    slideMid,
    d1,
    d2,
    d3,
    worktop,
    plumbing,
  ]),
  bracket('b1'),
  bracket('b2'),
  shelf,
  rail,
];
// The sheet, the pack and the bolts stand in front of the cabinet, in a scene of their own
// drawn over it.
const front: readonly DefNode[] = [sheet, pack, bolts];

// ---------- leader lines, labels and the dashed assembly lines (flat, drawn over the scene) ----------
/**
 * The labels in the order of the pose's `LABELS`, with the words the design gives them. The
 * six of the last chapter have none: theirs are the names of the store's categories.
 */
export const LABEL_WORDS: readonly (readonly [id: string, words: string | null])[] = [
  ['a0', 'Concealed hinge'],
  ['a1', 'Drawer slide'],
  ['a2', 'Bar handle'],
  ['a3', 'Elbow and hose'],
  ['a4', 'Hex bolt'],
  ['a5', 'Shelf bracket'],
  ['b0', 'Cup, set in the door'],
  ['b1', 'Plate, on the cabinet side'],
  ['c0', 'Drawer slide'],
  ['c1', 'Cutlery tray'],
  ['c2', 'Bar handle'],
  ['d0', 'CPVC elbow'],
  ['d1', 'Braided hose'],
  ['d2', 'Shelf bracket'],
  ['d3', 'Towel rail'],
  ['e0', 'Pack of 50'],
  ['f0', null],
  ['f1', null],
  ['f2', null],
  ['f3', null],
  ['f4', null],
  ['f5', null],
];
/**
 * The one label whose words the page does not take from here. The design writes "Pack of 50"
 * on the pack. That is true only while the store's pack of bolts holds fifty, so the page
 * writes what the store's API sent, or leaves the label out.
 */
export const WORDS_FROM_THE_STORE: readonly string[] = ['e0'];
/**
 * How the design draws the label of a kind of fitting in the last chapter: while the kind is
 * lit, and while the visitor's choice leaves it out (logic.js, `renderVals`: `dot`, `fg` and
 * `deco`). Each is written as the declarations the design's markup takes it in.
 */
export const KIND_LABEL_LOOK = {
  lit: { dot: 'background:#ff6b42', words: 'color:#ffffff;text-decoration:none' },
  out: { dot: 'background:#9fb4b6', words: 'color:#9fb4b6;text-decoration:line-through' },
} as const;
const label = ([id, text]: readonly [id: string, words: string | null]): DefElement =>
  el(
    'div',
    [],
    `position:absolute;left:0;top:0;width:0;height:0;transform:{{ lb.${id}.t }};opacity:{{ lb.${id}.o }};visibility:{{ lb.${id}.vis }}`,
    [
      el(
        'span',
        [],
        `position:absolute;left:0;top:-1px;height:2px;width:{{ lb.${id}.len }}px;background:#ffffff;transform-origin:0 50%;transform:{{ lb.${id}.rot }}`,
      ),
      el(
        'span',
        [],
        `position:absolute;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:${text === null ? `{{ lb.${id}.dot }}` : '#ffffff'}`,
      ),
      el(
        'span',
        [],
        `position:absolute;left:0;top:0;transform:{{ lb.${id}.at }};white-space:nowrap;padding:3px 9px;background:#00323a;font-size:15px;line-height:20px;font-weight:650;color:${text === null ? `{{ lb.${id}.fg }};text-decoration:{{ lb.${id}.deco }}` : '#ffffff'}`,
        [],
        { text: text ?? `{{ lb.${id}.txt }}` },
      ),
    ],
  );
const guide = (i: number): DefElement =>
  el(
    'span',
    [],
    `position:absolute;left:0;top:-1px;height:2px;width:{{ gl.g${i}.len }}px;transform-origin:0 50%;transform:{{ gl.g${i}.t }};visibility:{{ gl.g${i}.vis }};background:repeating-linear-gradient(90deg,#d5eae7 0 7px,rgba(213,234,231,0) 7px 13px)`,
  );
const only = (flag: string, first: boolean, inner: readonly DefNode[]): DefWhen => ({
  tag: 'when',
  flag,
  first,
  children: inner,
});
const overlay: readonly DefNode[] = [
  only('g', true, [0, 1, 2, 3].map(guide)),
  ...['a', 'b', 'c', 'd', 'e', 'f'].map((c, i) =>
    only(c, i === 0, LABEL_WORDS.filter((l) => l[0].startsWith(c)).map(label)),
  ),
];

/**
 * The scene. The design draws it in three steps, each with a depth of its own, so that what
 * comes later is always drawn over what came before: the room; the cabinet and what hangs on
 * the wall; the sheet, the pack and the bolts. Over them, flat, lie the labels and the guides.
 */
export const SCENE_DEF: {
  readonly room: readonly DefNode[];
  readonly objects: readonly DefNode[];
  readonly front: readonly DefNode[];
  readonly overlay: readonly DefNode[];
} = { room, objects, front, overlay };

// ---------- the definition written out as the design wrote it ----------

/** A node as the markup of the design: the text its build.cjs gives for it, to the letter. */
export function markupOf(node: DefNode): string {
  if (node.tag === 'each') {
    return `<sc-for list="{{ ${node.list} }}" as="${node.as}" hint-placeholder-count="${node.count}">${markupOf(node.children[0])}</sc-for>`;
  }
  if (node.tag === 'when') {
    return `<sc-if value="{{ lk.${node.flag} }}" hint-placeholder-val="{{ ${node.first ? 'true' : 'false'} }}">\n${node.children.map(markupOf).join('\n')}\n</sc-if>`;
  }
  const attrs = node.attrs.map(([name, value]) => ` ${name}="${value}"`).join('');
  const style = node.decl.length > 0 ? ` style="${node.decl.join(';')}"` : '';
  const inner =
    node.lines === true
      ? `\n${node.children.map(markupOf).join('\n')}\n`
      : (node.text ?? '') + node.children.map(markupOf).join('');
  return `<${node.tag}${attrs}${style}>${inner}</${node.tag}>`;
}

/** A list of nodes as the design's markup: each on a line of its own. */
export const markupOfAll = (nodes: readonly DefNode[]): string => nodes.map(markupOf).join('\n');
