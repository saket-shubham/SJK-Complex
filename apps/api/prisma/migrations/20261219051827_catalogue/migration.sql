-- CreateEnum
CREATE TYPE "category_status" AS ENUM ('active', 'hidden');

-- CreateEnum
CREATE TYPE "attribute_data_type" AS ENUM ('text', 'number', 'option', 'boolean');

-- CreateEnum
CREATE TYPE "brand_status" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "publication_state" AS ENUM ('draft', 'in_review', 'published', 'unpublished');

-- CreateEnum
CREATE TYPE "pack_unit" AS ENUM ('piece', 'pair', 'set', 'metre');

-- CreateEnum
CREATE TYPE "variant_status" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "seller_type" AS ENUM ('platform', 'independent');

-- CreateEnum
CREATE TYPE "seller_status" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "sale_mode" AS ENUM ('buy', 'quote_only');

-- CreateEnum
CREATE TYPE "offer_status" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "price_audience" AS ENUM ('all', 'business');

-- CreateEnum
CREATE TYPE "media_licence" AS ENUM ('own_work', 'supplier_permission', 'licensed', 'public_domain');

-- CreateEnum
CREATE TYPE "import_status" AS ENUM ('previewed', 'committed');

-- CreateEnum
CREATE TYPE "import_row_outcome" AS ENUM ('valid', 'rejected', 'created');

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "nav_label" VARCHAR(24) NOT NULL,
    "description" VARCHAR(240) NOT NULL,
    "includes" VARCHAR(40)[],
    "segments" VARCHAR(20)[],
    "is_restricted" BOOLEAN NOT NULL DEFAULT false,
    "status" "category_status" NOT NULL DEFAULT 'active',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_attributes" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "data_type" "attribute_data_type" NOT NULL,
    "unit" VARCHAR(12),
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "is_filterable" BOOLEAN NOT NULL DEFAULT false,
    "allowed_values" VARCHAR(60)[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brands" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "status" "brand_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "brand_id" UUID,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000) NOT NULL DEFAULT '',
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "publication_state" "publication_state" NOT NULL DEFAULT 'draft',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,
    "reviewed_by" UUID,
    "published_at" TIMESTAMPTZ(3),
    "first_published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variants" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "canonical_sku" VARCHAR(40) NOT NULL,
    "name" VARCHAR(80),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "pack_unit" "pack_unit" NOT NULL,
    "pack_quantity" INTEGER NOT NULL,
    "status" "variant_status" NOT NULL DEFAULT 'active',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sellers" (
    "id" UUID NOT NULL,
    "type" "seller_type" NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "status" "seller_status" NOT NULL DEFAULT 'active',
    "owner_business_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offers" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "seller_sku" VARCHAR(40) NOT NULL,
    "unit_price_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "min_qty" INTEGER NOT NULL DEFAULT 1,
    "qty_step" INTEGER NOT NULL DEFAULT 1,
    "sale_mode" "sale_mode" NOT NULL DEFAULT 'buy',
    "status" "offer_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_tiers" (
    "id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "audience" "price_audience" NOT NULL DEFAULT 'all',
    "min_qty" INTEGER NOT NULL,
    "max_qty" INTEGER,
    "tier_price_minor" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_media" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "storage_key" VARCHAR(80) NOT NULL,
    "file_name" VARCHAR(120) NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "checksum" CHAR(64) NOT NULL,
    "alt_text" VARCHAR(160) NOT NULL,
    "source" VARCHAR(160) NOT NULL,
    "licence" "media_licence" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "uploaded_by" UUID,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_jobs" (
    "id" UUID NOT NULL,
    "file_name" VARCHAR(120) NOT NULL,
    "checksum" CHAR(64) NOT NULL,
    "uploaded_by" UUID,
    "status" "import_status" NOT NULL DEFAULT 'previewed',
    "row_count" INTEGER NOT NULL,
    "valid_count" INTEGER NOT NULL,
    "rejected_count" INTEGER NOT NULL,
    "created_count" INTEGER NOT NULL DEFAULT 0,
    "committed_by" UUID,
    "committed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_rows" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "row_no" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "outcome" "import_row_outcome" NOT NULL,

    CONSTRAINT "import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_parent_id_idx" ON "categories"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "category_attributes_category_id_code_key" ON "category_attributes"("category_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "brands_slug_key" ON "brands"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE INDEX "products_category_id_publication_state_idx" ON "products"("category_id", "publication_state");

-- CreateIndex
CREATE INDEX "products_brand_id_idx" ON "products"("brand_id");

-- CreateIndex
CREATE INDEX "products_publication_state_updated_at_idx" ON "products"("publication_state", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "variants_canonical_sku_key" ON "variants"("canonical_sku");

-- CreateIndex
CREATE INDEX "variants_product_id_sort_order_idx" ON "variants"("product_id", "sort_order");

-- CreateIndex
CREATE INDEX "offers_variant_id_idx" ON "offers"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "offers_seller_id_seller_sku_key" ON "offers"("seller_id", "seller_sku");

-- CreateIndex
CREATE UNIQUE INDEX "offers_seller_id_variant_id_key" ON "offers"("seller_id", "variant_id");

-- CreateIndex
CREATE INDEX "price_tiers_offer_id_idx" ON "price_tiers"("offer_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_media_storage_key_key" ON "product_media"("storage_key");

-- CreateIndex
CREATE INDEX "product_media_product_id_sort_order_idx" ON "product_media"("product_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "product_media_product_id_checksum_key" ON "product_media"("product_id", "checksum");

-- CreateIndex
CREATE INDEX "import_jobs_created_at_idx" ON "import_jobs"("created_at");

-- CreateIndex
CREATE INDEX "import_rows_job_id_outcome_idx" ON "import_rows"("job_id", "outcome");

-- CreateIndex
CREATE UNIQUE INDEX "import_rows_job_id_row_no_key" ON "import_rows"("job_id", "row_no");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_attributes" ADD CONSTRAINT "category_attributes_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "variants" ADD CONSTRAINT "variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_tiers" ADD CONSTRAINT "price_tiers_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "import_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------
-- Rules the schema file cannot express. Everything below is written by hand.
-- ---------------------------------------------------------------------------------------

-- A slug is lower-case letters and digits joined by single hyphens.
ALTER TABLE "categories"
    ADD CONSTRAINT "categories_slug_format_check"
    CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "categories"
    ADD CONSTRAINT "categories_segments_check"
    CHECK ("segments" <@ ARRAY['home', 'office', 'business']::varchar(20)[]);

ALTER TABLE "categories"
    ADD CONSTRAINT "categories_not_own_parent_check"
    CHECK ("parent_id" IS NULL OR "parent_id" <> "id");

-- Two levels at most: a category that has a parent cannot be one, and a category that has
-- children cannot be given a parent. The application checks this first and explains it; this
-- is the check that cannot be skipped. The error has a code of its own (CAT01).
CREATE FUNCTION "categories_two_levels"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."parent_id" IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM "categories" WHERE "id" = NEW."parent_id" AND "parent_id" IS NOT NULL) THEN
            RAISE EXCEPTION 'a subcategory cannot have subcategories of its own'
                USING ERRCODE = 'CAT01';
        END IF;
        IF EXISTS (SELECT 1 FROM "categories" WHERE "parent_id" = NEW."id") THEN
            RAISE EXCEPTION 'a category that has subcategories cannot become one'
                USING ERRCODE = 'CAT01';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "categories_two_levels_check"
    BEFORE INSERT OR UPDATE OF "parent_id" ON "categories"
    FOR EACH ROW EXECUTE FUNCTION "categories_two_levels"();

ALTER TABLE "category_attributes"
    ADD CONSTRAINT "category_attributes_code_format_check"
    CHECK ("code" ~ '^[a-z][a-z0-9_]*$');

-- A choice needs something to choose from, and only a choice has a list.
ALTER TABLE "category_attributes"
    ADD CONSTRAINT "category_attributes_allowed_values_check"
    CHECK (("data_type" = 'option') = (cardinality("allowed_values") > 0));

-- Only a number is measured in something.
ALTER TABLE "category_attributes"
    ADD CONSTRAINT "category_attributes_unit_check"
    CHECK ("unit" IS NULL OR "data_type" = 'number');

ALTER TABLE "brands"
    ADD CONSTRAINT "brands_slug_format_check"
    CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- "Acme" and "ACME" are one brand.
CREATE UNIQUE INDEX "brands_name_lower_key" ON "brands" (lower("name"));

ALTER TABLE "products"
    ADD CONSTRAINT "products_slug_format_check"
    CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "products"
    ADD CONSTRAINT "products_title_not_blank_check"
    CHECK (btrim("title") <> '');

ALTER TABLE "products"
    ADD CONSTRAINT "products_attributes_object_check"
    CHECK (jsonb_typeof("attributes") = 'object');

-- A product that is or has been public says when.
ALTER TABLE "products"
    ADD CONSTRAINT "products_published_at_check"
    CHECK ("publication_state" NOT IN ('published', 'unpublished')
           OR ("published_at" IS NOT NULL AND "first_published_at" IS NOT NULL));

-- The store's code for an item: capitals and digits joined by single hyphens, 3 characters
-- or more. One spelling only, so the same code cannot exist twice in different capitals.
ALTER TABLE "variants"
    ADD CONSTRAINT "variants_canonical_sku_format_check"
    CHECK ("canonical_sku" ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$' AND char_length("canonical_sku") >= 3);

ALTER TABLE "variants"
    ADD CONSTRAINT "variants_pack_quantity_check"
    CHECK ("pack_quantity" > 0);

ALTER TABLE "variants"
    ADD CONSTRAINT "variants_attributes_object_check"
    CHECK (jsonb_typeof("attributes") = 'object');

-- Single merchant: the only seller is the store itself. A marketplace would be a separately
-- approved project (docs/adr/0010-marketplace-boundaries.md); until then the database refuses
-- any other kind of seller, whoever asks.
ALTER TABLE "sellers"
    ADD CONSTRAINT "sellers_platform_only_check"
    CHECK ("type" = 'platform' AND "owner_business_id" IS NULL);

CREATE UNIQUE INDEX "sellers_one_platform_key" ON "sellers" ("type") WHERE "type" = 'platform';

-- The store itself. Every offer belongs to this row. It is created here, not by a seeder,
-- so that it exists wherever the tables do.
INSERT INTO "sellers" ("id", "type", "display_name", "status")
VALUES ('0193e7a0-0000-7000-8000-000000000001', 'platform', 'The store', 'active');

ALTER TABLE "offers"
    ADD CONSTRAINT "offers_unit_price_check"
    CHECK ("unit_price_minor" >= 0);

ALTER TABLE "offers"
    ADD CONSTRAINT "offers_quantity_rules_check"
    CHECK ("min_qty" >= 1 AND "qty_step" >= 1);

ALTER TABLE "offers"
    ADD CONSTRAINT "offers_currency_check"
    CHECK ("currency" = 'INR');

-- Something that can be bought has a price. Only an item sold by quotation may have none.
ALTER TABLE "offers"
    ADD CONSTRAINT "offers_buy_needs_price_check"
    CHECK ("sale_mode" = 'quote_only' OR "unit_price_minor" > 0);

-- A tier starts at two packs or more: the price for one pack is the offer's own.
ALTER TABLE "price_tiers"
    ADD CONSTRAINT "price_tiers_quantities_check"
    CHECK ("min_qty" >= 2 AND ("max_qty" IS NULL OR "max_qty" >= "min_qty"));

ALTER TABLE "price_tiers"
    ADD CONSTRAINT "price_tiers_price_check"
    CHECK ("tier_price_minor" > 0);

-- Bands of one offer for one audience may not overlap, so a quantity has one price.
-- btree_gist lets the exclusion constraint compare ids and audiences for equality.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "price_tiers"
    ADD CONSTRAINT "price_tiers_no_overlap_excl"
    EXCLUDE USING gist (
        "offer_id" WITH =,
        "audience" WITH =,
        int4range("min_qty", "max_qty", '[]') WITH &&
    );

-- A picture's stored name is made by the server: letters, digits and hyphens, and one of
-- the three extensions it accepts. Never the uploaded name, never a path.
ALTER TABLE "product_media"
    ADD CONSTRAINT "product_media_storage_key_format_check"
    CHECK ("storage_key" ~ '^[a-z0-9-]+\.(png|jpg|webp)$');

ALTER TABLE "product_media"
    ADD CONSTRAINT "product_media_content_type_check"
    CHECK ("content_type" IN ('image/png', 'image/jpeg', 'image/webp'));

ALTER TABLE "product_media"
    ADD CONSTRAINT "product_media_size_check"
    CHECK ("byte_size" > 0 AND "width" > 0 AND "height" > 0);

-- A picture always says what it shows and where it came from.
ALTER TABLE "product_media"
    ADD CONSTRAINT "product_media_described_check"
    CHECK (btrim("alt_text") <> '' AND btrim("source") <> '');

ALTER TABLE "product_media"
    ADD CONSTRAINT "product_media_approval_check"
    CHECK (("approved_at" IS NULL) = ("approved_by" IS NULL));

ALTER TABLE "import_jobs"
    ADD CONSTRAINT "import_jobs_counts_check"
    CHECK ("row_count" >= 0 AND "valid_count" >= 0 AND "rejected_count" >= 0
           AND "created_count" >= 0 AND "valid_count" + "rejected_count" = "row_count");

ALTER TABLE "import_jobs"
    ADD CONSTRAINT "import_jobs_committed_check"
    CHECK (("status" = 'committed') = ("committed_at" IS NOT NULL));
