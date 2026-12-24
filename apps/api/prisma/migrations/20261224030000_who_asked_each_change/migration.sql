-- Which member asked for each field of a waiting change, so that what somebody
-- asked for leaves with them.
ALTER TABLE "shelter_changes" ADD COLUMN "asked_by" JSONB NOT NULL DEFAULT '{}';
