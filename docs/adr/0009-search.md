# 0009. PostgreSQL search behind an adapter

Date: 18 December 2026. Status: Implemented in Phase 5 as described in [0018](0018-discovery-as-built.md), with one change: spelling tolerance uses edit distance (`fuzzystrmatch`) over the catalogue's own words, not `pg_trgm`, and the search text is in a table of its own (`product_search`), not a column of `products`. Owner review pending.

## Context

FR-02 requires search by name, SKU and synonyms. The architecture proposes PostgreSQL search for the pilot and Meilisearch only if scale or relevance demands it.

## Decision

- A `SearchProvider` interface with one implementation: PostgreSQL.
- Full-text search over a stored `tsvector` (title, brand, category, key attributes) with a GIN index; `pg_trgm` for typo tolerance and SKU prefix matching; a `search_synonyms` table expanded at query time.
- Exact SKU matches rank first.
- Only published products with active offers are searchable.
- Search results are for discovery only. Price and availability always come from the offer and inventory tables at read time.

## Consequences

- No extra service at launch.
- A Meilisearch implementation can be added behind the interface in Phase 11 or later if measured relevance or latency is inadequate.
