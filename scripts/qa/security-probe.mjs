// Probes a running copy of the site for the protections that docs/qa/SECURITY_REVIEW.md
// describes, from outside, the way a visitor, a second visitor, a member of staff and a
// payment provider would meet them.
//
//   node scripts/qa/security-probe.mjs <web address> <api address> [options]
//   node scripts/qa/security-probe.mjs http://127.0.0.1:4273 http://127.0.0.1:3200 \
//        --logs <the --state folder of scripts/qa/serve.mjs>
//
// Options:
//   --public-origin <origin>  what the site was told its address is (PUBLIC_ORIGIN); default:
//                             the web address. Give https://qa.shop.example for the https
//                             profile of serve.mjs.
//   --mail <address>          the mail catcher (default http://127.0.0.1:8025)
//   --logs <folder>           read every *.log in this folder at the end and look for what
//                             must never be logged
//   --media-dir <folder>      the server's MEDIA_DIR, to look at the name a picture is stored under
//                             (default: the folder `media` inside --logs, if there is one)
//   --routes-ref <git rev>    take the list of routes from a commit and not from the working
//                             tree. The list must be that of the build that is running.
//   --app-secret <value>      APP_SECRET of the server, for the signed payment messages
//                             (default: the browser tests' value, which serve.mjs uses)
//   --demo-password <value>   password of the demo accounts (default: the browser tests')
//   --pincode <code>          a PIN code the store delivers to (default 560001, a sample one)
//   --only <group,group>      run only these groups
//   --json-out <file>         write the results as JSON
//
// It exits with 1 when a check fails and with 0 otherwise; a check that could not be made
// is a SKIP and is listed.
//
// RUN IT ONLY AGAINST A TEST DATABASE. It needs the demo accounts (which staging and
// production refuse to have) and the mail catcher. It registers accounts, fills a cart, places
// an order for a demo product, pays for it with the simulator, has staff send and deliver it
// and asks for a return. An order cannot be deleted, so each run leaves one behind, with a
// draft import and the accounts it made. It also locks one of its own accounts on purpose.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DEMO_PASSWORD, TEST_APP_SECRET } from '../../e2e/settings.ts';
import {
  Browser,
  answersSeen,
  mailedLink,
  nextAddress,
  parseCsv,
  png,
  randomUUID,
  randomWord,
  secretsSeen,
  send,
  signWebhook,
  simulatorKey,
  sleep,
  totp,
} from './lib/client.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const RUN = randomWord(4);
const EVIL = 'https://evil.example';

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'public-origin': { type: 'string' },
    mail: { type: 'string', default: 'http://127.0.0.1:8025' },
    logs: { type: 'string' },
    'media-dir': { type: 'string' },
    'routes-ref': { type: 'string' },
    'app-secret': { type: 'string', default: TEST_APP_SECRET },
    'demo-password': { type: 'string', default: DEMO_PASSWORD },
    pincode: { type: 'string', default: '560001' },
    only: { type: 'string' },
    'json-out': { type: 'string' },
  },
});
if (positionals.length !== 2) {
  console.error('Usage: node scripts/qa/security-probe.mjs <web address> <api address> [options]');
  process.exit(1);
}
const env = {
  web: positionals[0].replace(/\/$/, ''),
  api: positionals[1].replace(/\/$/, ''),
  publicOrigin: (flags['public-origin'] ?? positionals[0]).replace(/\/$/, ''),
  mail: flags.mail,
};
const HTTPS = env.publicOrigin.startsWith('https:');
const only = flags.only?.split(',').map((name) => name.trim());

// --- Results -------------------------------------------------------------------------------

const results = [];
class Skip extends Error {}
function skip(message) {
  throw new Skip(message);
}
function must(condition, message) {
  if (!condition) throw new Error(message);
}
function wanted(group) {
  return only === undefined || only.includes(group);
}
async function check(group, name, run) {
  if (!wanted(group)) return;
  try {
    const detail = await run();
    results.push({ group, name, outcome: 'pass', detail: detail ?? '' });
  } catch (error) {
    results.push({
      group,
      name,
      outcome: error instanceof Skip ? 'skip' : 'fail',
      detail: error.message,
    });
  }
  const last = results.at(-1);
  console.log(
    `${last.outcome.toUpperCase().padEnd(4)}  ${group.padEnd(11)} ${name}${last.detail === '' ? '' : `\n      ${last.detail}`}`,
  );
}
const codeOf = (response) => response.json?.code;
const said = (response) => `${response.status}${codeOf(response) ? ` ${codeOf(response)}` : ''}`;
const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
/** What an answer says, without the parts that differ on every request. */
const substance = (response) => {
  const rest = { ...response.json };
  for (const key of ['traceId', 'requestId', 'instance']) delete rest[key];
  return JSON.stringify({ status: response.status, ...rest });
};

// --- Routes of the build ---------------------------------------------------------------------

function loadRoutes() {
  const args = ['scripts/qa/route-inventory.mjs', '--json'];
  if (flags['routes-ref'] !== undefined) args.push('--ref', flags['routes-ref']);
  let text;
  try {
    text = execFileSync(process.execPath, args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (error) {
    // Exit 1 means a route without an access rule or a schema; the list is still printed.
    text = error.stdout;
  }
  return JSON.parse(text);
}
const inventory = loadRoutes();
const ROUTES = inventory.routes;

let contracts;
try {
  contracts = await import(pathToFileURL(join(REPO_ROOT, 'packages/contracts/dist/index.js')).href);
} catch {
  contracts = undefined;
}

/** The staff roles a route names: a Set, 'any', null when a name could not be resolved. */
function rolesOf(route) {
  if (!route.access?.startsWith('staff')) return undefined;
  if (route.access === 'staff: any role') return 'any';
  const roles = new Set();
  for (const item of route.access.slice('staff: '.length).split(',')) {
    const literal = /^'([a-z_]+)'$/.exec(item.trim());
    const spread = /^\.\.\.(\w+)$/.exec(item.trim());
    if (literal !== null) roles.add(literal[1]);
    else if (spread !== null && Array.isArray(contracts?.[spread[1]])) {
      for (const role of contracts[spread[1]]) roles.add(role);
    } else return null;
  }
  return roles;
}

/** A route's address with something in the place of every parameter. */
function concrete(route, { id = randomUUID(), badId = false } = {}) {
  return route.path.replace('/api/v1', '').replace(/:(\w+)/g, (_whole, name) => {
    const schema = route.validated
      .find((entry) => entry.startsWith(`param:${name}=`))
      ?.split('=')[1];
    if (schema === 'slugSchema') return 'qa-probe-no-such-thing';
    if (schema === 'mediaKeySchema') return `${randomUUID()}.png`;
    if (schema === 'pincodeSchema') return badId ? '12' : '999999';
    if (schema === 'simulatorSessionRefSchema') return 'qa-probe-no-such-session';
    if (schema === 'webhookProviderParamSchema') return 'simulator';
    // The number of a quotation's revision: one that no quotation has, or text that is no number.
    if (schema === 'revisionNoParam') return badId ? 'not-a-number' : '999999';
    return badId ? 'not-a-reference' : id;
  });
}
const changes = (route) => !['GET', 'HEAD', 'OPTIONS'].includes(route.method);
const label = (route) => `${route.method} ${route.path.replace('/api/v1', '')}`;

// --- People ----------------------------------------------------------------------------------

/** Things the probe typed that must not turn up in a log. */
const typed = new Set();

const demoCache = new Map();
/** A demo account, signed in. `name` is `customer`, `admin`, `catalogue`, `orders`, … */
async function demo(name) {
  if (demoCache.has(name)) return demoCache.get(name);
  const browser = new Browser(env, `demo.${name}`);
  const email = `demo.${name}@shop.example`;
  const answer = await browser.signIn(email, flags['demo-password']);
  if (answer.status !== 200 && answer.status !== 201) {
    skip(`The demo account ${email} could not sign in (${said(answer)}).`);
  }
  const session = await browser.call('GET', '/auth/session');
  browser.user = session.json?.user;
  typed.add(email);
  demoCache.set(name, browser);
  return browser;
}

/** A new customer, registered through the mail catcher and signed in. */
async function register(name) {
  const person = {
    email: `qa-probe-${RUN}-${name}@probe.example`,
    password: `Probe-${RUN}-${name}-${randomWord(4)}`,
    fullName: `Probe ${name} ${RUN}`,
    browser: new Browser(env, name),
  };
  typed.add(person.email).add(person.password).add(person.fullName);
  const answer = await person.browser.call('POST', '/auth/register', {
    body: { fullName: person.fullName, email: person.email, password: person.password },
  });
  must(answer.status === 202, `Registering answered ${said(answer)}`);
  const link = await mailedLink(env.mail, person.email, 'verify-email');
  person.verifyToken = link.token;
  typed.add(link.token);
  const verified = await person.browser.call('POST', '/auth/verify-email', {
    body: { token: link.token },
  });
  must(verified.status < 300, `Confirming the address answered ${said(verified)}`);
  const signed = await person.browser.signIn(person.email, person.password);
  must(signed.status < 300, `Signing in answered ${said(signed)}`);
  return person;
}
const people = new Map();
async function person(name) {
  if (!people.has(name)) people.set(name, await register(name));
  return people.get(name);
}
/** A new address for a browser, so that the strict limit counts the next requests afresh. */
function fresh(browser) {
  browser.address = nextAddress();
  return browser;
}

// --- Headers ----------------------------------------------------------------------------------

function headerFaults(response, { html = false, file = false } = {}) {
  const faults = [];
  const h = response.headers;
  if (h['x-content-type-options'] !== 'nosniff') faults.push('no X-Content-Type-Options: nosniff');
  const csp = h['content-security-policy'] ?? '';
  // A file of the build is not a document: the policy of the page that loads it applies.
  if (csp === '' && !file) faults.push('no Content-Security-Policy');
  if (h['x-frame-options']?.toUpperCase() !== 'DENY' && !/frame-ancestors 'none'/.test(csp)) {
    faults.push('framing is not refused');
  }
  if (h['referrer-policy'] === undefined) faults.push('no Referrer-Policy');
  if (h['x-powered-by'] !== undefined) faults.push('X-Powered-By is sent');
  if (HTTPS && !/max-age=\d{7,}/.test(h['strict-transport-security'] ?? '')) {
    faults.push('no Strict-Transport-Security although the site is served as HTTPS');
  }
  if (html) {
    if (!/default-src 'self'/.test(csp)) faults.push("the policy has no default-src 'self'");
    const script = /script-src ([^;]*)/.exec(csp)?.[1] ?? '';
    if (!/'nonce-[\w+/=-]+'/.test(script)) faults.push('script-src has no nonce');
    if (/unsafe-inline|unsafe-eval/.test(script)) faults.push('script-src allows unsafe code');
    const style = /style-src ([^;]*)/.exec(csp)?.[1] ?? '';
    if (/unsafe-inline/.test(style)) faults.push('style-src allows inline styles');
    if (!/frame-ancestors 'none'/.test(csp)) faults.push("no frame-ancestors 'none'");
    if (!/base-uri/.test(csp)) faults.push('no base-uri');
    if (!/form-action/.test(csp)) faults.push('no form-action');
  }
  return faults;
}

const visitor = new Browser(env, 'anonymous');

await check('headers', 'every kind of answer carries the security headers', async () => {
  const home = await visitor.page('/');
  must(home.status === 200, `The home page answered ${home.status}`);
  const asset = /(?:src|href)="(\/assets\/[^"]+\.js)"/.exec(home.text)?.[1];
  const kinds = [
    ['page', home, { html: true }],
    [
      'page that does not exist',
      await visitor.page(`/qa-probe-no-such-page-${RUN}`),
      { html: true },
    ],
    ['redirect', await visitor.page('/account'), {}],
    ['static file', await visitor.page('/favicon.svg'), { file: true }],
    ['API answer through the web server', await visitor.page('/api/v1/categories'), {}],
    ['API error through the web server', await visitor.page('/api/v1/products/qa-probe-none'), {}],
    ['API answer', await visitor.call('GET', '/categories'), {}],
    ['API error (not found)', await visitor.call('GET', '/products/qa-probe-none'), {}],
    ['API error (refused)', await visitor.call('GET', '/me'), {}],
    ['API error (not valid)', await visitor.call('GET', '/products?pageSize=100000'), {}],
  ];
  if (asset !== undefined) kinds.push(['script file', await visitor.page(asset), { file: true }]);
  const expected = { 'page that does not exist': 404, 'API error (not found)': 404 };
  const faults = [];
  for (const [kind, response, options] of kinds) {
    for (const fault of headerFaults(response, options)) faults.push(`${kind}: ${fault}`);
    if (expected[kind] !== undefined && response.status !== expected[kind]) {
      faults.push(`${kind}: answered ${response.status}`);
    }
  }
  const redirect = kinds[2][1];
  must([301, 302, 303, 307].includes(redirect.status), `/account answered ${redirect.status}`);
  must(faults.length === 0, faults.join('; '));
  const hsts = home.headers['strict-transport-security'] ?? 'not sent';
  const files = kinds.filter(([, , options]) => options.file);
  const bare = files.filter(
    ([, response]) => response.headers['content-security-policy'] === undefined,
  );
  return `${kinds.length} kinds of answer. Strict-Transport-Security on the page: ${hsts}. Files of the build sent without a Content-Security-Policy of their own: ${bare.length} of ${files.length} (cache: ${files.map(([, response]) => response.headers['cache-control'] ?? 'none').join(' | ')}).`;
});

await check('headers', 'the script nonce of a page is new on every request', async () => {
  const nonce = async () =>
    /'nonce-([\w+/=-]+)'/.exec((await visitor.page('/')).headers['content-security-policy'])?.[1];
  const [one, two] = [await nonce(), await nonce()];
  must(one !== undefined && one !== two, `Two requests got the nonces ${one} and ${two}`);
  must(one.length >= 16, `The nonce has only ${one.length} characters`);
});

await check(
  'headers',
  'an error answer is a problem document and shows no stack or path',
  async () => {
    const bad = await visitor.call('POST', '/auth/session', {
      rawBody: '{"email": ',
      headers: { 'content-type': 'application/json' },
    });
    must(bad.status === 400, `Broken JSON answered ${said(bad)}`);
    must(
      /application\/problem\+json/.test(bad.headers['content-type'] ?? ''),
      'not a problem document',
    );
    must(
      !/node_modules|\.ts:|\.js:|at \w+ \(|[A-Z]:\\/.test(bad.text),
      `The answer shows internals: ${bad.text.slice(0, 200)}`,
    );
    return `Broken JSON: ${said(bad)}`;
  },
);

await check(
  'headers',
  'private pages and private API answers are not stored by caches',
  async () => {
    const customer = await demo('customer');
    const faults = [];
    const judged = [];
    for (const path of ['/account', '/account/orders', '/cart', '/checkout']) {
      const page = await customer.page(path);
      const cache = page.headers['cache-control'] ?? '';
      if (page.status === 200) judged.push(path);
      if (page.status === 200 && !/no-store|private/.test(cache)) {
        faults.push(`page ${path}: Cache-Control is "${cache}"`);
      }
    }
    for (const path of [
      '/me',
      '/auth/session',
      '/cart',
      '/me/orders',
      '/me/addresses',
      '/checkout',
    ]) {
      const answer = await customer.call('GET', path);
      const cache = answer.headers['cache-control'] ?? '';
      if (!/no-store|private/.test(cache)) faults.push(`API ${path}: Cache-Control is "${cache}"`);
    }
    must(
      judged.length > 0,
      'None of the private pages answered 200: the check would prove nothing',
    );
    must(faults.length === 0, faults.join('; '));
    return `Pages judged: ${judged.join(', ')}. Six private API answers.`;
  },
);

// --- Other origins -----------------------------------------------------------------------------

await check('cors', 'another origin is given no permission, the site’s own is', async () => {
  const preflight = await visitor.call('OPTIONS', '/products', {
    origin: EVIL,
    headers: {
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  });
  must(
    preflight.headers['access-control-allow-origin'] === undefined,
    `A preflight from ${EVIL} was answered with Access-Control-Allow-Origin: ${preflight.headers['access-control-allow-origin']}`,
  );
  for (const origin of [EVIL, 'null', `${env.publicOrigin}.evil.example`]) {
    const answer = await visitor.call('GET', '/products?pageSize=1', { origin });
    must(
      answer.headers['access-control-allow-origin'] === undefined,
      `Origin ${origin} was allowed`,
    );
  }
  const own = await visitor.call('GET', '/products?pageSize=1');
  must(
    own.headers['access-control-allow-origin'] === env.publicOrigin,
    `The site's own origin got "${own.headers['access-control-allow-origin']}"`,
  );
  const through = await visitor.page('/api/v1/categories', { headers: { origin: EVIL } });
  must(
    through.headers['access-control-allow-origin'] === undefined,
    'The web server allowed another origin',
  );
  return `Own origin: Access-Control-Allow-Origin ${env.publicOrigin}, credentials ${own.headers['access-control-allow-credentials']}.`;
});

await check(
  'cors',
  'the web server does not pass on a caller address sent by the browser',
  async () => {
    const remaining = [];
    for (let turn = 0; turn < 4; turn += 1) {
      const answer = await visitor.page('/api/v1/categories', {
        // Served as HTTPS the site trusts one proxy, which adds the caller's real address after
        // whatever the browser sent; the probe plays that proxy too.
        headers: {
          'x-forwarded-for': HTTPS
            ? `203.0.113.${turn + 1}, 198.51.100.7`
            : `203.0.113.${turn + 1}`,
          forwarded: `for=203.0.113.${turn + 1}`,
        },
      });
      remaining.push(Number(answer.headers['x-ratelimit-remaining']));
    }
    must(
      remaining.every((value) => Number.isFinite(value)),
      'No X-RateLimit-Remaining header came back',
    );
    // Had the invented addresses been believed, each would have had a full allowance.
    must(
      remaining.every((value, at) => at === 0 || value < remaining[at - 1]),
      `Four requests with four invented addresses left ${remaining.join(', ')}: they were not counted as one caller`,
    );
    return `Remaining allowance fell ${remaining.join(' → ')} although each request named another address.`;
  },
);

// --- Sessions -----------------------------------------------------------------------------------

await check(
  'sessions',
  'the session cookie is HttpOnly, SameSite=Lax, for the whole site and no other',
  async () => {
    const customer = await demo('customer');
    const session = customer.cookie('session');
    must(session !== undefined, 'No session cookie was set');
    const line = customer.cookieLines.get(session.name);
    must(/;\s*HttpOnly/i.test(line), `not HttpOnly: ${line.replace(session.value, '…')}`);
    must(/;\s*SameSite=Lax/i.test(line), 'not SameSite=Lax');
    must(/;\s*Path=\/(;|$)/i.test(line), 'not Path=/');
    must(!/;\s*Domain=/i.test(line), 'a Domain is set');
    must(session.value.length >= 43, `The token has only ${session.value.length} characters`);
    if (HTTPS) {
      must(
        session.name.startsWith('__Host-'),
        `Served as HTTPS, the cookie is named ${session.name}`,
      );
      must(/;\s*Secure/i.test(line), 'Served as HTTPS, the cookie is not Secure');
    }
    const csrf = customer.cookie('csrf');
    const csrfLine = csrf === undefined ? '' : customer.cookieLines.get(csrf.name);
    if (HTTPS && csrf !== undefined) {
      must(
        csrf.name.startsWith('__Host-') && /;\s*Secure/i.test(csrfLine),
        'the browser-id cookie is not __Host- and Secure',
      );
    }
    return `${session.name}: ${line.replace(session.value, '<token>')}`;
  },
);

await check(
  'sessions',
  'every sign-in makes a new session, and a cookie planted beforehand is not adopted',
  async () => {
    const first = await demo('customer');
    const second = new Browser(env, 'demo.customer again');
    const name = first.cookie('session').name;
    const planted = 'A'.repeat(43);
    second.cookies.set(name, planted);
    const answer = await second.signIn('demo.customer@shop.example', flags['demo-password']);
    must(answer.status < 300, `Signing in answered ${said(answer)}`);
    const now = second.cookie('session').value;
    must(now !== planted, 'The planted cookie value was kept as the session');
    must(now !== first.cookie('session').value, 'Two sign-ins share one session token');
    const thief = new Browser(env, 'planted cookie');
    thief.cookies.set(name, planted);
    const me = await thief.call('GET', '/me');
    must(me.status === 401, `The planted value opens /me: ${said(me)}`);
    demoCache.set('customer-second', second);
  },
);

await check('sessions', 'signing out ends the session on the server', async () => {
  const second = demoCache.get('customer-second') ?? skip('The second sign-in did not happen.');
  const held = { ...second.cookie('session') };
  must(
    (await second.call('GET', '/me')).status === 200,
    'The session did not work before signing out',
  );
  const out = await second.call('DELETE', '/auth/session');
  must(out.status < 300, `Signing out answered ${said(out)}`);
  const replay = new Browser(env, 'replayed session');
  replay.cookies.set(held.name, held.value);
  const me = await replay.call('GET', '/me');
  must(me.status === 401, `The old cookie still opens /me after signing out: ${said(me)}`);
  const other = await (await demo('customer')).call('GET', '/me');
  must(other.status === 200, 'Signing out of one browser ended the other browser’s session too');
  return `The old cookie answers ${said(me)}.`;
});

// --- One answer whether or not an account exists -------------------------------------------------

await check(
  'accounts',
  'sign-in says the same for an unknown address and a wrong password',
  async () => {
    const known = await person('enum');
    const caller = new Browser(env, 'guesser');
    const unknownTimes = [];
    const wrongTimes = [];
    let unknown;
    let wrong;
    for (let turn = 0; turn < 3; turn += 1) {
      unknown = await fresh(caller).signIn(
        `nobody-${RUN}-${turn}@probe.example`,
        'not-the-password-1',
      );
      unknownTimes.push(unknown.ms);
      wrong = await fresh(caller).signIn(known.email, 'not-the-password-1');
      wrongTimes.push(wrong.ms);
    }
    must(
      unknown.status === 401 && substance(unknown) === substance(wrong),
      `Unknown address: ${substance(unknown)}; wrong password: ${substance(wrong)}`,
    );
    // Three wrong passwords were counted against the account: sign in to clear them.
    const again = await fresh(new Browser(env, 'enum again')).signIn(known.email, known.password);
    must(again.status < 300, `The account no longer signs in: ${said(again)}`);
    return `Both ${said(unknown)}. Median time: unknown address ${median(unknownTimes).toFixed(0)} ms, wrong password ${median(wrongTimes).toFixed(0)} ms.`;
  },
);

await check(
  'accounts',
  'registering, asking for a reset and asking for the confirmation again say the same for a known and an unknown address',
  async () => {
    const known = await person('enum');
    const caller = new Browser(env, 'asker');
    const notes = [];
    for (const [path, body] of [
      [
        '/auth/register',
        (email) => ({ fullName: 'Probe Asker', email, password: `Probe-${RUN}-asker-pass` }),
      ],
      ['/auth/password/forgot', (email) => ({ email })],
      ['/auth/resend-verification', (email) => ({ email })],
    ]) {
      const times = { known: [], unknown: [] };
      let a;
      let b;
      for (let turn = 0; turn < 3; turn += 1) {
        a = await fresh(caller).call('POST', path, { body: body(known.email) });
        times.known.push(a.ms);
        // A reset for an address nobody has: nothing is registered, nothing is mailed.
        const nobody =
          path === '/auth/register'
            ? `qa-probe-${RUN}-asker${turn}@probe.example`
            : `nobody-${RUN}-${turn}@probe.example`;
        b = await fresh(caller).call('POST', path, { body: body(nobody) });
        times.unknown.push(b.ms);
      }
      must(
        a.status === 202 && substance(a) === substance(b),
        `${path}: known ${substance(a)}, unknown ${substance(b)}`,
      );
      notes.push(
        `${path}: ${said(a)} both; median time known ${median(times.known).toFixed(0)} ms, unknown ${median(times.unknown).toFixed(0)} ms`,
      );
    }
    return notes.join('. ');
  },
);

// --- Emailed links, lockout, reset ------------------------------------------------------------------

await check('accounts', 'a confirmation link works once', async () => {
  const account = await person('locked');
  const again = await fresh(new Browser(env, 'link again')).call('POST', '/auth/verify-email', {
    body: { token: account.verifyToken },
  });
  must(again.status >= 400, `The link was accepted a second time: ${said(again)}`);
  const invented = await fresh(new Browser(env, 'link invented')).call(
    'POST',
    '/auth/verify-email',
    { body: { token: randomWord(24) } },
  );
  must(
    invented.status >= 400 && substance(invented) === substance(again),
    `A used link says ${substance(again)}, an invented one ${substance(invented)}`,
  );
  return `Second use: ${said(again)}; invented link: ${said(invented)}.`;
});

await check(
  'accounts',
  'five wrong passwords lock the account without saying so; the lock does not depend on the caller’s address',
  async () => {
    const account = await person('locked');
    const caller = new Browser(env, 'locker');
    let wrong;
    for (let turn = 0; turn < 5; turn += 1) {
      wrong = await fresh(caller).signIn(account.email, `wrong-password-${turn}`);
      must(wrong.status === 401, `Wrong password ${turn + 1} answered ${said(wrong)}`);
    }
    const right = await fresh(caller).signIn(account.email, account.password);
    must(
      right.status === 401,
      `After five wrong passwords the right one still signs in: ${said(right)}`,
    );
    must(
      substance(right) === substance(wrong),
      `The locked answer differs from the wrong-password answer: ${substance(right)} against ${substance(wrong)}`,
    );
    must(
      (await account.browser.call('GET', '/me')).status === 200,
      'The session that was open before the lock was ended by it',
    );
    return `Right password while locked: ${said(right)}, the same answer as a wrong one. A session that was already open keeps working.`;
  },
);

await check(
  'accounts',
  'a reset link works once, sets the password, ends every session and lifts the lock',
  async () => {
    const account = await person('locked');
    const caller = new Browser(env, 'resetter');
    const asked = await fresh(caller).call('POST', '/auth/password/forgot', {
      body: { email: account.email },
    });
    must(asked.status === 202, `Asking for a reset answered ${said(asked)}`);
    const link = await mailedLink(env.mail, account.email, 'reset-password');
    typed.add(link.token);
    const old = account.password;
    account.password = `Probe-${RUN}-reset-${randomWord(4)}`;
    typed.add(account.password);
    const weak = await fresh(caller).call('POST', '/auth/password/reset', {
      body: { token: link.token, password: 'short' },
    });
    must(weak.status === 422, `A five-letter password answered ${said(weak)}`);
    const reset = await fresh(caller).call('POST', '/auth/password/reset', {
      body: { token: link.token, password: account.password },
    });
    must(reset.status < 300, `The reset answered ${said(reset)}`);
    const stale = await account.browser.call('GET', '/me');
    must(stale.status === 401, `A session from before the reset still works: ${said(stale)}`);
    const second = await fresh(caller).call('POST', '/auth/password/reset', {
      body: { token: link.token, password: `Probe-${RUN}-again-pass` },
    });
    must(second.status >= 400, `The reset link was accepted twice: ${said(second)}`);
    const oldPassword = await fresh(caller).signIn(account.email, old);
    must(oldPassword.status === 401, `The old password still signs in: ${said(oldPassword)}`);
    account.browser = new Browser(env, 'locked');
    const signed = await account.browser.signIn(account.email, account.password);
    must(signed.status < 300, `The new password does not sign in (still locked?): ${said(signed)}`);
    return `Second use of the link: ${said(second)}; old session: ${said(stale)}; old password: ${said(oldPassword)}.`;
  },
);

// --- Two-step sign-in ------------------------------------------------------------------------------

await check(
  'mfa',
  'two-step sign-in: nothing is open until the code is given, a wrong or used code is refused, the session token is replaced',
  async () => {
    const account = await person('twostep');
    const setup = await account.browser.call('POST', '/me/mfa/setup');
    must(
      setup.status < 300 && typeof setup.json?.secret === 'string',
      `Setting up answered ${said(setup)}`,
    );
    const secret = setup.json.secret;
    typed.add(secret);
    const confirmed = await account.browser.call('POST', '/me/mfa/confirm', {
      body: { code: totp(secret, 0) },
    });
    must(confirmed.status < 300, `Confirming the authenticator answered ${said(confirmed)}`);

    const browser = new Browser(env, 'twostep sign-in');
    const first = await browser.signIn(account.email, account.password);
    must(first.status < 300, `The password step answered ${said(first)}`);
    const pendingToken = browser.cookie('session')?.value;
    const state = await browser.call('GET', '/auth/session');
    must(
      state.json?.mfaPending === true && state.json?.user === null,
      `With the code still owed the session says ${JSON.stringify(state.json).slice(0, 200)}`,
    );
    const closed = [];
    for (const path of ['/me', '/me/addresses', '/me/orders', '/checkout']) {
      const answer = await browser.call('GET', path);
      if (answer.status !== 401) closed.push(`${path} answered ${said(answer)}`);
    }
    must(closed.length === 0, `Open before the code was given: ${closed.join('; ')}`);
    const change = await browser.call('PATCH', '/me', {
      body: { fullName: 'Changed Early', phone: null },
    });
    must(change.status === 401, `A change before the code was given answered ${said(change)}`);

    const wrongCode = totp(secret, 40);
    const wrong = await browser.call('POST', '/auth/session/mfa', { body: { code: wrongCode } });
    must(wrong.status === 403 || wrong.status === 401, `A wrong code answered ${said(wrong)}`);
    // The step used to confirm cannot be used again; one step ahead is inside the allowance.
    const code = totp(secret, 1);
    const done = await browser.call('POST', '/auth/session/mfa', { body: { code } });
    must(done.status < 300, `The right code answered ${said(done)}`);
    must(
      browser.cookie('session').value !== pendingToken,
      'The session token was not replaced when the code was accepted',
    );
    must(
      (await browser.call('GET', '/me')).status === 200,
      'The account is not open after the code',
    );
    const old = new Browser(env, 'pending token');
    old.cookies.set(browser.cookie('session').name, pendingToken);
    must(
      (await old.call('GET', '/me')).status === 401,
      'The token from before the code still works',
    );

    const replay = new Browser(env, 'twostep replay');
    await replay.signIn(account.email, account.password);
    const reused = await replay.call('POST', '/auth/session/mfa', { body: { code } });
    must(reused.status >= 400, `A code that was already used was accepted again: ${said(reused)}`);
    return `Code owed: /me answers 401 ${codeOf(await replay.call('GET', '/me'))}; wrong code ${said(wrong)}; used code ${said(reused)}.`;
  },
);

await check(
  'mfa',
  'where staff must use two-step sign-in, a member of staff without it reaches no staff route',
  async () => {
    const staff = await demo('catalogue');
    if (staff.user?.mfaEnrolmentRequired !== true) {
      skip(
        'This server runs with STAFF_MFA_REQUIRED=false (the browser tests’ setting). Run the https profile of serve.mjs to make this check.',
      );
    }
    const answer = await staff.call('GET', '/admin/catalogue/products');
    must(
      answer.status === 403 && codeOf(answer) === 'MFA_ENROLMENT_REQUIRED',
      `A staff route answered ${said(answer)}`,
    );
    const own = await staff.call('GET', '/me');
    must(own.status === 200, `The account's own page answered ${said(own)}`);
    return `GET /admin/catalogue/products: ${said(answer)}.`;
  },
);

const staffUsable = async () => {
  const staff = await demo('admin');
  if (staff.user?.mfaEnrolmentRequired === true) {
    skip(
      'Staff must use two-step sign-in on this server and the demo staff have none; this check needs STAFF_MFA_REQUIRED=false.',
    );
  }
  return staff;
};

// --- Forged requests ----------------------------------------------------------------------------

await check(
  'csrf',
  'a change needs the form token of this browser and this session, from the site’s own origin',
  async () => {
    const account = await person('enum');
    const browser = new Browser(env, 'csrf');
    const early = await browser.formToken();
    await browser.signIn(account.email, account.password);
    const body = { fullName: account.fullName, phone: null };
    const attempt = (options) => browser.call('PATCH', '/me', { body, ...options });
    const stranger = await new Browser(env, 'csrf stranger').formToken();
    const good = await browser.formToken();
    const cases = [
      ['no token', await attempt({ token: false })],
      ['another browser’s token', await attempt({ token: stranger })],
      ['a token from before signing in', await attempt({ token: early })],
      [
        'a token with one character changed',
        await attempt({ token: `${good.slice(0, -1)}${good.endsWith('A') ? 'B' : 'A'}` }),
      ],
      ['the right token from another origin', await attempt({ origin: EVIL })],
      ['the right token, Origin: null', await attempt({ origin: 'null' })],
      [
        'the right token, no Origin, Sec-Fetch-Site: cross-site',
        await attempt({ origin: null, headers: { 'sec-fetch-site': 'cross-site' } }),
      ],
    ];
    const wrong = cases.filter(
      ([, answer]) => !(answer.status === 403 && codeOf(answer) === 'CSRF_FAILED'),
    );
    must(wrong.length === 0, wrong.map(([name, answer]) => `${name}: ${said(answer)}`).join('; '));
    const accepted = await attempt({});
    must(
      accepted.status === 200,
      `The right token from the site’s own origin answered ${said(accepted)}`,
    );
    const noOrigin = await attempt({ origin: null });
    return `${cases.length} forged forms refused with 403 CSRF_FAILED. The right token with no Origin header at all (a program, not a browser): ${said(noOrigin)}.`;
  },
);

await check(
  'csrf',
  'every route that changes something refuses a request without the form token',
  async () => {
    const admin = await staffUsable();
    const customer = (await person('enum')).browser;
    await customer.signIn((await person('enum')).email, (await person('enum')).password);
    const wrong = [];
    let walked = 0;
    for (const route of ROUTES.filter(changes)) {
      if (route.formToken === 'SKIPPED') continue;
      const who =
        route.access === 'public'
          ? new Browser(env, 'anonymous form')
          : route.access.startsWith('staff')
            ? admin
            : customer;
      if (route.authRateLimited) fresh(who);
      const answer = await who.call(route.method, concrete(route), { token: false, body: {} });
      walked += 1;
      if (!(answer.status === 403 && codeOf(answer) === 'CSRF_FAILED'))
        wrong.push(`${label(route)}: ${said(answer)}`);
    }
    must(wrong.length === 0, `${wrong.length} of ${walked}: ${wrong.slice(0, 12).join('; ')}`);
    const exempt = ROUTES.filter((route) => route.formToken === 'SKIPPED').map(label);
    return `${walked} changing routes, each 403 CSRF_FAILED. Exempt by design: ${exempt.join(', ') || 'none'}.`;
  },
);

// --- Who may call what --------------------------------------------------------------------------

await check(
  'access',
  'the route list of the source is the route list of the running server',
  async () => {
    const document = await send(env.api, { path: '/api/v1/docs-json' });
    const paths =
      document.json?.paths ??
      skip(
        `The API serves no OpenAPI document at /api/v1/docs-json (${document.status}); it is switched off in production.`,
      );
    const served = new Set();
    for (const [path, methods] of Object.entries(paths)) {
      for (const method of Object.keys(methods))
        served.add(`${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}`);
    }
    const listed = new Set(ROUTES.map((route) => `${route.method} ${route.path}`));
    const missing = [...served].filter((route) => !listed.has(route));
    const extra = [...listed].filter((route) => !served.has(route));
    must(
      missing.length === 0 && extra.length === 0,
      `Served but not in the source list: ${missing.slice(0, 8).join(', ') || 'none'} (${missing.length}). In the source list but not served: ${extra.slice(0, 8).join(', ') || 'none'} (${extra.length}). Give --routes-ref the commit the running build was made from.`,
    );
    return `${served.size} routes, the same on both sides.`;
  },
);

await check('access', 'every route declares who may call it and checks what it reads', async () => {
  must(inventory.noRule.length === 0, `No access rule: ${inventory.noRule.map(label).join(', ')}`);
  must(
    inventory.unvalidated.length === 0,
    `No schema: ${inventory.unvalidated.map(label).join(', ')}`,
  );
  return `${ROUTES.length} routes.`;
});

await check(
  'access',
  'nobody who is not signed in reaches a route that is not public',
  async () => {
    const wrong = [];
    const nobody = new Browser(env, 'nobody');
    const closed = ROUTES.filter((route) => route.access !== 'public');
    for (const route of closed) {
      const answer = await nobody.call(route.method, concrete(route), { token: false, body: {} });
      if (!(answer.status === 401 && codeOf(answer) === 'UNAUTHENTICATED'))
        wrong.push(`${label(route)}: ${said(answer)}`);
    }
    must(
      wrong.length === 0,
      `${wrong.length} of ${closed.length}: ${wrong.slice(0, 12).join('; ')}`,
    );
    return `${closed.length} routes, each 401 UNAUTHENTICATED.`;
  },
);

await check('access', 'a customer reaches no staff route', async () => {
  const customer = await demo('customer');
  const wrong = [];
  const staffRoutes = ROUTES.filter((route) => route.access?.startsWith('staff'));
  for (const route of staffRoutes) {
    const answer = await customer.call(route.method, concrete(route), { token: false, body: {} });
    if (!(answer.status === 403 && codeOf(answer) === 'FORBIDDEN'))
      wrong.push(`${label(route)}: ${said(answer)}`);
  }
  must(
    wrong.length === 0,
    `${wrong.length} of ${staffRoutes.length}: ${wrong.slice(0, 12).join('; ')}`,
  );
  return `${staffRoutes.length} staff routes, each 403 FORBIDDEN.`;
});

await check('access', 'a member of staff reaches only the routes of their own role', async () => {
  await staffUsable();
  const wrong = [];
  const notes = [];
  const unresolved = ROUTES.filter((route) => rolesOf(route) === null);
  for (const name of ['sales', 'catalogue', 'inventory', 'orders', 'support']) {
    const staff = await demo(name);
    const mine = new Set(staff.user?.roles ?? []);
    must(
      mine.size > 0 && !mine.has('admin'),
      `demo.${name} has the roles ${[...mine].join(', ') || 'none'}`,
    );
    let refused = 0;
    let opened = 0;
    for (const route of ROUTES) {
      const roles = rolesOf(route);
      if (roles === undefined || roles === null) continue;
      const allowed = roles === 'any' || [...roles].some((role) => mine.has(role));
      if (!allowed) {
        const answer = await staff.call(route.method, concrete(route), { token: false, body: {} });
        refused += 1;
        if (!(answer.status === 403 && codeOf(answer) === 'FORBIDDEN'))
          wrong.push(`demo.${name} ${label(route)}: ${said(answer)}`);
      } else if (
        route.method === 'GET' &&
        !route.path.includes(':') &&
        route.validated.length === 0
      ) {
        // So that the walk is seen to open what it should: a list of the role's own.
        const answer = await staff.call('GET', concrete(route));
        opened += 1;
        if (answer.status !== 200)
          wrong.push(`demo.${name} may read ${label(route)} but got ${said(answer)}`);
      }
    }
    notes.push(
      `${name} (${[...mine].join('+')}): ${refused} refused, ${opened} of its own lists read`,
    );
  }
  must(wrong.length === 0, `${wrong.length}: ${wrong.slice(0, 12).join('; ')}`);
  must(
    unresolved.length === 0,
    `The roles of ${unresolved.length} routes could not be read from packages/contracts/dist: ${unresolved.slice(0, 5).map(label).join(', ')}`,
  );
  return notes.join('; ');
});

// --- Another account's records -----------------------------------------------------------------------

const shop = {};

await check(
  'ownership',
  'another account’s address, cart line, order, payment, summary and return are "not found"',
  async () => {
    const orders = await staffUsable().then(() => demo('orders'));
    const owner = await person('owner');
    const other = await person('other');
    const a = owner.browser;
    const b = other.browser;
    const line1 = `${RUN} Probe Street`;
    typed.add(line1).add('9876501234');
    const address = {
      fullName: owner.fullName,
      phone: '9876501234',
      line1,
      city: 'Bengaluru',
      state: 'KA',
      pinCode: flags.pincode,
      isDefaultShipping: true,
      isDefaultBilling: true,
    };

    const made = await a.call('POST', '/me/addresses', { body: address });
    must(
      made.status < 300 && made.json?.id,
      `Saving an address answered ${said(made)} ${made.text.slice(0, 200)}`,
    );
    const addressId = made.json.id;

    // Something that can be ordered: the first product on show that the cart takes.
    const list = await a.call('GET', '/products?pageSize=100');
    let added;
    for (const item of (list.json?.items ?? [])
      .filter((entry) => entry.saleMode === 'buy')
      .slice(0, 20)) {
      added = await a.call('POST', '/cart/items', { body: { sku: item.sku, quantity: 1 } });
      if (added.status < 300) break;
    }
    must(
      added?.status < 300,
      `No product could be put in the cart: ${added === undefined ? 'none on show' : said(added)}`,
    );
    const cart = await a.call('GET', '/cart');
    const lineId =
      cart.json?.lines?.[0]?.id ?? skip(`The cart has no line: ${cart.text.slice(0, 200)}`);

    const view = await a.call('GET', '/checkout');
    const method =
      view.json?.delivery?.methods?.find((entry) => entry.selectable) ??
      view.json?.delivery?.methods?.[0];
    const chosen = await a.call('PUT', '/checkout', {
      body: {
        shipToAddressId: addressId,
        billToAddressId: addressId,
        deliveryMethodCode: method?.code ?? null,
      },
    });
    const ready = chosen.json?.pricingHash ? chosen : await a.call('GET', '/checkout');
    const second = ready.json?.pricingHash
      ? ready
      : await (async () => {
          const options = ready.json?.delivery?.methods?.find((entry) => entry.selectable);
          await a.call('PUT', '/checkout', {
            body: {
              shipToAddressId: addressId,
              billToAddressId: addressId,
              deliveryMethodCode: options?.code ?? null,
            },
          });
          return a.call('GET', '/checkout');
        })();
    must(
      second.json?.pricingHash,
      `The checkout is not ready: ${JSON.stringify(second.json?.issues ?? second.json).slice(0, 300)}`,
    );
    const placed = await a.call('POST', '/orders', {
      body: { pricingHash: second.json.pricingHash, termsAccepted: true },
      headers: { 'idempotency-key': `qa-probe-${RUN}-${randomWord(4)}` },
    });
    must(
      placed.status < 300,
      `Placing the order answered ${said(placed)} ${placed.text.slice(0, 200)}`,
    );
    const orderId = placed.json?.id ?? placed.json?.order?.id;
    must(orderId, `No order id in ${placed.text.slice(0, 200)}`);
    Object.assign(shop, { owner, other, addressId, orderId, lineId });

    const wrong = [];
    /** The other account asks; the answer must be the one a reference that does not exist gets. */
    const refused = async (methodName, path, body) => {
      const theirs = await b.call(methodName, path(true), { body });
      const nothing = await b.call(methodName, path(false), { body });
      if (theirs.status !== 404 || substance(theirs) !== substance(nothing)) {
        wrong.push(
          `${methodName} ${path(true).replace(/[0-9a-f-]{36}/g, ':id')}: ${said(theirs)} (a reference that does not exist: ${said(nothing)})`,
        );
      }
    };
    const ghost = randomUUID();
    const at = (template, id) => (real) => template.replace(':id', real ? id : ghost);

    await refused('GET', at('/me/addresses/:id', addressId));
    await refused('PUT', at('/me/addresses/:id', addressId), { ...address, line1: 'Taken over' });
    await refused('DELETE', at('/me/addresses/:id', addressId));
    // The owner's cart is empty once the order is placed; a guest's line stands in for it below.
    await refused('GET', at('/me/orders/:id', orderId));
    await refused('GET', at('/me/orders/:id/summary', orderId));
    await refused('POST', at('/me/orders/:id/payment', orderId));
    await refused('POST', at('/me/orders/:id/cancel', orderId));
    await refused('POST', at('/me/orders/:id/returns', orderId), {
      lines: [{ lineNo: 1, quantity: 1 }],
      reason: 'other',
      note: 'Not my order',
    });

    // The other account names the owner's address as its own delivery address.
    const borrowed = await b.call('PUT', '/checkout', {
      body: { shipToAddressId: addressId, billToAddressId: addressId, deliveryMethodCode: null },
    });
    const theirCheckout = await b.call('GET', '/checkout');
    if (
      borrowed.status < 300 &&
      (theirCheckout.json?.shipTo !== null || theirCheckout.json?.shipToAddressId === addressId)
    ) {
      wrong.push(
        `PUT /checkout took another account's address: ${said(borrowed)}, checkout now names ${theirCheckout.json?.shipToAddressId}`,
      );
    }

    const still = await a.call('GET', `/me/orders/${orderId}`);
    must(
      still.json?.status === 'pending_payment',
      `After the other account's attempts the order is "${still.json?.status}"`,
    );
    const kept = await a.call('GET', `/me/addresses/${addressId}`);
    must(kept.json?.line1 === line1, 'The address was changed or removed by the other account');

    // Pay with the simulator, have staff send and deliver it, ask for a return.
    const pay = await a.call('POST', `/me/orders/${orderId}/payment`);
    const ref = /\/sandbox\/payment\/([\w-]+)/.exec(pay.json?.redirectTo ?? '')?.[1];
    must(ref, `Starting the payment answered ${said(pay)} ${pay.text.slice(0, 200)}`);
    shop.paymentRef = ref;
    const outcome = await new Browser(env, 'simulator page').call(
      'POST',
      `/payments/simulator/sessions/${ref}/outcome`,
      { body: { outcome: 'success' } },
    );
    must(outcome.status < 300, `The simulator answered ${said(outcome)}`);
    let status = 'pending_payment';
    for (let turn = 0; turn < 60 && status === 'pending_payment'; turn += 1) {
      await sleep(500);
      status = (await a.call('GET', `/me/orders/${orderId}`)).json?.status;
    }
    must(
      status === 'confirmed',
      `Thirty seconds after the simulated payment the order is "${status}" (is the worker running?)`,
    );
    shop.paid = true;
    await refused('GET', at('/me/orders/:id/summary', orderId));
    for (const [step, body] of [
      ['start-packing', undefined],
      ['ship', { carrier: 'Probe carrier', trackingRef: `QA-${RUN}` }],
      ['deliver', undefined],
    ]) {
      const answer = await orders.call('POST', `/admin/orders/${orderId}/${step}`, { body });
      must(
        answer.status < 300,
        `Staff step ${step} answered ${said(answer)} ${answer.text.slice(0, 200)}`,
      );
    }
    await refused('POST', at('/me/orders/:id/returns', orderId), {
      lines: [{ lineNo: 1, quantity: 1 }],
      reason: 'other',
      note: 'Not my order',
    });
    const asked = await a.call('POST', `/me/orders/${orderId}/returns`, {
      body: {
        lines: [{ lineNo: 1, quantity: 1 }],
        reason: 'not_needed',
        note: 'Probe of the return route',
      },
    });
    must(
      asked.status < 300 && asked.json?.id,
      `Asking for a return answered ${said(asked)} ${asked.text.slice(0, 200)}`,
    );
    await refused('GET', at('/me/returns/:id', asked.json.id));
    const theirOrders = await b.call('GET', '/me/orders');
    const theirReturns = await b.call('GET', '/me/returns');
    if ((theirOrders.json?.items?.length ?? 0) > 0 || (theirReturns.json?.items?.length ?? 0) > 0)
      wrong.push('The other account’s lists show the owner’s order or return');

    must(wrong.length === 0, wrong.join('; '));
    return `Address (read, change, delete), order (read, summary, pay, cancel, return), return (read): each 404 NOT_FOUND for the other account, the same answer as for a reference that does not exist. Order ${orderId} was paid with the simulator, delivered and stays in the database.`;
  },
);

await check('ownership', 'another visitor’s cart line cannot be changed or removed', async () => {
  const guest = new Browser(env, 'guest one');
  const list = await guest.call('GET', '/products?pageSize=100');
  let added;
  for (const item of (list.json?.items ?? [])
    .filter((entry) => entry.saleMode === 'buy')
    .slice(0, 20)) {
    added = await guest.call('POST', '/cart/items', { body: { sku: item.sku, quantity: 1 } });
    if (added.status < 300) break;
  }
  must(added?.status < 300, 'No product could be put in a guest’s cart');
  const lineId = (await guest.call('GET', '/cart')).json?.lines?.[0]?.id;
  must(lineId, 'The guest’s cart has no line');
  const cartCookie = [...guest.cookies.keys()].find((name) => /cart/i.test(name));
  const line = guest.cookieLines.get(cartCookie) ?? '';
  must(
    /HttpOnly/i.test(line) && /SameSite=Lax/i.test(line),
    `The cart cookie: ${line.replace(guest.cookies.get(cartCookie), '<token>')}`,
  );
  const wrong = [];
  const others = [new Browser(env, 'guest two'), (await person('enum')).browser];
  for (const other of others) {
    for (const [method, body] of [
      ['PATCH', { quantity: 5 }],
      ['DELETE', undefined],
    ]) {
      const answer = await other.call(method, `/cart/items/${lineId}`, { body });
      if (answer.status !== 404) wrong.push(`${other.label} ${method}: ${said(answer)}`);
    }
  }
  const after = await guest.call('GET', '/cart');
  must(after.json?.lines?.[0]?.quantity === 1, 'The guest’s line was changed');
  must(wrong.length === 0, wrong.join('; '));
  await guest.call('DELETE', `/cart/items/${lineId}`);
  return `PATCH and DELETE by another guest and by a signed-in customer: 404. Cart cookie: ${line.replace(guest.cookies.get(cartCookie), '<token>')}`;
});

// --- What is typed in ---------------------------------------------------------------------------------

await check(
  'input',
  'a body above the limit is refused, on ordinary routes and on the webhook',
  async () => {
    const big = JSON.stringify({ email: 'a@probe.example', password: 'x'.repeat(150_000) });
    const answer = await fresh(new Browser(env, 'big body')).call('POST', '/auth/session', {
      rawBody: big,
      headers: { 'content-type': 'application/json' },
    });
    must(answer.status === 413, `150 kB to /auth/session answered ${said(answer)}`);
    const hook = await send(env.api, {
      method: 'POST',
      path: '/api/v1/webhooks/payments/simulator',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': nextAddress() },
      body: 'x'.repeat(70_000),
    });
    must(hook.status === 413, `70 kB to the webhook answered ${said(hook)}`);
    return `150 kB sign-in: ${said(answer)}; 70 kB webhook: ${said(hook)}.`;
  },
);

await check(
  'input',
  'a reference that is not a reference is "not valid" on every route that takes one',
  async () => {
    const admin = await staffUsable();
    const customer = await demo('customer');
    const wrong = [];
    let walked = 0;
    for (const route of ROUTES.filter(
      (entry) => entry.path.includes(':') && entry.formToken !== 'SKIPPED',
    )) {
      if (!route.validated.some((entry) => /^param:\w+=(idParamSchema|pincodeSchema)$/.test(entry)))
        continue;
      const who =
        route.access === 'public' ? visitor : route.access.startsWith('staff') ? admin : customer;
      const answer = await who.call(route.method, concrete(route, { badId: true }), { body: {} });
      walked += 1;
      if (!(answer.status === 422 && codeOf(answer) === 'VALIDATION_FAILED'))
        wrong.push(`${label(route)}: ${said(answer)}`);
    }
    must(wrong.length === 0, `${wrong.length} of ${walked}: ${wrong.slice(0, 12).join('; ')}`);
    return `${walked} routes, each 422 VALIDATION_FAILED.`;
  },
);

await check(
  'input',
  'a reference that does not exist is "not found" on every route that reads one',
  async () => {
    const admin = await staffUsable();
    const customer = await demo('customer');
    const wrong = [];
    let walked = 0;
    for (const route of ROUTES.filter(
      (entry) => entry.method === 'GET' && entry.path.includes(':'),
    )) {
      const who =
        route.access === 'public' ? visitor : route.access.startsWith('staff') ? admin : customer;
      const answer = await who.call('GET', concrete(route));
      walked += 1;
      if (answer.status !== 404) wrong.push(`${label(route)}: ${said(answer)}`);
    }
    must(wrong.length === 0, `${wrong.length} of ${walked}: ${wrong.slice(0, 12).join('; ')}`);
    return `${walked} routes, each 404.`;
  },
);

await check(
  'input',
  'lists refuse a page size, a page number and a filter outside their limits',
  async () => {
    const cases = [
      '/products?pageSize=1000',
      '/products?page=0',
      '/products?page=abc',
      '/products?sort=drop',
      `/search?q=${'a'.repeat(400)}`,
      '/delivery/check?pincode=12',
      '/delivery/check?pincode=5600011',
      '/search/suggest?q=',
    ];
    const wrong = [];
    for (const path of cases) {
      const answer = await visitor.call('GET', path);
      if (answer.status !== 422) wrong.push(`${path.slice(0, 40)}: ${said(answer)}`);
    }
    must(wrong.length === 0, wrong.join('; '));
    return `${cases.length} requests, each 422.`;
  },
);

// --- Pictures ---------------------------------------------------------------------------------------

await check(
  'uploads',
  'a picture is judged by its bytes, stored under a name the server makes up, and stays private until approved',
  async () => {
    await staffUsable();
    const staff = await demo('catalogue');
    const categories = await staff.call('GET', '/admin/categories');
    const flat = [];
    const collect = (node) => {
      if (Array.isArray(node)) node.forEach(collect);
      else if (node !== null && typeof node === 'object') {
        if (typeof node.id === 'string' && typeof node.slug === 'string') flat.push(node);
        Object.values(node).forEach(collect);
      }
    };
    collect(categories.json);
    let product;
    for (const category of flat.reverse().slice(0, 10)) {
      product = await staff.call('POST', '/admin/catalogue/products', {
        body: { title: `QA probe draft ${RUN}`, categoryId: category.id, demo: true },
      });
      if (product.status < 300) break;
    }
    must(
      product?.status < 300 && product.json?.id,
      `No draft product could be made: ${product === undefined ? 'no category' : `${said(product)} ${product.text.slice(0, 200)}`}`,
    );
    const productId = product.json.id;
    const upload = (fileName, bytes, extra = {}) =>
      staff.call('POST', `/admin/catalogue/products/${productId}/media`, {
        body: {
          fileName,
          contentBase64: Buffer.from(bytes).toString('base64'),
          altText: 'A grey square, sent by the QA probe',
          source: 'QA probe',
          licence: 'own_work',
          ...extra,
        },
      });
    const wrong = [];
    try {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
      const refusals = [
        ['an SVG named .png', await upload('drawing.png', svg)],
        ['an SVG named .svg', await upload('drawing.svg', svg)],
        [
          'a web page named .jpg',
          await upload('page.jpg', '<!doctype html><html><script>alert(1)</script></html>'),
        ],
        [
          'a program named .png',
          await upload('tool.png', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 1)])),
        ],
        [
          'a PNG whose header claims 5000 px',
          await upload('wide.png', png(2, 2, { width: 5000, height: 10 })),
        ],
        ['a name with a folder in it', await upload('../../outside.png', png())],
        ['a name with a backslash', await upload('..\\outside.png', png())],
        [
          'a file above 2 MB',
          await upload('large.png', Buffer.concat([png(), Buffer.alloc(2 * 1024 * 1024)])),
        ],
      ];
      for (const [name, answer] of refusals) {
        if (!(answer.status === 422 || answer.status === 413 || answer.status === 415))
          wrong.push(`${name}: ${said(answer)}`);
      }
      const huge = await staff.call('POST', `/admin/catalogue/products/${productId}/media`, {
        rawBody: `{"fileName":"x.png","contentBase64":"${'A'.repeat(5 * 1024 * 1024)}"}`,
        headers: { 'content-type': 'application/json' },
      });
      if (huge.status !== 413 && huge.status !== 0) wrong.push(`a body of 5 MB: ${said(huge)}`);

      const mediaDir =
        flags['media-dir'] ??
        (flags.logs !== undefined && existsSync(join(resolve(flags.logs), 'media'))
          ? join(resolve(flags.logs), 'media')
          : undefined);
      const before = mediaDir === undefined ? [] : readdirSync(mediaDir);
      const good = await upload(`probe-${RUN}.png`, png());
      must(good.status < 300, `A real PNG answered ${said(good)} ${good.text.slice(0, 300)}`);
      const picture = good.json?.media?.at(-1);
      const mediaId = picture?.id;
      must(mediaId, `No picture in the answer: ${good.text.slice(0, 300)}`);
      if (picture.approved !== false) wrong.push('a new picture is approved from the start');
      if (picture.contentType !== 'image/png')
        wrong.push(`the kind was recorded as ${picture.contentType}`);
      let storedNote = 'The stored name was not looked at (no --media-dir).';
      if (mediaDir !== undefined) {
        const made = readdirSync(mediaDir).filter((name) => !before.includes(name));
        if (made.length !== 1) wrong.push(`${made.length} new files in the media folder`);
        for (const name of made) {
          if (name.includes('probe') || name.includes(RUN))
            wrong.push(`the stored name ${name} was taken from the uploaded name`);
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/.test(name))
            wrong.push(`the stored name ${name} is not a random reference`);
          if (JSON.stringify(good.json).includes(name))
            wrong.push('the answer to staff names the stored file');
          const publicBefore = await visitor.call('GET', `/media/${name}`);
          if (publicBefore.status !== 404)
            wrong.push(
              `not yet approved, the picture is public under its stored name: ${said(publicBefore)}`,
            );
          shop.storedName = name;
        }
        storedNote =
          'Stored under a random reference with the extension of the kind found in the bytes; asked for publicly under that name before approval: 404.';
      }
      const file = await staff.call('GET', `/admin/catalogue/media/${mediaId}/file`);
      if (
        file.status !== 200 ||
        file.headers['content-type'] !== 'image/png' ||
        file.headers['x-content-type-options'] !== 'nosniff'
      )
        wrong.push(
          `staff preview: ${file.status} ${file.headers['content-type']} ${file.headers['x-content-type-options']}`,
        );
      if (!/no-store|private/.test(file.headers['cache-control'] ?? ''))
        wrong.push(
          `staff preview may be cached by anyone: "${file.headers['cache-control'] ?? ''}"`,
        );
      const stranger = await (
        await demo('customer')
      ).call('GET', `/admin/catalogue/media/${mediaId}/file`);
      if (stranger.status !== 403)
        wrong.push(`a customer reads the staff preview: ${said(stranger)}`);
      const nobody = await visitor.call('GET', `/admin/catalogue/media/${mediaId}/file`);
      if (nobody.status !== 401) wrong.push(`a visitor reads the staff preview: ${said(nobody)}`);

      const approved = await staff.call('POST', `/admin/catalogue/media/${mediaId}/approve`);
      let draftNote = '';
      if (shop.storedName !== undefined) {
        const publicDraft = await visitor.call('GET', `/media/${shop.storedName}`);
        if (approved.status < 300 && publicDraft.status !== 404)
          wrong.push(
            `approved, but of a product that is not published, the picture is public: ${said(publicDraft)}`,
          );
        draftNote = ` Approved (${said(approved)}) but of a draft product: ${said(publicDraft)}.`;
      }
      shop.uploadNote = `${storedNote}${draftNote} Staff preview: ${file.status} ${file.headers['content-type']}, Cache-Control "${file.headers['cache-control'] ?? ''}".`;
      await staff.call('DELETE', `/admin/catalogue/media/${mediaId}`);
    } finally {
      const removed = await staff.call('DELETE', `/admin/catalogue/products/${productId}`);
      if (removed.status >= 300)
        wrong.push(`the draft product could not be removed again: ${said(removed)}`);
    }
    must(wrong.length === 0, wrong.join('; '));
    return `Nine wrong files refused. ${shop.uploadNote}`;
  },
);

await check('media', 'the picture route serves nothing but a stored picture', async () => {
  const paths = [
    '/api/v1/media/..%2F..%2F..%2F.env',
    '/api/v1/media/%2e%2e%2f%2e%2e%2fpackage.json',
    '/api/v1/media/..%5C..%5C.env',
    '/api/v1/media/../../.env',
    '/api/v1/media/....//....//.env',
    '/api/v1/media/.env',
    '/api/v1/media/package.json',
    '/api/v1/media/a.png%00.txt',
    '/api/v1/media/%00.png',
    `/api/v1/media/${randomUUID()}.svg`,
    `/api/v1/media/${randomUUID()}.png/../../../.env`,
    `/api/v1/media/${'a'.repeat(300)}.png`,
    '/api/v1/media/C:%5CWindows%5Cwin.ini',
    '/api/v1/media/%2Fetc%2Fpasswd',
  ];
  const webPaths = [
    '/assets/..%2F..%2Fpackage.json',
    '/..%2F..%2F.env',
    '/assets/%2e%2e/%2e%2e/server/index.js',
    '/.env',
    '/package.json',
    '/server/index.js',
    '/assets/..%5C..%5Cpackage.json',
  ];
  const wrong = [];
  for (const path of paths) {
    const answer = await send(env.api, { path, headers: { 'x-forwarded-for': visitor.address } });
    if (answer.status === 200 || answer.status >= 500)
      wrong.push(`API ${path.slice(0, 50)}: ${answer.status}`);
  }
  for (const path of webPaths) {
    const answer = await send(env.web, { path });
    if (answer.status === 200 || answer.status >= 500) wrong.push(`web ${path}: ${answer.status}`);
    if (/APP_SECRET|DATABASE_URL|"dependencies"/.test(answer.text))
      wrong.push(`web ${path}: a file of the repository came back`);
  }
  must(wrong.length === 0, wrong.join('; '));
  return `${paths.length} addresses on the API and ${webPaths.length} on the web server: none served a file.`;
});

// --- Injection -------------------------------------------------------------------------------------

await check(
  'injection',
  'text with SQL, search-language and pattern characters is treated as text',
  async () => {
    const words = [
      "'; DROP TABLE products; --",
      "' OR '1'='1",
      'a & b | !c',
      '(((',
      'a:*',
      'x <-> y',
      '%_%',
      '\\',
      '"quoted"',
      'ｆｕｌｌ ｗｉｄｔｈ',
      '\u0000',
      'hinge\u0000',
      '{{7*7}}',
      '${7*7}',
      '😀',
    ];
    const wrong = [];
    for (const word of words) {
      const q = encodeURIComponent(word);
      for (const path of [`/search?q=${q}`, `/search/suggest?q=${q}`, `/products?q=${q}`]) {
        const answer = await visitor.call('GET', path);
        if (answer.status >= 500 || ![200, 422].includes(answer.status))
          wrong.push(`${path.slice(0, 40)}: ${said(answer)}`);
      }
    }
    const staffNotes = [];
    if (demoCache.get('admin')?.user?.mfaEnrolmentRequired !== true) {
      const admin = await demo('admin');
      for (const word of ['%', '_', "'", '\\', "%' OR 1=1 --"]) {
        const q = encodeURIComponent(word);
        for (const path of [
          `/admin/inventory?q=${q}`,
          `/admin/catalogue/products?q=${q}`,
          `/admin/orders?q=${q}`,
          `/admin/suppliers?q=${q}`,
          `/admin/businesses?q=${q}`,
        ]) {
          const answer = await admin.call('GET', path);
          if (answer.status >= 500 || ![200, 422].includes(answer.status))
            wrong.push(`${path.slice(0, 40)}: ${said(answer)}`);
        }
      }
      const all = await admin.call('GET', '/admin/inventory?pageSize=1');
      const percent = await admin.call('GET', '/admin/inventory?pageSize=1&q=%25');
      staffNotes.push(
        `Staff stock list: ${all.json?.total} records, ${percent.json?.total ?? said(percent)} for the search text "%".`,
      );
    }
    must(wrong.length === 0, wrong.join('; '));
    return `${words.length} texts on three public lists: 200 or 422, never an error of the server. ${staffNotes.join(' ')}`;
  },
);

await check('injection', 'text from the address is escaped in a page', async () => {
  const marker = `<script>alert("${RUN}")</script><img src=x onerror=alert(1)>`;
  const page = await visitor.page(`/search?q=${encodeURIComponent(marker)}`);
  must(page.status === 200, `The search page answered ${page.status}`);
  must(
    !page.text.includes(marker) && !page.text.includes(`<script>alert("${RUN}")`),
    'The text came back as markup',
  );
  must(
    page.text.includes('&lt;script&gt;'),
    'The text does not appear escaped at all (the check proves nothing)',
  );
  const missing = await visitor.page(`/category/${encodeURIComponent('<svg onload=alert(1)>')}`);
  must(!missing.text.includes('<svg onload'), 'A category address came back as markup');
  return 'The search text appears only as &lt;script&gt;…';
});

await check(
  'injection',
  'the report of rejected rows cannot start a formula in a spreadsheet',
  async () => {
    await staffUsable();
    const staff = await demo('catalogue');
    const columns = contracts?.IMPORT_COLUMNS ?? [
      'product_title',
      'category',
      'brand',
      'description',
      'sku',
      'variant_name',
      'pack_quantity',
      'pack_unit',
      'price',
      'min_quantity',
      'quantity_step',
      'sale_mode',
      'demo',
    ];
    const dangerous = [
      '=HYPERLINK("http://evil.example","x")',
      '+1+1',
      '@SUM(A1:A9)',
      "-cmd|' /C calc'!A0",
      "-2+3+cmd|' /C calc'!A0",
      '-1-1',
      '\t=1+1',
      '=1+1',
    ];
    const quote = (cell) => `"${cell.replaceAll('"', '""')}"`;
    const rows = dangerous.map((cell, at) => {
      const row = Object.fromEntries(columns.map((column) => [column, '']));
      Object.assign(row, {
        product_title: cell,
        category: 'no-such-category',
        description: cell,
        sku: `QA-${RUN}-${at}`,
        variant_name: cell,
        pack_quantity: '1',
        pack_unit: 'piece',
        price: 'not a price',
      });
      return columns.map((column) => quote(row[column])).join(',');
    });
    const content = [columns.join(','), ...rows].join('\r\n');
    const preview = await staff.call('POST', '/admin/imports', {
      body: { fileName: `probe-${RUN}.csv`, content },
    });
    must(
      preview.status < 300 && preview.json?.id,
      `The import preview answered ${said(preview)} ${preview.text.slice(0, 300)}`,
    );
    const report = await staff.call('GET', `/admin/imports/${preview.json.id}/rejected`);
    must(report.status === 200, `The report answered ${said(report)}`);
    must(
      typeof report.json?.content === 'string',
      `The report has no content: ${report.text.slice(0, 200)}`,
    );
    const cells = parseCsv(report.json.content.replace(/^\uFEFF/, ''))
      .slice(1)
      .flat();
    must(cells.length >= dangerous.length, `The report has only ${cells.length} cells`);
    const live = [
      ...new Set(
        cells.filter(
          (cell) => /^[=+@\t\r]/.test(cell) || (/^-/.test(cell) && !/^-\d+(\.\d+)?$/.test(cell)),
        ),
      ),
    ];
    must(
      live.length === 0,
      `${live.length} cell(s) would be read as a formula: ${live.map((cell) => JSON.stringify(cell)).join(', ')}`,
    );
    return `${dangerous.length} rows with formula text; every such cell came back with an apostrophe in front.`;
  },
);

// --- The provider's messages ---------------------------------------------------------------------------

await check(
  'webhook',
  'a payment message needs a fresh signature over its exact bytes, and is taken in once',
  async () => {
    const key = simulatorKey(flags['app-secret']);
    const post = (body, signature, provider = 'simulator') =>
      send(env.api, {
        method: 'POST',
        path: `/api/v1/webhooks/payments/${provider}`,
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': visitor.address,
          ...(signature === undefined ? {} : { 'x-payment-signature': signature }),
        },
        body,
      });
    const event = (id) =>
      JSON.stringify({
        id,
        type: 'payment.failed',
        paymentRef: `qa-probe-unknown-${RUN}`,
        refundRef: null,
        amountMinor: 100,
        currency: 'INR',
        failureCode: 'probe',
        occurredAt: new Date().toISOString(),
      });
    const now = Math.floor(Date.now() / 1000);
    const body = event(`qaprobe_${RUN}_1`);
    const wrong = [];
    const refused = (name, answer) => {
      if (!(answer.status === 401 && codeOf(answer) === 'WEBHOOK_SIGNATURE_INVALID'))
        wrong.push(`${name}: ${said(answer)}`);
    };
    refused('no signature', await post(event(`qaprobe_${RUN}_2`), undefined));
    refused(
      'a signature made with another key',
      await post(
        event(`qaprobe_${RUN}_3`),
        signWebhook(simulatorKey(`${flags['app-secret']}x`), event(`qaprobe_${RUN}_3`), now),
      ),
    );
    refused(
      'a right signature that is ten minutes old',
      await post(body, signWebhook(key, body, now - 600)),
    );
    refused(
      'a right signature dated ten minutes ahead',
      await post(body, signWebhook(key, body, now + 600)),
    );
    refused(
      'a body changed after signing',
      await post(
        body.replace('"amountMinor":100', '"amountMinor":999'),
        signWebhook(key, body, now),
      ),
    );
    refused(
      'a body with one space added after signing',
      await post(`${body} `, signWebhook(key, body, now)),
    );
    refused(
      'a signature with its time changed',
      await post(body, signWebhook(key, body, now).replace(`t=${now}`, `t=${now + 1}`)),
    );
    refused(
      'a wrong signature on a body that is not JSON',
      await post('not json', `t=${now},v1=${'0'.repeat(64)}`),
    );
    refused(
      'a signature in upper case and with spaces',
      await post(body, ` ${signWebhook(key, body, now).toUpperCase()}`),
    );

    const first = await post(body, signWebhook(key, body, now));
    if (first.status === 401) {
      must(wrong.length === 0, wrong.join('; '));
      skip(
        'A rightly signed message was refused: --app-secret is not this server’s APP_SECRET. The refusals above held.',
      );
    }
    must(
      first.status === 200 && first.json?.received === true && first.json?.duplicate === false,
      `A rightly signed message answered ${said(first)} ${first.text.slice(0, 200)}`,
    );
    const again = await post(body, signWebhook(key, body, now + 1));
    must(
      again.status === 200 && again.json?.duplicate === true,
      `The same message again answered ${said(again)} ${again.text.slice(0, 200)}`,
    );
    const notJson = await post('not json', signWebhook(key, 'not json', now));
    if (notJson.status === 200 || notJson.status === 401 || notJson.status >= 500)
      wrong.push(`a rightly signed body that is not JSON: ${said(notJson)}`);
    const other = await post(body, signWebhook(key, body, now), 'otherprovider');
    if (other.status === 200 || other.status >= 500)
      wrong.push(`a provider the store does not have: ${said(other)}`);
    must(wrong.length === 0, wrong.join('; '));
    return `Nine forged or stale messages: 401. Signed message: taken in, then "duplicate". Signed but not JSON: ${said(notJson)}. Unknown provider: ${said(other)}.`;
  },
);

await check(
  'webhook',
  'an order is paid only by a signed message: no buyer request changes its state',
  async () => {
    const { owner, orderId } = shop;
    if (owner === undefined || orderId === undefined) skip('The ownership check placed no order.');
    const wrong = [];
    for (const [method, path, body] of [
      ['POST', `/me/orders/${orderId}/confirm`, {}],
      ['PATCH', `/me/orders/${orderId}`, { status: 'confirmed' }],
      ['PUT', `/me/orders/${orderId}`, { status: 'confirmed' }],
      ['POST', `/me/orders/${orderId}/payment`, { status: 'captured', amountMinor: 1 }],
    ]) {
      const answer = await owner.browser.call(method, path, { body });
      if (answer.status < 300 && method !== 'POST')
        wrong.push(`${method} ${path}: ${said(answer)}`);
      if (answer.status < 300 && path.endsWith('/confirm'))
        wrong.push(`${method} ${path}: ${said(answer)}`);
    }
    must(wrong.length === 0, wrong.join('; '));
    return 'No route takes a status from the buyer (404 for the invented ones).';
  },
);

// --- Limits ---------------------------------------------------------------------------------------------

await check(
  'ratelimit',
  'the strict limit is shared by the sign-in routes, counted per caller, and says when to come back',
  async () => {
    const caller = fresh(new Browser(env, 'hammer'));
    const first = await caller.signIn(`nobody-${RUN}-limit@probe.example`, 'not-the-password-1');
    const limit = Number(first.headers['x-ratelimit-limit-auth']);
    const general = Number(first.headers['x-ratelimit-limit']);
    must(
      Number.isFinite(limit),
      `No X-RateLimit-Limit-auth header on a sign-in answer (${said(first)})`,
    );
    if (limit > 60)
      skip(
        `The strict limit of this server is ${limit} a window (the load profile); nothing to exhaust.`,
      );
    let refusedAt;
    let answer = first;
    for (let turn = 2; turn <= limit + 1; turn += 1) {
      answer = await caller.signIn(`nobody-${RUN}-limit@probe.example`, 'not-the-password-1');
      if (answer.status === 429) {
        refusedAt = turn;
        break;
      }
    }
    must(
      refusedAt === limit + 1,
      `With a limit of ${limit} the first refusal came at request ${refusedAt ?? 'never'}`,
    );
    must(
      codeOf(answer) === 'RATE_LIMITED' &&
        /problem\+json/.test(answer.headers['content-type'] ?? ''),
      `The refusal is ${said(answer)}`,
    );
    const wait = Number(answer.headers['retry-after']);
    must(wait > 0 && wait <= 120, `Retry-After is "${answer.headers['retry-after']}"`);
    const shared = await caller.call('POST', '/auth/password/forgot', {
      body: { email: `nobody-${RUN}@probe.example` },
    });
    must(
      shared.status === 429,
      `Another sign-in route from the same caller answered ${said(shared)}`,
    );
    const ordinary = await caller.call('GET', '/categories');
    must(
      ordinary.status === 200,
      `An ordinary request from the limited caller answered ${said(ordinary)}`,
    );
    const someoneElse = await fresh(new Browser(env, 'bystander')).signIn(
      `nobody-${RUN}-limit@probe.example`,
      'not-the-password-1',
    );
    must(someoneElse.status === 401, `Another caller answered ${said(someoneElse)}`);
    return `Strict limit ${limit}, general limit ${general} a window. Request ${refusedAt}: 429 RATE_LIMITED, Retry-After ${wait} s. Shared across the sign-in routes; other callers and ordinary requests are not affected.`;
  },
);

await check(
  'ratelimit',
  'the health routes are not limited and say nothing about the machine',
  async () => {
    const live = await send(env.api, { path: '/api/v1/health' });
    const ready = await send(env.api, { path: '/api/v1/health/ready' });
    must(live.status === 200, `Health answered ${live.status}`);
    must(
      live.headers['x-ratelimit-limit'] === undefined,
      'The health route is counted against the limit',
    );
    const text = `${live.text}${ready.text}`;
    must(
      !/postgres(ql)?:\/\/|password|[A-Z]:\\|\/home\/|node|platform|hostname/i.test(text),
      `Health says too much: ${text.slice(0, 300)}`,
    );
    return `Live: ${live.text.slice(0, 160)} Ready: ${ready.status} ${ready.text.slice(0, 120)}`;
  },
);

// --- What answers contain --------------------------------------------------------------------------------

await check(
  'data',
  'no answer carries a password hash, a token hash, a sealed key or an address hash',
  async () => {
    const forbidden =
      /^(password|passwordHash|password_hash|mfaSecret|mfa_secret|mfaSecretSealed|tokenHash|token_hash|secretHash|ipHash|ip_hash|userAgentHash|sessionToken|appSecret)$/;
    const hits = new Set();
    const walk = (node, where) => {
      if (Array.isArray(node)) node.forEach((entry) => walk(entry, where));
      else if (node !== null && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          if (forbidden.test(key)) hits.add(`${where}: "${key}"`);
          walk(value, where);
        }
      }
    };
    for (const answer of answersSeen) {
      if (answer.status < 300)
        walk(
          answer.json,
          `${answer.method} ${answer.path.split('?')[0].replace(/[0-9a-f-]{36}/g, ':id')}`,
        );
    }
    must(hits.size === 0, [...hits].slice(0, 10).join('; '));
    return `${answersSeen.length} JSON answers read.`;
  },
);

await check(
  'data',
  'public answers carry no stock number, supplier, cost or personal detail',
  async () => {
    const forbidden =
      /^(onHand|on_hand|reserved|available|availableQuantity|stock|quantityOnHand|lowStockThreshold|cost|costMinor|unitCostMinor|supplier|supplierId|suppliers|leadTimeDays|email|phone|createdBy|updatedBy|sellerId|businessPrice|audience)$/;
    const browser = new Browser(env, 'public reader');
    const list = await browser.call('GET', '/products?pageSize=100');
    const paths = [
      '/categories',
      '/products?pageSize=100',
      '/search?q=hinge',
      '/search/suggest?q=hin',
      `/delivery/check?pincode=${flags.pincode}`,
    ];
    for (const item of (list.json?.items ?? []).slice(0, 12)) {
      paths.push(`/products/${item.slug}`, `/products/${item.slug}/related`);
    }
    for (const category of ((await browser.call('GET', '/categories')).json?.items ?? []).slice(
      0,
      4,
    )) {
      paths.push(`/categories/${category.slug}`, `/categories/${category.slug}/filters`);
    }
    const hits = new Set();
    const walk = (node, where) => {
      if (Array.isArray(node)) node.forEach((entry) => walk(entry, where));
      else if (node !== null && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          if (forbidden.test(key)) hits.add(`${where}: "${key}"`);
          walk(value, where);
        }
      }
    };
    for (const path of paths) walk((await browser.call('GET', path)).json, path.split('?')[0]);
    must(hits.size === 0, [...hits].slice(0, 10).join('; '));
    return `${paths.length} public answers read.`;
  },
);

await check('data', 'the audit log holds references, not secrets or contact details', async () => {
  const admin = await staffUsable();
  const log = await admin.call('GET', '/admin/audit?pageSize=100');
  must(log.status === 200, `The audit log answered ${said(log)}`);
  const text = JSON.stringify(log.json);
  const found = [...typed, ...secretsSeen].filter(
    (value) =>
      typeof value === 'string' &&
      value.length >= 8 &&
      !value.includes('@') &&
      !value.startsWith('Probe ') &&
      text.includes(value),
  );
  must(
    found.length === 0,
    `The audit log holds ${found.length} value(s) the probe typed as a password, token or address line`,
  );
  must(
    !/password|"token"|"secret"|"code":/i.test(text.replace(/"action":"[^"]*"/g, '')),
    'An audit entry has a field named like a password, token, secret or code',
  );
  return `${log.json?.items?.length ?? 0} newest entries read (of ${log.json?.total ?? '?'}).`;
});

// --- Logs ---------------------------------------------------------------------------------------------------

await check(
  'logs',
  'the logs hold no cookie, token, password, address, name, query string or body',
  async () => {
    if (flags.logs === undefined) skip('No --logs folder was given.');
    const folder = resolve(flags.logs);
    must(existsSync(folder), `${folder} does not exist`);
    await sleep(1500);
    const files = readdirSync(folder).filter((name) => name.endsWith('.log'));
    must(files.length > 0, `No *.log in ${folder}`);
    const needles = [...typed, ...secretsSeen].filter(
      (value) => typeof value === 'string' && value.length >= 6,
    );
    const hits = new Set();
    let lines = 0;
    let requests = 0;
    let refLines = 0;
    for (const file of files) {
      for (const line of readFileSync(join(folder, file), 'utf8').split('\n')) {
        if (line.trim() === '') continue;
        lines += 1;
        if (/"req":|"path":/.test(line)) requests += 1;
        for (const needle of needles) {
          if (line.includes(needle))
            hits.add(
              `${file}: a value the probe typed or was given (${needle.includes('@') ? 'an email address' : needle.startsWith('Probe ') ? 'a name' : `${needle.slice(0, 3)}…, ${needle.length} characters`})`,
            );
        }
        if (
          /"(cookie|set-cookie|authorization|x-csrf-token|headers|body|query|password|x-payment-signature)":/i.test(
            line,
          )
        )
          hits.add(
            `${file}: a field named ${/"(cookie|set-cookie|authorization|x-csrf-token|headers|body|query|password|x-payment-signature)":/i.exec(line)[1]}`,
          );
        if (/"(path|url)":"[^"]*\?/.test(line))
          hits.add(`${file}: an address with its query string`);
        const mail = /[\w.+-]+@((?:[\w-]+\.)+[a-z]{2,})\b/i.exec(line);
        if (mail !== null) hits.add(`${file}: an email address (at ${mail[1]})`);
        if (shop.paymentRef !== undefined && line.includes(shop.paymentRef)) refLines += 1;
        if (
          /\+91\d{10}|\b[6-9]\d{9}\b/.test(
            line.replace(/"(time|pid|responseTime|durationMs)":\d+/g, ''),
          )
        )
          hits.add(`${file}: something that looks like a phone number`);
      }
    }
    must(
      requests > 50,
      `Only ${requests} request lines in ${lines} lines: the check would prove nothing`,
    );
    must(hits.size === 0, [...hits].slice(0, 12).join('; '));
    return `${lines} lines in ${files.join(', ')} (${requests} of them request lines), searched for ${needles.length} values the probe typed or was given. The simulator's payment reference, which is part of an address, is in ${refLines} request lines.`;
  },
);

// --- Report ---------------------------------------------------------------------------------------------------

const count = (outcome) => results.filter((result) => result.outcome === outcome).length;
console.log('');
console.log(
  `${results.length} checks against ${env.web} and ${env.api}: ${count('pass')} passed, ${count('fail')} failed, ${count('skip')} could not be made.`,
);
for (const result of results.filter((entry) => entry.outcome === 'fail'))
  console.log(`FAILED  ${result.group}: ${result.name}`);
if (flags['json-out'] !== undefined) {
  writeFileSync(
    flags['json-out'],
    `${JSON.stringify({ at: new Date().toISOString(), web: env.web, api: env.api, publicOrigin: env.publicOrigin, routes: ROUTES.length, routesFrom: flags['routes-ref'] ?? 'working tree', results }, null, 2)}\n`,
  );
}
process.exit(count('fail') > 0 ? 1 : 0);
