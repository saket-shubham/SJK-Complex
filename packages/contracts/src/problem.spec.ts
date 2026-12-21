import { describe, expect, it } from 'vitest';
import {
  PROBLEM_DEFINITIONS,
  generalCodeForStatus,
  isKnownErrorCode,
  problemDetailsSchema,
  type ProblemDetails,
} from './problem.js';

describe('problem definitions', () => {
  it('uses only client and server error statuses', () => {
    for (const [code, definition] of Object.entries(PROBLEM_DEFINITIONS)) {
      expect(definition.status, code).toBeGreaterThanOrEqual(400);
      expect(definition.status, code).toBeLessThan(600);
      expect(definition.title, code).not.toBe('');
      expect(definition.detail, code).not.toBe('');
    }
  });

  it('maps a bare status to its general code, never to a more specific one', () => {
    // Several codes share 401 and 403. Adding one must not change what a plain 401 or 403
    // from the framework means to a client.
    expect(generalCodeForStatus(400)).toBe('MALFORMED_REQUEST');
    expect(generalCodeForStatus(401)).toBe('UNAUTHENTICATED');
    expect(generalCodeForStatus(403)).toBe('FORBIDDEN');
    expect(generalCodeForStatus(404)).toBe('NOT_FOUND');
    expect(generalCodeForStatus(405)).toBe('METHOD_NOT_ALLOWED');
    expect(generalCodeForStatus(409)).toBe('CONFLICT');
    expect(generalCodeForStatus(413)).toBe('PAYLOAD_TOO_LARGE');
    expect(generalCodeForStatus(415)).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(generalCodeForStatus(422)).toBe('VALIDATION_FAILED');
    expect(generalCodeForStatus(429)).toBe('RATE_LIMITED');
    expect(generalCodeForStatus(500)).toBe('INTERNAL_ERROR');
    expect(generalCodeForStatus(503)).toBe('SERVICE_UNAVAILABLE');
    expect(generalCodeForStatus(418)).toBeUndefined();
  });

  it('answers a wrong password, an unknown address and a locked account with one code', () => {
    // There is deliberately no ACCOUNT_LOCKED or UNKNOWN_EMAIL: either would tell a caller
    // which addresses have accounts.
    const codes = Object.keys(PROBLEM_DEFINITIONS);
    expect(codes).toContain('INVALID_CREDENTIALS');
    expect(codes.filter((code) => /LOCKED|UNKNOWN|NO_SUCH_USER|EMAIL_TAKEN/.test(code))).toEqual(
      [],
    );
  });

  it('recognises known codes only', () => {
    expect(isKnownErrorCode('NOT_FOUND')).toBe(true);
    expect(isKnownErrorCode('SOMETHING_NEWER')).toBe(false);
    expect(isKnownErrorCode('toString')).toBe(false);
  });
});

describe('problemDetailsSchema', () => {
  const valid: ProblemDetails = {
    type: 'about:blank',
    title: 'Validation failed',
    status: 422,
    code: 'VALIDATION_FAILED',
    detail: 'One or more fields are invalid.',
    requestId: '0193a5b0-0000-7000-8000-000000000000',
    errors: [{ path: 'quantity', code: 'TOO_SMALL', message: 'Minimum quantity is 2 packs.' }],
  };

  it('accepts a complete problem document', () => {
    expect(problemDetailsSchema.parse(valid)).toEqual(valid);
  });

  it('accepts a code that this client version does not know', () => {
    expect(problemDetailsSchema.safeParse({ ...valid, code: 'ADDED_LATER' }).success).toBe(true);
  });

  it('rejects a body without a request reference', () => {
    const { requestId: _requestId, ...withoutRequestId } = valid;
    expect(problemDetailsSchema.safeParse(withoutRequestId).success).toBe(false);
  });

  it('rejects a success status', () => {
    expect(problemDetailsSchema.safeParse({ ...valid, status: 200 }).success).toBe(false);
  });
});
