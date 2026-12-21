import { HttpException } from '@nestjs/common';
import {
  PROBLEM_DEFINITIONS,
  generalCodeForStatus,
  type ErrorCode,
  type FieldError,
  type ProblemDetails,
} from '@app/contracts';
import { AppException } from './app-exception.js';

/** A problem before the request reference is attached. */
export interface Problem {
  code: ErrorCode;
  status: number;
  title: string;
  detail: string;
  errors?: readonly FieldError[];
  headers?: Readonly<Record<string, string>>;
}

function fromCode(code: ErrorCode): Problem {
  const { status, title, detail } = PROBLEM_DEFINITIONS[code];
  return { code, status, title, detail };
}

/**
 * Maps an HTTP status raised by the framework or by middleware to a problem.
 * A status without its own code collapses to the generic one for its class, so the caller
 * always gets a documented code and never the framework's own wording.
 */
function fromStatus(status: number): Problem {
  const code = generalCodeForStatus(status);
  if (code !== undefined) return fromCode(code);
  return fromCode(status >= 400 && status < 500 ? 'MALFORMED_REQUEST' : 'INTERNAL_ERROR');
}

/** Errors created by body parsers and similar middleware (the `http-errors` shape). */
function middlewareStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { status, statusCode, expose } = error as Record<string, unknown>;
  const value = typeof status === 'number' ? status : statusCode;
  if (typeof value !== 'number' || expose !== true) return undefined;
  return value >= 400 && value < 500 ? value : undefined;
}

/**
 * Converts anything that was thrown into a problem.
 * Only `AppException` can carry its own wording; everything else gets fixed, safe text, so
 * stack traces, SQL and framework messages never reach the caller.
 */
export function toProblem(error: unknown): Problem {
  if (error instanceof AppException) {
    return {
      code: error.code,
      status: error.status,
      title: error.title,
      detail: error.detail,
      ...(error.errors !== undefined ? { errors: error.errors } : {}),
      ...(error.headers !== undefined ? { headers: error.headers } : {}),
    };
  }
  if (error instanceof HttpException) return fromStatus(error.getStatus());

  const status = middlewareStatus(error);
  if (status !== undefined) return fromStatus(status);

  return fromCode('INTERNAL_ERROR');
}

export function toProblemDetails(problem: Problem, requestId: string): ProblemDetails {
  return {
    // No documentation URL exists yet (the domain is an open decision), so the type carries no
    // extra meaning. `code` is the stable discriminator clients switch on.
    type: 'about:blank',
    title: problem.title,
    status: problem.status,
    code: problem.code,
    detail: problem.detail,
    requestId,
    ...(problem.errors !== undefined && problem.errors.length > 0
      ? { errors: [...problem.errors] }
      : {}),
  };
}
