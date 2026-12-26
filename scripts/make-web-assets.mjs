// Makes the two files in apps/web/public that are built from other files.
//
//   font-licences.txt   The copyright notice and licence of each font the site serves, copied
//                       from the installed font packages. The site's footer links to it.
//   share-image.png     The picture shown when a page of the site is shared: an original
//                       drawing, 1200 by 630 pixels.
//
//   node scripts/make-web-assets.mjs           rebuild both (starts Playwright's Chromium)
//   node scripts/make-web-assets.mjs --check   fail if either is missing, or if the licence
//                                              file no longer matches the installed packages
//
// Run it after changing the version of a font package, the brand name or the drawing below.
// The check cannot tell whether the picture is out of date; it only confirms it is a PNG of
// the right size.
/* global document -- the functions given to page.evaluate run in the browser */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = resolve(ROOT, 'apps/web/public');
const LICENCES_FILE = resolve(PUBLIC_DIR, 'font-licences.txt');
const SHARE_IMAGE_FILE = resolve(PUBLIC_DIR, 'share-image.png');
const SHARE_IMAGE = { width: 1200, height: 630 };

/** The fonts in apps/web/app/styles/fonts.css, in the order the licence file lists them. */
const FONTS = [
  {
    name: 'Inter',
    packageName: '@fontsource/inter',
    use: 'body text and controls of the back office',
  },
  {
    name: 'Barlow Semi Condensed',
    packageName: '@fontsource/barlow-semi-condensed',
    use: 'headings of the back office',
  },
  { name: 'JetBrains Mono', packageName: '@fontsource/jetbrains-mono', use: 'product codes' },
  { name: 'Archivo', packageName: '@fontsource-variable/archivo', use: 'the store' },
];

/** Where npm installed a package: in the web workspace, or hoisted to the repository root. */
function packageDir(packageName) {
  for (const base of [resolve(ROOT, 'apps/web/node_modules'), resolve(ROOT, 'node_modules')]) {
    const candidate = resolve(base, packageName);
    if (existsSync(resolve(candidate, 'package.json'))) return candidate;
  }
  throw new Error(`${packageName} is not installed. Run "npm ci" first.`);
}

function fontLicencesText() {
  const fonts = FONTS.map((font) => {
    const dir = packageDir(font.packageName);
    const manifest = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'));
    const licence = readFileSync(resolve(dir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim();
    return { ...font, version: manifest.version, licenceId: manifest.license, licence };
  });

  const rule = '-'.repeat(72);
  const lines = [
    'Fonts used on this site',
    '=======================',
    '',
    'The site serves the typefaces below from its own address. Nothing is loaded',
    'from another site. Each typeface is used unmodified, under the licence named',
    'beside it. The copyright notice and the full licence text of each follow, as',
    'they are distributed with the package the font files were taken from.',
    '',
    ...fonts.map(
      (font, index) =>
        `${index + 1}. ${font.name}: ${font.use}. ${font.packageName} ${font.version}, licence ${font.licenceId}.`,
    ),
    '',
  ];
  for (const font of fonts) {
    lines.push(
      rule,
      `${font.name} (${font.packageName} ${font.version})`,
      rule,
      '',
      font.licence,
      '',
    );
  }
  return `${lines.join('\n')}\n`;
}

function fontDataUrl(packageName, file) {
  const bytes = readFileSync(resolve(packageDir(packageName), 'files', file));
  return `data:font/woff2;base64,${bytes.toString('base64')}`;
}

/** The brand name, read from the one place the site defines it. */
function brandName() {
  const source = readFileSync(resolve(ROOT, 'apps/web/app/lib/site.ts'), 'utf8');
  const match = /export const BRAND_NAME = '([^']+)';/.exec(source);
  if (match?.[1] === undefined) throw new Error('BRAND_NAME not found in apps/web/app/lib/site.ts');
  return match[1];
}

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * The share picture as a page: the store's name, the site's one-line promise, and a drawing
 * of a butt hinge with its dimensions, in the colours of the store: the peacock palette of apps/web/app/app.css.
 * The drawing is written out below and depends on no file of the web app. All of it is
 * original; there is no photograph and nothing borrowed.
 */
function shareImageHtml() {
  const wall = '#00464e';
  const ink = '#06282d';
  const accent = '#ff6b42';
  const sunken = '#cfe1df';
  const border = '#9fb4b6';
  const borderStrong = '#5d7275';
  const inkMuted = '#36565a';

  // The ruler along the bottom edge, as under every page heading: a mark every 8, a longer
  // one every 40.
  let ticks = '';
  for (let x = 72; x <= 1128; x += 8) {
    const long = (x - 72) % 40 === 0;
    ticks += `<path d="M${x} ${long ? 584 : 590}V596" stroke="#ffffff" stroke-opacity="${long ? 0.55 : 0.25}"/>`;
  }

  const screwHoles = [
    [181, 92],
    [207, 165],
    [181, 238],
    [299, 92],
    [273, 165],
    [299, 238],
  ]
    .map(
      ([cx, cy]) =>
        `<circle cx="${cx}" cy="${cy}" r="10" fill="#ffffff" stroke="${ink}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="4" fill="${ink}"/>`,
    )
    .join('');

  const face = (family, weight, packageName, file) =>
    `@font-face { font-family: '${family}'; font-weight: ${weight}; src: url(${fontDataUrl(packageName, file)}) format('woff2'); }`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
${face('Archivo', '100 900; font-stretch: 62% 125%', '@fontsource-variable/archivo', 'archivo-latin-wdth-normal.woff2')}
${face('JetBrains Mono', 500, '@fontsource/jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff2')}
html, body { margin: 0; background: ${wall}; }
svg { display: block; }
.heading { font-family: 'Archivo'; font-weight: 750; font-stretch: 112%; letter-spacing: -0.02em; }
.body { font-family: 'Archivo'; font-weight: 400; }
.mono { font-family: 'JetBrains Mono'; font-weight: 500; }
</style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_IMAGE.width}" height="${SHARE_IMAGE.height}" viewBox="0 0 ${SHARE_IMAGE.width} ${SHARE_IMAGE.height}">
  <rect width="${SHARE_IMAGE.width}" height="${SHARE_IMAGE.height}" fill="${wall}"/>

  <!-- The placeholder mark, a hexagonal nut, and the store's name -->
  <g transform="translate(72 64) scale(2)">
    <path d="M29 16l-6.5 11.26h-13L3 16 9.5 4.740h13z" fill="${accent}"/>
    <circle cx="16" cy="16" r="5.5" fill="${wall}"/>
  </g>
  <text x="150" y="114" class="heading" font-size="50" fill="#ffffff">${escapeXml(brandName())}</text>

  <text class="heading" font-size="58" fill="#ffffff">
    <tspan x="72" y="262">The right fitting,</tspan>
    <tspan x="72" y="332">in the quantity</tspan>
    <tspan x="72" y="402">the job needs</tspan>
  </text>
  <text class="body" font-size="24" fill="#ffffff" fill-opacity="0.85">
    <tspan x="72" y="462">Hardware and fittings for homes, offices</tspan>
    <tspan x="72" y="496">and contractors, priced by the pack.</tspan>
  </text>
  <text x="72" y="556" class="mono" font-size="16" letter-spacing="0.6" fill="${accent}">DEMONSTRATION BUILD · SAMPLE PRODUCTS AND PRICES</text>
  ${ticks}

  <!-- The drawing sheet: a butt hinge with its two dimensions -->
  <g transform="translate(660 112)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect x="1" y="1" width="478" height="378" rx="8" fill="#ffffff" stroke="${border}"/>
    <rect x="14" y="14" width="452" height="352" stroke="${borderStrong}"/>
    <g stroke="${ink}" stroke-width="2.5">
      <rect x="161" y="60" width="67" height="210" rx="4" fill="${sunken}"/>
      <rect x="252" y="60" width="67" height="210" rx="4" fill="${sunken}"/>
      <rect x="228" y="52" width="24" height="226" rx="8" fill="${accent}"/>
      <path d="M228 97.2h24M228 142.4h24M228 187.6h24M228 232.8h24"/>
    </g>
    ${screwHoles}
    <path d="M153 60H96M153 270H96M106 60v210" stroke="${inkMuted}"/>
    <path d="M101 65l10-10M101 275l10-10" stroke="${ink}" stroke-width="2"/>
    <text x="92" y="165" transform="rotate(-90 92 165)" text-anchor="middle" class="mono" font-size="15" fill="${ink}" stroke="none">100</text>
    <path d="M161 278v34M319 278v34M161 302h158" stroke="${inkMuted}"/>
    <path d="M156 307l10-10M314 307l10-10" stroke="${ink}" stroke-width="2"/>
    <text x="240" y="325" text-anchor="middle" class="mono" font-size="15" fill="${ink}" stroke="none">75</text>
    <path d="M262 328h204M262 328v38" stroke="${borderStrong}"/>
    <text x="272" y="345" class="mono" font-size="11" fill="${ink}" stroke="none">BUTT HINGE · 100 × 75 mm</text>
    <text x="272" y="359" class="mono" font-size="10" fill="${inkMuted}" stroke="none">SAMPLE DRAWING · NOT TO SCALE</text>
  </g>
</svg>
</body>
</html>`;
}

async function makeShareImage() {
  // Playwright is a development dependency of the repository root.
  const require = createRequire(resolve(ROOT, 'package.json'));
  const { chromium } = require('@playwright/test');

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: SHARE_IMAGE, deviceScaleFactor: 1 });
    await page.setContent(shareImageHtml());
    await page.evaluate(() => document.fonts.ready);
    // A font that did not load would be drawn in a fallback face without any error.
    const missing = await page.evaluate(() =>
      ["750 58px 'Archivo'", "400 24px 'Archivo'", "500 16px 'JetBrains Mono'"].filter(
        (font) => !document.fonts.check(font),
      ),
    );
    if (missing.length > 0) throw new Error(`Fonts did not load: ${missing.join(', ')}`);
    await page.screenshot({
      path: SHARE_IMAGE_FILE,
      type: 'png',
      clip: { x: 0, y: 0, ...SHARE_IMAGE },
    });
  } finally {
    await browser.close();
  }
}

/** Width and height of a PNG, read from its header; undefined when the file is not a PNG. */
function pngSize(file) {
  const bytes = readFileSync(file);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(signature)) return undefined;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function check() {
  const problems = [];

  if (!existsSync(LICENCES_FILE)) {
    problems.push('apps/web/public/font-licences.txt is missing.');
  } else if (readFileSync(LICENCES_FILE, 'utf8').replace(/\r\n/g, '\n') !== fontLicencesText()) {
    problems.push('apps/web/public/font-licences.txt does not match the installed font packages.');
  }

  if (!existsSync(SHARE_IMAGE_FILE)) {
    problems.push('apps/web/public/share-image.png is missing.');
  } else {
    const size = pngSize(SHARE_IMAGE_FILE);
    if (size?.width !== SHARE_IMAGE.width || size.height !== SHARE_IMAGE.height) {
      problems.push(
        `apps/web/public/share-image.png must be a PNG of ${SHARE_IMAGE.width} by ${SHARE_IMAGE.height} pixels.`,
      );
    }
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error('Run "npm run assets" to rebuild them.');
    process.exit(1);
  }
  console.log('Web assets are present and the font licences match the installed packages.');
}

if (process.argv.includes('--check')) {
  check();
} else {
  writeFileSync(LICENCES_FILE, fontLicencesText());
  console.log('Wrote apps/web/public/font-licences.txt');
  await makeShareImage();
  console.log('Wrote apps/web/public/share-image.png');
}
