# 0024. Wish list, purchase lists, ordering again, brand pages, collections, comparison and search ranking as built

Date: 22 December 2026. Status: Implemented in Phase 11 (database, contracts and API); owner review pending. Builds on [0017](0017-catalogue-as-built.md) (the catalogue and the one rule for what is public), [0018](0018-discovery-as-built.md) (search and lists), [0019](0019-stock-suppliers-and-delivery-as-built.md) (what the store says about stock) and [0020](0020-cart-checkout-and-orders-as-built.md) (the cart and the order's own copies), and keeps to [0010](0010-marketplace-boundaries.md).

## Context

Phase 11 gives a buyer ways to keep what they found and to buy it again, and gives the store more ways into the catalogue: a page for each brand, collections that staff put together for a job, a side-by-side comparison, and a search that puts what a buyer means first. This record states what the API and the database do, and the rules later phases must keep. The pages are described in [UI_UX_SPEC.md](../UI_UX_SPEC.md).

Three things the requirements leave open were taken at a working value. Each can be changed without a new design:

- **Who may keep purchase lists.** The requirements speak of purchase lists for business buyers. They were built for **every signed-in account**. A list made by a member of an approved business records that business and shows its name; nothing else depends on it. Restricting lists to approved businesses is one condition in `PurchaseListsService.create` and is the owner's to decide.
- **Limits.** A wish list holds 100 products, an account 20 purchase lists, a list 50 different sizes (the limit of a cart), a collection 60 products, a comparison 4 products. They are constants in `packages/contracts`, chosen to keep a page readable and a request small. None is a business rule.
- **Sample collections.** Three collections over the sample catalogue are seeded where demo data is allowed, marked as sample data and already shown, so that the pages have something to show. A collection that staff make starts hidden.

AI assistance and search by picture are not part of this phase and stay switched off; nothing was built for them.

## Decisions

### 1. Everything here reads the catalogue through its one rule

A wish list, a purchase list, a brand page, a collection, a comparison and a search result each hold or find **products**; none of them decides what the public may see. Every answer reads its products through `PUBLIC_PRODUCT`, and its sizes through `ON_SALE_VARIANT` and `SELLING_OFFER`, at the moment of the answer.

So a saved product that staff took out of the store is not lost and not shown: the entry stays, with `product: null` and a sentence that says it is not sold at present, and comes back with the product. A collection lists only its public products, and one with none is not listed and answers 404. A brand has a page only while it is active and the public can see a product of it. A comparison leaves out what the public may not see and says so by slug, never by name.

A brand page and a collection page are built by the same code as a category list (`CatalogueService.listingOf`, the pure functions of `listing.ts`): the same cards, the same price to sort and filter by, the same paging. A brand page adds the categories its products are in as a filter and, once a category is chosen, that category's own filterable specifications. There is no second version of a list.

### 2. A wish list keeps a product, and at most the size the buyer had chosen

`wishlist_items` has one row for a product and an account (unique `(user_id, product_id)`), with an optional size. Saving a product again changes nothing, except that a size named with it becomes the entry's size. A trigger refuses a size that belongs to another product.

No price is stored. An entry shows the product's card as the catalogue gives it now. When the saved size is no longer on sale the entry says so and gives no code for it; it does not quietly offer another size. `GET /me/wishlist/saved` answers, for up to 50 products at a time, which of them the account has saved, so that a list page can mark them with one request; it answers only for products the public can see.

### 3. A purchase list stores a size and a quantity, and nothing that could be charged

A line of `purchase_list_items` is a size and a number of packs. **No price, total or status is stored**, and no request names one. Reading a list reads the catalogue again: the price of today, and one of seven states for the line (`can_buy`, `no_longer_sold`, `quote_only`, `quantity_not_sold`, `out_of_stock`, `not_enough_stock`, `no_stock_record`) with a sentence. The states are worked out with the cart's own conditions, in the cart's order (is it sold at a price, is the quantity one it is sold in, can the store supply it), by the pure function `lineState`, using `quantityProblem` and `holdableOf`. As on a cart line, the buyer is told "out of stock" or "not this many", never a number.

Adding a line refuses a size that is not on sale and one that is sold on quotation only; it does not check stock, because a list is for later. A name is unique within an account whatever its case (a unique index on `lower(name)`). Two saves by one account are put in order by an advisory lock on the account, so that a limit holds when two requests arrive together.

Every list and line is read and changed with the owner's id in the query. Another account's is a 404.

### 4. Ordering again fills the cart, and does nothing else (FR-20)

`POST /me/orders/:id/reorder` and `POST /me/purchase-lists/:id/add-to-cart` do one thing: for each line they call **`CartService.add`**, the method the "Add to cart" button calls, with a product code and a quantity. They create no order, hold no stock, start no payment and store no idempotency key; `saved.int-spec.ts` counts all of these before and after. Nothing is charged, and nothing can be: the buyer still goes through the cart and the checkout, where every price is worked out again.

- The lines of an earlier order are taken from the **order's own copies** (code and quantity), as 0020 requires. The price the order was placed at plays no part: the cart prices the line as of now, and the answer says so (`CART_ADDITIONS_NOTE`).
- A line the cart refuses is not an error of the request. The answer lists every line with `added` true or false and, for a refusal, a reason (`NO_LONGER_SOLD`, `QUANTITY_NOT_SOLD`, `NOT_ENOUGH_STOCK`, `CANNOT_BE_ORDERED`) and the cart's own sentence. The other lines are still added. An error that is not one of the cart's refusals is not swallowed.
- Nothing is corrected behind the buyer's back: a quantity is not lowered to what is in stock, and no other size is put in the place of one that is gone.
- An order in any state can be ordered again, a cancelled one included: the request is a wish to buy the same things.
- The module calls only the cart's public methods. How a cart is priced, and what a business pays, is the cart's affair (Phases 7 and 9) and is not repeated here.

"Move to cart" from a wish list is two requests the page already has (add to the cart, then remove the entry); no route does both.

### 5. A brand page exists when it has something to show, at an address that never changes

`GET /brands` lists the active brands of which the public can see at least one product, by name, with the number of those products. `GET /brands/:slug` is the brand's list. A brand without such a product, an inactive brand and an unknown slug are all 404. A brand carried only by sample products is marked `demo`.

A brand's slug was already never changed by the application; since this phase the **database refuses** a change to it (trigger `brands_slug_is_kept`), because the slug is now a public address.

The product page's answer gained one optional field, `brandPage`, true when the product's brand is active, so that the page links the brand's name only where the link leads somewhere. Nothing else was added to a public shape.

### 6. A collection is staff's choice, and says so

A collection ("shop by requirement": the things for one job) is a title, a summary and an ordered list of products. It is **not a recommendation engine**: the products are the ones a member of staff put in, in the order staff gave them, and the public answer says so with `chosenBy: 'store_staff'`. No wording of "recommended", "popular" or "best" is in any answer, in keeping with 0018.

- Catalogue staff make and edit a collection and its products. A new collection is `hidden`. **Only an administrator shows or hides one**, with a reason; the status cannot be set by any other request. This is the rule for categories of 0017, applied to another thing that changes what the storefront offers.
- Every change writes an audit event in the same transaction (`catalogue.collection_created`, `_updated`, `_product_added`, `_product_removed`, `_reordered`, `_visibility_changed`). An event that names a product code carries the sample mark of 0019.
- A product is added by its code and may be a draft: staff can prepare a collection before its products are published. The staff answer marks which products the public can see; the public answer never mentions the others.
- The slug is made from the title when the collection is made (or given then) and never changes; the database refuses a change (trigger `collections_slug_is_kept`). A collection is hidden, never deleted.
- Reordering names every product of the collection once. A list that does not match what is stored is refused (409) and changes nothing, so that two people editing at once cannot lose each other's products.
- A collection is marked as sample data when staff said so on making it, or when every product the public can see in it is a sample product.

### 7. A comparison shows what the catalogue knows, and "Not specified" for the rest

`GET /compare` takes up to four products by slug (more are left out and named as `over_limit`). It answers their cards and one row for each specification that any of their categories asks for. Rows are the same whatever order the products were named in. A cell holds the product's value, the values of its sizes on sale where the specification is a size's, or "Not specified". A specification with the same code but another label or unit in another category is a row of its own: the store does not claim that two things are the same because their codes are.

Nothing about stock is in the answer, no product is marked as better, and nothing is worked out that the catalogue does not hold.

### 8. Search ranking: fixed rules, measured before and after

Search still finds candidates and the catalogue service still decides what is public (0018). What changed is the **order** of the candidates. It is, best first:

1. a product code exactly as it is written;
2. a product code typed without its punctuation (`demoff5001` for `DEMO-FF-5001`);
3. the beginning of a product code, with or without punctuation;
4. a title that says what was typed: the same words, next to each other, in order;
5. a title that holds everything asked for;
6. a title, brand and category that hold it between them;
7. anything else: a specification value, the name of a size.

Within each, the title that answers more of what was asked for comes first, and then the order in which the products were added. The order follows from these rules alone. Nothing is weighed by sales, clicks, stock or margin, because the store states none of them and may not imply them.

To do this the search row of a product (`product_search`) gained two columns, written like the others only by the trigger function `product_search_refresh` (migration `20261222160520_search_ranking`): `codes_compact`, every code with its punctuation taken out, and `name_document`, the words of the title, brand and category. The compact form is made by `search_compact` in the database, which is built on `search_normalise`, and by `compactCode` in `search-terms.ts`, which is built on `searchWords`; the two pairs change together, as 0018 requires. The words that can be searched for are the same as before.

**The measurement.** `apps/api/test/search-relevance.int-spec.ts` puts nine products on a shelf of their own (named with words made up for the run, so that nothing else in the database can be found) and runs fourteen searches, each with the order a buyer would expect: a product code exact, with spaces, without punctuation, and its beginning; title words in the order of the title, in the plural, and with a size; a brand name alone and with a title word; a specification value alone and with a title word; a synonym alone and in a phrase; a misspelling.

| | Phase 5 ranking | Phase 11 ranking |
|---|---|---|
| Searches with the expected product first | 8 of 14 | 14 of 14 |
| Searches with every result in the expected order | 7 of 14 | 14 of 14 |
| Mean reciprocal rank of the expected product | 0.71 | 1.00 |

What was wrong before: a code typed without its hyphens found nothing (2 searches); where two titles held the words, the older product came first even when the other said exactly what was typed (3); a product that named a brand in a specification came before the brand's own products (2).

The set was written for this measurement, with the known weak cases in it. The figures say what changed. They do not say how good the search is on a real catalogue with real buyers' words: that has not been measured, and cannot be until the store has both.

### 9. What a search engine is told

No route was added for search engines. `GET /brands` and `GET /collections` list what has a page, each with its `demo` mark, which is what a sitemap needs; a page of sample data only is not offered for indexing (0015). The product answer already carries everything a truthful product description uses: name, description, code, brand, approved pictures, pack, the price of each size on sale and the one word about stock. It carries no rating, review or delivery promise, and none may be made up for structured data.

### 10. Who may do what

| Routes | Who |
|---|---|
| `GET /brands`, `/brands/:slug`, `/collections`, `/collections/:slug`, `/compare` | Anybody |
| `/me/wishlist…`, `/me/purchase-lists…`, `POST /me/orders/:id/reorder` | The signed-in account, for its own records only |
| `/admin/collections…` except visibility | `staff_catalogue`, `admin` |
| `POST /admin/collections/:id/visibility` | `admin`, with a reason |

## Consequences

- No new error code was needed: the refusals are `NOT_FOUND`, `VALIDATION_FAILED` with a field and a code of its own (`ALREADY_USED`, `ALREADY_IN`, `NOT_ON_SALE`, `QUOTE_ONLY`), and `CONFLICT` for a limit or a stale reorder.
- A page of a purchase list may say "out of stock" beside a line. It is the buyer's own list and the same words a cart line uses; the check for unfounded claims allows it only where the test says stock is stated.
- A purchase list is one account's. Sharing a list among the members of a business, and approving a list before it is ordered, were not built.
- The saved price is deliberately absent, so "the price has dropped" cannot be said. If the owner wants it, it needs a stored price that is never charged from, as the cart's `seen_price_minor` is.
- Search ranking is rules, not learning. A further rule is a new band in `PostgresSearchProvider.candidates` and, where it needs new words, a new migration of `product_search_refresh`; the measurement file says whether it helped.
- The synonym groups still have no staff screen (0018).
- Collections have no picture of their own. A page shows the products' pictures.

## Differences from the plan

- Purchase lists are open to every account, not only to business buyers (see Context).
- The plan's `GET /brands` was marked "pages are P1"; it is built, with the brand page.
- A second migration (`search_ranking`) was added in the phase, after the first (`saved_lists_and_collections`) had been handed to the page builders: a migration that others may have applied is corrected only by a further one.
- The helper file for API tests promised in the handoff (`apps/api/test/setup/saved.ts`) was not written; the three test files keep their helpers.
