-- The same chip links a sighting and a report whatever the distance or the date.
-- CreateIndex
CREATE INDEX "lost_reports_chip_number_idx" ON "lost_reports"("chip_number");

-- CreateIndex
CREATE INDEX "sightings_chip_number_idx" ON "sightings"("chip_number");

