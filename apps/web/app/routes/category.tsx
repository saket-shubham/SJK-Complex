import { PRODUCT_SORTS, type SearchSort } from '@app/contracts';
import { data, Link } from 'react-router';
import { CategoryIllustration } from '~/components/catalogue/category-illustration';
import {
  ActiveFilters,
  FilterPanel,
  SortForm,
  type ListingContext,
} from '~/components/catalogue/listing-controls';
import { ComparisonUnderWay } from '~/components/catalogue/compare';
import { ProductGrid } from '~/components/catalogue/product-card';
import { PageStructuredData } from '~/components/catalogue/structured-data';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, EmptyState, ErrorState } from '~/components/ui/feedback';
import { Icon } from '~/components/ui/icon';
import { PageHeader, SectionHeading } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { dataOr } from '~/lib/api-result';
import {
  getAllCategories,
  getCategories,
  getCategory,
  getCategoryFilters,
  getProductList,
} from '~/lib/catalogue.server';
import { carryComparison, COMPARE_PARAM, comparisonParam, readComparison } from '~/lib/compare';
import {
  activeFilters,
  hasFilters,
  isPlain,
  listingHref,
  listingSummary,
  pageCountOf,
  readListingState,
  withoutFilters,
} from '~/lib/listing';
import { notFound } from '~/lib/not-found';
import { pictureNote } from '~/lib/pictures';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/category';

const CATEGORIES_CRUMB = { label: 'Categories', to: '/categories' };

/**
 * The orders a category offers. The first stands for the store's own order, in which the
 * products were added: it is what the list has when no order is asked for.
 */
const CATEGORY_SORTS: readonly SearchSort[] = ['relevance', ...PRODUCT_SORTS];
const STORE_ORDER = 'Store order';

export function meta({ loaderData, matches, params }: Route.MetaArgs): Route.MetaDescriptors {
  const category = loaderData?.category.status === 'ok' ? loaderData.category.data : undefined;
  // One address per category is for search engines: the list as a first visit shows it. A
  // filtered, sorted or later page is the same products again in another arrangement, so it
  // is kept out and, like every page that is, names no address of its own.
  const plain = loaderData?.plain !== false;
  return pageMeta(siteOf(matches), {
    title: category?.name ?? 'Category',
    description: category?.description,
    ...(plain ? { path: `/c/${params.category}` } : {}),
    indexable: category !== undefined && plain,
  });
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  // The visitor's choices are in the address, and only what is valid is read from it.
  const query = new URL(request.url).searchParams;
  const state = readListingState(query, CATEGORY_SORTS);
  const comparison = readComparison(query);
  const [category, products, filters, top, all] = await Promise.all([
    getCategory(server, params.category),
    getProductList(server, params.category, state),
    getCategoryFilters(server, params.category, state),
    getCategories(server),
    getAllCategories(server),
  ]);

  if (category.status === 'not_found') notFound();

  const others = dataOr(top, []).filter((other) => other.slug !== params.category);
  const everything = dataOr(all, []);
  // The parts of this category, and the category it is itself a part of.
  const subcategories = everything.filter((other) => other.parentSlug === params.category);
  const parentSlug = category.status === 'ok' ? category.data.parentSlug : null;
  const parent = everything.find((other) => other.slug === parentSlug) ?? null;
  const complete = category.status === 'ok' && products.status === 'ok' && filters.status === 'ok';
  return data(
    {
      category,
      products,
      filters,
      state,
      plain: isPlain(state) && comparison.length === 0,
      comparison,
      others,
      subcategories,
      parent,
    },
    { status: complete ? 200 : 503 },
  );
}

/**
 * A category: what it covers, its subcategories and the published products in it and in
 * them, a page at a time. The list can be narrowed by the specifications this category
 * filters by, by brand and by price, and put in another order; every choice is in the
 * address, so a filtered list can be linked to and the back button undoes one choice.
 */
export default function CategoryPage({ loaderData }: Route.ComponentProps) {
  const { category, products, filters, state, plain, comparison, others, subcategories, parent } =
    loaderData;

  if (category.status !== 'ok') {
    return (
      <>
        <PageHeader trail={[CATEGORIES_CRUMB, { label: 'Category' }]} title="Category" />
        <div className="page-width mt-8">
          <ErrorState
            title="This category could not be loaded"
            reference={category.status === 'unavailable' ? category.reference : undefined}
            actions={
              <ButtonLink to="/categories" variant="secondary">
                All categories
              </ButtonLink>
            }
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const { slug, name, description, includes } = category.data;
  const anyDemo = products.status === 'ok' && products.data.items.some((product) => product.demo);
  const listing: ListingContext = {
    path: `/c/${slug}`,
    fixed: { [COMPARE_PARAM]: comparisonParam(comparison) },
    state,
  };
  const narrowed = hasFilters(state);
  const chosen = filters.status === 'ok' ? activeFilters(state, filters.data).length : 0;
  const trail = [
    CATEGORIES_CRUMB,
    ...(parent === null ? [] : [{ label: parent.name, to: `/c/${parent.slug}` }]),
    { label: name },
  ];

  return (
    <>
      <PageStructuredData indexable={plain} path={`/c/${slug}`} trail={trail} />
      <PageHeader trail={trail} title={name}>
        <p>{description}</p>
      </PageHeader>

      <div className="page-width mt-8 grid gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="space-y-6 self-start">
          <aside aria-labelledby="covers" className="rounded-lg border border-border bg-surface">
            <div className="rounded-t-lg bg-sunken px-4 py-3">
              <CategoryIllustration slug={slug} className="mx-auto aspect-4/3 w-full max-w-40" />
            </div>
            <div className="p-4">
              <h2 id="covers" className="text-xl">
                What this category covers
              </h2>
              <ul className="mt-3 space-y-2">
                {includes.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Icon name="check" className="mt-0.5 size-5 text-ink-muted" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              {subcategories.length > 0 ? (
                <nav aria-labelledby="parts" className="mt-5 border-t border-border pt-4">
                  <h2 id="parts" className="text-xl">
                    In this category
                  </h2>
                  <ul className="mt-2">
                    {subcategories.map((part) => (
                      <li key={part.slug}>
                        <Link
                          to={carryComparison(`/c/${part.slug}`, comparison)}
                          className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
                        >
                          {part.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              ) : null}
            </div>
          </aside>
          {filters.status === 'ok' ? (
            <FilterPanel {...listing} filters={filters.data} chosen={chosen} />
          ) : (
            <Alert tone="warning" title="The filters could not be loaded">
              <p>The list below is complete. Try loading the page again to narrow it.</p>
            </Alert>
          )}
        </div>

        <section aria-labelledby="products" className="min-w-0">
          <SectionHeading id="products" title="Products">
            <p>
              {anyDemo
                ? 'Items marked "Demo" are samples: their names, codes and prices are made up. '
                : ''}
              {products.status === 'ok' ? pictureNote(products.data.items) : ''}
            </p>
          </SectionHeading>
          <div className="mt-4 empty:hidden">
            <ComparisonUnderWay comparison={comparison} />
          </div>
          {products.status === 'ok' && (products.data.total > 0 || narrowed) ? (
            <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <p className="font-semibold" data-testid="listing-summary">
                {listingSummary(state.page, products.data.items.length, products.data.total)}
                {narrowed ? ' with these filters' : ''}
              </p>
              <SortForm {...listing} sorts={CATEGORY_SORTS} ownOrderLabel={STORE_ORDER} />
            </div>
          ) : null}
          {filters.status === 'ok' ? (
            <div className="mt-4 empty:hidden">
              <ActiveFilters {...listing} filters={filters.data} />
            </div>
          ) : null}
          <div className="mt-6">
            {products.status !== 'ok' ? (
              <ErrorState
                heading="h3"
                title="The products could not be loaded"
                reference={products.status === 'unavailable' ? products.reference : undefined}
              >
                <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
              </ErrorState>
            ) : products.data.total === 0 && narrowed ? (
              <EmptyState
                heading="h3"
                title="No products match these filters"
                actions={
                  <ButtonLink
                    to={listingHref(listing.path, withoutFilters(state), listing.fixed)}
                    variant="secondary"
                  >
                    Clear filters
                  </ButtonLink>
                }
              >
                <p>Take a filter off, or clear them all to see every product of the category.</p>
              </EmptyState>
            ) : products.data.total === 0 ? (
              <EmptyState heading="h3" title="No products in this category yet" icon="document">
                <p>Products will appear here once they have been added and published.</p>
              </EmptyState>
            ) : products.data.items.length === 0 ? (
              <EmptyState
                heading="h3"
                title={`There is no page ${String(state.page)} of this list`}
                icon="document"
                actions={
                  <ButtonLink
                    to={listingHref(listing.path, { ...state, page: 1 }, listing.fixed)}
                    variant="secondary"
                  >
                    Go to the first page
                  </ButtonLink>
                }
              >
                <p>
                  The list has {pageCountOf(products.data.total)}{' '}
                  {pageCountOf(products.data.total) === 1 ? 'page' : 'pages'}.
                </p>
              </EmptyState>
            ) : (
              <ProductGrid
                products={products.data.items}
                heading="h3"
                comparison={comparison}
                leading
              />
            )}
          </div>
          {products.status === 'ok' ? (
            <div className="mt-8">
              <Pagination
                page={state.page}
                pageCount={pageCountOf(products.data.total)}
                hrefFor={(page) => listingHref(listing.path, { ...state, page }, listing.fixed)}
                label="Products"
              />
            </div>
          ) : null}
        </section>
      </div>

      {others.length > 0 ? (
        <section aria-labelledby="other-categories" className="page-width mt-12 md:mt-16">
          <h2 id="other-categories" className="text-2xl">
            Other categories
          </h2>
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
            {others.map((other) => (
              <li key={other.slug}>
                <Link
                  to={carryComparison(`/c/${other.slug}`, comparison)}
                  className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
                >
                  {other.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
