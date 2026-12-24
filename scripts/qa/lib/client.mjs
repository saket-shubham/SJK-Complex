// What the security probe needs to talk to the site the way a browser, a second browser and
// a payment provider would: plain HTTP with a cookie jar, the mail catcher, an authenticator
// app's arithmetic and the simulator's signature. No dependency; `node:` modules only.
import { createHmac, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { crc32, deflateSync } from 'node:zlib';

export const API_PREFIX = '/api/v1';

/**
 * One request, sent exactly as given: the path is not normalised (so `..%2f` arrives as
 * typed) and no header is added. Answers with the status, the headers and the body.
 */
export function send(base, { method = 'GET', path, headers = {}, body, timeoutMs = 30_000 }) {
  const url = new URL(base);
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const request = client.request(
      {
        host: url.hostname,
        port: url.port,
        method,
        path,
        headers: {
          ...headers,
          ...(body === undefined ? {} : { 'content-length': Buffer.byteLength(body) }),
        },
        agent: false,
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          const raw = Buffer.concat(chunks);
          const text = raw.toString('utf8');
          let json;
          try {
            json = text === '' ? undefined : JSON.parse(text);
          } catch {
            json = undefined;
          }
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            raw,
            text,
            json,
            ms: performance.now() - started,
          });
        });
        response.on('error', reject);
      },
    );
    request.setTimeout(timeoutMs, () => request.destroy(new Error(`No answer in ${timeoutMs} ms`)));
    // A server may answer (413) and close before the whole body was written.
    request.on('error', (error) => {
      if (error.code === 'EPIPE' || error.code === 'ECONNRESET') {
        resolve({ status: 0, headers: {}, raw: Buffer.alloc(0), text: '', json: undefined, ms: 0 });
      } else reject(error);
    });
    if (body !== undefined) request.write(body);
    request.end();
  });
}

let addressCounter = 0;
/**
 * A caller address of its own for each browser. The API believes one forwarding hop (the web
 * server, which replaces the header); a probe that talks to the API directly therefore names
 * its own address, and so keeps each persona inside the limits a real visitor has.
 */
export function nextAddress() {
  addressCounter += 1;
  return `10.88.${Math.floor(addressCounter / 250) % 250}.${(addressCounter % 250) + 1}`;
}

/** Cookie values and form tokens any browser held: none of them may appear in a log. */
export const secretsSeen = new Set();

/** Every JSON answer any browser received, for the check of what answers contain. */
export const answersSeen = [];

/**
 * A browser: a cookie jar, an address, and the form token the site asks for on every change.
 * `call` talks to the API directly; `page` asks the web server.
 */
export class Browser {
  constructor(env, label) {
    this.env = env;
    this.label = label;
    this.cookies = new Map();
    /** The last `Set-Cookie` line seen for each cookie name, for the check of its flags. */
    this.cookieLines = new Map();
    this.address = nextAddress();
    this.sent = 0;
    this.token = undefined;
  }

  cookieHeader() {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  /** The value of the cookie whose name ends in `suffix` (`session`, `__Host-session`). */
  cookie(suffix) {
    for (const [name, value] of this.cookies) if (name.endsWith(suffix)) return { name, value };
    return undefined;
  }

  keep(response) {
    for (const line of response.headers['set-cookie'] ?? []) {
      const [pair, ...attributes] = line.split(';').map((part) => part.trim());
      const at = pair.indexOf('=');
      const name = pair.slice(0, at);
      const value = pair.slice(at + 1);
      const gone =
        value === '' ||
        attributes.some((attribute) => /^max-age=0$/i.test(attribute)) ||
        attributes.some(
          (attribute) =>
            /^expires=/i.test(attribute) && Date.parse(attribute.slice(8)) < Date.now(),
        );
      if (gone) this.cookies.delete(name);
      else this.cookies.set(name, value);
      if (value.length >= 16) secretsSeen.add(value);
      this.cookieLines.set(name, line);
      // The form token is bound to the browser's id and to the session.
      this.token = undefined;
    }
  }

  async formToken() {
    if (this.token === undefined) {
      const answer = await this.call('GET', '/auth/csrf');
      this.token = answer.json?.csrfToken;
      if (typeof this.token === 'string') secretsSeen.add(this.token);
    }
    return this.token;
  }

  /**
   * A request to the API. `token`: true sends the form token on a changing request (fetching
   * one when needed), false sends none, a string is sent as it is. `origin`: undefined sends
   * the site's own, null sends no Origin header.
   */
  async call(method, path, options = {}) {
    const { body, token = true, origin, headers = {}, rawPath = false, rawBody } = options;
    this.sent += 1;
    // Stay inside the general limit however long a walk is.
    if (this.sent % 120 === 0) this.address = nextAddress();
    const changes = !['GET', 'HEAD', 'OPTIONS'].includes(method);
    const out = { 'x-forwarded-for': this.address, accept: 'application/json' };
    if (origin !== null) out.origin = origin ?? this.env.publicOrigin;
    if (changes && token !== false) {
      out['x-csrf-token'] = token === true ? await this.formToken() : token;
    }
    // After the token: fetching one gives a new browser its id cookie, which must travel too.
    if (this.cookies.size > 0) out.cookie = this.cookieHeader();
    let payload = rawBody;
    if (body !== undefined && changes) {
      payload = JSON.stringify(body);
      out['content-type'] = 'application/json';
    }
    const response = await send(this.env.api, {
      method,
      path: rawPath ? path : `${API_PREFIX}${path}`,
      headers: { ...out, ...headers },
      body: payload,
    });
    this.keep(response);
    if (response.json !== undefined) {
      answersSeen.push({
        who: this.label,
        method,
        path,
        status: response.status,
        json: response.json,
      });
    }
    return response;
  }

  /** A page (or any other address) of the web server, with this browser's cookies. */
  async page(path, { headers = {}, method = 'GET' } = {}) {
    const out = { accept: 'text/html', ...headers };
    // Served as HTTPS, the site stands behind a proxy that ends TLS; the probe plays it.
    if (this.env.publicOrigin.startsWith('https:')) {
      out['x-forwarded-proto'] ??= 'https';
      out['x-forwarded-host'] ??= new URL(this.env.publicOrigin).host;
    }
    if (this.cookies.size > 0) out.cookie = this.cookieHeader();
    const response = await send(this.env.web, { method, path, headers: out });
    this.keep(response);
    return response;
  }

  async signIn(email, password) {
    return this.call('POST', '/auth/session', { body: { email, password } });
  }
}

// --- Mail ----------------------------------------------------------------------------------

/** The newest message to `address` that carries a link to `page`, or undefined. */
async function findMailLink(mailBase, address, page) {
  const query = encodeURIComponent(`to:"${address}"`);
  const list = await send(mailBase, { path: `/api/v1/search?query=${query}` });
  for (const message of list.json?.messages ?? []) {
    const full = await send(mailBase, { path: `/api/v1/message/${message.ID}` });
    const text = `${full.json?.Text ?? ''}\n${full.json?.HTML ?? ''}`;
    const match = new RegExp(`/${page}\\?token=([\\w-]+)`).exec(text);
    if (match !== null) return { token: match[1], text: full.json?.Text ?? '', id: message.ID };
  }
  return undefined;
}

/**
 * Waits for a link to `page` (`verify-email`, `reset-password`) mailed to `address`.
 * `not` is a token already used, to wait for a newer message.
 */
export async function mailedLink(mailBase, address, page, { not, seconds = 30 } = {}) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const found = await findMailLink(mailBase, address, page);
    if (found !== undefined && found.token !== not) return found;
    if (Date.now() > deadline) {
      throw new Error(
        `No ${page} mail for ${address} within ${seconds} s (is the worker running?)`,
      );
    }
    await sleep(400);
  }
}

// --- An authenticator app (RFC 6238: HMAC-SHA-1, six digits, thirty seconds) -----------------

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(text) {
  let bits = '';
  for (const letter of text.replace(/=+$/, '').toUpperCase()) {
    const value = BASE32.indexOf(letter);
    if (value === -1) throw new Error('Not a base32 value');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let at = 0; at + 8 <= bits.length; at += 8)
    bytes.push(Number.parseInt(bits.slice(at, at + 8), 2));
  return Buffer.from(bytes);
}

/** The code an authenticator shows for `secret`, `stepsAhead` thirty-second steps from now. */
export function totp(secret, stepsAhead = 0) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepsAhead));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

// --- The payment simulator's signature ------------------------------------------------------

/** The key the store shares with its simulator, derived from the application secret. */
export function simulatorKey(appSecret) {
  return Buffer.from(
    hkdfSync('sha256', appSecret, 'hardware-commerce', 'key/payment-simulator-webhook/v1', 32),
  );
}

export function signWebhook(key, body, atSeconds) {
  const mac = createHmac('sha256', key).update(`${atSeconds}.${body}`).digest('hex');
  return `t=${atSeconds},v1=${mac}`;
}

// --- Files ----------------------------------------------------------------------------------

function pngChunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(typed) >>> 0);
  return Buffer.concat([head, typed, tail]);
}

/** A real PNG of one colour. `declared` writes another size into its header only. */
export function png(width = 2, height = 2, declared = undefined) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(declared?.width ?? width, 0);
  header.writeUInt32BE(declared?.height ?? height, 4);
  header.set([8, 6, 0, 0, 0], 8); // eight bits a channel, RGBA
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 4, 0x80)]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The cells of a CSV text (RFC 4180), row by row. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let at = 0; at < text.length; at += 1) {
    const letter = text[at];
    if (quoted) {
      if (letter === '"' && text[at + 1] === '"') {
        cell += '"';
        at += 1;
      } else if (letter === '"') quoted = false;
      else cell += letter;
    } else if (letter === '"') quoted = true;
    else if (letter === ',') {
      row.push(cell);
      cell = '';
    } else if (letter === '\n' || (letter === '\r' && text[at + 1] === '\n')) {
      if (letter === '\r') at += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += letter;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// --- Small things -----------------------------------------------------------------------------

export function sleep(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

export function randomWord(bytes = 6) {
  return randomBytes(bytes).toString('hex');
}

export { randomUUID };
