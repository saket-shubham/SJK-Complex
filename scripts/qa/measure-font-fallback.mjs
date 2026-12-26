// Measures the numbers of the stand-in faces that show until the home page's typeface has
// arrived (`Archivo Fallback` in apps/web/app/styles/fonts.css).
//
// The home page is set in Archivo, which the browser has to fetch. Until it is there the text
// shows in a font of the device, and if that font runs wider or narrower, lines break in other
// places and the page jumps when Archivo comes. A stand-in face is the device's font scaled
// to Archivo's measure (`size-adjust`) and given Archivo's height above and below the line
// (`ascent-override`, `descent-override`, `line-gap-override`). The numbers cannot be looked
// up: they depend on which words the page holds and in which weight and width it sets them.
//
//   node scripts/qa/measure-font-fallback.mjs --base http://127.0.0.1:4273 [options]
//
// Options:
//   --base <origin>   the site to read the words from (required): the production build, started
//                     with scripts/qa/serve.mjs
//   --path <path>     the page (default /). It has to be a page drawn in the peacock palette.
//   --json <file>     also write every figure as JSON
//
// What it does, in Chromium (the Playwright that is installed):
//   1. Opens the page at 360 and at 1440 px wide, waits for Archivo, and notes every piece of
//      text a visitor sees that is set in Archivo, with its size, weight and width.
//   2. On an empty page of its own, with the font files of the installed package and the
//      faces as fonts.css declares them, sets each piece in Archivo, in the device's font of
//      the stand-in face that would be shown for it, and in the stand-in face as it stands.
//   3. Prints, for each stand-in face: the size-adjust (the width of all its pieces in Archivo
//      over their width in the device's font), the overrides that go with it, how far single
//      pieces are off once the number is applied, and how the numbers fonts.css holds now do.
//
// Put the printed numbers into fonts.css. Run it again when the home page's words or the
// weights they are set in change: the numbers are right for the words they were measured on.
// It reads only; it changes nothing in the store and writes no file but the one of --json.
// It needs the device's font on the machine it runs on (Arial), and stops if that is missing.
// It ends with exit code 1 when the browser shows a piece in another stand-in face than this
// script worked out, because its numbers are then not to be trusted.
/* global document, getComputedStyle, NodeFilter -- the functions given to the browser run in a page */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '../..');
const FONTS_CSS = resolve(ROOT, 'apps/web/app/styles/fonts.css');
const FAMILY = 'Archivo';
const STAND_IN = 'Archivo Fallback';

const WINDOWS = [
  // The two ends of the range of docs/UI_UX_SPEC.md, as playwright.config.ts defines them.
  {
    name: '360',
    use: {
      viewport: { width: 360, height: 740 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    },
  },
  { name: '1440', use: { viewport: { width: 1440, height: 900 } } },
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      path: { type: 'string', default: '/' },
      json: { type: 'string' },
    },
  });
  if (values.base === undefined) {
    fail(
      'Usage: node scripts/qa/measure-font-fallback.mjs --base <origin> [--path /] [--json <file>]',
    );
  }
  if (!values.path.startsWith('/')) fail('--path wants a path of the site, such as /');
  return { ...values, base: new URL(values.base).origin };
}

// ---------- the faces, as the stylesheet declares them ----------

/** Where npm installed a package: in the web workspace, or hoisted to the repository root. */
function packageFile(specifier) {
  for (const base of [resolve(ROOT, 'apps/web/node_modules'), resolve(ROOT, 'node_modules')]) {
    const candidate = resolve(base, specifier);
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`${specifier} is not installed. Run "npm ci" first.`);
}

/** A range such as `100 900` or `62% 125%`, or a single value, as two numbers. */
function rangeOf(text, whenMissing) {
  if (text === undefined) return whenMissing;
  const numbers = text
    .replaceAll('normal', '100')
    .split(/\s+/)
    .map((part) => Number.parseFloat(part));
  if (numbers.length === 0 || numbers.some((number) => Number.isNaN(number))) {
    throw new Error(`Not a number or a range: "${text}"`);
  }
  return [Math.min(...numbers), Math.max(...numbers)];
}

/** Every `@font-face` rule of fonts.css, as its descriptors by name. */
function facesOf(css) {
  const rules = css.replaceAll(/\/\*[\s\S]*?\*\//g, ' ');
  return [...rules.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((rule) => {
    const face = {};
    for (const declaration of (rule[1] ?? '').split(';')) {
      const at = declaration.indexOf(':');
      if (at === -1) continue;
      face[declaration.slice(0, at).trim()] = declaration
        .slice(at + 1)
        .replaceAll(/\s+/g, ' ')
        .trim();
    }
    return face;
  });
}

function familyOf(face) {
  return (face['font-family'] ?? '').replaceAll(/["']/g, '');
}

/** A rule again, from its descriptors. */
function ruleOf(face) {
  const descriptors = Object.entries(face).map(([name, value]) => `${name}: ${value};`);
  return `@font-face { ${descriptors.join(' ')} }`;
}

/** The faces of the typeface itself, with their files put in as data so that no server is needed. */
function typefaceCss(faces) {
  const own = faces.filter((face) => familyOf(face) === FAMILY);
  if (own.length === 0) fail(`${FONTS_CSS} declares no face of ${FAMILY}.`);
  return own
    .map((face) => {
      const file = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(face.src ?? '')?.[1];
      if (file === undefined) throw new Error(`A face of ${FAMILY} has no file: ${face.src}`);
      const data = readFileSync(packageFile(file)).toString('base64');
      return ruleOf({
        ...face,
        src: `url(data:font/woff2;base64,${data}) format('woff2-variations')`,
      });
    })
    .join('\n');
}

/** The stand-in faces: which weights and widths each serves, and the device's font it names. */
function standInsOf(faces) {
  const found = faces
    .filter((face) => familyOf(face) === STAND_IN)
    .map((face, index) => ({
      index,
      weight: rangeOf(face['font-weight'], [400, 400]),
      stretch: rangeOf(face['font-stretch'], [100, 100]),
      src: face.src ?? '',
      rule: ruleOf(face),
      now: {
        sizeAdjust: face['size-adjust'],
        ascentOverride: face['ascent-override'],
        descentOverride: face['descent-override'],
        lineGapOverride: face['line-gap-override'],
      },
    }));
  if (found.length === 0) fail(`${FONTS_CSS} declares no face of ${STAND_IN}.`);
  for (const face of found) {
    if (!/^local\(/.test(face.src)) {
      fail(`A face of ${STAND_IN} is not a font of the device: ${face.src}`);
    }
  }
  return found;
}

/**
 * How far a face is from what was asked, the way a browser ranks the faces of one family
 * (CSS Fonts 4, section 5.2): 0 when the face's range holds the value; otherwise the nearer
 * face on the side the rules try first, and any face on that side before one on the other.
 */
function distance([low, high], asked, kind) {
  if (asked >= low && asked <= high) return 0;
  const above = low > asked;
  const gap = above ? low - asked : asked - high;
  if (kind === 'stretch') {
    // 100 % or narrower: narrower faces first. Wider than 100 %: wider faces first.
    const firstSideIsAbove = asked > 100;
    return (above === firstSideIsAbove ? 1 : 10_000) + gap;
  }
  if (asked >= 400 && asked <= 500) {
    // Up to 500 first, then lighter, then heavier than 500.
    if (above && low <= 500) return 1 + gap;
    return (above ? 20_000 : 10_000) + gap;
  }
  // Lighter than 400: lighter faces first. Heavier than 500: heavier faces first.
  const firstSideIsAbove = asked > 500;
  return (above === firstSideIsAbove ? 1 : 10_000) + gap;
}

/** The stand-in face a browser shows for a piece of text of this weight and width. */
function standInFor(standIns, weight, stretch) {
  const byStretch = Math.min(...standIns.map((face) => distance(face.stretch, stretch, 'stretch')));
  const sameStretch = standIns.filter(
    (face) => distance(face.stretch, stretch, 'stretch') === byStretch,
  );
  const byWeight = Math.min(...sameStretch.map((face) => distance(face.weight, weight, 'weight')));
  return sameStretch.find((face) => distance(face.weight, weight, 'weight') === byWeight);
}

// ---------- the words of the page ----------

/**
 * Every piece of text the page shows that is set in the typeface. Runs in the page; it reads
 * and changes nothing.
 */
function piecesOnPage({ family }) {
  /** Text for screen readers only is on the page and not on the screen. */
  const clippedAway = (from) => {
    for (let at = from; at !== null && at !== document.body; at = at.parentElement) {
      const style = getComputedStyle(at);
      const box = at.getBoundingClientRect();
      if (style.overflow !== 'visible' && box.width <= 1 && box.height <= 1) return true;
    }
    return false;
  };

  const pieces = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = (node.textContent ?? '').replaceAll(/\s+/g, ' ').trim();
    const element = node.parentElement;
    if (text === '' || element === null) continue;
    if (element.closest('script, style, noscript, template') !== null) continue;
    // Nothing of a closed menu, a hidden panel or a field's unseen parts is on the screen.
    if (element.getClientRects().length === 0) continue;
    const style = getComputedStyle(element);
    if (style.visibility !== 'visible' || clippedAway(element)) continue;
    const first = style.fontFamily.split(',')[0]?.replaceAll(/["']/g, '').trim();
    if (first !== family) continue;
    pieces.push({
      text,
      size: Number.parseFloat(style.fontSize),
      weight: Number.parseFloat(style.fontWeight),
      stretch: Number.parseFloat(style.fontStretch),
      transform: style.textTransform,
      tag: element.tagName.toLowerCase(),
    });
  }
  return {
    pieces,
    bodyClass: document.body.className,
    loaded: [...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family.replaceAll(/["']/g, '')),
  };
}

async function readPieces(browser, options) {
  const seen = new Map();
  const perWindow = {};
  for (const window of WINDOWS) {
    const context = await browser.newContext({ ...window.use, locale: 'en-IN' });
    try {
      const page = await context.newPage();
      const response = await page.goto(`${options.base}${options.path}`, { waitUntil: 'load' });
      if (response === null || response.status() !== 200) {
        fail(`${options.base}${options.path} answered ${response?.status() ?? 'nothing'}.`);
      }
      await page.evaluate(() => document.fonts.ready);
      const read = await page.evaluate(piecesOnPage, { family: FAMILY });
      if (!read.loaded.includes(FAMILY)) {
        fail(
          `${options.path} did not load ${FAMILY} (body class "${read.bodyClass}"). Only a page drawn ` +
            'in the peacock palette is set in it.',
        );
      }
      perWindow[window.name] = read.pieces;
      for (const piece of read.pieces) {
        const key = JSON.stringify([
          piece.text,
          piece.size,
          piece.weight,
          piece.stretch,
          piece.transform,
        ]);
        if (!seen.has(key)) seen.set(key, piece);
      }
    } finally {
      await context.close();
    }
  }
  return { pieces: [...seen.values()], perWindow };
}

// ---------- measuring ----------

/** Sets every piece in a family and answers with the widths. Runs in the measuring page. */
function widthsOf({ pieces, families }) {
  const bench = document.getElementById('bench');
  return pieces.map((piece, index) => {
    const span = document.createElement('span');
    span.textContent = piece.text;
    span.style.fontFamily = `'${families[index]}'`;
    span.style.fontSize = `${piece.size}px`;
    span.style.fontWeight = String(piece.weight);
    span.style.fontStretch = `${piece.stretch}%`;
    span.style.textTransform = piece.transform;
    bench.append(span);
    const { width } = span.getBoundingClientRect();
    span.remove();
    return width;
  });
}

/** Archivo's height above and below the line and the gap between lines, as parts of its size. */
function metricsOf({ family }) {
  const size = 1000;
  const context = document.createElement('canvas').getContext('2d');
  context.font = `400 ${size}px '${family}'`;
  const measured = context.measureText('Hxg');
  const line = document.createElement('span');
  line.textContent = 'Hxg';
  line.style.fontFamily = `'${family}'`;
  line.style.fontSize = `${size}px`;
  line.style.lineHeight = 'normal';
  document.getElementById('bench').append(line);
  const { height } = line.getBoundingClientRect();
  line.remove();
  const ascent = measured.fontBoundingBoxAscent / size;
  const descent = measured.fontBoundingBoxDescent / size;
  return { ascent, descent, lineGap: Math.max(0, height / size - ascent - descent) };
}

/**
 * Where a line of text stands when its height is left to the font: how far the baseline is
 * below the top of the line and how high the line is, as parts of the font size.
 */
function lineOf({ family, weight, stretch }) {
  const size = 1000;
  const line = document.createElement('div');
  line.style.fontFamily = `'${family}'`;
  line.style.fontSize = `${size}px`;
  line.style.fontWeight = String(weight);
  line.style.fontStretch = `${stretch}%`;
  line.style.lineHeight = 'normal';
  // An empty box that is laid out like a letter stands on the baseline.
  const mark = document.createElement('span');
  mark.style.width = '0';
  mark.style.height = '0';
  line.append('Hxg', mark);
  document.getElementById('bench').append(line);
  const box = line.getBoundingClientRect();
  const baseline = (mark.getBoundingClientRect().top - box.top) / size;
  line.remove();
  return { baseline, height: box.height / size };
}

const percent = (share, digits = 2) => `${(share * 100).toFixed(digits)}%`;
const signed = (share) => `${share >= 0 ? '+' : ''}${(share * 100).toFixed(1)} %`;
const shortened = (text, length) =>
  text.length > length ? `${text.slice(0, length - 3)}...` : text;
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

async function measure(browser, options, typeface, standIns, pieces) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  try {
    // Each device font once more under a name of its own, bare: no adjustment, and every
    // weight and width, so that the browser neither swaps the face nor thickens it itself.
    const bare = standIns
      .map(
        (face) =>
          `@font-face { font-family: 'bare-${face.index}'; font-weight: 1 1000; font-stretch: 50% 200%; src: ${face.src}; }`,
      )
      .join('\n');
    const asDeclared = standIns.map((face) => face.rule).join('\n');
    await page.setContent(
      `<!doctype html><meta charset="utf-8"><style>${typeface}\n${bare}\n${asDeclared}\n` +
        '#bench { position: absolute; left: 0; top: 0; white-space: nowrap; letter-spacing: 0; }' +
        '#bench span { display: inline-block; }</style><div id="bench"></div>',
    );

    // A face that could not be had is no error to the browser: it shows another font and says
    // nothing. So ask for each by name first.
    const missing = await page.evaluate(
      async ({ family, count }) => {
        const names = [family, ...Array.from({ length: count }, (_, index) => `bare-${index}`)];
        const absent = [];
        for (const name of names) {
          const faces = await document.fonts.load(`400 20px '${name}'`, 'Hxg ₹').catch(() => []);
          if (faces.length === 0) absent.push(name);
        }
        return absent;
      },
      { family: FAMILY, count: standIns.length },
    );
    if (missing.length > 0) {
      fail(
        `These fonts could not be loaded on this machine: ${missing.join(', ')}. The stand-in faces ` +
          `name fonts of the device (${standIns.map((face) => face.src).join(' | ')}); measure on a ` +
          'machine that has them.',
      );
    }

    const metrics = await page.evaluate(metricsOf, { family: FAMILY });
    const assigned = pieces.map((piece) => standInFor(standIns, piece.weight, piece.stretch));
    const inTypeface = await page.evaluate(widthsOf, {
      pieces,
      families: pieces.map(() => FAMILY),
    });
    const inDevice = await page.evaluate(widthsOf, {
      pieces,
      families: assigned.map((face) => `bare-${face.index}`),
    });
    // And as a visitor sees it before Archivo is there: the family as fonts.css declares it.
    const inStandIn = await page.evaluate(widthsOf, {
      pieces,
      families: pieces.map(() => STAND_IN),
    });

    const faces = [];
    for (const face of standIns) {
      const own = pieces
        .map((piece, index) => ({
          piece,
          typeface: inTypeface[index],
          device: inDevice[index],
          standIn: inStandIn[index],
        }))
        .filter((_, index) => assigned[index] === face);
      if (own.length === 0) {
        faces.push({ ...face, pieces: 0, characters: 0, sizeAdjust: null });
        continue;
      }
      const sizeAdjust = sum(own, 'typeface') / sum(own, 'device');
      // How far each piece is off once the number is applied: its width in the stand-in face
      // against its width in Archivo.
      const off = own.map((row) => ({
        ...row,
        off: (row.device * sizeAdjust - row.typeface) / row.typeface,
        px: row.device * sizeAdjust - row.typeface,
      }));
      const groups = new Map();
      for (const row of own) {
        const key = `${row.piece.weight} / ${row.piece.stretch} %`;
        const group = groups.get(key) ?? {
          weight: row.piece.weight,
          stretch: row.piece.stretch,
          pieces: 0,
          characters: 0,
          typeface: 0,
          device: 0,
          examples: [],
        };
        group.pieces += 1;
        group.characters += row.piece.text.length;
        group.typeface += row.typeface;
        group.device += row.device;
        if (group.examples.length < 3) {
          group.examples.push(`<${row.piece.tag}> "${shortened(row.piece.text, 28)}"`);
        }
        groups.set(key, group);
      }

      // What fonts.css holds now. A piece the browser shows in another face than the one
      // worked out here is as wide as neither face's number makes it.
      const declared = Number.parseFloat(face.now.sizeAdjust ?? '100') / 100;
      const elsewhere = own.filter((row) => {
        const expected = row.device * declared;
        return Math.abs(row.standIn - expected) > Math.max(0.75, expected * 0.0075);
      });
      const most = [...groups.values()].toSorted((a, b) => b.characters - a.characters)[0];
      const asked = { weight: most.weight, stretch: most.stretch };
      const line = {
        ...asked,
        typeface: await page.evaluate(lineOf, { family: FAMILY, ...asked }),
        standIn: await page.evaluate(lineOf, { family: STAND_IN, ...asked }),
      };

      faces.push({
        ...face,
        pieces: own.length,
        characters: own.reduce((total, row) => total + row.piece.text.length, 0),
        sizeAdjust,
        ascentOverride: metrics.ascent / sizeAdjust,
        descentOverride: metrics.descent / sizeAdjust,
        lineGapOverride: metrics.lineGap / sizeAdjust,
        narrowest: Math.min(...off.map((row) => row.off)),
        widest: Math.max(...off.map((row) => row.off)),
        groups: [...groups.entries()].map(([name, group]) => ({
          name,
          pieces: group.pieces,
          characters: group.characters,
          alone: group.typeface / group.device,
          off: (group.device * sizeAdjust - group.typeface) / group.typeface,
          examples: group.examples,
        })),
        worst: off
          .toSorted((a, b) => Math.abs(b.px) - Math.abs(a.px))
          .slice(0, 5)
          .map((row) => ({
            text: shortened(row.piece.text, 60),
            size: row.piece.size,
            weight: row.piece.weight,
            stretch: row.piece.stretch,
            typeface: row.typeface,
            px: row.px,
          })),
        asItStands: {
          all: (sum(own, 'standIn') - sum(own, 'typeface')) / sum(own, 'typeface'),
          narrowest: Math.min(...own.map((row) => (row.standIn - row.typeface) / row.typeface)),
          widest: Math.max(...own.map((row) => (row.standIn - row.typeface) / row.typeface)),
          line,
          elsewhere: elsewhere.map((row) => ({
            text: shortened(row.piece.text, 60),
            weight: row.piece.weight,
            stretch: row.piece.stretch,
            expected: row.device * declared,
            measured: row.standIn,
          })),
        },
      });
    }
    return { metrics, faces, version: browser.version() };
  } finally {
    await page.close();
  }
}

function report(options, result, counts) {
  const lines = [
    `Stand-in faces of ${FAMILY}, measured on ${options.base}${options.path} in Chromium ${result.version}.`,
    `Pieces of text set in ${FAMILY}: ${counts['360']} at 360 px wide, ${counts['1440']} at 1440 px, ${counts.distinct} different ones.`,
    `${FAMILY} itself: ${percent(result.metrics.ascent)} of its size above the line, ${percent(result.metrics.descent)} below, ${percent(result.metrics.lineGap)} between lines.`,
    '',
  ];
  for (const face of result.faces) {
    lines.push(
      `Face ${face.index + 1}: weights ${face.weight.join(' to ')}, widths ${face.stretch.join(' to ')} %, ${face.src}`,
    );
    if (face.sizeAdjust === null) {
      lines.push('  No text of the page is shown in this face. Nothing to measure.', '');
      continue;
    }
    const { asItStands } = face;
    lines.push(
      `  ${face.pieces} pieces, ${face.characters} characters`,
      `  size-adjust: ${percent(face.sizeAdjust)};`,
      `  ascent-override: ${percent(face.ascentOverride)};`,
      `  descent-override: ${percent(face.descentOverride)};`,
      `  line-gap-override: ${percent(face.lineGapOverride)};`,
      `  With these, a single piece is between ${signed(face.narrowest)} and ${signed(face.widest)} of its width in ${FAMILY}.`,
      '  By weight and width (the number each would need alone, and how far it is off with the one above):',
      ...face.groups.map(
        (group) =>
          `    ${group.name.padEnd(12)} ${String(group.pieces).padStart(4)} pieces ${String(group.characters).padStart(6)} characters   alone ${percent(group.alone)}   off ${signed(group.off)}   ${group.examples.join(', ')}`,
      ),
      '  Furthest off, in px:',
      ...face.worst.map(
        (row) =>
          `    ${row.px >= 0 ? '+' : ''}${row.px.toFixed(1)} px of ${row.typeface.toFixed(1)}   ${row.size}px ${row.weight} ${row.stretch}%   "${row.text}"`,
      ),
      `  In fonts.css now: size-adjust ${face.now.sizeAdjust ?? 'none'}, ascent-override ${face.now.ascentOverride ?? 'none'}, descent-override ${face.now.descentOverride ?? 'none'}, line-gap-override ${face.now.lineGapOverride ?? 'none'}`,
      `    With those, all its pieces together are ${signed(asItStands.all)} of their width in ${FAMILY}, a single piece between ${signed(asItStands.narrowest)} and ${signed(asItStands.widest)}.`,
      `    A line at ${asItStands.line.weight} / ${asItStands.line.stretch} %: baseline ${percent(asItStands.line.standIn.baseline)} of the size below its top and ${percent(asItStands.line.standIn.height)} high; in ${FAMILY} ${percent(asItStands.line.typeface.baseline)} and ${percent(asItStands.line.typeface.height)}.`,
    );
    if (asItStands.elsewhere.length > 0) {
      lines.push(
        `    NOT TO BE TRUSTED: the browser shows ${asItStands.elsewhere.length} of these pieces in another face than this script worked out. The first:`,
        ...asItStands.elsewhere
          .slice(0, 3)
          .map(
            (row) =>
              `      ${row.weight} ${row.stretch}%  expected ${row.expected.toFixed(1)} px, is ${row.measured.toFixed(1)} px   "${row.text}"`,
          ),
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

const options = readOptions();
const declared = facesOf(readFileSync(FONTS_CSS, 'utf8'));
const typeface = typefaceCss(declared);
const standIns = standInsOf(declared);

const browser = await chromium.launch();
try {
  const { pieces, perWindow } = await readPieces(browser, options);
  if (pieces.length === 0) fail(`No text of ${options.path} is set in ${FAMILY}.`);
  const result = await measure(browser, options, typeface, standIns, pieces);
  const counts = {
    360: perWindow['360'].length,
    1440: perWindow['1440'].length,
    distinct: pieces.length,
  };
  console.log(report(options, result, counts));
  if (options.json !== undefined) {
    writeFileSync(
      options.json,
      `${JSON.stringify({ measuredAt: new Date().toISOString(), base: options.base, path: options.path, counts, ...result }, null, 2)}\n`,
    );
    console.log(`Wrote ${options.json}`);
  }
  if (result.faces.some((face) => (face.asItStands?.elsewhere.length ?? 0) > 0)) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
