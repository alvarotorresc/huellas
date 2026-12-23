-- Zone alerts are worked out after publishing: the publication only leaves a row in
-- a queue, so it costs the same however many people are listening.

BEGIN;

CREATE TABLE "zone_fanouts" (
    "id" BIGSERIAL NOT NULL,
    "lost_report_id" UUID,
    "sighting_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "zone_fanouts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "zone_fanouts_lost_report_id_key" ON "zone_fanouts"("lost_report_id");
CREATE UNIQUE INDEX "zone_fanouts_sighting_id_key" ON "zone_fanouts"("sighting_id");
ALTER TABLE "zone_fanouts" ADD CONSTRAINT "zone_fanouts_lost_report_id_fkey"
  FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "zone_fanouts" ADD CONSTRAINT "zone_fanouts_sighting_id_fkey"
  FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What a person hears about through a zone, once at most for each report or
-- sighting, however many of their zones hold it.
CREATE TABLE "zone_alerts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "zone_id" UUID,
    "lost_report_id" UUID,
    "sighting_id" UUID,
    "distance_meters" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMPTZ(3),
    "for_digest" BOOLEAN NOT NULL DEFAULT false,
    "handled_at" TIMESTAMPTZ(3),
    "message_key" TEXT,

    CONSTRAINT "zone_alerts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "zone_alerts_user_id_lost_report_id_key"
  ON "zone_alerts"("user_id", "lost_report_id");
CREATE UNIQUE INDEX "zone_alerts_user_id_sighting_id_key"
  ON "zone_alerts"("user_id", "sighting_id");
CREATE INDEX "zone_alerts_handled_at_due_at_idx" ON "zone_alerts"("handled_at", "due_at");
CREATE INDEX "zone_alerts_user_id_created_at_idx" ON "zone_alerts"("user_id", "created_at");
ALTER TABLE "zone_alerts" ADD CONSTRAINT "zone_alerts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "zone_alerts" ADD CONSTRAINT "zone_alerts_zone_id_fkey"
  FOREIGN KEY ("zone_id") REFERENCES "alert_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "zone_alerts" ADD CONSTRAINT "zone_alerts_lost_report_id_fkey"
  FOREIGN KEY ("lost_report_id") REFERENCES "lost_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "zone_alerts" ADD CONSTRAINT "zone_alerts_sighting_id_fkey"
  FOREIGN KEY ("sighting_id") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE zone_fanouts
  ADD CONSTRAINT ck_zone_fanouts_one_subject CHECK (num_nonnulls(lost_report_id, sighting_id) = 1);
ALTER TABLE zone_alerts
  ADD CONSTRAINT ck_zone_alerts_one_subject CHECK (num_nonnulls(lost_report_id, sighting_id) = 1);

-- A report is queued when it opens, is reopened or moves while open; a sighting when
-- it is published. In the transaction that does it, so none is ever missed.
CREATE FUNCTION queue_report_alerts() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'OPEN' OR NEW.public_lat IS NULL OR NEW.anonymized_at IS NOT NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'OPEN'
     AND OLD.public_lat = NEW.public_lat AND OLD.public_lng = NEW.public_lng THEN
    RETURN NULL;
  END IF;
  INSERT INTO zone_fanouts (lost_report_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE FUNCTION queue_sighting_alerts() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'ACTIVE' AND NEW.public_lat IS NOT NULL THEN
    INSERT INTO zone_fanouts (sighting_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_reports_queue_alerts AFTER INSERT OR UPDATE ON lost_reports
  FOR EACH ROW EXECUTE FUNCTION queue_report_alerts();
CREATE TRIGGER trg_sightings_queue_alerts AFTER INSERT ON sightings
  FOR EACH ROW EXECUTE FUNCTION queue_sighting_alerts();

COMMIT;
