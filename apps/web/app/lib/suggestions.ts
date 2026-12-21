import { API_BASE_PATH, SEARCH_QUERY_MAX_LENGTH, SUGGEST_MIN_LENGTH } from '@app/contracts';

// Suggestions while typing in the search box. The box asks the API directly from the
// browser, through this site's own /api address, a moment after the visitor stops typing.
//
// Nothing here is needed for searching: the box is an ordinary form, and pressing Enter
// searches whether or not a suggestion ever arrived.

/** How long the visitor must pause before the box asks, in milliseconds. */
export const SUGGEST_DELAY_MS = 250;

/** One line of the list under the search box. */
export interface Suggestion {
  /** Unique within one list. */
  key: string;
  kind: 'category' | 'product';
  /** The page the suggestion opens. */
  to: string;
  label: string;
  /** A product's code. */
  code?: string;
  /** Sample data, which the list labels as it is labelled everywhere else. */
  demo: boolean;
}

/** The text to ask about, or `undefined` when it is too short or too long to ask. */
export function suggestText(typed: string): string | undefined {
  const text = typed.trim().replace(/\s+/g, ' ');
  return text.length >= SUGGEST_MIN_LENGTH && text.length <= SEARCH_QUERY_MAX_LENGTH
    ? text
    : undefined;
}

export function suggestUrl(text: string): string {
  return `${API_BASE_PATH}/search/suggest?${new URLSearchParams({ q: text }).toString()}`;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' && value.length <= 200 ? value : undefined;
}

/**
 * The API's answer as lines for the list: categories first, then products. Checked by hand,
 * so the header does not need the schema library to draw a list. An entry that is not what
 * was agreed is left out, and its address is built only from a slug that looks like one.
 */
export function readSuggestions(body: unknown): Suggestion[] {
  if (!isRecord(body)) return [];
  const suggestions: Suggestion[] = [];
  for (const entry of Array.isArray(body.categories) ? (body.categories as unknown[]) : []) {
    if (!isRecord(entry)) continue;
    const slug = text(entry.slug);
    const name = text(entry.name);
    if (slug === undefined || name === undefined || !SLUG.test(slug)) continue;
    suggestions.push({
      key: `c:${slug}`,
      kind: 'category',
      to: `/c/${slug}`,
      label: name,
      demo: false,
    });
  }
  for (const entry of Array.isArray(body.products) ? (body.products as unknown[]) : []) {
    if (!isRecord(entry)) continue;
    const slug = text(entry.slug);
    const title = text(entry.title);
    const code = text(entry.sku);
    if (slug === undefined || title === undefined || code === undefined || !SLUG.test(slug)) {
      continue;
    }
    suggestions.push({
      key: `p:${slug}`,
      kind: 'product',
      to: `/p/${slug}`,
      label: title,
      code,
      // Anything but a clear "not sample data" is labelled as sample data.
      demo: entry.demo !== false,
    });
  }
  return suggestions;
}
