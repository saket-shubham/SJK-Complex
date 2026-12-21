import {
  adminWarehouseListSchema,
  adminWarehouseSchema,
  idParamSchema,
  WAREHOUSE_STATUS_LABELS,
  WAREHOUSE_STATUSES,
  type AdminWarehouse,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { OnOffPill, Outcome } from '~/components/admin/catalogue';
import { FilterLinks, inventoryPages } from '~/components/admin/stock';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet, apiSend } from '~/lib/api.server';
import { warehouseFormSchema, warehouseNewFormSchema } from '~/lib/form-schemas';
import { acceptedFor, failureFor, successFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, failure, readForm, refused, rejected, success } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-warehouses';

const TITLE = 'Warehouses';
const LIST = { label: 'Inventory', to: '/admin/inventory' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireStaff(server, request, 'staff_inventory');
  const warehouses = await apiGet(server, '/admin/warehouses', adminWarehouseListSchema);
  const editing = idParamSchema.safeParse(new URL(request.url).searchParams.get('edit'));
  return data(
    { csrfToken, warehouses, editingId: editing.success ? editing.data : null },
    { status: warehouses.status === 'ok' ? 200 : 503 },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const form = await readForm(request);
  const { csrfToken } = form;

  if (form.intent === 'add') {
    const checked = checkForm(warehouseNewFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const result = await apiSend(server, {
      method: 'POST',
      path: '/admin/warehouses',
      body: checked.data,
      csrfToken,
      schema: adminWarehouseSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return success(form, `Warehouse ${result.data.code} has been added.`);
  }

  const warehouseId = idParamSchema.safeParse(form.fields.warehouseId);
  if (form.intent !== 'edit' || !warehouseId.success) {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }
  const checked = checkForm(warehouseFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'PATCH',
    path: `/admin/warehouses/${warehouseId.data}`,
    body: checked.data,
    csrfToken,
    schema: adminWarehouseSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return success(form, `Warehouse ${result.data.code} has been saved.`);
}

const COLUMNS: readonly Column<AdminWarehouse>[] = [
  {
    key: 'code',
    header: 'Code',
    rowHeader: true,
    nowrap: true,
    cell: (warehouse) => (
      <>
        <span className="font-mono">{warehouse.code}</span>
        {warehouse.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  { key: 'name', header: 'Name', cell: (warehouse) => warehouse.name },
  {
    key: 'pincode',
    header: 'PIN code',
    nowrap: true,
    cell: (warehouse) => <span className="font-mono">{warehouse.pincode}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    nowrap: true,
    cell: (warehouse) => (
      <OnOffPill on={warehouse.status === 'active'}>
        {WAREHOUSE_STATUS_LABELS[warehouse.status]}
      </OnOffPill>
    ),
  },
  {
    key: 'records',
    header: 'Stock records',
    align: 'right',
    cell: (warehouse) => warehouse.stockRecords,
  },
  {
    key: 'change',
    header: 'Change',
    nowrap: true,
    cell: (warehouse) => (
      <Link
        to={`/admin/inventory/warehouses?edit=${warehouse.id}#edit`}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
      >
        Change<span className="sr-only"> {warehouse.code}</span>
      </Link>
    ),
  },
];

interface FormProps {
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

const LABELS = { code: 'Code', name: 'Name', pincode: 'PIN code', status: 'Status' };

function EditWarehouse({
  warehouse,
  csrfToken,
  outcome,
}: FormProps & { warehouse: AdminWarehouse }) {
  const kit = useFormKit(warehouseFormSchema, {
    failure: failureFor(outcome, 'edit'),
    values: { name: warehouse.name, pincode: warehouse.pincode, status: warehouse.status },
  });

  return (
    <Section
      id="edit"
      title={`Change warehouse ${warehouse.code}`}
      description="The stock of a warehouse that is not in use counts for nothing in the store and cannot be held for an order. Its records and their history stay."
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="edit" labels={LABELS}>
        <input type="hidden" name="warehouseId" value={warehouse.id} readOnly />
        <TextInput label={LABELS.name} maxLength={100} autoComplete="off" {...kit.field('name')} />
        <TextInput
          label={LABELS.pincode}
          hint="Six digits."
          inputMode="numeric"
          maxLength={6}
          autoComplete="off"
          {...kit.field('pincode')}
        />
        <Select label={LABELS.status} {...kit.field('status')}>
          {WAREHOUSE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {WAREHOUSE_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <FormActions>
          <SubmitButton>Save warehouse</SubmitButton>
          <ButtonLink to="/admin/inventory/warehouses" variant="secondary">
            Cancel
          </ButtonLink>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

function AddWarehouse({ csrfToken, outcome }: FormProps) {
  const kit = useFormKit(warehouseNewFormSchema, {
    failure: failureFor(outcome, 'add'),
    accepted: acceptedFor(outcome, 'add'),
  });

  return (
    <Section
      title="Add a warehouse"
      description="A place the store keeps stock in. It is used for counting stock only; no customer sees it."
    >
      <ValidatedForm kit={kit} csrfToken={csrfToken} intent="add" labels={LABELS}>
        <TextInput
          label={LABELS.code}
          hint="2 to 20 capitals and digits, joined by single hyphens: MAIN, BLR-2. It cannot be changed later."
          maxLength={20}
          autoCapitalize="characters"
          spellCheck={false}
          autoComplete="off"
          {...kit.field('code')}
        />
        <TextInput label={LABELS.name} maxLength={100} autoComplete="off" {...kit.field('name')} />
        <TextInput
          label={LABELS.pincode}
          hint="Six digits."
          inputMode="numeric"
          maxLength={6}
          autoComplete="off"
          {...kit.field('pincode')}
        />
        <FormActions>
          <SubmitButton variant="secondary">Add warehouse</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </Section>
  );
}

export default function AdminWarehouses({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, warehouses, editingId } = loaderData;
  const saved = successFor(actionData, 'add') ?? successFor(actionData, 'edit');

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[LIST, { label: TITLE }]} title={TITLE}>
        <p>The places the store keeps stock in. Every stock record belongs to one of them.</p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks label="Pages of the inventory" items={inventoryPages('warehouses')} />
      </div>

      <div className="mt-6 space-y-6">
        {warehouses.status !== 'ok' ? (
          <ErrorState
            title="The warehouses could not be loaded"
            reference={warehouses.status === 'unavailable' ? warehouses.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <Outcome saved={saved} />
            <DataTable
              caption={`${warehouses.data.items.length} ${warehouses.data.items.length === 1 ? 'warehouse' : 'warehouses'}`}
              columns={COLUMNS}
              rows={warehouses.data.items}
              rowKey={(warehouse) => warehouse.id}
              empty="There are no warehouses yet."
            />
            {warehouses.data.items
              .filter(
                (warehouse) =>
                  warehouse.id === editingId && successFor(actionData, 'edit') === undefined,
              )
              .map((warehouse) => (
                // Keyed, so that choosing another warehouse fills the form afresh.
                <EditWarehouse
                  key={warehouse.id}
                  warehouse={warehouse}
                  csrfToken={csrfToken}
                  outcome={actionData}
                />
              ))}
            <AddWarehouse csrfToken={csrfToken} outcome={actionData} />
          </>
        )}
      </div>
    </>
  );
}
