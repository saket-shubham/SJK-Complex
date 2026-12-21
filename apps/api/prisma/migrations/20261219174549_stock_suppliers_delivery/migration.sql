-- CreateEnum
CREATE TYPE "supplier_status" AS ENUM ('pending', 'approved', 'suspended');

-- CreateEnum
CREATE TYPE "warehouse_status" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "reservation_status" AS ENUM ('active', 'committed', 'released', 'expired');

-- CreateEnum
CREATE TYPE "stock_movement_reason" AS ENUM ('opening', 'received', 'count_correction', 'damaged', 'lost', 'returned_to_supplier', 'customer_return', 'other', 'reservation_made', 'reservation_released', 'reservation_expired', 'sale');

-- CreateEnum
CREATE TYPE "delivery_method_status" AS ENUM ('active', 'inactive');

-- AlterTable
ALTER TABLE "variants" ADD COLUMN     "shipping_length_mm" INTEGER,
ADD COLUMN     "shipping_weight_g" INTEGER;

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "contact_name" VARCHAR(100),
    "contact_email" VARCHAR(254),
    "contact_phone" VARCHAR(20),
    "notes" VARCHAR(1000),
    "approval_status" "supplier_status" NOT NULL DEFAULT 'pending',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_items" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "supplier_sku" VARCHAR(60),
    "lead_time_days" INTEGER,
    "cost_minor" BIGINT,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "pincode" CHAR(6) NOT NULL,
    "status" "warehouse_status" NOT NULL DEFAULT 'active',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory" (
    "id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "on_hand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "low_stock_threshold" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_reservations" (
    "id" UUID NOT NULL,
    "inventory_id" UUID NOT NULL,
    "qty" INTEGER NOT NULL,
    "status" "reservation_status" NOT NULL DEFAULT 'active',
    "reference_type" VARCHAR(40) NOT NULL,
    "reference_id" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "inventory_id" UUID NOT NULL,
    "delta_on_hand" INTEGER NOT NULL,
    "delta_reserved" INTEGER NOT NULL,
    "reason" "stock_movement_reason" NOT NULL,
    "note" VARCHAR(300),
    "reference_type" VARCHAR(40),
    "reference_id" VARCHAR(64),
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_methods" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "max_weight_g" INTEGER,
    "max_length_mm" INTEGER,
    "status" "delivery_method_status" NOT NULL DEFAULT 'active',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_rates" (
    "id" UUID NOT NULL,
    "method_id" UUID NOT NULL,
    "zone" VARCHAR(40) NOT NULL,
    "min_order_minor" BIGINT NOT NULL DEFAULT 0,
    "charge_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_items_offer_id_idx" ON "supplier_items"("offer_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_items_supplier_id_offer_id_key" ON "supplier_items"("supplier_id", "offer_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_code_key" ON "warehouses"("code");

-- CreateIndex
CREATE INDEX "inventory_offer_id_idx" ON "inventory"("offer_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_warehouse_id_offer_id_key" ON "inventory"("warehouse_id", "offer_id");

-- CreateIndex
CREATE INDEX "stock_reservations_status_expires_at_idx" ON "stock_reservations"("status", "expires_at");

-- CreateIndex
CREATE INDEX "stock_reservations_inventory_id_status_idx" ON "stock_reservations"("inventory_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "stock_reservations_reference_type_reference_id_inventory_id_key" ON "stock_reservations"("reference_type", "reference_id", "inventory_id");

-- CreateIndex
CREATE INDEX "stock_movements_inventory_id_created_at_idx" ON "stock_movements"("inventory_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_methods_code_key" ON "delivery_methods"("code");

-- CreateIndex
CREATE INDEX "delivery_rates_zone_idx" ON "delivery_rates"("zone");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_rates_method_id_zone_min_order_minor_key" ON "delivery_rates"("method_id", "zone", "min_order_minor");

-- AddForeignKey
ALTER TABLE "supplier_items" ADD CONSTRAINT "supplier_items_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_items" ADD CONSTRAINT "supplier_items_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_inventory_id_fkey" FOREIGN KEY ("inventory_id") REFERENCES "inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_inventory_id_fkey" FOREIGN KEY ("inventory_id") REFERENCES "inventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_rates" ADD CONSTRAINT "delivery_rates_method_id_fkey" FOREIGN KEY ("method_id") REFERENCES "delivery_methods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Written by hand: what Prisma cannot express. See docs/adr/0006-inventory-concurrency.md and
-- docs/adr/0019-stock-suppliers-and-delivery-as-built.md.
-- ---------------------------------------------------------------------------------------------

-- Stock can never go below zero, and no more can be held back than there is. The application
-- changes these numbers with conditional UPDATEs that never break the rule; this constraint is
-- the last line of defence, should a statement ever be wrong.
ALTER TABLE "inventory"
    ADD CONSTRAINT "inventory_non_negative_check"
    CHECK ("reserved" >= 0 AND "on_hand" >= "reserved");

ALTER TABLE "inventory"
    ADD CONSTRAINT "inventory_low_stock_threshold_check"
    CHECK ("low_stock_threshold" >= 0);

ALTER TABLE "stock_reservations"
    ADD CONSTRAINT "stock_reservations_qty_check"
    CHECK ("qty" > 0);

-- A reservation is closed exactly when it is no longer active.
ALTER TABLE "stock_reservations"
    ADD CONSTRAINT "stock_reservations_closed_check"
    CHECK (("status" = 'active') = ("closed_at" IS NULL));

ALTER TABLE "stock_reservations"
    ADD CONSTRAINT "stock_reservations_reference_check"
    CHECK (btrim("reference_type") <> '' AND btrim("reference_id") <> '');

-- A movement moves something.
ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_moves_check"
    CHECK ("delta_on_hand" <> 0 OR "delta_reserved" <> 0);

-- The history of stock is append-only, as the audit log is. These triggers refuse every change
-- to a row that exists, whoever asks. The error has a code of its own (STK01), for the reason
-- given at the audit log's triggers.
CREATE FUNCTION "stock_movements_refuse_change"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'stock_movements is append-only: % is not allowed', TG_OP
        USING ERRCODE = 'STK01';
END;
$$;

CREATE TRIGGER "stock_movements_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "stock_movements"
    FOR EACH ROW EXECUTE FUNCTION "stock_movements_refuse_change"();

CREATE TRIGGER "stock_movements_no_truncate"
    BEFORE TRUNCATE ON "stock_movements"
    FOR EACH STATEMENT EXECUTE FUNCTION "stock_movements_refuse_change"();

-- Warehouses.
ALTER TABLE "warehouses"
    ADD CONSTRAINT "warehouses_code_check"
    CHECK ("code" ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$');

ALTER TABLE "warehouses"
    ADD CONSTRAINT "warehouses_pincode_check"
    CHECK ("pincode" ~ '^[1-9][0-9]{5}$');

ALTER TABLE "warehouses"
    ADD CONSTRAINT "warehouses_name_check"
    CHECK (btrim("name") <> '');

-- Suppliers: one record for a name, whatever the capitals.
CREATE UNIQUE INDEX "suppliers_name_lower_key" ON "suppliers" (lower("name"));

ALTER TABLE "suppliers"
    ADD CONSTRAINT "suppliers_name_check"
    CHECK (btrim("name") <> '');

ALTER TABLE "supplier_items"
    ADD CONSTRAINT "supplier_items_lead_time_check"
    CHECK ("lead_time_days" IS NULL OR "lead_time_days" BETWEEN 0 AND 365);

ALTER TABLE "supplier_items"
    ADD CONSTRAINT "supplier_items_cost_check"
    CHECK ("cost_minor" IS NULL OR "cost_minor" >= 0);

-- What a pack weighs and measures when packed, where it is known.
ALTER TABLE "variants"
    ADD CONSTRAINT "variants_shipping_check"
    CHECK (("shipping_weight_g" IS NULL OR "shipping_weight_g" > 0)
       AND ("shipping_length_mm" IS NULL OR "shipping_length_mm" > 0));

-- Delivery methods and their charges.
ALTER TABLE "delivery_methods"
    ADD CONSTRAINT "delivery_methods_code_check"
    CHECK ("code" ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$');

ALTER TABLE "delivery_methods"
    ADD CONSTRAINT "delivery_methods_limits_check"
    CHECK (("max_weight_g" IS NULL OR "max_weight_g" > 0)
       AND ("max_length_mm" IS NULL OR "max_length_mm" > 0));

ALTER TABLE "delivery_rates"
    ADD CONSTRAINT "delivery_rates_amounts_check"
    CHECK ("min_order_minor" >= 0 AND "charge_minor" >= 0);

-- A zone is written the same way on a PIN code and on a rate, or the two would never meet.
ALTER TABLE "delivery_rates"
    ADD CONSTRAINT "delivery_rates_zone_check"
    CHECK ("zone" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "serviceable_pincodes"
    ADD CONSTRAINT "serviceable_pincodes_zone_check"
    CHECK ("zone" IS NULL OR "zone" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
