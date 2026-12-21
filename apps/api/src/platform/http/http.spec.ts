import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppException } from '../errors/app-exception.js';
import { requestIdMiddleware, requestIdOf } from './request-id.js';
import { createValidationPipe, toFieldError } from './validation.js';

function run(headers: Record<string, string | string[]>): { id: unknown; header: unknown } {
  const request = { headers } as unknown as IncomingMessage;
  const setHeader = vi.fn();
  const next = vi.fn();
  requestIdMiddleware(request, { setHeader } as unknown as ServerResponse, next);

  expect(next).toHaveBeenCalledOnce();
  expect(setHeader).toHaveBeenCalledWith('X-Request-Id', request.id);
  return { id: request.id, header: setHeader.mock.calls[0]?.[1] };
}

describe('requestIdMiddleware', () => {
  it('generates a UUID when the caller sends none', () => {
    expect(run({}).id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('keeps a well-formed reference from the caller', () => {
    expect(run({ 'x-request-id': 'web-0193a5b0.77' }).id).toBe('web-0193a5b0.77');
  });

  it.each([
    ['too short', 'abc'],
    ['too long', 'a'.repeat(65)],
    ['contains a space', 'request 12345'],
    ['contains a line break', 'request-1234\nlevel=error'],
    ['contains markup', '<script>alert(1)</script>'],
  ])('replaces a reference that %s', (_reason, supplied) => {
    const { id } = run({ 'x-request-id': supplied });
    expect(id).not.toBe(supplied);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('ignores a repeated header', () => {
    expect(run({ 'x-request-id': ['first-12345', 'second-12345'] }).id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reports "unknown" for a request that never passed the middleware', () => {
    expect(requestIdOf({ headers: {} } as unknown as IncomingMessage)).toBe('unknown');
  });
});

describe('toFieldError', () => {
  it('joins nested paths, including array positions and path-segment objects', () => {
    expect(
      toFieldError({
        message: 'Required',
        path: ['items', 2, { key: 'quantity' }],
        code: 'invalid_type',
      }),
    ).toEqual({ path: 'items.2.quantity', code: 'INVALID_TYPE', message: 'Required' });
  });

  it('uses an empty path for a problem with the whole payload', () => {
    expect(toFieldError({ message: 'Expected an object' })).toEqual({
      path: '',
      code: 'INVALID',
      message: 'Expected an object',
    });
  });
});

describe('validation pipe', () => {
  const schema = z.object({
    sku: z.string().min(3),
    quantity: z.coerce.number().int().min(2),
  });
  const metadata = { type: 'body', schema } as const;

  it('returns the parsed value, with coercions applied', async () => {
    const value = await createValidationPipe().transform(
      { sku: 'HNG-01', quantity: '4' },
      metadata,
    );
    expect(value).toEqual({ sku: 'HNG-01', quantity: 4 });
  });

  it('throws a 422 problem listing every invalid field', async () => {
    const attempt = createValidationPipe().transform({ sku: 'x', quantity: 1 }, metadata);

    await expect(attempt).rejects.toBeInstanceOf(AppException);
    const error = (await attempt.catch((caught: unknown) => caught)) as AppException;
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.status).toBe(422);
    expect(error.errors?.map((fieldError) => [fieldError.path, fieldError.code])).toEqual([
      ['sku', 'TOO_SMALL'],
      ['quantity', 'TOO_SMALL'],
    ]);
  });

  it('leaves a parameter without a schema untouched', async () => {
    const value = await createValidationPipe().transform({ anything: true }, { type: 'body' });
    expect(value).toEqual({ anything: true });
  });
});
