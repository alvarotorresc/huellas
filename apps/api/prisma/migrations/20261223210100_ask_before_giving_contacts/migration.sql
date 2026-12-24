-- From the second contact in thirty days on, whoever saw the animal is asked first.
-- The record of who read each contact now outlives the account that read it.

BEGIN;

ALTER TABLE "contact_reveals" DROP CONSTRAINT "contact_reveals_revealed_by_user_id_fkey";
ALTER TABLE "contact_reveals"
  ADD COLUMN "phone_only" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "viewer_digest" TEXT,
  ALTER COLUMN "revealed_by_user_id" DROP NOT NULL;
ALTER TABLE "contact_reveals" ADD CONSTRAINT "contact_reveals_revealed_by_user_id_fkey"
  FOREIGN KEY ("revealed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "contact_reveals_viewer_digest_revealed_at_idx"
  ON "contact_reveals"("viewer_digest", "revealed_at");

CREATE TABLE "contact_requests" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "requested_by_user_id" UUID,
    "requester_digest" TEXT NOT NULL,
    "status" "ContactRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "answered_at" TIMESTAMPTZ(3),

    CONSTRAINT "contact_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "contact_requests_match_id_key" ON "contact_requests"("match_id");
CREATE INDEX "contact_requests_requested_by_user_id_created_at_idx"
  ON "contact_requests"("requested_by_user_id", "created_at");
CREATE INDEX "contact_requests_requester_digest_created_at_idx"
  ON "contact_requests"("requester_digest", "created_at");
CREATE INDEX "contact_requests_created_at_idx" ON "contact_requests"("created_at");
ALTER TABLE "contact_requests" ADD CONSTRAINT "contact_requests_match_id_fkey"
  FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "contact_requests" ADD CONSTRAINT "contact_requests_requested_by_user_id_fkey"
  FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "contact_requests"
  ADD CONSTRAINT ck_contact_requests_answered CHECK (
    (status IN ('PENDING', 'REVIEW')) = (answered_at IS NULL)),
  ADD CONSTRAINT ck_contact_requests_expires_later CHECK (expires_at > created_at);

-- Reveals made before this: whether the person had left an address is still known.
UPDATE contact_reveals AS stored SET phone_only = true
WHERE EXISTS (
  SELECT 1 FROM sighting_contacts c
  WHERE c.sighting_id = stored.sighting_id AND c.email_ciphertext IS NULL);

-- Every disclosure stays as written; only the name of its account can be taken off.
CREATE OR REPLACE FUNCTION guard_reveal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.revealed_by_user_id IS NULL
       AND (to_jsonb(NEW) - 'revealed_by_user_id') = (to_jsonb(OLD) - 'revealed_by_user_id') THEN
      RETURN NEW;
    END IF;
    PERFORM reject('trg_reveals_immutable', 'reveals cannot be edited');
  END IF;
  IF NEW.viewer = 'OWNER' THEN
    IF NOT EXISTS (
      SELECT 1 FROM matches m JOIN lost_reports r ON r.id = m.lost_report_id
      WHERE m.id = NEW.match_id AND m.status = 'ACCEPTED' AND m.sighting_id = NEW.sighting_id
        AND m.lost_report_id = NEW.lost_report_id AND r.owner_user_id = NEW.revealed_by_user_id) THEN
      PERFORM reject('trg_reveals_requires_accepted_match', 'no accepted match for this viewer');
    END IF;
    IF NOT NEW.counts_toward_quota AND NOT EXISTS (
      SELECT 1 FROM contact_reveals c WHERE c.match_id = NEW.match_id AND c.counts_toward_quota) THEN
      PERFORM reject('trg_reveals_first_takes_slot', 'the first reveal of a match uses the daily quota');
    END IF;
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE complaints DROP CONSTRAINT ck_complaints_system;
ALTER TABLE complaints ADD CONSTRAINT ck_complaints_system CHECK (
  CASE WHEN origin = 'SYSTEM'
    THEN account_user_id IS NOT NULL AND reporter_user_id IS NULL AND system_day IS NOT NULL
         AND reason IN ('DAILY_LIMIT_EXCEEDED', 'CONTACT_LIMIT_EXCEEDED')
    ELSE system_day IS NULL
         AND reason NOT IN ('DAILY_LIMIT_EXCEEDED', 'CONTACT_LIMIT_EXCEEDED') END);

-- A sighting that a report closed comes back when its author says it was not theirs.
CREATE OR REPLACE FUNCTION guard_sighting() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.shelter_id IS NOT NULL AND NOT shelter_can_operate(NEW.shelter_id) THEN
      PERFORM reject('trg_shelter_not_verified', 'shelter cannot publish');
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF (OLD.status::text, NEW.status::text) NOT IN (
      ('ACTIVE', 'CONFIRMED'), ('ACTIVE', 'ARCHIVED'), ('ACTIVE', 'CLOSED'), ('ACTIVE', 'WITHDRAWN'),
      ('CONFIRMED', 'ACTIVE'), ('CONFIRMED', 'CLOSED'), ('CONFIRMED', 'ARCHIVED'), ('CONFIRMED', 'WITHDRAWN'),
      ('ARCHIVED', 'ACTIVE'), ('ARCHIVED', 'CONFIRMED'),
      ('WITHDRAWN', 'ACTIVE'), ('WITHDRAWN', 'CONFIRMED'))
      AND NOT (OLD.status = 'CLOSED' AND NEW.status = 'ACTIVE'
               AND OLD.close_cause = 'REPORT_CLOSED') THEN
      PERFORM reject('trg_sightings_transition', OLD.status || ' -> ' || NEW.status);
    END IF;
    IF OLD.status = 'WITHDRAWN' AND NEW.status IS DISTINCT FROM OLD.status_before_withdrawal THEN
      PERFORM reject('trg_sightings_restore_previous', 'restore must return to the previous status');
    END IF;
  END IF;

  IF NEW.species <> OLD.species AND EXISTS (SELECT 1 FROM matches WHERE sighting_id = NEW.id) THEN
    PERFORM reject('trg_sightings_species_frozen', 'species cannot change once matched');
  END IF;
  IF NEW.shelter_id IS DISTINCT FROM OLD.shelter_id AND NEW.shelter_id IS NOT NULL
     AND NOT shelter_can_operate(NEW.shelter_id) THEN
    PERFORM reject('trg_shelter_not_verified', 'shelter cannot take the sighting');
  END IF;
  RETURN NEW;
END $$;

COMMIT;
