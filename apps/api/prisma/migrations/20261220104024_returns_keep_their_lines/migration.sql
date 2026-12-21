-- Rules for returns that the first Phase 8 migration left to the application.
--
-- The lines of a return are counted when they are written (the trigger
-- "return_items_within_order"). A line that could be changed afterwards would slip past
-- that count, so the lines of a return are written once and never changed or removed.

CREATE TRIGGER "return_items_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "return_items"
    FOR EACH ROW EXECUTE FUNCTION "order_records_refuse_change"();

CREATE TRIGGER "return_items_no_truncate"
    BEFORE TRUNCATE ON "return_items"
    FOR EACH STATEMENT EXECUTE FUNCTION "order_records_refuse_change"();

-- A return moves forwards only: requested to accepted or rejected, accepted to received,
-- received to refunded. In particular a refused return never comes back to life, which
-- would count its packs a second time. A return is never moved to another order or to
-- another buyer, and is never deleted.

CREATE FUNCTION "returns_move_forwards"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'a return is never deleted' USING ERRCODE = 'RET01';
    END IF;
    IF NEW."order_id" IS DISTINCT FROM OLD."order_id"
       OR NEW."requested_by" IS DISTINCT FROM OLD."requested_by"
       OR NEW."reason" IS DISTINCT FROM OLD."reason"
       OR NEW."note" IS DISTINCT FROM OLD."note"
       OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
        RAISE EXCEPTION 'what a return was asked with cannot be changed'
            USING ERRCODE = 'RET01';
    END IF;
    IF NEW."state" IS DISTINCT FROM OLD."state" AND NOT (
           (OLD."state" = 'requested' AND NEW."state" IN ('accepted', 'rejected'))
        OR (OLD."state" = 'accepted' AND NEW."state" = 'received')
        OR (OLD."state" = 'received' AND NEW."state" = 'refunded')
    ) THEN
        RAISE EXCEPTION 'a return that is % cannot become %', OLD."state", NEW."state"
            USING ERRCODE = 'RET01';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "returns_move_forwards"
    BEFORE UPDATE OR DELETE ON "returns"
    FOR EACH ROW EXECUTE FUNCTION "returns_move_forwards"();
