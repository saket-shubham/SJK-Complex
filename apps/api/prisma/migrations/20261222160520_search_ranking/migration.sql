-- Search ranking (Phase 11). See docs/adr/0024-saved-lists-brands-collections-and-search-as-built.md.
--
-- Two things are added to the search row of a product, so that the search can put what a
-- buyer means first:
--
--   "codes_compact"   every product code with its punctuation taken out, so that
--                     "DEMOFF5001" finds DEMO-FF-5001;
--   "name_document"   the words of what a product is called: its title, its brand and its
--                     category. A search that these answer ranks above one that only a
--                     specification value or the name of a size answers.
--
-- Nothing here decides what the public may see. The table is still written only by
-- "product_search_refresh", and the API still reads every candidate through its one rule.

-- AlterTable
ALTER TABLE "product_search" ADD COLUMN     "codes_compact" VARCHAR(40)[],
ADD COLUMN     "name_document" tsvector;

-- ---------------------------------------------------------------------------------------------
-- Written by hand from here on: what Prisma cannot express.
-- ---------------------------------------------------------------------------------------------

-- A product code as it is compared when typed without punctuation: capitals, letters and
-- digits only. It is built on "search_normalise", so the two can never disagree about what
-- a letter or a digit is. The API does the same to what was typed (`compactCode` in
-- search-terms.ts).
CREATE FUNCTION "search_compact"("input" text) RETURNS text
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
    RETURN upper(replace(search_normalise("input"), ' ', ''));

-- The function of the discovery migration, with the two new columns. The words of
-- "document" are the same words in the same order as before.
CREATE OR REPLACE FUNCTION "product_search_refresh"("target" uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    title_text text;
    name_text text;
    other_text text;
    code_list varchar(40)[];
    compact_list varchar(40)[];
BEGIN
    SELECT search_normalise(p."title"),
           search_normalise(concat_ws(' ', b."name", c."name", pc."name")),
           search_normalise(concat_ws(' ',
               search_attribute_text(p."attributes"),
               (SELECT string_agg(
                           concat_ws(' ', v."canonical_sku", v."name", search_attribute_text(v."attributes")),
                           ' ' ORDER BY v."sort_order", v."canonical_sku")
                  FROM "variants" v
                 WHERE v."product_id" = p."id" AND v."status" <> 'inactive')
           )),
           coalesce(
               (SELECT array_agg(upper(v."canonical_sku") ORDER BY v."canonical_sku")
                  FROM "variants" v
                 WHERE v."product_id" = p."id" AND v."status" <> 'inactive'),
               '{}'),
           coalesce(
               (SELECT array_agg(search_compact(v."canonical_sku") ORDER BY v."canonical_sku")
                  FROM "variants" v
                 WHERE v."product_id" = p."id" AND v."status" <> 'inactive'),
               '{}')
      INTO title_text, name_text, other_text, code_list, compact_list
      FROM "products" p
      JOIN "categories" c ON c."id" = p."category_id"
      LEFT JOIN "categories" pc ON pc."id" = c."parent_id"
      LEFT JOIN "brands" b ON b."id" = p."brand_id"
     WHERE p."id" = "target";

    IF NOT FOUND THEN
        DELETE FROM "product_search" WHERE "product_id" = "target";
        RETURN;
    END IF;

    INSERT INTO "product_search"
        ("product_id", "codes", "codes_compact", "title_document", "name_document", "document", "updated_at")
    VALUES ("target",
            code_list,
            compact_list,
            to_tsvector('simple', title_text),
            to_tsvector('simple', title_text || ' ' || name_text),
            to_tsvector('simple', title_text || ' ' || name_text || ' ' || other_text),
            now())
    ON CONFLICT ("product_id") DO UPDATE
        SET "codes" = EXCLUDED."codes",
            "codes_compact" = EXCLUDED."codes_compact",
            "title_document" = EXCLUDED."title_document",
            "name_document" = EXCLUDED."name_document",
            "document" = EXCLUDED."document",
            "updated_at" = EXCLUDED."updated_at";
END;
$$;

-- Every product gets its row again, and only then may the new document be required.
SELECT product_search_refresh("id") FROM "products";

ALTER TABLE "product_search" ALTER COLUMN "name_document" SET NOT NULL;
