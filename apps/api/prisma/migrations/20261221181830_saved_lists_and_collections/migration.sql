-- Phase 11: saved lists and collections
-- (docs/adr/0024-saved-lists-brands-collections-and-search-as-built.md).
--
--   wishlist_items        a product an account has saved, once for a product, with the size
--                         the buyer was looking at if there was one
--   purchase_lists        a named list of sizes and quantities that an account keeps to order
--                         from again; it records the business its owner belonged to when it
--                         was made
--   purchase_list_items   one size of a list and a number of packs; no price is stored
--   collections           a named set of products chosen by the store's staff ("shop by
--                         requirement"); hidden until an administrator shows it
--   collection_items      the products of a collection, in the order staff gave them
--   brands                the slug of a brand is now fixed, because it is the address of the
--                         brand's page
--
-- Nothing here holds a price, a total or a stock figure: a list is priced and checked against
-- the catalogue when it is read, and a collection shows only what the public may see.

-- CreateEnum
CREATE TYPE "collection_status" AS ENUM ('hidden', 'shown');

-- CreateTable
CREATE TABLE "wishlist_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wishlist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_lists" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "business_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_list_items" (
    "id" UUID NOT NULL,
    "list_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "status" "collection_status" NOT NULL DEFAULT 'hidden',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_items" (
    "id" UUID NOT NULL,
    "collection_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "added_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collection_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wishlist_items_product_id_idx" ON "wishlist_items"("product_id");

-- CreateIndex
CREATE INDEX "wishlist_items_variant_id_idx" ON "wishlist_items"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "wishlist_items_user_id_product_id_key" ON "wishlist_items"("user_id", "product_id");

-- CreateIndex
CREATE INDEX "purchase_lists_user_id_created_at_idx" ON "purchase_lists"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "purchase_lists_business_id_idx" ON "purchase_lists"("business_id");

-- CreateIndex
CREATE INDEX "purchase_list_items_variant_id_idx" ON "purchase_list_items"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_list_items_list_id_variant_id_key" ON "purchase_list_items"("list_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "collections_slug_key" ON "collections"("slug");

-- CreateIndex
CREATE INDEX "collections_status_sort_order_idx" ON "collections"("status", "sort_order");

-- CreateIndex
CREATE INDEX "collection_items_collection_id_sort_order_idx" ON "collection_items"("collection_id", "sort_order");

-- CreateIndex
CREATE INDEX "collection_items_product_id_idx" ON "collection_items"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "collection_items_collection_id_product_id_key" ON "collection_items"("collection_id", "product_id");

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_lists" ADD CONSTRAINT "purchase_lists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_lists" ADD CONSTRAINT "purchase_lists_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_list_items" ADD CONSTRAINT "purchase_list_items_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "purchase_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_list_items" ADD CONSTRAINT "purchase_list_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Rules Prisma cannot express. Written by hand; see
-- docs/adr/0024-saved-lists-brands-collections-and-search-as-built.md.
-- ---------------------------------------------------------------------------------------------

-- The size saved with a product is one of that product's own sizes. The application checks
-- this first and explains it; this is the check that cannot be skipped (SAV01).
CREATE FUNCTION "wishlist_items_size_of_product"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."variant_id" IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM "variants"
                       WHERE "id" = NEW."variant_id" AND "product_id" = NEW."product_id") THEN
        RAISE EXCEPTION 'a saved size must be a size of the saved product'
            USING ERRCODE = 'SAV01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "wishlist_items_size_of_product_check"
    BEFORE INSERT OR UPDATE OF "product_id", "variant_id" ON "wishlist_items"
    FOR EACH ROW EXECUTE FUNCTION "wishlist_items_size_of_product"();

-- A list has a name, and an account does not keep two lists called the same whatever the
-- capitals: "Site A" and "site a" are one name.
ALTER TABLE "purchase_lists"
    ADD CONSTRAINT "purchase_lists_name_not_blank_check"
    CHECK (btrim("name") <> '');

CREATE UNIQUE INDEX "purchase_lists_user_id_name_lower_key" ON "purchase_lists" ("user_id", lower("name"));

-- Packs, as in a cart: at least one and never more than a cart line may hold.
ALTER TABLE "purchase_list_items"
    ADD CONSTRAINT "purchase_list_items_quantity_check"
    CHECK ("quantity" BETWEEN 1 AND 9999);

-- A slug is lower-case letters and digits joined by single hyphens.
ALTER TABLE "collections"
    ADD CONSTRAINT "collections_slug_format_check"
    CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "collections"
    ADD CONSTRAINT "collections_title_not_blank_check"
    CHECK (btrim("title") <> '');

ALTER TABLE "collections"
    ADD CONSTRAINT "collections_sort_order_check"
    CHECK ("sort_order" >= 0);

ALTER TABLE "collection_items"
    ADD CONSTRAINT "collection_items_sort_order_check"
    CHECK ("sort_order" >= 0);

-- A slug is part of a page's address: links and search engines keep it. Once a collection or
-- a brand exists its slug stays what it is (COL01). The title or name may change.
CREATE FUNCTION "slug_is_kept"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."slug" IS DISTINCT FROM OLD."slug" THEN
        RAISE EXCEPTION 'the slug of a row in % never changes', TG_TABLE_NAME
            USING ERRCODE = 'COL01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "collections_slug_is_kept"
    BEFORE UPDATE OF "slug" ON "collections"
    FOR EACH ROW EXECUTE FUNCTION "slug_is_kept"();

CREATE TRIGGER "brands_slug_is_kept"
    BEFORE UPDATE OF "slug" ON "brands"
    FOR EACH ROW EXECUTE FUNCTION "slug_is_kept"();
