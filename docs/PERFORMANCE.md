# Performance

What the store's public pages cost a browser, measured before anything was changed, what was changed because of the numbers, and what was looked at and left alone. Phase 11 asks for "measured performance documented" and "no P0 regressions"; this file is the first of the two.

- The script: [`scripts/qa/measure-pages.mjs`](../scripts/qa/measure-pages.mjs). Its header says what every option does.
- The raw results: [`docs/perf/before.json`](perf/before.json) and [`docs/perf/before-slow4g.json`](perf/before-slow4g.json). Each holds every figure below, the range of the timings, the caching header each kind of file came with, and every file of each page's first load.
- The "after" tables are at the end, with the commands that produce them.

## 1. How the pages were measured

Chromium (the Playwright that the browser tests use, headless) loads each page with an empty cache, and then once more in a new tab of the same browser profile, which is a visitor coming back. Per page that is done at the two ends of the range of the UI specification, 360 px (a phone: 3 device pixels to one, touch) and 1440 px. The figures are what the browser itself reports: the navigation and resource timings for bytes and for the time to first byte, and its `largest-contentful-paint` and `layout-shift` entries. Each figure is the median of the loads.

- **HTML**: bytes on the wire, and in brackets the size once unpacked. **TTFB**: from sending the request to the first byte of the answer.
- **Scripts, styles, fonts, images, other**: the number of requests and the bytes on the wire. A file taken from the cache is a request of 0 kB.
- **LCP**: when the largest thing in the first screen was painted, and which element it was. **CLS**: the sum of the layout shifts that no input caused (0 is "nothing moved"; up to 0.1 counts as good).

Pages: the home page, a category list (`/c/door-window-fittings`), a search (`/search?q=hinge`), a product (`/p/stainless-steel-butt-hinge-100mm`) and the empty cart, as a visitor who is not signed in. **The sample catalogue has no photographs**: every product shows the drawing of its category, which is part of the page's own markup. So a sixth page was added: a sample product (`/p/tower-bolt-150mm-satin`) to which the script gave three generated test pictures (1600 × 1200 JPEG, 231 to 241 kB each, labelled as test pictures in their descriptions) through the back office, as staff would.

### Conditions of the "before"

| | |
| --- | --- |
| Build | Phase 8 (commit `e8cdfe8`): `apps/api/dist` and `apps/web/build` as built on 20 December 2026, started with `scripts/qa/serve.mjs` (profile `load`, no worker), `APP_ENV=test` |
| Data | database `hardware_perf_test` with the Phase 0 to 8 migrations and the seeded sample catalogue: 40 products, 73 sizes with stock, and the three test pictures |
| Machine | Windows 11 Pro (10.0.26300), Intel Core i7-10610U (4 cores, 8 threads, 1.8 GHz), 32 GB, Node 26.14.0, Chromium 161.0.8219.4 headless |
| Network | browser, web server, API and database on the one machine, over loopback, plain HTTP/1.1 with gzip. No TLS, no CDN, no distance |
| When | 22 December 2026, 21:46 to 21:57 IST. Other agents were compiling and running tests on the same machine at the time |

**Read the timings with that in mind.** Bytes, request counts and layout shift do not depend on how busy the machine is, and the decisions below rest on them. The timings on loopback say only that nothing is slow on the server side: the same page measured twice a few minutes apart differed by several hundred milliseconds. For timings that mean something the pages were measured a second time with the browser's connection held to 1.6 Mbit/s down, 750 kbit/s up and 150 ms per round trip (`--network slow4g`), where the time follows the bytes and the round trips and hardly the machine.

## 2. Before

### 2.1 Loopback, median of 5 loads

| Page | Width | Cache | HTML kB (unpacked) | TTFB ms | Scripts | Styles | Fonts | Images | Other | Requests | Total kB | LCP ms (element) | CLS |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 360 | cold | 12.2 (78.8) | 80 | 25 / 169.9 | 1 / 9.3 | 5 / 109.3 | 0 / 0.0 | 1 / 2.0 | 33 | 302.7 | 924 (p) | 0.000 |
| Home | 360 | warm | 12.2 (78.8) | 61 | 25 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 1 / 0.0 | 33 | 12.2 | 896 (p) | 0.000 |
| Home | 1440 | cold | 12.2 (78.8) | 72 | 25 / 169.9 | 1 / 9.3 | 5 / 109.3 | 0 / 0.0 | 1 / 2.0 | 33 | 302.7 | 1144 (h1) | 0.000 |
| Home | 1440 | warm | 12.2 (78.8) | 74 | 25 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 1 / 0.0 | 33 | 12.2 | 1136 (h1) | 0.000 |
| Category list | 360 | cold | 11.2 (73.6) | 127 | 29 / 200.2 | 1 / 9.3 | 5 / 109.3 | 0 / 0.0 | 1 / 2.0 | 37 | 331.9 | 1048 (p) | 0.000 |
| Category list | 360 | warm | 11.2 (73.6) | 84 | 29 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 1 / 0.0 | 37 | 11.2 | 1056 (p) | 0.000 |
| Category list | 1440 | cold | 11.2 (73.6) | 70 | 29 / 200.2 | 1 / 9.3 | 7 / 181.1 | 0 / 0.0 | 1 / 2.0 | 39 | 403.8 | 1028 (p) | 0.000 |
| Category list | 1440 | warm | 11.2 (73.6) | 64 | 29 / 0.0 | 1 / 0.0 | 7 / 0.0 | 0 / 0.0 | 1 / 0.0 | 39 | 11.2 | 916 (p) | 0.000 |
| Search | 360 | cold | 10.4 (56.2) | 76 | 29 / 200.6 | 1 / 9.3 | 5 / 109.3 | 0 / 0.0 | 3 / 3.1 | 39 | 332.6 | 992 (p) | 0.000 |
| Search | 360 | warm | 10.4 (56.2) | 93 | 29 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 3 / 0.6 | 39 | 11.0 | 968 (p) | 0.000 |
| Search | 1440 | cold | 10.4 (56.2) | 84 | 29 / 200.6 | 1 / 9.3 | 7 / 181.1 | 0 / 0.0 | 3 / 3.1 | 41 | 404.5 | 1012 (h1) | 0.000 |
| Search | 1440 | warm | 10.4 (56.2) | 79 | 29 / 0.0 | 1 / 0.0 | 7 / 0.0 | 0 / 0.0 | 3 / 0.6 | 41 | 11.0 | 964 (h1) | 0.000 |
| Product | 360 | cold | 11.7 (62.6) | 111 | 41 / 223.1 | 1 / 9.3 | 6 / 144.6 | 0 / 0.0 | 1 / 2.0 | 50 | 390.7 | 1088 (h1) | 0.000 |
| Product | 360 | warm | 11.7 (62.6) | 94 | 41 / 0.0 | 1 / 0.0 | 6 / 0.0 | 0 / 0.0 | 1 / 0.0 | 50 | 11.7 | 1068 (h1) | 0.000 |
| Product | 1440 | cold | 11.7 (62.6) | 117 | 41 / 223.1 | 1 / 9.3 | 6 / 144.6 | 0 / 0.0 | 1 / 2.0 | 50 | 390.7 | 1296 (dd) | 0.000 |
| Product | 1440 | warm | 11.7 (62.6) | 94 | 41 / 0.0 | 1 / 0.0 | 6 / 0.0 | 0 / 0.0 | 1 / 0.0 | 50 | 11.7 | 1148 (dd) | 0.000 |
| Cart (empty) | 360 | cold | 7.9 (40.6) | 45 | 37 / 216.9 | 1 / 9.3 | 3 / 72.0 | 0 / 0.0 | 1 / 1.9 | 43 | 308.0 | 1036 (p) | 0.000 |
| Cart (empty) | 360 | warm | 7.9 (40.6) | 41 | 37 / 0.0 | 1 / 0.0 | 3 / 0.0 | 0 / 0.0 | 1 / 0.0 | 43 | 7.9 | 1000 (p) | 0.000 |
| Cart (empty) | 1440 | cold | 7.9 (40.6) | 34 | 37 / 216.9 | 1 / 9.3 | 3 / 72.0 | 0 / 0.0 | 1 / 1.9 | 43 | 308.0 | 1172 (p) | 0.000 |
| Cart (empty) | 1440 | warm | 7.9 (40.6) | 40 | 37 / 0.0 | 1 / 0.0 | 3 / 0.0 | 0 / 0.0 | 1 / 0.0 | 43 | 7.9 | 992 (p) | 0.000 |
| Product, 3 pictures | 360 | cold | 11.5 (61.3) | 113 | 41 / 223.1 | 1 / 9.3 | 5 / 109.3 | 3 / 707.4 | 1 / 2.0 | 52 | 1062.6 | 1104 (img) | 0.000 |
| Product, 3 pictures | 360 | warm | 11.5 (61.3) | 82 | 41 / 0.0 | 1 / 0.0 | 5 / 0.0 | 3 / 0.0 | 1 / 0.0 | 52 | 11.5 | 964 (img) | 0.000 |
| Product, 3 pictures | 1440 | cold | 11.5 (61.3) | 74 | 41 / 223.1 | 1 / 9.3 | 5 / 109.3 | 3 / 707.4 | 1 / 2.0 | 52 | 1062.6 | 988 (img) | 0.000 |
| Product, 3 pictures | 1440 | warm | 11.5 (61.3) | 79 | 41 / 0.0 | 1 / 0.0 | 5 / 0.0 | 3 / 0.0 | 1 / 0.0 | 52 | 11.5 | 828 (img) | 0.000 |

Scripts, styles, fonts, images and other: number of requests / kB on the wire. A file taken from the browser cache counts as a request of 0 kB.

Over all cold loads the time to first byte ranged from 30 to 159 ms and the LCP from 808 to 1,956 ms. Layout shift was 0.000 on every warm load and at most 0.003 on a cold one.

### 2.2 Held to a slow connection, median of 3 loads

Bytes and requests are those of 2.1. The time to first byte is the 150 ms of the emulated round trip.

| Page | Width | Cold LCP ms (element) | Warm LCP ms | Cold CLS, median | Cold CLS, worst load | Cold total kB | Warm total kB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 360 | 1500 (p) | 896 | 0.000 | 0.000 | 302.7 | 12.2 |
| Home | 1440 | 1656 (p) | 1156 | 0.005 | 0.005 | 302.7 | 12.2 |
| Category list | 360 | 1720 (p) | 996 | 0.000 | 0.000 | 331.9 | 11.2 |
| Category list | 1440 | 1504 (p) | 1116 | 0.038 | 0.038 | 403.8 | 11.2 |
| Search | 360 | 1812 (p) | 1028 | 0.001 | 0.001 | 332.6 | 11.0 |
| Search | 1440 | 1668 (h1) | 956 | 0.001 | 0.014 | 404.5 | 11.0 |
| Product | 360 | 1704 (h1) | 1124 | 0.000 | 0.118 | 390.7 | 11.7 |
| Product | 1440 | 1652 (dd) | 1132 | 0.001 | 0.005 | 390.7 | 11.7 |
| Cart (empty) | 360 | 1552 (p) | 784 | 0.001 | 0.001 | 308.0 | 7.9 |
| Cart (empty) | 1440 | 1556 (p) | 788 | 0.003 | 0.003 | 308.0 | 7.9 |
| Product, 3 pictures | 360 | 4116 (img) | 960 | 0.000 | 0.000 | 1062.6 | 11.5 |
| Product, 3 pictures | 1440 | 3988 (img) | 776 | 0.004 | 0.004 | 1062.6 | 11.5 |

### 2.3 What the numbers say

1. **A returning visitor downloads the page and nothing else.** Warm loads are 8 to 12 kB: the HTML. All scripts, styles, fonts and pictures come from the cache (0 kB). The caching headers that were there already do their work: `public, max-age=31536000, immutable` on every file under `/assets`, `public, max-age=86400` on product pictures, `no-store` on every page.
2. **Nothing moves.** On loopback the layout shift is nil. Pictures have `width` and `height`, and the drawings are part of the markup. On the slow connection a late font moves text a little on a first visit (finding 5).
3. **A first visit is 300 to 400 kB in 33 to 51 requests**: 170 to 223 kB of scripts, 9 kB of styles, 72 to 181 kB of fonts and 8 to 12 kB of HTML. The largest paint is text on every page of the sample catalogue, at about 1.5 to 1.8 s on the slow connection.
4. **Photographs are where the weight is.** The product with three pictures is 1,063 kB, of which 707 kB are pictures, and its largest paint (the picture) comes at 4.0 to 4.1 s on the slow connection against 1.65 to 1.7 s for the same page without photographs. The page shows one picture at 320 px height and three thumbnails of 64 px, and downloads all three files in full for it: two thirds of the picture bytes (466 kB) are spent on two thumbnails. `loading="lazy"` on the thumbnails cannot help, because they are in the first screen.
5. **The rupee sign costs up to 87 kB of fonts.** `₹` (U+20B9) is not in the "latin" part of the fonts, and it is the only character on these pages that is not. So a page that shows a price fetches the "latin-ext" file of each font a price is set in: Inter 400 (35.3 kB), Inter 600 (36.6 kB) and Barlow Semi Condensed 600 (15.1 kB). That is the difference between 109 kB and 181 kB of fonts on the category list at 1440 px, 18 % of that page's first visit. These files are not preloaded, so on the slow connection they arrive after the text is drawn and the text moves: CLS 0.038 on the category list at 1440 px, and 0.118 on one of three loads of the product page at 360 px, which is over the 0.1 that counts as good.
6. **The product and cart pages load contract modules they do not use.** See section 4.3.
7. **The search page asks for suggestions twice on arrival** (`/api/v1/search/suggest`, 0.3 to 0.7 kB each), before anything has been typed. Small, and also not cacheable; it is two API requests per search page view that nobody asked for.

## 3. What was changed, and the number each change should move

Only two things were changed. Both are small; the measurements did not justify more.

### 3.1 The main picture of a product is fetched first (`apps/web/app/routes/product.tsx`)

- The main picture got `fetchPriority="high"`. It keeps its `width` and `height` and stays without `loading="lazy"`: it is the first picture of the page and its largest paint.
- The thumbnails keep `loading="lazy"` and their sizes, and got `decoding="async"` and `fetchPriority="low"`.

**Should move:** the cold LCP of "Product, 3 pictures" under `--network slow4g` (4,116 ms at 360 px, 3,988 ms at 1440 px before). The three files are the same size and were fetched side by side, sharing the connection; the main one should now be ahead of the other two. **Should not move:** bytes and requests (1,062.6 kB, 52 requests: the same files are still fetched), CLS (0.000), and every page without photographs. If the "after" shows no gain here, the attribute costs nothing and the real remedy is section 5.1.

The product card (`app/components/catalogue/product-card.tsx`) was not changed: it has no `<img>`. It shows the category's drawing, which is inline SVG with a fixed aspect ratio, so there is nothing to size, to defer or to fetch. The staff product page already had `width`, `height` and `loading="lazy"` on its previews.

### 3.2 The caching rule is now written down once and tested (`apps/web/server/static-files.ts`)

The rule was two options of `express.static` inside `server.ts`, which no test reached. It is now a module of its own with a spec (`static-files.spec.ts`, 27 tests), and `server.ts` calls it.

| What is asked for | `Cache-Control` before | now |
| --- | --- | --- |
| A file under `/assets` whose name carries a content hash (every script, style and font of the build) | `public, max-age=31536000, immutable` | the same |
| A file under `/assets` whose name carries no hash (the build writes none today) | `public, max-age=31536000, immutable` | `public, max-age=3600` |
| An address under `/assets` that names no file | 404 with no caching header | 404 with `no-store` |
| A file from `public/` (favicon, share picture, `no-script.css`) | `public, max-age=3600` | the same |
| A page, an account page, a redirect | untouched by this code; `no-store` from the page renderer | the same, and now a test says so |

**Should move:** nothing in the tables, and that is the point: scripts, styles and fonts must stay at 0 kB on every warm load, and the HTML must stay `no-store`. It was checked on the Phase 8 pages with the new code: every row had the same requests and the same bytes per kind as in 2.1 (the HTML differed by at most 5 bytes, which is the per-request nonce), and the headers were the same. What changes is what happens when something goes wrong: a file without a hash can no longer be pinned in browsers for a year, and a "not found" during a release (a page of the new build asking a server that still runs the old one) is not kept.

### 3.3 Looked at and left as it is

- **Pictures keep one day** (`public, max-age=86400`, set by the API in `catalogue.controller.ts`, passed through by the web server unchanged). A picture never changes under its name, so a year and `immutable` would be correct for the bytes. But a picture can be withdrawn (approval taken back, product unpublished), and a day is how long a withdrawn picture may still be shown from a cache. Warm loads already fetch no picture (0 kB), so a longer life would move no number here.
- **Files from `public/` keep one hour.** Their names carry no hash. Within the hour they cost nothing; after it, one conditional request each.
- **Pages stay `no-store`.** Every page carries a per-request script nonce and, for a signed-in visitor, their own details. A warm visit therefore always costs the HTML (8 to 12 kB) and the server's time for it. Caching public pages would need the nonce and the session out of the markup; nothing measured here asks for that.

## 4. Scripts: what the router splits, and what is loaded where it is not needed

Read from the listing of the Phase 8 build, the "before" of this document (`apps/web/build/client/assets`, 134 script files, 1,099 kB unpacked, 364 kB gzipped in all), and its route manifest (85 routes). Nothing was rebuilt. The final build has more files (173 script files on 23 December 2026); what its pages load is in section 8.

### 4.1 What is split already

Every route is a file of its own, loaded only for its page (home 6.8 kB, category 5.7 kB, product 15.1 kB, cart 9.6 kB, the largest staff page 12.3 kB; unpacked). No staff or account page is loaded by a public page. Shared code is in chunks that are fetched once and then cached for a year:

| Chunk | Unpacked | Gzipped | Loaded by |
| --- | ---: | ---: | --- |
| `entry.client` (React, React DOM) | 222.4 kB | 69.6 kB on the wire | every page |
| `components` (React Router) | 124.7 kB | 40.2 kB | every page |
| `schemas` (Zod and the shared schemas) | 90.3 kB | 25.1 kB | category, search, product, cart; not the home page |
| `manifest` (the list of all 85 routes) | 85.4 kB | 4.9 kB | every page |
| `form` (React Hook Form and the form components) | 39.6 kB | 14.1 kB | every page, through the root layout |
| `query` (TanStack Query) | 15.3 kB | 5.3 kB | every page, through the root layout |
| `icon` | 13.8 kB | 5.5 kB | every page |
| `form-schemas` (every form's schema, in one file) | 11.8 kB | 4.4 kB | every page that has a form |

### 4.2 What a first visit pays

Scripts on the wire: home 169.9 kB in 25 files, category and search 200 kB in 29, cart 216.9 kB in 37, product 223.1 kB in 41. About 110 kB of each is React and React Router, which no splitting removes.

### 4.3 Loaded where it is not needed

1. **Product and cart: eight contract modules for forms they do not have.** `app/lib/form-schemas.ts` holds the schema of every form of the site and so imports every contract module. The product page needs one schema from it (packs to add to the cart) and gets `catalogue-admin`, `identity`, `inventory`, `checkout`, `fulfilment`, `payments`, `addresses` and `business` with it: 12 of its 41 script requests and about 16 kB gzipped (7 % of its scripts). Remedy: the cart's two schemas in a file of their own (`app/lib/form-schemas-cart.ts`), imported by `product.tsx` and `cart.tsx`. Not done here: `form-schemas.ts` was being edited by several streams at once. It should move "Product" and "Cart" from 41 and 37 script requests to about 29 and 25, and their scripts by about 16 kB.
2. **Every page: React Hook Form through the root layout** (14.1 kB gzipped, 8 % of the home page's scripts). The header's sign-out button comes from `components/ui/form.tsx`, which also holds `ValidatedForm` and with it the form library. Remedy: `ActionButton` in a file of its own. Should move the scripts of home, category and search by about 14 kB.
3. **Every page: TanStack Query** (5.3 kB gzipped), provided by the root layout and used by the status page alone. Small; leave it until something else needs the root layout changed.
4. **The route list** (4.9 kB gzipped on every page) names all 85 routes, staff pages included. It holds addresses and file names, nothing private, and the pages behind them check the role on the server. React Router can send only the routes a page links to (`routeDiscovery`); at 4.9 kB that is not worth a change of configuration now.

## 5. What properly sized pictures would need

No image-resizing dependency may be added in this phase, so nothing here was built.

### 5.1 Sizes made when a picture is uploaded

Today one file is stored per picture, as uploaded (up to the upload limit), and every place that shows it fetches that file: 231 to 241 kB each for a 64 px thumbnail in the measurement. What is needed:

1. A resizing library in the API (`sharp` is the usual choice; it has an install script, so it needs a decision under ADR 0012 and the owner's approval of the dependency).
2. At upload, after the kind of file has been read from its bytes as now: three or four stored widths per picture (for example 128, 320, 640 and 1280 px, never larger than the original), in WebP with a JPEG fallback or in JPEG alone, written through `MediaStorage` under names the server makes up.
3. The widths in the public shape: `images[].sources` (address, width) beside the existing `url`, `width` and `height`, which stay (fields are only added to that shape).
4. `srcSet` and `sizes` on the two `<img>` elements of the product page, and on the product card if it ever shows photographs.
5. Existing pictures resized once by a script, or on first request.

**What it should move**, from the measurement: the two thumbnails from 466 kB to a few kB each, the main picture on a phone from about 235 kB to about 30 to 60 kB; the cold "Product, 3 pictures" page from 1,063 kB to about 420 kB, and its LCP on the slow connection from 4.0 s towards the 1.7 s of the page without photographs.

### 5.2 When product cards show photographs

They do not today. When they do, a list of 24 cards is 24 pictures: the first row needs neither `loading="lazy"` nor low priority (the first card of a list is likely to be its largest paint), every later row needs `loading="lazy"` and `decoding="async"`, and every picture needs `width` and `height` so that the grid does not move as they arrive. Without 5.1 a list of 24 full-size pictures would be 5 to 6 MB.

## 6. Fonts

Fonts are served by the site itself, with a hash in the name and a year's life, and the three used in the first screen are preloaded. Two findings, neither changed here because both are decisions about the font files (ADR 0013, `npm run assets`):

1. **The rupee sign** (finding 5 of section 2.3): up to 87 kB of "latin-ext" files, fetched late, for one character. Remedies, cheapest first: let `₹` fall back to the system font by not declaring the "latin-ext" faces (every current system has the glyph; a design decision); or build a subset of each font that holds only `₹` and name it in the faces' `unicode-range` (needs a subsetting tool at asset-build time); or preload the "latin-ext" files on pages that show prices (removes the shift, keeps the bytes). Should move: fonts on category and search at 1440 px from 181 kB to 109 kB or less, and the cold CLS on the slow connection (0.038, worst 0.118) to 0.
2. **The monospace font** (JetBrains Mono, 22.1 kB) is fetched by every page that shows a product code. It is one file, cached for a year.

## 7. Paging

Every list of the Phase 8 build was checked in the code (57 `GET` routes read at commit `e8cdfe8`), and the public product list and the search were measured.

**Measured** (API of the "before" build, 40 sample products): `GET /products` answers 24 products of 40 with `total: 40` (8.3 kB), `?page=2` the other 16, `?pageSize=100` all 40, and `?pageSize=101` is refused with 422 `VALIDATION_FAILED`. `GET /search?q=demo` does the same (24, then 16; 101 refused). The search page shows its pager.

**Paged on the server (18 lists):** each takes `page` and `pageSize` checked by its schema (largest page 100; 50 for a buyer's own orders and returns), the page number is in the address, and the page shows a pager. The cut is made in SQL (`skip`/`take` or `LIMIT`/`OFFSET`) for the staff lists of audit events, businesses, products, imports and the rows of one import, PIN codes, staff accounts, stock, sizes without stock records, the movements of one stock record, orders, shipments, returns and suppliers, and for a buyer's own orders and returns.

**Paged, but the page is cut in memory:**

- `GET /products` with a sort or a filter, `GET /categories/:slug/filters` (always) and `GET /products/:slug/related` read the whole category first, up to a fixed limit of 5,000 products, and then sort, count and cut. A sorted or filtered category list therefore reads the category twice per request, whatever the page number. Beyond 5,000 products the oldest 5,000 are used, silently.
- `GET /search` reads up to 1,000 candidates and cuts the page from them; totals and filter counts are at most 1,000.
- This is known issue 37 of `docs/PROJECT_STATUS.md`. It is correct for the sample catalogue and for a catalogue of some thousands of products; it is the first thing to move into SQL when the catalogue grows.

**Not paged, and growing with the data (for the lead):**

1. `GET /admin/brands`: the whole table, shown as one table without a pager on `/admin/brands` and as a choice list on the product forms. Any catalogue staff can add a brand and none is ever deleted.
2. `GET /admin/suppliers/:id`: every item the supplier supplies, in one table without a pager. One row per size, so it grows with the catalogue.
3. `GET /admin/orders`: the list is paged, but each request first reads the ids of **all** orders that need attention (raw SQL without a limit in `payments.service.ts`) and passes them back as an `IN (…)` list.
4. The catalogue import reads every category, every brand, every product code and every product on each upload, and again inside the transaction that commits it.
5. A product's sizes have no upper bound: the product page and the staff product page read all of them (one import file can give a product up to 500).
6. The members of a business and the list of delivery zones have no bound in code; both grow slowly, by hand.

**Not paged, and bounded:** categories (two levels, added by an administrator with a reason), warehouses, delivery methods and their rates, a cart's lines (at most 50), an account's addresses (at most 20), the lines of one order or return (at most 50), the rows of one import (at most 500), a product's pictures (at most 8), search suggestions (6 products, 3 categories), related products (4), the home page's featured products (the first 24, without a link to more).

No schema bounds the page number itself. A very large one is a very large `OFFSET`; the pages bound it in the address (10,000 on the storefront), the API does not.

## 8. After

Measured on 23 December 2026 between 01:18 and 01:27, on the build of Phases 9 to 11 after their code review (uncommitted, on top of commit `e8cdfe8`). Same machine, same database, same pages, same commands as the "before"; no browser test, load run or build ran beside it (an agent was reading and editing test files meanwhile). The JSON files are `docs/perf/after.json` and `docs/perf/after-slow4g.json`. The commands were these:

```bash
cd "C:/Users/Admin/Desktop/SJK-Complex"
S="$TEMP/sjk-perf-servers"   # the folder of the "before" run if it still exists (see the notes): the test pictures are stored in it
O="--database hardware_perf_test --api-port 3300 --web-port 4373 --state $S --profile load --no-worker"

# 1. The final build must exist (npm run build). Bring the measurement database up to it:
U=$(grep '^TEST_DATABASE_URL=' .env | cut -d= -f2-)
DATABASE_URL="${U%/*}/hardware_perf_test" npm run db:deploy -w @app/api
node scripts/qa/serve.mjs seed $O

# 2. Start the build, measure, stop it.
node scripts/qa/serve.mjs start $O
node scripts/qa/measure-pages.mjs --base http://127.0.0.1:4373 --runs 5 --pictures \
  --label after --out docs/perf/after.json --markdown "$OUT/after.md"
node scripts/qa/measure-pages.mjs --base http://127.0.0.1:4373 --runs 3 --network slow4g --pictures \
  --label after --out docs/perf/after-slow4g.json --markdown "$OUT/after-slow4g.md"
node scripts/qa/serve.mjs stop $O
```

Notes for that run:

- `--pictures` gives `/p/tower-bolt-150mm-satin` its three test pictures if it has none. The database keeps the pictures of the "before" run; their files are in the `media` folder of the `--state` folder that run used. Start the servers with that same folder and the pictures are simply there. If the folder is gone, the script stops and says so; then empty the database first (`dropdb` and `createdb` of `hardware_perf_test` as in the agents' rules, then step 1 again), so that the pictures are made anew; they are generated the same way every time (three JPEG files of 1600 × 1200, about 235 kB each).
- `$OUT` is a folder outside the repository. The two Markdown files written there are the tables of 8.1 and 8.2 below; they are not kept as files. The shorter form of 8.2 takes the cold and warm LCP and the CLS columns.
- Compare first what cannot be noise: requests and kB per kind, warm totals (must stay the HTML alone), CLS. Then the LCP of the slow-connection run. A page of the final build has more on it than the Phase 8 page (wish list, compare, business prices, structured data), so some growth of HTML and scripts is expected; a regression is a warm load that fetches a script, style, font or picture again, a CLS above 0.1, or a cold total that grew by more than the new features explain.

### 8.1 After: loopback, median of 5 loads

| Page | Width | Cache | HTML kB (unpacked) | TTFB ms | Scripts | Styles | Fonts | Images | Other | Requests | Total kB | LCP ms (element) | CLS |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 360 | cold | 13.0 (86.5) | 27 | 36 / 226.4 | 1 / 9.4 | 5 / 109.3 | 0 / 0.0 | 1 / 2.3 | 44 | 360.5 | 552 (p) | 0.000 |
| Home | 360 | warm | 13.0 (86.5) | 25 | 36 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 1 / 0.0 | 44 | 13.0 | 560 (p) | 0.000 |
| Home | 1440 | cold | 13.0 (86.5) | 20 | 36 / 226.4 | 1 / 9.4 | 5 / 109.3 | 0 / 0.0 | 1 / 2.3 | 44 | 360.5 | 540 (h1) | 0.000 |
| Home | 1440 | warm | 13.0 (86.5) | 23 | 36 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 1 / 0.0 | 44 | 13.0 | 560 (h1) | 0.000 |
| Category list | 360 | cold | 11.6 (77.9) | 28 | 37 / 228.8 | 1 / 9.4 | 5 / 109.3 | 0 / 0.0 | 1 / 2.3 | 45 | 361.4 | 572 (p) | 0.000 |
| Category list | 360 | warm | 11.6 (77.9) | 28 | 37 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 1 / 0.0 | 45 | 11.6 | 516 (p) | 0.000 |
| Category list | 1440 | cold | 11.6 (77.9) | 30 | 37 / 228.8 | 1 / 9.4 | 7 / 181.1 | 0 / 0.0 | 1 / 2.3 | 47 | 433.2 | 592 (p) | 0.000 |
| Category list | 1440 | warm | 11.6 (77.9) | 30 | 37 / 0.0 | 1 / 0.0 | 7 / 0.0 | 0 / 0.0 | 1 / 0.0 | 47 | 11.6 | 576 (p) | 0.000 |
| Search | 360 | cold | 10.7 (59.5) | 28 | 36 / 228.0 | 1 / 9.4 | 5 / 109.3 | 0 / 0.0 | 3 / 3.3 | 46 | 360.8 | 508 (p) | 0.000 |
| Search | 360 | warm | 10.7 (59.5) | 29 | 36 / 0.0 | 1 / 0.0 | 5 / 0.0 | 0 / 0.0 | 3 / 0.6 | 46 | 11.3 | 504 (p) | 0.000 |
| Search | 1440 | cold | 10.7 (59.5) | 27 | 36 / 228.0 | 1 / 9.4 | 7 / 181.1 | 0 / 0.0 | 3 / 3.3 | 48 | 432.7 | 536 (h1) | 0.000 |
| Search | 1440 | warm | 10.7 (59.5) | 27 | 36 / 0.0 | 1 / 0.0 | 7 / 0.0 | 0 / 0.0 | 3 / 0.6 | 48 | 11.3 | 516 (h1) | 0.000 |
| Product | 360 | cold | 12.4 (67.3) | 41 | 44 / 244.7 | 1 / 9.4 | 6 / 144.6 | 0 / 0.0 | 1 / 2.4 | 53 | 413.5 | 648 (h1) | 0.000 |
| Product | 360 | warm | 12.4 (67.3) | 36 | 44 / 0.0 | 1 / 0.0 | 6 / 0.0 | 0 / 0.0 | 1 / 0.0 | 53 | 12.4 | 584 (h1) | 0.000 |
| Product | 1440 | cold | 12.4 (67.3) | 33 | 44 / 244.7 | 1 / 9.4 | 6 / 144.6 | 0 / 0.0 | 1 / 2.4 | 53 | 413.5 | 592 (dd) | 0.000 |
| Product | 1440 | warm | 12.4 (67.3) | 33 | 44 / 0.0 | 1 / 0.0 | 6 / 0.0 | 0 / 0.0 | 1 / 0.0 | 53 | 12.4 | 544 (dd) | 0.000 |
| Cart (empty) | 360 | cold | 8.1 (42.4) | 11 | 35 / 227.9 | 1 / 9.4 | 3 / 72.0 | 0 / 0.0 | 1 / 2.1 | 41 | 319.5 | 488 (p) | 0.000 |
| Cart (empty) | 360 | warm | 8.1 (42.4) | 11 | 35 / 0.0 | 1 / 0.0 | 3 / 0.0 | 0 / 0.0 | 1 / 0.0 | 41 | 8.1 | 480 (p) | 0.000 |
| Cart (empty) | 1440 | cold | 8.1 (42.4) | 10 | 35 / 227.9 | 1 / 9.4 | 3 / 72.0 | 0 / 0.0 | 1 / 2.1 | 41 | 319.5 | 500 (p) | 0.000 |
| Cart (empty) | 1440 | warm | 8.1 (42.4) | 12 | 35 / 0.0 | 1 / 0.0 | 3 / 0.0 | 0 / 0.0 | 1 / 0.0 | 41 | 8.1 | 480 (p) | 0.000 |
| Product, 3 pictures | 360 | cold | 12.1 (66.1) | 36 | 44 / 244.7 | 1 / 9.4 | 5 / 109.3 | 3 / 707.4 | 1 / 2.3 | 55 | 1085.3 | 548 (img) | 0.000 |
| Product, 3 pictures | 360 | warm | 12.1 (66.1) | 31 | 44 / 0.0 | 1 / 0.0 | 5 / 0.0 | 3 / 0.0 | 1 / 0.0 | 55 | 12.1 | 500 (img) | 0.000 |
| Product, 3 pictures | 1440 | cold | 12.1 (66.1) | 31 | 44 / 244.7 | 1 / 9.4 | 5 / 109.3 | 3 / 707.4 | 1 / 2.3 | 55 | 1085.3 | 564 (img) | 0.000 |
| Product, 3 pictures | 1440 | warm | 12.1 (66.1) | 31 | 44 / 0.0 | 1 / 0.0 | 5 / 0.0 | 3 / 0.0 | 1 / 0.0 | 55 | 12.1 | 560 (img) | 0.000 |

Scripts, styles, fonts, images and other: number of requests / kB on the wire. A file taken from the browser cache counts as a request of 0 kB.

### 8.2 After: held to a slow connection, median of 3 loads

Bytes and requests are those of 8.1. The time to first byte is the 150 ms of the emulated round trip.

| Page | Width | Cold LCP ms (element) | Warm LCP ms | Cold CLS, median | Cold CLS, worst load | Cold total kB | Warm total kB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 360 | 1408 (p) | 680 | 0.000 | 0.000 | 360.5 | 13.0 |
| Home | 1440 | 1420 (p) | 680 | 0.005 | 0.005 | 360.5 | 13.0 |
| Category list | 360 | 1360 (p) | 732 | 0.000 | 0.000 | 361.4 | 11.6 |
| Category list | 1440 | 1324 (p) | 744 | 0.020 | 0.038 | 433.2 | 11.6 |
| Search | 360 | 1320 (p) | 676 | 0.001 | 0.001 | 360.8 | 11.3 |
| Search | 1440 | 1336 (h1) | 676 | 0.009 | 0.009 | 432.7 | 11.3 |
| Product | 360 | 1316 (h1) | 736 | 0.119 | 0.119 | 413.5 | 12.4 |
| Product | 1440 | 1316 (dd) | 728 | 0.005 | 0.005 | 413.5 | 12.4 |
| Cart (empty) | 360 | 1352 (p) | 652 | 0.001 | 0.001 | 319.5 | 8.1 |
| Cart (empty) | 1440 | 1360 (p) | 688 | 0.003 | 0.003 | 319.5 | 8.1 |
| Product, 3 pictures | 360 | 3960 (img) | 736 | 0.000 | 0.000 | 1085.3 | 12.1 |
| Product, 3 pictures | 1440 | 3992 (img) | 736 | 0.004 | 0.004 | 1085.3 | 12.1 |

### 8.3 Before and after, the figures that matter

| Figure | Before | After |
| --- | ---: | ---: |
| Warm load, any page: scripts + styles + fonts + images on the wire | 0 kB | 0 kB |
| Home, cold: total / requests | 302.7 kB / 33 | 360.5 kB / 44 |
| Category list at 1440, cold: total / requests | 403.8 kB / 39 | 433.2 kB / 47 |
| Product, cold: total / script requests | 390.7 kB / 41 | 413.5 kB / 44 |
| Product, 3 pictures, cold: total | 1,062.6 kB | 1,085.3 kB |
| Product, 3 pictures, slow connection: LCP at 360 / 1440 | 4,116 / 3,988 ms | 3,960 / 3,992 ms |
| Text pages, slow connection: cold LCP, lowest to highest | 1,500 to 1,812 ms | 1,316 to 1,420 ms |
| Worst cold CLS, loopback | 0.003 | 0.000 |
| Worst cold CLS, slow connection (median / single load) | 0.038 / 0.118 | 0.119 / 0.119 |

### 8.4 What the "after" says

- **The caching rule holds.** A second visit to any page fetches the HTML and nothing else: 0 kB of scripts, styles, fonts and pictures, on every page and at both widths.
- **Pages grew, as expected, by what Phases 9 to 11 put on them.** The home page went from 302.7 to 360.5 kB and from 33 to 44 requests, the category list at 1440 px from 403.8 to 433.2 kB, the product page from 390.7 to 413.5 kB. The growth is script: the compare and keep-for-later controls, business prices and the larger shared form schemas (section 4.3). The HTML grew by about 1 kB a page. Nothing was done in this phase to take it back; known issue 95 names the two places where it could be.
- **The main picture is not measurably faster.** With three pictures on a slow connection the largest paint came at 3,960 ms at 360 px (4,116 before) and 3,992 ms at 1440 px (3,988 before). That is within what one run differs from the next, so the change of section 3.1 is not shown to help. The cost is the size of the pictures (707 kB for three), which only resized pictures would cut (section 5, known issue 94).
- **Text pages on a slow connection** painted their largest element between 1,316 and 1,420 ms cold, against 1,500 to 1,812 ms before. No change of this phase explains a gain of that size, so read it as the same result, measured on a quieter machine.
- **One layout shift is above 0.1 and is not fixed.** The product page at 360 px on a slow connection shifted by 0.119 as the median of three loads; in the "before" the same shift appeared in one load of three (0.118). It is the shift of the price when the font with the rupee sign arrives (section 6, known issue 93). On loopback no page shifts at all.

## 9. Search relevance

The order of search results was changed in Phase 11 ([ADR 0024](adr/0024-saved-lists-brands-collections-and-search-as-built.md), section 8). It was measured by the test that guards it, `apps/api/test/search-relevance.int-spec.ts`: nine products made for the run, on a shelf of their own, and fourteen searches, each with the order a buyer would expect (a product code typed exactly, with spaces, without punctuation, and only its beginning; title words in order, in the plural, with a size; a brand alone and with a title word; a specification value alone and with a title word).

| | Phase 5 ranking | Phase 11 ranking |
| --- | ---: | ---: |
| Searches with the expected product first | 8 of 14 | 14 of 14 |
| Searches with every result in the expected order | 7 of 14 | 14 of 14 |
| Mean reciprocal rank of the expected product | 0.71 | 1.00 |

What was wrong before: a code typed without its hyphens found nothing (2 searches); where two titles held the words, the older product came first even when the other said exactly what was typed (3); a product that named a brand in a specification came before the brand's own products (2).

The set was written by the builder for this measurement, with the known weak cases in it. The figures say what changed. They do not say how good the search is on a real catalogue with real buyers' words: that has not been measured, and cannot be until the store has both.

The time a search takes is in [qa/PERFORMANCE_BASELINE.md](qa/PERFORMANCE_BASELINE.md): at the sample size the two search statements take 1 to 2 ms of database time; with 10,000 generated products the spelling check takes about 400 ms, which is finding P3 there.

## 10. The home page of Phase 15

The home page was rebuilt around the cabinet story ([ADR 0026](adr/0026-landing-page-cabinet-story-as-built.md)). The "before" is the old home page, measured again because this is another machine than that of sections 2 and 8: Windows 10, Intel Core i3-10110U, 12 GB, Node 26.14.0, Chromium 161 without a window, on 24 December 2026, 23:20 to 23:28 IST. The "after" was measured on the same machine on 25 December 2026, 13:54 to 14:00 IST, with the containers of other projects running: [`perf/phase15-after.json`](perf/phase15-after.json) and [`perf/phase15-after-slow4g.json`](perf/phase15-after-slow4g.json). Two agents were writing files and running unit tests on it meanwhile, so read the times as rough and the bytes as exact. Raw results, with the other pages: [`perf/phase15-before.json`](perf/phase15-before.json) and [`perf/phase15-before-slow4g.json`](perf/phase15-before-slow4g.json). The commands are those of section 8.

Home page, cold. Loopback is the median of 5 loads, the slow connection of 3.

| | HTML kB | Scripts kB | Styles kB | Fonts kB | Requests | Total kB | LCP ms, 360 / 1440 | LCP ms, slow, 360 / 1440 | CLS, slow, 360 / 1440 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before | 13.1 | 226.4 | 9.4 | 109.3 | 44 | 360.5 | 480 / 532 | 1,120 / 1,168 | 0.016 / 0.005 |
| After | 16.7 | 239.6 | 20.8 | 123.3 | 38 | 402.7 | 712 / 832 | 1,344 / 1,448 | 0.000 / 0.000 |

CLS on loopback was 0.000 at both widths, and a warm load fetched the HTML alone. On the slow connection the browser counts one request more (45).

The budget set for the new page, cold: at most 430 kB and 46 requests in all, HTML 22 kB, fonts 125 kB in 2 files, scripts 18 kB more than before, one more stylesheet of at most 16 kB, CLS at most 0.05, and nothing but the HTML on a warm load. An LCP more than 20 % above the "before" is explained or fixed.

Every size is within the budget: scripts are 13.2 kB more than before, the new stylesheet is 10.7 kB, the fonts are 2 files, and a warm load fetches the HTML alone. The LCP is 20 to 56 % above the "before", which is 224 to 300 ms. The difference is about the same on loopback and on the slow connection, so it is most likely the browser's work of laying out and painting the cabinet and not the download; this was not traced further. The slowest value, 1,448 ms, is under the 2.5 seconds usually called good. A slow phone was not measured.

How smoothly the story moves was not measured (known issue 119).
