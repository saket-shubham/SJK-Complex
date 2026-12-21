import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import {
  useForm,
  type FieldErrors,
  type FieldValues,
  type Resolver,
  type UseFormRegisterReturn,
} from 'react-hook-form';
import { Form, useNavigation, useSubmit } from 'react-router';
import type { z } from 'zod';
import {
  CSRF_FIELD,
  fieldErrorsOf,
  INTENT_FIELD,
  type FormFailure,
  type FormSuccess,
} from '~/lib/form-state';
import { useHydrated } from '~/lib/use-hydrated';
import { Button, type ButtonVariant } from './button';
import { Alert, Spinner } from './feedback';

// Forms.
//
// A form on this site works in three layers, each one a fallback for the one above:
//
//   1. With scripts, React Hook Form checks the fields against the form's schema before
//      anything is sent, and puts the message beside the field.
//   2. The page server checks what arrives against the same schema (lib/forms.server.ts).
//      Without scripts this is the first check; the page comes back with the messages and
//      with what was typed.
//   3. The API checks again and is the only one that decides.
//
// Every form carries the form token in a hidden field. It is a plain `<form method="post">`
// underneath, so it can be filled in and sent before the page's scripts have loaded.

/** Runs a form's schema as React Hook Form's validator. Only the messages are used. */
function schemaResolver(schema: z.ZodType): Resolver<FieldValues> {
  return (values, _context, options) => {
    const parsed = schema.safeParse(values);
    if (parsed.success) return { values, errors: {} };

    const errors: FieldErrors = {};
    for (const [name, message] of Object.entries(fieldErrorsOf(parsed.error))) {
      // The reference lets the library move focus to the first field that is wrong.
      const ref = options.fields[name]?.ref;
      errors[name === '' ? 'root' : name] = {
        type: 'schema',
        message,
        ...(ref !== undefined ? { ref } : {}),
      };
    }
    return { values: {}, errors };
  };
}

/** What a field's control is given: its name, where to report changes, its id and its error. */
type FieldProps = UseFormRegisterReturn & {
  id: string;
  error: string | undefined;
  defaultValue?: string;
};

type CheckProps = UseFormRegisterReturn & {
  id: string;
  error: string | undefined;
  defaultChecked: boolean;
};

export interface FormKit {
  /** The id of the form element. Field ids start with it. */
  id: string;
  /** The server's verdict on the last attempt, if it was refused. */
  failure: FormFailure | undefined;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** Spread onto `TextInput`, `Select` or `Textarea`. */
  field(name: string): FieldProps;
  /** Spread onto `Checkbox`. */
  check(name: string): CheckProps;
  /** Spread onto `FileInput`. A file is never filled in again: the visitor chooses it anew. */
  file(name: string): UseFormRegisterReturn & { id: string; error: string | undefined };
}

interface FormKitOptions {
  /** What the action returned for this form, when it was not accepted. */
  failure?: FormFailure | undefined;
  /** What the form starts with: the record being edited. */
  values?: Record<string, string | boolean | null | undefined>;
  /**
   * What the action returned for this form when it was accepted and the visitor stays on the
   * page. The form then goes back to its starting values, so that a password that was just
   * used does not stay in its box.
   */
  accepted?: FormSuccess | undefined;
}

/**
 * Connects a form to its schema.
 *
 * Fields are filled, in order of preference, with what the visitor typed in an attempt that
 * the server refused, then with `values`. A message from the browser's own check replaces
 * the server's message for the same field.
 */
export function useFormKit(schema: z.ZodType, options: FormKitOptions = {}): FormKit {
  const id = useId();
  const submit = useSubmit();
  const { failure, values, accepted } = options;
  const {
    register,
    handleSubmit,
    reset,
    resetField,
    formState: { errors },
  } = useForm<FieldValues>({ resolver: schemaResolver(schema) });

  // A refused form comes back from the server without its passwords. The page did not
  // reload, so the browser still holds what was typed: empty those boxes here, so that the
  // form looks the same with and without scripts and a password never lingers on screen.
  useEffect(() => {
    if (failure === undefined) return;
    // The form is found by its id: effects run after it is on the page.
    const boxes = document
      .getElementById(id)
      ?.querySelectorAll<HTMLInputElement>('input[type="password"]');
    for (const box of boxes ?? []) {
      resetField(box.name, { defaultValue: '' });
      box.value = '';
    }
  }, [failure, id, resetField]);

  useEffect(() => {
    if (accepted === undefined) return;
    const form = document.getElementById(id);
    if (form instanceof HTMLFormElement) form.reset();
    reset();
  }, [accepted, id, reset]);

  const errorOf = (name: string): string | undefined => {
    const local = errors[name]?.message;
    return typeof local === 'string' ? local : failure?.fields[name];
  };

  return {
    id,
    failure,
    onSubmit(event) {
      const form = event.currentTarget;
      // The button that was pressed. When it has a name, its value is part of the form.
      const { submitter } = event.nativeEvent as SubmitEvent;
      const source =
        submitter instanceof HTMLButtonElement && submitter.name !== '' ? submitter : form;
      // `handleSubmit` stops the browser's own submission, checks the fields and, when they
      // pass, hands over to the router, which sends the form as the browser would have.
      void handleSubmit(() => {
        void submit(source);
      })(event);
    },
    file(name) {
      return { ...register(name), id: `${id}-${name}`, error: errorOf(name) };
    },
    field(name) {
      const typed = failure?.values[name];
      const initial = values?.[name];
      const defaultValue = typed ?? (typeof initial === 'string' ? initial : undefined);
      return {
        ...register(name),
        id: `${id}-${name}`,
        error: errorOf(name),
        ...(defaultValue !== undefined ? { defaultValue } : {}),
      };
    },
    check(name) {
      const typed = failure === undefined ? undefined : failure.values[name] === 'on';
      return {
        ...register(name),
        id: `${id}-${name}`,
        error: errorOf(name),
        defaultChecked: typed ?? values?.[name] === true,
      };
    },
  };
}

/** The hidden fields every form carries: its token and, on a page with several forms, its name. */
function HiddenFields({ csrfToken, intent }: { csrfToken: string; intent: string | undefined }) {
  return (
    <>
      <input type="hidden" name={CSRF_FIELD} value={csrfToken} readOnly />
      {intent !== undefined ? (
        <input type="hidden" name={INTENT_FIELD} value={intent} readOnly />
      ) : null}
    </>
  );
}

/**
 * What the server said about a refused form: the message about the whole form, and a list
 * of the fields that are wrong, each a link to its field. It takes keyboard focus when it
 * appears, so a screen reader reads it and the next Tab goes into the form.
 */
function FormProblems({ kit, labels }: { kit: FormKit; labels: Record<string, string> }) {
  const { failure } = kit;
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (failure !== undefined) box.current?.focus();
  }, [failure]);

  if (failure === undefined) return null;
  const fields = Object.entries(failure.fields);

  return (
    <div ref={box} tabIndex={-1} className="rounded-lg">
      <Alert
        tone="danger"
        role="alert"
        title={failure.message ?? 'Some of the details need to be corrected'}
      >
        {fields.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5">
            {fields.map(([name, message]) => (
              <li key={name}>
                <a
                  href={`#${kit.id}-${name}`}
                  className="font-semibold underline underline-offset-2"
                >
                  {labels[name] ?? name}
                </a>
                : {message}
              </li>
            ))}
          </ul>
        ) : null}
        {failure.reference !== undefined ? (
          <p className="mt-2 text-sm text-ink-muted">
            Reference: <span className="font-mono wrap-anywhere">{failure.reference}</span>
          </p>
        ) : null}
      </Alert>
    </div>
  );
}

interface ValidatedFormProps {
  kit: FormKit;
  csrfToken: string;
  /** Names the form when its page has more than one. The action reads it. */
  intent?: string;
  /** Where the form is sent. The page's own address when left out. */
  action?: string;
  /**
   * The label of each field by name, for the list of problems above the form. A field left
   * out is listed by its name, so list every field that can be wrong.
   */
  labels?: Record<string, string>;
  /** Set on a form that has a `FileInput`: a file can only travel in a multipart form. */
  upload?: boolean;
  children: ReactNode;
}

/** A form with fields that are checked against a schema. Build `kit` with `useFormKit`. */
export function ValidatedForm({
  kit,
  csrfToken,
  intent,
  action,
  labels = {},
  upload = false,
  children,
}: ValidatedFormProps) {
  // Until scripts run, the browser's own "this field is required" check is the only one in
  // the browser, so it is left on. Once they run, the schema's messages take its place.
  const hydrated = useHydrated();

  return (
    <Form
      id={kit.id}
      method="post"
      action={action}
      encType={upload ? 'multipart/form-data' : undefined}
      noValidate={hydrated}
      onSubmit={kit.onSubmit}
      className="space-y-5"
    >
      <HiddenFields csrfToken={csrfToken} intent={intent} />
      <FormProblems kit={kit} labels={labels} />
      {children}
    </Form>
  );
}

/** True while a form on the page is being sent. */
function useSubmitting(): boolean {
  return useNavigation().state === 'submitting';
}

interface SubmitButtonProps {
  children: ReactNode;
  variant?: ButtonVariant;
  /** Sent with the form when this is the button that was pressed. */
  name?: string;
  value?: string;
}

/**
 * The button that sends a form. While a form is being sent it shows a spinner and ignores
 * further presses, so a double click cannot send the form twice. It is not switched off
 * with `disabled`, which would throw keyboard focus off the button.
 */
export function SubmitButton({ children, variant = 'primary', name, value }: SubmitButtonProps) {
  const busy = useSubmitting();
  return (
    <Button
      type="submit"
      variant={variant}
      name={name}
      value={value}
      aria-disabled={busy ? true : undefined}
      onClick={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      {busy ? <Spinner className="size-4" /> : null}
      {children}
    </Button>
  );
}

interface ActionButtonProps {
  csrfToken: string;
  /** Tells the page's action what to do. */
  intent?: string;
  /** Where the form is sent. The page's own address when left out. */
  action?: string;
  /** Further hidden fields, such as the id of the record the button acts on. */
  fields?: Record<string, string>;
  variant?: ButtonVariant;
  children: ReactNode;
}

/**
 * A button that changes something by itself: "Sign out", "Remove". It is a small form of
 * its own, because a change must be a POST with the form token and never a link.
 */
export function ActionButton({
  csrfToken,
  intent,
  action,
  fields = {},
  variant = 'secondary',
  children,
}: ActionButtonProps) {
  return (
    <Form method="post" action={action}>
      <HiddenFields csrfToken={csrfToken} intent={intent} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} readOnly />
      ))}
      <SubmitButton variant={variant}>{children}</SubmitButton>
    </Form>
  );
}

/** The row of buttons at the foot of a form: the main action first. */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 pt-1">{children}</div>;
}
