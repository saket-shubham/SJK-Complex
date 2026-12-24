import { SUPPORT_NOTE_MAX_LENGTH, type SupportNote, type SupportNotePage } from '@app/contracts';
import { EmptyList } from '~/components/admin/orders';
import { ErrorState } from '~/components/ui/feedback';
import { Textarea } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { Pagination } from '~/components/ui/pagination';
import { Section } from '~/components/ui/section';
import type { ApiResult } from '~/lib/api-result';
import { supportNoteFormSchema } from '~/lib/backoffice-forms';
import { noteCountText, notesHref } from '~/lib/customer-lists';
import { acceptedFor, failureFor, type FormOutcome } from '~/lib/form-state';
import { formatDateTimeIST } from '~/lib/format';
import { pageCountOf } from '~/lib/order-lists';
import { ADD_NOTE } from '~/site/backoffice';

/** The notes themselves. A note is plain text: its line breaks are kept and nothing else. */
export function SupportNoteList({ notes }: { notes: readonly SupportNote[] }) {
  return (
    <ul className="divide-y divide-border">
      {notes.map((note) => (
        <li key={note.id} className="py-3">
          <p className="text-sm text-ink-muted">
            <span className="font-semibold text-ink wrap-anywhere">{note.author.fullName}</span>,{' '}
            <time dateTime={note.createdAt}>{formatDateTimeIST(note.createdAt)}</time>
          </p>
          <p className="mt-1 max-w-prose whitespace-pre-wrap wrap-anywhere">{note.body}</p>
        </li>
      ))}
    </ul>
  );
}

interface SupportNotesProps {
  /** What the notes are about, as the sentences name it. */
  about: 'customer' | 'order';
  /** The address of the record's page, without a query: `/admin/orders/<id>`. */
  record: string;
  notes: ApiResult<SupportNotePage>;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

/**
 * The support notes about a customer or an order, and the form to add one. The page's action
 * hands a form named `ADD_NOTE` to `addSupportNote`, and says at its top that it was added.
 *
 * There is no way to change or remove a note, because the server has none.
 */
export function SupportNotes({ about, record, notes, csrfToken, outcome }: SupportNotesProps) {
  const kit = useFormKit(supportNoteFormSchema, {
    failure: failureFor(outcome, ADD_NOTE),
    accepted: acceptedFor(outcome, ADD_NOTE),
    values: { body: '' },
  });

  return (
    <Section
      id="notes"
      title="Support notes"
      aside={
        notes.status === 'ok' ? (
          <span className="text-ink-muted">{noteCountText(notes.data)}</span>
        ) : undefined
      }
      description={`Notes about this ${about}, for staff only: a note is never shown or sent to the customer. It cannot be changed or removed. Put a wrong note right with another one.`}
    >
      <div className="space-y-6">
        {notes.status !== 'ok' ? (
          <ErrorState
            heading="h3"
            title="The notes could not be loaded"
            reference={notes.status === 'unavailable' ? notes.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : notes.data.items.length === 0 ? (
          notes.data.total === 0 ? (
            <p className="text-ink-muted">Nobody has written a note about this {about} yet.</p>
          ) : (
            <EmptyList
              heading="h3"
              total={notes.data.total}
              filtered={false}
              firstPage={notesHref(record, 1)}
              everything={notesHref(record, 1)}
              noMatch="No note matches"
              showAll="Show every note"
              nothing="There are no notes yet"
            />
          )
        ) : (
          <>
            <SupportNoteList notes={notes.data.items} />
            <Pagination
              label="Support notes"
              page={notes.data.page}
              pageCount={pageCountOf(notes.data)}
              hrefFor={(page) => notesHref(record, page)}
            />
          </>
        )}

        {/* Sent to the record's own address, so that a new note is seen: it is on page 1. */}
        <ValidatedForm
          kit={kit}
          csrfToken={csrfToken}
          intent={ADD_NOTE}
          action={record}
          labels={{ body: 'New note' }}
        >
          <Textarea
            label="New note"
            hint="What the next member of staff needs to know. 3 to 2000 characters. No passwords, codes or card details."
            rows={4}
            maxLength={SUPPORT_NOTE_MAX_LENGTH}
            {...kit.field('body')}
          />
          <FormActions>
            <SubmitButton variant="secondary">Add the note</SubmitButton>
          </FormActions>
        </ValidatedForm>
      </div>
    </Section>
  );
}
