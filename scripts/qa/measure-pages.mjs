// Measures what the store's public pages cost a browser: bytes, requests, and the browser's
// own timings. It loads each page in Chromium (the Playwright that is installed), several
// times with an empty cache and, each time, once more with the cache that load left behind.
//
//   node scripts/qa/measure-pages.mjs --base http://127.0.0.1:4373 [options]
//
// Options:
//   --base <origin>      the site to measure (required). Start it with scripts/qa/serve.mjs.
//   --runs <n>           loads per page, width and cache state (default 5); the median is kept
//   --network <name>     none (default): this machine's loopback, as fast as it goes
//                        slow4g: 1.6 Mbit/s down, 750 kbit/s up, 150 ms per round trip, set in
//                        the browser. Timings then follow bytes and round trips far more than
//                        they follow how busy this machine is.
//   --pictures           also measure a product page with photographs. The sample catalogue
//                        has none, so three generated test pictures are first added to one
//                        sample product through the back office (once: it is skipped when the
//                        product already has pictures). Needs the demo accounts.
//   --search <text>      what the search page looks for (default "hinge")
//   --page <name=path>   measure this page instead of the usual list; may be repeated
//   --label <text>       recorded in the output (for example "before" or "after")
//   --out <file>         write the full result as JSON, with every file of each page's first load
//   --markdown <file>    write the table as Markdown (it is always printed as well)
//
// What is measured, per page, at 360 and at 1440 px, cold and warm:
//   HTML        bytes on the wire and bytes after decompression; time to first byte
//   scripts, styles, fonts, images, other
//               number of requests and bytes on the wire (0 for a file taken from the cache)
//   LCP         time of the largest contentful paint, and which element it was
//   CLS         the sum of the layout shifts that no input caused
// Sizes and counts do not depend on how busy the machine is. Timings do: compare medians of
// runs made under the same conditions, and prefer --network slow4g for a comparison.
//
// It changes nothing in the store, except that --pictures adds pictures to one sample product.
/* global document, window -- three functions below are handed to the browser and run in the page */
import { writeFileSync } from 'node:fs';
import { cpus, platform, release, totalmem } from 'node:os';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { DEMO, DEMO_PASSWORD } from '../../e2e/settings.ts';

const VIEWPORTS = [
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

const NETWORKS = {
  none: null,
  slow4g: {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  },
};

const KINDS = ['script', 'style', 'font', 'image', 'other'];
const PICTURE_COUNT = 3;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      runs: { type: 'string', default: '5' },
      network: { type: 'string', default: 'none' },
      pictures: { type: 'boolean', default: false },
      search: { type: 'string', default: 'hinge' },
      page: { type: 'string', multiple: true, default: [] },
      label: { type: 'string', default: '' },
      out: { type: 'string' },
      markdown: { type: 'string' },
    },
  });
  if (values.base === undefined) fail('Usage: node scripts/qa/measure-pages.mjs --base <origin>');
  const base = new URL(values.base).origin;
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1 || runs > 50) fail('--runs must be between 1 and 50.');
  if (!(values.network in NETWORKS)) {
    fail(`--network must be one of: ${Object.keys(NETWORKS).join(', ')}`);
  }
  const pages = values.page.map((text) => {
    const at = text.indexOf('=');
    if (at < 1 || !text.slice(at + 1).startsWith('/')) fail(`--page wants name=/path, not ${text}`);
    return { name: text.slice(0, at), path: text.slice(at + 1) };
  });
  return { ...values, base, runs, pages };
}

async function getJson(base, path) {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

/** The pages to measure, found from what the catalogue holds: nothing is named in advance. */
async function discoverPages(options) {
  const categories = (await getJson(options.base, '/api/v1/categories')).items;
  for (const category of categories.filter((entry) => entry.parentSlug === null)) {
    const list = await getJson(
      options.base,
      `/api/v1/products?category=${encodeURIComponent(category.slug)}&pageSize=2`,
    );
    if (list.items.length < 2) continue;
    const [first, second] = list.items;
    const pages = [
      { name: 'Home', path: '/' },
      { name: 'Category list', path: `/c/${category.slug}` },
      { name: 'Search', path: `/search?q=${encodeURIComponent(options.search)}` },
      { name: 'Product', path: `/p/${first.slug}` },
      { name: 'Cart (empty)', path: '/cart' },
    ];
    return { pages, pictureProduct: second };
  }
  throw new Error('No category with two products was found. Seed the sample catalogue first.');
}

/** A photograph-like JPEG, made by the browser: no file is read and no library is needed. */
async function testPicture(browser, index) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  await page.setContent('<canvas id="c" width="1600" height="1200"></canvas>');
  await page.addStyleTag({ content: 'html,body{margin:0}canvas{display:block}' });
  await page.evaluate((seed) => {
    const canvas = document.getElementById('c');
    const context = canvas.getContext('2d');
    const shade = context.createLinearGradient(0, 0, 1600, 1200);
    shade.addColorStop(0, `hsl(${seed * 97}, 30%, 78%)`);
    shade.addColorStop(1, `hsl(${seed * 97 + 40}, 35%, 42%)`);
    context.fillStyle = shade;
    context.fillRect(0, 0, 1600, 1200);
    // Fine detail, as a photograph has: it is what gives the file a photograph's weight.
    let state = seed * 7919 + 1;
    const next = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let count = 0; count < 9000; count += 1) {
      context.fillStyle = `hsla(${next() * 360}, 40%, ${30 + next() * 50}%, 0.35)`;
      context.fillRect(next() * 1600, next() * 1200, 2 + next() * 22, 2 + next() * 22);
    }
    context.fillStyle = 'rgba(0, 0, 0, 0.72)';
    context.font = '600 72px sans-serif';
    context.fillText(`Test picture ${seed}: not a product`, 90, 620);
  }, index);
  const buffer = await page.screenshot({ type: 'jpeg', quality: 82 });
  await page.close();
  return buffer;
}

/**
 * Gives one sample product three approved pictures, the way staff would: through the back
 * office, signed in as the demo catalogue account. A product that already has pictures is
 * left alone, so this can be run before every measurement.
 */
async function preparePictures(browser, options, product) {
  const detail = await getJson(options.base, `/api/v1/products/${product.slug}`);
  if (detail.images.length > 0) {
    // The database knows the pictures; the files are in the folder the API was started with.
    const file = await fetch(new URL(detail.images[0].url, options.base));
    if (!file.ok) {
      throw new Error(
        `${product.slug} has pictures on record, but the first answers ${file.status}: the API is ` +
          'not using the picture folder they were stored in. Start it with the same --state ' +
          'folder as before, or measure without --pictures.',
      );
    }
    return detail.images.length;
  }

  const context = await browser.newContext({ baseURL: options.base });
  try {
    const { csrfToken } = await (await context.request.get('/api/v1/auth/csrf')).json();
    const signedIn = await context.request.post('/api/v1/auth/session', {
      headers: { Origin: options.base, 'X-CSRF-Token': csrfToken },
      data: { email: DEMO.catalogue.email, password: DEMO_PASSWORD },
    });
    if (signedIn.status() !== 200) {
      throw new Error(`The demo catalogue account could not sign in (${signedIn.status()}).`);
    }
    const found = await context.request.get(
      `/api/v1/admin/catalogue/products?q=${encodeURIComponent(product.sku)}`,
    );
    const id = (await found.json()).items?.[0]?.id;
    if (id === undefined) throw new Error(`${product.sku} was not found in the back office.`);

    const page = await context.newPage();
    await page.goto(`/admin/catalogue/${id}`);
    const section = page.getByRole('region', { name: 'Pictures' });
    for (let index = 1; index <= PICTURE_COUNT; index += 1) {
      await section
        .getByLabel('What the picture shows')
        .fill(`Test picture ${index}, generated for the page measurements (not a product)`);
      await section
        .getByLabel('Where the picture comes from')
        .fill('Generated by scripts/qa/measure-pages.mjs');
      await section.getByLabel('Picture file').setInputFiles({
        name: `measure-${index}.jpg`,
        mimeType: 'image/jpeg',
        buffer: await testPicture(browser, index),
      });
      await section.getByRole('button', { name: 'Add picture' }).click();
      await section.getByRole('status').filter({ hasText: 'has been added' }).waitFor();
      await section
        .getByRole('button', { name: /^Approve/ })
        .first()
        .click();
      await section.getByRole('status').filter({ hasText: 'has been approved' }).waitFor();
    }
  } finally {
    await context.close();
  }
  return (await getJson(options.base, `/api/v1/products/${product.slug}`)).images.length;
}

/** Runs in the page before anything else: keeps what the browser reports as it happens. */
function watchPaintsAndShifts() {
  const seen = { lcp: null, cls: 0, shifts: 0 };
  window.__measured = seen;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      seen.lcp = {
        time: entry.startTime,
        tag: entry.element?.tagName.toLowerCase() ?? null,
        url: entry.url === '' ? null : entry.url,
      };
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.hadRecentInput) continue;
      seen.cls += entry.value;
      seen.shifts += 1;
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

/** Runs in the page once it is quiet: the browser's own record of the load. */
function readEntries() {
  const [navigation] = performance.getEntriesByType('navigation');
  return {
    html: {
      transferred: navigation.transferSize,
      decoded: navigation.decodedBodySize,
      ttfb: navigation.responseStart - navigation.requestStart,
      domContentLoaded: navigation.domContentLoadedEventEnd,
      load: navigation.loadEventEnd,
    },
    resources: performance.getEntriesByType('resource').map((entry) => ({
      url: entry.name,
      transferred: entry.transferSize,
      decoded: entry.decodedBodySize,
    })),
    ...window.__measured,
  };
}

function kindOf(url) {
  const { pathname } = new URL(url);
  if (pathname.startsWith('/api/v1/media/')) return 'image';
  if (/\.(?:js|mjs)$/.test(pathname)) return 'script';
  if (pathname.endsWith('.css')) return 'style';
  if (/\.(?:woff2?|ttf|otf)$/.test(pathname)) return 'font';
  if (/\.(?:png|jpe?g|webp|gif|svg|ico|avif)$/.test(pathname)) return 'image';
  return 'other';
}

/** One load of one page. `headers` collects the caching header each kind of file came with. */
async function loadOnce(context, url, network, headers) {
  const page = await context.newPage();
  try {
    if (network !== null) {
      const session = await context.newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.emulateNetworkConditions', network);
    }
    page.on('response', (response) => {
      if (!response.url().startsWith(new URL(url).origin)) return;
      const kind = response.url() === url ? 'html' : kindOf(response.url());
      const value = response.headers()['cache-control'] ?? '(none)';
      (headers[kind] ??= new Set()).add(value);
    });
    const response = await page.goto(url, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 120_000 });
    // The largest paint is final once the page is quiet; give the observer its turn.
    await page.waitForTimeout(250);
    const seen = await page.evaluate(readEntries);

    const kinds = Object.fromEntries(
      KINDS.map((kind) => [kind, { count: 0, transferred: 0, decoded: 0 }]),
    );
    for (const resource of seen.resources) {
      const sum = kinds[kindOf(resource.url)];
      sum.count += 1;
      sum.transferred += resource.transferred;
      sum.decoded += resource.decoded;
    }
    const total =
      seen.html.transferred + KINDS.reduce((sum, kind) => sum + kinds[kind].transferred, 0);
    return {
      status: response?.status() ?? 0,
      html: seen.html,
      kinds,
      requests: 1 + seen.resources.length,
      total,
      files: seen.resources
        .map((resource) => ({
          path: new URL(resource.url).pathname,
          kind: kindOf(resource.url),
          transferred: resource.transferred,
          decoded: resource.decoded,
        }))
        .sort((one, other) => other.transferred - one.transferred),
      lcp: seen.lcp,
      cls: seen.cls,
      shifts: seen.shifts,
    };
  } finally {
    await page.close();
  }
}

function median(values) {
  const sorted = values.filter((value) => typeof value === 'number').sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarise(loads) {
  const of = (pick) => median(loads.map(pick));
  const lcpElements = [
    ...new Set(loads.map((load) => (load.lcp === null ? 'none' : (load.lcp.tag ?? 'unknown')))),
  ];
  return {
    statuses: [...new Set(loads.map((load) => load.status))],
    html: {
      transferred: of((load) => load.html.transferred),
      decoded: of((load) => load.html.decoded),
      ttfb: of((load) => load.html.ttfb),
      domContentLoaded: of((load) => load.html.domContentLoaded),
      load: of((load) => load.html.load),
    },
    kinds: Object.fromEntries(
      KINDS.map((kind) => [
        kind,
        {
          count: of((load) => load.kinds[kind].count),
          transferred: of((load) => load.kinds[kind].transferred),
          decoded: of((load) => load.kinds[kind].decoded),
        },
      ]),
    ),
    requests: of((load) => load.requests),
    total: of((load) => load.total),
    lcp: of((load) => load.lcp?.time),
    lcpElements,
    lcpIsPicture: loads.some((load) => load.lcp?.url != null),
    cls: of((load) => load.cls),
    clsMax: Math.max(...loads.map((load) => load.cls)),
    ttfbRange: [
      Math.min(...loads.map((load) => load.html.ttfb)),
      Math.max(...loads.map((load) => load.html.ttfb)),
    ],
    lcpRange: [
      Math.min(...loads.map((load) => load.lcp?.time ?? Infinity)),
      Math.max(...loads.map((load) => load.lcp?.time ?? 0)),
    ],
  };
}

async function measure(browser, options, pages) {
  const network = NETWORKS[options.network];
  const results = [];
  for (const target of pages) {
    for (const viewport of VIEWPORTS) {
      const url = `${options.base}${target.path}`;
      const cold = [];
      const warm = [];
      const headers = {};
      for (let run = 0; run < options.runs; run += 1) {
        // A new context has no cache and no cookies: a first visit.
        const context = await browser.newContext({ locale: 'en-IN', ...viewport.use });
        await context.addInitScript(watchPaintsAndShifts);
        try {
          cold.push(await loadOnce(context, url, network, headers));
          // The same visitor again, in a new tab: what the first visit left is used.
          warm.push(await loadOnce(context, url, network, {}));
        } finally {
          await context.close();
        }
      }
      const cacheControl = Object.fromEntries(
        Object.entries(headers).map(([kind, values]) => [kind, [...values].sort()]),
      );
      results.push({
        page: target.name,
        path: target.path,
        width: viewport.name,
        cacheControl,
        cold: summarise(cold),
        warm: summarise(warm),
        // Every file of the first cold load, largest first: what the sums above are made of.
        files: cold[0].files,
      });
      const last = results.at(-1);
      console.error(
        `${target.name} at ${viewport.name}: cold ${kb(last.cold.total)} kB, ` +
          `warm ${kb(last.warm.total)} kB, LCP ${ms(last.cold.lcp)} ms`,
      );
    }
  }
  return results;
}

const kb = (bytes) => (bytes === null ? '–' : (bytes / 1000).toFixed(1));
const ms = (time) => (time === null ? '–' : String(Math.round(time)));

function markdownTable(results) {
  const lines = [
    '| Page | Width | Cache | HTML kB (unpacked) | TTFB ms | Scripts | Styles | Fonts | Images | Other | Requests | Total kB | LCP ms (element) | CLS |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  const cell = (kind) => `${kind.count} / ${kb(kind.transferred)}`;
  for (const result of results) {
    for (const cache of ['cold', 'warm']) {
      const seen = result[cache];
      const odd = seen.statuses.some((status) => status !== 200)
        ? ` (status ${seen.statuses.join(', ')})`
        : '';
      lines.push(
        `| ${result.page}${odd} | ${result.width} | ${cache} | ${kb(seen.html.transferred)} (${kb(seen.html.decoded)}) | ` +
          `${ms(seen.html.ttfb)} | ${KINDS.map((kind) => cell(seen.kinds[kind])).join(' | ')} | ` +
          `${seen.requests} | ${kb(seen.total)} | ${ms(seen.lcp)} (${seen.lcpElements.join(', ')}) | ` +
          `${seen.cls.toFixed(3)} |`,
      );
    }
  }
  lines.push(
    '',
    'Scripts, styles, fonts, images and other: number of requests / kB on the wire. ' +
      'A file taken from the browser cache counts as a request of 0 kB.',
  );
  return lines.join('\n');
}

/** As the repository's formatter would write it, so that a result can be committed as it is. */
async function asJsonFile(value, file) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  try {
    const prettier = await import('prettier');
    const config = await prettier.resolveConfig(file);
    return await prettier.format(text, { ...config, filepath: file });
  } catch {
    return text;
  }
}

const options = readOptions();
const browser = await chromium.launch();
try {
  const found = options.pages.length > 0 ? { pages: options.pages } : await discoverPages(options);
  const pages = [...found.pages];
  let pictures = null;
  if (options.pictures) {
    if (found.pictureProduct === undefined) fail('--pictures cannot be used together with --page.');
    pictures = await preparePictures(browser, options, found.pictureProduct);
    pages.push({ name: `Product, ${pictures} pictures`, path: `/p/${found.pictureProduct.slug}` });
  }

  const started = new Date();
  const results = await measure(browser, options, pages);
  const output = {
    label: options.label,
    measuredAt: started.toISOString(),
    seconds: Math.round((Date.now() - started.getTime()) / 1000),
    base: options.base,
    runs: options.runs,
    network: options.network,
    networkConditions: NETWORKS[options.network],
    browser: `Chromium ${browser.version()} (headless)`,
    node: process.version,
    machine: {
      os: `${platform()} ${release()}`,
      cpu: cpus()[0]?.model ?? 'unknown',
      cores: cpus().length,
      memoryGb: Math.round(totalmem() / 2 ** 30),
    },
    results,
  };
  const table = markdownTable(results);
  if (options.out !== undefined) writeFileSync(options.out, await asJsonFile(output, options.out));
  if (options.markdown !== undefined) writeFileSync(options.markdown, `${table}\n`);
  console.log(table);
} finally {
  await browser.close();
}
