import { redirect } from 'react-router';

/**
 * The sitemap lists the wishlist at /wishlist and the account pages list it under the account.
 * There is one page, at /account/wishlist; this address forwards to it (conflict C14 in
 * docs/PROJECT_PLAN.md).
 */
export function loader() {
  return redirect('/account/wishlist', 301);
}
