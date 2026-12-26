import type { ListingFilters, ProductPage, SearchSort } from '@app/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '~/components/ui/button';
import { EmptyState } from '~/components/ui/feedback';
import { Icon } from '~/components/ui/icon';
import { Pagination } from '~/components/ui/pagination';
import {
  hasFilters,
  listingHref,
  listingSummary,
  pageCountOf,
  withoutFilters,
} from '~/lib/listing';
import { COMPARE_PARAM, readComparison } from '~/lib/compare';
import { ComparisonUnderWay } from './compare';
import { ActiveFilters, SortForm, type ListingContext } from './listing-controls';
import { ProductGrid } from './product-card';

interface ProductListProps extends ListingContext {
  products: ProductPage;
  /** The orders the list offers. The first is its own. */
  sorts: readonly SearchSort[];
  /** What the list's own order is called. */
  ownOrderLabel: string;
  /** What the list can be narrowed by. Left out for a list without filters. */
  filters?: ListingFilters;
  /** A line under the heading. */
  children?: ReactNode;
}

/**
 * The products of a brand or a collection: how many, the order, the filters that are on, the
 * cards and the pages. A category chosen from the filters is one of the page's own
 * parameters (`fixed.category`), as on the search page.
 */
export function ProductList({
  products,
  sorts,
  ownOrderLabel,
  filters,
  children,
  ...listing
}: ProductListProps) {
  const { path, fixed, state } = listing;
  const narrowed = hasFilters(state) || fixed.category !== undefined;
  const pageCount = pageCountOf(products.total);
  // The comparison under way is one of the page's own parameters, as the category is.
  const comparison = readComparison(
    new URLSearchParams({ [COMPARE_PARAM]: fixed[COMPARE_PARAM] ?? '' }),
  );
  const chosenCategory = filters?.facets
    .find((facet) => facet.kind === 'category')
    ?.values.find((value) => value.selected);

  return (
    <section aria-labelledby="products" className="min-w-0">
      <h2 id="products" className="text-2xl md:text-3xl">
        Products
      </h2>
      {children}
      <div className="mt-4 empty:hidden">
        <ComparisonUnderWay comparison={comparison} />
      </div>
      {products.total > 0 || narrowed ? (
        <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <p className="font-semibold" data-testid="listing-summary">
            {listingSummary(state.page, products.items.length, products.total)}
            {narrowed ? ' with these filters' : ''}
          </p>
          <SortForm {...listing} sorts={sorts} ownOrderLabel={ownOrderLabel} />
        </div>
      ) : null}
      {filters !== undefined && narrowed ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 empty:hidden">
          {chosenCategory !== undefined ? (
            // The specifications belong to the category, so they go when it goes.
            <Link
              to={listingHref(
                path,
                { ...state, attr: [], page: 1 },
                { ...fixed, category: undefined },
              )}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-surface pr-3 pl-4 font-semibold hover:bg-sunken"
            >
              <span className="sr-only">Remove filter </span>
              Category: {chosenCategory.label}
              <Icon name="close" className="size-4 text-ink-muted" />
            </Link>
          ) : null}
          <ActiveFilters {...listing} filters={filters} />
        </div>
      ) : null}
      <div className="mt-6">
        {products.total === 0 && narrowed ? (
          <EmptyState
            heading="h3"
            title="No products match these filters"
            actions={
              <ButtonLink
                to={listingHref(path, withoutFilters(state), { ...fixed, category: undefined })}
                variant="secondary"
              >
                Clear filters
              </ButtonLink>
            }
          >
            <p>Take a filter off, or clear them all to see every product of this list.</p>
          </EmptyState>
        ) : products.total === 0 ? (
          <EmptyState heading="h3" title="No products here at present" icon="document">
            <p>The products of this list are not in the store at present.</p>
          </EmptyState>
        ) : products.items.length === 0 ? (
          <EmptyState
            heading="h3"
            title={`There is no page ${String(state.page)} of this list`}
            icon="document"
            actions={
              <ButtonLink to={listingHref(path, { ...state, page: 1 }, fixed)} variant="secondary">
                Go to the first page
              </ButtonLink>
            }
          >
            <p>
              The list has {pageCount} {pageCount === 1 ? 'page' : 'pages'}.
            </p>
          </EmptyState>
        ) : (
          <ProductGrid products={products.items} heading="h3" comparison={comparison} leading />
        )}
      </div>
      <div className="mt-8">
        <Pagination
          page={state.page}
          pageCount={pageCount}
          hrefFor={(page) => listingHref(path, { ...state, page }, fixed)}
          label="Products"
        />
      </div>
    </section>
  );
}
