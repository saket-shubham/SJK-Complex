import {
  IMPORT_ROW_OUTCOME_LABELS,
  IMPORT_ROW_OUTCOMES,
  IMPORT_STATUS_LABELS,
  importJobSchema,
  importRowsQuerySchema,
  type ImportJob,
  type ImportRow,
  type ImportRowOutcome,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { Outcome } from '~/components/admin/catalogue';
import { StatusPill, type Tone } from '~/components/status-pill';
import { buttonClasses, ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet, apiSend } from '~/lib/api.server';
import { idOf } from '~/lib/catalogue-admin.server';
import { failureFor, successFor } from '~/lib/form-state';
import { failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { formatDateTimeIST } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-import-job';

const TRAIL = [
  { label: 'Products', to: '/admin/catalogue' },
  { label: 'Import products', to: '/admin/catalogue/import' },
];
const PAGE_SIZE = 50;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: 'Checked file | Back office', indexable: false });
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const id = idOf(params.id);

  const asked = new URL(request.url).searchParams;
  const parsed = importRowsQuerySchema.safeParse({
    outcome: asked.get('outcome') ?? undefined,
    page: asked.get('page') ?? undefined,
  });
  const outcome = parsed.success ? parsed.data.outcome : undefined;
  const page = parsed.success ? parsed.data.page : 1;

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (outcome !== undefined) query.set('outcome', outcome);
  const job = await apiGet(server, `/admin/imports/${id}?${query}`, importJobSchema);
  if (job.status === 'not_found') notFound();
  return data(
    { csrfToken, job, outcome: outcome ?? null },
    { status: job.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const id = idOf(params.id);
  const form = await readForm(request);

  if (form.intent !== 'commit') {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }
  const result = await apiSend(server, {
    method: 'POST',
    path: `/admin/imports/${id}/commit`,
    csrfToken: form.csrfToken,
    schema: importJobSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  const made = result.data.createdCount;
  return success(
    form,
    `${made} ${made === 1 ? 'product has' : 'products have'} been created as ${made === 1 ? 'a draft' : 'drafts'}.`,
  );
}

const OUTCOME_TONES: Record<ImportRowOutcome, Tone> = {
  valid: 'neutral',
  rejected: 'danger',
  created: 'success',
};

const COLUMNS: readonly Column<ImportRow>[] = [
  { key: 'row', header: 'Row', rowHeader: true, align: 'right', cell: (row) => row.rowNumber },
  {
    key: 'outcome',
    header: 'Result',
    nowrap: true,
    cell: (row) => (
      <StatusPill tone={OUTCOME_TONES[row.outcome]}>
        {IMPORT_ROW_OUTCOME_LABELS[row.outcome]}
      </StatusPill>
    ),
  },
  {
    key: 'sku',
    header: 'Product code',
    nowrap: true,
    cell: (row) =>
      row.sku === null || row.sku === '' ? (
        <span className="text-ink-muted">None</span>
      ) : (
        <span className="font-mono">{row.sku}</span>
      ),
  },
  {
    key: 'title',
    header: 'Title',
    cell: (row) =>
      row.title === null || row.title === '' ? (
        <span className="text-ink-muted">None</span>
      ) : (
        row.title
      ),
  },
  {
    key: 'errors',
    header: 'Why it was rejected',
    cell: (row) =>
      row.errors.length === 0 ? (
        <span className="text-ink-muted">—</span>
      ) : (
        <ul className="space-y-1">
          {row.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ),
  },
];

function hrefFor(id: string, outcome: ImportRowOutcome | null, page: number): string {
  const query = new URLSearchParams();
  if (outcome !== null) query.set('outcome', outcome);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return `/admin/catalogue/import/${id}${text === '' ? '' : `?${text}`}`;
}

function Summary({ job }: { job: ImportJob }) {
  return (
    <DetailList
      items={[
        ['File', job.fileName],
        ['Checked', formatDateTimeIST(job.createdAt)],
        ['By', job.uploadedBy],
        ['Status', IMPORT_STATUS_LABELS[job.status]],
        ['Rows of products', job.rowCount],
        ['Rejected', job.rejectedCount],
        ...(job.committedAt === null
          ? ([
              ['Ready to import', job.validCount],
              ['Products the ready rows would make', job.productCount],
            ] as const)
          : ([
              ['Products created', job.createdCount],
              ['Imported', formatDateTimeIST(job.committedAt)],
            ] as const)),
      ]}
    />
  );
}

export default function AdminImportJob({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, job, outcome } = loaderData;

  if (job.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          root={ADMIN_ROOT}
          trail={[...TRAIL, { label: 'Checked file' }]}
          title="Checked file"
        />
        <div className="mt-6">
          <ErrorState
            title="This import could not be loaded"
            reference={job.status === 'unavailable' ? job.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const record = job.data;
  const waiting = record.status === 'previewed';
  // After an import the rows that were ready are "Imported"; before it nothing is.
  const filters: { value: ImportRowOutcome | null; label: string }[] = [
    { value: null, label: 'All rows' },
    ...IMPORT_ROW_OUTCOMES.filter((value) =>
      waiting ? value !== 'created' : value !== 'valid',
    ).map((value) => ({ value, label: IMPORT_ROW_OUTCOME_LABELS[value] })),
  ];

  return (
    <>
      <PageHeader
        variant="plain"
        root={ADMIN_ROOT}
        trail={[...TRAIL, { label: record.fileName }]}
        title={record.fileName}
        labels={
          <StatusPill tone={waiting ? 'warning' : 'success'}>
            {IMPORT_STATUS_LABELS[record.status]}
          </StatusPill>
        }
      />

      <div className="mt-6 space-y-6">
        <Section title="Result of the check">
          <Outcome
            saved={successFor(actionData, 'commit')}
            failed={failureFor(actionData, 'commit')}
            fallback="The file could not be imported"
          />
          <Summary job={record} />

          {record.rejectedCount > 0 ? (
            <div className="mt-4">
              <Alert
                tone="warning"
                title={`${record.rejectedCount} ${record.rejectedCount === 1 ? 'row was' : 'rows were'} rejected`}
              >
                <p>
                  Rejected rows are never imported. Download them with the reason beside each,
                  correct them and check the corrected file: it can be uploaded as it is.
                </p>
              </Alert>
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-3">
            {waiting && record.validCount > 0 ? (
              <ActionButton csrfToken={csrfToken} intent="commit" variant="primary">
                Import {record.productCount} {record.productCount === 1 ? 'product' : 'products'} as{' '}
                {record.productCount === 1 ? 'a draft' : 'drafts'}
              </ActionButton>
            ) : null}
            {record.rejectedCount > 0 ? (
              // A file to save, not a page: the browser must fetch it itself.
              <a
                href={`/admin/catalogue/import/${record.id}/rejected.csv`}
                download
                className={buttonClasses('secondary')}
              >
                Download the rejected rows
              </a>
            ) : null}
            <ButtonLink to="/admin/catalogue/import" variant="secondary">
              Check another file
            </ButtonLink>
          </div>
          {waiting && record.validCount === 0 ? (
            <p className="mt-4 max-w-prose text-ink-muted">
              No row passed the checks, so there is nothing to import.
            </p>
          ) : null}
          {!waiting ? (
            <p className="mt-4 max-w-prose text-ink-muted">
              The products are drafts. Find them under{' '}
              <Link to="/admin/catalogue?state=draft" className={TEXT_LINK}>
                Products, Draft
              </Link>{' '}
              to complete and publish them.
            </p>
          ) : null}
        </Section>

        <nav aria-label="Filter rows by result">
          <ul className="flex flex-wrap gap-2">
            {filters.map((filter) => {
              const current = filter.value === outcome;
              return (
                <li key={filter.label}>
                  <Link
                    to={hrefFor(record.id, filter.value, 1)}
                    aria-current={current ? 'page' : undefined}
                    className={`inline-flex min-h-11 items-center rounded-sm border px-3 font-semibold hover:bg-sunken ${
                      current ? 'border-ink bg-sunken' : 'border-border-strong bg-surface'
                    }`}
                  >
                    {filter.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <DataTable
          caption={`${record.rows.total} ${record.rows.total === 1 ? 'row' : 'rows'}${
            outcome === null ? '' : `: ${IMPORT_ROW_OUTCOME_LABELS[outcome]}`
          }`}
          columns={COLUMNS}
          rows={record.rows.items}
          rowKey={(row) => String(row.rowNumber)}
          empty="No row matches this filter."
        />
        <Pagination
          label="Rows"
          page={record.rows.page}
          pageCount={Math.max(1, Math.ceil(record.rows.total / record.rows.pageSize))}
          hrefFor={(page) => hrefFor(record.id, outcome, page)}
        />
      </div>
    </>
  );
}
