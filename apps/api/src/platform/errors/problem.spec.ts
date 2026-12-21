import {
  BadRequestException,
  HttpException,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { problemDetailsSchema } from '@app/contracts';
import { AppException } from './app-exception.js';
import { toProblem, toProblemDetails } from './problem.js';

describe('toProblem', () => {
  it('keeps the code, wording, field errors and headers of an AppException', () => {
    const problem = toProblem(
      new AppException('VALIDATION_FAILED', {
        detail: 'Check the highlighted fields.',
        errors: [{ path: 'quantity', code: 'TOO_SMALL', message: 'Minimum quantity is 2 packs.' }],
        headers: { 'Retry-After': '5' },
      }),
    );

    expect(problem).toEqual({
      code: 'VALIDATION_FAILED',
      status: 422,
      title: 'Validation failed',
      detail: 'Check the highlighted fields.',
      errors: [{ path: 'quantity', code: 'TOO_SMALL', message: 'Minimum quantity is 2 packs.' }],
      headers: { 'Retry-After': '5' },
    });
  });

  it('maps framework exceptions by status and drops their wording', () => {
    const notFound = toProblem(new NotFoundException('Cannot GET /api/v1/users/42'));
    expect(notFound.code).toBe('NOT_FOUND');
    expect(notFound.detail).not.toContain('/users/42');

    expect(toProblem(new BadRequestException('Unexpected token } in JSON')).code).toBe(
      'MALFORMED_REQUEST',
    );
    expect(toProblem(new HttpException('Too Many Requests', 429)).code).toBe('RATE_LIMITED');
  });

  it('maps a bare 401 or 403 to the general code, not to a sign-in failure that shares the status', () => {
    expect(toProblem(new HttpException('Unauthorized', 401)).code).toBe('UNAUTHENTICATED');
    expect(toProblem(new HttpException('Forbidden', 403)).code).toBe('FORBIDDEN');
    expect(toProblem(new AppException('INVALID_CREDENTIALS'))).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      status: 401,
    });
    expect(toProblem(new AppException('CSRF_FAILED'))).toMatchObject({
      code: 'CSRF_FAILED',
      status: 403,
    });
  });

  it('collapses a status without its own code to the generic one for its class', () => {
    expect(toProblem(new HttpException("I'm a teapot", 418))).toMatchObject({
      code: 'MALFORMED_REQUEST',
      status: 400,
    });
    expect(toProblem(new NotImplementedException())).toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 500,
    });
  });

  it('recognises client errors raised by body-parsing middleware', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: true,
    });
    const badJson = Object.assign(new SyntaxError('Unexpected end of JSON input'), {
      statusCode: 400,
      expose: true,
    });

    expect(toProblem(tooLarge).code).toBe('PAYLOAD_TOO_LARGE');
    expect(toProblem(badJson).code).toBe('MALFORMED_REQUEST');
  });

  it('does not trust a status on an error that is not marked safe to expose', () => {
    const internal = Object.assign(new Error('pool exhausted'), { status: 404, expose: false });
    expect(toProblem(internal).code).toBe('INTERNAL_ERROR');
  });

  it('turns anything unexpected into a generic server error with no internal detail', () => {
    const error = new Error('duplicate key value violates unique constraint "users_email_key"');

    for (const thrown of [error, 'a string', undefined, null, { status: 'nope' }]) {
      const problem = toProblem(thrown);
      expect(problem).toMatchObject({ code: 'INTERNAL_ERROR', status: 500 });
      expect(problem.detail).not.toContain('users_email_key');
    }
  });
});

describe('toProblemDetails', () => {
  it('produces a body that matches the shared contract', () => {
    const body = toProblemDetails(toProblem(new AppException('CONFLICT')), 'req-12345678');

    expect(problemDetailsSchema.parse(body)).toEqual(body);
    expect(body).toEqual({
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      code: 'CONFLICT',
      detail: 'The request conflicts with the current state. Reload and try again.',
      requestId: 'req-12345678',
    });
  });

  it('leaves out an empty list of field errors and never includes headers', () => {
    const body = toProblemDetails(
      toProblem(new AppException('RATE_LIMITED', { errors: [], headers: { 'Retry-After': '9' } })),
      'req-12345678',
    );

    expect(body).not.toHaveProperty('errors');
    expect(body).not.toHaveProperty('headers');
  });
});
