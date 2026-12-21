import {
  adminStockListQuerySchema,
  adminStockPageSchema,
  adminWarehouseListSchema,
  type AdminStockRecord,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import {
  FilterLinks,
  inventoryPages,
  Sku,
  StockItemName,
  StockStatePill,
} from '~/components/admin/stock';
import { Button, ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet } from '~/lib/api.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-inventory';

const TITLE = 'Inventory';
const PAGE_SIZE = 25;

type StateFilter = 'low' | 'out';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_inventory');

  // A filter, search or page number that makes no sense is ignored, not an error: the list
  // is shown from its start. A box left empty is a box not used.
  const params = new URL(request.url).searchParams;
  const given = (name: string) => {
    const value = params.get(name);
    return value === null || value.trim() === '' ? undefined : value;
  };
  const asked = adminStockListQuerySchema.safeParse({
    q: given('q'),
    state: given('state'),
    warehouseId: given('warehouseId'),
    page: given('page'),
  });
  const state = asked.success ? asked.data.state : undefined;
  const q = asked.success ? asked.data.q : undefined;
  const warehouseId = asked.success ? asked.data.warehouseId : undefined;
  const page = asked.success ? asked.data.page : 1;

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (state !== undefined) query.set('state', state);
  if (q !== undefined) query.set('q', q);
  if (warehouseId !== undefined) query.set('warehouseId', warehouseId);

  const [stock, warehouses] = await Promise.all([
    apiGet(server, `/admin/inventory?${query}`, adminStockPageSchema),
    apiGet(server, '/admin/warehouses', adminWarehouseListSchema),
  ]);
  return data(
    {
      stock,
      // The list can be read without the names of the warehouses; only the filter needs them.
      warehouses: warehouses.status === 'ok' ? warehouses.data.items : [],
      state: state ?? null,
      q: q ?? '',
      warehouseId: warehouseId ?? '',
    },
    { status: stock.status === 'ok' ? 200 : 503 },
  );
}

const COLUMNS: readonly Column<AdminStockRecord>[] = [
  {
    key: 'item',
    header: 'Size or pack',
    rowHeader: true,
    cell: (record) => <StockItemName item={record.item} to={`/admin/inventory/${record.id}`} />,
  },
  {
    key: 'sku',
    header: 'Product code',
    nowrap: true,
    cell: (record) => <Sku>{record.item.sku}</Sku>,
  },
  {
    key: 'warehouse',
    header: 'Warehouse',
    nowrap: true,
    cell: (record) => (
      <>
        <span className="font-mono">{record.warehouse.code}</span>
        {record.warehouse.status === 'inactive' ? (
          <span className="text-ink-muted"> (not in use)</span>
        ) : null}
      </>
    ),
  },
  { key: 'onHand', header: 'In the warehouse', align: 'right', cell: (record) => record.onHand },
  { key: 'reserved', header: 'Held back', align: 'right', cell: (record) => record.reserved },
  {
    key: 'available',
    header: 'Can be sold',
    align: 'right',
    cell: (record) => <span className="font-semibold">{record.available}</span>,
  },
  {
    key: 'state',
    header: 'State',
    nowrap: true,
    cell: (record) => <StockStatePill state={record.state} />,
  },
];

function hrefFor(state: StateFilter | null, q: string, warehouseId: string, page: number): string {
  const query = new URLSearchParams();
  if (state !== null) query.set('state', state);
  if (q !== '') query.set('q', q);
  if (warehouseId !== '') query.set('warehouseId', warehouseId);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? '/admin/inventory' : `/admin/inventory?${text}`;
}

const STATE_WORDS: Record<StateFilter, string> = {
  low: 'running low',
  out: 'with none available',
};

export default function AdminInventory({ loaderData }: Route.ComponentProps) {
  const { stock, warehouses, state, q, warehouseId } = loaderData;
  const counts = stock.status === 'ok' ? stock.data.counts : null;
  const untracked = stock.status === 'ok' ? stock.data.untracked : 0;
  const filtered = q !== '' || state !== null || warehouseId !== '';

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          The packs of each size in each warehouse. What can be sold is what is in the warehouse
          less what is held back for orders that are not yet paid for.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks label="Pages of the inventory" items={inventoryPages('stock')} />
      </div>

      {untracked > 0 ? (
        <div className="mt-6">
          <Alert
            tone="info"
            title={`${untracked} ${untracked === 1 ? 'size on sale has' : 'sizes on sale have'} no stock record`}
          >
            <p>
              The store says nothing about the stock of a size without a record.{' '}
              <Link to="/admin/inventory/untracked" className={TEXT_LINK}>
                See the sizes without stock
              </Link>
            </p>
          </Alert>
        </div>
      ) : null}

      <div className="mt-6">
        <ButtonLink to="/admin/inventory/untracked#track">Start keeping stock of a size</ButtonLink>
      </div>

      <Form method="get" role="search" className="mt-6 flex max-w-3xl flex-wrap items-end gap-3">
        {state !== null ? <input type="hidden" name="state" value={state} readOnly /> : null}
        <div className="min-w-0 flex-1 basis-64">
          <TextInput
            label="Find by title or product code"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={100}
            optional
            autoComplete="off"
          />
        </div>
        {warehouses.length > 1 ? (
          <div className="min-w-0 basis-56">
            <Select label="Warehouse" name="warehouseId" defaultValue={warehouseId} optional>
              <option value="">All warehouses</option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code}: {warehouse.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </Form>

      <div className="mt-6">
        <FilterLinks
          label="Filter by state"
          items={[
            { to: hrefFor(null, q, warehouseId, 1), label: 'All', current: state === null },
            {
              to: hrefFor('low', q, warehouseId, 1),
              label: counts === null ? 'Low' : `Low (${counts.low})`,
              current: state === 'low',
            },
            {
              to: hrefFor('out', q, warehouseId, 1),
              label: counts === null ? 'None available' : `None available (${counts.out})`,
              current: state === 'out',
            },
          ]}
        />
      </div>

      <div className="mt-6 space-y-6">
        {stock.status !== 'ok' ? (
          <ErrorState
            title="The stock records could not be loaded"
            reference={stock.status === 'unavailable' ? stock.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${stock.data.total} ${stock.data.total === 1 ? 'stock record' : 'stock records'}${
                state === null ? '' : ` ${STATE_WORDS[state]}`
              }${q === '' ? '' : `, matching "${q}"`}`}
              columns={COLUMNS}
              rows={stock.data.items}
              rowKey={(record) => record.id}
              empty={
                filtered
                  ? 'No stock record matches. Change the filter or what you searched for.'
                  : 'No stock is kept yet. Add a warehouse, then start keeping stock of a size.'
              }
            />
            <Pagination
              label="Stock records"
              page={stock.data.page}
              pageCount={Math.max(1, Math.ceil(stock.data.total / stock.data.pageSize))}
              hrefFor={(page) => hrefFor(state, q, warehouseId, page)}
            />
          </>
        )}
      </div>
    </>
  );
}
