-- A repeated publication answers what the first one said, instead of working it out
-- again from data that may have changed since.
ALTER TABLE "idempotency_keys" ADD COLUMN "outcome" JSONB;
