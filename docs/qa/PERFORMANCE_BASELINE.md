# Performance baseline of the catalogue API

Measured on 21 and 22 December 2026 against the **Phase 8 build**. This is a first measurement on a developer's machine, made while other work was running on it. It says how the public catalogue API behaved under one stated load with the sample catalogue, and what changed when the catalogue was made large. It is not a capacity plan and says nothing about a deployed site. The load with the sample catalogue was run again on the final build on 23 December 2026 (three runs, p95 of 29.7, 29.3 and 28.9 ms, no request failed); the row "Other work on the machine" below has the figures. The run with 10,000 products was not repeated.

## In short

- With the **sample catalogue (40 products)** the stated load was held in all three runs: overall p95 **49.6 ms, 70.0 ms and 33.9 ms** against a limit of 500 ms, no errors.
- With **10,000 generated products in one category** added, the same load was **not held**: overall p95 **3.0 s**; when only that category was asked for, **5.8 s**. No errors, only slowness.
- The cause is in the code, not the machine: a list with a filter or an order, the filters, the related products and a search each read up to 5,000 products into the API process on every request (finding P1), and that same cap silently cuts long lists short (finding P2). A misspelt search rebuilds the vocabulary of the whole catalogue each time (finding P3).

"p95 under 500 ms" therefore holds for a catalogue of the launch size and does not hold for a catalogue of ten thousand products. Where between the two it stops holding was not measured.

## The load proposed as the "agreed test load"

For the owner to accept or change:

> **25 visitors at the same time, for two minutes**, after a quarter of a minute of warm-up that is not counted. Each visitor asks for one thing, waits between a quarter and three quarters of a second, and asks for the next. What they ask for is the mix below. The run passes when **95 of 100 requests are answered within 500 ms**, fewer than 1 in 100 fails, and none is refused by the request limit.

What that means:

- About **47 requests a second**, which is about **170,000 an hour**.
- A page of the store needs about three catalogue requests (a product page: the product, its related products, the category tree). At that rate the load stands for about **56,000 page views an hour**.
- A person reads a page for some time. If a real visitor opens a page every 25 seconds, 47 requests a second are about **400 people browsing at the same moment**. The 25 scripted visitors click some fifty times faster than people do.

The mix, in parts of 100:

| Request | Parts | Address |
| --- | --- | --- |
| Category tree (every page's menu) | 18 | `GET /categories` |
| Filters of a category, half of them with a value chosen | 10 | `GET /categories/:slug/filters` |
| Suggestions for the first letters of a word | 10 | `GET /search/suggest` |
| A category's list, first page | 10 | `GET /products?category=…` |
| A product | 9 | `GET /products/:slug` |
| Its related products | 9 | `GET /products/:slug/related` |
| A category | 8 | `GET /categories/:slug` |
| A list with one or two filter values, an order, sometimes a price range | 8 | `GET /products?category=…&attr=…&sort=…` |
| A search for a word from a product title | 7 | `GET /search?q=…` |
| The home page's featured products | 6 | `GET /products?featured=true` |
| A delivery check, 7 in 10 for a PIN code the store serves | 4 | `GET /delivery/check` |
| A search for a misspelt word | 1 | `GET /search?q=…` |

**Since Phase 15 the script asks for another mix**, because the home page now asks for five things instead of three. The figures in this document were measured with the mix above, so a new run is not directly comparable with them. The new mix has not been run yet:

| Request | Parts before | Parts now |
| --- | ---: | ---: |
| Category tree | 18 | 16 |
| Filters of a category | 10 | 8 |
| Suggestions | 10 | 8 |
| A category's list | 10 | 8 |
| A product | 9 | 8 |
| Its related products | 9 | 8 |
| A category | 8 | 7 |
| A list, filtered and sorted | 8 | 6 |
| A search | 7 | 6 |
| The home page's featured products | 6 | 5 |
| The home page's collections (`GET /collections`) | 0 | 5 |
| The home page's story products (`GET /compare`, four at a time) | 0 | 10 |
| A delivery check | 4 | 4 |
| A search for a misspelt word | 1 | 1 |

Categories, products, filter values and search words are read from the API when the run starts; none is written into the script.

**Not in this load**, and so not covered by any number here:

- the pages themselves (the web server rendering HTML), pictures and other files;
- the cart, the checkout, placing an order, the account pages;
- signing in and registering (a password check is made to be slow: about 100 ms each on this machine);
- the payment simulator and its messages, and mail;
- the back office, imports, the worker.

## How it was measured

| | |
| --- | --- |
| Machine | one desktop: 8 logical processors, 32 GB of memory, Windows 11 Pro. An antivirus was running. |
| Database | PostgreSQL 18.7 in Docker Desktop on the same machine, in memory (the test container), `shared_buffers` 128 MB |
| Runtime | Node.js 26.14.0; one API process, the worker beside it |
| Build | Phase 8: `apps/api/dist` as built on 20 December (20:56), source of commit `e8cdfe8`. That the build is that commit's was checked one way only: the routes the running server lists are the 137 of the commit's controllers. |
| Settings | those of the browser tests (`NODE_ENV=test`, logging at `info`), with the request limits a deployed site has: 300 a minute for one address. Each scripted visitor has an address of its own, as real visitors do. `scripts/qa/serve.mjs` states every setting. |
| What was asked | the API itself, on port 3200, not through the web server |
| The script | `scripts/qa/load-catalogue.mjs`, on the same machine. It was busy 1.5 to 5 % of the time, so it did not hold the measurement back. |
| **Other work on the machine** | **Other agents were compiling and running tests the whole time.** During the baseline runs the machine's processors were 31 to 59 % busy, during the large-catalogue runs about 90 %. The numbers are therefore pessimistic by an amount that is not known. The runs with the sample catalogue were repeated on the final build on 23 December 2026, with no browser test, build or other load run beside them: three runs (seeds 1, 2 and 3), 25 visitors at once for 120 seconds each, about 5,770 requests a run at about 48 a second, none failed, overall p95 of 29.7, 29.3 and 28.9 ms, the machine's processors about 25 % busy. The runs with 10,000 products were not repeated and stand for the Phase 8 build only. |

### The data

The sample catalogue as seeded (`node scripts/qa/serve.mjs seed`), rows in each table at the time of the baseline; every other table was empty:

| Table | Rows | Table | Rows |
| --- | --- | --- | --- |
| products | 40 | variants | 75 |
| offers | 75 | price_tiers | 18 |
| product_search | 40 | search_synonyms | 19 |
| categories | 8 | category_attributes | 26 |
| brands | 3 | inventory | 73 |
| stock_movements | 71 | warehouses | 1 |
| serviceable_pincodes | 11 | delivery_methods | 2 |
| delivery_rates | 3 | suppliers | 2 |
| supplier_items | 3 | sellers | 1 |
| users | 9 | user_roles | 6 |
| businesses | 2 | memberships | 2 |
| audit_events | 56 | _prisma_migrations | 8 |

The database was 12 MB.

## Baseline: three runs with the sample catalogue

25 visitors, 120 s after 15 s of warm-up, pauses of 250 to 750 ms, seeds 1, 2 and 3.

| Run | Requests | Errors | p50 | p95 | p99 | Slowest | Requests a second | Machine busy | Limit of 500 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 5,664 | 0 | 17.7 ms | **49.6 ms** | 104.6 ms | 639.9 ms | 47.2 | 55 % | held |
| 2 | 5,640 | 0 | 18.6 ms | **70.0 ms** | 129.3 ms | 283.1 ms | 47.0 | 59 % | held |
| 3 | 5,765 | 0 | 13.4 ms | **33.9 ms** | 50.7 ms | 127.6 ms | 48.0 | 31 % | held |

p95 of each kind of request, in milliseconds:

| Request | Run 1 | Run 2 | Run 3 |
| --- | --- | --- | --- |
| category tree | 15.9 | 22.1 | 13.6 |
| category | 16.7 | 23.1 | 13.0 |
| delivery check | 23.4 | 36.1 | 18.1 |
| product | 30.6 | 59.4 | 27.8 |
| home: featured products | 41.4 | 66.8 | 30.4 |
| list | 41.8 | 62.6 | 32.7 |
| filters | 43.1 | 73.0 | 30.8 |
| suggestions | 51.8 | 78.7 | 34.5 |
| list, filtered and sorted | 58.3 | 83.6 | 36.4 |
| search | 68.7 | 103.4 | 45.4 |
| related products | 71.8 | 109.3 | 47.7 |
| search, misspelt | 97.9 | 148.4 | 63.1 |

The three runs differ by a factor of two, and they follow how busy the machine was with other work, not anything in the store. Read them as "well under 100 ms at p95 on a shared machine", not as three decimals.

### The slowest kind of request, and why

In all three runs it was the **misspelt search**, with related products next.

A search that finds nothing as typed does the work of two searches with a word check between them (`catalogue.service.ts`, `search` → `find`, `correct`): the search as typed, then `PostgresSearchProvider.checkWords` to find the nearest known word, then the search again with the word put right. Each search is itself several statements: the candidates (`search.provider.ts`), then the products read again through `PUBLIC_PRODUCT`, then the cards.

At this size no single statement is slow. PostgreSQL's own account of the two hand-written statements (`node scripts/qa/explain-search.mjs`, second execution, 40 search rows, 271 distinct words):

```
== Products for the word "hinge" (a prefix match, as the store asks)
Limit  (actual time=1.354..1.357 rows=2 loops=1)
  ->  Sort  (actual time=1.352..1.354 rows=2 loops=1)
        ->  Nested Loop  (actual time=0.063..1.340 rows=2 loops=1)
              Join Filter: (s.product_id = p.id)
              ->  Index Scan using products_publication_state_updated_at_idx on products p  (rows=40 loops=1)
              ->  Seq Scan on product_search s  (actual time=0.004..0.028 rows=1.98 loops=40)
                    Filter: (document @@ '''hinge'':*'::tsquery)
Execution Time: 1.403 ms

== The nearest known word for "hinqe"
Function Scan on q  (actual time=1.623..1.627 rows=1 loops=1)
  CTE vocabulary
    ->  Function Scan on ts_stat  (actual time=1.024..1.073 rows=271 loops=1)
  SubPlan 2
    ->  CTE Scan on vocabulary v  (actual time=1.244..1.245 rows=0 loops=1)
          Filter: starts_with(word, q.word)
  SubPlan 3
    ->  Limit  ->  Sort  ->  CTE Scan on vocabulary v_1  (actual time=0.162..0.333 rows=1 loops=1)
          Filter: ((word ~ '^[[:alpha:]]+$') AND (length(word) >= 4) AND (levenshtein_less_equal(word, q.word, q.distance) <= q.distance) AND ("left"(word, 1) = "left"(q.word, 1)))
Execution Time: 1.681 ms
```

So with forty products the 30 ms of a misspelt search are the number of trips to the database, each a millisecond or two plus the time Prisma takes to turn rows into objects. The statement to watch is the second one: `ts_stat` reads **every** search row to build the vocabulary, on every search that needs a correction. That costs nothing at 40 rows and a great deal at 10,000 (below).

Related products are second for another reason (`catalogue.service.ts`, `relatedProducts`): the store reads **every other public product of the category**, with its sizes and prices, counts the specification values each shares with the product on the page, and keeps four. The statements behind it are written by Prisma, not by hand, so there is no statement text in the source to explain; the cost was measured from outside (below).

## A second data point: ten thousand products

**The sample catalogue is small.** Forty products prove that the code path is short, not that it scales. To see what a real catalogue would do, `scripts/qa/make-large-catalogue.mjs` put 10,000 generated products into the private test database: each marked as sample data, with a code beginning `DEMO-QL-`, all in one category of their own ("QA load catalogue (demo)") with three filterable specifications, two sizes with a price each (20,000 sizes), no stock record. They were written with SQL (150 s); the search rows were written by the database's own trigger. They were removed again afterwards (`--remove`), and the database is back to the 40 sample products.

What is not like a real catalogue: all 10,000 are in **one** category (a real catalogue spreads them, which is kinder to the lists and to related products, and no kinder to search); every title carries a number of its own, so the vocabulary is about as large as the catalogue (10,316 words); none has stock, pictures or price tiers.

One run each, same load, same build, same settings, seed 1. The machine was about 90 % busy with other work.

| Run | Requests | Errors | p50 | p95 | p99 | Requests a second | Limit of 500 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| The whole mix: 9 categories, 10,040 products | 1,987 | 0 | 726.8 ms | **3,022.6 ms** | 4,279.3 ms | 16.6 | **not held** |
| Only the large category (`--only-category qa-load-catalogue`) | 1,033 | 0 | 1,986.2 ms | **5,789.5 ms** | 6,864.7 ms | 8.6 | **not held** |

In the first run one list request in nine went to the large category; the searches, the suggestions and the home page read the whole catalogue in both. p50 and p95 of each kind, in milliseconds:

| Request | Whole mix p50 | Whole mix p95 | Large category p50 | Large category p95 |
| --- | --- | --- | --- | --- |
| category tree | 304 | 1,030 | 780 | 1,651 |
| category | 291 | 981 | 867 | 1,767 |
| delivery check | 305 | 1,296 | 874 | 2,798 |
| product | 630 | 1,697 | 1,556 | 3,284 |
| home: featured products | 658 | 1,662 | 1,860 | 3,061 |
| list | 1,023 | 1,967 | 2,186 | 3,976 |
| suggestions | 884 | 2,343 | 2,451 | 4,965 |
| filters | 957 | 2,549 | 3,846 | 5,674 |
| list, filtered and sorted | 892 | 2,689 | 4,041 | 6,144 |
| search | 1,666 | 3,268 | 3,766 | 6,499 |
| search, misspelt | 1,967 | 4,492 | 5,233 | 9,720 |
| related products | 3,110 | 4,774 | 5,235 | 6,859 |

Even the category tree and the delivery check, which do not look at products, took a third of a second and more: the API process was saturated, and everything waited behind the heavy requests. The visitors got 17 answers a second instead of 47.

To tell the cost of a request from the waiting, each was then asked alone, five times, with nothing else asking (`median`; the machine was still busy with other agents' work):

| One request, alone | Median | Note |
| --- | --- | --- |
| category tree | 29 ms | |
| a product of the large category | 18 ms | |
| suggestions for "hin" | 101 ms | |
| search for "hinge" (202 products match) | 234 ms | |
| the large category's list, first page, no order | 305 ms | the database pages it; total 10,000 |
| the large category's filters | 677 ms | says total **5,000** |
| related products of a product of the large category | 811 ms | |
| the large category's list ordered by price | 994 ms | says total **5,000** |
| search for "hinqe" (misspelt) | 1,248 ms | |
| for comparison: a sample category's list ordered by price | 142 ms | 5 products |

And the two search statements again, 10,040 search rows, 10,316 distinct words:

```
== Products for the word "hinge"
Limit  (actual time=6.598..6.643 rows=202 loops=1)
  ->  Sort  (actual time=6.596..6.616 rows=202 loops=1)
        ->  Hash Join  (actual time=0.549..6.096 rows=202 loops=1)
              ->  Seq Scan on products p  (actual time=0.011..3.826 rows=10040 loops=1)
                    Filter: (publication_state = 'published'::publication_state)
              ->  Hash  ->  Bitmap Heap Scan on product_search s  (actual time=0.129..0.421 rows=202 loops=1)
                    ->  Bitmap Index Scan on product_search_document_idx  (actual time=0.098..0.098 rows=202 loops=1)
Execution Time: 6.723 ms

== The nearest known word for "hinqe"
Function Scan on q  (actual time=402.422..402.424 rows=1 loops=1)
  Buffers: shared hit=2339
  CTE vocabulary
    ->  Function Scan on ts_stat  (actual time=394.738..395.713 rows=10316 loops=1)
  SubPlan 2
    ->  CTE Scan on vocabulary v  (actual time=399.232..399.232 rows=0 loops=1)
  SubPlan 3
    ->  Limit  ->  Sort  ->  CTE Scan on vocabulary v_1  (actual time=0.104..3.155 rows=1 loops=1)
Execution Time: 402.663 ms
```

Finding the products stays fast (the index is used; 7 ms). Finding the nearest word went from 1.7 ms to **403 ms**, all of it `ts_stat` reading every search row.

## Findings

| No. | Severity | Finding |
| --- | --- | --- |
| P1 | high, against the stated target at this size | Lists with a filter or an order, the filters, related products and search read up to 5,000 products into the API on every request |
| P2 | medium | The same cap of 5,000 silently cuts long lists short |
| P3 | medium | A misspelt search rebuilds the vocabulary of the whole catalogue |
| P4 | note | One slow request delays every other request of the one API process |

### P1. Work that grows with the size of a category, done in the API on every request (high at ten thousand products; nothing at forty)

- **Why this severity.** The project's target, p95 under 500 ms, is missed by a factor of six at 10,000 products under the proposed load, and single requests alone take 0.7 to 1.2 s. At the launch size it is met with a wide margin, so this decides how far the catalogue can grow, not whether the store can open.
- **Where.** `apps/api/src/modules/catalogue/catalogue.service.ts`: `listingRows` reads every public product that a condition selects (up to `LISTING_LIMIT = 5000`), each with its sizes, offers and prices, and `listing.ts` filters, counts and orders them in memory. It is called by `listProducts` whenever an order or a filter is asked for, by `categoryFilters` always, by `relatedProducts` always (every other product of the category), and by `find` for up to 1,000 search candidates. This was a deliberate choice of Phase 5 (ADR 0018: filtering, counting and ordering are pure functions); it is right for hundreds of products.
- **Reproduce.** `node scripts/qa/make-large-catalogue.mjs`, start the build (`serve.mjs start`), then `node scripts/qa/load-catalogue.mjs http://127.0.0.1:3200 --only-category qa-load-catalogue`.
- **Fix proposed.** Decide first how large the catalogue is meant to become. For thousands of products in a category: let the database filter, order, count and page (the specification values are already JSON in `products.attributes`; a generated column or a table of values with an index serves the filters), keep the pure functions for the shape of the answer, and choose related products with one statement that counts shared values and takes four. Short of that: cache a category's listing rows in the process for a few seconds, which would have taken most of this load away, at the price of a list that is seconds old.

### P2. Long lists are cut at 5,000 without saying so (medium)

- **Why medium.** It is a wrong answer, not a slow one: a buyer who orders a long list by price or picks a filter is shown a list that silently leaves out half the category, and the counts beside the filters are wrong. It needs a category (with its subcategories) of more than 5,000 public products, which the store does not have today.
- **Where.** `catalogue.service.ts`, `listingRows`: `take: LISTING_LIMIT`.
- **Reproduce.** With the generated catalogue: `GET /api/v1/products?category=qa-load-catalogue` says `total: 10000`; the same with `&sort=price_asc` says `total: 5000`; `GET /api/v1/categories/qa-load-catalogue/filters` says `total: 5000` and its brand counts add up to 5,000. Related products are chosen from the first 5,000 only.
- **Fix proposed.** P1's fix removes the cap. Until then: a test that fails when a category passes the cap, or an answer that says the list is incomplete.

### P3. The spelling check reads every search row (medium)

- **Why medium.** One request in a hundred of the proposed load, but each costs 0.4 s of database time at 10,000 products and holds a connection for it; a visitor who types badly, or a script that sends nonsense words, makes the store slow for everyone. The general request limit (300 a minute for one address) is the only brake.
- **Where.** `apps/api/src/modules/catalogue/search.provider.ts`, `checkWords`: `ts_stat('SELECT s."document" FROM "product_search" …')` inside a `MATERIALIZED` common table expression, run for every search that has a word the catalogue does not know.
- **Reproduce.** `node scripts/qa/explain-search.mjs` with the generated catalogue in place (403 ms), and without (1.7 ms).
- **Fix proposed.** Keep the vocabulary in a table of its own (word, number of products), refreshed by the trigger function that already writes `product_search` or by the worker, with an index for the first letter (or `pg_trgm` for the nearest word); `checkWords` then reads a few hundred rows.

### P4. One process, one queue (note)

Under the large catalogue the cheapest requests took 0.3 to 0.9 s although they cost 20 to 30 ms alone: Node runs the API on one thread, and turning thousands of rows into objects keeps it busy. With P1 fixed this goes away at this load. It is also the reason not to read the numbers above as the limit of the database: the database was not what was busy. How many API processes a deployment runs, and that the request counters are per process (security review, finding F10), belong to the deployment plan.

## What a catalogue of ten thousand products needs measured again

1. The same three runs on the final build with the sample catalogue: done on 23 December 2026 on the development machine (see "Other work on the machine" above). They are the baseline to compare later builds with; repeat them on the deployment's own hardware.
2. After P1 to P3 are dealt with: the generated catalogue again, the whole mix and the large category alone.
3. A catalogue shaped like the real one: the real number of categories and products in each, real titles (the vocabulary), pictures, stock records, price tiers. The generated one is a worst case for lists and related products and a fair case for search.
4. The pages, not only the API: the web server renders every page on the server and asks the API for several things for each.
5. The buying path under load (cart, checkout, placing an order, stock holds), which this script leaves out on purpose and which has locks of its own.
6. More visitors than 25, to find where the store stops holding, and a run of an hour, to see memory and connections.
7. On the deployment's own hardware and database, with the number of API processes it will have.

## How to repeat it

```
# Once: a seeded private test database (migrations are not applied by these scripts)
node scripts/qa/serve.mjs seed  --database hardware_qa_test

# Start the build on ports 3200 and 4273, measure three times, stop
node scripts/qa/serve.mjs start --database hardware_qa_test --state <folder>
node scripts/qa/load-catalogue.mjs http://127.0.0.1:3200 --seed 1 \
     --pincodes 560001,560002,560003,560004,560008,560011,560025,560034,560038,560076,560100
node scripts/qa/load-catalogue.mjs http://127.0.0.1:3200 --seed 2 --pincodes …
node scripts/qa/load-catalogue.mjs http://127.0.0.1:3200 --seed 3 --pincodes …

# The second data point
node scripts/qa/make-large-catalogue.mjs --database hardware_qa_test --products 10000
node scripts/qa/explain-search.mjs       --database hardware_qa_test
node scripts/qa/load-catalogue.mjs http://127.0.0.1:3200 --seed 1 --pincodes …
node scripts/qa/load-catalogue.mjs http://127.0.0.1:3200 --seed 1 --pincodes … --only-category qa-load-catalogue
node scripts/qa/make-large-catalogue.mjs --database hardware_qa_test --remove

node scripts/qa/serve.mjs stop --state <folder>
```

`load-catalogue.mjs` exits with 0 when the overall p95 is within `--p95-limit` (500 ms unless given), with 1 when it is above, with 2 when the run is not valid (more than 1 in 100 requests failed, or one was refused by the request limit) and with 3 when it could not start. `--json-out <file>` writes the numbers as JSON. The PIN codes are the sample ones of the seeded database; without `--pincodes` the script asks for well-formed PIN codes that the store mostly does not serve.

`scripts/qa/serve.mjs --profile load` raises the request limits; it was **not** used for the numbers here, which were measured with the limits a deployed site has.
