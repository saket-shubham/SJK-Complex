import {
  adminSupplierDetailSchema,
  SUPPLIER_STATUS_LABELS,
  SUPPLIER_STATUSES,
  supplierListQuerySchema,
  supplierPageSchema,
  type AdminSupplier,
  type SupplierStatus,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import { FilterLinks } from '~/components/admin/stock';
import { SupplierFields, SUPPLIER_LABELS, SupplierStatusPill } from '~/components/admin/supplier';
import { Button, TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { supplierFormSchema } from '~/lib/form-schemas';
import { failureFor } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { formatDateIST } from '~/lib/format';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-suppliers';

const TITLE = 'Suppliers';
const PAGE_SIZE = 25;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_inventory');

  const params = new URL(request.url).searchParams;
  const given = (name: string) => {
    const value = params.get(name);
    return value === null || value.trim() === '' ? undefined : value;
  };
  const asked = supplierListQuerySchema.safeParse({
    q: given('q'),
    status: given('status'),
    page: given('page'),
  });
  const status = asked.success ? asked.data.status : undefined;
  const q = asked.success ? asked.data.q : undefined;
  const page = asked.success ? asked.data.page : 1;

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status !== undefined) query.set('status', status);
  if (q !== undefined) query.set('q', q);
  const suppliers = await apiGet(server, `/admin/suppliers?${query}`, supplierPageSchema);
  return data(
    { csrfToken, suppliers, status: status ?? null, q: q ?? '' },
    { status: suppliers.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const form = await readForm(request);

  const checked = checkForm(supplierFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/admin/suppliers',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: adminSupplierDetailSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo(`/admin/suppliers/${result.data.id}?notice=created`);
}

const COLUMNS: readonly Column<AdminSupplier>[] = [
  {
    key: 'name',
    header: 'Supplier',
    rowHeader: true,
    cell: (supplier) => (
      <Link to={`/admin/suppliers/${supplier.id}`} className={TEXT_LINK}>
        {supplier.name}
      </Link>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (supplier) => <SupplierStatusPill status={supplier.status} />,
  },
  { key: 'items', header: 'Sizes supplied', align: 'right', cell: (supplier) => supplier.items },
  {
    key: 'changed',
    header: 'Changed',
    nowrap: true,
    cell: (supplier) => formatDateIST(supplier.updatedAt),
  },
];

function hrefFor(status: SupplierStatus | null, q: string, page: number): string {
  const query = new URLSearchParams();
  if (status !== null) query.set('status', status);
  if (q !== '') query.set('q', q);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? '/admin/suppliers' : `/admin/suppliers?${text}`;
}

export default function AdminSuppliers({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, suppliers, status, q } = loaderData;
  const kit = useFormKit(supplierFormSchema, { failure: failureFor(actionData) });

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          The firms the store buys from. A supplier is a record for buying: it has no account, sells
          nothing in the store and is shown to no customer.
        </p>
      </PageHeader>

      <Form method="get" role="search" className="mt-6 flex max-w-xl flex-wrap items-end gap-3">
        {status !== null ? <input type="hidden" name="status" value={status} readOnly /> : null}
        <div className="min-w-0 flex-1">
          <TextInput
            label="Find by name"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={100}
            optional
            autoComplete="off"
          />
        </div>
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </Form>

      <div className="mt-6">
        <FilterLinks
          label="Filter by status"
          items={[
            { to: hrefFor(null, q, 1), label: 'All', current: status === null },
            ...SUPPLIER_STATUSES.map((value) => ({
              to: hrefFor(value, q, 1),
              label: SUPPLIER_STATUS_LABELS[value],
              current: status === value,
            })),
          ]}
        />
      </div>

      <div className="mt-6 space-y-6">
        {suppliers.status !== 'ok' ? (
          <ErrorState
            title="The suppliers could not be loaded"
            reference={suppliers.status === 'unavailable' ? suppliers.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${suppliers.data.total} ${suppliers.data.total === 1 ? 'supplier' : 'suppliers'}${
                status === null ? '' : `: ${SUPPLIER_STATUS_LABELS[status]}`
              }${q === '' ? '' : `, matching "${q}"`}`}
              columns={COLUMNS}
              rows={suppliers.data.items}
              rowKey={(supplier) => supplier.id}
              empty={
                q === '' && status === null
                  ? 'There are no suppliers yet.'
                  : 'No supplier matches. Change the filter or what you searched for.'
              }
              narrow
            />
            <Pagination
              label="Suppliers"
              page={suppliers.data.page}
              pageCount={Math.max(1, Math.ceil(suppliers.data.total / suppliers.data.pageSize))}
              hrefFor={(page) => hrefFor(status, q, page)}
            />
          </>
        )}

        <Section
          id="add"
          title="Add a supplier"
          description="A new supplier waits for an administrator's approval. Until then it cannot be put down as supplying anything."
        >
          <ValidatedForm kit={kit} csrfToken={csrfToken} labels={SUPPLIER_LABELS}>
            <SupplierFields kit={kit} />
            <FormActions>
              <SubmitButton variant="secondary">Add supplier</SubmitButton>
            </FormActions>
          </ValidatedForm>
        </Section>
      </div>
    </>
  );
}
