import type { Facet, ListingFilters, SearchSort } from '@app/contracts';
import { useId, type FormEvent, type ReactNode } from 'react';
import { Form, Link } from 'react-router';
import { Button, TEXT_LINK } from '~/components/ui/button';
import { Select, TextInput } from '~/components/ui/field';
import { Icon } from '~/components/ui/icon';
import { formatMoney } from '~/lib/format';
import {
  SORT_LABELS,
  activeFilters,
  hasFilters,
  listingHref,
  withoutFilters,
  type ListingState,
} from '~/lib/listing';

// The controls of a product list: the filter panel, the order, and the filters that are on.
// Category pages and search results use the same ones.
//
// Each is an ordinary GET form or a link, so everything works before the page's scripts have
// loaded and without them, and every choice ends up in the page address (see lib/listing.ts).

/** What a list page hands to each control. */
export interface ListingContext {
  /** The page the forms and links lead to: `/c/fasteners-fixings` or `/search`. */
  path: string;
  /** Parameters of the page itself that every link and form must keep: `q`, `category`. */
  fixed: Readonly<Record<string, string | undefined>>;
  state: ListingState;
}

/** The page's own parameters as hidden fields, so that a form does not drop them. */
function Kept({ values }: { values: Readonly<Record<string, string | undefined>> }) {
  return (
    <>
      {Object.entries(values).map(([name, value]) =>
        value === undefined || value === '' ? null : (
          <input key={name} type="hidden" name={name} value={value} />
        ),
      )}
    </>
  );
}

const CHOICE = 'flex min-h-11 cursor-pointer items-center gap-3';
const BOX = 'size-6 shrink-0 accent-ink';

/** "(3)" to the eye and "3 products" to a screen reader, which would read brackets badly. */
function Count({ count }: { count: number }) {
  return (
    <>
      <span aria-hidden="true" className="text-sm text-ink-muted">
        ({count})
      </span>
      <span className="sr-only">
        {count} {count === 1 ? 'product' : 'products'}
      </span>
    </>
  );
}

function FacetGroup({
  legend,
  children,
  long,
}: {
  legend: string;
  children: ReactNode;
  long: boolean;
}) {
  return (
    <fieldset className="border-t border-border pt-4">
      <legend className="float-left w-full font-heading text-lg font-semibold">{legend}</legend>
      {/* A long list scrolls inside its own box. The tick boxes in it take keyboard focus,
          which is what makes the box reachable without a mouse. */}
      <div className={`clear-both pt-1 ${long ? 'max-h-72 overflow-y-auto pl-1 -ml-1 pr-1' : ''}`}>
        {children}
      </div>
    </fieldset>
  );
}

/** A brand or a specification: tick any number of values. */
function CheckFacet({ facet }: { facet: Facet }) {
  const name = facet.kind === 'brand' ? 'brand' : 'attr';
  return (
    <FacetGroup legend={facet.label} long={facet.values.length > 8}>
      {facet.values.map((value) => (
        <label key={value.value} className={CHOICE}>
          <input
            type="checkbox"
            name={name}
            value={facet.kind === 'brand' ? value.value : `${facet.code}:${value.value}`}
            defaultChecked={value.selected}
            className={BOX}
          />
          <span>
            {value.label}
            {facet.unit === null ? '' : ` ${facet.unit}`} <Count count={value.count} />
          </span>
        </label>
      ))}
    </FacetGroup>
  );
}

/** The categories of search results: one at a time, or all of them. */
function CategoryFacet({ facet }: { facet: Facet }) {
  const anyChosen = facet.values.some((value) => value.selected);
  return (
    <FacetGroup legend={facet.label} long={facet.values.length > 8}>
      <label className={CHOICE}>
        <input type="radio" name="category" value="" defaultChecked={!anyChosen} className={BOX} />
        <span>All categories</span>
      </label>
      {facet.values.map((value) => (
        <label key={value.value} className={CHOICE}>
          <input
            type="radio"
            name="category"
            value={value.value}
            defaultChecked={value.selected}
            className={BOX}
          />
          <span>
            {value.label} <Count count={value.count} />
          </span>
        </label>
      ))}
    </FacetGroup>
  );
}

type FormField = HTMLInputElement | HTMLSelectElement;

/**
 * Leaves the fields that say nothing out of what a form sends, so that the address holds
 * only what was chosen: a price left empty, "All categories", the list's own order. They are
 * switched off for the moment the form is read and on again at once. Without scripts they
 * are sent as they are (`price_min=`, `sort=relevance`), which the page reads as no choice.
 */
function leaveOut(
  event: FormEvent<HTMLFormElement>,
  saysNothing: (field: FormField) => boolean,
): void {
  const fields = event.currentTarget.querySelectorAll<FormField>('input[name], select[name]');
  const silent = [...fields].filter((field) => !field.disabled && saysNothing(field));
  for (const field of silent) field.disabled = true;
  setTimeout(() => {
    for (const field of silent) field.disabled = false;
  }, 0);
}

const isEmpty = (field: FormField): boolean => field.value.trim() === '';

interface FilterFormProps extends ListingContext {
  filters: ListingFilters;
}

/**
 * The filter panel: the brands and specification values that occur in this list, each with
 * the number of products it would leave, and a price range. Nothing is applied until the
 * visitor presses the button, so ticking a box never moves the page under them.
 */
export function FilterForm({ path, fixed, state, filters }: FilterFormProps) {
  const categoryFacet = filters.facets.find((facet) => facet.kind === 'category');
  const checkFacets = filters.facets.filter((facet) => facet.kind !== 'category');
  // The category is a field of this form where the list has categories to choose from.
  const kept = categoryFacet === undefined ? fixed : { ...fixed, category: undefined };
  const range = filters.priceRange;
  const priced = range !== null && range.min.amountMinor !== range.max.amountMinor;
  const showPrice = priced || state.priceMin !== undefined || state.priceMax !== undefined;

  if (categoryFacet === undefined && checkFacets.length === 0 && !showPrice) {
    return <p className="text-ink-muted">This list has nothing to filter by.</p>;
  }

  return (
    // A list that changed must show its own ticks, not the ones the visitor left behind.
    <Form
      method="get"
      action={path}
      key={listingHref(path, state, fixed)}
      onSubmit={(event) => {
        leaveOut(event, isEmpty);
      }}
      className="space-y-4"
    >
      <Kept values={kept} />
      {state.sort === undefined ? null : <input type="hidden" name="sort" value={state.sort} />}
      {categoryFacet === undefined ? null : <CategoryFacet facet={categoryFacet} />}
      {checkFacets.map((facet) => (
        <CheckFacet key={facet.code} facet={facet} />
      ))}
      {showPrice ? (
        <fieldset className="border-t border-border pt-4">
          <legend className="float-left w-full font-heading text-lg font-semibold">
            Price of one pack
          </legend>
          <div className="clear-both grid grid-cols-2 items-end gap-3 pt-2">
            <TextInput
              label="From ₹"
              name="price_min"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              autoComplete="off"
              defaultValue={state.priceMin ?? ''}
              optional
            />
            <TextInput
              label="To ₹"
              name="price_max"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              autoComplete="off"
              defaultValue={state.priceMax ?? ''}
              optional
            />
          </div>
          {range !== null ? (
            <p className="mt-2 text-sm text-ink-muted">
              {range.min.amountMinor === range.max.amountMinor
                ? `Every price here is ${formatMoney(range.min)}.`
                : `Prices here run from ${formatMoney(range.min)} to ${formatMoney(range.max)}.`}{' '}
              Whole rupees. The price is that of the first size of each product.
            </p>
          ) : null}
        </fieldset>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-4">
        <Button type="submit" variant="secondary">
          Apply filters
        </Button>
        {hasFilters(state) ? (
          <Link
            to={listingHref(path, withoutFilters(state), fixed)}
            className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
          >
            Clear filters
          </Link>
        ) : null}
      </div>
    </Form>
  );
}

/**
 * The filter panel as the page lays it out: always open beside the list on a wide screen,
 * and folded behind one line above the list on a narrow one. The form is there twice and
 * only one copy is ever displayed, so a screen reader and the keyboard meet it once.
 */
export function FilterPanel(props: FilterFormProps & { chosen: number }) {
  const headingId = useId();
  return (
    <>
      {/* A new list folds the panel again, so that the products it leaves are what is seen. */}
      <details
        key={listingHref(props.path, props.state, props.fixed)}
        className="group rounded-lg border border-border bg-surface lg:hidden"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-semibold [&::-webkit-details-marker]:hidden">
          <span>
            Filters
            {props.chosen > 0 ? (
              <span className="font-normal text-ink-muted"> ({props.chosen} on)</span>
            ) : null}
          </span>
          <Icon name="chevron-down" className="size-5 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-border p-4">
          <FilterForm {...props} />
        </div>
      </details>
      <section
        aria-labelledby={headingId}
        className="hidden rounded-lg border border-border bg-surface p-4 lg:block"
      >
        <h2 id={headingId} className="mb-4 text-xl">
          Filters
        </h2>
        <FilterForm {...props} />
      </section>
    </>
  );
}

interface SortFormProps extends ListingContext {
  /** The orders this list offers. The first is the page's own order. */
  sorts: readonly SearchSort[];
  /** What the page's own order is called: "Store order" for a category. */
  ownOrderLabel?: string;
}

/** The order of the list: a choice and a button, carrying the filters that are on. */
export function SortForm({ path, fixed, state, sorts, ownOrderLabel }: SortFormProps) {
  const [own, ...others] = sorts;
  return (
    <Form
      method="get"
      action={path}
      key={state.sort ?? 'own'}
      onSubmit={(event) => {
        leaveOut(event, (field) => field.name === 'sort' && field.value === own);
      }}
      className="flex items-end gap-2"
    >
      <Kept values={fixed} />
      {state.brand.map((brand) => (
        <input key={brand} type="hidden" name="brand" value={brand} />
      ))}
      {state.attr.map((attr) => (
        <input key={attr} type="hidden" name="attr" value={attr} />
      ))}
      {state.priceMin === undefined ? null : (
        <input type="hidden" name="price_min" value={state.priceMin} />
      )}
      {state.priceMax === undefined ? null : (
        <input type="hidden" name="price_max" value={state.priceMax} />
      )}
      <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
        <Select label="Order" name="sort" defaultValue={state.sort ?? own}>
          {own === undefined ? null : (
            <option value={own}>{ownOrderLabel ?? SORT_LABELS[own]}</option>
          )}
          {others.map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </Select>
      </div>
      <Button type="submit" variant="secondary">
        Sort
      </Button>
    </Form>
  );
}

/** The filters that are on, each as a link that takes it off again. */
export function ActiveFilters({
  path,
  fixed,
  state,
  filters,
}: ListingContext & { filters: ListingFilters }) {
  const active = activeFilters(state, filters);
  if (active.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-sans text-base font-semibold">Filters on:</h3>
      <ul className="contents">
        {active.map((filter) => (
          <li key={filter.key}>
            <Link
              to={listingHref(path, filter.without, fixed)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-surface pr-3 pl-4 font-semibold hover:bg-sunken"
            >
              <span className="sr-only">Remove filter </span>
              {filter.label}
              <Icon name="close" className="size-4 text-ink-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <Link
        to={listingHref(path, withoutFilters(state), fixed)}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center px-1`}
      >
        Clear filters
      </Link>
    </div>
  );
}
