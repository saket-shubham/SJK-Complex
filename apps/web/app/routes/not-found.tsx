import { notFound } from '~/lib/not-found';

// The route for every address that no other route matches.
//
// Without it React Router would still answer "Page not found", but as a shortcut that skips
// the root loader, so the page would lose the categories in its header and footer. With a
// route that matches, the root loader runs as on any page and the frame is complete.

export function loader(): never {
  notFound();
}

/** Forms posted to an address that does not exist get the same answer. */
export function action(): never {
  notFound();
}

/**
 * Never shown: the loader answers first, and the "Page not found" page itself is the error
 * page in root.tsx. The component has to exist all the same, because a route without one is
 * treated as a data endpoint and would answer with an empty body.
 */
export default function NotFound() {
  return null;
}
