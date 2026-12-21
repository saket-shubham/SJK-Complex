-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('initiated', 'captured', 'failed', 'expired');

-- CreateEnum
CREATE TYPE "payment_review" AS ENUM ('amount_mismatch', 'late_capture', 'duplicate_capture');

-- CreateEnum
CREATE TYPE "provider_event_outcome" AS ENUM ('received', 'applied', 'ignored', 'flagged', 'unmatched');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('pending', 'processed', 'failed');

-- CreateEnum
CREATE TYPE "refund_reason" AS ENUM ('order_cancelled', 'return', 'payment_not_matched');

-- CreateEnum
CREATE TYPE "shipment_state" AS ENUM ('preparing', 'shipped', 'delivered');

-- CreateEnum
CREATE TYPE "order_document_kind" AS ENUM ('order_summary');

-- CreateEnum
CREATE TYPE "return_state" AS ENUM ('requested', 'accepted', 'rejected', 'received', 'refunded');

-- CreateEnum
CREATE TYPE "return_reason" AS ENUM ('damaged', 'wrong_item', 'not_as_described', 'not_needed', 'other');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_status" ADD VALUE 'confirmed';
ALTER TYPE "order_status" ADD VALUE 'processing';
ALTER TYPE "order_status" ADD VALUE 'shipped';
ALTER TYPE "order_status" ADD VALUE 'delivered';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "confirmed_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "stock_reservations" ALTER COLUMN "expires_at" DROP NOT NULL;

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "provider_ref" VARCHAR(120) NOT NULL,
    "checkout_url" VARCHAR(500) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "payment_status" NOT NULL DEFAULT 'initiated',
    "captured_minor" BIGINT,
    "refunded_minor" BIGINT NOT NULL DEFAULT 0,
    "review" "payment_review",
    "failure_code" VARCHAR(60),
    "handed_off_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "captured_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_events" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "event_id" VARCHAR(120) NOT NULL,
    "type" VARCHAR(60) NOT NULL,
    "attempt_id" UUID,
    "outcome" "provider_event_outcome" NOT NULL DEFAULT 'received',
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "return_id" UUID,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "refund_status" NOT NULL DEFAULT 'pending',
    "reason" "refund_reason" NOT NULL,
    "note" VARCHAR(500),
    "provider" VARCHAR(40) NOT NULL,
    "provider_ref" VARCHAR(120),
    "requested_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "state" "shipment_state" NOT NULL DEFAULT 'preparing',
    "carrier" VARCHAR(80),
    "tracking_ref" VARCHAR(80),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shipped_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_documents" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" "order_document_kind" NOT NULL DEFAULT 'order_summary',
    "seller_name" VARCHAR(120) NOT NULL,
    "paid_with" VARCHAR(80) NOT NULL,
    "sandbox" BOOLEAN NOT NULL DEFAULT false,
    "paid_at" TIMESTAMPTZ(3) NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "returns" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "state" "return_state" NOT NULL DEFAULT 'requested',
    "reason" "return_reason" NOT NULL,
    "note" VARCHAR(500),
    "decision_note" VARCHAR(500),
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_items" (
    "id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "outbox_event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" VARCHAR(60) NOT NULL,
    "order_id" UUID,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_attempts_order_id_created_at_idx" ON "payment_attempts"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "payment_attempts_review_idx" ON "payment_attempts"("review");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_provider_provider_ref_key" ON "payment_attempts"("provider", "provider_ref");

-- CreateIndex
CREATE INDEX "provider_events_attempt_id_idx" ON "provider_events"("attempt_id");

-- CreateIndex
CREATE UNIQUE INDEX "provider_events_provider_event_id_key" ON "provider_events"("provider", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_return_id_key" ON "refunds"("return_id");

-- CreateIndex
CREATE INDEX "refunds_order_id_created_at_idx" ON "refunds"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "refunds_attempt_id_idx" ON "refunds"("attempt_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_provider_ref_key" ON "refunds"("provider", "provider_ref");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_order_id_key" ON "shipments"("order_id");

-- CreateIndex
CREATE INDEX "shipments_state_created_at_idx" ON "shipments"("state", "created_at");

-- CreateIndex
CREATE INDEX "shipments_seller_id_idx" ON "shipments"("seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_documents_number_key" ON "order_documents"("number");

-- CreateIndex
CREATE UNIQUE INDEX "order_documents_order_id_key" ON "order_documents"("order_id");

-- CreateIndex
CREATE INDEX "returns_order_id_idx" ON "returns"("order_id");

-- CreateIndex
CREATE INDEX "returns_requested_by_created_at_idx" ON "returns"("requested_by", "created_at");

-- CreateIndex
CREATE INDEX "returns_state_created_at_idx" ON "returns"("state", "created_at");

-- CreateIndex
CREATE INDEX "return_items_order_item_id_idx" ON "return_items"("order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "return_items_return_id_order_item_id_key" ON "return_items"("return_id", "order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_outbox_event_id_key" ON "notifications"("outbox_event_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_order_id_idx" ON "notifications"("order_id");

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_events" ADD CONSTRAINT "provider_events_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "payment_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "payment_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_documents" ADD CONSTRAINT "order_documents_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------
-- Rules Prisma cannot express (docs/adr/0021-payments-and-order-lifecycle-as-built.md).
-- The order states added above are compared as text here: PostgreSQL does not let a new
-- enum value be used in the transaction that adds it.
-- ---------------------------------------------------------------------------------------

-- An order has a closing time exactly when it has reached the end of its road.
ALTER TABLE "orders" DROP CONSTRAINT "orders_closed_check";
ALTER TABLE "orders"
    ADD CONSTRAINT "orders_closed_check"
    CHECK ((("status")::text IN ('pending_payment', 'confirmed', 'processing', 'shipped'))
           = ("closed_at" IS NULL));

-- The time the payment was received: every order that was confirmed has one, and an order
-- that is waiting or lapsed has none.
ALTER TABLE "orders"
    ADD CONSTRAINT "orders_confirmed_check"
    CHECK (CASE
               WHEN ("status")::text IN ('confirmed', 'processing', 'shipped', 'delivered')
                   THEN "confirmed_at" IS NOT NULL
               WHEN ("status")::text IN ('pending_payment', 'expired')
                   THEN "confirmed_at" IS NULL
               ELSE TRUE
           END);

-- What an order was placed with never changes. Where it stands may change, forwards only
-- and along the steps listed here; the time it was paid for is written once, with the step
-- to "confirmed".
CREATE OR REPLACE FUNCTION "orders_keep_what_was_placed"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    old_status text;
    new_status text;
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
    old_status := (OLD."status")::text;
    new_status := (NEW."status")::text;
    IF new_status <> old_status AND NOT (
           (old_status = 'pending_payment' AND new_status IN ('confirmed', 'cancelled', 'expired'))
        OR (old_status = 'confirmed' AND new_status IN ('processing', 'cancelled'))
        OR (old_status = 'processing' AND new_status IN ('shipped', 'cancelled'))
        OR (old_status = 'shipped' AND new_status = 'delivered')
       ) THEN
        RAISE EXCEPTION 'an order that is % cannot become %', old_status, new_status
            USING ERRCODE = 'ORD01';
    END IF;
    IF NEW."confirmed_at" IS DISTINCT FROM OLD."confirmed_at"
       AND NOT (OLD."confirmed_at" IS NULL
                AND old_status = 'pending_payment' AND new_status = 'confirmed') THEN
        RAISE EXCEPTION 'the time an order was paid for is written once, when it is confirmed'
            USING ERRCODE = 'ORD01';
    END IF;
    RETURN NEW;
END;
$$;

-- Payments. An attempt asks for a positive amount in rupees; what was captured is known
-- exactly when the attempt is captured; and the refunds of a payment, taken together, are
-- never more than what it captured.
ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_amount_check"
    CHECK ("amount_minor" > 0 AND "currency" = 'INR');

ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_captured_check"
    CHECK (("status" = 'captured') = ("captured_minor" IS NOT NULL)
           AND ("status" = 'captured') = ("captured_at" IS NOT NULL)
           AND ("captured_minor" IS NULL OR "captured_minor" >= 0));

ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_refunded_check"
    CHECK ("refunded_minor" >= 0 AND "refunded_minor" <= COALESCE("captured_minor", 0));

ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_review_check"
    CHECK ("review" IS NULL OR "status" = 'captured');

ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_reference_check"
    CHECK (btrim("provider") <> '' AND btrim("provider_ref") <> '');

-- One attempt of an order may be open at a time, so that pressing "Pay" twice opens one
-- page at the provider and not two.
CREATE UNIQUE INDEX "payment_attempts_one_open_per_order_key"
    ON "payment_attempts"("order_id") WHERE "status" = 'initiated';

-- An order is paid for by one payment. A second payment that arrives for it is kept under
-- review (and refunded), never counted as paying for it again.
CREATE UNIQUE INDEX "payment_attempts_one_payment_per_order_key"
    ON "payment_attempts"("order_id") WHERE "status" = 'captured' AND "review" IS NULL;

ALTER TABLE "provider_events"
    ADD CONSTRAINT "provider_events_shape_check"
    CHECK (btrim("provider") <> '' AND btrim("event_id") <> '' AND btrim("type") <> ''
           AND jsonb_typeof("payload") = 'object');

ALTER TABLE "refunds"
    ADD CONSTRAINT "refunds_amount_check"
    CHECK ("amount_minor" > 0 AND "currency" = 'INR');

ALTER TABLE "refunds"
    ADD CONSTRAINT "refunds_processed_check"
    CHECK (("status" = 'processed') = ("processed_at" IS NOT NULL));

ALTER TABLE "refunds"
    ADD CONSTRAINT "refunds_return_check"
    CHECK (("reason" = 'return') = ("return_id" IS NOT NULL));

-- Records of money are kept: nothing here is deleted.
CREATE FUNCTION "payment_records_refuse_delete"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION '% is kept: % is not allowed', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'PAY01';
END;
$$;

CREATE TRIGGER "payment_attempts_no_delete"
    BEFORE DELETE ON "payment_attempts"
    FOR EACH ROW EXECUTE FUNCTION "payment_records_refuse_delete"();

CREATE TRIGGER "payment_attempts_no_truncate"
    BEFORE TRUNCATE ON "payment_attempts"
    FOR EACH STATEMENT EXECUTE FUNCTION "payment_records_refuse_delete"();

CREATE TRIGGER "provider_events_no_delete"
    BEFORE DELETE ON "provider_events"
    FOR EACH ROW EXECUTE FUNCTION "payment_records_refuse_delete"();

CREATE TRIGGER "provider_events_no_truncate"
    BEFORE TRUNCATE ON "provider_events"
    FOR EACH STATEMENT EXECUTE FUNCTION "payment_records_refuse_delete"();

CREATE TRIGGER "refunds_no_delete"
    BEFORE DELETE ON "refunds"
    FOR EACH ROW EXECUTE FUNCTION "payment_records_refuse_delete"();

CREATE TRIGGER "refunds_no_truncate"
    BEFORE TRUNCATE ON "refunds"
    FOR EACH STATEMENT EXECUTE FUNCTION "payment_records_refuse_delete"();

-- A shipment's times follow its state, and one that was sent names its carrier.
ALTER TABLE "shipments"
    ADD CONSTRAINT "shipments_state_check"
    CHECK (("state" = 'preparing' AND "shipped_at" IS NULL AND "delivered_at" IS NULL)
        OR ("state" = 'shipped' AND "shipped_at" IS NOT NULL AND "delivered_at" IS NULL
            AND "carrier" IS NOT NULL AND btrim("carrier") <> '')
        OR ("state" = 'delivered' AND "shipped_at" IS NOT NULL AND "delivered_at" IS NOT NULL
            AND "carrier" IS NOT NULL));

-- The order summary is written once and kept as it was.
ALTER TABLE "order_documents"
    ADD CONSTRAINT "order_documents_number_check"
    CHECK ("number" ~ '^OS-[0-9A-Z]{5}-[0-9A-Z]{5}$');

CREATE TRIGGER "order_documents_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "order_documents"
    FOR EACH ROW EXECUTE FUNCTION "order_records_refuse_change"();

CREATE TRIGGER "order_documents_no_truncate"
    BEFORE TRUNCATE ON "order_documents"
    FOR EACH STATEMENT EXECUTE FUNCTION "order_records_refuse_change"();

-- Returns.
ALTER TABLE "returns"
    ADD CONSTRAINT "returns_state_check"
    CHECK (("state" = 'requested') = ("decided_at" IS NULL)
           AND ("state" IN ('received', 'refunded')) = ("received_at" IS NOT NULL)
           AND ("state" <> 'rejected' OR "decision_note" IS NOT NULL));

ALTER TABLE "return_items"
    ADD CONSTRAINT "return_items_quantity_check"
    CHECK ("quantity" > 0);

-- A line of a return belongs to the order the return is for, and all the returns of an
-- order line that were not refused, taken together, never ask for more packs than were
-- ordered. The order line is locked while this is checked, so two requests made at the
-- same moment cannot both pass.
CREATE FUNCTION "return_items_within_order"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    ordered integer;
    line_order uuid;
    return_order uuid;
    asked integer;
BEGIN
    SELECT "quantity", "order_id" INTO ordered, line_order
    FROM "order_items" WHERE "id" = NEW."order_item_id" FOR UPDATE;
    SELECT "order_id" INTO return_order FROM "returns" WHERE "id" = NEW."return_id";
    IF line_order IS DISTINCT FROM return_order THEN
        RAISE EXCEPTION 'a return may name only lines of its own order'
            USING ERRCODE = 'RET01';
    END IF;
    SELECT COALESCE(SUM(i."quantity"), 0) INTO asked
    FROM "return_items" i
    JOIN "returns" r ON r."id" = i."return_id"
    WHERE i."order_item_id" = NEW."order_item_id" AND r."state" <> 'rejected';
    IF asked + NEW."quantity" > ordered THEN
        RAISE EXCEPTION 'more packs would be returned than were ordered'
            USING ERRCODE = 'RET01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "return_items_within_order"
    BEFORE INSERT ON "return_items"
    FOR EACH ROW EXECUTE FUNCTION "return_items_within_order"();

ALTER TABLE "notifications"
    ADD CONSTRAINT "notifications_kind_check"
    CHECK (btrim("kind") <> '');
