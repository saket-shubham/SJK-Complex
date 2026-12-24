import { MAX_QUOTE_LINE_TEXT_LENGTH, MAX_QUOTE_NOTE_LENGTH, type QuoteRules } from '@app/contracts';
import { Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge } from '~/components/ui/feedback';
import { Textarea, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import type { FormFailure } from '~/lib/form-state';
import { keepUnitsTogether } from '~/lib/format';
import { quoteRequestFormSchema, requestField } from '~/lib/quote-forms';
import type { PrefilledLine } from '~/lib/quotes';
import { useHydrated } from '~/lib/use-hydrated';
import { KEEP_FOCUS } from '~/site/navigation-state';

const LABELS: Record<string, string> = {
  deliveryPincode: 'Delivery PIN code',
  note: 'Note for the whole request',
};

interface QuoteRequestFormProps {
  rows: number;
  rules: Pick<QuoteRules, 'maxLines' | 'maxQuantity'>;
  prefilled: readonly PrefilledLine[];
  /** The address of this form with more rows. `null` when it has as many as allowed. */
  moreRows: string | null;
  csrfToken: string;
  failed: FormFailure | undefined;
}

/**
 * The request for a quotation: a row for each item, the PIN code and a note. Each row takes
 * a product code or a description. It has no field for a price: the store quotes one.
 */
export function QuoteRequestForm({
  rows,
  rules,
  prefilled,
  moreRows,
  csrfToken,
  failed,
}: QuoteRequestFormProps) {
  const hydrated = useHydrated();
  const values: Record<string, string> = {};
  const labels = { ...LABELS };
  const numbers = Array.from({ length: rows }, (_, index) => index + 1);
  for (const row of numbers) {
    const line = prefilled[row - 1];
    if (line !== undefined) {
      values[requestField('sku', row)] = line.sku;
      values[requestField('quantity', row)] = line.quantity;
    }
    labels[requestField('sku', row)] = `Item ${row}, product code`;
    labels[requestField('description', row)] = `Item ${row}, description`;
    labels[requestField('quantity', row)] = `Item ${row}, packs`;
    labels[requestField('note', row)] = `Item ${row}, note`;
  }
  const kit = useFormKit(quoteRequestFormSchema(rows), { failure: failed, values });

  return (
    <ValidatedForm kit={kit} csrfToken={csrfToken} labels={labels}>
      <p className="max-w-prose">
        Give a product code or describe the item, one or the other, and how many packs you need.
        Rows you leave empty do not count. A request has at most {rules.maxLines} items.
      </p>
      <ol className="space-y-4" data-testid="request-rows">
        {numbers.map((row) => {
          const line = prefilled[row - 1];
          return (
            <li key={row}>
              <fieldset className="rounded-lg border border-border bg-surface p-4">
                <legend className="px-1 font-semibold">Item {row}</legend>
                {line !== undefined && (line.name !== null || line.demo) ? (
                  <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                    {line.name !== null ? (
                      <span className="wrap-anywhere">
                        Filled in for you: {keepUnitsTogether(line.name)}
                      </span>
                    ) : null}
                    {line.demo ? <Badge tone="demo">Demo product</Badge> : null}
                  </p>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextInput
                    label="Product code"
                    required={false}
                    maxLength={40}
                    autoCapitalize="characters"
                    spellCheck={false}
                    {...kit.field(requestField('sku', row))}
                  />
                  <TextInput
                    label="Or a description"
                    required={false}
                    maxLength={MAX_QUOTE_LINE_TEXT_LENGTH}
                    {...kit.field(requestField('description', row))}
                  />
                  <TextInput
                    label="Packs"
                    required={false}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={rules.maxQuantity}
                    step={1}
                    {...kit.field(requestField('quantity', row))}
                  />
                  <TextInput
                    label="Note"
                    optional
                    maxLength={MAX_QUOTE_LINE_TEXT_LENGTH}
                    {...kit.field(requestField('note', row))}
                  />
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      {moreRows !== null ? (
        <p>
          <Link
            to={moreRows}
            replace
            preventScrollReset
            state={KEEP_FOCUS}
            className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
          >
            More rows
          </Link>
          {hydrated ? null : (
            <span className="block text-sm text-ink-muted">
              This loads the page again. Add the rows you need before you fill them in.
            </span>
          )}
        </p>
      ) : null}

      <div className="max-w-xs">
        <TextInput
          label="Delivery PIN code"
          hint="Six digits: where the goods are to go."
          inputMode="numeric"
          pattern="[1-9][0-9]{5}"
          title="A six-digit PIN code"
          maxLength={6}
          autoComplete="postal-code"
          {...kit.field('deliveryPincode')}
        />
      </div>
      <Textarea
        label="Note for the whole request"
        optional
        hint={`Anything the store should know. At most ${MAX_QUOTE_NOTE_LENGTH} characters.`}
        maxLength={MAX_QUOTE_NOTE_LENGTH}
        {...kit.field('note')}
      />
      <FormActions>
        <SubmitButton>Send the request</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}
