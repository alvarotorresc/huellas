-- Restoring a backup must not bring back what was erased after it was taken. Every
-- erasure is noted here, inside the transaction that makes it, by the database
-- itself: a deleted row, or a row that lost personal values. The notes are copied
-- out of the database with the backups, and replayed over a restored one.
--
-- A note holds keys, dates, flags and states. Never a value that was erased.

BEGIN;

CREATE TABLE erasure_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  seq bigserial NOT NULL,
  erased_at timestamptz(3) NOT NULL DEFAULT now(),
  table_name text NOT NULL,
  row_key jsonb NOT NULL,
  -- NULL for a deleted row. Otherwise the columns to set again, with their values.
  changes jsonb,
  CONSTRAINT erasure_log_pkey PRIMARY KEY (id)
);
CREATE UNIQUE INDEX erasure_log_seq_key ON erasure_log (seq);
CREATE INDEX erasure_log_erased_at_idx ON erasure_log (erased_at);

-- The API never reads or writes it: the triggers do, as the owner.
REVOKE ALL ON erasure_log FROM huellas_app;
REVOKE ALL ON SEQUENCE erasure_log_seq_seq FROM huellas_app;

-- ================================================================ noting

-- Arguments: the columns of the primary key.
CREATE FUNCTION log_erased_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  gone jsonb := to_jsonb(OLD);
BEGIN
  INSERT INTO erasure_log (table_name, row_key)
  SELECT TG_TABLE_NAME, jsonb_object_agg(key, gone -> key) FROM unnest(TG_ARGV) AS key;
  RETURN NULL;
END $$;

-- Arguments, each a comma separated list: the columns of the primary key, those
-- that hold personal values, and those whose setting means something was removed.
CREATE FUNCTION log_erased_values() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb := to_jsonb(NEW);
BEGIN
  IF NOT EXISTS (
       SELECT FROM unnest(string_to_array(TG_ARGV[1], ',')) AS name
       WHERE old_row ->> name IS NOT NULL AND new_row ->> name IS NULL)
     AND NOT EXISTS (
       SELECT FROM unnest(string_to_array(TG_ARGV[2], ',')) AS name
       WHERE old_row ->> name IS NULL AND new_row ->> name IS NOT NULL)
  THEN
    RETURN NULL;
  END IF;

  INSERT INTO erasure_log (table_name, row_key, changes)
  SELECT
    TG_TABLE_NAME,
    (SELECT jsonb_object_agg(key, old_row -> key)
     FROM unnest(string_to_array(TG_ARGV[0], ',')) AS key),
    -- What was emptied, and the states that the constraints tie to it.
    (SELECT jsonb_object_agg(a.attname, new_row -> a.attname::text)
     FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid
     WHERE a.attrelid = TG_RELID AND a.attnum > 0 AND NOT a.attisdropped
       AND t.typname <> 'geography'
       AND ((old_row ->> a.attname::text IS NOT NULL AND new_row ->> a.attname::text IS NULL)
            OR t.typtype = 'e' OR t.typname IN ('bool', 'date', 'timestamp', 'timestamptz')));
  RETURN NULL;
END $$;

-- ================================================================ replaying

CREATE FUNCTION apply_erasure(target text, row_key jsonb, changes jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  keys text;
  columns text;
  condition text;
  left_to_erase text;
BEGIN
  SELECT string_agg(format('%I', name), ', ' ORDER BY name)
  INTO keys FROM jsonb_object_keys(row_key) AS name;
  condition := format(
    '(%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1))', keys, keys, target);

  IF changes IS NULL THEN
    EXECUTE format('DELETE FROM public.%I WHERE %s', target, condition) USING row_key;
    RETURN;
  END IF;

  -- A row that already has each of these empty or filled has nothing left to erase,
  -- and some refuse to be written again once erased.
  SELECT string_agg(format('(%I IS NULL) <> %L::boolean', key, jsonb_typeof(value) = 'null'), ' OR ')
  INTO left_to_erase FROM jsonb_each(changes);
  condition := format('%s AND (%s)', condition, left_to_erase);

  SELECT string_agg(format('%I', name), ', ' ORDER BY name)
  INTO columns FROM jsonb_object_keys(changes) AS name;
  BEGIN
    EXECUTE format(
      'UPDATE public.%I SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.%I, $2)) WHERE %s',
      target, columns, columns, target, condition) USING row_key, changes;
  EXCEPTION WHEN check_violation OR foreign_key_violation THEN
    -- The row moved on in ways the notes do not keep: empty the values alone.
    SELECT string_agg(format('%I = NULL', key), ', ' ORDER BY key)
    INTO columns FROM jsonb_each(changes) WHERE jsonb_typeof(value) = 'null';
    EXECUTE format('UPDATE public.%I SET %s WHERE %s', target, columns, condition) USING row_key;
  END;
END $$;

-- Takes the notes copied out before and applies those this database does not have.
-- One that fails is tried again after the others, which may be what it waited for.
-- Returns the ones that could not be applied: none is what a good restore gives.
CREATE FUNCTION replay_erasures(entries jsonb)
RETURNS TABLE (failed_id uuid, failed_table text, problem text)
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  entry record;
  progressed boolean;
BEGIN
  DROP TABLE IF EXISTS pending_erasures;
  CREATE TEMPORARY TABLE pending_erasures ON COMMIT DROP AS
    SELECT e.*, NULL::text AS problem
    FROM jsonb_to_recordset(entries) AS e(
      id uuid, seq bigint, erased_at timestamptz, table_name text, row_key jsonb, changes jsonb)
    WHERE NOT EXISTS (SELECT FROM erasure_log l WHERE l.id = e.id);

  LOOP
    progressed := false;
    FOR entry IN SELECT * FROM pending_erasures ORDER BY seq LOOP
      BEGIN
        -- A JSON null arrives as a value, not as the absence of one.
        PERFORM apply_erasure(entry.table_name, entry.row_key, NULLIF(entry.changes, 'null'));
        INSERT INTO erasure_log (id, erased_at, table_name, row_key, changes)
        VALUES (entry.id, coalesce(entry.erased_at, now()), entry.table_name, entry.row_key,
                NULLIF(entry.changes, 'null'))
        ON CONFLICT DO NOTHING;
        DELETE FROM pending_erasures p WHERE p.id = entry.id;
        progressed := true;
      EXCEPTION WHEN OTHERS THEN
        UPDATE pending_erasures p SET problem = SQLERRM WHERE p.id = entry.id;
      END;
    END LOOP;
    EXIT WHEN NOT progressed;
  END LOOP;

  RETURN QUERY SELECT p.id, p.table_name, p.problem FROM pending_erasures p ORDER BY p.seq;
END $$;

REVOKE EXECUTE ON FUNCTION apply_erasure(text, jsonb, jsonb) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION replay_erasures(jsonb) FROM PUBLIC;

-- ================================================================ what is watched

-- Every table of people's data. Left out, because nothing in them is erased by
-- anybody: codes and keys that expire within a day, counters and queues.
DO $$
DECLARE
  watched record;
BEGIN
  FOR watched IN
    SELECT c.relname AS name,
           (SELECT string_agg(quote_literal(a.attname), ', ' ORDER BY a.attnum)
            FROM pg_index i
            JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
            WHERE i.indrelid = c.oid AND i.indisprimary) AS keys
    FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
      AND c.relname IN (
        'users', 'device_sessions', 'known_devices', 'admin_second_factors', 'animals',
        'animal_owners', 'lost_reports', 'sightings', 'sighting_contacts', 'magic_links',
        'matches', 'match_decisions', 'match_score_logs', 'contact_reveals', 'contact_requests',
        'shelter_claims', 'shelters', 'shelter_changes', 'shelter_members',
        'verification_requests', 'transfers', 'adoption_interests', 'alert_zones', 'zone_alerts',
        'notifications', 'complaints', 'short_codes', 'photos', 'saved_reports',
        'anonymous_posting_suspensions', 'admin_audit_logs', 'signup_waitlist_entries')
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_erased_rows AFTER DELETE ON %I FOR EACH ROW '
      'EXECUTE FUNCTION log_erased_row(%s)',
      watched.name, watched.name, watched.keys);
  END LOOP;

  FOR watched IN
    SELECT * FROM (VALUES
      ('users', 'id', 'email,google_subject', 'deleted_at'),
      ('device_sessions', 'id', 'push_credential,device_label,origin_label', 'revoked_at'),
      ('animals', 'id', 'name,chip_number,marks_note,temperament,adoption_requirements',
        'anonymized_at,withdrawn_at'),
      ('lost_reports', 'id',
        'owner_user_id,name,chip_number,marks_note,exact_lat,exact_lng,area_label,owner_phone_ciphertext',
        'anonymized_at,withdrawn_at'),
      ('sightings', 'id',
        'author_user_id,comment,marks_note,chip_number,exact_lat,exact_lng,area_label',
        'anonymized_at,withdrawn_at'),
      ('sighting_contacts', 'sighting_id', 'phone_ciphertext,email_ciphertext', ''),
      ('magic_links', 'id', '', 'revoked_at'),
      ('contact_reveals', 'id', 'reason,revealed_by_user_id,viewer_digest', ''),
      ('contact_requests', 'id', 'requested_by_user_id', ''),
      ('shelters', 'id', 'public_phone,description,opening_hours', ''),
      ('shelter_changes', 'id', 'public_phone,previous_public_phone,requested_by_user_id', ''),
      ('shelter_members', 'id', 'user_id,invited_email', 'removed_at'),
      ('verification_requests', 'id', 'tax_id,contact_phone,website', ''),
      ('transfers', 'id', 'from_user_id,to_user_id,handed_over_by_note', ''),
      ('adoption_interests', 'id', 'user_id,phone,message', ''),
      ('notifications', 'id', 'params', ''),
      ('complaints', 'id', 'account_user_id,reporter_user_id,details', '')
    ) AS t(name, keys, personal, marks)
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_erased_values AFTER UPDATE ON %I FOR EACH ROW '
      'EXECUTE FUNCTION log_erased_values(%L, %L, %L)',
      watched.name, watched.name, watched.keys, watched.personal, watched.marks);
  END LOOP;
END $$;

COMMIT;
