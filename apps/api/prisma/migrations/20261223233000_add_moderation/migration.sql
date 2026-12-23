-- What the administration needs: shelters and adoption listings can be reported,
-- content can be taken down without losing where it was, and the few figures that
-- the data does not keep are counted as they happen, without saying who.

BEGIN;

ALTER TABLE "complaints"
  ADD COLUMN "shelter_id" UUID,
  ADD COLUMN "animal_id" UUID;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_shelter_id_fkey"
  FOREIGN KEY ("shelter_id") REFERENCES "shelters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_animal_id_fkey"
  FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "complaints_shelter_id_idx" ON "complaints"("shelter_id");
CREATE INDEX "complaints_animal_id_idx" ON "complaints"("animal_id");
CREATE INDEX "complaints_account_user_id_idx" ON "complaints"("account_user_id");

ALTER TABLE complaints DROP CONSTRAINT ck_complaints_one_target;
ALTER TABLE complaints ADD CONSTRAINT ck_complaints_one_target CHECK (
  num_nonnulls(lost_report_id, sighting_id, account_user_id, shelter_id, animal_id) = 1);

-- A report or a listing that was taken down stays down until an administrator
-- puts it back, whatever its owner or its shelter try.
ALTER TABLE "animals" ADD COLUMN "withdrawn_at" TIMESTAMPTZ(3);
ALTER TABLE animals ADD CONSTRAINT ck_animals_withdrawn_not_offered CHECK (
  withdrawn_at IS NULL OR status NOT IN ('ADOPTION_AVAILABLE', 'ADOPTION_RESERVED'));
ALTER TABLE lost_reports ADD CONSTRAINT ck_reports_withdrawn_not_open CHECK (
  withdrawn_at IS NULL OR status <> 'OPEN');

-- An animal a shelter recorded for somebody it could not reach waits for a look.
ALTER TABLE "transfers" ADD COLUMN "reviewed_at" TIMESTAMPTZ(3);

-- Sign-ups started and finished. The address is only looked at, never copied.
CREATE FUNCTION count_signup_started() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind IN ('LOGIN_CODE', 'LOGIN_LINK')
     AND NOT EXISTS (SELECT 1 FROM users WHERE email = NEW.email)
     AND NOT EXISTS (
       SELECT 1 FROM auth_challenges c
       WHERE c.email = NEW.email AND c.id <> NEW.id AND c.kind IN ('LOGIN_CODE', 'LOGIN_LINK')
         AND c.created_at > NEW.created_at - interval '1 day') THEN
    INSERT INTO product_events (name) VALUES ('signup_started');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_auth_challenges_count AFTER INSERT ON auth_challenges
  FOR EACH ROW EXECUTE FUNCTION count_signup_started();

CREATE FUNCTION count_signup_completed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Whoever comes in through another account never asked for a code.
  IF NOT EXISTS (
    SELECT 1 FROM auth_challenges c
    WHERE c.email = NEW.email AND c.kind IN ('LOGIN_CODE', 'LOGIN_LINK')
      AND c.created_at > now() - interval '1 day') THEN
    INSERT INTO product_events (name) VALUES ('signup_started');
  END IF;
  INSERT INTO product_events (name) VALUES ('signup_completed');
  RETURN NULL;
END $$;
CREATE TRIGGER trg_users_count AFTER INSERT ON users
  FOR EACH ROW WHEN (NEW.email IS NOT NULL) EXECUTE FUNCTION count_signup_completed();

-- An adopted profile moves on to its new owner, so the adoption is counted now.
CREATE FUNCTION count_adoption() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO product_events (name) VALUES ('animal_adopted');
  RETURN NULL;
END $$;
CREATE TRIGGER trg_animals_count AFTER UPDATE OF status ON animals
  FOR EACH ROW WHEN (NEW.status = 'ADOPTED' AND OLD.status <> 'ADOPTED')
  EXECUTE FUNCTION count_adoption();

COMMIT;
