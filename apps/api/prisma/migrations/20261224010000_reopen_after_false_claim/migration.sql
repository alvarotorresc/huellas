-- A sighting a shelter closed after accepting a claim that turns out to be false can
-- be opened again for that shelter.

BEGIN;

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
               AND OLD.close_cause = 'REPORT_CLOSED')
      -- The administration takes it back from the shelter that had closed it.
      AND NOT (OLD.status = 'CLOSED' AND NEW.status = 'ACTIVE'
               AND OLD.shelter_id IS NOT NULL AND NEW.shelter_id IS NULL)
      -- Or gives back to it what it closed after a yes, while that yes stands.
      AND NOT (OLD.status = 'CLOSED' AND NEW.status = 'ACTIVE'
               AND OLD.close_cause = 'AUTHOR' AND OLD.shelter_id IS NOT NULL
               AND EXISTS (
                 SELECT 1 FROM matches m JOIN shelter_claims c ON c.match_id = m.id
                 WHERE m.sighting_id = NEW.id AND c.status = 'ACCEPTED')) THEN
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
