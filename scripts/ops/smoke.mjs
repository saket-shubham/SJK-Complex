// Smoke test of one running site, from outside, through its public address. It changes
// nothing: it reads pages and asks for a form token.
//
//   node scripts/ops/smoke.mjs --base https://localhost:8443 --ca-from-container hardware-prodlike-proxy-1
//   node scripts/ops/smoke.mjs --base https://staging.example.org --env staging
//
//   --base <origin>              the site, as a browser reaches it (no path)
//   --env <staging|production|local>   what the site is meant to be. Default: staging
//   --expect-docs <on|off>       the API reference. Default: on, and off for production
//   --expect-indexing <on|off>   whether search engines are let in. Default: off
//   --expect-version <text>      the build that must be answering (after a deployment or a
//                                rollback)
//   --ca-file <pem> | --ca-from-container <name>
//                                trust one more certificate authority: the local stack's
//                                proxy signs its own certificate. The check is never skipped
//   --json                       print the result as JSON
//
// To check the real session cookie as well, set SMOKE_EMAIL and SMOKE_PASSWORD in the
// environment (never on the command line) to an account of the site; the test signs in, looks
// at the cookie and signs out again.
//
// What it checks: liveness and readiness; the home page and one category page render; the
// security headers; the flags of the cookies; robots.txt; a made-up address answers 404 with
// the designed page; an unknown API route answers with a problem document; the API reference
// is on or off as it should be. Exit code 0 only when every check passes.
import { randomBytes } from 'node:crypto';
import { Refusal, readArgs, run } from './lib/cli.mjs';
import { extraAuthority, httpClient, jsonOf } from './lib/http.mjs';

const USAGE = `
Usage: node scripts/ops/smoke.mjs --base <origin> [--env staging|production|local]
         [--expect-docs on|off] [--expect-indexing on|off] [--expect-version <text>]
         [--ca-file <pem> | --ca-from-container <name>] [--json]`;

const API = '/api/v1';

function onOff(value, name, fallback) {
  if (value === undefined) return fallback;
  if (value !== 'on' && value !== 'off') throw new Refusal(`${name} takes "on" or "off".`);
  return value === 'on';
}

async function main() {
  const values = readArgs(
    {
      base: { type: 'string' },
      env: { type: 'string', default: 'staging' },
      'expect-docs': { type: 'string' },
      'expect-indexing': { type: 'string' },
      'expect-version': { type: 'string' },
      'ca-file': { type: 'string' },
      'ca-from-container': { type: 'string' },
      json: { type: 'boolean', default: false },
    },
    USAGE,
  );
  if (values.base === undefined) throw new Refusal(`--base <origin> is required.\n${USAGE}`);
  if (!['staging', 'production', 'local'].includes(values.env)) {
    throw new Refusal('--env takes staging, production or local.');
  }
  const expectDocs = onOff(values['expect-docs'], '--expect-docs', values.env !== 'production');
  const expectIndexing = onOff(values['expect-indexing'], '--expect-indexing', false);
  const site = httpClient({
    base: values.base,
    caPem: extraAuthority({
      caFile: values['ca-file'],
      caFromContainer: values['ca-from-container'],
    }),
  });

  const results = [];
  /** Runs one check. `body` returns a short description, or throws a Refusal that says what is wrong. */
  async function check(name, body) {
    try {
      results.push({ name, passed: true, detail: await body() });
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      results.push({ name, passed: false, detail: error.message });
    }
  }
  const must = (condition, message) => {
    if (!condition) throw new Refusal(message);
  };

  // --- Health ---------------------------------------------------------------------------------
  await check('live', async () => {
    const response = await site.get(`${API}/health`);
    const body = jsonOf(response);
    must(
      response.status === 200 && body?.status === 'ok',
      `GET ${API}/health answered ${response.status}`,
    );
    if (values['expect-version'] !== undefined) {
      must(
        body.version === values['expect-version'],
        `version ${body.version} is answering, expected ${values['expect-version']}`,
      );
    }
    return `version ${body.version}, up ${body.uptimeSeconds} s, answered in ${response.ms} ms`;
  });

  await check('ready', async () => {
    const response = await site.get(`${API}/health/ready`);
    const body = jsonOf(response);
    must(
      response.status === 200 && body?.status === 'ready',
      `GET ${API}/health/ready answered ${response.status}: ${body === undefined ? 'no JSON' : `database ${body.checks?.database}, migrations ${body.checks?.migrations}`}`,
    );
    return `database ${body.checks.database}, migrations ${body.checks.migrations}`;
  });

  // --- Pages ------------------------------------------------------------------------------------
  let home;
  await check('home page', async () => {
    home = await site.get('/', { headers: { accept: 'text/html' } });
    must(home.status === 200, `GET / answered ${home.status}`);
    must(/text\/html/.test(home.headers['content-type'] ?? ''), 'GET / is not HTML');
    must(/<h1[\s>]/.test(home.body), 'the home page has no main heading');
    must(
      /<header[\s>]/.test(home.body) && /<footer[\s>]/.test(home.body),
      'the home page has no header or footer',
    );
    const title = /<title>([^<]*)<\/title>/.exec(home.body)?.[1] ?? '';
    return `200, ${home.body.length} characters, title "${title}"`;
  });

  await check('category page', async () => {
    must(home?.status === 200, 'not checked: the home page did not load');
    const link = /href="(\/c\/[a-z0-9-]+)"/.exec(home.body)?.[1];
    must(
      link !== undefined,
      'the home page links to no category: the reference data is missing (run the seed job)',
    );
    const page = await site.get(link, { headers: { accept: 'text/html' } });
    must(page.status === 200, `GET ${link} answered ${page.status}`);
    const heading = /<h1[^>]*>(.*?)<\/h1>/s
      .exec(page.body)?.[1]
      ?.replace(/<[^>]+>/g, '')
      .trim();
    must(heading !== undefined && heading !== '', `${link} has no main heading`);
    return `${link}: 200, heading "${heading}"`;
  });

  await check('built files', async () => {
    must(home?.status === 200, 'not checked: the home page did not load');
    const asset = /(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/.exec(home.body)?.[1];
    must(asset !== undefined, 'the home page names no script or style sheet under /assets');
    const file = await site.get(asset);
    must(file.status === 200, `GET ${asset} answered ${file.status}`);
    must(/immutable/.test(file.headers['cache-control'] ?? ''), `${asset} is not marked immutable`);
    return `${asset}: 200, cached for good`;
  });

  // --- Security headers ---------------------------------------------------------------------------
  await check('page headers', async () => {
    must(home?.status === 200, 'not checked: the home page did not load');
    const headers = home.headers;
    const policy = headers['content-security-policy'] ?? '';
    must(
      policy.includes("default-src 'self'"),
      "Content-Security-Policy is missing or lacks default-src 'self'",
    );
    must(
      /script-src[^;]*'nonce-[^']+'/.test(policy),
      'Content-Security-Policy has no nonce for scripts',
    );
    must(
      !/unsafe-inline|unsafe-eval/.test(policy),
      'Content-Security-Policy allows unsafe-inline or unsafe-eval',
    );
    must(headers['x-content-type-options'] === 'nosniff', 'X-Content-Type-Options is not nosniff');
    must(
      (headers['x-frame-options'] ?? '').toUpperCase() === 'DENY',
      'X-Frame-Options is not DENY',
    );
    must(headers['referrer-policy'] !== undefined, 'Referrer-Policy is missing');
    must(headers['x-powered-by'] === undefined, 'X-Powered-By is sent');
    must(headers['x-request-id'] !== undefined, 'X-Request-Id is missing');
    let transport = 'not https: Strict-Transport-Security not expected';
    if (site.secure) {
      const hsts = headers['strict-transport-security'] ?? '';
      const maxAge = Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? 0);
      must(
        maxAge >= 15_552_000,
        `Strict-Transport-Security is missing or shorter than 180 days ("${hsts}")`,
      );
      transport = `Strict-Transport-Security "${hsts}"`;
    }
    return `Content-Security-Policy with a nonce, nosniff, frame DENY, ${transport}`;
  });

  await check('API headers', async () => {
    const response = await site.get(`${API}/health`);
    const policy = response.headers['content-security-policy'] ?? '';
    must(
      policy.includes("default-src 'none'"),
      "the API's Content-Security-Policy lacks default-src 'none'",
    );
    must(
      response.headers['x-content-type-options'] === 'nosniff',
      'X-Content-Type-Options is not nosniff',
    );
    must(response.headers['cache-control'] === 'no-store', 'the health answer may be cached');
    return "default-src 'none', nosniff, no-store";
  });

  // --- Cookies --------------------------------------------------------------------------------------
  const cookieFlags = (cookie, wantedName) => {
    must(cookie !== undefined, `no ${wantedName} cookie was set`);
    must(cookie.attributes.get('httponly') === true, `${cookie.name} is not HttpOnly`);
    must(cookie.attributes.get('samesite') === 'Lax', `${cookie.name} is not SameSite=Lax`);
    must(cookie.attributes.get('path') === '/', `${cookie.name} is not for Path=/`);
    must(!cookie.attributes.has('domain'), `${cookie.name} names a Domain`);
    if (site.secure) must(cookie.attributes.get('secure') === true, `${cookie.name} is not Secure`);
    return `${cookie.name}: HttpOnly, SameSite=Lax, Path=/${site.secure ? ', Secure' : ''}`;
  };

  let csrfToken;
  await check('form token cookie', async () => {
    const response = await site.get(`${API}/auth/csrf`);
    csrfToken = jsonOf(response)?.csrfToken;
    must(
      response.status === 200 && typeof csrfToken === 'string',
      `GET ${API}/auth/csrf answered ${response.status}`,
    );
    const name = site.secure ? '__Host-csrf' : 'csrf';
    return cookieFlags(
      response.setCookies.find((cookie) => cookie.name === name),
      name,
    );
  });

  const email = process.env.SMOKE_EMAIL;
  const password = process.env.SMOKE_PASSWORD;
  if (email !== undefined && email !== '' && password !== undefined && password !== '') {
    await check('session cookie', async () => {
      must(csrfToken !== undefined, 'not checked: no form token');
      const headers = { origin: site.origin, 'x-csrf-token': csrfToken };
      const signedIn = await site.send('POST', `${API}/auth/session`, {
        headers,
        json: { email, password },
      });
      must(signedIn.status === 200, `signing in answered ${signedIn.status}`);
      const name = site.secure ? '__Host-session' : 'session';
      const flags = cookieFlags(
        signedIn.setCookies.find((cookie) => cookie.name === name),
        name,
      );
      // The token changes with the session; ask again before signing out.
      const again = jsonOf(await site.get(`${API}/auth/csrf`))?.csrfToken ?? csrfToken;
      const signedOut = await site.send('DELETE', `${API}/auth/session`, {
        headers: { origin: site.origin, 'x-csrf-token': again },
      });
      must(signedOut.status === 200, `signed in, but signing out answered ${signedOut.status}`);
      return `${flags}; signed in and out again`;
    });
  } else {
    results.push({
      name: 'session cookie',
      passed: true,
      skipped: true,
      detail:
        'not checked: SMOKE_EMAIL and SMOKE_PASSWORD are not set (the form token cookie is set by the same code)',
    });
  }

  // --- Search engines ---------------------------------------------------------------------------------
  await check('robots.txt', async () => {
    const response = await site.get('/robots.txt');
    must(response.status === 200, `GET /robots.txt answered ${response.status}`);
    const lines = response.body.split(/\r?\n/).map((line) => line.trim());
    const closed = lines.includes('Disallow: /');
    const tag = home?.headers['x-robots-tag'] ?? '';
    if (expectIndexing) {
      must(!closed, 'robots.txt turns every crawler away, and the site is meant to be open');
      must(
        lines.some((line) => line.startsWith('Sitemap: ')),
        'robots.txt names no sitemap',
      );
      must(!/noindex/.test(tag), 'pages are sent with X-Robots-Tag: noindex');
      return 'open to crawlers, with a sitemap';
    }
    must(closed && lines.includes('User-agent: *'), 'robots.txt does not turn every crawler away');
    must(
      /noindex/.test(tag) && /nofollow/.test(tag),
      'pages are not sent with X-Robots-Tag: noindex, nofollow',
    );
    return 'every crawler is turned away; pages carry X-Robots-Tag: noindex, nofollow';
  });

  // --- Errors -------------------------------------------------------------------------------------------
  await check('page not found', async () => {
    const path = `/no-such-page-${randomBytes(4).toString('hex')}`;
    const response = await site.get(path, { headers: { accept: 'text/html' } });
    must(response.status === 404, `GET ${path} answered ${response.status}, not 404`);
    must(
      /<h1[^>]*>[^<]*not found/i.test(response.body),
      'the 404 answer is not the designed "Page not found" page',
    );
    must(
      /<header[\s>]/.test(response.body) && /<footer[\s>]/.test(response.body),
      'the 404 page has lost its header or footer',
    );
    return '404 with the designed page, header and footer';
  });

  await check('API error shape', async () => {
    const response = await site.get(`${API}/no-such-route-${randomBytes(4).toString('hex')}`);
    const body = jsonOf(response);
    must(response.status === 404, `an unknown API route answered ${response.status}, not 404`);
    must(
      /application\/problem\+json/.test(response.headers['content-type'] ?? '') &&
        typeof body?.code === 'string',
      'an unknown API route did not answer with a problem document',
    );
    return `404 ${body.code} as application/problem+json`;
  });

  await check('API reference', async () => {
    const response = await site.get(`${API}/docs`);
    if (expectDocs) {
      must(
        response.status === 200,
        `GET ${API}/docs answered ${response.status}, and the reference is meant to be on`,
      );
      return 'on (200)';
    }
    must(
      response.status === 404,
      `GET ${API}/docs answered ${response.status}, and the reference is meant to be off`,
    );
    return 'off (404)';
  });

  // --- Report ---------------------------------------------------------------------------------------------
  const failed = results.filter((result) => !result.passed);
  if (values.json) {
    process.stdout.write(
      `${JSON.stringify({ base: site.origin, env: values.env, passed: failed.length === 0, results }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(`Smoke test of ${site.origin} (as ${values.env})\n`);
    for (const result of results) {
      const mark = result.skipped ? 'skip' : result.passed ? 'ok  ' : 'FAIL';
      process.stdout.write(`  ${mark}  ${result.name.padEnd(18)}  ${result.detail}\n`);
    }
    process.stdout.write(
      failed.length === 0
        ? `Passed: ${results.filter((result) => !result.skipped).length} checks.\n`
        : `FAILED: ${failed.length} of ${results.length} checks (${failed.map((result) => result.name).join(', ')}).\n`,
    );
  }
  return failed.length === 0 ? 0 : 1;
}

run(main);
