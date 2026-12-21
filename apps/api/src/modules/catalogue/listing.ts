import {
  parseAttributeFilter,
  type AttributeDataType,
  type Facet,
  type FacetValue,
  type ListingFilters,
  type ProductSort,
  type SearchSort,
} from '@app/contracts';
import { displayValue } from './attributes.js';

// Filters, facets and sorting of a product list. Nothing here touches the database: the
// service loads the products the public may see, as the lean rows below, and these plain
// functions decide which of them a visitor's choices leave and in what order.
//
// Two rules carry everything:
//   - Values of one filter widen the list (steel or brass); different filters narrow it
//     (steel or brass, and 100 mm).
//   - The count beside a value is what the list would hold with that value chosen and every
//     other filter left as it is. So a count is never a promise the next click breaks.

/** A specification of a category that its lists can be narrowed by. */
export interface FacetDefinition {
  code: string;
  label: string;
  dataType: AttributeDataType;
  unit: string | null;
  allowedValues: readonly string[];
  sortOrder: number;
}

/** What filtering and sorting need to know about one product. */
export interface ListingRow {
  id: string;
  title: string;
  /** When the product first became public, or was made if that is not recorded. */
  listedAt: Date;
  /** The category the product is filed under. */
  categorySlug: string;
  /** The category of the top level the product belongs to: its own, or its category's parent. */
  topCategory: { slug: string; name: string };
  brand: { slug: string; name: string } | null;
  /**
   * The price a card shows, in paise: that of the first size on sale. `null` for an item
   * sold by quotation only, which has no price to sort or filter by.
   */
  priceMinor: number | null;
  /**
   * Specification values as the store shows them, by code: the product's own and those of
   * every size on sale. A product sold in 300 mm and 450 mm has both under `size_mm`.
   */
  values: ReadonlyMap<string, ReadonlySet<string>>;
}

/** Adds the values of one set of stored specifications to a row's values. */
export function collectValues(
  into: Map<string, Set<string>>,
  attributes: Readonly<Record<string, unknown>>,
): void {
  for (const [code, raw] of Object.entries(attributes)) {
    const value = displayValue(raw);
    if (value === undefined) continue;
    const known = into.get(code);
    if (known === undefined) into.set(code, new Set([value]));
    else known.add(value);
  }
}

/** A visitor's choices, as the query string gave them. */
export interface ListingChoice {
  brand: readonly string[];
  attr: readonly string[];
  priceMin?: number | undefined;
  priceMax?: number | undefined;
}

interface Selection {
  brands: ReadonlySet<string>;
  /** Chosen values by specification code. Only codes the list can be narrowed by. */
  attributes: ReadonlyMap<string, ReadonlySet<string>>;
  priceMin: number | undefined;
  priceMax: number | undefined;
}

function readChoice(choice: ListingChoice, definitions: readonly FacetDefinition[]): Selection {
  const known = new Set(definitions.map((definition) => definition.code));
  const attributes = new Map<string, Set<string>>();
  for (const text of choice.attr) {
    const { code, value } = parseAttributeFilter(text);
    // A filter the list does not have (an old link, another category's specification) is
    // left out, so the visitor sees products, not an empty page with nothing to switch off.
    if (!known.has(code)) continue;
    const chosen = attributes.get(code);
    if (chosen === undefined) attributes.set(code, new Set([value]));
    else chosen.add(value);
  }
  return {
    brands: new Set(choice.brand),
    attributes,
    priceMin: choice.priceMin,
    priceMax: choice.priceMax,
  };
}

function passesBrand(row: ListingRow, selection: Selection): boolean {
  return (
    selection.brands.size === 0 || (row.brand !== null && selection.brands.has(row.brand.slug))
  );
}

function passesAttribute(row: ListingRow, code: string, chosen: ReadonlySet<string>): boolean {
  const values = row.values.get(code);
  if (values === undefined) return false;
  for (const value of chosen) if (values.has(value)) return true;
  return false;
}

function passesPrice(row: ListingRow, selection: Selection): boolean {
  if (selection.priceMin === undefined && selection.priceMax === undefined) return true;
  // An item with no price cannot be within a price range.
  if (row.priceMinor === null) return false;
  if (selection.priceMin !== undefined && row.priceMinor < selection.priceMin) return false;
  if (selection.priceMax !== undefined && row.priceMinor > selection.priceMax) return false;
  return true;
}

/** True when a row passes every filter, except the one named in `skip`. */
function passes(row: ListingRow, selection: Selection, skip?: string): boolean {
  if (skip !== 'brand' && !passesBrand(row, selection)) return false;
  if (skip !== 'price' && !passesPrice(row, selection)) return false;
  for (const [code, chosen] of selection.attributes) {
    if (skip !== `attr:${code}` && !passesAttribute(row, code, chosen)) return false;
  }
  return true;
}

const byText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function orderValues(definition: FacetDefinition, values: FacetValue[]): FacetValue[] {
  switch (definition.dataType) {
    case 'number':
      return values.sort((a, b) => Number(a.value) - Number(b.value));
    case 'option': {
      const place = (value: string): number => {
        const index = definition.allowedValues.indexOf(value);
        return index === -1 ? definition.allowedValues.length : index;
      };
      return values.sort(
        (a, b) => place(a.value) - place(b.value) || byText.compare(a.value, b.value),
      );
    }
    case 'boolean':
      // "Yes" before "No".
      return values.sort((a, b) => byText.compare(b.value, a.value));
    case 'text':
      return values.sort((a, b) => byText.compare(a.value, b.value));
  }
}

/**
 * The values of one facet with their counts. A chosen value that no product has is kept,
 * with a count of nothing, so that it can still be seen and switched off.
 */
function countValues(
  counted: ReadonlyMap<string, { label: string; count: number }>,
  chosen: ReadonlySet<string>,
): FacetValue[] {
  const values: FacetValue[] = [...counted].map(([value, entry]) => ({
    value,
    label: entry.label,
    count: entry.count,
    selected: chosen.has(value),
  }));
  for (const value of chosen) {
    if (!counted.has(value)) values.push({ value, label: value, count: 0, selected: true });
  }
  return values;
}

/** A facet is worth showing when there is a choice to make, or one to take back. */
function worthShowing(values: readonly FacetValue[]): boolean {
  return values.length > 1 || values.some((value) => value.selected);
}

const NO_VALUES: ReadonlySet<string> = new Set();

export interface ListingOptions {
  /**
   * For search results: a facet of top-level categories, with the one already chosen.
   * `undefined` leaves the facet out, as a category's own list does.
   */
  categoryFacet?: { chosen: string | undefined } | undefined;
}

export interface Listing {
  /** The rows that pass every filter, in the order they came in. */
  rows: ListingRow[];
  filters: ListingFilters;
}

/**
 * Narrows `rows` by a visitor's choices and says what the list can be narrowed by next.
 *
 * `rows` must already be what the public may see, and for a list of one category the rows
 * of that category only. With a category facet, `rows` are all categories' rows: the
 * chosen category narrows them here, and the specification filters apply within it.
 */
export function buildListing(
  rows: readonly ListingRow[],
  definitions: readonly FacetDefinition[],
  choice: ListingChoice,
  options: ListingOptions = {},
): Listing {
  const selection = readChoice(choice, definitions);
  const chosenCategory = options.categoryFacet?.chosen;
  const inCategory =
    chosenCategory === undefined
      ? rows
      : rows.filter(
          (row) => row.topCategory.slug === chosenCategory || row.categorySlug === chosenCategory,
        );

  const facets: Facet[] = [];

  if (options.categoryFacet !== undefined) {
    // Specification filters belong to the chosen category, so they do not count against
    // the others: the count beside a category is what choosing it instead would show.
    const general: Selection = { ...selection, attributes: new Map() };
    const counted = new Map<string, { label: string; count: number }>();
    for (const row of rows) {
      if (!passes(row, general)) continue;
      const entry = counted.get(row.topCategory.slug);
      if (entry === undefined)
        counted.set(row.topCategory.slug, { label: row.topCategory.name, count: 1 });
      else entry.count += 1;
    }
    const values = countValues(
      counted,
      new Set(chosenCategory === undefined ? [] : [chosenCategory]),
    );
    values.sort((a, b) => byText.compare(a.label, b.label));
    if (worthShowing(values)) {
      facets.push({ kind: 'category', code: 'category', label: 'Category', unit: null, values });
    }
  }

  {
    const counted = new Map<string, { label: string; count: number }>();
    for (const row of inCategory) {
      if (row.brand === null || !passes(row, selection, 'brand')) continue;
      const entry = counted.get(row.brand.slug);
      if (entry === undefined) counted.set(row.brand.slug, { label: row.brand.name, count: 1 });
      else entry.count += 1;
    }
    const values = countValues(counted, selection.brands);
    values.sort((a, b) => byText.compare(a.label, b.label));
    if (worthShowing(values)) {
      facets.push({ kind: 'brand', code: 'brand', label: 'Brand', unit: null, values });
    }
  }

  const ordered = [...definitions].sort(
    (a, b) => a.sortOrder - b.sortOrder || byText.compare(a.label, b.label),
  );
  for (const definition of ordered) {
    const counted = new Map<string, { label: string; count: number }>();
    for (const row of inCategory) {
      if (!passes(row, selection, `attr:${definition.code}`)) continue;
      for (const value of row.values.get(definition.code) ?? NO_VALUES) {
        const entry = counted.get(value);
        if (entry === undefined) counted.set(value, { label: value, count: 1 });
        else entry.count += 1;
      }
    }
    const chosen = selection.attributes.get(definition.code) ?? NO_VALUES;
    const values = orderValues(definition, countValues(counted, chosen));
    if (worthShowing(values)) {
      facets.push({
        kind: 'attribute',
        code: definition.code,
        label: definition.label,
        unit: definition.unit,
        values,
      });
    }
  }

  let lowest: number | undefined;
  let highest: number | undefined;
  for (const row of inCategory) {
    if (row.priceMinor === null || !passes(row, selection, 'price')) continue;
    lowest = lowest === undefined ? row.priceMinor : Math.min(lowest, row.priceMinor);
    highest = highest === undefined ? row.priceMinor : Math.max(highest, row.priceMinor);
  }

  const matching = inCategory.filter((row) => passes(row, selection));
  return {
    rows: matching,
    filters: {
      facets,
      priceRange:
        lowest === undefined || highest === undefined
          ? null
          : {
              min: { amountMinor: lowest, currency: 'INR' },
              max: { amountMinor: highest, currency: 'INR' },
            },
      total: matching.length,
    },
  };
}

/** True when a visitor chose anything that narrows a list. */
export function hasChoice(choice: ListingChoice): boolean {
  return (
    choice.brand.length > 0 ||
    choice.attr.length > 0 ||
    choice.priceMin !== undefined ||
    choice.priceMax !== undefined
  );
}

/** Rows with a price before rows without one; `compare` orders the priced ones. */
function byPrice(direction: 1 | -1) {
  return (a: ListingRow, b: ListingRow): number => {
    if (a.priceMinor === null || b.priceMinor === null) {
      // An item sold by quotation has no price to compare: it goes last either way.
      return Number(a.priceMinor === null) - Number(b.priceMinor === null);
    }
    return direction * (a.priceMinor - b.priceMinor);
  };
}

/**
 * Rows in the order asked for. `relevance`, and no order at all, keep the order the rows
 * came in: the search's ranking, or the order in which the products were added. Rows that
 * are equal in the order asked for stay in the order they came in, so every page of a list
 * is stable.
 */
export function sortListing(
  rows: readonly ListingRow[],
  sort: ProductSort | SearchSort | undefined,
): ListingRow[] {
  const sorted = [...rows];
  switch (sort) {
    case undefined:
    case 'relevance':
      return sorted;
    case 'name':
      return sorted.sort((a, b) => byText.compare(a.title, b.title));
    case 'price_asc':
      return sorted.sort(byPrice(1));
    case 'price_desc':
      return sorted.sort(byPrice(-1));
    case 'newest':
      return sorted.sort((a, b) => b.listedAt.getTime() - a.listedAt.getTime());
  }
}

/**
 * How alike two products are, for "related products": the number of specification values
 * they share. Two stainless-steel fittings in a satin finish score 2.
 */
export function sharedValues(a: ListingRow, b: ListingRow): number {
  let shared = 0;
  for (const [code, values] of a.values) {
    const other = b.values.get(code);
    if (other === undefined) continue;
    for (const value of values) if (other.has(value)) shared += 1;
  }
  return shared;
}
