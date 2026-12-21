# 0017. The catalogue as built: database, publication, pictures and import

Date: 19 December 2026. Status: Implemented in Phase 4; owner review pending. Replaces the catalogue part of [0014](0014-interim-catalogue-in-the-api.md) (its search part stays until Phase 5), carries out the catalogue part of [0010](0010-marketplace-boundaries.md) and [0005](0005-money-and-pricing.md), and builds on [0016](0016-authentication-as-built.md).

## Context

Phase 4 moves the catalogue from a list in the API's code to PostgreSQL and gives staff the screens to manage it. The data model was sketched in Phase 0; building it meant deciding who may do what, what "published" means, where pictures live and how an import behaves. This record states what was built so that later phases keep to it.

## Decisions

### 1. What the public can see

A product is in the store only when all of these hold: it is `published`; its category is shown and not restricted, and so is that category's parent; and it has at least one size that is on sale, with an active offer from an active seller. The same condition is used by every public endpoint, by the sitemap and by search, so there is one definition and no page can show more than another.

A draft, a product in review and one taken out of the store answer "not found" to the public, the same as an address that never existed.

### 2. Product, variant and offer stay separate

- A **product** is what a buyer reads about: title, description, category, brand, specifications, pictures.
- A **variant** is one size or pack of it, with the product code (SKU), the pack and its own specifications.
- An **offer** is one seller's price and terms for a variant: price of one pack in paise, fewest packs, step, whether it is sold at its price or by quotation only, and prices for larger quantities.

At launch there is one seller row, the store itself (type `platform`). The database refuses any other seller type, and no screen or route creates a seller. Staff screens show a variant together with its one offer, because that is all there is; the tables are ready for a second seller without a migration of existing rows.

### 3. Categories: two levels, and an administrator decides what is sold

- A category may have subcategories; a subcategory may not. The service checks it and a database trigger refuses a third level.
- A category's page lists its own products and those of its subcategories. A subcategory takes over its parent's specifications, and a specification code is unique along that branch.
- **Adding a category, hiding one and marking one as restricted are for administrators only, each with a reason that goes into the audit log.** Which goods the store sells is a business decision, not an editing task. Catalogue staff change wording and specifications.
- **A new category starts hidden.** It is shown once an administrator says so. Nothing under a hidden or restricted category is public, whatever its own state.

### 4. Specifications are defined per category and checked by the API

A category lists the specifications its products may state: text, a number with a unit, one of a list, or yes/no. The API checks every value against that list and stores it in one form (a number as a number, a choice in the list's spelling). A value for a code the category does not have is refused, not kept. A required specification may be given once on the product or on every size.

### 5. Publication: four states, no second approver

`draft → in review → published ⇄ unpublished`, and `in review → draft`. Sending back and taking out of the store need a reason; every step is in the audit log.

- Publishing is refused, with the list of what is missing, unless the product has a description of at least 20 characters, a size on sale with a price, every required specification, and a category and brand that are in use.
- A change to a published product that would leave it incomplete is refused. Staff take it out of the store first.
- **Catalogue staff and administrators may both publish, and the person who drafted a product may publish it.** A rule that a second person must approve was not built: with a small team it would block work, and the brief does not ask for it. This is recorded as an owner decision (D18 in the project plan).

### 6. Addresses and codes do not change once public

- A product's address (slug) is made from its title when it is created and never changes, so links stay valid. A second product with the same title gets `-2`.
- A product code is unique across the catalogue and can be changed only while the product has never been published.
- A product that has ever been published cannot be deleted, only taken out of the store. Orders and quotations of later phases will point at it.

### 7. Prices

Integer paise for one pack ([0005](0005-money-and-pricing.md)). A price for a larger quantity starts at two packs, must be lower than the price of one pack, and may be for everyone or for verified businesses only. Ranges for the same buyers may not overlap; an exclusion constraint in the database (extension `btree_gist`) enforces it under concurrent requests.

**Business prices are stored but sent to nobody yet.** The public API sends only the prices for everyone. Showing a business its prices is part of Phase 9.

An item sold by quotation only has no price; the store shows "Price on quotation".

### 8. Pictures: files on the API's disk, behind an interface

- A picture is uploaded as part of a JSON request (base64), at most 2 MB and 4000 pixels, in PNG, JPEG or WebP. The kind is read from the file's first bytes, never taken from its name or the browser; the name's ending must agree. SVG is refused: it can carry scripts.
- The file is stored under a name the server makes up. The uploaded name is kept as a label only and is never part of a path.
- **Every picture needs a source and a right to use it**, and is shown in the store only after a member of staff approves it and the product is public.
- Files are in the folder `MEDIA_DIR` on the API's own disk, written through a `MediaStorage` interface with one implementation. Object storage for production (D11) means a second implementation, not a change to callers.
- No demo pictures are seeded: the store has no pictures it has the right to use. A product without one shows its category's drawing, and says so.

Only two routes accept a body above the API's general 100 kB limit: the picture upload and the import (4 MB each).

### 9. Import: check first, then all or nothing, and only ever new drafts

- A CSV file is read and every row checked. The result is stored and shown: rows that are ready, rows that are rejected with every reason, and how many products would be made. Nothing is created at this point.
- Committing checks the stored rows again against the catalogue as it is now, and creates the products in one transaction. If anything changed in between, nothing is imported.
- **An import only creates drafts.** It never publishes and never changes an existing product. A code already in the catalogue, a code twice in the file and a product that already exists are rejected, not merged.
- A product is imported whole: one rejected row holds back the other rows of that product.
- The heading row must contain only known columns. At most 500 rows and 1,000,000 characters.
- The rejected rows can be downloaded as a file with the reason beside each. Values that a spreadsheet would run as a formula are made harmless. The two columns the report adds are skipped on upload, so a corrected report can be sent as it is.
- Upload and commit are in the audit log, and so is each product created.

### 10. Demo data

The seed creates the eight launch categories with their specifications (reference data, in every environment) and, where demo data is allowed, three demo brands and forty demo products with seventy-four sizes. Every demo product is marked as sample data and its codes start with `DEMO-`. Seeding twice changes nothing, and never overwrites what staff have edited.

Stock is not part of this phase. No product carries a stock figure or label until Phase 6 builds inventory.

## Alternatives considered

- **A second approver for publishing.** Safer against mistakes, but it stops a one-person catalogue team. Left as an owner decision.
- **Pictures in the database.** Simple to back up, but it makes every backup and every query plan heavier. A folder behind an interface keeps the move to object storage small.
- **Multipart upload in the API.** It would need a multipart parser in the API, a new dependency with its own limits to configure. The web server already reads the form; passing the bytes on as base64 costs a third more size on an internal request and keeps one body format in the API.
- **An import that updates existing products.** Useful later, but an import that can overwrite prices needs its own review of what may change and who may do it. Creating drafts only is safe to give to catalogue staff today.

## Consequences

- The response shapes of Phase 2 held. The summary gained the brand, the number of sizes and how the item is sold; the product page has a detail shape of its own.
- `launch-catalogue.ts` now holds only the launch categories and their specifications, which the seed writes to the database. The demo products are in `demo-catalogue.ts`.
- The interim word search of [0014](0014-interim-catalogue-in-the-api.md) now runs over database rows. It is still replaced in Phase 5.
- `express` is a direct dependency of the API, for the body-size setting of the two routes above.
- A deployment must keep `MEDIA_DIR` on a disk that survives a restart and is backed up with the database.
