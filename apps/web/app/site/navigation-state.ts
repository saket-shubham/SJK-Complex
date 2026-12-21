// What a link or form can tell the page about the move it makes.

/**
 * Passed as `state` by a link or form that changes part of the page the visitor is already
 * on: a size chosen, a picture chosen, a PIN code checked. After such a move keyboard focus
 * stays where it is, instead of going to the top of the main region as it does when a
 * different page opens.
 */
export const KEEP_FOCUS = { keepFocus: true } as const;

/** True when the place arrived at was reached by a move marked with `KEEP_FOCUS`. */
export function keepsFocus(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Record<string, unknown>).keepFocus === true
  );
}

/**
 * A page's `shouldRevalidate` for a page where a refused form means that what the page shows
 * is out of date: a price that changed, stock that went, an order that is no longer open.
 *
 * React Router reads a page's data again after a form is accepted, and leaves it alone after
 * one is refused (an answer of 400 or above). On these pages the refusal is the news, so the
 * data is read again and the page shows things as they are now beside the reason.
 */
export function rereadWhenRefused(args: {
  actionStatus?: number;
  defaultShouldRevalidate: boolean;
}): boolean {
  return args.actionStatus !== undefined && args.actionStatus >= 400
    ? true
    : args.defaultShouldRevalidate;
}
