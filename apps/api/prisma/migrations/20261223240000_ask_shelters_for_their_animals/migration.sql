-- "It is mine" about an animal a shelter holds is a request that the shelter
-- answers. Nothing about the sighting nor the profile changes until it says yes,
-- and a yes can be taken back.

BEGIN;

ALTER TYPE "NotificationKey" RENAME VALUE 'SHELTER_SIGHTING_CONFIRMED' TO 'SHELTER_CLAIM_REQUESTED';
ALTER TYPE "NotificationKey" ADD VALUE 'SHELTER_CLAIM_ANSWERED';

CREATE TYPE "ShelterClaimStatus" AS ENUM ('REQUESTED', 'ACCEPTED', 'REJECTED');

CREATE TABLE "shelter_claims" (
    "match_id" UUID NOT NULL,
    "status" "ShelterClaimStatus" NOT NULL DEFAULT 'REQUESTED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by_user_id" UUID,
    "restore_animal_id" UUID,
    "restore_animal_status" "AnimalStatus",

    CONSTRAINT "shelter_claims_pkey" PRIMARY KEY ("match_id")
);
ALTER TABLE "shelter_claims" ADD CONSTRAINT "shelter_claims_match_id_fkey"
  FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shelter_claims" ADD CONSTRAINT "shelter_claims_resolved_by_user_id_fkey"
  FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "shelter_claims" ADD CONSTRAINT "shelter_claims_restore_animal_id_fkey"
  FOREIGN KEY ("restore_animal_id") REFERENCES "animals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE shelter_claims
  ADD CONSTRAINT ck_shelter_claims_answered CHECK ((status = 'REQUESTED') = (resolved_at IS NULL));

-- A profile closed because its owner appeared opens again only if that is undone,
-- and only to what the shelter could have had it as.
CREATE OR REPLACE FUNCTION guard_anonymized_animal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.anonymized_at IS NOT NULL THEN
    PERFORM reject('trg_animals_anonymized_inert', 'anonymised animal cannot change');
  END IF;
  IF OLD.status = 'RECLAIMED' AND NEW.status <> 'RECLAIMED' AND NOT (
    NEW.status IN ('AT_SHELTER', 'ADOPTION_AVAILABLE', 'ADOPTION_RESERVED')
    AND NEW.shelter_id IS NOT DISTINCT FROM OLD.shelter_id) THEN
    PERFORM reject('trg_animals_reclaimed_is_final', 'reclaimed only goes back to its shelter');
  END IF;
  RETURN NEW;
END $$;

-- What a shelter holds is confirmed by that shelter and nobody else. Deferred, so
-- that the match and the answer can be written in either order.
CREATE FUNCTION check_shelter_confirms() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target uuid := CASE TG_TABLE_NAME
    WHEN 'matches' THEN (to_jsonb(NEW) ->> 'sighting_id')::uuid ELSE NEW.id END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM matches m JOIN sightings s ON s.id = m.sighting_id
    WHERE m.sighting_id = target AND s.shelter_id IS NOT NULL
      AND m.status = 'ACCEPTED' AND m.holds_sighting
      AND NOT EXISTS (
        SELECT 1 FROM shelter_claims c WHERE c.match_id = m.id AND c.status = 'ACCEPTED')
  ) THEN
    PERFORM reject('trg_matches_confirmed_by_shelter', 'only the shelter that holds it confirms');
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_shelter_confirms_match AFTER INSERT OR UPDATE ON matches
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_shelter_confirms();
CREATE CONSTRAINT TRIGGER trg_shelter_confirms_sighting AFTER UPDATE OF shelter_id ON sightings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_shelter_confirms();

COMMIT;
