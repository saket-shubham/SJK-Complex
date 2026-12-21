import { useId, type ComponentProps, type ReactNode } from 'react';
import { Icon } from './icon';

// Form fields. Every field has a visible label; a hint and an error message are tied to the
// control with `aria-describedby`, so a screen reader reads them when the control gets focus.

interface FieldText {
  label: string;
  /** Help that is always shown, such as the expected format. */
  hint?: string;
  /** What is wrong with the value. Its presence marks the field as invalid. */
  error?: string | undefined;
  /** Adds "(optional)" to the label. Fields are required unless they say otherwise. */
  optional?: boolean;
}

// 44 px tall. The border is the darker grey: a control's edge needs 3:1 against the page.
const CONTROL =
  'min-h-11 w-full rounded-sm border border-border-strong bg-surface px-3 text-base text-ink placeholder:text-ink-muted aria-invalid:border-2 aria-invalid:border-danger';

interface Described {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

function Field({
  label,
  hint,
  error,
  optional = false,
  id,
  children,
}: FieldText & { id: string | undefined; children: (control: Described) => ReactNode }) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = hint !== undefined ? `${controlId}-hint` : undefined;
  const errorId = error !== undefined ? `${controlId}-error` : undefined;
  const describedBy = [hintId, errorId].filter((part) => part !== undefined).join(' ');

  return (
    <div>
      <label htmlFor={controlId} className="block font-semibold">
        {label}
        {optional ? (
          <>
            {' '}
            <span className="font-normal text-ink-muted">(optional)</span>
          </>
        ) : null}
      </label>
      {hint !== undefined ? (
        <p id={hintId} className="mt-1 text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      <div className="mt-2">
        {children({
          id: controlId,
          'aria-describedby': describedBy === '' ? undefined : describedBy,
          'aria-invalid': error !== undefined ? true : undefined,
        })}
      </div>
      {error !== undefined ? (
        <p id={errorId} className="mt-2 flex items-start gap-1.5 text-sm font-semibold text-danger">
          <Icon name="alert" className="mt-0.5 size-4" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

// `ComponentProps` includes `ref`, which a form library needs in order to read the control.
type TextInputProps = FieldText & Omit<ComponentProps<'input'>, 'className'>;

/** A one-line text field with its label, hint and error message. */
export function TextInput({ label, hint, error, optional, id, ...input }: TextInputProps) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional} id={id}>
      {(control) => (
        <input
          {...input}
          {...control}
          required={input.required ?? optional !== true}
          className={CONTROL}
        />
      )}
    </Field>
  );
}

type SelectProps = FieldText &
  Omit<ComponentProps<'select'>, 'className'> & { children: ReactNode };

/** A choice of one from a list, with its label, hint and error message. */
export function Select({ label, hint, error, optional, id, children, ...select }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional} id={id}>
      {(control) => (
        <div className="relative">
          <select
            {...select}
            {...control}
            required={select.required ?? optional !== true}
            className={`${CONTROL} appearance-none pr-10`}
          >
            {children}
          </select>
          <Icon
            name="chevron-down"
            className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2"
          />
        </div>
      )}
    </Field>
  );
}

type TextareaProps = FieldText & Omit<ComponentProps<'textarea'>, 'className'>;

/** A text field of several lines, with its label, hint and error message. */
export function Textarea({
  label,
  hint,
  error,
  optional,
  id,
  rows = 4,
  ...textarea
}: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional} id={id}>
      {(control) => (
        <textarea
          {...textarea}
          {...control}
          rows={rows}
          required={textarea.required ?? optional !== true}
          className={`${CONTROL} py-2`}
        />
      )}
    </Field>
  );
}

type FileInputProps = FieldText & Omit<ComponentProps<'input'>, 'className' | 'type'>;

/**
 * A field for choosing one file from the device. `accept` narrows what the file chooser
 * offers; it is a convenience, and the server decides what the file really is.
 */
export function FileInput({ label, hint, error, optional, id, ...input }: FileInputProps) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional} id={id}>
      {(control) => (
        <input
          {...input}
          {...control}
          type="file"
          required={input.required ?? optional !== true}
          className={`${CONTROL} py-1.5 file:mr-3 file:min-h-8 file:cursor-pointer file:rounded-sm file:border file:border-border-strong file:bg-sunken file:px-3 file:font-semibold file:text-ink`}
        />
      )}
    </Field>
  );
}

type CheckboxProps = Pick<FieldText, 'label' | 'hint' | 'error'> &
  Omit<ComponentProps<'input'>, 'className' | 'type'>;

/**
 * A tick box with its label beside it. The whole row is the target: 44 px tall, and a tap on
 * the words ticks the box. A tick box is optional by nature, so it never says "(optional)".
 */
export function Checkbox({ label, hint, error, id, ...input }: CheckboxProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = hint !== undefined ? `${controlId}-hint` : undefined;
  const errorId = error !== undefined ? `${controlId}-error` : undefined;
  const describedBy = [hintId, errorId].filter((part) => part !== undefined).join(' ');

  return (
    <div>
      <label htmlFor={controlId} className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          {...input}
          type="checkbox"
          id={controlId}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          aria-invalid={error !== undefined ? true : undefined}
          className="size-6 shrink-0 accent-ink"
        />
        <span className="font-semibold">{label}</span>
      </label>
      {hint !== undefined ? (
        <p id={hintId} className="ml-9 text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error !== undefined ? (
        <p id={errorId} className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-danger">
          <Icon name="alert" className="mt-0.5 size-4" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
