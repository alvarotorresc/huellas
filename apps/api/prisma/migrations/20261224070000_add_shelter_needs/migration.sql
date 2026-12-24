-- What a shelter says it needs: up to six things, each with a title and one line.
-- And the order in which the animals waiting for a home are listed.

BEGIN;

CREATE TABLE "shelter_needs" (
    "shelter_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,

    CONSTRAINT "shelter_needs_pkey" PRIMARY KEY ("shelter_id","position")
);

ALTER TABLE "shelter_needs" ADD CONSTRAINT "shelter_needs_shelter_id_fkey"
  FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Six places, one of each: that is the most a shelter can have.
ALTER TABLE shelter_needs
  ADD CONSTRAINT ck_shelter_needs_position CHECK (position BETWEEN 1 AND 6),
  ADD CONSTRAINT ck_shelter_needs_title
    CHECK (char_length(title) <= 60 AND title ~ '\S' AND title !~ '[\n\r]'),
  ADD CONSTRAINT ck_shelter_needs_detail
    CHECK (char_length(detail) <= 140 AND detail ~ '\S' AND detail !~ '[\n\r]');

-- A thing taken off the list stays off after restoring an older backup.
CREATE TRIGGER trg_shelter_needs_erased_rows AFTER DELETE ON shelter_needs
  FOR EACH ROW EXECUTE FUNCTION log_erased_row('shelter_id', 'position');

CREATE INDEX "animals_status_created_at_id_idx"
  ON "animals"("status", "created_at" DESC, "id" DESC);

COMMIT;
