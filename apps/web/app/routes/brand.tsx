import { PRODUCT_SORTS, slugSchema, type SearchSort } from '@app/contracts';
import { data } from 'react-router';
import { FilterPanel, type ListingContext } from '~/components/catalogue/listing-controls';
import { ProductList } from '~/components/catalogue/product-list';
import { PageStructuredData } from '~/components/catalogue/structured-data';
import { ButtonLink } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { getBrandPage } from '~/lib/brands.server';
import { COMPARE_PARAM, comparisonParam, readComparison } from '~/lib/compare';
import { activeFilters, isPlain, readListingState } from '~/lib/listing';
import { notFound } from '~/lib/not-found';
import { pictureNote } from '~/lib/pictures';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/brand';

const BRANDS_CRUMB = { label: 'Brands', to: '/brands' };

/** The orders a brand's list offers. The first stands for the store's own order. */
const BRAND_SORTS: readonly SearchSort[] = ['relevance', ...PRODUCT_SORTS];

/** One address per real brand is for search engines: its list as a first visit shows it. */
function isIndexable({ found, plain }: Route.ComponentProps['loaderData']): boolean {
  return found.status === 'ok' && !found.data.brand.demo && plain;
}

export function meta({ loaderData, matches }: Route.MetaArgs): Route.MetaDescriptors {
  const brand = loaderData?.found.status === 'ok' ? loaderData.found.data.brand : undefined;
  const indexable = loaderData !== undefined && isIndexable(loaderData);
  return pageMeta(siteOf(matches), {
    title: brand?.name ?? 'Brand',
    ...(brand !== undefined
      ? { description: `Hardware by ${brand.name} in the store, with the price of each pack.` }
      : {}),
    ...(indexable && brand !== undefined ? { path: `/brands/${brand.slug}` } : {}),
    indexable,
  });
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const query = new URL(request.url).searchParams;
  // The visitor's choices are in the address, and only what is valid is read from it. The
  // brand is the page itself, so one named in the address as a filter means nothing here.
  const state = { ...readListingState(query, BRAND_SORTS), brand: [] };
  const chosen = query.get('category') ?? '';
  const category = slugSchema.safeParse(chosen).success ? chosen : undefined;

  const comparison = readComparison(query);

  const found = await getBrandPage(context.get(serverContext), params.slug, { category, state });
  if (found.status === 'not_found') notFound();
  return data(
    {
      found,
      state,
      category,
      comparison,
      plain: isPlain(state) && category === undefined && comparison.length === 0,
    },
    { status: found.status === 'ok' ? 200 : 503 },
  );
}

/**
 * One brand's products, a page at a time, with the controls of every other product list. The
 * categories its products are in come first; the specifications to narrow by follow once a
 * category is chosen.
 */
export default function BrandPage({ loaderData }: Route.ComponentProps) {
  const { found, state, category, comparison } = loaderData;

  if (found.status !== 'ok') {
    return (
      <>
        <PageHeader trail={[BRANDS_CRUMB, { label: 'Brand' }]} title="Brand" />
        <div className="page-width mt-8">
          <ErrorState
            title="This brand could not be loaded"
            reference={found.status === 'unavailable' ? found.reference : undefined}
            actions={
              <ButtonLink to="/brands" variant="secondary">
                All brands
              </ButtonLink>
            }
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const { brand, products, filters } = found.data;
  const path = `/brands/${brand.slug}`;
  const trail = [BRANDS_CRUMB, { label: brand.name }];
  const listing: ListingContext = {
    path,
    fixed: { category, [COMPARE_PARAM]: comparisonParam(comparison) },
    state,
  };
  const chosen = activeFilters(state, filters).length + (category === undefined ? 0 : 1);
  const anyDemo = brand.demo || products.items.some((product) => product.demo);

  return (
    <>
      <PageStructuredData
        indexable={isIndexable(loaderData)}
        path={path}
        trail={trail}
        list={{ name: brand.name, products: products.items }}
      />
      <PageHeader
        trail={trail}
        title={brand.name}
        labels={brand.demo ? <Badge tone="demo">Demo</Badge> : undefined}
      >
        <p>
          {brand.demo
            ? 'A sample brand: its name and its products are made up.'
            : `The products of ${brand.name} in the store.`}
        </p>
      </PageHeader>

      <div className="page-width mt-8 grid gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="self-start">
          <FilterPanel {...listing} filters={filters} chosen={chosen} />
        </div>
        <ProductList
          {...listing}
          products={products}
          filters={filters}
          sorts={BRAND_SORTS}
          ownOrderLabel="Store order"
        >
          <p className="mt-2 max-w-prose text-ink-muted">
            {anyDemo
              ? 'Items marked "Demo" are samples: their names, codes and prices are made up. '
              : ''}
            {pictureNote(products.items)}
          </p>
        </ProductList>
      </div>
    </>
  );
}
