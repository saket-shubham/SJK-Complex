import type { Request, Response } from 'express';

// Reading and writing cookies without a parser package: the API has exactly two cookies.

/** The value of one cookie of the request, or undefined. */
export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      const value = part.slice(separator + 1).trim();
      return value === '' ? undefined : value;
    }
  }
  return undefined;
}

export interface CookieOptions {
  /** Seconds until the browser forgets it. Omitted: until the browser is closed. */
  maxAgeSeconds?: number;
  secure: boolean;
}

/**
 * Sets a cookie that page scripts cannot read (HttpOnly), that is not sent with requests
 * started by another site except plain navigation (SameSite=Lax), and that is valid for the
 * whole site. Values must be URL-safe text; ours are base64url.
 */
export function setCookie(
  response: Response,
  name: string,
  value: string,
  options: CookieOptions,
): void {
  const attributes = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (options.secure) attributes.push('Secure');
  if (options.maxAgeSeconds !== undefined) attributes.push(`Max-Age=${options.maxAgeSeconds}`);
  response.append('Set-Cookie', attributes.join('; '));
}

/** Tells the browser to forget a cookie. */
export function clearCookie(response: Response, name: string, options: { secure: boolean }): void {
  setCookie(response, name, '', { secure: options.secure, maxAgeSeconds: 0 });
}
