-- CreateEnum
CREATE TYPE "cart_status" AS ENUM ('active', 'merged');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('pending_payment', 'cancelled', 'expired');

-- CreateTable
CREATE TABLE "carts" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "guest_token_hash" CHAR(64),
    "status" "cart_status" NOT NULL DEFAULT 'active',
    "ship_to_address_id" UUID,
    "bill_to_address_id" UUID,
    "delivery_method_code" VARCHAR(30),
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "id" UUID NOT NULL,
    "cart_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "seen_price_minor" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "scope" VARCHAR(40) NOT NULL,
    "user_id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "response_ref" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_number" VARCHAR(20) NOT NULL,
    "buyer_id" UUID NOT NULL,
    "business_id" UUID,
    "cart_id" UUID,
    "status" "order_status" NOT NULL DEFAULT 'pending_payment',
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "subtotal_minor" BIGINT NOT NULL,
    "delivery_minor" BIGINT NOT NULL,
    "tax_minor" BIGINT NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL,
    "ship_to" JSONB NOT NULL,
    "bill_to" JSONB NOT NULL,
    "delivery_method_code" VARCHAR(30) NOT NULL,
    "delivery_method_name" VARCHAR(80) NOT NULL,
    "delivery_is_demo" BOOLEAN NOT NULL DEFAULT false,
    "pricing_hash" CHAR(64) NOT NULL,
    "terms_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "placed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "offer_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "sku" VARCHAR(40) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "variant_name" VARCHAR(80),
    "pack_unit" "pack_unit" NOT NULL,
    "pack_quantity" INTEGER NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "quantity" INTEGER NOT NULL,
    "unit_price_minor" BIGINT NOT NULL,
    "line_total_minor" BIGINT NOT NULL,
    "variant_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_status_history" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "from_status" "order_status",
    "to_status" "order_status" NOT NULL,
    "actor_id" UUID,
    "reason" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carts_guest_token_hash_key" ON "carts"("guest_token_hash");

-- CreateIndex
CREATE INDEX "carts_user_id_idx" ON "carts"("user_id");

-- CreateIndex
CREATE INDEX "carts_expires_at_idx" ON "carts"("expires_at");

-- CreateIndex
CREATE INDEX "carts_ship_to_address_id_idx" ON "carts"("ship_to_address_id");

-- CreateIndex
CREATE INDEX "carts_bill_to_address_id_idx" ON "carts"("bill_to_address_id");

-- CreateIndex
CREATE INDEX "cart_items_offer_id_idx" ON "cart_items"("offer_id");

-- CreateIndex
CREATE UNIQUE INDEX "cart_items_cart_id_offer_id_key" ON "cart_items"("cart_id", "offer_id");

-- CreateIndex
CREATE INDEX "idempotency_keys_created_at_idx" ON "idempotency_keys"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_scope_user_id_key_key" ON "idempotency_keys"("scope", "user_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");

-- CreateIndex
CREATE INDEX "orders_buyer_id_placed_at_idx" ON "orders"("buyer_id", "placed_at");

-- CreateIndex
CREATE INDEX "orders_status_expires_at_idx" ON "orders"("status", "expires_at");

-- CreateIndex
CREATE INDEX "orders_cart_id_idx" ON "orders"("cart_id");

-- CreateIndex
CREATE INDEX "orders_business_id_idx" ON "orders"("business_id");

-- CreateIndex
CREATE INDEX "order_items_offer_id_idx" ON "order_items"("offer_id");

-- CreateIndex
CREATE INDEX "order_items_seller_id_idx" ON "order_items"("seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_order_id_line_no_key" ON "order_items"("order_id", "line_no");

-- CreateIndex
CREATE INDEX "order_status_history_order_id_created_at_idx" ON "order_status_history"("order_id", "created_at");

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_ship_to_address_id_fkey" FOREIGN KEY ("ship_to_address_id") REFERENCES "addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_bill_to_address_id_fkey" FOREIGN KEY ("bill_to_address_id") REFERENCES "addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Rules Prisma cannot express. Written by hand; see docs/adr/0020-cart-checkout-and-orders-as-built.md.
-- ---------------------------------------------------------------------------------------------

-- A cart belongs to an account or to a visitor's browser, never to both and never to neither.
ALTER TABLE "carts"
    ADD CONSTRAINT "carts_one_owner_check"
    CHECK (("user_id" IS NULL) <> ("guest_token_hash" IS NULL));

-- A visitor's cart has a date after which it is forgotten; an account's cart has none.
ALTER TABLE "carts"
    ADD CONSTRAINT "carts_expiry_check"
    CHECK (("guest_token_hash" IS NULL) = ("expires_at" IS NULL));

-- An account's cart is never "merged": only a visitor's cart is, into an account's.
ALTER TABLE "carts"
    ADD CONSTRAINT "carts_merged_check"
    CHECK ("status" = 'active' OR "user_id" IS NULL);

-- One cart for an account.
CREATE UNIQUE INDEX "carts_one_active_per_user_key" ON "carts"("user_id") WHERE "status" = 'active';

ALTER TABLE "cart_items"
    ADD CONSTRAINT "cart_items_quantity_check"
    CHECK ("quantity" BETWEEN 1 AND 9999);

ALTER TABLE "cart_items"
    ADD CONSTRAINT "cart_items_seen_price_check"
    CHECK ("seen_price_minor" >= 0);

ALTER TABLE "idempotency_keys"
    ADD CONSTRAINT "idempotency_keys_text_check"
    CHECK ("key" ~ '^[A-Za-z0-9_-]{16,64}$' AND btrim("scope") <> '' AND "request_hash" ~ '^[0-9a-f]{64}$');

-- Money in an order: whole paise, never negative, and the total is the sum of its parts.
ALTER TABLE "orders"
    ADD CONSTRAINT "orders_amounts_check"
    CHECK ("subtotal_minor" >= 0 AND "delivery_minor" >= 0 AND "tax_minor" >= 0
           AND "total_minor" = "subtotal_minor" + "delivery_minor" + "tax_minor");

ALTER TABLE "orders"
    ADD CONSTRAINT "orders_currency_check"
    CHECK ("currency" = 'INR');

ALTER TABLE "orders"
    ADD CONSTRAINT "orders_number_check"
    CHECK ("order_number" ~ '^SO-[0-9A-Z]{5}-[0-9A-Z]{5}$');

-- An order has a closing time exactly when it is no longer waiting.
ALTER TABLE "orders"
    ADD CONSTRAINT "orders_closed_check"
    CHECK (("status" = 'pending_payment') = ("closed_at" IS NULL));

ALTER TABLE "orders"
    ADD CONSTRAINT "orders_window_check"
    CHECK ("expires_at" > "placed_at");

ALTER TABLE "orders"
    ADD CONSTRAINT "orders_addresses_check"
    CHECK (jsonb_typeof("ship_to") = 'object' AND jsonb_typeof("bill_to") = 'object');

-- One order of a cart may wait for payment at a time, so that sending the checkout form
-- twice, or from two tabs, cannot hold the same goods twice.
CREATE UNIQUE INDEX "orders_one_open_per_cart_key" ON "orders"("cart_id") WHERE "status" = 'pending_payment';

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_amounts_check"
    CHECK ("quantity" > 0 AND "unit_price_minor" >= 0
           AND "line_total_minor" = "unit_price_minor" * "quantity");

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_pack_check"
    CHECK ("pack_quantity" > 0 AND "line_no" > 0);

-- What an order was placed with never changes. Only where it stands may change, and only
-- forwards: an order that was cancelled or has lapsed stays so. The error has a code of its
-- own (ORD01), for the reason given at the audit log's triggers.
CREATE FUNCTION "orders_keep_what_was_placed"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION 'orders are kept: % is not allowed', TG_OP
            USING ERRCODE = 'ORD01';
    END IF;
    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."order_number" IS DISTINCT FROM OLD."order_number"
       OR NEW."buyer_id" IS DISTINCT FROM OLD."buyer_id"
       OR NEW."business_id" IS DISTINCT FROM OLD."business_id"
       OR NEW."currency" IS DISTINCT FROM OLD."currency"
       OR NEW."subtotal_minor" IS DISTINCT FROM OLD."subtotal_minor"
       OR NEW."delivery_minor" IS DISTINCT FROM OLD."delivery_minor"
       OR NEW."tax_minor" IS DISTINCT FROM OLD."tax_minor"
       OR NEW."total_minor" IS DISTINCT FROM OLD."total_minor"
       OR NEW."ship_to" IS DISTINCT FROM OLD."ship_to"
       OR NEW."bill_to" IS DISTINCT FROM OLD."bill_to"
       OR NEW."delivery_method_code" IS DISTINCT FROM OLD."delivery_method_code"
       OR NEW."delivery_method_name" IS DISTINCT FROM OLD."delivery_method_name"
       OR NEW."delivery_is_demo" IS DISTINCT FROM OLD."delivery_is_demo"
       OR NEW."pricing_hash" IS DISTINCT FROM OLD."pricing_hash"
       OR NEW."terms_accepted_at" IS DISTINCT FROM OLD."terms_accepted_at"
       OR NEW."placed_at" IS DISTINCT FROM OLD."placed_at"
       OR NEW."expires_at" IS DISTINCT FROM OLD."expires_at" THEN
        RAISE EXCEPTION 'orders keep what they were placed with: only the status may change'
            USING ERRCODE = 'ORD01';
    END IF;
    IF OLD."status" <> 'pending_payment' AND NEW."status" IS DISTINCT FROM OLD."status" THEN
        RAISE EXCEPTION 'an order that is % cannot become %', OLD."status", NEW."status"
            USING ERRCODE = 'ORD01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "orders_keep_what_was_placed"
    BEFORE UPDATE OR DELETE ON "orders"
    FOR EACH ROW EXECUTE FUNCTION "orders_keep_what_was_placed"();

CREATE TRIGGER "orders_no_truncate"
    BEFORE TRUNCATE ON "orders"
    FOR EACH STATEMENT EXECUTE FUNCTION "orders_keep_what_was_placed"();

-- The lines of an order and the history of its states are only ever added.
CREATE FUNCTION "order_records_refuse_change"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'ORD01';
END;
$$;

CREATE TRIGGER "order_items_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "order_items"
    FOR EACH ROW EXECUTE FUNCTION "order_records_refuse_change"();

CREATE TRIGGER "order_items_no_truncate"
    BEFORE TRUNCATE ON "order_items"
    FOR EACH STATEMENT EXECUTE FUNCTION "order_records_refuse_change"();

CREATE TRIGGER "order_status_history_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "order_status_history"
    FOR EACH ROW EXECUTE FUNCTION "order_records_refuse_change"();

CREATE TRIGGER "order_status_history_no_truncate"
    BEFORE TRUNCATE ON "order_status_history"
    FOR EACH STATEMENT EXECUTE FUNCTION "order_records_refuse_change"();
