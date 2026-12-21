# 0015. Search engines are kept out until the owner opens the site

Date: 19 December 2026. Status: Implemented in Phase 2; owner review pending. Builds on [0002](0002-react-vite-rendering.md) and [0011](0011-web-server-single-origin.md).

## Context

The master prompt asks for metadata, canonical addresses, a robots file, a sitemap and share previews on the public catalogue pages. It also says that the brand, prices and stock are demo until approved, and that nothing is deployed publicly without the owner's approval.

Those two pull in opposite directions. The scaffolding has to exist and be tested now, but a demonstration with a placeholder name and made-up prices must never turn up in search results, and a staging copy must never compete with the real site later.

## Decision

1. **Two switches must both be on before a page says "index".**

   | Switch | Where | Default |
   |---|---|---|
   | The site's | `SEARCH_INDEXING` in the web server's settings | `false` |
   | The page's | `indexable` in the page's own `meta` (`apps/web/app/lib/seo.ts`) | `false` |

   The web server refuses to start with `SEARCH_INDEXING=true` unless `APP_ENV` is `production`. Turning it on is the owner's launch decision (D14 in [PROJECT_PLAN.md](../PROJECT_PLAN.md)).

2. **While the site's switch is off, everything says so three times:** every page carries `noindex, nofollow`; every response, files and API answers included, carries the `X-Robots-Tag: noindex, nofollow` header; and `robots.txt` turns every crawler away from every address.

3. **A page is indexable only if it is public and has content of its own:** the home page, the category list, each category, the three buyer-type pages, help and contact. These stay out even when the site is open: sample products, policies that are still drafts, search results, pages that are planned but not built, the account area, the back office, the status page, the design-system page and "page not found".

4. **The site's public address is a setting, `PUBLIC_ORIGIN`, never read from the request.** Canonical links, share-preview addresses and the sitemap are built from it. A request can claim any host name; a setting cannot be forged. It must be `https` in staging and production.

5. **`robots.txt` and `sitemap.xml` are generated**, not files. The sitemap lists exactly the indexable pages, taking the categories from the API. If the API cannot be reached it answers 503 with `Retry-After` instead of publishing half a list.

6. **One page has one address.** The sitemap document lists the wishlist twice, at `/wishlist` and at `/account/wishlist`. There is one page, under the account, and `/wishlist` forwards to it permanently (conflict C14 in [PROJECT_PLAN.md](../PROJECT_PLAN.md)).

## Consequences

- A copy of this repository that someone runs or deploys by accident is invisible to search engines, with no step to remember.
- Both states are tested against the production build: the ordinary browser tests run with indexing off, and `e2e/indexing-on.spec.ts` runs a second copy of the web server configured as the launched site and checks that exactly the indexable pages open up.
- Opening the site is two edits in the hosting environment (`APP_ENV=production` and `SEARCH_INDEXING=true`) and no code change. It should be the last step of launch, after the sample catalogue and the draft policies are gone.
- A new public page is not indexable until its author says so. Forgetting costs a missing search result, not a leaked page.
- Product pages become indexable in Phase 5, when real products exist; the rule in point 3 is then "published and not sample data".
