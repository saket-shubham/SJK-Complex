import { COLLECTION_CHOSEN_BY_TEXT, PRODUCT_SORTS, type SearchSort } from '@app/contracts';
import { data } from 'react-router';
import { ProductList } from '~/components/catalogue/product-list';
import { PageStructuredData } from '~/components/catalogue/structured-data';
import { ButtonLink } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { getCollectionPage } from '~/lib/collections.server';
import { COMPARE_PARAM, comparisonParam, readComparison } from '~/lib/compare';
import { isPlain, readListingState, withoutFilters } from '~/lib/listing';
import { notFound } from '~/lib/not-found';
import { pictureNote } from '~/lib/pictures';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/collection';

const COLLECTIONS_CRUMB = { label: 'Collections', to: '/collections' };

/** The orders a collection offers. The first stands for the order staff gave the products. */
const COLLECTION_SORTS: readonly SearchSort[] = ['relevance', ...PRODUCT_SORTS];

/** One address per real collection is for search engines: its list as a first visit shows it. */
function isIndexable({ found, plain }: Route.ComponentProps['loaderData']): boolean {
  return found.status === 'ok' && !found.data.collection.demo && plain;
}

export function meta({ loaderData, matches }: Route.MetaArgs): Route.MetaDescriptors {
  const collection =
    loaderData?.found.status === 'ok' ? loaderData.found.data.collection : undefined;
  const indexable = loaderData !== undefined && isIndexable(loaderData);
  return pageMeta(siteOf(matches), {
    title: collection?.title ?? 'Collection',
    ...(collection !== undefined ? { description: collection.summary } : {}),
    ...(indexable && collection !== undefined ? { path: `/collections/${collection.slug}` } : {}),
    indexable,
  });
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  // An order and a page number are read from the address. A collection has no filters, so
  // one named there means nothing.
  const query = new URL(request.url).searchParams;
  const read = readListingState(query, COLLECTION_SORTS);
  const comparison = readComparison(query);
  const state = { ...withoutFilters(read), page: read.page };
  const found = await getCollectionPage(context.get(serverContext), params.slug, state);
  if (found.status === 'not_found') notFound();
  return data(
    { found, state, comparison, plain: isPlain(state) && comparison.length === 0 },
    { status: found.status === 'ok' ? 200 : 503 },
  );
}

/** One collection: the job it is for, who chose its products, and the products. */
export default function CollectionPage({ loaderData }: Route.ComponentProps) {
  const { found, state, comparison } = loaderData;

  if (found.status !== 'ok') {
    return (
      <>
        <PageHeader trail={[COLLECTIONS_CRUMB, { label: 'Collection' }]} title="Collection" />
        <div className="page-width mt-8">
          <ErrorState
            title="This collection could not be loaded"
            reference={found.status === 'unavailable' ? found.reference : undefined}
            actions={
              <ButtonLink to="/collections" variant="secondary">
                All collections
              </ButtonLink>
            }
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const { collection, products } = found.data;
  const path = `/collections/${collection.slug}`;
  const trail = [COLLECTIONS_CRUMB, { label: collection.title }];
  const anyDemo = products.items.some((product) => product.demo);

  return (
    <>
      <PageStructuredData
        indexable={isIndexable(loaderData)}
        path={path}
        trail={trail}
        list={{ name: collection.title, products: products.items }}
      />
      <PageHeader
        trail={trail}
        title={collection.title}
        labels={collection.demo ? <Badge tone="demo">Demo</Badge> : undefined}
      >
        <p className="wrap-anywhere">{collection.summary}</p>
      </PageHeader>

      <div className="page-width mt-8">
        <ProductList
          path={path}
          fixed={{ [COMPARE_PARAM]: comparisonParam(comparison) }}
          state={state}
          products={products}
          sorts={COLLECTION_SORTS}
          ownOrderLabel="Collection order"
        >
          <p className="mt-2 max-w-prose text-ink-muted">
            <span data-testid="chosen-by">{COLLECTION_CHOSEN_BY_TEXT}</span>{' '}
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
