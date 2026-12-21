# 0014. An interim catalogue and search, served by the API from a fixed list

Date: 19 December 2026. Status: Implemented in Phase 2. Its catalogue part (decisions 1, 3 and 5) was replaced in Phase 4 by [0017](0017-catalogue-as-built.md); decision 2 held, and decision 4, the interim search, stays until the search of [0009](0009-search.md) in Phase 5.

## Context

Phase 2 must show a home page with "a small labelled demo catalogue", category navigation and a working search entry. The catalogue tables, the publication workflow and the seed data are Phase 4, and search proper is Phase 5.

Three ways to bridge the gap were possible: write the sample data into the web app, create catalogue tables early, or let the API serve a fixed list.

## Decision

1. **The API serves the eight launch categories and sixteen sample products from a list in its own code** (`apps/api/src/modules/catalogue/launch-catalogue.ts`). There is no catalogue table and no migration in Phase 2.
2. **The endpoints and their shapes are the final ones**, defined in `packages/contracts/src/catalogue.ts`: `GET /categories`, `/categories/:slug`, `/products`, `/products/:slug` and `/search`. The web app reads the catalogue only through them. Phase 4 changes where the answers come from, not what they look like; the service methods are already asynchronous for that reason.
3. **Every sample product says that it is one.** The response carries `demo: true`, the product code starts with `DEMO-`, and the pages label the product and its price as demo. Prices are integer paise for one stated pack. A sample product has no stock figure, delivery promise, rating or brand, because none exists.
4. **Search is a plain word match until Phase 5.** Every word typed must begin a word of a product's name, code or category, or of a category's name or contents. No synonyms, no ranking, no spelling tolerance, no suggestions while typing, no filters and no sorting. The results page says that these are planned for Phase 5.
5. **Only allowed goods are in the list.** The sixteen items are ordinary fittings from the eight approved categories (hinges, handles, hoses, bolts, hooks, brackets and the like). Nothing restricted or dangerous is included.

## Alternatives considered

- **Sample data inside the web app.** Quickest, but the pages would be written against a shape that the real API might not have, and Phase 4 would have to rewire every page. It would also make the browser the source of prices, against the rule that the server is.
- **Catalogue tables now.** It would pull the Phase 4 model (categories, products, variants, offers, publication states) forward without the review that phase gives it, or create a throwaway schema that later needs a destructive migration.

## Consequences

- The storefront pages, their loaders and their tests were written against the real contract. Phase 4 replaces `launch-catalogue.ts` and the body of `CatalogueService`; the controller, the contract and the web app should not need to change for what exists today.
- The product endpoints return the card-sized summary only. Descriptions, variants, specifications, media and price tiers join the contract in Phases 4 and 5.
- Editing the sample catalogue means editing code and restarting the API. That is acceptable for sixteen items and wrong for a real catalogue, which is why this ends in Phase 4.
- Interim search cannot meet FR-02 (synonyms, exact-code ranking). It is there so that the search box in the header works, as the brief requires of every control.
- When the API cannot be reached, the pages that need the catalogue answer 503 and say so; the rest of the site still works. That behaviour is tested and stays when the database arrives.
