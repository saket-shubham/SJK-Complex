import type { ExportOffer } from '@app/contracts';
import { Form } from 'react-router';
import { Button, buttonClasses } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { Section } from '~/components/ui/section';
import { NO_FILTERS, reportFileHref, type ReportFilters } from '~/lib/reports';
import type { ReportOutcome } from '~/lib/reports.server';

const count = (rows: number) => rows.toLocaleString('en-IN');

/** What asking for a report came to: how many rows it has and the file, or why there is none. */
function ReportResult({
  offer,
  filters,
  outcome,
}: {
  offer: ExportOffer;
  filters: ReportFilters;
  outcome: ReportOutcome;
}) {
  if (outcome.status === 'refused') return null;
  const { answer } = outcome;
  if (answer.status !== 'ok') {
    return (
      <ErrorState
        heading="h3"
        title="The rows could not be counted"
        reference={answer.status === 'unavailable' ? answer.reference : undefined}
      >
        <p>No file was made. Try again in a moment.</p>
      </ErrorState>
    );
  }
  if (answer.data.status === 'too_many_rows') {
    return (
      <Alert tone="warning" role="status" title="There are too many rows for one file">
        <p>{answer.data.message}</p>
      </Alert>
    );
  }
  const { rowCount } = answer.data;
  return (
    <Alert
      tone="info"
      role="status"
      title={
        rowCount === 0
          ? 'No row fits what is chosen'
          : `The file would have ${count(rowCount)} ${rowCount === 1 ? 'row' : 'rows'}`
      }
    >
      {rowCount === 0 ? (
        <p>There is nothing to download. Choose other days or another status.</p>
      ) : (
        <p className="mt-2">
          {/* A file to save, not a page: the browser must fetch it itself. */}
          <a
            href={reportFileHref({ report: offer.report, filters })}
            download
            className={buttonClasses('primary')}
          >
            Download the file
            <span className="sr-only"> of the report {offer.label}</span>
          </a>
        </p>
      )}
    </Alert>
  );
}

interface ReportSectionProps {
  offer: ExportOffer;
  rowLimit: number;
  /** What was asked for, when it was this report. */
  asked: { filters: ReportFilters; outcome: ReportOutcome } | null;
}

/**
 * One report: what its file holds, the choices that narrow it, and what the last question
 * about it came to. The form is a plain GET form, so it works without scripts; it only counts
 * the rows, and the file is made when its link is opened.
 */
export function ReportSection({ offer, rowLimit, asked }: ReportSectionProps) {
  const filters = asked?.filters ?? NO_FILTERS;
  const problems = asked?.outcome.status === 'refused' ? asked.outcome.problems : {};

  return (
    <Section id={offer.report} title={offer.label} description={offer.contains}>
      <p className="max-w-prose text-sm text-ink-muted">
        A file holds at most {count(rowLimit)} rows.
        {offer.dateOf !== null ? ` The days choose by ${offer.dateOf}; both are counted.` : ''}
      </p>
      <Form
        // Keyed by what is filled in, so that the boxes follow the address.
        key={JSON.stringify(filters)}
        method="get"
        action={`/admin/reports#${offer.report}`}
        aria-label={offer.label}
        className="mt-4 flex max-w-4xl flex-wrap items-end gap-3"
      >
        <input type="hidden" name="report" value={offer.report} readOnly />
        {offer.dateOf !== null ? (
          <>
            <div className="min-w-0 basis-44">
              <TextInput
                label="First day"
                name="from"
                type="date"
                defaultValue={filters.from}
                error={problems.from}
                optional
              />
            </div>
            <div className="min-w-0 basis-44">
              <TextInput
                label="Last day"
                name="to"
                type="date"
                defaultValue={filters.to}
                error={problems.to}
                optional
              />
            </div>
          </>
        ) : null}
        <div className="min-w-0 basis-64">
          <Select
            label={offer.filter.label}
            name="status"
            defaultValue={
              offer.filter.options.some((option) => option.value === filters.status)
                ? filters.status
                : ''
            }
            error={problems.status}
            optional
          >
            <option value="">All</option>
            {offer.filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          Count the rows<span className="sr-only"> of the report {offer.label}</span>
        </Button>
      </Form>
      {asked !== null && asked.outcome.status !== 'refused' ? (
        <div className="mt-5">
          <ReportResult offer={offer} filters={filters} outcome={asked.outcome} />
        </div>
      ) : null}
    </Section>
  );
}
