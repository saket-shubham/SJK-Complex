import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { problemDetailsSchema, type ProblemDetails } from '@app/contracts';
import { AppException } from '../src/platform/errors/app-exception.js';
import { Public, SkipCsrf } from '../src/platform/http/access.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

const lineSchema = z.object({
  sku: z.string().min(3),
  quantity: z.coerce.number().int().min(2),
});
const pageSchema = z.object({ page: z.coerce.number().int().min(1).default(1) });

const LEAKY_MESSAGE = 'connect failed for postgresql://app:s3cret@db.internal:5432/shop';

/**
 * Exists only in tests, to exercise behaviour every real controller inherits. It is open to
 * everyone and exempt from the form-token check, which have tests of their own
 * (access.int-spec.ts), so that these tests are about one thing each.
 */
@Public()
@SkipCsrf()
@Controller('probe')
class ProbeController {
  @Post('lines')
  addLine(@Body({ schema: lineSchema }) line: z.infer<typeof lineSchema>): unknown {
    return line;
  }

  @Get('items/:id')
  item(@Param('id', { schema: z.uuid() }) id: string): unknown {
    return { id };
  }

  @Get('pages')
  pages(@Query({ schema: pageSchema }) query: z.infer<typeof pageSchema>): unknown {
    return query;
  }

  @Get('unexpected')
  unexpected(): never {
    throw new Error(LEAKY_MESSAGE);
  }

  @Get('conflict')
  conflict(): never {
    throw new AppException('CONFLICT', {
      detail: 'The price changed while you were checking out. Review your cart.',
      headers: { 'Retry-After': '2' },
    });
  }
}

async function problemFrom(response: Response): Promise<ProblemDetails> {
  expect(response.headers.get('content-type')).toBe('application/problem+json; charset=utf-8');
  const problem = problemDetailsSchema.parse(await response.json());
  expect(problem.status).toBe(response.status);
  expect(problem.requestId).toBe(response.headers.get('x-request-id'));
  return problem;
}

describe('HTTP behaviour shared by every endpoint', () => {
  let testApp: TestApp;
  const ALLOWED_ORIGIN = 'http://localhost:5173';

  beforeAll(async () => {
    testApp = await createTestApp({
      controllers: [ProbeController],
      env: { CORS_ALLOWED_ORIGINS: ALLOWED_ORIGIN },
    });
  });
  afterAll(async () => {
    await testApp.close();
  });

  const call = (path: string, init?: RequestInit): Promise<Response> =>
    fetch(`${testApp.url}/api/v1${path}`, init);
  const postJson = (path: string, body: string): Promise<Response> =>
    call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });

  describe('error format', () => {
    it('an unknown route is a 404 problem that does not echo the path', async () => {
      const response = await call('/no-such-thing/<b>42</b>');
      const problem = await problemFrom(response);

      expect(response.status).toBe(404);
      expect(problem).toMatchObject({ type: 'about:blank', code: 'NOT_FOUND', title: 'Not found' });
      expect(JSON.stringify(problem)).not.toContain('no-such-thing');
    });

    it('an unexpected error is a generic 500 that reveals nothing internal', async () => {
      const response = await call('/probe/unexpected');
      const text = await response.clone().text();
      const problem = await problemFrom(response);

      expect(response.status).toBe(500);
      expect(problem.code).toBe('INTERNAL_ERROR');
      for (const internal of ['s3cret', 'db.internal', 'postgresql', 'ProbeController', ' at ']) {
        expect(text).not.toContain(internal);
      }
    });

    it('an application error keeps its code, wording and headers', async () => {
      const response = await call('/probe/conflict');
      const problem = await problemFrom(response);

      expect(response.status).toBe(409);
      expect(response.headers.get('retry-after')).toBe('2');
      expect(problem).toMatchObject({
        code: 'CONFLICT',
        detail: 'The price changed while you were checking out. Review your cart.',
      });
    });

    it('a body that is not valid JSON is a 400 problem', async () => {
      const response = await postJson('/probe/lines', '{"sku": "HNG-01", "quantity": ');
      expect(response.status).toBe(400);
      expect((await problemFrom(response)).code).toBe('MALFORMED_REQUEST');
    });

    it('a body over the size limit is a 413 problem', async () => {
      const response = await postJson(
        '/probe/lines',
        JSON.stringify({ sku: 'HNG-01', quantity: 2, note: 'x'.repeat(150_000) }),
      );
      expect(response.status).toBe(413);
      expect((await problemFrom(response)).code).toBe('PAYLOAD_TOO_LARGE');
    });
  });

  describe('request validation', () => {
    it('accepts a valid body and passes on the parsed value', async () => {
      const response = await postJson(
        '/probe/lines',
        JSON.stringify({ sku: 'HNG-01', quantity: '4' }),
      );

      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ sku: 'HNG-01', quantity: 4 });
    });

    it('rejects an invalid body with a 422 problem that lists each field', async () => {
      const response = await postJson('/probe/lines', JSON.stringify({ sku: 'x', quantity: 1 }));
      const problem = await problemFrom(response);

      expect(response.status).toBe(422);
      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(problem.errors?.map((error) => [error.path, error.code])).toEqual([
        ['sku', 'TOO_SMALL'],
        ['quantity', 'TOO_SMALL'],
      ]);
      expect(problem.errors?.every((error) => error.message !== '')).toBe(true);
    });

    it('names the path parameter that failed', async () => {
      const response = await call('/probe/items/not-a-uuid');
      const problem = await problemFrom(response);

      expect(response.status).toBe(422);
      expect(problem.errors?.map((error) => error.path)).toEqual(['id']);
    });

    it('validates and defaults query parameters', async () => {
      expect(await (await call('/probe/pages')).json()).toEqual({ page: 1 });
      expect(await (await call('/probe/pages?page=3')).json()).toEqual({ page: 3 });

      const invalid = await call('/probe/pages?page=0');
      expect(invalid.status).toBe(422);
      expect((await problemFrom(invalid)).errors?.[0]?.path).toBe('page');
    });
  });

  describe('request reference', () => {
    it('every response carries one, including errors', async () => {
      const ok = await call('/health');
      const notFound = await call('/nope');

      expect(ok.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
      expect(notFound.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
      expect(ok.headers.get('x-request-id')).not.toBe(notFound.headers.get('x-request-id'));
    });

    it('keeps a well-formed reference supplied by the caller and replaces a malformed one', async () => {
      const kept = await call('/health', { headers: { 'X-Request-Id': 'web-0193a5b0' } });
      const replaced = await call('/health', { headers: { 'X-Request-Id': 'not ok!' } });

      expect(kept.headers.get('x-request-id')).toBe('web-0193a5b0');
      expect(replaced.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  describe('security headers', () => {
    it('are set on successful and failed responses alike', async () => {
      for (const response of [await call('/health'), await call('/nope')]) {
        expect(response.headers.get('content-security-policy')).toBe(
          "default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'",
        );
        expect(response.headers.get('x-content-type-options')).toBe('nosniff');
        expect(response.headers.get('x-frame-options')).toBe('DENY');
        expect(response.headers.get('referrer-policy')).toBe('no-referrer');
        expect(response.headers.get('strict-transport-security')).toContain('max-age=');
        expect(response.headers.has('x-powered-by')).toBe(false);
      }
    });
  });

  describe('cross-origin requests', () => {
    it('allows a listed origin, with credentials', async () => {
      const response = await call('/health', { headers: { Origin: ALLOWED_ORIGIN } });

      expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED_ORIGIN);
      expect(response.headers.get('access-control-allow-credentials')).toBe('true');
      expect(response.headers.get('access-control-expose-headers')).toContain('X-Request-Id');
    });

    it('gives an unlisted origin no access', async () => {
      const response = await call('/health', { headers: { Origin: 'https://evil.example' } });
      expect(response.headers.has('access-control-allow-origin')).toBe(false);
    });

    it('answers a preflight for a listed origin with the permitted methods and headers', async () => {
      const response = await call('/probe/lines', {
        method: 'OPTIONS',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type,x-csrf-token',
        },
      });

      expect(response.status).toBe(204);
      expect(response.headers.get('access-control-allow-origin')).toBe(ALLOWED_ORIGIN);
      expect(response.headers.get('access-control-allow-methods')).toContain('POST');
      expect(response.headers.get('access-control-allow-headers')).toContain('X-CSRF-Token');
    });
  });
});

describe('rate limiting', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({
      controllers: [ProbeController],
      env: { RATE_LIMIT_MAX_REQUESTS: '3', RATE_LIMIT_WINDOW_SECONDS: '60' },
    });
  });
  afterAll(async () => {
    await testApp.close();
  });

  it('answers 429 with Retry-After once a client passes the limit', async () => {
    const statuses: number[] = [];
    let last: Response | undefined;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      last = await fetch(`${testApp.url}/api/v1/probe/pages`);
      statuses.push(last.status);
    }

    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(Number(last?.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(problemDetailsSchema.parse(await last?.json()).code).toBe('RATE_LIMITED');
  });

  it('never limits health probes', async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const response = await fetch(`${testApp.url}/api/v1/health`);
      expect(response.status).toBe(200);
    }
  });
});
