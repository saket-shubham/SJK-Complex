import { AppException } from '../../platform/errors/app-exception.js';

/** A 422 that names one field, in the shape every form on the site understands. */
export function fieldProblem(path: string, code: string, message: string): AppException {
  return new AppException('VALIDATION_FAILED', { errors: [{ path, code, message }] });
}

/** A 422 that names several fields. */
export function fieldProblems(
  errors: readonly { path: string; code: string; message: string }[],
): AppException {
  return new AppException('VALIDATION_FAILED', { errors: [...errors] });
}

/** True when the database refused a row because a unique value is already taken. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}

/**
 * True when the database refused a change because of the named constraint or rule. The
 * application checks these rules itself first; this recognises the rare case where two
 * requests passed that check at the same moment and the database stopped the second.
 */
export function brokeRule(error: unknown, name: string): boolean {
  const seen = new Set<unknown>();
  for (let current = error; typeof current === 'object' && current !== null;) {
    if (seen.has(current)) break;
    seen.add(current);
    const { message, cause } = current as { message?: unknown; cause?: unknown };
    if (typeof message === 'string' && message.includes(name)) return true;
    current = cause;
  }
  return false;
}
