import { data } from 'react-router';

/**
 * Answers "there is no such page" from a loader.
 *
 * React Router catches the thrown response and shows the "Page not found" page with a 404
 * status, in the site's frame. Use it when the address has the right shape but names
 * something that does not exist: an unknown category, product or policy.
 */
export function notFound(): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- a thrown response is how a React Router loader answers with a status; the router catches it and renders the error page
  throw data(null, { status: 404 });
}
