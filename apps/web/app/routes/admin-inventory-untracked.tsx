import {
  adminStockRecordSchema,
  adminWarehouseListSchema,
  skuSchema,
  untrackedListQuerySchema,
  untrackedPageSchema,
  type AdminWarehouse,
  type UntrackedItem,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import { FilterLinks, inventoryPages, Sku, StockItemName } from '~/components/admin/stock';
import { Button, ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { FormActions, SubmitButton, useFormKit, ValidatedForm } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { Section } from '~/components/ui/section';
import { DataTable, type Column } from '~/components/ui/table';
import { goTo } from '~/lib/answers';
import { apiGet, apiSend } from '~/lib/api.server';
import { stockTrackFormSchema } from '~/lib/form-schemas';
import { failureFor, type FormOutcome } from '~/lib/form-state';
import { checkForm, readForm, refused, rejected } from '~/lib/forms.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-inventory-untracked';

const TITLE = 'Sizes without stock';
const LIST = { label: 'Inventory', to: '/admin/inventory' };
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
  const asked = untrackedListQuerySchema.safeParse({ q: given('q'), page: given('page') });
  const q = asked.success ? asked.data.q : undefined;
  const page = asked.success ? asked.data.page : 1;
  // The code a "Start keeping stock" link carries, to fill the form with.
  const chosen = skuSchema.safeParse(given('sku'));

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (q !== undefined) query.set('q', q);
  const [sizes, warehouses] = await Promise.all([
    apiGet(server, `/admin/inventory/untracked?${query}`, untrackedPageSchema),
    apiGet(server, '/admin/warehouses', adminWarehouseListSchema),
  ]);
  const loaded = sizes.status === 'ok' && warehouses.status === 'ok';
  return data(
    { csrfToken, sizes, warehouses, q: q ?? '', sku: chosen.success ? chosen.data : '' },
    { status: loaded ? 200 : 503 },
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');
  const form = await readForm(request);

  const checked = checkForm(stockTrackFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const result = await apiSend(server, {
    method: 'POST',
    path: '/admin/inventory',
    body: checked.data,
    csrfToken: form.csrfToken,
    schema: adminStockRecordSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo(`/admin/inventory/${result.data.id}?notice=tracked`);
}

const COLUMNS: readonly Column<UntrackedItem>[] = [
  {
    key: 'item',
    header: 'Size or pack',
    rowHeader: true,
    cell: (item) => <StockItemName item={item} />,
  },
  { key: 'sku', header: 'Product code', nowrap: true, cell: (item) => <Sku>{item.sku}</Sku> },
  {
    key: 'track',
    header: 'Stock',
    nowrap: true,
    cell: (item) => (
      <Link
        to={`/admin/inventory/untracked?sku=${encodeURIComponent(item.sku)}#track`}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
      >
        Start keeping stock<span className="sr-only"> of {item.sku}</span>
      </Link>
    ),
  },
];

const LABELS = {
  sku: 'Product code',
  warehouseId: 'Warehouse',
  openingQuantity: 'Packs in the warehouse now',
  lowStockThreshold: 'Low-stock level',
};

interface TrackProps {
  csrfToken: string;
  sku: string;
  warehouses: readonly AdminWarehouse[];
  outcome: FormOutcome | undefined;
}

function TrackForm({ csrfToken, sku, warehouses, outcome }: TrackProps) {
  const inUse = warehouses.filter((warehouse) => warehouse.status === 'active');
  const kit = useFormKit(stockTrackFormSchema, {
    failure: failureFor(outcome),
    values: {
      sku,
      warehouseId: inUse.length === 1 ? (inUse[0]?.id ?? '') : '',
      openingQuantity: '0',
      lowStockThreshold: '0',
    },
  });

  if (inUse.length === 0) {
    return (
      <>
        <p className="max-w-prose">
          Stock is kept in a warehouse, and there is none in use. Add one first.
        </p>
        <div className="mt-4">
          <ButtonLink to="/admin/inventory/warehouses" variant="secondary">
            Warehouses
          </ButtonLink>
        </div>
      </>
    );
  }

  return (
    <ValidatedForm kit={kit} csrfToken={csrfToken} labels={LABELS}>
      <TextInput
        label={LABELS.sku}
        hint="The code of the size or pack, as on its product page. A size can have a record in each warehouse."
        maxLength={40}
        autoCapitalize="characters"
        spellCheck={false}
        autoComplete="off"
        {...kit.field('sku')}
      />
      <Select label={LABELS.warehouseId} {...kit.field('warehouseId')}>
        <option value="">Choose a warehouse</option>
        {inUse.map((warehouse) => (
          <option key={warehouse.id} value={warehouse.id}>
            {warehouse.code}: {warehouse.name}
          </option>
        ))}
      </Select>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextInput
          label={LABELS.openingQuantity}
          hint="Count them. 0 if there are none yet."
          inputMode="numeric"
          autoComplete="off"
          {...kit.field('openingQuantity')}
        />
        <TextInput
          label={LABELS.lowStockThreshold}
          hint="The record is marked low at this many or fewer. 0 for never."
          inputMode="numeric"
          autoComplete="off"
          {...kit.field('lowStockThreshold')}
        />
      </div>
      <FormActions>
        <SubmitButton>Start keeping stock</SubmitButton>
      </FormActions>
    </ValidatedForm>
  );
}

function hrefFor(q: string, page: number): string {
  const query = new URLSearchParams();
  if (q !== '') query.set('q', q);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? '/admin/inventory/untracked' : `/admin/inventory/untracked?${text}`;
}

export default function AdminInventoryUntracked({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, sizes, warehouses, q, sku } = loaderData;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[LIST, { label: TITLE }]} title={TITLE}>
        <p>
          Sizes of published products that are on sale and have no stock record in any warehouse.
          The store says nothing about their stock, and they cannot be held for an order.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks label="Pages of the inventory" items={inventoryPages('untracked')} />
      </div>

      <Form method="get" role="search" className="mt-6 flex max-w-xl flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <TextInput
            label="Find by product code"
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

      <div className="mt-6 space-y-6">
        {sizes.status !== 'ok' ? (
          <ErrorState
            title="The sizes could not be loaded"
            reference={sizes.status === 'unavailable' ? sizes.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${sizes.data.total} ${sizes.data.total === 1 ? 'size' : 'sizes'} without stock${
                q === '' ? '' : `, matching "${q}"`
              }`}
              columns={COLUMNS}
              rows={sizes.data.items}
              rowKey={(item) => item.sku}
              empty={
                q === ''
                  ? 'Every size on sale has a stock record.'
                  : 'No size without stock matches what you searched for.'
              }
            />
            <Pagination
              label="Sizes without stock"
              page={sizes.data.page}
              pageCount={Math.max(1, Math.ceil(sizes.data.total / sizes.data.pageSize))}
              hrefFor={(page) => hrefFor(q, page)}
            />
          </>
        )}

        <Section
          id="track"
          title="Start keeping stock of a size"
          description="This opens a stock record with the number of packs you count now. Every later change is made on the record, with a reason, and kept in its history."
        >
          {warehouses.status !== 'ok' ? (
            <ErrorState
              heading="h3"
              title="The warehouses could not be loaded"
              reference={warehouses.status === 'unavailable' ? warehouses.reference : undefined}
            >
              <p>Try loading the page again in a moment.</p>
            </ErrorState>
          ) : (
            // Keyed, so that choosing another size fills the form afresh.
            <TrackForm
              key={sku}
              csrfToken={csrfToken}
              sku={sku}
              warehouses={warehouses.data.items}
              outcome={actionData}
            />
          )}
        </Section>
      </div>
    </>
  );
}
