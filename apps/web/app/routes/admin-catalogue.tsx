import {
  adminCategoryListSchema,
  adminProductPageSchema,
  PUBLICATION_STATE_LABELS,
  PUBLICATION_STATES,
  type AdminProductSummary,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { PublicationPill } from '~/components/admin/catalogue';
import { ListSearch } from '~/components/admin/lists';
import { EmptyList } from '~/components/admin/orders';
import { FilterLinks } from '~/components/admin/stock';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Select } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet } from '~/lib/api.server';
import { categoryLabel } from '~/lib/catalogue-admin.server';
import { formatDateIST, keepUnitsTogether } from '~/lib/format';
import { pageCountOf } from '~/lib/order-lists';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import {
  isNarrowed,
  listAddress,
  listApiQuery,
  listCaption,
  matching,
  readProductListState,
  type ProductListState,
} from '~/lib/staff-lists';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-catalogue';

const TITLE = 'Products';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'staff_catalogue');

  // A filter, a search or a page number that makes no sense is ignored, not an error.
  const params = new URL(request.url).searchParams;
  const chosen = readProductListState(params);
  const { page, ...choices } = chosen;
  const [products, categories] = await Promise.all([
    apiGet(
      server,
      `/admin/catalogue/products?${listApiQuery(choices, page)}`,
      adminProductPageSchema,
    ),
    apiGet(server, '/admin/categories', adminCategoryListSchema),
  ]);
  return data(
    {
      products,
      // Without the categories the list is still of use: only that filter is missing.
      categories:
        categories.status === 'ok'
          ? categories.data.items.map((category) => ({
              id: category.id,
              label: categoryLabel(category),
            }))
          : null,
      chosen,
      deleted: params.get('notice') === 'deleted',
    },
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

function hrefFor({ page, ...choices }: Partial<ProductListState> = {}): string {
  return listAddress('/admin/catalogue', choices, page);
}

export default function AdminCatalogue({ loaderData }: Route.ComponentProps) {
  const { products, categories, chosen, deleted } = loaderData;
  const { state, categoryId, q } = chosen;
  const category = categories?.find((choice) => choice.id === categoryId);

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

      <ListSearch
        label="Find by title or product code"
        q={q}
        maxLength={100}
        current={hrefFor(chosen)}
        keep={{ state, categoryId: categories === null ? categoryId : null }}
      >
        {categories !== null ? (
          <div className="min-w-0 basis-64">
            <Select
              label="In the category"
              name="categoryId"
              defaultValue={category?.id ?? ''}
              optional
            >
              <option value="">All</option>
              {categories.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </ListSearch>
      {categories === null ? (
        <p className="mt-3 text-sm text-ink-muted">
          The categories could not be loaded, so the list cannot be narrowed to one just now.
        </p>
      ) : null}

      <div className="mt-6">
        <FilterLinks
          label="Filter by state"
          items={[
            { to: hrefFor({ categoryId, q }), label: 'All', current: state === null },
            ...PUBLICATION_STATES.map((value) => ({
              to: hrefFor({ state: value, categoryId, q }),
              label: PUBLICATION_STATE_LABELS[value],
              current: state === value,
            })),
          ]}
        />
      </div>

      <div className="mt-6 space-y-6">
        {products.status !== 'ok' ? (
          <ErrorState
            title="The products could not be loaded"
            reference={products.status === 'unavailable' ? products.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : products.data.items.length === 0 ? (
          <EmptyList
            total={products.data.total}
            filtered={isNarrowed({ state, categoryId, q })}
            firstPage={hrefFor({ state, categoryId, q })}
            everything={hrefFor()}
            noMatch="No product matches"
            showAll="Show every product"
            nothing="There are no products yet"
          >
            <p>Add one by hand with “New product”, or several at once from a file.</p>
          </EmptyList>
        ) : (
          <>
            <DataTable
              caption={listCaption(
                products.data.total,
                ['product', 'products'],
                [
                  state === null ? null : PUBLICATION_STATE_LABELS[state],
                  categoryId === null ? null : `in ${category?.label ?? 'one category'}`,
                  matching(q),
                ],
              )}
              columns={COLUMNS}
              rows={products.data.items}
              rowKey={(product) => product.id}
            />
            <Pagination
              label="Products"
              page={products.data.page}
              pageCount={pageCountOf(products.data)}
              hrefFor={(page) => hrefFor({ ...chosen, page })}
            />
          </>
        )}
      </div>
    </>
  );
}
