import type { z } from 'zod';

// What a form's action tells its page, and how a schema's complaints become messages beside
// fields. Used on both sides: the browser checks a form before sending it, and the server
// checks it again, with the same schema, because the browser's check can be skipped.

/** The name of the hidden field every form carries its token in. */
export const CSRF_FIELD = '_csrf';
/** The name of the field that says which of a page's forms was sent. */
export const INTENT_FIELD = '_intent';

/** A form that was not accepted. */
export interface FormFailure {
  ok: false;
  /** Which of the page's forms this is about, when the page has more than one. */
  intent: string | undefined;
  /** What is wrong with the form as a whole. */
  message: string | undefined;
  /** What is wrong with single fields, by field name. */
  fields: Record<string, string>;
  /**
   * What was typed, so that the page can fill the form in again when it is rendered afresh
   * (which is what happens without scripts). Passwords and codes are never sent back.
   */
  values: Record<string, string>;
  /** The request reference to quote, when the failure was on our side. */
  reference?: string;
  /** The API's error code, when it was the API that said no. For a page that treats one specially. */
  code?: string;
}

/** A form that was accepted, when the visitor stays on the page. */
export interface FormSuccess {
  ok: true;
  intent: string | undefined;
  /** Shown at the top of the form's section. */
  message: string;
}

export type FormOutcome = FormFailure | FormSuccess;

/** The first complaint about each field, by field name. Complaints about the whole are under `''`. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const name = issue.path.length === 0 ? '' : String(issue.path[0]);
    fields[name] ??= issue.message;
  }
  return fields;
}

/** The failure of `intent`'s form, if that is what the action returned. */
export function failureFor(
  outcome: FormOutcome | undefined,
  intent?: string,
): FormFailure | undefined {
  if (outcome === undefined || outcome.ok) return undefined;
  return outcome.intent === intent ? outcome : undefined;
}

/** The acceptance of `intent`'s form, if that is what the action returned. */
export function acceptedFor(
  outcome: FormOutcome | undefined,
  intent?: string,
): FormSuccess | undefined {
  if (outcome === undefined || !outcome.ok) return undefined;
  return outcome.intent === intent ? outcome : undefined;
}

/** The success message of `intent`'s form, if that is what the action returned. */
export function successFor(outcome: FormOutcome | undefined, intent?: string): string | undefined {
  return acceptedFor(outcome, intent)?.message;
}
