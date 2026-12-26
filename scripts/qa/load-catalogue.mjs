// Measures the public catalogue API under a stated load. No dependency: Node's own fetch.
//
//   node scripts/qa/load-catalogue.mjs <base address> [options]
//
//   <base address>        the API's own address, for example http://127.0.0.1:3200
//                         (the script adds /api/v1 itself)
//   --visitors <n>        visitors at the same time                         default 25
//   --duration <s>        seconds that are measured                         default 120
//   --warmup <s>          seconds before that, whose requests are thrown away  default 15
//   --think-min <ms>      shortest pause of a visitor between two requests  default 250
//   --think-max <ms>      longest pause                                     default 750
//   --p95-limit <ms>      the run fails when the overall p95 is above this  default 500
//   --max-error-share <f> the run fails when more requests than this fail   default 0.01
//   --pincodes <a,b,…>    PIN codes for the delivery check. Without it the script makes
//                         up well-formed PIN codes, most of which no store delivers to.
//   --only-category <slug> lists, filters and products of this category only (search, the
//                         suggestions and the home page still read the whole catalogue);
//                         for measuring one large category
//   --seed <n>            the same seed asks the same requests in the same order  default 1
//   --shared-address      every visitor comes from this machine's one address. Without it
//                         each visitor announces an address of its own in X-Forwarded-For,
//                         as the web server does for real visitors; the API believes it only
//                         when TRUST_PROXY_HOPS is 1 and the script talks to the API itself.
//   --json                print the result as JSON only
//   --json-out <file>     also write the result as JSON to a file
//
// What a visitor does: in a loop, one request and then a pause. The request is drawn from
// the mix in MIX below, which is the catalogue requests that the store's own pages make
// (apps/web/app/lib/catalogue.server.ts, landing.server.ts and collections.server.ts): the
// category tree, a category, its list with and without filters and sorting, its filters, a
// search (now and then misspelt), the suggestions, a product, its related products and a
// delivery check. The home page asks five requests: the category tree, its featured products,
// the collections, and twice the comparison, for the products of its cabinet story; so the
// comparison is drawn twice as often as the other two. The sign-in, cart, checkout, payment and mail are not part of it.
//
// Nothing about the catalogue is written here: the categories, products, product codes,
// filter values and search words are read from the API before the run starts.
//
// Exit code: 0 when the overall p95 is within the limit and the run is valid;
//            1 when the overall p95 is above the limit;
//            2 when too many requests failed, or the rate limiter refused any (the numbers
//              of such a run say nothing about the catalogue);
//            3 when the run could not start.
import { writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';

/** Share of each kind of request, in parts of a hundred. */
const MIX = [
  ['category tree', 16],
  ['home: featured products', 5],
  ['home: collections', 5],
  ['home: story products', 10],
  ['category', 7],
  ['list', 8],
  ['list, filtered and sorted', 6],
  ['filters', 8],
  ['search', 6],
  ['search, misspelt', 1],
  ['suggestions', 8],
  ['product', 8],
  ['related products', 8],
  ['delivery check', 4],
];

/** How many catalogue requests one page view of the store makes on average (the home page: 5), for the page-view figure. */
const REQUESTS_PER_PAGE_VIEW = 3;

/** How many products one comparison is asked for (COMPARE_MAX_PRODUCTS of the contracts). */
const COMPARED = 4;

const SORTS = ['name', 'price_asc', 'price_desc', 'newest'];
const REQUEST_TIMEOUT_MS = 30_000;
/** Products read per category before the run, to draw addresses and words from. */
const SAMPLE_PAGE_SIZE = 100;

function usage(message) {
  if (message !== undefined) console.error(message);
  console.error('Usage: node scripts/qa/load-catalogue.mjs <base address> [options]');
  console.error('The options are listed at the top of the script.');
  process.exit(3);
}

function readOptions() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        visitors: { type: 'string', default: '25' },
        duration: { type: 'string', default: '120' },
        warmup: { type: 'string', default: '15' },
        'think-min': { type: 'string', default: '250' },
        'think-max': { type: 'string', default: '750' },
        'p95-limit': { type: 'string', default: '500' },
        'max-error-share': { type: 'string', default: '0.01' },
        pincodes: { type: 'string' },
        'only-category': { type: 'string' },
        seed: { type: 'string', default: '1' },
        'shared-address': { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
        'json-out': { type: 'string' },
      },
    });
  } catch (error) {
    usage(error.message);
  }
  const { values, positionals } = parsed;
  if (positionals.length !== 1) usage('Give exactly one base address.');
  let base;
  try {
    base = new URL(positionals[0]);
  } catch {
    usage(`"${positionals[0]}" is not an address.`);
  }
  if (base.protocol !== 'http:' && base.protocol !== 'https:')
    usage('The base address must be http or https.');

  const number = (name, { min, integer = true }) => {
    const value = Number(values[name]);
    if (!Number.isFinite(value) || value < min || (integer && !Number.isInteger(value))) {
      usage(`--${name} must be ${integer ? 'a whole number' : 'a number'} of at least ${min}.`);
    }
    return value;
  };
  const options = {
    base: base.origin,
    visitors: number('visitors', { min: 1 }),
    durationSeconds: number('duration', { min: 1 }),
    warmupSeconds: number('warmup', { min: 0 }),
    thinkMinMs: number('think-min', { min: 0 }),
    thinkMaxMs: number('think-max', { min: 0 }),
    p95LimitMs: number('p95-limit', { min: 1, integer: false }),
    maxErrorShare: number('max-error-share', { min: 0, integer: false }),
    seed: number('seed', { min: 0 }),
    pincodes: (values.pincodes ?? '')
      .split(',')
      .map((text) => text.trim())
      .filter((text) => text !== ''),
    sharedAddress: values['shared-address'],
    onlyCategory: values['only-category'],
    jsonOnly: values.json,
    jsonOut: values['json-out'],
  };
  if (options.thinkMaxMs < options.thinkMinMs) usage('--think-max is below --think-min.');
  for (const pincode of options.pincodes) {
    if (!/^[1-9][0-9]{5}$/.test(pincode)) usage(`"${pincode}" is not a six-digit PIN code.`);
  }
  return options;
}

/** A small random generator with a seed, so that two runs ask the same requests. */
function seeded(seed) {
  let state = (seed + 0x6d2b79f5) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const pick = (random, list) => list[Math.floor(random() * list.length)];

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return { body: JSON.parse(text), response };
}

/** Reads from the API what the run will ask for. */
async function discover(api, onlyCategory) {
  const { body: tree, response } = await getJson(`${api}/categories`);
  const categories = tree.items
    .map((category) => category.slug)
    .filter((slug) => onlyCategory === undefined || slug === onlyCategory);
  if (categories.length === 0) {
    throw new Error(
      onlyCategory === undefined
        ? 'The store shows no category.'
        : `The store shows no category "${onlyCategory}".`,
    );
  }

  const products = [];
  const filterSets = [];
  const words = new Set();
  let total = 0;
  for (const slug of categories) {
    const { body: page } = await getJson(
      `${api}/products?category=${slug}&pageSize=${SAMPLE_PAGE_SIZE}`,
    );
    // A subcategory's products are in its parent's list as well: count top-level lists only.
    if (tree.items.find((category) => category.slug === slug)?.parentSlug === null)
      total += page.total;
    // Of a long list, four more pages spread over its length, so that the products asked for
    // are not only the first hundred.
    const items = [...page.items];
    const pages = Math.ceil(page.total / SAMPLE_PAGE_SIZE);
    for (let step = 1; step <= 4 && pages > 1; step += 1) {
      const number = Math.max(2, Math.round((pages * step) / 4));
      const { body: more } = await getJson(
        `${api}/products?category=${slug}&pageSize=${SAMPLE_PAGE_SIZE}&page=${number}`,
      );
      items.push(...more.items);
    }
    for (const product of items) {
      if (!products.some((known) => known.slug === product.slug)) {
        products.push({ slug: product.slug, sku: product.sku, category: slug });
      }
      for (const word of product.title.toLowerCase().split(/[^a-z]+/)) {
        if (word.length >= 4) words.add(word);
      }
    }

    const { body: filters } = await getJson(`${api}/categories/${slug}/filters`);
    const choices = [];
    for (const facet of filters.facets ?? []) {
      for (const value of facet.values ?? []) {
        if (value.count === 0) continue;
        if (facet.kind === 'brand') choices.push(['brand', value.value]);
        if (facet.kind === 'attribute') choices.push(['attr', `${facet.code}:${value.value}`]);
      }
    }
    const range = filters.priceRange;
    filterSets.push({
      slug,
      choices,
      price: range === null ? null : { min: range.min.amountMinor, max: range.max.amountMinor },
    });
  }
  if (products.length === 0) throw new Error('The store shows no product.');
  if (words.size === 0) throw new Error('No search word could be taken from the product titles.');

  return {
    categories,
    products,
    filterSets,
    words: [...words].sort(),
    publishedProducts: total,
    rateLimit: response.headers.get('x-ratelimit-limit'),
  };
}

/** A word as somebody might mistype it: one letter in the middle left out. */
function misspelt(word, random) {
  const at = 1 + Math.floor(random() * (word.length - 2));
  return word.slice(0, at) + word.slice(at + 1);
}

function randomPincode(random) {
  return String(100_000 + Math.floor(random() * 900_000));
}

/** The address of one request of each kind. */
function addressOf(kind, catalogue, options, random) {
  const { categories, products, filterSets, words } = catalogue;
  const query = (entries) => new URLSearchParams(entries).toString();
  switch (kind) {
    case 'category tree':
      return '/categories';
    case 'home: featured products':
      return '/products?featured=true';
    case 'home: collections':
      return '/collections';
    case 'home: story products': {
      const slugs = new Set();
      for (let index = 0; index < COMPARED; index += 1) slugs.add(pick(random, products).slug);
      return `/compare?${query([...slugs].map((slug) => ['slug', slug]))}`;
    }
    case 'category':
      return `/categories/${pick(random, categories)}`;
    case 'list':
      return `/products?${query([
        ['category', pick(random, categories)],
        ['page', '1'],
        ['pageSize', '24'],
      ])}`;
    case 'list, filtered and sorted': {
      const set = pick(random, filterSets);
      const entries = [['category', set.slug]];
      // One or two values of the filters the category really has, an order, now and then a
      // price range inside the category's own range.
      const wanted = set.choices.length === 0 ? 0 : 1 + Math.floor(random() * 2);
      for (let index = 0; index < wanted; index += 1) entries.push(pick(random, set.choices));
      entries.push(['sort', pick(random, SORTS)]);
      if (set.price !== null && random() < 0.3) {
        const middle = Math.round((set.price.min + set.price.max) / 2);
        entries.push(random() < 0.5 ? ['priceMax', String(middle)] : ['priceMin', String(middle)]);
      }
      entries.push(['page', '1'], ['pageSize', '24']);
      return `/products?${query(entries)}`;
    }
    case 'filters': {
      const set = pick(random, filterSets);
      const entries = [];
      if (set.choices.length > 0 && random() < 0.5) entries.push(pick(random, set.choices));
      return `/categories/${set.slug}/filters${entries.length > 0 ? `?${query(entries)}` : ''}`;
    }
    case 'search': {
      const text =
        random() < 0.3 ? `${pick(random, words)} ${pick(random, words)}` : pick(random, words);
      return `/search?${query([['q', text]])}`;
    }
    case 'search, misspelt':
      return `/search?${query([['q', misspelt(pick(random, words), random)]])}`;
    case 'suggestions': {
      const word = pick(random, words);
      return `/search/suggest?${query([['q', word.slice(0, 2 + Math.floor(random() * 3))]])}`;
    }
    case 'product':
      return `/products/${pick(random, products).slug}`;
    case 'related products':
      return `/products/${pick(random, products).slug}/related`;
    case 'delivery check': {
      const known = options.pincodes.length > 0 && random() < 0.7;
      const entries = [['pincode', known ? pick(random, options.pincodes) : randomPincode(random)]];
      if (random() < 0.5) entries.push(['sku', pick(random, products).sku], ['quantity', '1']);
      return `/delivery/check?${query(entries)}`;
    }
    default:
      throw new Error(`Unknown kind of request: ${kind}`);
  }
}

/** Processor time of the whole machine so far: all of it, and the part spent idle. */
function processorTimes() {
  let idle = 0;
  let total = 0;
  for (const cpu of cpus()) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
  }
  return { idle, total };
}

function drawKind(random) {
  let at = random() * 100;
  for (const [kind, share] of MIX) {
    at -= share;
    if (at < 0) return kind;
  }
  return MIX[0][0];
}

/** Nearest-rank percentile of a sorted list. */
function percentile(sorted, share) {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
}

function summarise(durations, errors) {
  const sorted = [...durations].sort((a, b) => a - b);
  const round = (value) => (value === null ? null : Math.round(value * 10) / 10);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    requests: sorted.length + errors,
    errors,
    meanMs: sorted.length === 0 ? null : round(sum / sorted.length),
    p50Ms: round(percentile(sorted, 0.5)),
    p95Ms: round(percentile(sorted, 0.95)),
    p99Ms: round(percentile(sorted, 0.99)),
    maxMs: round(sorted.at(-1) ?? null),
  };
}

async function run(options) {
  const api = `${options.base}/api/v1`;
  const catalogue = await discover(api, options.onlyCategory);
  const measureFrom = performance.now() + options.warmupSeconds * 1000;
  const stopAt = measureFrom + options.durationSeconds * 1000;

  const durations = new Map(MIX.map(([kind]) => [kind, []]));
  const errors = new Map(MIX.map(([kind]) => [kind, 0]));
  const failures = new Map();
  let rateLimited = 0;
  // Taken when the measured part begins: how busy this script and the whole machine were.
  let loopAtStart;
  let processorsAtStart;

  const visitor = async (index) => {
    const random = seeded(options.seed * 1000 + index);
    const headers = options.sharedAddress
      ? {}
      : { 'X-Forwarded-For': `10.77.${(index >> 8) & 255}.${index & 255}` };
    // Visitors do not all start in the same instant.
    await new Promise((done) => setTimeout(done, random() * options.thinkMaxMs));
    while (performance.now() < stopAt) {
      const kind = drawKind(random);
      const url = api + addressOf(kind, catalogue, options, random);
      const started = performance.now();
      let failure;
      try {
        const response = await fetch(url, {
          headers,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        await response.arrayBuffer();
        if (response.status === 429) rateLimited += 1;
        if (!response.ok) failure = `HTTP ${response.status}`;
      } catch (error) {
        failure =
          error.name === 'TimeoutError'
            ? 'no answer in 30 s'
            : `network: ${error.cause?.code ?? error.message}`;
      }
      const finished = performance.now();
      if (started >= measureFrom) {
        if (failure === undefined) durations.get(kind).push(finished - started);
        else {
          errors.set(kind, errors.get(kind) + 1);
          const key = `${kind}: ${failure}`;
          failures.set(key, (failures.get(key) ?? 0) + 1);
        }
      }
      const think = options.thinkMinMs + random() * (options.thinkMaxMs - options.thinkMinMs);
      await new Promise((done) => setTimeout(done, think));
    }
  };

  const marker = setTimeout(
    () => {
      loopAtStart = performance.eventLoopUtilization();
      processorsAtStart = processorTimes();
    },
    Math.max(0, measureFrom - performance.now()),
  );
  await Promise.all(Array.from({ length: options.visitors }, (_, index) => visitor(index)));
  clearTimeout(marker);
  const loop = performance.eventLoopUtilization(loopAtStart);
  const processorsAtEnd = processorTimes();
  const processorTotal = processorsAtEnd.total - (processorsAtStart?.total ?? 0);
  const processorIdle = processorsAtEnd.idle - (processorsAtStart?.idle ?? 0);

  const kinds = MIX.map(([kind, share]) => ({
    kind,
    sharePercent: share,
    ...summarise(durations.get(kind), errors.get(kind)),
  }));
  const overall = summarise(
    [...durations.values()].flat(),
    [...errors.values()].reduce((total, count) => total + count, 0),
  );
  const perSecond = overall.requests / options.durationSeconds;
  const errorShare = overall.requests === 0 ? 1 : overall.errors / overall.requests;
  const slowest = kinds
    .filter((entry) => entry.p95Ms !== null)
    .reduce((worst, entry) => (worst === null || entry.p95Ms > worst.p95Ms ? entry : worst), null);

  const p95Held = overall.p95Ms !== null && overall.p95Ms <= options.p95LimitMs;
  const valid = errorShare <= options.maxErrorShare && rateLimited === 0 && overall.requests > 0;
  return {
    finishedAt: new Date().toISOString(),
    base: options.base,
    load: {
      visitors: options.visitors,
      durationSeconds: options.durationSeconds,
      warmupSeconds: options.warmupSeconds,
      thinkMs: [options.thinkMinMs, options.thinkMaxMs],
      seed: options.seed,
      addresses: options.sharedAddress
        ? 'one address for every visitor'
        : 'one address per visitor (X-Forwarded-For)',
      mixPercent: Object.fromEntries(MIX),
    },
    catalogue: {
      categories: catalogue.categories.length,
      publishedProducts: catalogue.publishedProducts,
      productsDrawnFrom: catalogue.products.length,
      searchWords: catalogue.words.length,
      pincodesGiven: options.pincodes.length,
      rateLimitPerWindow: catalogue.rateLimit,
    },
    kinds,
    overall: {
      ...overall,
      requestsPerSecond: Math.round(perSecond * 10) / 10,
      requestsPerHour: Math.round(perSecond * 3600),
      pageViewsPerHour: Math.round((perSecond * 3600) / REQUESTS_PER_PAGE_VIEW),
      errorShare: Math.round(errorShare * 10_000) / 10_000,
      rateLimited,
    },
    failures: Object.fromEntries(failures),
    slowestKind: slowest?.kind ?? null,
    // The share of the measured time in which this script itself was busy. Near 100 the
    // script, not the server, was the slow part, and the latencies above are too high.
    generatorBusyPercent: Math.round(loop.utilization * 1000) / 10,
    // The machine this script runs on, and how busy all of its processors were during the
    // measured time, whoever used them. It says something about the server only when the
    // server runs on the same machine.
    machine: {
      logicalProcessors: cpus().length,
      memoryGb: Math.round(totalmem() / 1024 ** 3),
      processorsBusyPercent:
        processorTotal > 0 ? Math.round((1 - processorIdle / processorTotal) * 1000) / 10 : null,
      node: process.version,
      platform: process.platform,
    },
    verdict: {
      p95LimitMs: options.p95LimitMs,
      p95Held,
      valid,
      exitCode: !valid ? 2 : p95Held ? 0 : 1,
    },
  };
}

function printTable(result) {
  const cell = (value, width) => String(value ?? '-').padStart(width);
  const row = (name, entry) =>
    `${name.padEnd(28)}${cell(entry.requests, 9)}${cell(entry.errors, 8)}${cell(entry.p50Ms, 9)}${cell(
      entry.p95Ms,
      9,
    )}${cell(entry.p99Ms, 9)}${cell(entry.maxMs, 9)}${cell(entry.meanMs, 9)}`;
  const { load, catalogue, overall, verdict } = result;
  console.log(`Catalogue API under load: ${result.base}`);
  console.log(
    `${load.visitors} visitors at once for ${load.durationSeconds} s after ${load.warmupSeconds} s of warm-up, ` +
      `pausing ${load.thinkMs[0]} to ${load.thinkMs[1]} ms between requests; ${load.addresses}; seed ${load.seed}.`,
  );
  console.log(
    `Catalogue read before the run: ${catalogue.categories} categories, ${catalogue.publishedProducts} products on show ` +
      `(${catalogue.productsDrawnFrom} drawn from), ${catalogue.searchWords} search words, ` +
      `${catalogue.pincodesGiven} PIN codes given. Rate limit in force: ${catalogue.rateLimitPerWindow ?? 'not stated'} per window.`,
  );
  console.log('');
  console.log(
    `${'kind of request'.padEnd(28)}${cell('requests', 9)}${cell('errors', 8)}${cell('p50 ms', 9)}${cell(
      'p95 ms',
      9,
    )}${cell('p99 ms', 9)}${cell('max ms', 9)}${cell('mean ms', 9)}`,
  );
  for (const entry of result.kinds) console.log(row(entry.kind, entry));
  console.log(row('ALL', overall));
  console.log('');
  console.log(
    `${overall.requestsPerSecond} requests a second: ${overall.requestsPerHour} an hour, about ${overall.pageViewsPerHour} ` +
      `page views an hour at ${REQUESTS_PER_PAGE_VIEW} catalogue requests a page view.`,
  );
  console.log(
    `Slowest kind by p95: ${result.slowestKind ?? '-'}. This script was busy ${result.generatorBusyPercent} % of the time; the ${result.machine.logicalProcessors} processors of the machine it ran on were busy ` +
      `${result.machine.processorsBusyPercent ?? '?'} % of the time, whoever used them.`,
  );
  for (const [failure, count] of Object.entries(result.failures))
    console.log(`  failed ${count} time(s): ${failure}`);
  if (overall.rateLimited > 0) {
    console.log(
      `${overall.rateLimited} request(s) were refused by the rate limiter (429). The run is not valid: ` +
        'raise the limit for the run, or let every visitor have an address of its own.',
    );
  }
  console.log(
    !verdict.valid
      ? `NOT VALID: ${Math.round(overall.errorShare * 10_000) / 100} % of the requests failed.`
      : verdict.p95Held
        ? `HELD: overall p95 ${overall.p95Ms} ms is within ${verdict.p95LimitMs} ms.`
        : `NOT HELD: overall p95 ${overall.p95Ms} ms is above ${verdict.p95LimitMs} ms.`,
  );
}

const options = readOptions();
let result;
try {
  result = await run(options);
} catch (error) {
  console.error(`The run could not start: ${error.message}`);
  process.exit(3);
}
if (options.jsonOut !== undefined)
  writeFileSync(options.jsonOut, `${JSON.stringify(result, null, 2)}\n`);
if (options.jsonOnly) console.log(JSON.stringify(result, null, 2));
else printTable(result);
process.exit(result.verdict.exitCode);
