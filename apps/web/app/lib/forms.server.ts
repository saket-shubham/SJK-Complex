// Server only: what every form action does before and after it asks the API.
import { data } from 'react-router';
import type { z } from 'zod';
import type { ServerContext } from '~/server-context';
import { goTo } from './answers';
import type { ApiSendResult } from './api-result';
import {
  CSRF_FIELD,
  fieldErrorsOf,
  INTENT_FIELD,
  type FormFailure,
  type FormSuccess,
} from './form-state';

/**
 * Fields whose content is never sent back to the page, whatever a form calls them: passwords,
 * sign-in codes and the secrets from emailed links. (A PIN code is part of an address and is
 * sent back like the rest of it.)
 */
const SECRET_FIELD = /password|^code$|token|secret/i;

/** The most a form without a file may weigh. Text forms are a few hundred bytes. */
const FORM_MAX_BYTES = 256 * 1024;

/** A submitted form: its fields as text and, on an upload form, the file that was chosen. */
export interface SubmittedForm {
  /** Each field's value. A field sent more than once keeps its first value here. */
  fields: Record<string, string>;
  /** Every value of a field that is sent more than once, such as a group of tick boxes. */
  all(name: string): string[];
  /** The file chosen in a file field, if one was. An empty file field counts as none. */
  file(name: string): File | undefined;
  csrfToken: string | undefined;
  /** Which of the page's forms was sent. */
  intent: string | undefined;
}

/** "Too large", as the page's answer. An honest form never reaches the limit. */
function tooLarge(): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- a thrown Response is how a route answers with a status
  throw data('What was sent is larger than this form accepts.', { status: 413 });
}

/**
 * The request with its body read, or no page at all when the body is over the limit. The
 * size the browser declares is checked first; the bytes are then counted as they arrive, so
 * a request that understates its size is cut off at the limit as well.
 */
async function withinLimit(request: Request, maxBytes: number): Promise<Request> {
  if (Number(request.headers.get('Content-Length') ?? '0') > maxBytes) tooLarge();
  if (request.body === null) return request;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      tooLarge();
    }
    chunks.push(value);
  }
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: Buffer.concat(chunks),
  });
}

/**
 * Reads a submitted form. `maxBytes` is the most the whole form may weigh; a page that
 * takes a file passes a higher limit than the default.
 */
export async function readForm(
  request: Request,
  options: { maxBytes?: number } = {},
): Promise<SubmittedForm> {
  const form = await (await withinLimit(request, options.maxBytes ?? FORM_MAX_BYTES)).formData();
  const fields: Record<string, string> = {};
  for (const [name, value] of form) {
    if (typeof value !== 'string' || name === CSRF_FIELD || name === INTENT_FIELD) continue;
    fields[name] ??= value;
  }
  const text = (name: string): string | undefined => {
    const value = form.get(name);
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  return {
    fields,
    all: (name) => form.getAll(name).filter((value) => typeof value === 'string'),
    file: (name) => {
      const value = form.get(name);
      // A file field left empty still sends a part: a file with no name and no bytes.
      return value instanceof File && (value.size > 0 || value.name !== '') ? value : undefined;
    },
    csrfToken: text(CSRF_FIELD),
    intent: text(INTENT_FIELD),
  };
}

function echo(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).filter(([name]) => !SECRET_FIELD.test(name)));
}

/** Builds the answer for a form that is not accepted. */
export function failure(
  form: SubmittedForm,
  problem: {
    message?: string | undefined;
    fields?: Record<string, string>;
    reference?: string;
    code?: string;
  },
): FormFailure {
  const { '': whole, ...fields } = problem.fields ?? {};
  return {
    ok: false,
    intent: form.intent,
    message: problem.message ?? whole,
    fields,
    values: echo(form.fields),
    ...(problem.reference !== undefined ? { reference: problem.reference } : {}),
    ...(problem.code !== undefined ? { code: problem.code } : {}),
  };
}

export function success(form: SubmittedForm, message: string): FormSuccess {
  return { ok: true, intent: form.intent, message };
}

type Checked<S extends z.ZodType> =
  { ok: true; data: z.output<S> } | { ok: false; failure: FormFailure };

/**
 * Checks a submitted form against its schema. The browser has usually done this already;
 * this is the check that cannot be skipped. `input` is what the schema is given: the form's
 * fields unless the action has to shape them first.
 */
export function checkForm<S extends z.ZodType>(
  schema: S,
  form: SubmittedForm,
  input: unknown = form.fields,
): Checked<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  return { ok: false, failure: failure(form, { fields: fieldErrorsOf(parsed.error) }) };
}

/** The page's answer for a form that is not accepted: the failure, with status 422. */
export function rejected(failed: FormFailure) {
  return data(failed, { status: 422 });
}

interface RefusalOptions {
  /**
   * Renames fields: the API reports `currentPassword`, the form may call it something else.
   * A field the form does not have can be mapped to `''` to become the form's own message.
   */
  rename?: Record<string, string>;
  /** Messages of this page's own for particular error codes, in place of the API's wording. */
  messages?: Record<string, string>;
}

/**
 * Turns "the API did not make the change" into the page's answer.
 *
 *   could not be reached     a message with the request reference, status 503
 *   the session has ended    the visitor is sent to sign in again
 *   anything else            the API's explanation, beside the fields it names. That includes
 *                            "not permitted": the API says what exactly is not, for example
 *                            that nobody may change their own roles.
 *
 * The form token being out of date (`CSRF_FAILED`) is in the last group: the page is
 * rendered again with a fresh token, and the message asks the visitor to send it once more.
 */
export function refused(
  server: ServerContext,
  form: SubmittedForm,
  result: Exclude<ApiSendResult<unknown>, { status: 'ok' }>,
  options: RefusalOptions = {},
) {
  if (result.status === 'unavailable') {
    return data(
      failure(form, {
        message:
          'This could not be completed just now. Please try again in a moment. If you were changing something, check whether it was saved before sending it again.',
        reference: result.reference,
      }),
      { status: 503 },
    );
  }

  const { problem } = result;
  if (problem.code === 'UNAUTHENTICATED' || problem.code === 'SESSION_EXPIRED') {
    goTo('/login?notice=session-ended');
  }
  if (problem.code === 'MFA_ENROLMENT_REQUIRED') goTo('/account/profile#two-step');

  const fields: Record<string, string> = {};
  for (const error of problem.errors ?? []) {
    const name = options.rename?.[error.path] ?? error.path;
    fields[name] ??= error.message;
  }
  const hasFieldErrors = Object.keys(fields).some((name) => name !== '');
  const message =
    options.messages?.[problem.code] ??
    (problem.code === 'CSRF_FAILED'
      ? 'This form had been open for too long, or was opened in another tab. Nothing was changed. Please send it again.'
      : hasFieldErrors
        ? undefined
        : (problem.detail ?? problem.title));

  // 401 would make a browser think of HTTP sign-in; the page is an ordinary form with errors.
  const status = problem.status === 401 ? 400 : problem.status;
  return data(failure(form, { message, fields, code: problem.code }), { status });
}
