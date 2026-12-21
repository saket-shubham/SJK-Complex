import { Injectable, type ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import { AppException } from '../errors/app-exception.js';

/** Name of the stricter limit that `@AuthRateLimited()` routes are counted against. */
export const AUTH_THROTTLER = 'auth';

/**
 * The rate limiter. It differs from the library's own guard in one way: whichever limit was
 * passed, the answer carries a plain `Retry-After` header. The library names the header after
 * the limit (`Retry-After-auth`), which no client looks for.
 */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override throwThrottlingException(
    _context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const seconds = Math.max(1, Math.ceil(detail.timeToBlockExpire));
    throw new AppException('RATE_LIMITED', { headers: { 'Retry-After': String(seconds) } });
  }
}
