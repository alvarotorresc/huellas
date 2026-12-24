-- The exact point of a report is what searching starts from. One that is over keeps
-- only its published zone.

BEGIN;

ALTER TABLE lost_reports
  DROP CONSTRAINT ck_reports_location_present,
  ADD CONSTRAINT ck_reports_location_present CHECK (
    status = 'DRAFT' OR anonymized_at IS NOT NULL
    OR (public_lat IS NOT NULL AND (exact_lat IS NOT NULL OR status IN ('CLOSED', 'ARCHIVED'))));

-- Closed ones never reopen. Archived ones are left to the clock, which knows for how
-- long they can.
UPDATE lost_reports SET exact_lat = NULL, exact_lng = NULL, location_source = NULL
WHERE status = 'CLOSED' AND exact_lat IS NOT NULL;

COMMIT;
