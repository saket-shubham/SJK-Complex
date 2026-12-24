import {
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_SORTS,
  searchQuerySchema,
  slugSchema,
  type SearchResponse,
} from '@app/contracts';
import { data, Link, useNavigation } from 'react-router';
import {
  ActiveFilters,
  FilterPanel,
  SortForm,
  type ListingContext,
} from '~/components/catalogue/listing-controls';
import { ComparisonUnderWay } from '~/components/catalogue/compare';
import { ProductGrid, ProductGridSkeleton } from '~/components/catalogue/product-card';
import { SearchForm } from '~/components/layout/search-form';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, EmptyState, ErrorState } from '~/components/ui/feedback';
import { Icon } from '~/components/ui/icon';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { searchCatalogue } from '~/lib/catalogue.server';
import { carryComparison, COMPARE_PARAM, comparisonParam, readComparison } from '~/lib/compare';
import {
  activeFilters,
  hasFilters,
  listingHref,
  listingSummary,
  pageCountOf,
  readListingState,
  withoutFilters,
  type ListingState,
} from '~/lib/listing';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/search';

/** Search results are never for search engines: there is one page per thing anyone types. */
export function meta({ loaderData, matches }: Route.MetaArgs): Route.MetaDescriptors {
  const query = loaderData?.query ?? '';
  return pageMeta(siteOf(matches), {
    title: query === '' ? 'Search' : `Search: ${query}`,
    indexable: false,
  });
}

export async function loader({ context, request }: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  const typed = params.get('q') ?? '';
  // A control character is never part of a search: it is taken for a space, as a tab is.
  const query = typed
    .replace(/\p{Cc}+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  if (query === '') return { state: 'blank' as const, query };

  // The same rule the API applies, checked here first so the visitor gets a sentence and not
  // a failed request. What was typed is not echoed back: it is too long to be worth showing.
  if (!searchQuerySchema.safeParse({ q: query }).success) {
    return data({ state: 'too_long' as const, query: '' }, { status: 400 });
  }

  // The visitor's choices are in the address, and only what is valid is read from it.
  const choices = readListingState(params, SEARCH_SORTS);
  const chosen = params.get('category') ?? '';
  const category = slugSchema.safeParse(chosen).success ? chosen : undefined;

  const comparison = readComparison(params);

  const result = await searchCatalogue(context.get(serverContext), query, {
    category,
    state: choices,
  });
  if (result.status !== 'ok') {
    const reference = result.status === 'unavailable' ? result.reference : undefined;
    return data({ state: 'unavailable' as const, query, reference }, { status: 503 });
  }
  return { state: 'results' as const, query, found: result.data, choices, category, comparison };
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const BROWSE = (
  <ButtonLink to="/categories" variant="secondary">
    Browse categories
  </ButtonLink>
);

/** The search box again, on the page, for trying other words. */
function SearchAgain({ query }: { query: string }) {
  return (
    <div className="mx-auto mt-5 max-w-xl text-left text-ink">
      <SearchForm defaultQuery={query} tone="plain" label="Search again" compact />
    </div>
  );
}

interface ResultsProps {
  query: string;
  found: SearchResponse;
  choices: ListingState;
  category: string | undefined;
  comparison: readonly string[];
}

function Results({ query, found, choices, category, comparison }: ResultsProps) {
  const listing: ListingContext = {
    path: '/search',
    fixed: { q: query, category, [COMPARE_PARAM]: comparisonParam(comparison) },
    state: choices,
  };
  const withoutCategory = { ...listing.fixed, category: undefined };
  const narrowed = hasFilters(choices) || category !== undefined;
  const chosenCategory = found.filters.facets
    .find((facet) => facet.kind === 'category')
    ?.values.find((value) => value.selected);
  const chosen = activeFilters(choices, found.filters).length + (category === undefined ? 0 : 1);

  if (found.products.total === 0 && found.categories.length === 0 && !narrowed) {
    return (
      <EmptyState title={`No results for “${query}”`} actions={BROWSE}>
        <p>
          Check the spelling, or use fewer or more general words. The demo catalogue is small: a few
          sample products in each category.
        </p>
        <SearchAgain query={query} />
      </EmptyState>
    );
  }

  const anyDemo = found.products.items.some((product) => product.demo);
  const pageCount = pageCountOf(found.products.total);

  return (
    <div className="space-y-10">
      {found.correctedQuery !== null ? (
        <Alert tone="info" title={`Showing results for “${found.correctedQuery}”`} role="status">
          <p>
            Nothing matched “{query}” as it was typed, so the search looked for the nearest spelling
            among the words of the catalogue.
          </p>
        </Alert>
      ) : null}

      {found.categories.length > 0 ? (
        <section aria-labelledby="matching-categories">
          <h2 id="matching-categories" className="text-2xl">
            Categories
          </h2>
          <ul className="mt-3 flex flex-wrap gap-3">
            {found.categories.map((match) => (
              <li key={match.slug}>
                <Link
                  to={carryComparison(`/c/${match.slug}`, comparison)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-border-strong bg-surface px-4 font-semibold hover:bg-sunken"
                >
                  {match.name}
                  <Icon name="arrow-right" className="size-4 text-link" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {found.products.total > 0 || narrowed ? (
        <div className="grid gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="self-start">
            <FilterPanel {...listing} filters={found.filters} chosen={chosen} />
          </div>
          <section aria-labelledby="matching-products" className="min-w-0">
            <h2 id="matching-products" className="text-2xl">
              Products
            </h2>
            {anyDemo ? (
              <p className="mt-2 max-w-prose text-ink-muted">
                Demo products: names, codes and prices are made up.
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <p className="font-semibold" data-testid="listing-summary">
                {listingSummary(choices.page, found.products.items.length, found.products.total)}
                {narrowed ? ' with these filters' : ''}
              </p>
              <SortForm {...listing} sorts={SEARCH_SORTS} />
            </div>
            {narrowed ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {chosenCategory !== undefined ? (
                  <Link
                    to={listingHref('/search', { ...choices, attr: [], page: 1 }, withoutCategory)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-surface pr-3 pl-4 font-semibold hover:bg-sunken"
                  >
                    <span className="sr-only">Remove filter </span>
                    Category: {chosenCategory.label}
                    <Icon name="close" className="size-4 text-ink-muted" />
                  </Link>
                ) : null}
                <ActiveFilters {...listing} filters={found.filters} />
              </div>
            ) : null}
            <div className="mt-6">
              {found.products.total === 0 ? (
                <EmptyState
                  heading="h3"
                  title="No products match these filters"
                  actions={
                    <ButtonLink
                      to={listingHref('/search', withoutFilters(choices), withoutCategory)}
                      variant="secondary"
                    >
                      Clear filters
                    </ButtonLink>
                  }
                >
                  <p>Take a filter off, or clear them all to see every result for “{query}”.</p>
                </EmptyState>
              ) : found.products.items.length === 0 ? (
                <EmptyState
                  heading="h3"
                  title={`There is no page ${String(choices.page)} of these results`}
                  icon="document"
                  actions={
                    <ButtonLink
                      to={listingHref('/search', { ...choices, page: 1 }, listing.fixed)}
                      variant="secondary"
                    >
                      Go to the first page
                    </ButtonLink>
                  }
                >
                  <p>
                    The results have {pageCount} {pageCount === 1 ? 'page' : 'pages'}.
                  </p>
                </EmptyState>
              ) : (
                <div className="space-y-4">
                  <ComparisonUnderWay comparison={comparison} />
                  <ProductGrid
                    products={found.products.items}
                    heading="h3"
                    comparison={comparison}
                  />
                </div>
              )}
            </div>
            <div className="mt-8">
              <Pagination
                page={choices.page}
                pageCount={pageCount}
                hrefFor={(page) => listingHref('/search', { ...choices, page }, listing.fixed)}
                label="Search results"
              />
            </div>
          </section>
        </div>
      ) : null}

      <p className="max-w-prose text-ink-muted">
        Search looks at product names, codes, brands, categories and specification values. Every
        word must be found; a word may be the beginning of a longer one, and a plural also finds its
        singular.{' '}
        <Link to="/categories" className={TEXT_LINK}>
          Browse all categories
        </Link>
      </p>
    </div>
  );
}

export default function SearchPage({ loaderData }: Route.ComponentProps) {
  const navigation = useNavigation();
  // A new search is on its way: show the shape of results, not the old ones.
  const searching = navigation.state === 'loading' && navigation.location.pathname === '/search';
  const { query } = loaderData;

  return (
    <>
      <PageHeader
        trail={[{ label: 'Search' }]}
        title={query === '' ? 'Search' : `Search results for “${query}”`}
      >
        {loaderData.state === 'results' ? (
          <p>
            {count(loaderData.found.products.total, 'product', 'products')} and{' '}
            {count(loaderData.found.categories.length, 'category', 'categories')} matched.
          </p>
        ) : null}
      </PageHeader>

      <div className="page-width mt-8" aria-busy={searching}>
        {searching ? (
          <>
            <p role="status" className="mb-4 font-semibold">
              Searching…
            </p>
            <ProductGridSkeleton count={4} />
          </>
        ) : loaderData.state === 'blank' ? (
          <EmptyState title="What are you looking for?" actions={BROWSE}>
            <p>
              Type a product name, a product code or a category: for example “hinge”, “towel” or the
              demo product code “DEMO-FF-5001”.
            </p>
            <SearchAgain query="" />
          </EmptyState>
        ) : loaderData.state === 'too_long' ? (
          <div>
            <Alert tone="warning" title="That search is too long" role="alert">
              <p>Use {SEARCH_QUERY_MAX_LENGTH} characters or fewer, then search again.</p>
            </Alert>
            <SearchAgain query="" />
          </div>
        ) : loaderData.state === 'unavailable' ? (
          <ErrorState
            title="Search is not available right now"
            reference={loaderData.reference}
            actions={BROWSE}
          >
            <p>The catalogue service did not answer. Try the search again in a moment.</p>
          </ErrorState>
        ) : (
          <Results
            query={query}
            found={loaderData.found}
            choices={loaderData.choices}
            category={loaderData.category}
            comparison={loaderData.comparison}
          />
        )}
      </div>
    </>
  );
}
