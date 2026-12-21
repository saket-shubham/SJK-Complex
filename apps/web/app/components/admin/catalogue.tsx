import {
  PUBLICATION_STATE_LABELS,
  type CategoryAttribute,
  type PublicationState,
} from '@app/contracts';
import type { ReactNode } from 'react';
import { StatusPill, type Tone } from '~/components/status-pill';
import { Alert } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import type { FormKit } from '~/components/ui/form';
import { attributeField } from '~/lib/attribute-fields';
import type { FormFailure } from '~/lib/form-state';

const TONES: Record<PublicationState, Tone> = {
  draft: 'neutral',
  in_review: 'warning',
  published: 'success',
  unpublished: 'danger',
};

/** Where a product stands on its way into the store, as a label that does not rely on colour. */
export function PublicationPill({ state }: { state: PublicationState }) {
  return <StatusPill tone={TONES[state]}>{PUBLICATION_STATE_LABELS[state]}</StatusPill>;
}

/** A yes/no state such as "Shown in the store" or "Not in use". */
export function OnOffPill({ on, children }: { on: boolean; children: ReactNode }) {
  return <StatusPill tone={on ? 'success' : 'neutral'}>{children}</StatusPill>;
}

interface OutcomeProps {
  /** What the action said when it made the change. */
  saved?: string | undefined;
  /** What the action said when a button that has no form of its own was refused. */
  failed?: FormFailure | undefined;
  /** The title of the refusal when the API gave no explanation. */
  fallback?: string;
}

/**
 * What became of the last thing sent from a section: a line that it was done, or why it was
 * not. A form with fields shows its own refusal above its fields; this is for the buttons
 * that stand alone ("Approve", "Remove") and for every success.
 */
export function Outcome({ saved, failed, fallback = 'This could not be done' }: OutcomeProps) {
  if (saved === undefined && failed === undefined) return null;
  return (
    <div className="mb-4 space-y-3">
      {saved !== undefined ? <Alert tone="success" role="status" title={saved} /> : null}
      {failed !== undefined ? (
        <Alert tone="danger" role="alert" title={failed.message ?? fallback}>
          {failed.reference !== undefined ? (
            <p className="text-sm text-ink-muted">
              Reference: <span className="font-mono wrap-anywhere">{failed.reference}</span>
            </p>
          ) : null}
        </Alert>
      ) : null}
    </div>
  );
}

interface SpecificationFieldsProps {
  kit: FormKit;
  definitions: readonly CategoryAttribute[];
  /**
   * Whether a specification the category requires must be filled in here. On a product it
   * need not be: it can be given on each size instead.
   */
  requiredHere?: boolean;
}

function hintOf(definition: CategoryAttribute, requiredHere: boolean): string | undefined {
  const parts: string[] = [];
  if (definition.dataType === 'number') {
    parts.push(definition.unit === null ? 'A number.' : `A number, in ${definition.unit}.`);
  }
  if (definition.required && !requiredHere) {
    parts.push('Required: give it here, or on every size.');
  }
  return parts.length === 0 ? undefined : parts.join(' ');
}

/**
 * One field for each specification a category asks for: a list for "one of a list" and for
 * yes/no, a box for text and numbers. The API checks the values; these fields only offer
 * what can be right.
 */
export function SpecificationFields({
  kit,
  definitions,
  requiredHere = false,
}: SpecificationFieldsProps) {
  return (
    <>
      {definitions.map((definition) => {
        const field = kit.field(attributeField(definition.code));
        const optional = !(definition.required && requiredHere);
        const hint = hintOf(definition, requiredHere);

        if (definition.dataType === 'option' || definition.dataType === 'boolean') {
          const choices =
            definition.dataType === 'boolean' ? ['yes', 'no'] : definition.allowedValues;
          return (
            <Select
              key={definition.id}
              label={definition.label}
              hint={hint}
              optional={optional}
              {...field}
            >
              <option value="">Not stated</option>
              {choices.map((choice) => (
                <option key={choice} value={choice}>
                  {definition.dataType === 'boolean' ? (choice === 'yes' ? 'Yes' : 'No') : choice}
                </option>
              ))}
            </Select>
          );
        }
        return (
          <TextInput
            key={definition.id}
            label={definition.label}
            hint={hint}
            optional={optional}
            inputMode={definition.dataType === 'number' ? 'decimal' : undefined}
            maxLength={160}
            autoComplete="off"
            {...field}
          />
        );
      })}
    </>
  );
}
