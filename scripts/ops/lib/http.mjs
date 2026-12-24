// A small HTTP client for the smoke test and the health check, on Node's own modules.
//
// It follows no redirect, keeps the cookies a site sets (so that a form token and its cookie
// can be sent back), and checks certificates properly: a site with a certificate from an
// authority of its own, like the local stack's proxy, is reached by naming that authority
// (`caPem`), never by switching the check off.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { Refusal, checkedContainerName } from './cli.mjs';

/** Where Caddy keeps the root certificate of its own authority. */
const CADDY_ROOT = '/data/caddy/pki/authorities/local/root.crt';

/**
 * The extra certificate authority named on the command line, as PEM text, or undefined.
 * `--ca-file` is a PEM file; `--ca-from-container` reads the proxy's own root certificate
 * (public, not a secret) out of the Caddy container of the local stack.
 */
export function extraAuthority({ caFile, caFromContainer }) {
  if (caFile !== undefined && caFromContainer !== undefined) {
    throw new Refusal('Give --ca-file or --ca-from-container, not both.');
  }
  if (caFile !== undefined) {
    try {
      return readFileSync(caFile, 'utf8');
    } catch {
      throw new Refusal(`The certificate file cannot be read: ${caFile}`);
    }
  }
  if (caFromContainer !== undefined) {
    const container = checkedContainerName(caFromContainer, '--ca-from-container');
    const result = spawnSync('docker', ['exec', container, 'cat', CADDY_ROOT], {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (result.status !== 0 || !result.stdout.includes('BEGIN CERTIFICATE')) {
      throw new Refusal(
        `Could not read the proxy's root certificate from the container "${container}". Is the stack up?`,
      );
    }
    return result.stdout;
  }
  return undefined;
}

/** Splits a Set-Cookie header into its name, value and attributes (names in lower case). */
export function parseSetCookie(header) {
  const [pair, ...rest] = header.split(';').map((part) => part.trim());
  const at = pair.indexOf('=');
  const attributes = new Map();
  for (const part of rest) {
    const separator = part.indexOf('=');
    attributes.set(
      (separator === -1 ? part : part.slice(0, separator)).toLowerCase(),
      separator === -1 ? true : part.slice(separator + 1),
    );
  }
  return { name: pair.slice(0, at), value: pair.slice(at + 1), attributes };
}

/**
 * @param {{ base: string, caPem?: string, timeoutMs?: number }} options
 */
export function httpClient({ base, caPem, timeoutMs = 10_000 }) {
  let origin;
  try {
    origin = new URL(base);
  } catch {
    throw new Refusal(`Not an address: ${base}`);
  }
  if (
    (origin.protocol !== 'http:' && origin.protocol !== 'https:') ||
    origin.origin !== base.replace(/\/$/, '')
  ) {
    throw new Refusal('--base takes an origin such as https://localhost:8443 (no path).');
  }
  const secure = origin.protocol === 'https:';
  const cookies = new Map();

  /**
   * Sends one request. Never throws for a status; throws a Refusal when the site cannot be
   * reached at all (refused, timed out, certificate not trusted), saying which.
   */
  function request(method, path, { headers = {}, body, json } = {}) {
    const payload = json === undefined ? body : JSON.stringify(json);
    const started = performance.now();
    return new Promise((resolve, reject) => {
      const sent = (secure ? https : http).request(
        {
          protocol: origin.protocol,
          hostname: origin.hostname,
          port: origin.port === '' ? (secure ? 443 : 80) : Number(origin.port),
          path,
          method,
          headers: {
            accept: '*/*',
            'user-agent': 'ops-check',
            ...(cookies.size > 0
              ? { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; ') }
              : {}),
            ...(json === undefined ? {} : { 'content-type': 'application/json' }),
            ...(payload === undefined ? {} : { 'content-length': Buffer.byteLength(payload) }),
            ...headers,
          },
          agent: false,
          timeout: timeoutMs,
          ...(secure && caPem !== undefined ? { ca: [...tls.rootCertificates, caPem] } : {}),
        },
        (response) => {
          const chunks = [];
          let certificate;
          if (secure) {
            const peer = response.socket.getPeerCertificate();
            if (peer?.valid_to !== undefined) {
              const expires = new Date(peer.valid_to);
              certificate = {
                expiresAt: expires.toISOString(),
                daysLeft: Math.floor((expires.getTime() - Date.now()) / 86_400_000),
                subject: peer.subject?.CN ?? peer.subjectaltname ?? '',
                issuer: peer.issuer?.CN ?? peer.issuer?.O ?? '',
              };
            }
          }
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('error', reject);
          response.on('end', () => {
            const setCookies = (response.headers['set-cookie'] ?? []).map(parseSetCookie);
            for (const cookie of setCookies) {
              if (cookie.value === '' || cookie.attributes.get('max-age') === '0')
                cookies.delete(cookie.name);
              else cookies.set(cookie.name, cookie.value);
            }
            resolve({
              status: response.statusCode ?? 0,
              headers: response.headers,
              setCookies,
              body: Buffer.concat(chunks).toString('utf8'),
              ms: Math.round(performance.now() - started),
              certificate,
            });
          });
        },
      );
      sent.on('timeout', () => {
        sent.destroy(
          new Refusal(`no answer within ${timeoutMs / 1000} s from ${origin.origin}${path}`),
        );
      });
      sent.on('error', (error) => {
        if (error instanceof Refusal) {
          reject(error);
          return;
        }
        const reason =
          error.code === 'ECONNREFUSED'
            ? 'the connection was refused (nothing is listening there)'
            : error.code === 'ENOTFOUND'
              ? 'the host name was not found'
              : error.code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
                  error.code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
                  error.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
                  error.code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'
                ? 'its certificate is not from an authority this machine trusts (for the local stack, add --ca-from-container hardware-prodlike-proxy-1)'
                : error.code === 'CERT_HAS_EXPIRED'
                  ? 'its certificate has expired'
                  : error.code === 'ERR_TLS_CERT_ALTNAME_INVALID'
                    ? 'its certificate is for another host name'
                    : (error.code ?? error.message);
        reject(new Refusal(`${origin.origin} could not be reached: ${reason}`));
      });
      sent.end(payload);
    });
  }

  return {
    origin: origin.origin,
    secure,
    cookies,
    get: (path, options) => request('GET', path, options),
    send: (method, path, options) => request(method, path, options),
  };
}

/** Parses a JSON body, or returns undefined when it is not JSON. */
export function jsonOf(response) {
  try {
    return JSON.parse(response.body);
  } catch {
    return undefined;
  }
}
