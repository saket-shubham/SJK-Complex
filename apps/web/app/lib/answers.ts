import { data, redirect } from 'react-router';

// Ways for a loader, an action or a route's middleware to answer with something other than
// its page. Each one throws a response: React Router catches it and either follows the
// redirect or shows the error page with that status, in the site's frame (see root.tsx).

/** Sends the visitor to another address of this site. */
export function goTo(path: string): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- a thrown response is how a React Router loader redirects
  throw redirect(path);
}

/**
 * "You are signed in, but this is not for you": a customer at a staff address, or a member
 * of staff at a page for another role.
 */
export function forbidden(): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- a thrown response is how a React Router loader answers with a status
  throw data(null, { status: 403 });
}

/**
 * "This cannot be shown right now": the page needs to know who is signed in and the API did
 * not answer. `reference` is the request reference, shown so that it can be quoted.
 */
export function unavailable(reference: string): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- a thrown response is how a React Router loader answers with a status
  throw data({ reference }, { status: 503 });
}
