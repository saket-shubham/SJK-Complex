import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CSRF_COOKIE_NAMES, CSRF_HEADER as CSRF_HEADER_NAME } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { readCookie, setCookie } from '../../platform/http/cookies.js';
import { AppKeys } from '../../platform/security/app-keys.js';
import { hmacBase64Url, randomToken, safeEqual } from '../../platform/security/tokens.js';

/** The request header that carries the form token, as Node lists it: in lower case. */
export const CSRF_HEADER = CSRF_HEADER_NAME.toLowerCase();

const BROWSER_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/**
 * Protection against forged requests (docs/adr/0016-authentication-as-built.md).
 *
 * A request that changes something must carry a token that only one of this site's own pages
 * could have been given. The token is an HMAC, made with a key only the API holds, over
 *
 *   - a random number, different for every token,
 *   - the id in the browser's `csrf` cookie, which another site can neither read nor set, and
 *   - the id of the session, or nothing when nobody is signed in.
 *
 * So a token taken from one browser is useless in another, and a token from before sign-in is
 * useless after it. Nothing is stored on the server.
 */
@Injectable()
export class CsrfService {
  constructor(
    private readonly config: AppConfig,
    private readonly keys: AppKeys,
  ) {}

  get cookieName(): string {
    return this.config.auth.secureCookies ? CSRF_COOKIE_NAMES.https : CSRF_COOKIE_NAMES.http;
  }

  /** The id in the browser's `csrf` cookie, if it has a well-formed one. */
  browserId(request: Request): string | undefined {
    const value = readCookie(request, this.cookieName);
    return value !== undefined && BROWSER_ID_PATTERN.test(value) ? value : undefined;
  }

  /** Returns the browser's id, giving the browser one first when it has none. */
  ensureBrowserId(request: Request, response: Response): string {
    const existing = this.browserId(request);
    if (existing !== undefined) return existing;
    const created = randomToken(16);
    // No Max-Age: it lasts until the browser is closed, and is simply issued again.
    setCookie(response, this.cookieName, created, { secure: this.config.auth.secureCookies });
    return created;
  }

  private sign(nonce: string, browserId: string, sessionId: string): string {
    return hmacBase64Url(this.keys.csrf, `${nonce}.${browserId}.${sessionId}`);
  }

  /** A token for this browser and, when someone is signed in, this session. */
  issue(browserId: string, sessionId: string | undefined): string {
    const nonce = randomToken(16);
    return `${nonce}.${this.sign(nonce, browserId, sessionId ?? '')}`;
  }

  verify(token: string, browserId: string, sessionId: string | undefined): boolean {
    const [nonce, signature, ...rest] = token.split('.');
    if (nonce === undefined || signature === undefined || rest.length > 0) return false;
    if (nonce.length !== 22) return false;
    return safeEqual(signature, this.sign(nonce, browserId, sessionId ?? ''));
  }

  /** The sites whose pages may send a request that changes something. */
  get allowedOrigins(): ReadonlySet<string> {
    return new Set([this.config.http.publicOrigin, ...this.config.http.corsAllowedOrigins]);
  }
}
