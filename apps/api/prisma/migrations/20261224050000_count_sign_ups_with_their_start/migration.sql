-- A finished sign-up is counted as started and finished at once, so there can
-- never be more finished than started. A clock adds those that were given up,
-- later, once nothing they asked for can finish them.
CREATE OR REPLACE FUNCTION count_signup_completed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO product_events (name) VALUES ('signup_started'), ('signup_completed');
  RETURN NULL;
END $$;
