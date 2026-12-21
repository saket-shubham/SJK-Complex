import {
  IMPORT_ATTRIBUTE_PREFIX,
  IMPORT_COLUMNS,
  IMPORT_MAX_CHARACTERS,
  IMPORT_MAX_ROWS,
  IMPORT_REQUIRED_COLUMNS,
  IMPORT_STATUS_LABELS,
  importJobPageSchema,
  importJobSchema,
  importListQuerySchema,
  type ImportJobSummary,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { OnOffPill } from '~/components/admin/catalogue';
import { TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { FileInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DetailList, Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { importFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected } from '~/lib/forms.server';
import { formatDateTimeIST } from '~/lib/format';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-import';

const TITLE = 'Import products';
const LIST = { label: 'Products', to: '/admin/catalogue' };
const PAGE_SIZE = 25;

/** The file itself and the form's own overhead. A character can take more than one byte. */
const FORM_MAX_BYTES = IMPORT_MAX_CHARACTERS + 64 * 1024;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_catalogue');
  const asked = importListQuerySchema.safeParse({
    page: new URL(request.url).searchParams.get('page') ?? undefined,
  });
  const page = asked.success ? asked.data.page : 1;
  const imports = await apiGet(
    server,
    `/admin/imports?${new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })}`,
    importJobPageSchema,
  );
  return data({ csrfToken, imports }, { status: imports.status === 'ok' ? 200 : 503 });
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');
  const form = await readForm(request, { maxBytes: FORM_MAX_BYTES });

  const checked = checkForm(importFormSchema, form, { file: form.file('file') });
  if (!checked.ok) return rejected(checked.failure);
  const { file } = checked.data;

  // The file must be text in UTF-8. Anything else is refused here rather than read as
  // garbled titles.
  let content: string;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return rejected(
      failure(form, {
        fields: {
          file: 'The file is not text in UTF-8. Save it as "CSV UTF-8" and choose it again.',
        },
      }),
    );
  }

  const result = await apiSend(server, {
    method: 'POST',
    path: '/admin/imports',
    body: { fileName: file.name, content },
    csrfToken: form.csrfToken,
    schema: importJobSchema,
  });
  if (result.status !== 'ok') {
    return refused(server, form, result, { rename: { fileName: 'file', content: 'file' } });
  }
  return goTo(`/admin/catalogue/import/${result.data.id}`);
}

const COLUMNS: readonly Column<ImportJobSummary>[] = [
  {
    key: 'file',
    header: 'File',
    rowHeader: true,
    cell: (job) => (
      <Link to={`/admin/catalogue/import/${job.id}`} className={`${TEXT_LINK} wrap-anywhere`}>
        {job.fileName}
      </Link>
    ),
  },
  {
    key: 'uploaded',
    header: 'Uploaded',
    nowrap: true,
    cell: (job) => formatDateTimeIST(job.createdAt),
  },
  {
    key: 'by',
    header: 'By',
    cell: (job) => job.uploadedBy ?? <span className="text-ink-muted">Not recorded</span>,
  },
  { key: 'rows', header: 'Rows', align: 'right', cell: (job) => job.rowCount },
  { key: 'rejected', header: 'Rejected', align: 'right', cell: (job) => job.rejectedCount },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (job) => (
      <OnOffPill on={job.status === 'committed'}>{IMPORT_STATUS_LABELS[job.status]}</OnOffPill>
    ),
  },
];

const OPTIONAL_COLUMNS = IMPORT_COLUMNS.filter(
  (column) => !(IMPORT_REQUIRED_COLUMNS as readonly string[]).includes(column),
);

export default function AdminImport({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, imports } = loaderData;
  const kit = useFormKit(importFormSchema, { failure: failureFor(actionData) });

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[LIST, { label: TITLE }]} title={TITLE}>
        <p>
          Add many products at once from a spreadsheet saved as CSV. The file is checked first and
          nothing is created until you have seen the result.
        </p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        <Section
          title="How the file is read"
          description="One row is one size or pack. Rows with the same title and category become the sizes of one product."
        >
          <DetailList
            items={[
              [
                'Columns that must be there',
                <span key="required" className="font-mono font-normal">
                  {IMPORT_REQUIRED_COLUMNS.join(', ')}
                </span>,
              ],
              [
                'Columns that may be there',
                <span key="optional" className="font-mono font-normal">
                  {OPTIONAL_COLUMNS.join(', ')}
                </span>,
              ],
              [
                'Specifications',
                <span key="attributes" className="font-normal">
                  A column named <span className="font-mono">{IMPORT_ATTRIBUTE_PREFIX}</span> and
                  the specification's code, such as{' '}
                  <span className="font-mono">{IMPORT_ATTRIBUTE_PREFIX}material</span>. The codes
                  are listed on each category's page.
                </span>,
              ],
              [
                'Category and brand',
                <span key="names" className="font-normal">
                  The category by its address (<span className="font-mono">fasteners-fixings</span>
                  ), the brand by its name. Both must exist already.
                </span>,
              ],
              [
                'Price',
                <span key="price" className="font-normal">
                  In rupees for one pack, such as 240 or 240.50, with no symbol.
                </span>,
              ],
              [
                'Size of the file',
                <span key="size" className="font-normal">
                  At most {IMPORT_MAX_ROWS} rows and 1 MB.
                </span>,
              ],
            ]}
          />
          <ul className="mt-4 max-w-prose list-disc space-y-1 pl-5 text-ink-muted">
            <li>Every product is created as a draft. Nothing is published by an import.</li>
            <li>
              A product code that is already in the catalogue, or twice in the file, is rejected. So
              is a product that already exists: an import never changes what is there.
            </li>
            <li>A product is imported whole: one rejected row holds back its other rows too.</li>
          </ul>
        </Section>

        <Section title="Check a file">
          <ValidatedForm kit={kit} csrfToken={csrfToken} labels={{ file: 'CSV file' }} upload>
            <FileInput
              label="CSV file"
              hint="A file whose name ends in .csv, saved as UTF-8."
              accept=".csv,text/csv"
              {...kit.file('file')}
            />
            <FormActions>
              <SubmitButton>Check the file</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>

        {imports.status !== 'ok' ? (
          <ErrorState
            heading="h2"
            title="The earlier imports could not be loaded"
            reference={imports.status === 'unavailable' ? imports.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${imports.data.total} ${imports.data.total === 1 ? 'file' : 'files'} checked so far`}
              columns={COLUMNS}
              rows={imports.data.items}
              rowKey={(job) => job.id}
              empty="No file has been checked yet."
            />
            <Pagination
              label="Imports"
              page={imports.data.page}
              pageCount={Math.max(1, Math.ceil(imports.data.total / imports.data.pageSize))}
              hrefFor={(page) =>
                page > 1 ? `/admin/catalogue/import?page=${page}` : '/admin/catalogue/import'
              }
            />
          </>
        )}
      </div>
    </>
  );
}
