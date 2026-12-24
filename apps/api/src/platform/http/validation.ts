import { StandardSchemaValidationPipe, type ArgumentMetadata } from '@nestjs/common';
import { importUploadSchema, type FieldError } from '@app/contracts';
import { AppException } from '../errors/app-exception.js';

/** The part of a Standard Schema issue this module reads. Zod issues also carry `code`. */
export interface SchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
  readonly code?: unknown;
}

function pathToString(path: SchemaIssue['path']): string {
  return (path ?? [])
    .map((segment) => (typeof segment === 'object' ? segment.key : segment))
    .map(String)
    .join('.');
}

export function toFieldError(issue: SchemaIssue): FieldError {
  return {
    path: pathToString(issue.path),
    code:
      typeof issue.code === 'string' && issue.code !== '' ? issue.code.toUpperCase() : 'INVALID',
    message: issue.message,
  };
}

/**
 * Where a text of the input holds the character U+0000, or `null` when none does. No field
 * of this store may hold it: the database refuses it in any text, which without this check
 * would be an error of the server (a 500 and a line in the log) for a mistake of the caller.
 */
export function nulPathIn(value: unknown, path = '', depth = 0): string | null {
  if (typeof value === 'string') return value.includes('\u0000') ? path : null;
  // Deeper than any schema of this API goes; what is down there is refused by its schema.
  if (typeof value !== 'object' || value === null || depth > 12) return null;
  for (const [key, inner] of Object.entries(value)) {
    const found = nulPathIn(inner, path === '' ? key : `${path}.${key}`, depth + 1);
    if (found !== null) return found;
  }
  return null;
}

/**
 * Fields that carry the text of a whole file. Their own handler reads the file and says in
 * its own words what is wrong with it (an import answers "this is not a text file"), so the
 * check above leaves them to it. Such a text is parsed, never stored as it came.
 */
const FILE_TEXT_FIELDS = new Map<unknown, readonly string[]>([[importUploadSchema, ['content']]]);

function withoutFileText(value: unknown, schema: unknown): unknown {
  const fields = FILE_TEXT_FIELDS.get(schema);
  if (fields === undefined || typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !fields.includes(key)));
}

/**
 * Validates every `@Body`, `@Query` and `@Param` that declares a schema, using the schemas from
 * `@app/contracts`, and replaces the input with the parsed value. A failure becomes a 422
 * problem listing each invalid field.
 */
class SchemaValidationPipe extends StandardSchemaValidationPipe {
  constructor() {
    super({
      transform: true,
      exceptionFactory: (issues) =>
        new AppException('VALIDATION_FAILED', { errors: issues.map(toFieldError) }),
    });
  }

  override async transform<T = unknown>(value: T, metadata: ArgumentMetadata): Promise<T> {
    if (metadata.type === 'body' || metadata.type === 'query' || metadata.type === 'param') {
      const found = nulPathIn(withoutFileText(value, metadata.schema));
      if (found !== null) {
        const path = [metadata.data, found].filter((part) => part).join('.');
        throw new AppException('VALIDATION_FAILED', {
          errors: [{ path, code: 'INVALID', message: 'Text may not hold the NUL character' }],
        });
      }
    }
    try {
      return await super.transform(value, metadata);
    } catch (error) {
      // `@Param('id', { schema })` validates one named value, so the schema reports an empty
      // path. Put the parameter's name in front so the caller can tell which value was wrong.
      const name = metadata.data;
      if (!(error instanceof AppException) || error.errors === undefined || !name) throw error;
      throw new AppException(error.code, {
        errors: error.errors.map((fieldError) => ({
          ...fieldError,
          path: fieldError.path === '' ? name : `${name}.${fieldError.path}`,
        })),
      });
    }
  }
}

export function createValidationPipe(): StandardSchemaValidationPipe {
  return new SchemaValidationPipe();
}
