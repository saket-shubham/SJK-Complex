-- AlterEnum
ALTER TYPE "variant_status" ADD VALUE 'unavailable';

-- CreateTable
CREATE TABLE "product_search" (
    "product_id" UUID NOT NULL,
    "codes" VARCHAR(40)[],
    "title_document" tsvector NOT NULL,
    "document" tsvector NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_search_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "search_synonyms" (
    "id" UUID NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "terms" VARCHAR(60)[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "search_synonyms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "serviceable_pincodes" (
    "pincode" CHAR(6) NOT NULL,
    "city" VARCHAR(80) NOT NULL,
    "state" VARCHAR(80) NOT NULL,
    "zone" VARCHAR(40),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "serviceable_pincodes_pkey" PRIMARY KEY ("pincode")
);

-- CreateIndex
CREATE INDEX "product_search_document_idx" ON "product_search" USING GIN ("document");

-- CreateIndex
CREATE UNIQUE INDEX "search_synonyms_key_key" ON "search_synonyms"("key");

-- AddForeignKey
ALTER TABLE "product_search" ADD CONSTRAINT "product_search_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Written by hand from here on: what Prisma cannot express. See docs/adr/0018-discovery-as-built.md.
--
-- The new value 'unavailable' of "variant_status" is added above and is deliberately not
-- used anywhere below: PostgreSQL does not allow a new enum value to be used in the
-- transaction that adds it.
-- ---------------------------------------------------------------------------------------------

-- Spelling tolerance compares a mistyped word with the words of the catalogue by edit
-- distance (levenshtein). The module ships with PostgreSQL and is a trusted extension.
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

ALTER TABLE "search_synonyms"
    ADD CONSTRAINT "search_synonyms_terms_check"
    CHECK (cardinality("terms") >= 2);

ALTER TABLE "search_synonyms"
    ADD CONSTRAINT "search_synonyms_key_format_check"
    CHECK ("key" ~ '^[a-z0-9]+( [a-z0-9]+)*$');

ALTER TABLE "serviceable_pincodes"
    ADD CONSTRAINT "serviceable_pincodes_pincode_check"
    CHECK ("pincode" ~ '^[1-9][0-9]{5}$');

-- Text as the search compares it: lower case, with everything that is not a letter or a
-- digit turned into a space. "Hex bolt M8 × 40 mm" becomes "hex bolt m8 40 mm", and
-- "DEMO-FF-5001" becomes "demo ff 5001". The API puts what a visitor typed through the same
-- steps (search-terms.ts), so both sides always compare the same words.
CREATE FUNCTION "search_normalise"("input" text) RETURNS text
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
    RETURN btrim(regexp_replace(lower(coalesce("input", '')), '[^[:alnum:]]+', ' ', 'g'));

-- The text and number values of a set of specifications, as words. Yes/no values say
-- nothing to search for on their own and are left out.
CREATE FUNCTION "search_attribute_text"("attributes" jsonb) RETURNS text
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
    RETURN (
        SELECT string_agg(entry.value #>> '{}', ' ')
          FROM jsonb_each(
                   CASE WHEN jsonb_typeof("attributes") = 'object' THEN "attributes" ELSE '{}'::jsonb END
               ) AS entry
         WHERE jsonb_typeof(entry.value) IN ('string', 'number')
    );

-- Rebuilds the search row of one product from the tables that describe it. A size that is
-- hidden ('inactive') adds nothing, so its code cannot be searched for. Whether the product
-- itself may be seen is not decided here: the API checks every candidate against its one
-- rule for what is public.
CREATE FUNCTION "product_search_refresh"("target" uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
    title_text text;
    other_text text;
    code_list varchar(40)[];
BEGIN
    SELECT search_normalise(p."title"),
           search_normalise(concat_ws(' ',
               b."name",
               c."name",
               pc."name",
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
               '{}')
      INTO title_text, other_text, code_list
      FROM "products" p
      JOIN "categories" c ON c."id" = p."category_id"
      LEFT JOIN "categories" pc ON pc."id" = c."parent_id"
      LEFT JOIN "brands" b ON b."id" = p."brand_id"
     WHERE p."id" = "target";

    IF NOT FOUND THEN
        DELETE FROM "product_search" WHERE "product_id" = "target";
        RETURN;
    END IF;

    INSERT INTO "product_search" ("product_id", "codes", "title_document", "document", "updated_at")
    VALUES ("target",
            code_list,
            to_tsvector('simple', title_text),
            to_tsvector('simple', title_text || ' ' || other_text),
            now())
    ON CONFLICT ("product_id") DO UPDATE
        SET "codes" = EXCLUDED."codes",
            "title_document" = EXCLUDED."title_document",
            "document" = EXCLUDED."document",
            "updated_at" = EXCLUDED."updated_at";
END;
$$;

CREATE FUNCTION "product_search_on_product"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    PERFORM product_search_refresh(NEW."id");
    RETURN NULL;
END;
$$;

CREATE TRIGGER "products_search_refresh"
    AFTER INSERT OR UPDATE OF "title", "brand_id", "category_id", "attributes" ON "products"
    FOR EACH ROW EXECUTE FUNCTION "product_search_on_product"();

CREATE FUNCTION "product_search_on_variant"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        PERFORM product_search_refresh(OLD."product_id");
    END IF;
    IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW."product_id" <> OLD."product_id") THEN
        PERFORM product_search_refresh(NEW."product_id");
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER "variants_search_refresh"
    AFTER INSERT OR DELETE OR UPDATE OF "canonical_sku", "name", "attributes", "status", "sort_order", "product_id" ON "variants"
    FOR EACH ROW EXECUTE FUNCTION "product_search_on_variant"();

CREATE FUNCTION "product_search_on_brand"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    PERFORM product_search_refresh(p."id") FROM "products" p WHERE p."brand_id" = NEW."id";
    RETURN NULL;
END;
$$;

CREATE TRIGGER "brands_search_refresh"
    AFTER UPDATE OF "name" ON "brands"
    FOR EACH ROW EXECUTE FUNCTION "product_search_on_brand"();

-- A category's name is among the words of its own products and of its subcategories' products.
CREATE FUNCTION "product_search_on_category"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    PERFORM product_search_refresh(p."id")
       FROM "products" p
       JOIN "categories" c ON c."id" = p."category_id"
      WHERE c."id" = NEW."id" OR c."parent_id" = NEW."id";
    RETURN NULL;
END;
$$;

CREATE TRIGGER "categories_search_refresh"
    AFTER UPDATE OF "name", "parent_id" ON "categories"
    FOR EACH ROW EXECUTE FUNCTION "product_search_on_category"();

-- The products that exist already.
SELECT product_search_refresh("id") FROM "products";
