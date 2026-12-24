-- Phase 10: the back office and dispatch
-- (docs/adr/0023-back-office-and-dispatch-as-built.md).
--
--   shipments         gain who booked the consignment and whether it is a simulated one,
--                     two more states ("exception": the carrier reported a problem and a
--                     person must look; "undelivered": it never reached the buyer and its
--                     order was cancelled), and a trigger that lets a shipment take only
--                     the steps listed there
--   shipment_events   what the carrier reported about a shipment, one row for each report,
--                     only ever added
--   support_notes     what staff wrote about a customer or an order, for staff only,
--                     only ever added
--   orders            may now go from "shipped" to "cancelled", and only while their
--                     shipment is under review
--
-- The shipment states added here are compared as text below: PostgreSQL does not let a
-- new enum value be used in the transaction that adds it.

-- AlterEnum
ALTER TYPE "shipment_state" ADD VALUE 'exception';
ALTER TYPE "shipment_state" ADD VALUE 'undelivered';

-- CreateEnum
CREATE TYPE "tracking_event_kind" AS ENUM ('booked', 'in_transit', 'out_for_delivery', 'delivered', 'exception');

-- CreateEnum
CREATE TYPE "shipment_exception_reason" AS ENUM ('delivery_failed', 'damaged', 'returned_to_store');

-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "is_demo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "provider" VARCHAR(40) NOT NULL DEFAULT 'manual';

-- CreateTable
CREATE TABLE "shipment_events" (
    "id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "kind" "tracking_event_kind" NOT NULL,
    "exception_reason" "shipment_exception_reason",
    "source" VARCHAR(40) NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "note" VARCHAR(500),
    "actor_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_notes" (
    "id" UUID NOT NULL,
    "customer_id" UUID,
    "order_id" UUID,
    "author_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shipment_events_shipment_id_occurred_at_idx" ON "shipment_events"("shipment_id", "occurred_at");

-- CreateIndex
CREATE INDEX "support_notes_customer_id_created_at_idx" ON "support_notes"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "support_notes_order_id_created_at_idx" ON "support_notes"("order_id", "created_at");

-- AddForeignKey
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notes" ADD CONSTRAINT "support_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notes" ADD CONSTRAINT "support_notes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------
-- Rules Prisma cannot express.
-- ---------------------------------------------------------------------------------------

-- A shipment's times follow its state, and one that was handed over names its carrier.
-- A shipment under review, and one that never arrived, were sent and were not delivered.
ALTER TABLE "shipments" DROP CONSTRAINT "shipments_state_check";
ALTER TABLE "shipments"
    ADD CONSTRAINT "shipments_state_check"
    CHECK ((("state")::text = 'preparing' AND "shipped_at" IS NULL AND "delivered_at" IS NULL)
        OR (("state")::text IN ('shipped', 'exception', 'undelivered')
            AND "shipped_at" IS NOT NULL AND "delivered_at" IS NULL
            AND "carrier" IS NOT NULL AND btrim("carrier") <> '')
        OR (("state")::text = 'delivered' AND "shipped_at" IS NOT NULL
            AND "delivered_at" IS NOT NULL AND "carrier" IS NOT NULL));

-- Who booked the consignment is named, and one the simulator booked is always marked as
-- sample data, so that no page can show a simulated reference as a real one.
ALTER TABLE "shipments"
    ADD CONSTRAINT "shipments_provider_check"
    CHECK (btrim("provider") <> '' AND ("provider" <> 'simulator' OR "is_demo"));

-- A shipment takes only these steps:
--
--   preparing  to shipped (handed to the carrier)
--   shipped    to delivered, or to exception (the carrier reported a problem)
--   exception  to shipped (staff sent it again) or to undelivered (staff gave it up,
--              and its order was cancelled in the same transaction)
--
-- It stays with its order, and it is removed only while it was being prepared, which is
-- what cancelling an order that is being packed does.
CREATE FUNCTION "shipments_move_forwards"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    old_state text;
    new_state text;
    order_status text;
BEGIN
    old_state := (OLD."state")::text;
    IF TG_OP = 'DELETE' THEN
        IF old_state <> 'preparing' THEN
            RAISE EXCEPTION 'a shipment that was handed over is kept: DELETE is not allowed'
                USING ERRCODE = 'SHP01';
        END IF;
        RETURN OLD;
    END IF;
    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."order_id" IS DISTINCT FROM OLD."order_id"
       OR NEW."seller_id" IS DISTINCT FROM OLD."seller_id"
       OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
        RAISE EXCEPTION 'a shipment stays with the order it was made for'
            USING ERRCODE = 'SHP01';
    END IF;
    new_state := (NEW."state")::text;
    IF new_state <> old_state AND NOT (
           (old_state = 'preparing' AND new_state = 'shipped')
        OR (old_state = 'shipped' AND new_state IN ('delivered', 'exception'))
        OR (old_state = 'exception' AND new_state IN ('shipped', 'undelivered'))
       ) THEN
        RAISE EXCEPTION 'a shipment that is % cannot become %', old_state, new_state
            USING ERRCODE = 'SHP01';
    END IF;
    IF new_state = 'undelivered' AND old_state <> 'undelivered' THEN
        SELECT ("status")::text INTO order_status FROM "orders" WHERE "id" = NEW."order_id";
        IF order_status IS DISTINCT FROM 'cancelled' THEN
            RAISE EXCEPTION 'a shipment is given up only together with its order'
                USING ERRCODE = 'SHP01';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "shipments_move_forwards"
    BEFORE UPDATE OR DELETE ON "shipments"
    FOR EACH ROW EXECUTE FUNCTION "shipments_move_forwards"();

-- Tracking events. A problem says which problem, and nothing else does; the source is
-- named; and what the simulator reported is always marked as sample data.
ALTER TABLE "shipment_events"
    ADD CONSTRAINT "shipment_events_reason_check"
    CHECK (("kind" = 'exception') = ("exception_reason" IS NOT NULL));

ALTER TABLE "shipment_events"
    ADD CONSTRAINT "shipment_events_source_check"
    CHECK (btrim("source") <> '' AND ("source" <> 'simulator' OR "is_demo"));

ALTER TABLE "shipment_events"
    ADD CONSTRAINT "shipment_events_note_check"
    CHECK ("note" IS NULL OR btrim("note") <> '');

-- What a carrier reported is kept as it was reported: rows are only ever added, and only
-- for a shipment that was handed over.
CREATE FUNCTION "shipment_events_keep"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    shipment_state text;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'shipment_events is append-only: % is not allowed', TG_OP
            USING ERRCODE = 'SHP01';
    END IF;
    SELECT ("state")::text INTO shipment_state FROM "shipments" WHERE "id" = NEW."shipment_id";
    IF shipment_state = 'preparing' THEN
        RAISE EXCEPTION 'a shipment that is still being prepared has nothing to track'
            USING ERRCODE = 'SHP01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "shipment_events_keep"
    BEFORE INSERT OR UPDATE OR DELETE ON "shipment_events"
    FOR EACH ROW EXECUTE FUNCTION "shipment_events_keep"();

CREATE TRIGGER "shipment_events_no_truncate"
    BEFORE TRUNCATE ON "shipment_events"
    FOR EACH STATEMENT EXECUTE FUNCTION "shipment_events_keep"();

-- Support notes. A note is about one customer or about one order, never both and never
-- neither; it says something; and it is kept as it was written.
ALTER TABLE "support_notes"
    ADD CONSTRAINT "support_notes_subject_check"
    CHECK (("customer_id" IS NOT NULL) <> ("order_id" IS NOT NULL));

ALTER TABLE "support_notes"
    ADD CONSTRAINT "support_notes_body_check"
    CHECK (btrim("body") <> '');

CREATE FUNCTION "support_notes_refuse_change"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'support_notes is append-only: % is not allowed', TG_OP
        USING ERRCODE = 'SUP01';
END;
$$;

CREATE TRIGGER "support_notes_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "support_notes"
    FOR EACH ROW EXECUTE FUNCTION "support_notes_refuse_change"();

CREATE TRIGGER "support_notes_no_truncate"
    BEFORE TRUNCATE ON "support_notes"
    FOR EACH STATEMENT EXECUTE FUNCTION "support_notes_refuse_change"();

-- An order that was sent may now be cancelled, in one case: its shipment is under review
-- (the carrier could not deliver it, damaged it or brought it back) and staff give it up.
-- Any other step stays as it was.
--
-- The function "orders_keep_what_was_placed" is not written out again here. Another
-- migration of the same weeks (quotations) changes the same function for its own columns,
-- and whichever of the two ran second would undo the first. This block reads the function
-- as it stands and adds the one step to it, so it keeps whatever else is there. It does
-- nothing when the step is already there, and it stops the migration when it cannot find
-- the place, because an order that silently cannot be cancelled is worse than a migration
-- that says so.
DO $patch$
DECLARE
    definition text;
    anchor constant text := '(old_status = ''shipped'' AND new_status = ''delivered'')';
    step constant text := '(old_status = ''shipped'' AND new_status = ''cancelled'''
        || ' AND EXISTS (SELECT 1 FROM "shipments" s WHERE s."order_id" = NEW."id"'
        || ' AND (s."state")::text IN (''exception'', ''undelivered'')))';
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.proname = 'orders_keep_what_was_placed' AND n.nspname = current_schema();
    IF definition IS NULL THEN
        RAISE EXCEPTION 'the function orders_keep_what_was_placed was not found';
    END IF;
    IF position(step IN definition) > 0 THEN
        RETURN;
    END IF;
    IF position(anchor IN definition) = 0 THEN
        RAISE EXCEPTION 'orders_keep_what_was_placed no longer has the step from shipped to delivered where this migration expects it';
    END IF;
    EXECUTE replace(definition, anchor, anchor || E'\n        OR ' || step);
END;
$patch$;
