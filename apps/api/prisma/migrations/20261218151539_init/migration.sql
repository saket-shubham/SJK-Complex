-- CreateEnum
CREATE TYPE "outbox_state" AS ENUM ('pending', 'processing', 'done', 'dead');

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "type" VARCHAR(120) NOT NULL,
    "payload" JSONB NOT NULL,
    "state" "outbox_state" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_until" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "processed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- Rules Prisma cannot express, added by hand (see docs/DATA_MODEL.md, "Conventions").

-- An event type is a lower-case dotted name such as "order.confirmed".
ALTER TABLE "outbox_events"
    ADD CONSTRAINT "outbox_events_type_format_check"
    CHECK ("type" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$');

ALTER TABLE "outbox_events"
    ADD CONSTRAINT "outbox_events_attempts_check"
    CHECK ("attempts" >= 0);

-- A lease exists exactly while an event is being processed.
ALTER TABLE "outbox_events"
    ADD CONSTRAINT "outbox_events_lease_check"
    CHECK (("state" = 'processing') = ("locked_until" IS NOT NULL));

-- A completion time exists exactly when an event is done.
ALTER TABLE "outbox_events"
    ADD CONSTRAINT "outbox_events_processed_check"
    CHECK (("state" = 'done') = ("processed_at" IS NOT NULL));

-- The worker only ever looks for events that still need work, so index just those rows.
-- Finished and dead events stay out of the index however many accumulate.
CREATE INDEX "outbox_events_due_idx"
    ON "outbox_events" ("next_attempt_at", "created_at")
    WHERE "state" IN ('pending', 'processing');
