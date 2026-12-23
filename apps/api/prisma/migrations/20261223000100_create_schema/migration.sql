-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'DELETED');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('WEB', 'ANDROID');

-- CreateEnum
CREATE TYPE "DeviceStatus" AS ENUM ('ACTIVE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PushChannel" AS ENUM ('NONE', 'WEB_PUSH', 'FCM');

-- CreateEnum
CREATE TYPE "AuthChallengeKind" AS ENUM ('LOGIN_CODE', 'LOGIN_LINK', 'REAUTH_CODE', 'EMAIL_CHANGE_CODE');

-- CreateEnum
CREATE TYPE "Species" AS ENUM ('DOG', 'CAT');

-- CreateEnum
CREATE TYPE "Size" AS ENUM ('SMALL', 'MEDIUM', 'LARGE');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "Color" AS ENUM ('BLACK', 'WHITE', 'GREY', 'BROWN', 'TAN', 'TABBY', 'TRICOLOR', 'MIXED');

-- CreateEnum
CREATE TYPE "CollarColor" AS ENUM ('BLACK', 'WHITE', 'GREY', 'BROWN', 'TAN', 'TABBY', 'TRICOLOR', 'MIXED', 'OTHER');

-- CreateEnum
CREATE TYPE "CoatLength" AS ENUM ('SHORT', 'MEDIUM', 'LONG');

-- CreateEnum
CREATE TYPE "CollarStatus" AS ENUM ('YES', 'NO');

-- CreateEnum
CREATE TYPE "Mark" AS ENUM ('LIMPS', 'MISSING_EYE', 'MISSING_LEG', 'FACE_PATCH', 'TORN_EAR', 'VISIBLE_SCAR', 'VERY_THIN', 'OTHER');

-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('DEVICE', 'ADDRESS');

-- CreateEnum
CREATE TYPE "AnimalStatus" AS ENUM ('AT_HOME', 'LOST', 'UNRESOLVED', 'AT_SHELTER', 'ADOPTION_AVAILABLE', 'ADOPTION_RESERVED', 'ADOPTED', 'RECLAIMED');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "CloseReason" AS ENUM ('FOUND', 'OTHER');

-- CreateEnum
CREATE TYPE "SightingStatus" AS ENUM ('ACTIVE', 'CONFIRMED', 'CLOSED', 'ARCHIVED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "CurrentLocation" AS ENUM ('HOME', 'VET', 'SHELTER');

-- CreateEnum
CREATE TYPE "SightingCloseCause" AS ENUM ('AUTHOR', 'REPORT_CLOSED', 'ADOPTED', 'ADMIN');

-- CreateEnum
CREATE TYPE "MatchOrigin" AS ENUM ('SUGGESTED', 'PROPOSED_BY_SIGHTER', 'LINKED_FROM_PUBLIC_PAGE', 'PROPOSED_BY_OWNER');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'UNSURE', 'BLOCKED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ActorKind" AS ENUM ('OWNER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "RevealViewer" AS ENUM ('OWNER', 'ADMIN');

-- CreateEnum
CREATE TYPE "ShelterKind" AS ENUM ('RESCUE', 'SANCTUARY', 'ASSOCIATION');

-- CreateEnum
CREATE TYPE "ShelterStatus" AS ENUM ('ACTIVE', 'FROZEN');

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('INVITED', 'ACTIVE', 'REMOVED');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "TransferKind" AS ENUM ('SIGHTING', 'ANIMAL');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('REQUESTED', 'ACCEPTED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "InterestStatus" AS ENUM ('SENT');

-- CreateEnum
CREATE TYPE "AlertZoneStatus" AS ENUM ('ACTIVE', 'MUTED');

-- CreateEnum
CREATE TYPE "NotificationKey" AS ENUM ('LOGIN_CODE', 'LOGIN_LINK', 'ACCOUNT_DELETED_SUMMARY', 'SIGHTING_LINKED', 'STRONG_MATCH', 'REPORT_REMINDER', 'REPORT_ARCHIVED', 'LINKED_SIGHTING_UPDATED', 'SIGHTING_MAGIC_LINK', 'SIGHTING_CONFIRMED', 'SIGHTING_CONFIRMATION_REVERTED', 'REPORT_CLOSED_THANKS', 'CUSTODY_CHECK', 'TRANSFER_RESOLVED', 'ANIMAL_NOW_AT_SHELTER', 'ZONE_NEW_REPORT', 'ZONE_NEW_SIGHTING', 'ZONE_QUIET_DIGEST', 'SHELTER_MEMBER_INVITE', 'TRANSFER_REQUESTED', 'SHELTER_SIGHTING_CONFIRMED', 'SHELTER_REPORT_MATCH', 'SHELTER_ANIMAL_RECLAIMED', 'SHELTER_ADOPTION_INTEREST', 'SHELTER_FROZEN', 'VERIFICATION_RESOLVED', 'ADOPTION_TRANSFER_CODE', 'ADMIN_ACCOUNT_FLAGGED', 'CONTENT_REMOVED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('PUSH', 'EMAIL');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'OPENED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EntityType" AS ENUM ('LOST_REPORT', 'SIGHTING', 'ANIMAL', 'SHELTER', 'VERIFICATION', 'TRANSFER', 'INTEREST', 'COMPLAINT', 'MEMBERSHIP', 'AUTH_CHALLENGE', 'ZONE_DIGEST');

-- CreateEnum
CREATE TYPE "ComplaintOrigin" AS ENUM ('PERSON', 'SYSTEM');

-- CreateEnum
CREATE TYPE "ComplaintReason" AS ENUM ('SPAM', 'SCAM', 'INAPPROPRIATE', 'ANIMAL_FOR_SALE', 'OTHER', 'DAILY_LIMIT_EXCEEDED');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('PENDING', 'IN_REVIEW', 'RESOLVED_REMOVED', 'RESOLVED_DISMISSED');

-- CreateEnum
CREATE TYPE "SuspensionScope" AS ENUM ('GLOBAL', 'AREA');

-- CreateEnum
CREATE TYPE "SuspensionStatus" AS ENUM ('ACTIVE', 'LIFTED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT,
    "email_verified_at" TIMESTAMPTZ(3),
    "google_subject" TEXT,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "is_admin" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT NOT NULL DEFAULT 'es',
    "country_code" CHAR(2) NOT NULL DEFAULT 'ES',
    "email_opt_in" BOOLEAN NOT NULL DEFAULT true,
    "quiet_hours_start_minute" SMALLINT,
    "quiet_hours_end_minute" SMALLINT,
    "zone_alert_daily_cap" SMALLINT NOT NULL DEFAULT 3,
    "report_updates_enabled" BOOLEAN NOT NULL DEFAULT true,
    "report_reminders_enabled" BOOLEAN NOT NULL DEFAULT true,
    "quiet_digest_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "platform" "DevicePlatform" NOT NULL,
    "status" "DeviceStatus" NOT NULL DEFAULT 'ACTIVE',
    "device_label" TEXT,
    "origin_label" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'es',
    "time_zone" TEXT NOT NULL DEFAULT 'Europe/Madrid',
    "push_channel" "PushChannel" NOT NULL DEFAULT 'NONE',
    "push_credential" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "reauthenticated_at" TIMESTAMPTZ(3),
    "second_factor_at" TIMESTAMPTZ(3),

    CONSTRAINT "device_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_challenges" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "kind" "AuthChallengeKind" NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "user_id" UUID,
    "new_email" TEXT,
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),

    CONSTRAINT "auth_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_second_factors" (
    "user_id" UUID NOT NULL,
    "secret_ciphertext" BYTEA NOT NULL,
    "key_version" SMALLINT NOT NULL,
    "recovery_code_hashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confirmed_at" TIMESTAMPTZ(3),

    CONSTRAINT "admin_second_factors_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "animals" (
    "id" UUID NOT NULL,
    "species" "Species" NOT NULL,
    "name" TEXT,
    "breed_key" TEXT,
    "size" "Size",
    "sex" "Sex",
    "colors" "Color"[] DEFAULT ARRAY[]::"Color"[],
    "coat_length" "CoatLength",
    "collar" "CollarStatus",
    "collar_color" "CollarColor",
    "marks" "Mark"[] DEFAULT ARRAY[]::"Mark"[],
    "marks_note" TEXT,
    "chip_number" TEXT,
    "status" "AnimalStatus" NOT NULL DEFAULT 'AT_HOME',
    "shelter_id" UUID,
    "approx_age_months" SMALLINT,
    "neutered" BOOLEAN,
    "temperament" TEXT,
    "adoption_requirements" TEXT,
    "anonymized_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "animals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animal_owners" (
    "animal_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animal_owners_pkey" PRIMARY KEY ("animal_id","user_id")
);

-- CreateTable
CREATE TABLE "lost_reports" (
    "id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "owner_user_id" UUID,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "species" "Species" NOT NULL,
    "name" TEXT,
    "breed_key" TEXT,
    "size" "Size",
    "sex" "Sex",
    "colors" "Color"[] DEFAULT ARRAY[]::"Color"[],
    "coat_length" "CoatLength",
    "collar" "CollarStatus",
    "collar_color" "CollarColor",
    "marks" "Mark"[] DEFAULT ARRAY[]::"Mark"[],
    "marks_note" TEXT,
    "chip_number" TEXT,
    "lost_at" TIMESTAMPTZ(3),
    "exact_lat" DOUBLE PRECISION,
    "exact_lng" DOUBLE PRECISION,
    "public_lat" DOUBLE PRECISION,
    "public_lng" DOUBLE PRECISION,
    "exact_geo" geography(Point, 4326),
    "public_geo" geography(Point, 4326),
    "location_source" "LocationSource",
    "area_label" TEXT,
    "country_code" CHAR(2) NOT NULL DEFAULT 'ES',
    "language" TEXT NOT NULL DEFAULT 'es',
    "owner_phone_ciphertext" BYTEA,
    "owner_phone_key_version" SMALLINT,
    "published_at" TIMESTAMPTZ(3),
    "renewed_at" TIMESTAMPTZ(3),
    "reminder_count" SMALLINT NOT NULL DEFAULT 0,
    "closed_at" TIMESTAMPTZ(3),
    "close_reason" "CloseReason",
    "resolving_match_id" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "withdrawn_at" TIMESTAMPTZ(3),
    "anonymized_at" TIMESTAMPTZ(3),
    "matching_pending_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lost_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sightings" (
    "id" UUID NOT NULL,
    "author_user_id" UUID,
    "shelter_id" UUID,
    "status" "SightingStatus" NOT NULL DEFAULT 'ACTIVE',
    "status_before_withdrawal" "SightingStatus",
    "in_custody" BOOLEAN NOT NULL,
    "current_location" "CurrentLocation",
    "species" "Species" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "exact_lat" DOUBLE PRECISION,
    "exact_lng" DOUBLE PRECISION,
    "public_lat" DOUBLE PRECISION,
    "public_lng" DOUBLE PRECISION,
    "exact_geo" geography(Point, 4326),
    "public_geo" geography(Point, 4326),
    "location_source" "LocationSource",
    "area_label" TEXT,
    "country_code" CHAR(2) NOT NULL DEFAULT 'ES',
    "language" TEXT NOT NULL DEFAULT 'es',
    "comment" TEXT,
    "breed_key" TEXT,
    "size" "Size",
    "sex" "Sex",
    "colors" "Color"[] DEFAULT ARRAY[]::"Color"[],
    "coat_length" "CoatLength",
    "collar" "CollarStatus",
    "collar_color" "CollarColor",
    "marks" "Mark"[] DEFAULT ARRAY[]::"Mark"[],
    "no_marks_seen" BOOLEAN NOT NULL DEFAULT false,
    "marks_note" TEXT,
    "chip_number" TEXT,
    "animal_id" UUID,
    "published_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiry_anchor_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "custody_check_sent_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "close_cause" "SightingCloseCause",
    "withdrawn_at" TIMESTAMPTZ(3),
    "anonymized_at" TIMESTAMPTZ(3),
    "matching_pending_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sightings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sighting_contacts" (
    "sighting_id" UUID NOT NULL,
    "phone_ciphertext" BYTEA,
    "email_ciphertext" BYTEA,
    "email_digest" TEXT,
    "key_version" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sighting_contacts_pkey" PRIMARY KEY ("sighting_id")
);

-- CreateTable
CREATE TABLE "magic_links" (
    "id" UUID NOT NULL,
    "sighting_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "magic_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" UUID NOT NULL,
    "sighting_id" UUID NOT NULL,
    "lost_report_id" UUID NOT NULL,
    "origin" "MatchOrigin" NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'PENDING',
    "status_before_block" "MatchStatus",
    "score" SMALLINT,
    "points_in_play" SMALLINT,
    "explanation" JSONB,
    "endorsed_by_sighter_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_decisions" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "from_status" "MatchStatus",
    "to_status" "MatchStatus" NOT NULL,
    "actor_kind" "ActorKind" NOT NULL,
    "actor_user_id" UUID,
    "decided_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_score_logs" (
    "lost_report_id" UUID NOT NULL,
    "sighting_id" UUID NOT NULL,
    "score" SMALLINT NOT NULL,
    "points_in_play" SMALLINT NOT NULL,
    "details" JSONB NOT NULL,
    "scored_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_score_logs_pkey" PRIMARY KEY ("lost_report_id","sighting_id")
);

-- CreateTable
CREATE TABLE "contact_reveals" (
    "id" UUID NOT NULL,
    "sighting_id" UUID NOT NULL,
    "match_id" UUID,
    "lost_report_id" UUID,
    "viewer" "RevealViewer" NOT NULL,
    "revealed_by_user_id" UUID NOT NULL,
    "reason" TEXT,
    "counts_toward_quota" BOOLEAN NOT NULL DEFAULT false,
    "quota_day" DATE,
    "quota_slot" SMALLINT,
    "revealed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_reveals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shelters" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ShelterKind" NOT NULL,
    "status" "ShelterStatus" NOT NULL DEFAULT 'ACTIVE',
    "address" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "geo" geography(Point, 4326),
    "opening_hours" TEXT,
    "public_phone" TEXT,
    "public_email" TEXT NOT NULL,
    "description" TEXT,
    "interest_emails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "match_emails_enabled" BOOLEAN NOT NULL DEFAULT true,
    "country_code" CHAR(2) NOT NULL DEFAULT 'ES',
    "language" TEXT NOT NULL DEFAULT 'es',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shelters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shelter_members" (
    "id" UUID NOT NULL,
    "shelter_id" UUID NOT NULL,
    "user_id" UUID,
    "invited_email" TEXT,
    "status" "MemberStatus" NOT NULL DEFAULT 'INVITED',
    "invited_by_user_id" UUID,
    "invited_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joined_at" TIMESTAMPTZ(3),
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "shelter_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_requests" (
    "id" UUID NOT NULL,
    "requester_user_id" UUID NOT NULL,
    "shelter_id" UUID,
    "status" "VerificationStatus" NOT NULL DEFAULT 'REQUESTED',
    "organisation_name" TEXT NOT NULL,
    "organisation_kind" "ShelterKind" NOT NULL,
    "tax_id" TEXT,
    "address" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "contact_email" TEXT NOT NULL,
    "contact_phone" TEXT,
    "website" TEXT,
    "social_links" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rejection_reason" TEXT,
    "revocation_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "verification_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfers" (
    "id" UUID NOT NULL,
    "kind" "TransferKind" NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'REQUESTED',
    "sighting_id" UUID,
    "animal_id" UUID,
    "from_user_id" UUID,
    "from_shelter_id" UUID,
    "to_shelter_id" UUID,
    "to_user_id" UUID,
    "handed_over_by_note" TEXT,
    "code_generation" SMALLINT NOT NULL DEFAULT 0,
    "code_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "adoption_interests" (
    "id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "shelter_id" UUID NOT NULL,
    "user_id" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "message" TEXT,
    "status" "InterestStatus" NOT NULL DEFAULT 'SENT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "adoption_interests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_zones" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "slot" SMALLINT NOT NULL,
    "name" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "geo" geography(Point, 4326),
    "radius_meters" INTEGER NOT NULL,
    "notify_reports" BOOLEAN NOT NULL DEFAULT true,
    "notify_sightings" BOOLEAN NOT NULL DEFAULT true,
    "status" "AlertZoneStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "key" "NotificationKey" NOT NULL,
    "critical" BOOLEAN NOT NULL DEFAULT false,
    "channel" "NotificationChannel" NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "recipient_user_id" UUID,
    "recipient_shelter_id" UUID,
    "recipient_sighting_id" UUID,
    "entity_type" "EntityType",
    "entity_id" UUID,
    "params" JSONB,
    "dedupe_key" TEXT NOT NULL,
    "group_key" TEXT,
    "not_before" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "opened_at" TIMESTAMPTZ(3),
    "failed_at" TIMESTAMPTZ(3),
    "fallback_due_at" TIMESTAMPTZ(3),
    "fallback_sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "complaints" (
    "id" UUID NOT NULL,
    "lost_report_id" UUID,
    "sighting_id" UUID,
    "account_user_id" UUID,
    "origin" "ComplaintOrigin" NOT NULL DEFAULT 'PERSON',
    "reporter_user_id" UUID,
    "reason" "ComplaintReason" NOT NULL,
    "details" TEXT,
    "priority" SMALLINT NOT NULL DEFAULT 0,
    "status" "ComplaintStatus" NOT NULL DEFAULT 'PENDING',
    "system_day" DATE,
    "resolution_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "short_codes" (
    "code" TEXT NOT NULL,
    "animal_id" UUID,
    "lost_report_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "short_codes_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "photos" (
    "id" UUID NOT NULL,
    "animal_id" UUID,
    "lost_report_id" UUID,
    "sighting_id" UUID,
    "position" SMALLINT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "focal_x" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "focal_y" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "sensitive" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_reports" (
    "user_id" UUID NOT NULL,
    "lost_report_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_reports_pkey" PRIMARY KEY ("user_id","lost_report_id")
);

-- CreateTable
CREATE TABLE "anonymous_posting_suspensions" (
    "id" UUID NOT NULL,
    "scope" "SuspensionScope" NOT NULL,
    "status" "SuspensionStatus" NOT NULL DEFAULT 'ACTIVE',
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "geo" geography(Point, 4326),
    "radius_meters" INTEGER,
    "area_label" TEXT,
    "reason" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(3),
    "lifted_at" TIMESTAMPTZ(3),
    "created_by_user_id" UUID NOT NULL,

    CONSTRAINT "anonymous_posting_suspensions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL,
    "admin_user_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID,
    "reason" TEXT,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "resource_id" UUID,
    "status_code" SMALLINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("scope","key")
);

-- CreateTable
CREATE TABLE "rate_limit_hits" (
    "id" BIGSERIAL NOT NULL,
    "bucket" TEXT NOT NULL,
    "subject_hash" TEXT NOT NULL,
    "object_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_limit_hits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_events" (
    "id" BIGSERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "flow_id" UUID,
    "props" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_flags" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_flags_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "signup_waitlist_entries" (
    "id" UUID NOT NULL,
    "email_ciphertext" BYTEA NOT NULL,
    "email_digest" TEXT NOT NULL,
    "key_version" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notified_at" TIMESTAMPTZ(3),

    CONSTRAINT "signup_waitlist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "country_areas" (
    "code" CHAR(2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "area" geography(MultiPolygon, 4326),

    CONSTRAINT "country_areas_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_google_subject_key" ON "users"("google_subject");

-- CreateIndex
CREATE UNIQUE INDEX "device_sessions_token_hash_key" ON "device_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "device_sessions_user_id_status_idx" ON "device_sessions"("user_id", "status");

-- CreateIndex
CREATE INDEX "device_sessions_expires_at_idx" ON "device_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "auth_challenges_email_kind_created_at_idx" ON "auth_challenges"("email", "kind", "created_at");

-- CreateIndex
CREATE INDEX "auth_challenges_expires_at_idx" ON "auth_challenges"("expires_at");

-- CreateIndex
CREATE INDEX "animals_shelter_id_status_idx" ON "animals"("shelter_id", "status");

-- CreateIndex
CREATE INDEX "animal_owners_user_id_idx" ON "animal_owners"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "lost_reports_resolving_match_id_key" ON "lost_reports"("resolving_match_id");

-- CreateIndex
CREATE INDEX "lost_reports_animal_id_status_idx" ON "lost_reports"("animal_id", "status");

-- CreateIndex
CREATE INDEX "lost_reports_owner_user_id_status_idx" ON "lost_reports"("owner_user_id", "status");

-- CreateIndex
CREATE INDEX "lost_reports_status_species_lost_at_idx" ON "lost_reports"("status", "species", "lost_at");

-- CreateIndex
CREATE INDEX "lost_reports_status_published_at_idx" ON "lost_reports"("status", "published_at");

-- CreateIndex
CREATE INDEX "lost_reports_exact_geo_idx" ON "lost_reports" USING GIST ("exact_geo");

-- CreateIndex
CREATE INDEX "lost_reports_public_geo_idx" ON "lost_reports" USING GIST ("public_geo");

-- CreateIndex
CREATE INDEX "sightings_status_species_occurred_at_idx" ON "sightings"("status", "species", "occurred_at");

-- CreateIndex
CREATE INDEX "sightings_status_in_custody_expiry_anchor_at_idx" ON "sightings"("status", "in_custody", "expiry_anchor_at");

-- CreateIndex
CREATE INDEX "sightings_author_user_id_idx" ON "sightings"("author_user_id");

-- CreateIndex
CREATE INDEX "sightings_shelter_id_status_idx" ON "sightings"("shelter_id", "status");

-- CreateIndex
CREATE INDEX "sightings_exact_geo_idx" ON "sightings" USING GIST ("exact_geo");

-- CreateIndex
CREATE INDEX "sightings_public_geo_idx" ON "sightings" USING GIST ("public_geo");

-- CreateIndex
CREATE INDEX "sighting_contacts_email_digest_idx" ON "sighting_contacts"("email_digest");

-- CreateIndex
CREATE INDEX "sighting_contacts_key_version_idx" ON "sighting_contacts"("key_version");

-- CreateIndex
CREATE INDEX "magic_links_sighting_id_idx" ON "magic_links"("sighting_id");

-- CreateIndex
CREATE INDEX "matches_lost_report_id_status_idx" ON "matches"("lost_report_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "matches_sighting_id_lost_report_id_key" ON "matches"("sighting_id", "lost_report_id");

-- CreateIndex
CREATE INDEX "match_decisions_match_id_decided_at_idx" ON "match_decisions"("match_id", "decided_at");

-- CreateIndex
CREATE INDEX "contact_reveals_revealed_by_user_id_quota_day_idx" ON "contact_reveals"("revealed_by_user_id", "quota_day");

-- CreateIndex
CREATE INDEX "contact_reveals_match_id_idx" ON "contact_reveals"("match_id");

-- CreateIndex
CREATE INDEX "contact_reveals_sighting_id_idx" ON "contact_reveals"("sighting_id");

-- CreateIndex
CREATE INDEX "contact_reveals_revealed_at_idx" ON "contact_reveals"("revealed_at");

-- CreateIndex
CREATE INDEX "shelters_status_idx" ON "shelters"("status");

-- CreateIndex
CREATE INDEX "shelters_geo_idx" ON "shelters" USING GIST ("geo");

-- CreateIndex
CREATE INDEX "shelter_members_shelter_id_status_idx" ON "shelter_members"("shelter_id", "status");

-- CreateIndex
CREATE INDEX "shelter_members_user_id_status_idx" ON "shelter_members"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "verification_requests_shelter_id_key" ON "verification_requests"("shelter_id");

-- CreateIndex
CREATE INDEX "verification_requests_status_created_at_idx" ON "verification_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "verification_requests_requester_user_id_idx" ON "verification_requests"("requester_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_code_hash_key" ON "transfers"("code_hash");

-- CreateIndex
CREATE INDEX "transfers_sighting_id_status_idx" ON "transfers"("sighting_id", "status");

-- CreateIndex
CREATE INDEX "transfers_animal_id_status_idx" ON "transfers"("animal_id", "status");

-- CreateIndex
CREATE INDEX "transfers_to_shelter_id_status_idx" ON "transfers"("to_shelter_id", "status");

-- CreateIndex
CREATE INDEX "transfers_status_created_at_idx" ON "transfers"("status", "created_at");

-- CreateIndex
CREATE INDEX "adoption_interests_animal_id_created_at_idx" ON "adoption_interests"("animal_id", "created_at");

-- CreateIndex
CREATE INDEX "adoption_interests_created_at_idx" ON "adoption_interests"("created_at");

-- CreateIndex
CREATE INDEX "alert_zones_geo_idx" ON "alert_zones" USING GIST ("geo");

-- CreateIndex
CREATE UNIQUE INDEX "alert_zones_user_id_slot_key" ON "alert_zones"("user_id", "slot");

-- CreateIndex
CREATE INDEX "notifications_status_not_before_idx" ON "notifications"("status", "not_before");

-- CreateIndex
CREATE INDEX "notifications_recipient_user_id_created_at_idx" ON "notifications"("recipient_user_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_group_key_status_idx" ON "notifications"("group_key", "status");

-- CreateIndex
CREATE INDEX "notifications_fallback_due_at_idx" ON "notifications"("fallback_due_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupe_key_channel_key" ON "notifications"("dedupe_key", "channel");

-- CreateIndex
CREATE INDEX "complaints_status_priority_created_at_idx" ON "complaints"("status", "priority", "created_at");

-- CreateIndex
CREATE INDEX "complaints_lost_report_id_idx" ON "complaints"("lost_report_id");

-- CreateIndex
CREATE INDEX "complaints_sighting_id_idx" ON "complaints"("sighting_id");

-- CreateIndex
CREATE UNIQUE INDEX "short_codes_animal_id_key" ON "short_codes"("animal_id");

-- CreateIndex
CREATE UNIQUE INDEX "short_codes_lost_report_id_key" ON "short_codes"("lost_report_id");

-- CreateIndex
CREATE INDEX "photos_storage_key_idx" ON "photos"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "photos_animal_id_position_key" ON "photos"("animal_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "photos_lost_report_id_position_key" ON "photos"("lost_report_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "photos_sighting_id_position_key" ON "photos"("sighting_id", "position");

-- CreateIndex
CREATE INDEX "anonymous_posting_suspensions_status_idx" ON "anonymous_posting_suspensions"("status");

-- CreateIndex
CREATE INDEX "admin_audit_logs_created_at_idx" ON "admin_audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "admin_audit_logs_target_type_target_id_idx" ON "admin_audit_logs"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

-- CreateIndex
CREATE INDEX "rate_limit_hits_bucket_subject_hash_created_at_idx" ON "rate_limit_hits"("bucket", "subject_hash", "created_at");

-- CreateIndex
CREATE INDEX "rate_limit_hits_created_at_idx" ON "rate_limit_hits"("created_at");

-- CreateIndex
CREATE INDEX "product_events_name_created_at_idx" ON "product_events"("name", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "signup_waitlist_entries_email_digest_key" ON "signup_waitlist_entries"("email_digest");

-- AddForeignKey
ALTER TABLE "device_sessions" ADD CONSTRAINT "device_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_second_factors" ADD CONSTRAINT "admin_second_factors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animals" ADD CONSTRAINT "animals_shelter_id_fkey" FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_owners" ADD CONSTRAINT "animal_owners_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_owners" ADD CONSTRAINT "animal_owners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_reports" ADD CONSTRAINT "lost_reports_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_reports" ADD CONSTRAINT "lost_reports_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lost_reports" ADD CONSTRAINT "lost_reports_resolving_match_id_fkey" FOREIGN KEY ("resolving_match_id") REFERENCES "matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_shelter_id_fkey" FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sighting_contacts" ADD CONSTRAINT "sighting_contacts_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_lost_report_id_fkey" FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_decisions" ADD CONSTRAINT "match_decisions_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_decisions" ADD CONSTRAINT "match_decisions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_score_logs" ADD CONSTRAINT "match_score_logs_lost_report_id_fkey" FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_score_logs" ADD CONSTRAINT "match_score_logs_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_lost_report_id_fkey" FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_revealed_by_user_id_fkey" FOREIGN KEY ("revealed_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shelter_members" ADD CONSTRAINT "shelter_members_shelter_id_fkey" FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shelter_members" ADD CONSTRAINT "shelter_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shelter_members" ADD CONSTRAINT "shelter_members_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_requester_user_id_fkey" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_shelter_id_fkey" FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_shelter_id_fkey" FOREIGN KEY ("from_shelter_id") REFERENCES "shelters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_shelter_id_fkey" FOREIGN KEY ("to_shelter_id") REFERENCES "shelters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adoption_interests" ADD CONSTRAINT "adoption_interests_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adoption_interests" ADD CONSTRAINT "adoption_interests_shelter_id_fkey" FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adoption_interests" ADD CONSTRAINT "adoption_interests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_zones" ADD CONSTRAINT "alert_zones_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_shelter_id_fkey" FOREIGN KEY ("recipient_shelter_id") REFERENCES "shelters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_sighting_id_fkey" FOREIGN KEY ("recipient_sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_lost_report_id_fkey" FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_account_user_id_fkey" FOREIGN KEY ("account_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "short_codes" ADD CONSTRAINT "short_codes_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "short_codes" ADD CONSTRAINT "short_codes_lost_report_id_fkey" FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_lost_report_id_fkey" FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_sighting_id_fkey" FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_reports" ADD CONSTRAINT "saved_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_reports" ADD CONSTRAINT "saved_reports_lost_report_id_fkey" FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anonymous_posting_suspensions" ADD CONSTRAINT "anonymous_posting_suspensions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

