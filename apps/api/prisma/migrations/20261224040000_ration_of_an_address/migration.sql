-- To what address an email went, as a keyed hash, and who caused it: what a day's
-- ration of an address is counted from. Both are emptied soon after.
ALTER TABLE "notifications" ADD COLUMN "to_digest" TEXT;
ALTER TABLE "notifications" ADD COLUMN "caused_by" TEXT;
CREATE INDEX "notifications_to_digest_sent_at_idx" ON "notifications"("to_digest", "sent_at");
