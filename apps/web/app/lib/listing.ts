import {
  MAX_FILTER_PRICE_MINOR,
  MAX_FILTER_VALUES,
  attributeFilterSchema,
  parseAttributeFilter,
  slugSchema,
  type ListingFilters,
  type Money,
  type SearchSort,
} from '@app/contracts';
import { formatMoney } from './format';

// A visitor's choices on a product list, kept in the page address: which filters are on,
// the order, and the page. Category pages and search results share all of it.
//
// The address is the only place the choices live. A link to a filtered list opens the same
// list, the back button undoes one choice at a time, and nothing depends on scripts: the
// filter panel is an ordinary form that sends these parameters.
//
//   sort        an order from the list the page accepts
//   brand       a brand's slug; may be repeated
//   attr        a specification filter, `code:value`; may be repeated
//   price_min   whole rupees
//   price_max   whole rupees
//   page        from 2 upwards; the first page has no parameter

export interface ListingState {
  /** `undefined` is the page's own order: the store's order, or best match for a search. */
  sort: SearchSort | undefined;
  brand: string[];
  attr: string[];
  /** Whole rupees. The API is asked in paise. */
  priceMin: number | undefined;
  priceMax: number | undefined;
  page: number;
}

/** The page size of every product list on the site. */
export const LIST_PAGE_SIZE = 24;

/** The highest page number read from an address. Nothing has this many pages. */
const MAX_PAGE = 10_000;
const MAX_PRICE_RUPEES = MAX_FILTER_PRICE_MINOR / 100;

export const SORT_LABELS: Record<SearchSort, string> = {
  relevance: 'Best match',
  name: 'Name, A to Z',
  price_asc: 'Price, low to high',
  price_desc: 'Price, high to low',
  newest: 'Newest first',
};

function wholeNumber(text: string | null, highest: number): number | undefined {
  if (text === null || !/^\d{1,9}$/.test(text.trim())) return undefined;
  const value = Number(text.trim());
  return value <= highest ? value : undefined;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)].slice(0, MAX_FILTER_VALUES);
}

/**
 * Reads the choices from an address. Anything that is not a valid choice is left out, so a
 * mistyped or stale address shows the list without that choice and never an error: only
 * values that pass the API's own schemas are ever sent to it.
 *
 * `sorts` are the orders this page offers. The first is its own order and is never kept.
 */
export function readListingState(
  params: URLSearchParams,
  sorts: readonly SearchSort[],
): ListingState {
  const sort = sorts.find((candidate) => candidate === params.get('sort'));
  const priceMin = wholeNumber(params.get('price_min'), MAX_PRICE_RUPEES);
  const priceMax = wholeNumber(params.get('price_max'), MAX_PRICE_RUPEES);
  const page = wholeNumber(params.get('page'), MAX_PAGE);
  return {
    sort: sort === sorts[0] ? undefined : sort,
    brand: unique(params.getAll('brand').filter((value) => slugSchema.safeParse(value).success)),
    attr: unique(
      params.getAll('attr').filter((value) => attributeFilterSchema.safeParse(value).success),
    ),
    priceMin,
    priceMax,
    page: page === undefined || page < 1 ? 1 : page,
  };
}

/** True when anything narrows the list. The order and the page do not. */
export function hasFilters(state: ListingState): boolean {
  return (
    state.brand.length > 0 ||
    state.attr.length > 0 ||
    state.priceMin !== undefined ||
    state.priceMax !== undefined
  );
}

/** True for the list as a first visit shows it: nothing chosen, first page. */
export function isPlain(state: ListingState): boolean {
  return !hasFilters(state) && state.sort === undefined && state.page === 1;
}

/**
 * The choices as the parameters of a page address. `fixed` are the page's own parameters
 * that come first and stay: the search text and the category of a search.
 */
export function listingParams(
  state: ListingState,
  fixed: Readonly<Record<string, string | undefined>> = {},
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(fixed)) {
    if (value !== undefined && value !== '') params.set(name, value);
  }
  if (state.sort !== undefined) params.set('sort', state.sort);
  for (const brand of state.brand) params.append('brand', brand);
  for (const attr of state.attr) params.append('attr', attr);
  if (state.priceMin !== undefined) params.set('price_min', String(state.priceMin));
  if (state.priceMax !== undefined) params.set('price_max', String(state.priceMax));
  if (state.page > 1) params.set('page', String(state.page));
  return params;
}

/** The address of a list with these choices. */
export function listingHref(
  path: string,
  state: ListingState,
  fixed: Readonly<Record<string, string | undefined>> = {},
): string {
  const query = listingParams(state, fixed).toString();
  return query === '' ? path : `${path}?${query}`;
}

/** The choices as the API takes them: prices in paise, and always a page and a page size. */
export function apiListingParams(state: ListingState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.sort !== undefined) params.set('sort', state.sort);
  for (const brand of state.brand) params.append('brand', brand);
  for (const attr of state.attr) params.append('attr', attr);
  if (state.priceMin !== undefined) params.set('priceMin', String(state.priceMin * 100));
  if (state.priceMax !== undefined) params.set('priceMax', String(state.priceMax * 100));
  params.set('page', String(state.page));
  params.set('pageSize', String(LIST_PAGE_SIZE));
  return params;
}

/** The same choices with no filter at all, on the first page. The order is kept. */
export function withoutFilters(state: ListingState): ListingState {
  return { ...state, brand: [], attr: [], priceMin: undefined, priceMax: undefined, page: 1 };
}

/** One filter that is on, with the choices that are left when it is taken off. */
export interface ActiveFilter {
  /** Unique among the filters of one list. */
  key: string;
  /** "Material: Brass", "Size: 100 mm", "From ₹100". */
  label: string;
  without: ListingState;
}

const rupees = (amount: number): Money => ({ amountMinor: amount * 100, currency: 'INR' });

/**
 * The filters that are on, in the order the panel shows them. Only what the API confirmed
 * is listed: a filter the list does not have is not in `filters` and so is not here.
 */
export function activeFilters(state: ListingState, filters: ListingFilters): ActiveFilter[] {
  const first = { ...state, page: 1 };
  const active: ActiveFilter[] = [];
  for (const facet of filters.facets) {
    if (facet.kind === 'category') continue;
    for (const value of facet.values) {
      if (!value.selected) continue;
      const shown = facet.unit === null ? value.label : `${value.label} ${facet.unit}`;
      active.push({
        key: `${facet.code}:${value.value}`,
        label: `${facet.label}: ${shown}`,
        without:
          facet.kind === 'brand'
            ? { ...first, brand: state.brand.filter((brand) => brand !== value.value) }
            : {
                ...first,
                attr: state.attr.filter((text) => {
                  const filter = parseAttributeFilter(text);
                  return !(filter.code === facet.code && filter.value === value.value);
                }),
              },
      });
    }
  }
  if (state.priceMin !== undefined) {
    active.push({
      key: 'price_min',
      label: `From ${formatMoney(rupees(state.priceMin))}`,
      without: { ...first, priceMin: undefined },
    });
  }
  if (state.priceMax !== undefined) {
    active.push({
      key: 'price_max',
      label: `Up to ${formatMoney(rupees(state.priceMax))}`,
      without: { ...first, priceMax: undefined },
    });
  }
  return active;
}

/** "Showing 25 to 31 of 31 products", "1 product", "No products". */
export function listingSummary(page: number, shown: number, total: number): string {
  if (total === 0) return 'No products';
  if (total === 1) return '1 product';
  if (shown === total) return `${String(total)} products`;
  const first = (page - 1) * LIST_PAGE_SIZE + 1;
  return `Showing ${String(first)} to ${String(first + shown - 1)} of ${String(total)} products`;
}

/** The number of pages of a list. At least one. */
export function pageCountOf(total: number): number {
  return Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
}
