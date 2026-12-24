-- Phase 9: business purchasing and quotations
-- (docs/adr/0022-business-purchasing-and-quotations-as-built.md).
--
--   quotes                 a request for a quotation and what became of it: who asked, for
--                          which business, for which PIN code, the revision in force, and
--                          what an acceptance led to (an order, or a review by staff)
--   quote_items            what was asked for: a size of the catalogue or an item described
--                          in words, only ever added
--   quote_revisions        what staff offered: a draft while it is written, fixed from the
--                          moment it is published, replaced only by the next one
--   quote_revision_items   the lines of a revision, with the copies an order line keeps;
--                          changed only while their revision is a draft
--   quote_events           the history of a quotation, only ever added
--   orders                 gain the quotation and revision they were made from and the
--                          buyer's purchase-order reference, kept as placed
--   notifications          gain the quotation a message was about
--
-- The tables, indexes and foreign keys are what Prisma writes for the schema; the rules
-- Prisma cannot express follow them, written by hand.

-- CreateEnum
CREATE TYPE "quote_status" AS ENUM ('submitted', 'quoted', 'changes_requested', 'accepted', 'declined', 'expired', 'withdrawn', 'closed');

-- CreateEnum
CREATE TYPE "quote_outcome" AS ENUM ('order', 'assisted_review');

-- CreateEnum
CREATE TYPE "quote_revision_state" AS ENUM ('draft', 'published', 'superseded');

-- CreateEnum
CREATE TYPE "quote_event_kind" AS ENUM ('requested', 'revision_published', 'changes_requested', 'accepted', 'declined', 'withdrawn', 'expired', 'closed', 'order_closed_unpaid', 'review_handled');

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "quote_id" UUID;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "po_reference" VARCHAR(60),
ADD COLUMN     "quote_id" UUID,
ADD COLUMN     "quote_revision_no" INTEGER;

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "quote_number" VARCHAR(20) NOT NULL,
    "requester_id" UUID NOT NULL,
    "business_id" UUID,
    "status" "quote_status" NOT NULL DEFAULT 'submitted',
    "delivery_pincode" CHAR(6) NOT NULL,
    "note" VARCHAR(1000),
    "current_revision_no" INTEGER,
    "accepted_revision_no" INTEGER,
    "outcome" "quote_outcome",
    "order_id" UUID,
    "po_reference" VARCHAR(60),
    "ship_to" JSONB,
    "accepted_at" TIMESTAMPTZ(3),
    "review_handled_at" TIMESTAMPTZ(3),
    "review_handled_by" UUID,
    "review_note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_items" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "offer_id" UUID,
    "sku" VARCHAR(40),
    "title" VARCHAR(160),
    "variant_name" VARCHAR(80),
    "pack_unit" "pack_unit",
    "pack_quantity" INTEGER,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(300),
    "quantity" INTEGER NOT NULL,
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_revisions" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "state" "quote_revision_state" NOT NULL DEFAULT 'draft',
    "valid_until" TIMESTAMPTZ(3),
    "subtotal_minor" BIGINT NOT NULL,
    "delivery_minor" BIGINT,
    "tax_minor" BIGINT NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL,
    "delivery_method_code" VARCHAR(30),
    "delivery_method_name" VARCHAR(80),
    "delivery_is_demo" BOOLEAN NOT NULL DEFAULT false,
    "terms_version" VARCHAR(20) NOT NULL,
    "terms" JSONB NOT NULL,
    "note_to_buyer" VARCHAR(1000),
    "prepared_by" UUID NOT NULL,
    "prepared_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(3),
    "content_hash" CHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_revision_items" (
    "id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "request_line_no" INTEGER,
    "offer_id" UUID,
    "seller_id" UUID,
    "sku" VARCHAR(40),
    "title" VARCHAR(160),
    "variant_name" VARCHAR(80),
    "pack_unit" "pack_unit",
    "pack_quantity" INTEGER,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "variant_snapshot" JSONB,
    "description" VARCHAR(300),
    "quantity" INTEGER NOT NULL,
    "unit_price_minor" BIGINT NOT NULL,
    "line_total_minor" BIGINT NOT NULL,
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_revision_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_events" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "kind" "quote_event_kind" NOT NULL,
    "revision_no" INTEGER,
    "actor_id" UUID,
    "note" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quotes_quote_number_key" ON "quotes"("quote_number");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_order_id_key" ON "quotes"("order_id");

-- CreateIndex
CREATE INDEX "quotes_requester_id_created_at_idx" ON "quotes"("requester_id", "created_at");

-- CreateIndex
CREATE INDEX "quotes_status_created_at_idx" ON "quotes"("status", "created_at");

-- CreateIndex
CREATE INDEX "quotes_business_id_idx" ON "quotes"("business_id");

-- CreateIndex
CREATE INDEX "quote_items_offer_id_idx" ON "quote_items"("offer_id");

-- CreateIndex
CREATE UNIQUE INDEX "quote_items_quote_id_line_no_key" ON "quote_items"("quote_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "quote_revisions_quote_id_revision_no_key" ON "quote_revisions"("quote_id", "revision_no");

-- CreateIndex
CREATE INDEX "quote_revision_items_offer_id_idx" ON "quote_revision_items"("offer_id");

-- CreateIndex
CREATE INDEX "quote_revision_items_seller_id_idx" ON "quote_revision_items"("seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "quote_revision_items_revision_id_line_no_key" ON "quote_revision_items"("revision_id", "line_no");

-- CreateIndex
CREATE INDEX "quote_events_quote_id_created_at_idx" ON "quote_events"("quote_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_quote_id_idx" ON "notifications"("quote_id");

-- CreateIndex
CREATE INDEX "orders_quote_id_idx" ON "orders"("quote_id");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_revisions" ADD CONSTRAINT "quote_revisions_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_revision_items" ADD CONSTRAINT "quote_revision_items_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "quote_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_revision_items" ADD CONSTRAINT "quote_revision_items_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_revision_items" ADD CONSTRAINT "quote_revision_items_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_events" ADD CONSTRAINT "quote_events_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------
-- Rules Prisma cannot express. Written by hand; see
-- docs/adr/0022-business-purchasing-and-quotations-as-built.md.
-- ---------------------------------------------------------------------------------------------

-- Quotations ----------------------------------------------------------------------------------

ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_number_check"
    CHECK ("quote_number" ~ '^QR-[0-9A-Z]{5}-[0-9A-Z]{5}$');

ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_pincode_check"
    CHECK ("delivery_pincode" ~ '^[1-9][0-9]{5}$');

ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_text_check"
    CHECK (("note" IS NULL OR btrim("note") <> '')
           AND ("po_reference" IS NULL OR btrim("po_reference") <> '')
           AND ("review_note" IS NULL OR btrim("review_note") <> ''));

-- A request has no revision in force until one is published, and a quotation that was
-- quoted has had one ever since. A request that was withdrawn or closed may have either.
ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_revision_check"
    CHECK (("current_revision_no" IS NULL OR "current_revision_no" > 0)
           AND ("status" <> 'submitted' OR "current_revision_no" IS NULL)
           AND ("status" NOT IN ('quoted', 'changes_requested', 'accepted', 'declined', 'expired')
                OR "current_revision_no" IS NOT NULL));

-- What an acceptance records is there exactly while the quotation is accepted: the revision
-- that was accepted (the one in force), when, and what it led to. An order is named exactly
-- when the outcome is an order; the delivery address is copied here exactly when it is not
-- (an order keeps its own copy).
ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_acceptance_check"
    CHECK (CASE
               WHEN "status" = 'accepted'
                   THEN "accepted_revision_no" IS NOT NULL
                        AND "accepted_revision_no" = "current_revision_no"
                        AND "outcome" IS NOT NULL
                        AND "accepted_at" IS NOT NULL
                        AND ("outcome" = 'order') = ("order_id" IS NOT NULL)
                        AND ("outcome" = 'assisted_review') = ("ship_to" IS NOT NULL)
               ELSE "accepted_revision_no" IS NULL
                    AND "outcome" IS NULL
                    AND "accepted_at" IS NULL
                    AND "order_id" IS NULL
                    AND "po_reference" IS NULL
                    AND "ship_to" IS NULL
           END);

ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_ship_to_check"
    CHECK ("ship_to" IS NULL OR jsonb_typeof("ship_to") = 'object');

-- Staff record that an acceptance was followed up only for one that made no order, and
-- then with who did it and a note.
ALTER TABLE "quotes"
    ADD CONSTRAINT "quotes_review_check"
    CHECK ((("review_handled_at" IS NULL) = ("review_note" IS NULL))
           AND (("review_handled_at" IS NULL) = ("review_handled_by" IS NULL))
           AND ("review_handled_at" IS NULL
                OR ("status" = 'accepted' AND "outcome" = 'assisted_review')));

-- A quotation is never deleted, and who asked, for which business, for which PIN code and
-- with what note never change. Its status moves only along these steps:
--
--   submitted          to quoted, withdrawn or closed
--   quoted             to changes_requested, accepted, declined, expired, withdrawn or closed
--                      (and stays quoted when a newer revision is published)
--   changes_requested  to quoted, withdrawn or closed
--   accepted           back to quoted, and only when the order it made was closed without
--                      ever having been paid for
--
-- The revision in force changes only to a newer one that is published. The error has a
-- code of its own (QUO01), for the reason given at the audit log's triggers.
CREATE FUNCTION "quotes_move_along"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    unpaid boolean;
BEGIN
    IF TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION 'quotations are kept: % is not allowed', TG_OP
            USING ERRCODE = 'QUO01';
    END IF;
    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."quote_number" IS DISTINCT FROM OLD."quote_number"
       OR NEW."requester_id" IS DISTINCT FROM OLD."requester_id"
       OR NEW."business_id" IS DISTINCT FROM OLD."business_id"
       OR NEW."delivery_pincode" IS DISTINCT FROM OLD."delivery_pincode"
       OR NEW."note" IS DISTINCT FROM OLD."note"
       OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
        RAISE EXCEPTION 'what a quotation was asked with cannot be changed'
            USING ERRCODE = 'QUO01';
    END IF;

    IF NEW."status" IS DISTINCT FROM OLD."status" AND NOT (
           (OLD."status" = 'submitted' AND NEW."status" IN ('quoted', 'withdrawn', 'closed'))
        OR (OLD."status" = 'quoted'
            AND NEW."status" IN ('changes_requested', 'accepted', 'declined', 'expired',
                                 'withdrawn', 'closed'))
        OR (OLD."status" = 'changes_requested' AND NEW."status" IN ('quoted', 'withdrawn', 'closed'))
        OR (OLD."status" = 'accepted' AND NEW."status" = 'quoted')
       ) THEN
        RAISE EXCEPTION 'a quotation that is % cannot become %', OLD."status", NEW."status"
            USING ERRCODE = 'QUO01';
    END IF;

    IF NEW."current_revision_no" IS DISTINCT FROM OLD."current_revision_no" THEN
        IF NEW."status" <> 'quoted'
           OR NEW."current_revision_no" IS NULL
           OR NEW."current_revision_no" <= COALESCE(OLD."current_revision_no", 0)
           OR NOT EXISTS (
               SELECT 1 FROM "quote_revisions" r
               WHERE r."quote_id" = NEW."id"
                 AND r."revision_no" = NEW."current_revision_no"
                 AND r."state" = 'published') THEN
            RAISE EXCEPTION 'the revision in force changes only to a newer one that is published'
                USING ERRCODE = 'QUO01';
        END IF;
    ELSIF OLD."status" IN ('submitted', 'changes_requested') AND NEW."status" = 'quoted' THEN
        RAISE EXCEPTION 'a quotation becomes quoted only with a newer published revision'
            USING ERRCODE = 'QUO01';
    END IF;

    IF OLD."status" = 'accepted' AND NEW."status" = 'quoted' THEN
        SELECT (o."status")::text IN ('cancelled', 'expired') AND o."confirmed_at" IS NULL
        INTO unpaid
        FROM "orders" o
        WHERE o."id" = OLD."order_id";
        IF unpaid IS NOT TRUE THEN
            RAISE EXCEPTION 'an accepted quotation is opened again only when its order closed unpaid'
                USING ERRCODE = 'QUO01';
        END IF;
    END IF;

    -- What an acceptance recorded stays as it was for as long as it stands.
    IF OLD."status" = 'accepted' AND NEW."status" = 'accepted'
       AND (NEW."accepted_revision_no" IS DISTINCT FROM OLD."accepted_revision_no"
            OR NEW."outcome" IS DISTINCT FROM OLD."outcome"
            OR NEW."order_id" IS DISTINCT FROM OLD."order_id"
            OR NEW."po_reference" IS DISTINCT FROM OLD."po_reference"
            OR NEW."ship_to" IS DISTINCT FROM OLD."ship_to"
            OR NEW."accepted_at" IS DISTINCT FROM OLD."accepted_at") THEN
        RAISE EXCEPTION 'what a quotation was accepted with cannot be changed'
            USING ERRCODE = 'QUO01';
    END IF;

    -- The note that an acceptance was followed up is written once.
    IF OLD."review_handled_at" IS NOT NULL
       AND (NEW."review_handled_at" IS DISTINCT FROM OLD."review_handled_at"
            OR NEW."review_handled_by" IS DISTINCT FROM OLD."review_handled_by"
            OR NEW."review_note" IS DISTINCT FROM OLD."review_note") THEN
        RAISE EXCEPTION 'the follow-up of an acceptance is recorded once'
            USING ERRCODE = 'QUO01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "quotes_move_along"
    BEFORE UPDATE OR DELETE ON "quotes"
    FOR EACH ROW EXECUTE FUNCTION "quotes_move_along"();

CREATE TRIGGER "quotes_no_truncate"
    BEFORE TRUNCATE ON "quotes"
    FOR EACH STATEMENT EXECUTE FUNCTION "quotes_move_along"();

-- What was asked for ---------------------------------------------------------------------------

-- A line names a size of the catalogue, with a copy of what it was, or describes an item in
-- words: one or the other, never both and never neither.
ALTER TABLE "quote_items"
    ADD CONSTRAINT "quote_items_kind_check"
    CHECK (("offer_id" IS NOT NULL AND "sku" IS NOT NULL AND "title" IS NOT NULL
            AND "pack_unit" IS NOT NULL AND "pack_quantity" IS NOT NULL AND "pack_quantity" > 0
            AND "description" IS NULL)
        OR ("offer_id" IS NULL AND "sku" IS NULL AND "title" IS NULL AND "variant_name" IS NULL
            AND "pack_unit" IS NULL AND "pack_quantity" IS NULL AND NOT "is_demo"
            AND "description" IS NOT NULL AND btrim("description") <> ''));

ALTER TABLE "quote_items"
    ADD CONSTRAINT "quote_items_quantity_check"
    CHECK ("quantity" BETWEEN 1 AND 100000 AND "line_no" > 0);

-- The lines of a request and the history of a quotation are only ever added.
CREATE FUNCTION "quote_records_refuse_change"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'QUO01';
END;
$$;

CREATE TRIGGER "quote_items_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "quote_items"
    FOR EACH ROW EXECUTE FUNCTION "quote_records_refuse_change"();

CREATE TRIGGER "quote_items_no_truncate"
    BEFORE TRUNCATE ON "quote_items"
    FOR EACH STATEMENT EXECUTE FUNCTION "quote_records_refuse_change"();

CREATE TRIGGER "quote_events_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "quote_events"
    FOR EACH ROW EXECUTE FUNCTION "quote_records_refuse_change"();

CREATE TRIGGER "quote_events_no_truncate"
    BEFORE TRUNCATE ON "quote_events"
    FOR EACH STATEMENT EXECUTE FUNCTION "quote_records_refuse_change"();

ALTER TABLE "quote_events"
    ADD CONSTRAINT "quote_events_shape_check"
    CHECK (("revision_no" IS NULL OR "revision_no" > 0)
           AND ("note" IS NULL OR btrim("note") <> ''));

-- Revisions -----------------------------------------------------------------------------------

-- Money in a revision: whole paise, never negative, and the total is the sum of its parts.
-- A delivery charge that is not quoted (NULL) adds nothing: delivery is then to be arranged.
ALTER TABLE "quote_revisions"
    ADD CONSTRAINT "quote_revisions_amounts_check"
    CHECK ("subtotal_minor" >= 0
           AND ("delivery_minor" IS NULL OR "delivery_minor" >= 0)
           AND "tax_minor" >= 0
           AND "total_minor" = "subtotal_minor" + COALESCE("delivery_minor", 0) + "tax_minor");

-- A delivery charge is quoted for a named method, and a method is named only with a charge.
ALTER TABLE "quote_revisions"
    ADD CONSTRAINT "quote_revisions_delivery_check"
    CHECK (("delivery_minor" IS NULL) = ("delivery_method_code" IS NULL)
           AND ("delivery_minor" IS NULL) = ("delivery_method_name" IS NULL)
           AND ("delivery_minor" IS NOT NULL OR NOT "delivery_is_demo"));

-- A draft has not been published: nobody published it, at no time, and it has no hash. A
-- revision that was published has all three, and a date until which it is valid.
ALTER TABLE "quote_revisions"
    ADD CONSTRAINT "quote_revisions_published_check"
    CHECK (("state" = 'draft') = ("published_at" IS NULL)
           AND ("state" = 'draft') = ("published_by" IS NULL)
           AND ("state" = 'draft') = ("content_hash" IS NULL)
           AND ("state" = 'draft' OR "valid_until" IS NOT NULL)
           AND ("content_hash" IS NULL OR "content_hash" ~ '^[0-9a-f]{64}$'));

ALTER TABLE "quote_revisions"
    ADD CONSTRAINT "quote_revisions_shape_check"
    CHECK ("revision_no" > 0
           AND btrim("terms_version") <> ''
           AND jsonb_typeof("terms") = 'array'
           AND ("note_to_buyer" IS NULL OR btrim("note_to_buyer") <> ''));

-- One draft of a quotation at a time, and one published revision in force.
CREATE UNIQUE INDEX "quote_revisions_one_draft_per_quote_key"
    ON "quote_revisions"("quote_id") WHERE "state" = 'draft';

CREATE UNIQUE INDEX "quote_revisions_one_published_per_quote_key"
    ON "quote_revisions"("quote_id") WHERE "state" = 'published';

-- A revision begins as a draft and is never deleted. While it is a draft staff may change
-- it. It is published with at least one line and a subtotal that is the sum of its lines;
-- from then on nothing in it changes, except that the next published revision replaces it.
CREATE FUNCTION "quote_revisions_keep_what_was_published"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    line_count integer;
    line_sum numeric;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW."state" <> 'draft' THEN
            RAISE EXCEPTION 'a revision begins as a draft'
                USING ERRCODE = 'QUO01';
        END IF;
        RETURN NEW;
    END IF;
    IF TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION 'quotation revisions are kept: % is not allowed', TG_OP
            USING ERRCODE = 'QUO01';
    END IF;
    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."quote_id" IS DISTINCT FROM OLD."quote_id"
       OR NEW."revision_no" IS DISTINCT FROM OLD."revision_no"
       OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
        RAISE EXCEPTION 'a revision stays with its quotation and keeps its number'
            USING ERRCODE = 'QUO01';
    END IF;

    IF OLD."state" = 'draft' THEN
        IF NEW."state" = 'superseded' THEN
            RAISE EXCEPTION 'a draft was never published, so nothing can replace it'
                USING ERRCODE = 'QUO01';
        END IF;
        IF NEW."state" = 'published' THEN
            SELECT count(*), COALESCE(sum(i."line_total_minor"), 0)
            INTO line_count, line_sum
            FROM "quote_revision_items" i
            WHERE i."revision_id" = NEW."id";
            IF line_count = 0 THEN
                RAISE EXCEPTION 'a revision is published with at least one line'
                    USING ERRCODE = 'QUO01';
            END IF;
            IF line_sum <> NEW."subtotal_minor" THEN
                RAISE EXCEPTION 'the subtotal of a published revision is the sum of its lines'
                    USING ERRCODE = 'QUO01';
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    -- Published or replaced. Every column but the state and the time of the change is
    -- compared, so a column added later is kept as well.
    IF (to_jsonb(NEW) - 'state' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'state' - 'updated_at')
       OR NOT (NEW."state" = OLD."state"
               OR (OLD."state" = 'published' AND NEW."state" = 'superseded')) THEN
        RAISE EXCEPTION 'a published revision cannot be changed: publish a new one'
            USING ERRCODE = 'QUO01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "quote_revisions_keep_what_was_published"
    BEFORE INSERT OR UPDATE OR DELETE ON "quote_revisions"
    FOR EACH ROW EXECUTE FUNCTION "quote_revisions_keep_what_was_published"();

CREATE TRIGGER "quote_revisions_no_truncate"
    BEFORE TRUNCATE ON "quote_revisions"
    FOR EACH STATEMENT EXECUTE FUNCTION "quote_records_refuse_change"();

-- The lines of a revision ---------------------------------------------------------------------

-- A line names a size of the catalogue, with the copies an order line keeps, or describes
-- an item in words: one or the other.
ALTER TABLE "quote_revision_items"
    ADD CONSTRAINT "quote_revision_items_kind_check"
    CHECK (("offer_id" IS NOT NULL AND "seller_id" IS NOT NULL AND "sku" IS NOT NULL
            AND "title" IS NOT NULL AND "pack_unit" IS NOT NULL AND "pack_quantity" IS NOT NULL
            AND "pack_quantity" > 0 AND "variant_snapshot" IS NOT NULL
            AND jsonb_typeof("variant_snapshot") = 'object' AND "description" IS NULL)
        OR ("offer_id" IS NULL AND "seller_id" IS NULL AND "sku" IS NULL AND "title" IS NULL
            AND "variant_name" IS NULL AND "pack_unit" IS NULL AND "pack_quantity" IS NULL
            AND "variant_snapshot" IS NULL AND NOT "is_demo"
            AND "description" IS NOT NULL AND btrim("description") <> ''));

-- The price of one pack is above zero, in whole paise, and a line comes to its quantity
-- times that price. A quotation never offers anything for nothing.
ALTER TABLE "quote_revision_items"
    ADD CONSTRAINT "quote_revision_items_amounts_check"
    CHECK ("quantity" BETWEEN 1 AND 100000
           AND "unit_price_minor" > 0
           AND "line_total_minor" = "unit_price_minor" * "quantity"
           AND "line_no" > 0
           AND ("request_line_no" IS NULL OR "request_line_no" > 0));

-- Lines are written, replaced and removed only while their revision is a draft. The
-- revision's row is locked while this is checked, so a line cannot slip in beside the
-- statement that publishes it.
CREATE FUNCTION "quote_revision_items_only_in_a_draft"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    parent uuid;
    parent_state text;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW."revision_id" IS DISTINCT FROM OLD."revision_id" THEN
        RAISE EXCEPTION 'a line stays with its revision'
            USING ERRCODE = 'QUO01';
    END IF;
    IF TG_OP = 'DELETE' THEN
        parent := OLD."revision_id";
    ELSE
        parent := NEW."revision_id";
    END IF;
    SELECT (r."state")::text INTO parent_state
    FROM "quote_revisions" r
    WHERE r."id" = parent
    FOR SHARE;
    IF parent_state IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'the lines of a published revision cannot be changed'
            USING ERRCODE = 'QUO01';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "quote_revision_items_only_in_a_draft"
    BEFORE INSERT OR UPDATE OR DELETE ON "quote_revision_items"
    FOR EACH ROW EXECUTE FUNCTION "quote_revision_items_only_in_a_draft"();

CREATE TRIGGER "quote_revision_items_no_truncate"
    BEFORE TRUNCATE ON "quote_revision_items"
    FOR EACH STATEMENT EXECUTE FUNCTION "quote_records_refuse_change"();

-- Orders made from a quotation ----------------------------------------------------------------

-- An order names a quotation together with the revision that was accepted.
ALTER TABLE "orders"
    ADD CONSTRAINT "orders_quote_check"
    CHECK ((("quote_id" IS NULL) = ("quote_revision_no" IS NULL))
           AND ("quote_revision_no" IS NULL OR "quote_revision_no" > 0)
           AND ("po_reference" IS NULL OR btrim("po_reference") <> ''));

-- One order of a quotation may stand at a time, so that accepting twice, or from two tabs,
-- cannot make two. An order that was cancelled or has lapsed no longer counts: the
-- quotation may then be accepted again, which makes a new order.
CREATE UNIQUE INDEX "orders_one_standing_per_quote_key"
    ON "orders"("quote_id")
    WHERE "quote_id" IS NOT NULL AND "status" NOT IN ('cancelled', 'expired');

-- The quotation an order was made from, the revision and the purchase-order reference are
-- written with the order and kept as they were, like everything else an order was placed
-- with. This is a trigger of its own, beside "orders_keep_what_was_placed", so that it does
-- not depend on which migration last replaced that function.
CREATE FUNCTION "orders_keep_their_quotation"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."quote_id" IS DISTINCT FROM OLD."quote_id"
       OR NEW."quote_revision_no" IS DISTINCT FROM OLD."quote_revision_no"
       OR NEW."po_reference" IS DISTINCT FROM OLD."po_reference" THEN
        RAISE EXCEPTION 'orders keep what they were placed with: the quotation and the purchase-order reference cannot change'
            USING ERRCODE = 'ORD01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "orders_keep_their_quotation"
    BEFORE UPDATE ON "orders"
    FOR EACH ROW EXECUTE FUNCTION "orders_keep_their_quotation"();
