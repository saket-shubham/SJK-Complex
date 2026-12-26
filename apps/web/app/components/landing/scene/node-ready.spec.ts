// @vitest-environment node
// Node runs the files of this folder as they stand.
//
// The scene generator (scripts/make-landing-scene.mjs) imports them to work out the opening
// pose for the stylesheet, the way Node runs apps/web/server.ts: it erases the types and runs
// what is left. So a file here may use only syntax that can be erased (no enum, namespace,
// parameter property or decorator, and no JSX), names in full the file it imports (a relative
// path ending in `.ts`) and cannot use the `~/` alias, which only the bundler knows. The specs
// of this folder are not run by Node and are left out.
//
// The first check asks Node itself: one child process imports every file and says what it
// thinks of each. The second reads the import lines, because Node does not mind an import of
// types that breaks the rule (it erases the line). The third reads the code for what a pure
// module may not touch: the generator has no window, and the same input must give the same
// picture in the stylesheet, in a test and on the page.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const FOLDER = import.meta.dirname;

/** The files of this folder that Node is to run: all the TypeScript but the specs. */
const SOURCES = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => /\.[cm]?tsx?$/.test(name) && !/\.(?:spec|d)\.[cm]?tsx?$/.test(name))
  .sort();

/** What the child process runs: it imports each file and notes what Node said. */
const RUNNER = `
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const files = JSON.parse(readFileSync(new URL('./files.json', import.meta.url), 'utf8'));
const answers = {};
for (const file of files) {
  try {
    await import(pathToFileURL(file).href);
    answers[file] = null;
  } catch (error) {
    answers[file] = String(error?.code ?? error?.name) + ': ' + String(error?.message).split('\\n')[0];
  }
}
process.stdout.write(JSON.stringify(answers));
`;

/** Files that break the rule, each in its own way, and one that keeps it. */
const SAMPLES: readonly (readonly [name: string, source: string, refusedWith: RegExp | null])[] = [
  [
    'kept.ts',
    "import { unit } from './other.ts';\nexport interface Box { side: number }\nconst box = { side: unit } satisfies Box;\nexport const side: number = (box as Box).side;\nexport type Side = typeof side;\n",
    null,
  ],
  ['enum.ts', 'export enum Mode { Plain, Steps }\n', /TYPESCRIPT_SYNTAX/],
  ['namespace.ts', 'export namespace Scene { export const unit = 50; }\n', /TYPESCRIPT_SYNTAX/],
  [
    'parameter-property.ts',
    'export class Box { constructor(readonly side: number) {} }\n',
    /TYPESCRIPT_SYNTAX/,
  ],
  [
    'decorator.ts',
    'const seal = (value: unknown): void => { void value; };\n@seal\nexport class Sealed {}\n',
    /SyntaxError|TYPESCRIPT_SYNTAX/,
  ],
  ['markup.ts', 'export const cup = <div />;\n', /TYPESCRIPT_SYNTAX|SyntaxError/],
  ['markup.tsx', 'export const unit = 50;\n', /UNKNOWN_FILE_EXTENSION/],
  [
    'no-extension.ts',
    "import { unit } from './other';\nexport const twice = unit * 2;\n",
    /MODULE_NOT_FOUND/,
  ],
  [
    'alias.ts',
    "import { unit } from '~/other.ts';\nexport const twice = unit * 2;\n",
    /MODULE_NOT_FOUND/,
  ],
];

let folder = '';
let answers = new Map<string, string | null>();

/** What Node said of a file: `null` when it ran, its complaint otherwise. */
function saidOf(file: string): string | null {
  const said = answers.get(file);
  if (said === undefined) throw new Error(`Node was not asked about ${file}`);
  return said;
}

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'kp-node-ready-'));
  writeFileSync(join(folder, 'package.json'), '{ "type": "module" }\n');
  writeFileSync(join(folder, 'other.ts'), 'export const unit = 50;\n');
  for (const [name, source] of SAMPLES) writeFileSync(join(folder, name), source);
  const files = [
    ...SOURCES.map((name) => join(FOLDER, name)),
    ...SAMPLES.map(([name]) => join(folder, name)),
  ];
  writeFileSync(join(folder, 'files.json'), JSON.stringify(files));
  writeFileSync(join(folder, 'runner.mjs'), RUNNER);

  // Node as the generator will have it: nothing added by the test runner
  const run = spawnSync(process.execPath, [join(folder, 'runner.mjs')], {
    encoding: 'utf8',
    env: { ...process.env, NODE_OPTIONS: '' },
    timeout: 240_000,
  });
  if (run.error !== undefined || run.status !== 0) {
    throw new Error(
      `Node could not be asked (exit ${String(run.status)}): ${run.error?.message ?? run.stderr}`,
    );
  }
  const parsed: unknown = JSON.parse(run.stdout);
  if (typeof parsed !== 'object' || parsed === null) throw new Error('Node gave no list');
  for (const [file, said] of Object.entries(parsed as Record<string, unknown>)) {
    if (said !== null && typeof said !== 'string') throw new Error(`Node said nothing of ${file}`);
    answers.set(file, said);
  }
}, 300_000);

afterAll(() => {
  if (folder !== '') rmSync(folder, { recursive: true, force: true });
  answers = new Map();
});

describe('the scene files', () => {
  it('are found', () => {
    expect(SOURCES).toEqual(expect.arrayContaining(['pose.ts', 'progress.ts', 'queries.ts']));
    expect(SOURCES.filter((name) => name.includes('.spec.'))).toEqual([]);
  });

  it.each(SOURCES)('%s runs in Node as it stands', (name) => {
    expect(saidOf(join(FOLDER, name))).toBeNull();
  });
});

describe('what Node is asked', () => {
  it.each(SAMPLES.map(([name, , refusedWith]) => [name, refusedWith] as const))(
    'tells apart %s',
    (name, refusedWith) => {
      const said = saidOf(join(folder, name));
      if (refusedWith === null) expect(said).toBeNull();
      else expect(said).toMatch(refusedWith);
    },
  );
});

// ---------- the import lines ----------

/** Every place a module is named: `import`, `export ... from`, and `import(...)`. */
const IMPORT_PATTERN =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;

function importsOf(source: string): string[] {
  return [...source.matchAll(IMPORT_PATTERN)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? '',
  );
}

/** A part of Node itself, or a file of the repository named in full. */
const isNamedInFull = (specifier: string): boolean =>
  specifier.startsWith('node:') || /^\.{1,2}\/.*\.ts$/.test(specifier);

describe('the imports of the scene files', () => {
  it('name a part of Node, or a file by a relative path that ends in .ts', () => {
    const others = SOURCES.flatMap((name) =>
      importsOf(readFileSync(join(FOLDER, name), 'utf8'))
        .filter((specifier) => !isNamedInFull(specifier))
        .map((specifier) => `${name} imports '${specifier}'`),
    );
    expect(others).toEqual([]);
  });

  it('are read whatever form the line has', () => {
    const source = [
      "import { a } from './pose.ts';",
      "import type { B } from './pose';",
      "import {\n  c,\n  d,\n} from '../other/file.ts';",
      'export * from "./queries";',
      "export { e } from '~/site/landing-story';",
      "const f = await import('./lazy.ts');",
      "type G = typeof import('react');",
      "import './side-effect.ts';",
      "import { readFileSync } from 'node:fs';",
      "export const text = 'from here on';",
    ].join('\n');
    expect(importsOf(source)).toEqual([
      './pose.ts',
      './pose',
      '../other/file.ts',
      './queries',
      '~/site/landing-story',
      './lazy.ts',
      'react',
      './side-effect.ts',
      'node:fs',
    ]);
    expect(importsOf(source).filter((specifier) => !isNamedInFull(specifier))).toEqual([
      './pose',
      './queries',
      '~/site/landing-story',
      'react',
    ]);
  });
});

// ---------- nothing but arithmetic ----------

/**
 * The loader of the approved design reads the disk and runs the designer's file. It is for the
 * specs of this folder; page code never imports it (`pose.reference.spec.ts` checks that).
 */
const NOT_PURE = ['designer-logic.ts'];

/**
 * The names by which code reaches the page, a clock, chance, the network or the machine it
 * runs on. The scene's maths takes all of that as arguments instead.
 *
 * Two names of the page are not here, because the maths has things of its own by them:
 * `screen` (the height of the screen, in progress.ts) and `top` (the top of a chapter).
 */
const OUTSIDE_NAMES = [
  // the page, and what a script reads from it without naming it
  ...['window', 'self', 'document', 'globalThis', 'navigator', 'location', 'history'],
  ...['localStorage', 'sessionStorage', 'matchMedia', 'getComputedStyle'],
  ...['scrollX', 'scrollY', 'innerWidth', 'innerHeight', 'devicePixelRatio'],
  // clocks, the calendar of the machine, and what waits for a later moment
  ...['performance', 'Date', 'Intl', 'requestAnimationFrame', 'requestIdleCallback'],
  ...['queueMicrotask', 'setTimeout', 'setInterval'],
  // chance and the network
  ...['crypto', 'fetch'],
  // Node itself
  'process',
];

/**
 * A use of one of those names, of `Math.random` or of `import.meta` (where the file is). A
 * property of such a name (`frame.window`, `window: ...`) is not the thing itself.
 */
const OUTSIDE = new RegExp(
  `(?<![.$\\w])(?:${OUTSIDE_NAMES.join('|')})\\b(?!\\s*:)|Math\\.random|import\\.meta`,
  'g',
);

/** The code without its comments, which may well speak of a window. */
const codeOf = (source: string): string =>
  source.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/\/\/.*$/gm, '');

/** Every way out of the maths that a piece of code takes, in the order it takes them. */
const outsideIn = (source: string): string[] =>
  [...codeOf(source).matchAll(OUTSIDE)].map((match) => match[0]);

describe('the maths of the scene', () => {
  it('touches no page, no clock and no chance', () => {
    const pure = SOURCES.filter((name) => !NOT_PURE.includes(name));
    expect(pure).toEqual(expect.arrayContaining(['pose.ts', 'progress.ts', 'queries.ts']));
    const touched = pure.flatMap((name) =>
      outsideIn(readFileSync(join(FOLDER, name), 'utf8')).map((use) => `${name} uses ${use}`),
    );
    expect(touched).toEqual([]);
  });

  it('is read without its comments, and with every such use found', () => {
    const source = [
      '// the window is measured elsewhere',
      '/** No Date: time is an argument. */',
      'export const now = (): number => performance.now() + Date.now();',
      'export const pick = (): number => Math.random() * window.innerWidth; // by chance',
      'const frame = { window: { width: 48 } };',
      'export const width = frame.window.width;',
    ].join('\n');
    expect(outsideIn(source)).toEqual(['performance', 'Date', 'Math.random', 'window']);
  });

  // Ways to the page, a clock, chance, the network and the machine: every name on the list.
  const WAYS_OUT: readonly (readonly [code: string, found: readonly string[]])[] = [
    [
      "export const isWide = (): boolean => matchMedia('(min-width: 64rem)').matches;",
      ['matchMedia'],
    ],
    [
      'export const jitter = (): number => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;',
      ['crypto'],
    ],
    ['export const id = (): string => crypto.randomUUID();', ['crypto']],
    ['export const high = (): number => self.innerHeight;', ['self']],
    ['export const y = (): number => scrollY;', ['scrollY']],
    [
      'export const x = (): number => scrollX + innerWidth / devicePixelRatio;',
      ['scrollX', 'innerWidth', 'devicePixelRatio'],
    ],
    ['export const low = (): boolean => innerHeight < 480;', ['innerHeight']],
    ['export const here = (): string => location.hash;', ['location']],
    ['export const steps = (): number => history.length;', ['history']],
    ["export const now = (): string => new Intl.DateTimeFormat('en').format();", ['Intl']],
    ["export const load = (): Promise<Response> => fetch('/api/categories');", ['fetch']],
    ['export const dir = import.meta.dirname;', ['import.meta']],
    ['export const soon = (step: () => void): void => queueMicrotask(step);', ['queueMicrotask']],
    [
      'export const idle = (step: () => void): number => requestIdleCallback(step);',
      ['requestIdleCallback'],
    ],
    [
      'export const size = (box: Element): string => getComputedStyle(box).fontSize;',
      ['getComputedStyle'],
    ],
    ['export const at = (): number => document.timeline.currentTime as number;', ['document']],
    ['export const t = (): number => window.performance.now();', ['window']],
    ['export const tick = (): number => performance.now();', ['performance']],
    ['export const stamp = (): number => +new Date();', ['Date']],
    [
      'export const kept = (): string | null => sessionStorage.getItem("p") ?? localStorage.getItem("p");',
      ['sessionStorage', 'localStorage'],
    ],
    [
      'export const later = (step: () => void): void => { setTimeout(step, 30); setInterval(step, 30); };',
      ['setTimeout', 'setInterval'],
    ],
    [
      'export const frame = (step: () => void): number => requestAnimationFrame(step);',
      ['requestAnimationFrame'],
    ],
    [
      'export const agent = (): string => navigator.userAgent + String(globalThis.name) + process.platform;',
      ['navigator', 'globalThis', 'process'],
    ],
  ];

  it.each(WAYS_OUT)('finds the way out in: %s', (code, found) => {
    expect(outsideIn(code)).toEqual(found);
  });

  it('knows every name on its list, and each one is tried above', () => {
    const tried = new Set(WAYS_OUT.flatMap(([, found]) => found));
    expect(OUTSIDE_NAMES.filter((name) => !tried.has(name))).toEqual([]);
    expect(new Set(OUTSIDE_NAMES).size).toBe(OUTSIDE_NAMES.length);
  });

  it('lets the maths keep its own screen and its own top', () => {
    // progress.ts measures against the height of the screen and the top of each chapter
    const source = [
      'const screen = Math.max(0, sane(measure.screen));',
      'for (const top of measure.rests) rests.push(Math.max(0, sane(top)));',
      // and a property is not the thing: these read no page
      'const stage = { location: [0, 0], history: [] };',
      'export const first = stage.location[0] + stage.history.length + pose.self;',
    ].join('\n');
    expect(outsideIn(source)).toEqual([]);
  });
});
