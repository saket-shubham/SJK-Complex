# 0018. Finding a product as built: search, filters, the product page and the delivery check

Date: 19 December 2026. Status: Implemented in Phase 5; owner review pending. Carries out [0009](0009-search.md) with one change (section 2), ends the interim search of [0014](0014-interim-catalogue-in-the-api.md), and builds on [0017](0017-catalogue-as-built.md).

## Context

Phase 5 turns the catalogue of Phase 4 into something a buyer can find things in: search that forgives a plural, another word for the same thing and a slip of the finger; lists that can be narrowed by what each category's products actually differ in; and a product page where the price, the pack and the code follow the size that was chosen. This record states what was built and where it departs from the plan, so that later phases keep to it.

## Decisions

### 1. Search is PostgreSQL full-text search, behind one interface

- Each product has one row in `product_search`, kept up to date by database triggers on products, sizes, brands and categories. It holds the text of the title, the brand, the category and its parent, every specification value, and the code, name and specification values of every size that is not marked "not on sale". Nothing writes that table but the trigger function, so it cannot drift from the catalogue.
- Text is put into one form before it is stored and before it is searched: lower case, and everything that is not a letter or a digit becomes a space. The same function exists in the database (`search_normalise`) and in the API (`searchWords`). The `simple` text configuration is used: product words such as "M8", "CPVC" and "450" must not be stemmed or dropped.
- The API turns what was typed into a plan (`search-terms.ts`): small words are dropped; a plural also looks for its singular; a word or phrase that belongs to a group in `search_synonyms` also looks for the others of its group; **every word must be found**; a word may be the beginning of a longer one; a number must match exactly.
- Results come in four bands: a product code that is exactly what was typed, a code that begins with it, a title that has every word, then the rest. Inside a band the store's own order is kept. There is no score to tune and none is shown.
- `SearchProvider` is the interface, with one implementation, `PostgresSearchProvider`. It answers with product ids only. **The catalogue service then reads those products through `PUBLIC_PRODUCT`**, the one condition for what the public may see, so the search index can never show more than a category page does.

### 2. Spelling: edit distance over the catalogue's own words, not trigrams

ADR 0009 proposed `pg_trgm`. Built and measured, trigram similarity could not tell a slip from a different word on a catalogue of short product words: "hinje" is 0.33 like "hinge", and "chainsaw" is 0.36 like "chair". Any threshold that corrected the first also turned the second into a list of chairs.

So the correction uses Levenshtein distance (`fuzzystrmatch`, part of the standard PostgreSQL image) against the words that occur in published products:

- It is tried **only when the search as typed finds no product and no category**.
- Only words of four letters or more, made of letters, that the catalogue does not know are corrected. One changed letter is allowed up to five letters, two beyond that, and the correction must begin with the same letter.
- If any unknown word has nothing near it, nothing is corrected: half a correction would answer a question nobody asked.
- A correction that finds nothing public is not offered.
- The page says what it did: "Showing results for “hinge”. Nothing matched “hinje” as it was typed".

The migration creates the extension. On a hosted database `fuzzystrmatch` must be allowed, as `btree_gist` must be for the catalogue.

### 3. Filters come from the category, and are worked out in the API

- A category's filters are the specifications it marks as `isFilterable`, its parent's included, plus the brand and the price of one pack. Two categories with different specifications therefore offer different filters without any code that knows either category.
- **Values of one filter widen the list, different filters narrow it.** Each value shows how many products it would leave, counted with the other filters applied. A filter that could not change the list (one value or none, and nothing chosen) is left out. A filter code that the category does not have is ignored; a value that no product has is kept, with a count of zero, so that the visitor can take it off.
- A product counts for a value if the product or any of its sizes on sale has it.
- The price that is filtered and sorted is the price on the product's card: that of its first size on sale. A product sold by quotation has no price: it is outside every price range and last in both price orders.
- Search results are filtered the same way. They can first be narrowed to one top-level category, and that category's specifications are then offered.
- **The list is filtered and counted in the API process**, over one lean row for each public product of the category or the search, read with `PUBLIC_PRODUCT`. It is not done in SQL: counts for every value of every filter, each under the other filters, are many queries or one hard one, and for a catalogue of this size the plain version is the correct one. The limit is 5,000 products for one list (`LISTING_LIMIT`); a list with no filter and no order asked for is paged by the database as before. This is the first thing to move into SQL or a search engine if the catalogue outgrows it (known issue 37).

### 4. Every choice is in the address

- A list's filters, order and page are query parameters: `sort`, `brand`, `attr=code:value`, `price_min`, `price_max` (whole rupees), `page`; search adds `q` and `category`. The page reads them, keeps only what is valid and asks the API. A filtered list can be linked to, opened in a new tab and reloaded, and the back button undoes one choice.
- The controls are ordinary forms and links: a filter form with one "Apply filters" button, an order with a "Sort" button, and each filter that is on as a link that takes it off. They work before the page's scripts load and without them. Nothing is applied on a tick alone, so the page never moves under a visitor who is still choosing.
- With scripts, a field left empty is not sent, so the address holds only what was chosen. Without them an empty field arrives as `price_min=`, which reads as no choice.
- A category's own address is the only one of its lists that a search engine may index and the only one that names itself as canonical. A filtered, sorted or later page is the same products in another arrangement: it is kept out and names no address.

### 5. The product page follows the chosen size

- Each size or pack is a link to the same page with `?variant=<code>`. The server draws the page for that size: code, price, pack, order terms, quantity prices and specifications. **No price is worked out in the browser.** The choice works without scripts and can be linked to.
- With scripts, choosing replaces the history entry, leaves the page where it is scrolled and keeps the keyboard on the option, and a line for screen readers says what was chosen. A size the product does not have falls back to the first, with no error.
- A product page with a size, a picture or a PIN code in its address is still that product: it names `/p/<slug>` as its canonical address.
- **Every specification the category asks for is listed**, and one the product does not give reads "Not specified". A gap is shown as a gap.

### 6. A size can be shown as unavailable

A third state for a size, between "on sale" and "not on sale": `unavailable` ("Shown as unavailable"). Such a size is listed on the product page and can be chosen and found by its code, but it has no price, cannot be ordered, and does not count for filters, price ranges or the card. "Not on sale" still hides a size completely.

A product still needs at least one size on sale to be public, so the last one cannot be made unavailable while the product is published; the publication check refuses it like any other change that would leave a published product incomplete.

This is not stock. It is a statement staff make by hand. Phase 6 brings stock, and the page says until then that the store keeps no stock figures.

### 7. Related products follow one stated rule

Up to four other public products of the same category, those that share the most specification values with this one first. The page says so in words. Nothing is "recommended", "popular" or "bought together": there are no sales to know that from.

### 8. The delivery check answers from a list and promises nothing

- A new module, `delivery`, with one public route: is this PIN code on the store's list. The answer is yes or no, the town and state if yes, and whether the entry is sample data. **No delivery time and no charge**, because none has been decided (decisions D7 and D2).
- `serviceable_pincodes` holds the list. Ten Bengaluru PIN codes and one that is paused are seeded as sample data, only where demo data is allowed. Staging and production start with an empty list, and every check there answers "we do not deliver to … yet".
- The list has no staff screen yet. Delivery areas are part of Phase 6, which will add it.

### 9. Suggestions while typing

- The search box asks `GET /search/suggest` a quarter of a second after the typing stops, from two characters on, through the web server's own `/api` path, so no other origin is involved and the content policy is unchanged. An answer that later typing has overtaken is dropped.
- The list follows the combobox pattern: arrow keys, Enter to open the marked entry, Escape to close. Until the page's scripts run the box is a plain search field, and Enter alone always searches.
- At most three categories and six products, read through `PUBLIC_PRODUCT` like everything else. A sample product carries its "Demo" label in the list.

### 10. The seeder adds what is missing

Seeding still never overwrites. It now also adds a sample size whose code is nowhere in the database to a sample product that already exists, so that a development database seeded in Phase 4 gets the new unavailable size without being reset. Synonym groups are reference data and are seeded everywhere; they have no staff screen yet.

## Consequences

- No new service and no new package. Two PostgreSQL extensions are used in all: `btree_gist` (Phase 4) and `fuzzystrmatch`.
- The public shapes of Phase 4 only gained fields: `specificationFields` and `unavailableVariants` on a product, filter and order parameters on the lists, `correctedQuery` and `filters` on a search answer.
- A Meilisearch or similar implementation can still replace `PostgresSearchProvider` behind the same interface (ADR 0009). The filter counts would move with it.
- Synonyms, delivery PIN codes and the "filterable" mark of a specification decide what buyers find. The first two are changed in the database only until their screens exist (known issue 38).
- Words that occur only in a category's name are not offered as spelling corrections, because the vocabulary is built from products (known issue 39).
- Business prices are still sent to nobody. The filters and the price order use the public price only; Phase 9 must decide what a verified business sees in a list.
