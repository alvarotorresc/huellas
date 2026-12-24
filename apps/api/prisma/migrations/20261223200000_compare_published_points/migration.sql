-- Every distance is now measured between published points.

-- No query searches by the real place any more.
DROP INDEX lost_reports_exact_geo_idx;
DROP INDEX sightings_exact_geo_idx;

-- Suggestions nobody has decided on were scored from the real places: the clock
-- that finishes pending scoring works them out again.
UPDATE lost_reports SET matching_pending_at = now()
WHERE id IN (SELECT lost_report_id FROM matches WHERE status = 'PENDING');

UPDATE sightings SET matching_pending_at = now()
WHERE id IN (SELECT sighting_id FROM matches WHERE status = 'PENDING');
