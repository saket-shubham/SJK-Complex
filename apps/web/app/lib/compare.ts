import { COMPARE_MAX_PRODUCTS, MAX_FILTER_VALUES, slugSchema } from '@app/contracts';

// The products a visitor is comparing, kept in the page address and nowhere else.
//
//   /compare?slug=a&slug=b      the comparison itself
//   ?compare=a,b                the comparison under way, carried along on a list or a product
//                               page while the visitor looks for another product to add
//
// Nothing is stored and nothing depends on scripts: adding and removing are links.

/** The parameter that carries the comparison under way. A slug never holds a comma. */
export const COMPARE_PARAM = 'compare';

const isSlug = (value: string): boolean => slugSchema.safeParse(value).success;

function known(values: readonly string[], most: number): string[] {
  return [...new Set(values.filter(isSlug))].slice(0, most);
}

/**
 * The products named in the address of the comparison page, each once. Text that cannot be a
 * product's address is left out. More than fit side by side are kept, up to what the API
 * takes, because its answer says which were left out.
 */
export function readCompared(params: URLSearchParams): string[] {
  return known(params.getAll('slug'), MAX_FILTER_VALUES);
}

/** The comparison under way, from the address of any other page. */
export function readComparison(params: URLSearchParams): string[] {
  return known((params.get(COMPARE_PARAM) ?? '').split(','), COMPARE_MAX_PRODUCTS);
}

/** The comparison as the value of its parameter. `undefined` when none is under way. */
export function comparisonParam(slugs: readonly string[]): string | undefined {
  return slugs.length === 0 ? undefined : slugs.join(',');
}

/** The address of the comparison of these products. */
export function compareHref(slugs: readonly string[]): string {
  const query = new URLSearchParams(slugs.map((slug) => ['slug', slug]));
  return query.size === 0 ? '/compare' : `/compare?${query.toString()}`;
}

/** An address of this site with the comparison under way carried along. */
export function carryComparison(path: string, slugs: readonly string[]): string {
  const value = comparisonParam(slugs);
  if (value === undefined) return path;
  const query = new URLSearchParams({ [COMPARE_PARAM]: value }).toString();
  return `${path}${path.includes('?') ? '&' : '?'}${query}`;
}

/** The comparison without one of its products. */
export function withoutProduct(slugs: readonly string[], slug: string): string[] {
  return slugs.filter((entry) => entry !== slug);
}

/** What the "Compare" link of a product does, given the comparison under way. */
export interface CompareChoice {
  /**
   * add    the link opens the comparison with this product added at its end
   * in     the product is in the comparison already; the link opens it
   * full   no more fit; the link opens the comparison, where one can be taken out
   */
  state: 'add' | 'in' | 'full';
  to: string;
}

export function compareChoice(slugs: readonly string[], slug: string): CompareChoice {
  if (slugs.includes(slug)) return { state: 'in', to: compareHref(slugs) };
  if (slugs.length >= COMPARE_MAX_PRODUCTS) return { state: 'full', to: compareHref(slugs) };
  return { state: 'add', to: compareHref([...slugs, slug]) };
}
