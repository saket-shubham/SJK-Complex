import {
  adminProductListQuerySchema,
  adminProductPageSchema,
  PUBLICATION_STATE_LABELS,
  PUBLICATION_STATES,
  type AdminProductSummary,
  type PublicationState,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import { PublicationPill } from '~/components/admin/catalogue';
import { Button, ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet } from '~/lib/api.server';
import { formatDateIST, keepUnitsTogether } from '~/lib/format';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-catalogue';

const TITLE = 'Products';
const PAGE_SIZE = 25;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');

  // A filter, search or page number that makes no sense is ignored, not an error: the list
  // is shown from its start.
  const params = new URL(request.url).searchParams;
  const asked = adminProductListQuerySchema.safeParse({
    state: params.get('state') ?? undefined,
    q: params.get('q') === null || params.get('q')?.trim() === '' ? undefined : params.get('q'),
    page: params.get('page') ?? undefined,
  });
  const state = asked.success ? asked.data.state : undefined;
  const q = asked.success ? asked.data.q : undefined;
  const page = asked.success ? asked.data.page : 1;

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (state !== undefined) query.set('state', state);
  if (q !== undefined) query.set('q', q);
  const products = await apiGet(
    server,
    `/admin/catalogue/products?${query}`,
    adminProductPageSchema,
  );
  return data(
    { products, state: state ?? null, q: q ?? '', deleted: params.get('notice') === 'deleted' },
    { status: products.status === 'ok' ? 200 : 503 },
  );
}

const COLUMNS: readonly Column<AdminProductSummary>[] = [
  {
    key: 'title',
    header: 'Product',
    rowHeader: true,
    cell: (product) => (
      <>
        <Link to={`/admin/catalogue/${product.id}`} className={TEXT_LINK}>
          {keepUnitsTogether(product.title)}
        </Link>
        {product.demo ? (
          <span className="ml-2">
            <Badge tone="demo">Demo product</Badge>
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'sku',
    header: 'First code',
    nowrap: true,
    cell: (product) =>
      product.firstSku === null ? (
        <span className="text-ink-muted">None yet</span>
      ) : (
        <span className="font-mono">{product.firstSku}</span>
      ),
  },
  { key: 'category', header: 'Category', cell: (product) => product.category.name },
  {
    key: 'state',
    header: 'State',
    nowrap: true,
    cell: (product) => <PublicationPill state={product.state} />,
  },
  { key: 'variants', header: 'Sizes', align: 'right', cell: (product) => product.variantCount },
  {
    key: 'changed',
    header: 'Changed',
    nowrap: true,
    cell: (product) => formatDateIST(product.updatedAt),
  },
];

function hrefFor(state: PublicationState | null, q: string, page: number): string {
  const query = new URLSearchParams();
  if (state !== null) query.set('state', state);
  if (q !== '') query.set('q', q);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? '/admin/catalogue' : `/admin/catalogue?${text}`;
}

export default function AdminCatalogue({ loaderData }: Route.ComponentProps) {
  const { products, state, q, deleted } = loaderData;
  const filters: { value: PublicationState | null; label: string }[] = [
    { value: null, label: 'All' },
    ...PUBLICATION_STATES.map((value) => ({ value, label: PUBLICATION_STATE_LABELS[value] })),
  ];

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Every product, whatever its state. Only a published product in a category that is shown
          appears in the store.
        </p>
      </PageHeader>

      {deleted ? (
        <div className="mt-6">
          <Alert tone="success" role="status" title="The product has been deleted." />
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-3">
        <ButtonLink to="/admin/catalogue/new">New product</ButtonLink>
        <ButtonLink to="/admin/catalogue/import" variant="secondary">
          Import from a file
        </ButtonLink>
      </div>

      <Form method="get" role="search" className="mt-6 flex max-w-xl flex-wrap items-end gap-3">
        {state !== null ? <input type="hidden" name="state" value={state} readOnly /> : null}
        <div className="min-w-0 flex-1">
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
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </Form>

      <nav aria-label="Filter by state" className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const current = filter.value === state;
            return (
              <li key={filter.label}>
                <Link
                  to={hrefFor(filter.value, q, 1)}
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

      <div className="mt-6 space-y-6">
        {products.status !== 'ok' ? (
          <ErrorState
            title="The products could not be loaded"
            reference={products.status === 'unavailable' ? products.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${products.data.total} ${products.data.total === 1 ? 'product' : 'products'}${
                state === null ? '' : `: ${PUBLICATION_STATE_LABELS[state]}`
              }${q === '' ? '' : `, matching "${q}"`}`}
              columns={COLUMNS}
              rows={products.data.items}
              rowKey={(product) => product.id}
              empty={
                q === '' && state === null
                  ? 'There are no products yet.'
                  : 'No product matches. Change the filter or what you searched for.'
              }
            />
            <Pagination
              label="Products"
              page={products.data.page}
              pageCount={Math.max(1, Math.ceil(products.data.total / products.data.pageSize))}
              hrefFor={(page) => hrefFor(state, q, page)}
            />
          </>
        )}
      </div>
    </>
  );
}
