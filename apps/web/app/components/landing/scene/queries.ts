// The two questions about the window that decide the layout of the cabinet story. The
// stylesheet, the scene generator and the page's script all use these texts, so that they can
// never disagree about which layout a window gets.
//
// Run by Node as it stands (the scene generator imports it): erasable TypeScript only.

/**
 * The wide layout, with the cabinet beside the words: at least 1024 px wide and 480 px high at
 * the usual text size, and at least five wide to four high. Everything else is compact.
 */
export const WIDE_QUERY = '(min-width: 64rem) and (min-height: 30rem) and (min-aspect-ratio: 5/4)';

/**
 * Too low for the story (a phone on its side): the page is plain and nothing is pinned. It
 * ends one px below where the wide layout begins, so no height falls between the two.
 */
export const SHORT_QUERY = '(max-height: 29.9375rem)';
