import {
  MAX_QUOTE_LINE_TEXT_LENGTH,
  MAX_QUOTE_NOTE_LENGTH,
  type AdminQuote,
  type AdminQuoteItem,
  type AdminQuoteRevisionLine,
} from '@app/contracts';
import { Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge } from '~/components/ui/feedback';
import { Checkbox, Select, Textarea, TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
  type FormKit,
} from '~/components/ui/form';
import { Section } from '~/components/ui/section';
import { acceptedFor, failureFor, type FormOutcome } from '~/lib/form-state';
import { formatDateTimeIST, keepUnitsTogether } from '~/lib/format';
import { adminQuotePath, formatDay } from '~/lib/quote-admin';
import {
  draftField,
  draftOf,
  draftRowsSent,
  draftRowsShown,
  draftStart,
  NO_DRAFT,
  quoteDraftFormSchema,
  ROWS_ADDED,
  TO_BE_ARRANGED,
  type DraftSource,
} from '~/lib/quote-admin-forms';
import { KEEP_FOCUS } from '~/site/navigation-state';
import { Outcome } from './catalogue';
import { referencePrice, RevisionContent } from './quotes';

// Writing a quotation: the form of the draft, and the draft as it is stored with the button
// that publishes it. The form names the price of one pack and the delivery charge; every
// total is the server's, and is shown after the draft was saved.

interface DraftProps {
  quote: AdminQuote;
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

const SOURCE_TEXT: Record<DraftSource, string> = {
  draft: 'The form holds the draft as it was saved.',
  revision: 'The form starts with the revision the buyer has. Change what should be different.',
  request: 'The form starts with the lines that were asked for. Give each its price.',
};

function rowLabels(rows: number): Record<string, string> {
  const labels: Record<string, string> = {
    delivery: 'Delivery',
    charge: 'Delivery charge',
    validUntil: 'Can be accepted until',
    noteToBuyer: 'Note to the buyer',
  };
  for (let row = 1; row <= rows; row += 1) {
    labels[draftField('sku', row)] = `Line ${row}, product code`;
    labels[draftField('description', row)] = `Line ${row}, description`;
    labels[draftField('quantity', row)] = `Line ${row}, packs`;
    labels[draftField('price', row)] = `Line ${row}, price of one pack`;
    labels[draftField('note', row)] = `Line ${row}, note`;
  }
  return labels;
}

type SourceLine = AdminQuoteItem | AdminQuoteRevisionLine;

/** What a row was filled in for, with the store's prices now. Said in words for a sample. */
function FilledInFor({ line }: { line: SourceLine }) {
  if (line.title === null) return null;
  const name = line.variantName === null ? line.title : `${line.title}, ${line.variantName}`;
  const { now } = line;
  return (
    <p className="text-sm text-ink-muted">
      Filled in for {keepUnitsTogether(name)}.{' '}
      {line.demo ? <Badge tone="demo">Demo product</Badge> : null}{' '}
      {now !== null && now.ordinaryPrice !== null
        ? `Ordinary price now: ${referencePrice(now.ordinaryPrice, line.demo)}. `
        : ''}
      {now !== null && now.businessPrice !== null
        ? `Business price now: ${referencePrice(now.businessPrice, line.demo)}.`
        : ''}
    </p>
  );
}

function DraftRow({
  kit,
  row,
  requestLine,
  line,
}: {
  kit: FormKit;
  row: number;
  /** The line of the request the row answers, as text for its hidden field. */
  requestLine: string;
  line: SourceLine | undefined;
}) {
  return (
    <fieldset className="rounded-lg border border-border p-4" data-testid={`draft-row-${row}`}>
      <legend className="px-1 font-semibold">
        Line {row}
        {requestLine !== '' ? (
          <span className="font-normal text-ink-muted"> (line {requestLine} of the request)</span>
        ) : null}
      </legend>
      {requestLine !== '' ? (
        <input type="hidden" name={draftField('request', row)} value={requestLine} readOnly />
      ) : null}
      {line !== undefined ? <FilledInFor line={line} /> : null}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {/* Not marked "required" for the browser: a row left empty does not count. */}
        <TextInput
          label="Product code"
          required={false}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          {...kit.field(draftField('sku', row))}
        />
        <TextInput
          label="Or a description"
          required={false}
          maxLength={MAX_QUOTE_LINE_TEXT_LENGTH}
          autoComplete="off"
          {...kit.field(draftField('description', row))}
        />
        <TextInput
          label="Packs"
          required={false}
          inputMode="numeric"
          autoComplete="off"
          {...kit.field(draftField('quantity', row))}
        />
        <TextInput
          label="Price of one pack, in rupees"
          required={false}
          inputMode="decimal"
          autoComplete="off"
          {...kit.field(draftField('price', row))}
        />
        <TextInput
          label="Note on this line"
          optional
          maxLength={MAX_QUOTE_LINE_TEXT_LENGTH}
          autoComplete="off"
          {...kit.field(draftField('note', row))}
        />
        <div className="self-end">
          <Checkbox label="Leave this line out" {...kit.check(draftField('remove', row))} />
        </div>
      </div>
    </fieldset>
  );
}

/**
 * The form of the draft. Key it by `draftKey`, so that its fields show what is stored after
 * each save.
 */
export function DraftEditor({
  quote,
  csrfToken,
  outcome,
  askedRows,
}: DraftProps & {
  /** `?rows=` of the address; 0 when the address does not say. */
  askedRows: number;
}) {
  const failed = failureFor(outcome, 'save-draft');
  const start = draftStart(quote);
  const { rules } = quote;
  const filled = start.requestLines.length;
  const rows = draftRowsShown(
    Math.max(filled, failed === undefined ? 0 : draftRowsSent(failed.values)),
    askedRows === 0 ? filled + 1 : askedRows,
    rules.maxLines,
  );
  const kit = useFormKit(
    quoteDraftFormSchema({
      rows,
      earliest: rules.earliestValidUntilDate,
      latest: rules.latestValidUntilDate,
    }),
    {
      failure: failed,
      accepted: acceptedFor(outcome, 'save-draft'),
      values: start.values,
    },
  );
  const draft = draftOf(quote);
  const source: readonly SourceLine[] =
    start.source === 'request'
      ? quote.items
      : ((draft ?? quote.revisions.find((revision) => revision.state === 'published'))?.lines ??
        []);

  return (
    <Section
      id="draft"
      title={`Write revision ${start.revisionNo}`}
      description={
        <p>
          {SOURCE_TEXT[start.source]} Nothing is sent to the buyer until the draft is published.
          Line amounts and the total are worked out when it is saved.
        </p>
      }
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="save-draft" labels={rowLabels(rows)}>
        <input type="hidden" name="basedOn" value={draft?.updatedAt ?? NO_DRAFT} readOnly />

        <div className="space-y-4">
          {Array.from({ length: rows }, (_, index) => {
            const row = index + 1;
            const line = source[index];
            const sku = failed?.values[draftField('sku', row)] ?? line?.sku;
            return (
              <DraftRow
                key={row}
                kit={kit}
                row={row}
                requestLine={
                  failed !== undefined
                    ? (failed.values[draftField('request', row)] ?? '')
                    : String(start.requestLines[index] ?? '')
                }
                line={line?.sku === sku ? line : undefined}
              />
            );
          })}
        </div>
        <p className="max-w-prose text-sm text-ink-muted">
          A line has a product code or a description, not both. A row left empty does not count.{' '}
          {rows < rules.maxLines ? (
            <>
              Save what you typed before you add rows.{' '}
              <Link
                to={`${adminQuotePath(quote.id)}?rows=${Math.min(rows + ROWS_ADDED, rules.maxLines)}#draft`}
                replace
                preventScrollReset
                state={KEEP_FOCUS}
                className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
              >
                Add rows
              </Link>
            </>
          ) : (
            `A quotation has at most ${rules.maxLines} lines.`
          )}
        </p>

        {start.methodGone !== null ? (
          <Alert tone="warning" title={`"${start.methodGone}" is no longer offered`}>
            <p>Choose another delivery method, or &quot;To be arranged&quot;.</p>
          </Alert>
        ) : null}
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label="Delivery"
            hint="With delivery to be arranged, an acceptance comes to staff and makes no order."
            {...kit.field('delivery')}
          >
            <option value="">Choose</option>
            <option value={TO_BE_ARRANGED}>To be arranged</option>
            {quote.deliveryMethods.map((method) => (
              <option key={method.code} value={method.code}>
                {method.demo ? `${method.name} (Demo)` : method.name}
              </option>
            ))}
          </Select>
          <TextInput
            label="Delivery charge, in rupees"
            hint="For the whole quotation. Leave empty when delivery is to be arranged."
            required={false}
            inputMode="decimal"
            autoComplete="off"
            {...kit.field('charge')}
          />
          <TextInput
            label="Can be accepted until"
            hint={`The last day, from ${formatDay(rules.earliestValidUntilDate)} to ${formatDay(rules.latestValidUntilDate)}: at most ${rules.maxValidityDays} days ahead.`}
            type="date"
            min={rules.earliestValidUntilDate}
            max={rules.latestValidUntilDate}
            {...kit.field('validUntil')}
          />
        </div>
        <Textarea
          label="Note to the buyer"
          hint={`Sent with the quotation. At most ${MAX_QUOTE_NOTE_LENGTH} characters.`}
          optional
          maxLength={MAX_QUOTE_NOTE_LENGTH}
          {...kit.field('noteToBuyer')}
        />
        <FormActions>
          <SubmitButton>Save draft</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

/** What the draft form is keyed by: it is drawn afresh when what is stored has changed. */
export function draftKey(quote: Pick<AdminQuote, 'revisions'>): string {
  return draftOf(quote)?.updatedAt ?? `${NO_DRAFT} ${quote.revisions.length}`;
}

/**
 * The draft as it is stored, as the buyer would see it, with the button that publishes it.
 * The button carries the draft's number and when it was last saved, so that a draft somebody
 * changed in between is not published unseen.
 */
export function SavedDraft({
  quote,
  csrfToken,
  outcome,
  mayWrite,
}: DraftProps & { mayWrite: boolean }) {
  const draft = draftOf(quote);
  if (draft === undefined) {
    // A refused "Publish" can find that the draft is gone: the reason still has to be read.
    return <Outcome failed={failureFor(outcome, 'publish')} />;
  }

  return (
    <Section
      id="saved-draft"
      title="The draft as saved"
      aside={draft.demo ? <Badge tone="demo">Demo</Badge> : undefined}
      description={`Revision ${draft.revisionNo}, saved ${formatDateTimeIST(draft.updatedAt)}${draft.preparedBy !== null ? ` by ${draft.preparedBy}` : ''}. The buyer has not been sent it.`}
    >
      <Outcome
        failed={failureFor(outcome, 'publish')}
        fallback="The draft could not be published"
      />
      <RevisionContent revision={draft} terms={quote.terms} heading="h3" />
      {mayWrite && quote.actions.publish ? (
        <div className="mt-5 border-t border-border pt-4">
          <h3 className="text-lg">Publish it</h3>
          <div className="mt-1 mb-3 max-w-prose space-y-2">
            <p>
              Publishing sends the buyer the draft exactly as it is shown here. Save first if you
              changed something in the form. A published revision cannot be changed.
            </p>
            <p data-testid="publish-consequence">
              {draft.delivery === null
                ? 'Delivery is to be arranged, so accepting this revision would make no order: it would come to staff for a follow-up.'
                : 'Accepting it would place an order if the store’s checkout can take every line, and would come to staff for a follow-up if not. This page says which as soon as the revision is published.'}
            </p>
          </div>
          <ActionButton
            csrfToken={csrfToken}
            intent="publish"
            variant="primary"
            fields={{ revisionNo: String(draft.revisionNo), draftUpdatedAt: draft.updatedAt }}
          >
            Publish revision {draft.revisionNo}
          </ActionButton>
        </div>
      ) : null}
    </Section>
  );
}
