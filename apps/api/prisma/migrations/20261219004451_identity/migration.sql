-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "role" AS ENUM ('staff_catalogue', 'staff_inventory', 'staff_orders', 'staff_sales', 'staff_support', 'admin', 'seller');

-- CreateEnum
CREATE TYPE "auth_token_purpose" AS ENUM ('verify_email', 'reset_password');

-- CreateEnum
CREATE TYPE "business_status" AS ENUM ('submitted', 'approved', 'rejected', 'suspended');

-- CreateEnum
CREATE TYPE "business_type" AS ENUM ('proprietorship', 'partnership', 'llp', 'private_limited', 'public_limited', 'trust_or_society', 'government', 'other');

-- CreateEnum
CREATE TYPE "membership_role" AS ENUM ('owner', 'buyer');

-- CreateEnum
CREATE TYPE "membership_status" AS ENUM ('active', 'removed');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "email_verified_at" TIMESTAMPTZ(3),
    "password_hash" VARCHAR(255) NOT NULL,
    "password_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "full_name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(13),
    "status" "user_status" NOT NULL DEFAULT 'active',
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "mfa_secret" VARCHAR(255),
    "mfa_enabled_at" TIMESTAMPTZ(3),
    "mfa_last_step" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role" "role" NOT NULL,
    "granted_by" UUID,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_reason" VARCHAR(40),
    "mfa_pending" BOOLEAN NOT NULL DEFAULT false,
    "mfa_verified_at" TIMESTAMPTZ(3),
    "ip_hash" CHAR(64),
    "user_agent" VARCHAR(200),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "auth_token_purpose" NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "businesses" (
    "id" UUID NOT NULL,
    "legal_name" VARCHAR(160) NOT NULL,
    "trade_name" VARCHAR(160),
    "business_type" "business_type" NOT NULL,
    "gstin" CHAR(15),
    "contact_phone" VARCHAR(13) NOT NULL,
    "status" "business_status" NOT NULL DEFAULT 'submitted',
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(3),
    "reviewed_by" UUID,
    "review_note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "businesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "membership_role" NOT NULL,
    "status" "membership_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "addresses" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "business_id" UUID,
    "label" VARCHAR(40),
    "full_name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(13) NOT NULL,
    "line1" VARCHAR(120) NOT NULL,
    "line2" VARCHAR(120),
    "landmark" VARCHAR(80),
    "city" VARCHAR(80) NOT NULL,
    "state" CHAR(2) NOT NULL,
    "pin_code" CHAR(6) NOT NULL,
    "country" CHAR(2) NOT NULL DEFAULT 'IN',
    "is_default_shipping" BOOLEAN NOT NULL DEFAULT false,
    "is_default_billing" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "target_type" VARCHAR(40) NOT NULL,
    "target_id" VARCHAR(64),
    "request_id" VARCHAR(100),
    "data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "user_roles_granted_by_idx" ON "user_roles"("granted_by");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "auth_tokens_token_hash_key" ON "auth_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "auth_tokens_user_id_purpose_idx" ON "auth_tokens"("user_id", "purpose");

-- CreateIndex
CREATE INDEX "businesses_status_submitted_at_idx" ON "businesses"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "memberships_business_id_idx" ON "memberships"("business_id");

-- CreateIndex
CREATE INDEX "memberships_user_id_idx" ON "memberships"("user_id");

-- CreateIndex
CREATE INDEX "addresses_user_id_idx" ON "addresses"("user_id");

-- CreateIndex
CREATE INDEX "addresses_business_id_idx" ON "addresses"("business_id");

-- CreateIndex
CREATE INDEX "audit_events_occurred_at_idx" ON "audit_events"("occurred_at");

-- CreateIndex
CREATE INDEX "audit_events_action_occurred_at_idx" ON "audit_events"("action", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_events_target_type_target_id_idx" ON "audit_events"("target_type", "target_id");

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma cannot express, added by hand (see docs/DATA_MODEL.md, "Conventions").

-- One address is one account: the application lower-cases before it writes, and this makes
-- sure nothing else can store a second spelling.
ALTER TABLE "users"
    ADD CONSTRAINT "users_email_lowercase_check"
    CHECK ("email" = lower("email") AND "email" LIKE '_%@_%');

ALTER TABLE "users"
    ADD CONSTRAINT "users_phone_format_check"
    CHECK ("phone" IS NULL OR "phone" ~ '^\+91[6-9][0-9]{9}$');

ALTER TABLE "users"
    ADD CONSTRAINT "users_failed_login_count_check"
    CHECK ("failed_login_count" >= 0);

-- Two-step sign-in cannot be on without a key.
ALTER TABLE "users"
    ADD CONSTRAINT "users_mfa_secret_check"
    CHECK ("mfa_enabled_at" IS NULL OR "mfa_secret" IS NOT NULL);

-- The seller role is reserved: the store has one merchant. Nothing can give it to anyone.
ALTER TABLE "user_roles"
    ADD CONSTRAINT "user_roles_seller_reserved_check"
    CHECK ("role" <> 'seller');

-- Nobody gives a role to themselves.
ALTER TABLE "user_roles"
    ADD CONSTRAINT "user_roles_not_self_granted_check"
    CHECK ("granted_by" IS NULL OR "granted_by" <> "user_id");

ALTER TABLE "sessions"
    ADD CONSTRAINT "sessions_expiry_check"
    CHECK ("expires_at" > "created_at");

-- A reason exists exactly when a session has been ended.
ALTER TABLE "sessions"
    ADD CONSTRAINT "sessions_revoked_check"
    CHECK (("revoked_at" IS NULL) = ("revoked_reason" IS NULL));

-- A session that still owes its code has not passed the second step.
ALTER TABLE "sessions"
    ADD CONSTRAINT "sessions_mfa_check"
    CHECK (NOT ("mfa_pending" AND "mfa_verified_at" IS NOT NULL));

ALTER TABLE "auth_tokens"
    ADD CONSTRAINT "auth_tokens_expiry_check"
    CHECK ("expires_at" > "created_at");

ALTER TABLE "businesses"
    ADD CONSTRAINT "businesses_gstin_format_check"
    CHECK ("gstin" IS NULL OR "gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');

ALTER TABLE "businesses"
    ADD CONSTRAINT "businesses_contact_phone_format_check"
    CHECK ("contact_phone" ~ '^\+91[6-9][0-9]{9}$');

-- A decision records when it was made and what was said. Only an application that has never
-- been decided has neither. The reviewer may be null: that account may have been deleted.
ALTER TABLE "businesses"
    ADD CONSTRAINT "businesses_review_check"
    CHECK (
        ("reviewed_at" IS NULL) = ("review_note" IS NULL)
        AND ("status" = 'submitted' OR "reviewed_at" IS NOT NULL)
    );

-- A tax number belongs to one business. A rejected application does not hold on to it.
CREATE UNIQUE INDEX "businesses_gstin_active_key"
    ON "businesses" ("gstin")
    WHERE "gstin" IS NOT NULL AND "status" <> 'rejected';

ALTER TABLE "memberships"
    ADD CONSTRAINT "memberships_removed_check"
    CHECK (("status" = 'removed') = ("removed_at" IS NOT NULL));

-- A person buys for one business at a time.
CREATE UNIQUE INDEX "memberships_one_active_per_user_key"
    ON "memberships" ("user_id")
    WHERE "status" = 'active';

-- A business has one owner.
CREATE UNIQUE INDEX "memberships_one_active_owner_key"
    ON "memberships" ("business_id")
    WHERE "status" = 'active' AND "role" = 'owner';

-- An address belongs to a user or to a business, never both and never neither.
ALTER TABLE "addresses"
    ADD CONSTRAINT "addresses_one_owner_check"
    CHECK (num_nonnulls("user_id", "business_id") = 1);

ALTER TABLE "addresses"
    ADD CONSTRAINT "addresses_pin_code_format_check"
    CHECK ("pin_code" ~ '^[1-9][0-9]{5}$');

ALTER TABLE "addresses"
    ADD CONSTRAINT "addresses_state_format_check"
    CHECK ("state" ~ '^[A-Z]{2}$');

-- The store delivers within India only.
ALTER TABLE "addresses"
    ADD CONSTRAINT "addresses_country_check"
    CHECK ("country" = 'IN');

ALTER TABLE "addresses"
    ADD CONSTRAINT "addresses_phone_format_check"
    CHECK ("phone" ~ '^\+91[6-9][0-9]{9}$');

-- At most one default of each kind per user.
CREATE UNIQUE INDEX "addresses_default_shipping_key"
    ON "addresses" ("user_id")
    WHERE "is_default_shipping" AND "user_id" IS NOT NULL;

CREATE UNIQUE INDEX "addresses_default_billing_key"
    ON "addresses" ("user_id")
    WHERE "is_default_billing" AND "user_id" IS NOT NULL;

-- An audit action is a lower-case dotted name such as "business.approved".
ALTER TABLE "audit_events"
    ADD CONSTRAINT "audit_events_action_format_check"
    CHECK ("action" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$');

ALTER TABLE "audit_events"
    ADD CONSTRAINT "audit_events_data_object_check"
    CHECK (jsonb_typeof("data") = 'object');

-- The audit log is append-only. These triggers refuse every change to a row that exists,
-- whoever asks: the application, a migration or a person at a SQL prompt.
--
-- The error has a code of its own (AUD01). A standard code would be reported by the database
-- client as something it is not: "restrict_violation", for one, arrives as "foreign key
-- constraint violated".
CREATE FUNCTION "audit_events_refuse_change"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'audit_events is append-only: % is not allowed', TG_OP
        USING ERRCODE = 'AUD01';
END;
$$;

CREATE TRIGGER "audit_events_no_update_or_delete"
    BEFORE UPDATE OR DELETE ON "audit_events"
    FOR EACH ROW EXECUTE FUNCTION "audit_events_refuse_change"();

CREATE TRIGGER "audit_events_no_truncate"
    BEFORE TRUNCATE ON "audit_events"
    FOR EACH STATEMENT EXECUTE FUNCTION "audit_events_refuse_change"();
