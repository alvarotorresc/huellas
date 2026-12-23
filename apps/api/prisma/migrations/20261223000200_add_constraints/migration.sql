-- What Prisma cannot express and the database must guarantee: geography columns,
-- check constraints, partial unique indexes and triggers.
-- Every trigger raises SQLSTATE 23514 with a CONSTRAINT name, so the API can tell
-- which rule was broken by name alone.

BEGIN;

-- ================================================================ PostGIS columns
-- Prisma writes lat/lng; triggers keep the geography columns in step. The columns and
-- their GiST indexes come from schema.prisma. Generated columns are not used on purpose:
-- Prisma reads them as defaults and its next migration tries to drop them, which fails.

CREATE FUNCTION to_point(lng double precision, lat double precision) RETURNS geography
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
$$;

CREATE FUNCTION sync_exact_and_public_geo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.exact_geo := to_point(NEW.exact_lng, NEW.exact_lat);
  NEW.public_geo := to_point(NEW.public_lng, NEW.public_lat);
  RETURN NEW;
END $$;

CREATE FUNCTION sync_geo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.geo := to_point(NEW.lng, NEW.lat);
  RETURN NEW;
END $$;

CREATE TRIGGER trg_reports_geo BEFORE INSERT OR UPDATE ON lost_reports
  FOR EACH ROW EXECUTE FUNCTION sync_exact_and_public_geo();
CREATE TRIGGER trg_sightings_geo BEFORE INSERT OR UPDATE ON sightings
  FOR EACH ROW EXECUTE FUNCTION sync_exact_and_public_geo();
CREATE TRIGGER trg_shelters_geo BEFORE INSERT OR UPDATE ON shelters
  FOR EACH ROW EXECUTE FUNCTION sync_geo();
CREATE TRIGGER trg_zones_geo BEFORE INSERT OR UPDATE ON alert_zones
  FOR EACH ROW EXECUTE FUNCTION sync_geo();
CREATE TRIGGER trg_suspensions_geo BEFORE INSERT OR UPDATE ON anonymous_posting_suspensions
  FOR EACH ROW EXECUTE FUNCTION sync_geo();

-- ================================================================ lists are never null

ALTER TABLE animals ALTER COLUMN colors SET NOT NULL, ALTER COLUMN marks SET NOT NULL;
ALTER TABLE lost_reports ALTER COLUMN colors SET NOT NULL, ALTER COLUMN marks SET NOT NULL;
ALTER TABLE sightings ALTER COLUMN colors SET NOT NULL, ALTER COLUMN marks SET NOT NULL;
ALTER TABLE shelters ALTER COLUMN interest_emails SET NOT NULL;
ALTER TABLE verification_requests ALTER COLUMN social_links SET NOT NULL;
ALTER TABLE admin_second_factors ALTER COLUMN recovery_code_hashes SET NOT NULL;

-- ================================================================ check constraints

ALTER TABLE users
  ADD CONSTRAINT ck_users_email_lowercase CHECK (email = lower(email)),
  ADD CONSTRAINT ck_users_deleted_is_blank CHECK (
    status <> 'DELETED'
    OR (email IS NULL AND google_subject IS NULL AND deleted_at IS NOT NULL AND NOT is_admin)),
  ADD CONSTRAINT ck_users_quiet_hours CHECK (
    (quiet_hours_start_minute IS NULL AND quiet_hours_end_minute IS NULL)
    OR (quiet_hours_start_minute IS NOT NULL AND quiet_hours_end_minute IS NOT NULL
        AND quiet_hours_start_minute BETWEEN 0 AND 1439
        AND quiet_hours_end_minute BETWEEN 0 AND 1439
        AND quiet_hours_start_minute <> quiet_hours_end_minute)),
  ADD CONSTRAINT ck_users_zone_alert_cap CHECK (zone_alert_daily_cap BETWEEN 3 AND 10);

ALTER TABLE animals
  ADD CONSTRAINT ck_animals_max_colors CHECK (cardinality(colors) <= 3),
  ADD CONSTRAINT ck_animals_collar_color CHECK (collar_color IS NULL OR collar IS NOT DISTINCT FROM 'YES'),
  ADD CONSTRAINT ck_animals_chip_format CHECK (chip_number ~ '^[0-9A-Z]{9,15}$'),
  ADD CONSTRAINT ck_animals_shelter_state CHECK (
    (status NOT IN ('AT_SHELTER', 'ADOPTION_AVAILABLE', 'ADOPTION_RESERVED', 'ADOPTED', 'RECLAIMED')
      OR shelter_id IS NOT NULL)
    AND (status NOT IN ('LOST', 'UNRESOLVED') OR shelter_id IS NULL)),
  ADD CONSTRAINT ck_animals_anonymized CHECK (
    anonymized_at IS NULL
    OR (name IS NULL AND chip_number IS NULL AND marks_note IS NULL AND shelter_id IS NULL));

ALTER TABLE lost_reports
  ADD CONSTRAINT ck_reports_max_colors CHECK (cardinality(colors) <= 3),
  ADD CONSTRAINT ck_reports_collar_color CHECK (collar_color IS NULL OR collar IS NOT DISTINCT FROM 'YES'),
  ADD CONSTRAINT ck_reports_chip_format CHECK (chip_number ~ '^[0-9A-Z]{9,15}$'),
  ADD CONSTRAINT ck_reports_published_complete CHECK (
    status = 'DRAFT' OR (published_at IS NOT NULL AND lost_at IS NOT NULL)),
  ADD CONSTRAINT ck_reports_location_present CHECK (
    status = 'DRAFT' OR anonymized_at IS NOT NULL OR (exact_lat IS NOT NULL AND public_lat IS NOT NULL)),
  ADD CONSTRAINT ck_reports_location_pairs CHECK (
    (exact_lat IS NULL) = (exact_lng IS NULL)
    AND (public_lat IS NULL) = (public_lng IS NULL)
    AND (exact_lat IS NULL OR public_lat IS NOT NULL)),
  ADD CONSTRAINT ck_reports_location_range CHECK (
    exact_lat BETWEEN -90 AND 90 AND exact_lng BETWEEN -180 AND 180
    AND public_lat BETWEEN -90 AND 90 AND public_lng BETWEEN -180 AND 180),
  ADD CONSTRAINT ck_reports_public_zone_contains_point CHECK (
    exact_lat IS NULL OR ST_DWithin(exact_geo, public_geo, 500)),
  ADD CONSTRAINT ck_reports_lost_before_published CHECK (lost_at <= published_at + interval '5 minutes'),
  ADD CONSTRAINT ck_reports_close_fields CHECK (
    CASE WHEN status = 'CLOSED' THEN closed_at IS NOT NULL AND close_reason IS NOT NULL
         ELSE closed_at IS NULL AND close_reason IS NULL END),
  ADD CONSTRAINT ck_reports_live_has_owner CHECK (status NOT IN ('DRAFT', 'OPEN') OR owner_user_id IS NOT NULL),
  ADD CONSTRAINT ck_reports_phone_key CHECK ((owner_phone_ciphertext IS NULL) = (owner_phone_key_version IS NULL)),
  ADD CONSTRAINT ck_reports_reminders CHECK (reminder_count BETWEEN 0 AND 2),
  ADD CONSTRAINT ck_reports_anonymized CHECK (
    anonymized_at IS NULL
    OR (owner_user_id IS NULL AND name IS NULL AND chip_number IS NULL AND marks_note IS NULL
        AND owner_phone_ciphertext IS NULL AND exact_lat IS NULL));

ALTER TABLE sightings
  ADD CONSTRAINT ck_sightings_max_colors CHECK (cardinality(colors) <= 3),
  ADD CONSTRAINT ck_sightings_collar_color CHECK (collar_color IS NULL OR collar IS NOT DISTINCT FROM 'YES'),
  ADD CONSTRAINT ck_sightings_chip_format CHECK (chip_number ~ '^[0-9A-Z]{9,15}$'),
  ADD CONSTRAINT ck_sightings_current_location CHECK (in_custody = (current_location IS NOT NULL)),
  ADD CONSTRAINT ck_sightings_shelter_custody CHECK (
    shelter_id IS NULL OR (in_custody AND current_location IS NOT DISTINCT FROM 'SHELTER')),
  ADD CONSTRAINT ck_sightings_location_present CHECK (
    anonymized_at IS NOT NULL OR (exact_lat IS NOT NULL AND public_lat IS NOT NULL)),
  ADD CONSTRAINT ck_sightings_location_pairs CHECK (
    (exact_lat IS NULL) = (exact_lng IS NULL)
    AND (public_lat IS NULL) = (public_lng IS NULL)
    AND (exact_lat IS NULL OR public_lat IS NOT NULL)),
  ADD CONSTRAINT ck_sightings_location_range CHECK (
    exact_lat BETWEEN -90 AND 90 AND exact_lng BETWEEN -180 AND 180
    AND public_lat BETWEEN -90 AND 90 AND public_lng BETWEEN -180 AND 180),
  ADD CONSTRAINT ck_sightings_public_zone_contains_point CHECK (
    exact_lat IS NULL OR ST_DWithin(exact_geo, public_geo, 500)),
  ADD CONSTRAINT ck_sightings_occurred_before_published CHECK (occurred_at <= published_at + interval '5 minutes'),
  ADD CONSTRAINT ck_sightings_withdrawn CHECK (
    (status = 'WITHDRAWN') = (status_before_withdrawal IS NOT NULL)
    AND (status_before_withdrawal IS NULL OR status_before_withdrawal IN ('ACTIVE', 'CONFIRMED'))),
  ADD CONSTRAINT ck_sightings_close_fields CHECK (
    CASE WHEN status = 'CLOSED' THEN closed_at IS NOT NULL AND close_cause IS NOT NULL
         ELSE closed_at IS NULL AND close_cause IS NULL END),
  ADD CONSTRAINT ck_sightings_no_marks_seen CHECK (NOT (no_marks_seen AND cardinality(marks) > 0)),
  ADD CONSTRAINT ck_sightings_anonymized CHECK (
    anonymized_at IS NULL
    OR (author_user_id IS NULL AND comment IS NULL AND marks_note IS NULL AND exact_lat IS NULL));

ALTER TABLE sighting_contacts
  ADD CONSTRAINT ck_contacts_phone_or_email CHECK (phone_ciphertext IS NOT NULL OR email_ciphertext IS NOT NULL),
  ADD CONSTRAINT ck_contacts_email_digest CHECK ((email_ciphertext IS NULL) = (email_digest IS NULL));

ALTER TABLE matches
  ADD CONSTRAINT ck_matches_score CHECK (score BETWEEN 0 AND 100),
  ADD CONSTRAINT ck_matches_points CHECK (points_in_play BETWEEN 0 AND 100),
  ADD CONSTRAINT ck_matches_blocked CHECK (
    (status = 'BLOCKED') = (status_before_block IS NOT NULL)
    AND (status_before_block IS NULL OR status_before_block IN ('PENDING', 'REJECTED', 'UNSURE')));

ALTER TABLE contact_reveals
  ADD CONSTRAINT ck_reveals_admin_reason CHECK (viewer <> 'ADMIN' OR length(trim(coalesce(reason, ''))) > 0),
  ADD CONSTRAINT ck_reveals_admin_no_quota CHECK (viewer <> 'ADMIN' OR NOT counts_toward_quota),
  ADD CONSTRAINT ck_reveals_quota_fields CHECK (
    counts_toward_quota = (quota_day IS NOT NULL) AND counts_toward_quota = (quota_slot IS NOT NULL)),
  ADD CONSTRAINT ck_reveals_daily_limit CHECK (quota_slot BETWEEN 1 AND 5);

ALTER TABLE shelters
  ADD CONSTRAINT ck_shelters_location_range CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180);

ALTER TABLE shelter_members
  ADD CONSTRAINT ck_members_invited_has_email CHECK (status <> 'INVITED' OR invited_email IS NOT NULL),
  ADD CONSTRAINT ck_members_active_has_user CHECK (status <> 'ACTIVE' OR user_id IS NOT NULL),
  ADD CONSTRAINT ck_members_removed_at CHECK ((status = 'REMOVED') = (removed_at IS NOT NULL));

ALTER TABLE verification_requests
  ADD CONSTRAINT ck_verifications_rejection_reason CHECK (status <> 'REJECTED' OR rejection_reason IS NOT NULL),
  ADD CONSTRAINT ck_verifications_approved_has_shelter CHECK (
    status NOT IN ('APPROVED', 'REVOKED') OR shelter_id IS NOT NULL);

ALTER TABLE transfers
  ADD CONSTRAINT ck_transfers_shape CHECK (
    CASE kind
      WHEN 'SIGHTING' THEN sighting_id IS NOT NULL AND animal_id IS NULL AND to_shelter_id IS NOT NULL
                           AND to_user_id IS NULL AND from_shelter_id IS NULL
      ELSE animal_id IS NOT NULL AND sighting_id IS NULL AND from_shelter_id IS NOT NULL
           AND to_shelter_id IS NULL AND (status <> 'ACCEPTED' OR to_user_id IS NOT NULL)
    END),
  ADD CONSTRAINT ck_transfers_expiry_only_sighting CHECK (status <> 'EXPIRED' OR kind = 'SIGHTING'),
  ADD CONSTRAINT ck_transfers_resolved_at CHECK ((status = 'REQUESTED') = (resolved_at IS NULL)),
  ADD CONSTRAINT ck_transfers_single_use_code CHECK (
    CASE WHEN kind = 'ANIMAL' AND status = 'REQUESTED' THEN code_hash IS NOT NULL
         ELSE code_hash IS NULL END),
  ADD CONSTRAINT ck_transfers_shelter_opened CHECK (
    handed_over_by_note IS NULL OR (kind = 'SIGHTING' AND from_user_id IS NULL));

ALTER TABLE alert_zones
  ADD CONSTRAINT ck_zones_max_three CHECK (slot BETWEEN 1 AND 3),
  ADD CONSTRAINT ck_zones_radius CHECK (radius_meters BETWEEN 500 AND 10000),
  ADD CONSTRAINT ck_zones_location_range CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180);

ALTER TABLE notifications
  ADD CONSTRAINT ck_notifications_critical CHECK (critical = (key IN ('SIGHTING_LINKED', 'STRONG_MATCH'))),
  ADD CONSTRAINT ck_notifications_one_recipient CHECK (
    num_nonnulls(recipient_user_id, recipient_shelter_id, recipient_sighting_id) <= 1);

ALTER TABLE complaints
  ADD CONSTRAINT ck_complaints_one_target CHECK (num_nonnulls(lost_report_id, sighting_id, account_user_id) = 1),
  ADD CONSTRAINT ck_complaints_system CHECK (
    CASE WHEN origin = 'SYSTEM'
      THEN account_user_id IS NOT NULL AND reporter_user_id IS NULL AND system_day IS NOT NULL
           AND reason = 'DAILY_LIMIT_EXCEEDED'
      ELSE system_day IS NULL AND reason <> 'DAILY_LIMIT_EXCEEDED' END),
  ADD CONSTRAINT ck_complaints_resolved_at CHECK (
    (status IN ('RESOLVED_REMOVED', 'RESOLVED_DISMISSED')) = (resolved_at IS NOT NULL));

ALTER TABLE short_codes
  ADD CONSTRAINT ck_short_codes_alphabet CHECK (code ~ '^[2-9A-HJKMNP-Z]{5,6}$');

ALTER TABLE photos
  ADD CONSTRAINT ck_photos_one_owner CHECK (num_nonnulls(animal_id, lost_report_id, sighting_id) = 1),
  ADD CONSTRAINT ck_photos_position CHECK (
    position BETWEEN 1 AND CASE WHEN sighting_id IS NOT NULL THEN 1 ELSE 3 END),
  ADD CONSTRAINT ck_photos_focal_point CHECK (focal_x BETWEEN 0 AND 1 AND focal_y BETWEEN 0 AND 1),
  ADD CONSTRAINT ck_photos_sensitive_only_sighting CHECK (NOT sensitive OR sighting_id IS NOT NULL);

ALTER TABLE anonymous_posting_suspensions
  ADD CONSTRAINT ck_suspensions_scope CHECK (
    CASE WHEN scope = 'GLOBAL' THEN num_nonnulls(lat, lng, radius_meters) = 0
         ELSE num_nonnulls(lat, lng, radius_meters) = 3 AND radius_meters > 0 END),
  ADD CONSTRAINT ck_suspensions_period CHECK (ends_at > starts_at),
  ADD CONSTRAINT ck_suspensions_lifted_at CHECK ((status = 'LIFTED') = (lifted_at IS NOT NULL));

ALTER TABLE admin_audit_logs
  ADD CONSTRAINT ck_audit_contact_read_reason CHECK (
    action <> 'CONTACT_READ' OR length(trim(coalesce(reason, ''))) > 0);

-- ================================================================ partial unique indexes

CREATE UNIQUE INDEX uq_users_single_admin ON users (is_admin) WHERE is_admin;
CREATE UNIQUE INDEX uq_reports_one_open_per_animal ON lost_reports (animal_id) WHERE status = 'OPEN';
CREATE UNIQUE INDEX uq_matches_one_accepted_per_sighting ON matches (sighting_id) WHERE status = 'ACCEPTED';
CREATE UNIQUE INDEX uq_magic_links_one_live ON magic_links (sighting_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX uq_reveals_quota_slot ON contact_reveals (revealed_by_user_id, quota_day, quota_slot)
  WHERE counts_toward_quota;
CREATE UNIQUE INDEX uq_reveals_first_per_match ON contact_reveals (match_id) WHERE counts_toward_quota;
CREATE UNIQUE INDEX uq_verifications_one_pending ON verification_requests (requester_user_id)
  WHERE status = 'REQUESTED';
CREATE UNIQUE INDEX uq_members_one_current ON shelter_members (shelter_id, user_id)
  WHERE status <> 'REMOVED' AND user_id IS NOT NULL;
CREATE UNIQUE INDEX uq_members_one_invite ON shelter_members (shelter_id, lower(invited_email))
  WHERE status = 'INVITED';
CREATE UNIQUE INDEX uq_transfers_one_pending_sighting ON transfers (sighting_id)
  WHERE status = 'REQUESTED' AND kind = 'SIGHTING';
CREATE UNIQUE INDEX uq_transfers_one_pending_animal ON transfers (animal_id)
  WHERE status = 'REQUESTED' AND kind = 'ANIMAL';
CREATE UNIQUE INDEX uq_complaints_system_per_day ON complaints (account_user_id, system_day)
  WHERE origin = 'SYSTEM';

-- ================================================================ triggers

CREATE FUNCTION reject(constraint_name text, detail text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '%: %', constraint_name, detail
    USING ERRCODE = '23514', CONSTRAINT = constraint_name;
END $$;

-- Lost report: allowed transitions; a closed report never comes back.
CREATE FUNCTION guard_report_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status::text, NEW.status::text) NOT IN (
    ('DRAFT', 'OPEN'), ('OPEN', 'CLOSED'), ('OPEN', 'ARCHIVED'), ('OPEN', 'WITHDRAWN'),
    ('ARCHIVED', 'OPEN'), ('WITHDRAWN', 'OPEN')) THEN
    PERFORM reject('trg_reports_transition', OLD.status || ' -> ' || NEW.status);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_reports_update BEFORE UPDATE ON lost_reports
  FOR EACH ROW EXECUTE FUNCTION guard_report_update();

-- The published zone only moves when the exact point moves.
CREATE FUNCTION guard_public_point() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.exact_lat IS NOT DISTINCT FROM OLD.exact_lat AND NEW.exact_lng IS NOT DISTINCT FROM OLD.exact_lng
     AND (NEW.public_lat IS DISTINCT FROM OLD.public_lat OR NEW.public_lng IS DISTINCT FROM OLD.public_lng) THEN
    PERFORM reject('trg_public_point_frozen', 'public point changed without the exact point');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_reports_public_point BEFORE UPDATE ON lost_reports
  FOR EACH ROW EXECUTE FUNCTION guard_public_point();
CREATE TRIGGER trg_sightings_public_point BEFORE UPDATE ON sightings
  FOR EACH ROW EXECUTE FUNCTION guard_public_point();

CREATE FUNCTION guard_resolving_match() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.resolving_match_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM matches WHERE id = NEW.resolving_match_id AND lost_report_id = NEW.id) THEN
    PERFORM reject('trg_reports_resolving_match', 'match belongs to another report');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_reports_resolving_match BEFORE INSERT OR UPDATE OF resolving_match_id ON lost_reports
  FOR EACH ROW EXECUTE FUNCTION guard_resolving_match();

-- A shelter acts as such only while verified and not frozen.
CREATE FUNCTION shelter_can_operate(target uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM shelters s JOIN verification_requests v ON v.shelter_id = s.id
    WHERE s.id = target AND s.status = 'ACTIVE' AND v.status = 'APPROVED')
$$;

CREATE FUNCTION guard_sighting() RETURNS trigger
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
      ('WITHDRAWN', 'ACTIVE'), ('WITHDRAWN', 'CONFIRMED')) THEN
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
CREATE TRIGGER trg_sightings_guard BEFORE INSERT OR UPDATE ON sightings
  FOR EACH ROW EXECUTE FUNCTION guard_sighting();

-- Whoever has the animal must be reachable. Deferred: sighting and contact are inserted together.
CREATE FUNCTION check_custody_contact() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
BEGIN
  IF TG_TABLE_NAME = 'sightings' THEN target := NEW.id; ELSE target := OLD.sighting_id; END IF;
  IF EXISTS (
    SELECT 1 FROM sightings s
    WHERE s.id = target AND s.in_custody AND s.shelter_id IS NULL AND s.anonymized_at IS NULL
      AND s.status IN ('ACTIVE', 'CONFIRMED')
      AND NOT EXISTS (SELECT 1 FROM sighting_contacts c WHERE c.sighting_id = s.id)) THEN
    PERFORM reject('trg_custody_requires_contact', 'sighting with the animal needs a contact');
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_custody_contact_on_sighting AFTER INSERT OR UPDATE ON sightings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_custody_contact();
CREATE CONSTRAINT TRIGGER trg_custody_contact_on_delete AFTER DELETE ON sighting_contacts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_custody_contact();

-- Matches. To accept: set this one first, then block the rest. To revert: the reverse order.
CREATE FUNCTION guard_match() RETURNS trigger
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
    WHERE m.sighting_id = NEW.sighting_id AND m.status = 'ACCEPTED' AND m.id <> NEW.id) THEN
    PERFORM reject('trg_matches_blocked_while_accepted', 'another report already accepted this sighting');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_matches_guard BEFORE INSERT OR UPDATE ON matches
  FOR EACH ROW EXECUTE FUNCTION guard_match();

-- Decision history is append-only; only the actor may be nulled.
CREATE FUNCTION guard_decision_history() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.actor_user_id IS NULL
     AND (to_jsonb(NEW) - 'actor_user_id') = (to_jsonb(OLD) - 'actor_user_id') THEN
    RETURN NEW;
  END IF;
  PERFORM reject('trg_decisions_append_only', 'decision history cannot be rewritten');
  RETURN NULL;
END $$;
CREATE TRIGGER trg_decisions_append_only BEFORE UPDATE ON match_decisions
  FOR EACH ROW EXECUTE FUNCTION guard_decision_history();

-- A contact is disclosed only to the owner of an accepted match, and every disclosure stays.
CREATE FUNCTION guard_reveal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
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
CREATE TRIGGER trg_reveals_guard BEFORE INSERT OR UPDATE ON contact_reveals
  FOR EACH ROW EXECUTE FUNCTION guard_reveal();

-- An anonymised animal is inert, and nobody can be attached to it again.
CREATE FUNCTION guard_anonymized_animal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.anonymized_at IS NOT NULL THEN
    PERFORM reject('trg_animals_anonymized_inert', 'anonymised animal cannot change');
  END IF;
  IF OLD.status = 'RECLAIMED' AND NEW.status <> 'RECLAIMED' THEN
    PERFORM reject('trg_animals_reclaimed_is_final', 'reclaimed is terminal');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_animals_guard BEFORE UPDATE ON animals
  FOR EACH ROW EXECUTE FUNCTION guard_anonymized_animal();

CREATE FUNCTION guard_animal_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM animals WHERE id = NEW.animal_id AND anonymized_at IS NOT NULL) THEN
    PERFORM reject('trg_owners_not_on_anonymized', 'anonymised animal has no owner');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_animal_owners_guard BEFORE INSERT OR UPDATE ON animal_owners
  FOR EACH ROW EXECUTE FUNCTION guard_animal_owner();

CREATE FUNCTION guard_verification() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> OLD.status AND (OLD.status::text, NEW.status::text) NOT IN (
    ('REQUESTED', 'APPROVED'), ('REQUESTED', 'REJECTED'),
    ('REJECTED', 'REQUESTED'), ('APPROVED', 'REVOKED')) THEN
    PERFORM reject('trg_verifications_transition', OLD.status || ' -> ' || NEW.status);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_verifications_guard BEFORE UPDATE ON verification_requests
  FOR EACH ROW EXECUTE FUNCTION guard_verification();

CREATE FUNCTION guard_transfer() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status <> OLD.status AND OLD.status <> 'REQUESTED' THEN
      PERFORM reject('trg_transfers_resolved_is_final', 'transfer already resolved');
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> 'REQUESTED' AND NOT (NEW.status = 'ACCEPTED' AND NEW.handed_over_by_note IS NOT NULL) THEN
    PERFORM reject('trg_transfers_start_requested', 'a transfer starts as requested');
  END IF;
  IF NEW.kind = 'SIGHTING' AND NEW.to_shelter_id IS NOT NULL
     AND NOT shelter_can_operate(NEW.to_shelter_id) THEN
    PERFORM reject('trg_shelter_not_verified', 'destination cannot receive');
  END IF;
  IF NEW.handed_over_by_note IS NOT NULL AND EXISTS (
    SELECT 1 FROM sightings s
    WHERE s.id = NEW.sighting_id
      AND (s.author_user_id IS NOT NULL
           OR EXISTS (SELECT 1 FROM sighting_contacts c
                      WHERE c.sighting_id = s.id AND c.email_ciphertext IS NOT NULL))) THEN
    PERFORM reject('trg_transfers_shelter_opened_only_unreachable', 'the finder can request it');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_transfers_guard BEFORE INSERT OR UPDATE ON transfers
  FOR EACH ROW EXECUTE FUNCTION guard_transfer();

CREATE FUNCTION guard_interest() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM animals a
    WHERE a.id = NEW.animal_id AND a.shelter_id = NEW.shelter_id
      AND a.status IN ('ADOPTION_AVAILABLE', 'ADOPTION_RESERVED')) THEN
    PERFORM reject('trg_interests_adoptable', 'animal is not open for adoption');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_interests_guard BEFORE INSERT ON adoption_interests
  FOR EACH ROW EXECUTE FUNCTION guard_interest();

-- Short codes are never reused: rows are never deleted nor repointed.
CREATE FUNCTION guard_short_code() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF num_nonnulls(NEW.animal_id, NEW.lost_report_id) <> 1 THEN
      PERFORM reject('trg_short_codes_needs_target', 'a new code points to one thing');
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.code <> OLD.code
       OR (NEW.animal_id IS NOT NULL AND NEW.animal_id IS DISTINCT FROM OLD.animal_id)
       OR (NEW.lost_report_id IS NOT NULL AND NEW.lost_report_id IS DISTINCT FROM OLD.lost_report_id) THEN
      PERFORM reject('trg_short_codes_never_reused', 'a code cannot be changed or repointed');
    END IF;
    RETURN NEW;
  END IF;
  PERFORM reject('trg_short_codes_never_reused', 'codes are never deleted');
  RETURN NULL;
END $$;
CREATE TRIGGER trg_short_codes_guard BEFORE INSERT OR UPDATE OR DELETE ON short_codes
  FOR EACH ROW EXECUTE FUNCTION guard_short_code();
CREATE TRIGGER trg_short_codes_truncate BEFORE TRUNCATE ON short_codes
  FOR EACH STATEMENT EXECUTE FUNCTION guard_short_code();

-- Administration log: no edits, and deletion only once the 24-month retention has passed.
-- The application must connect with a role that does not own the table.
CREATE FUNCTION guard_audit_log() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.created_at < now() - interval '24 months' THEN
      RETURN OLD;
    END IF;
  END IF;
  PERFORM reject('trg_audit_append_only', 'administration log cannot be changed');
  RETURN NULL;
END $$;
CREATE TRIGGER trg_audit_rows BEFORE UPDATE OR DELETE ON admin_audit_logs
  FOR EACH ROW EXECUTE FUNCTION guard_audit_log();
CREATE TRIGGER trg_audit_truncate BEFORE TRUNCATE ON admin_audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION guard_audit_log();

COMMIT;
