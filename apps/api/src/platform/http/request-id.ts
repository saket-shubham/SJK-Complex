import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { REQUEST_ID_HEADER } from '@app/contracts';

/**
 * A caller-supplied reference is accepted only in this shape, so it cannot inject line breaks
 * or other content into logs.
 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Gives every request a reference, returned in the `X-Request-Id` header and in error bodies,
 * and attached to every log line written while handling it. A well-formed reference from the
 * caller (for example the web server) is kept so one user action can be followed across both.
 */
export function requestIdMiddleware(
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
): void {
  const supplied = request.headers[REQUEST_ID_HEADER.toLowerCase()];
  const id =
    typeof supplied === 'string' && SAFE_REQUEST_ID.test(supplied) ? supplied : randomUUID();
  request.id = id;
  response.setHeader(REQUEST_ID_HEADER, id);
  next();
}

export function requestIdOf(request: IncomingMessage): string {
  return typeof request.id === 'string' ? request.id : 'unknown';
}
