-- "It is mine" about a sighting whose author cannot be told is the owner's own
-- bookkeeping: the sighting stays as it was and other reports may still take it.

BEGIN;

ALTER TABLE "matches" ADD COLUMN "holds_sighting" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE matches ADD CONSTRAINT ck_matches_holds_sighting
  CHECK (holds_sighting OR status IN ('ACCEPTED', 'CLOSED'));

DROP INDEX uq_matches_one_accepted_per_sighting;
CREATE UNIQUE INDEX uq_matches_one_accepted_per_sighting ON matches (sighting_id)
  WHERE status = 'ACCEPTED' AND holds_sighting;

CREATE OR REPLACE FUNCTION guard_match() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  s sightings%ROWTYPE;
  r lost_reports%ROWTYPE;
  changes_status boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'CLOSED' AND NEW.status <> 'CLOSED' THEN
      PERFORM reject('trg_matches_closed_is_final', 'a closed match cannot be decided');
    END IF;
    IF NEW.sighting_id <> OLD.sighting_id OR NEW.lost_report_id <> OLD.lost_report_id THEN
      PERFORM reject('trg_matches_pair_immutable', 'a match cannot be repointed');
    END IF;
    changes_status := NEW.status <> OLD.status;
  ELSE
    changes_status := true;
  END IF;

  -- Row locks serialise concurrent decisions about the same sighting.
  SELECT * INTO s FROM sightings WHERE id = NEW.sighting_id FOR UPDATE;
  SELECT * INTO r FROM lost_reports WHERE id = NEW.lost_report_id;

  IF TG_OP = 'INSERT' THEN
    IF s.species <> r.species THEN
      PERFORM reject('trg_matches_same_species', 'species differ');
    END IF;
    IF s.author_user_id = r.owner_user_id THEN
      PERFORM reject('trg_matches_not_own', 'own sighting with own report');
    END IF;
  END IF;

  IF changes_status AND NEW.status = 'ACCEPTED' THEN
    IF r.status <> 'OPEN' THEN
      PERFORM reject('trg_matches_accept_open_report', 'report is not open');
    END IF;
    IF s.status NOT IN ('ACTIVE', 'CONFIRMED') THEN
      PERFORM reject('trg_matches_accept_live_sighting', 'sighting cannot be accepted');
    END IF;
  END IF;

  IF changes_status AND NEW.status IN ('PENDING', 'REJECTED', 'UNSURE') AND EXISTS (
    SELECT 1 FROM matches m
    WHERE m.sighting_id = NEW.sighting_id AND m.status = 'ACCEPTED' AND m.holds_sighting
      AND m.id <> NEW.id) THEN
    PERFORM reject('trg_matches_blocked_while_accepted', 'another report already accepted this sighting');
  END IF;
  RETURN NEW;
END $$;

COMMIT;
