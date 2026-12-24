-- What says who a verified shelter is (its name, its kind and how it is reached)
-- changes only once an administrator has looked at it. The rows are also the
-- record of who asked for what, and what it was before.

BEGIN;

CREATE TABLE "shelter_changes" (
    "id" UUID NOT NULL,
    "shelter_id" UUID NOT NULL,
    "requested_by_user_id" UUID,
    "status" "VerificationStatus" NOT NULL DEFAULT 'REQUESTED',
    "name" TEXT NOT NULL,
    "kind" "ShelterKind" NOT NULL,
    "public_email" TEXT NOT NULL,
    "public_phone" TEXT,
    "previous_name" TEXT NOT NULL,
    "previous_kind" "ShelterKind" NOT NULL,
    "previous_public_email" TEXT NOT NULL,
    "previous_public_phone" TEXT,
    "rejection_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "shelter_changes_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "shelter_changes" ADD CONSTRAINT "shelter_changes_shelter_id_fkey"
  FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shelter_changes" ADD CONSTRAINT "shelter_changes_requested_by_user_id_fkey"
  FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "shelter_changes_shelter_id_idx" ON "shelter_changes"("shelter_id");
CREATE INDEX "shelter_changes_status_created_at_idx" ON "shelter_changes"("status", "created_at");
CREATE UNIQUE INDEX uq_shelter_changes_one_pending ON shelter_changes(shelter_id)
  WHERE status = 'REQUESTED';
ALTER TABLE shelter_changes
  ADD CONSTRAINT ck_shelter_changes_answered CHECK (
    status <> 'REVOKED' AND (status = 'REQUESTED') = (resolved_at IS NULL)),
  ADD CONSTRAINT ck_shelter_changes_reason CHECK (
    status <> 'REJECTED' OR rejection_reason IS NOT NULL);

COMMIT;
