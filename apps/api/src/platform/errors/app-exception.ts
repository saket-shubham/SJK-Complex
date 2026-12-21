import { PROBLEM_DEFINITIONS, type ErrorCode, type FieldError } from '@app/contracts';

export interface AppExceptionOptions {
  /** Replaces the default wording. Must be safe to show to the caller: no internals. */
  detail?: string;
  /** Per-field problems, for validation failures. */
  errors?: readonly FieldError[];
  /** Extra response headers, for example `Retry-After`. */
  headers?: Readonly<Record<string, string>>;
  /** The underlying error, kept for logs and never sent to the caller. */
  cause?: unknown;
}

/**
 * The one exception type application code throws for an expected failure.
 * The problem filter turns it into an `application/problem+json` response.
 */
export class AppException extends Error {
  readonly status: number;
  readonly title: string;
  readonly detail: string;
  readonly errors?: readonly FieldError[];
  readonly headers?: Readonly<Record<string, string>>;

  constructor(
    readonly code: ErrorCode,
    options: AppExceptionOptions = {},
  ) {
    const definition = PROBLEM_DEFINITIONS[code];
    super(options.detail ?? definition.detail, { cause: options.cause });
    this.name = 'AppException';
    this.status = definition.status;
    this.title = definition.title;
    this.detail = options.detail ?? definition.detail;
    if (options.errors !== undefined) this.errors = options.errors;
    if (options.headers !== undefined) this.headers = options.headers;
  }
}
