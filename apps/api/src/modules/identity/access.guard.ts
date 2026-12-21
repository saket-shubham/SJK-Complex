import { Injectable, Logger, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { StaffRole } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { AppException } from '../../platform/errors/app-exception.js';
import {
  ACCESS_RULE_KEY,
  hasAnyRole,
  setRequestAuth,
  type AccessRule,
  type Principal,
  type RequestAuth,
} from '../../platform/http/access.js';
import { SessionService } from './session.service.js';

/**
 * Decides, for every request, who is calling and whether the route is open to them.
 *
 * It is the only place where that is decided. Controllers declare a rule
 * (`@Public()`, `@RequireUser()`, `@RequireStaff(...)`) and never check roles themselves; a
 * route with no rule is refused to everyone.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  private readonly logger = new Logger(AccessGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const auth = await this.authenticate(request);
    setRequestAuth(request, auth);
    // A cookie for a session that has ended is of no further use to the browser.
    if (auth.session === 'ended') this.sessions.removeCookie(response);

    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (rule === undefined) {
      this.logger.error(
        { controller: context.getClass().name, handler: context.getHandler().name },
        'Route has no access rule and was refused. Add @Public(), @RequireUser() or @RequireStaff().',
      );
      throw new AppException('FORBIDDEN');
    }
    if (rule.kind === 'public') return true;

    const { principal } = auth;
    if (principal === undefined) {
      throw new AppException(auth.session === 'ended' ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED');
    }
    if (rule.kind === 'user') {
      if (principal.mfaPending && !rule.allowMfaPending) throw new AppException('MFA_REQUIRED');
      return true;
    }

    this.authoriseStaff(principal, rule.roles);
    return true;
  }

  private async authenticate(request: Request): Promise<RequestAuth> {
    const token = this.sessions.readToken(request);
    if (token === undefined) return { principal: undefined, session: 'none' };
    const resolved = await this.sessions.resolve(token);
    return resolved.state === 'active'
      ? { principal: resolved.principal, session: 'active' }
      : { principal: undefined, session: resolved.state };
  }

  private authoriseStaff(principal: Principal, roles: readonly StaffRole[]): void {
    if (principal.mfaPending) throw new AppException('MFA_REQUIRED');
    // Someone who is not staff is told only that they may not: not which roles would do.
    if (!principal.isStaff) throw new AppException('FORBIDDEN');

    if (this.config.auth.staffMfaRequired) {
      if (!principal.mfaEnabled) throw new AppException('MFA_ENROLMENT_REQUIRED');
      if (!principal.mfaVerified) throw new AppException('MFA_REQUIRED');
    }
    if (!hasAnyRole(principal, roles)) throw new AppException('FORBIDDEN');
  }
}
