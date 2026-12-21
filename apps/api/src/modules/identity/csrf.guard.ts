import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppException } from '../../platform/errors/app-exception.js';
import { SKIP_CSRF_KEY, requestAuthOf } from '../../platform/http/access.js';
import { CSRF_HEADER, CsrfService } from './csrf.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Refuses a request that changes something unless it proves it came from one of this site's
 * own pages. Two independent checks, both of which must pass:
 *
 *   1. Where the browser says the request came from (`Origin`, or `Sec-Fetch-Site` when there
 *      is no `Origin`) must be this site.
 *   2. The `X-CSRF-Token` header must hold a token issued to this browser and this session.
 *
 * It applies to routes that need no sign-in too: without it, another site could sign a
 * visitor in to an account of its own choosing.
 *
 * Runs after the access guard, so a request with an ended session is told to sign in again,
 * not that its form is out of date.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly csrf: CsrfService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    const skipped = this.reflector.getAllAndOverride<boolean | undefined>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipped === true) return true;

    const origin = request.headers.origin;
    if (typeof origin === 'string') {
      if (!this.csrf.allowedOrigins.has(origin)) throw new AppException('CSRF_FAILED');
    } else if (request.headers['sec-fetch-site'] === 'cross-site') {
      throw new AppException('CSRF_FAILED');
    }

    const token = request.headers[CSRF_HEADER];
    const browserId = this.csrf.browserId(request);
    const sessionId = requestAuthOf(request).principal?.sessionId;
    if (
      typeof token !== 'string' ||
      browserId === undefined ||
      !this.csrf.verify(token, browserId, sessionId)
    ) {
      throw new AppException('CSRF_FAILED');
    }
    return true;
  }
}
