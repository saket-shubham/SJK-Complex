import { Writable } from 'node:stream';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import {
  REDACT_CENSOR,
  REDACT_PATHS,
  pathOnly,
  serializeRequest,
  serializeResponse,
} from './redaction.js';

/** Logs one object with the production redaction settings and returns what was written. */
function logged(payload: Record<string, unknown>): { line: string; json: Record<string, unknown> } {
  let line = '';
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      line += chunk.toString();
      callback();
    },
  });
  pino({ redact: { paths: REDACT_PATHS, censor: REDACT_CENSOR } }, stream).info(payload, 'test');
  return { line, json: JSON.parse(line) as Record<string, unknown> };
}

describe('log redaction', () => {
  it('censors sensitive keys at the top level', () => {
    const { line, json } = logged({
      password: 'hunter2',
      token: 'tok_abc',
      email: 'a@example.com',
    });

    expect(json.password).toBe(REDACT_CENSOR);
    expect(json.token).toBe(REDACT_CENSOR);
    expect(json.email).toBe('a@example.com');
    expect(line).not.toContain('hunter2');
    expect(line).not.toContain('tok_abc');
  });

  it('censors sensitive keys one and two levels down', () => {
    const { line } = logged({
      user: { passwordHash: 'argon2-hash-value', profile: { mfaSecret: 'JBSWY3DPEHPK3PXP' } },
      request: { headers: { authorization: 'Bearer abc.def', cookie: 'sid=s3ss10n' } },
    });

    for (const secret of ['argon2-hash-value', 'JBSWY3DPEHPK3PXP', 'Bearer abc.def', 's3ss10n']) {
      expect(line).not.toContain(secret);
    }
  });

  it('censors keys that are not plain identifiers', () => {
    const { line } = logged({
      headers: { 'set-cookie': 'sid=abc123', 'x-csrf-token': 'csrf-xyz' },
    });

    expect(line).not.toContain('sid=abc123');
    expect(line).not.toContain('csrf-xyz');
  });

  it('censors payment card fields and connection strings', () => {
    const { line } = logged({
      payment: { cardNumber: '4111111111111111', cvv: '123' },
      config: { databaseUrl: 'postgresql://app:pw@host/db' },
    });

    expect(line).not.toContain('4111111111111111');
    expect(line).not.toContain('"123"');
    expect(line).not.toContain('app:pw@host');
  });
});

describe('request and response serializers', () => {
  it('logs the path without its query string', () => {
    expect(pathOnly('/api/v1/search?q=door+hinge&token=abc')).toBe('/api/v1/search');
    expect(pathOnly('/api/v1/health')).toBe('/api/v1/health');
    expect(pathOnly(undefined)).toBeUndefined();
  });

  it('writes only the allow-listed request fields', () => {
    const request = {
      id: 'req-12345678',
      method: 'POST',
      url: '/api/v1/auth/session?next=/account',
      headers: { cookie: 'sid=abc', authorization: 'Bearer x' },
      remoteAddress: '203.0.113.9',
      body: { password: 'hunter2' },
    };

    expect(serializeRequest(request)).toEqual({
      id: 'req-12345678',
      method: 'POST',
      path: '/api/v1/auth/session',
    });
  });

  it('writes only the status of a response', () => {
    const response = { statusCode: 201, headers: { 'set-cookie': 'sid=abc' } };
    expect(serializeResponse(response)).toEqual({ statusCode: 201 });
  });
});
