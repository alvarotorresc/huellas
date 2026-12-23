-- Published points stop being a secret offset from the real place and become the
-- centre of the cell of a fixed hexagonal grid. The function repeats `publicPoint`
-- of the shared package, which computes the points from now on.

BEGIN;

CREATE FUNCTION pg_temp.wrapped(degrees_east float8) RETURNS float8
LANGUAGE sql IMMUTABLE AS $$
  SELECT degrees_east - 360 * floor((degrees_east + 180) / 360)
$$;

CREATE FUNCTION pg_temp.public_point(
  lat float8, lng float8, OUT public_lat float8, OUT public_lng float8)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  cell_radius CONSTANT float8 := 495;
  meridian CONSTANT float8 := -3.5;
  south CONSTANT float8 := radians(30.5);
  north CONSTANT float8 := radians(41.5);
  cone float8;
  scale float8;
  radius float8;
  angle float8;
  x float8;
  y float8;
  q float8;
  r float8;
  cell_column float8;
  cell_row float8;
  third float8;
BEGIN
  cone := ln(cos(south) / cos(north)) / ln(tan(pi() / 4 + north / 2) / tan(pi() / 4 + south / 2));
  scale := 6371008.8 * cos(south) * power(tan(pi() / 4 + south / 2), cone) / cone;

  radius := scale / power(tan(pi() / 4 + radians(greatest(-89.999, least(89.999, lat))) / 2), cone);
  angle := cone * radians(pg_temp.wrapped(lng - meridian));
  x := radius * sin(angle);
  y := -radius * cos(angle);

  q := (sqrt(3) / 3 * x - y / 3) / cell_radius;
  r := (2.0 / 3 * y) / cell_radius;
  cell_column := floor(q + 0.5);
  cell_row := floor(r + 0.5);
  third := floor(-q - r + 0.5);
  IF abs(cell_column - q) > abs(cell_row - r) AND abs(cell_column - q) > abs(third + q + r) THEN
    cell_column := -cell_row - third;
  ELSIF abs(cell_row - r) > abs(third + q + r) THEN
    cell_row := -cell_column - third;
  END IF;

  x := cell_radius * sqrt(3) * (cell_column + cell_row / 2);
  y := cell_radius * 1.5 * cell_row;
  public_lat := degrees(2 * atan(power(scale / sqrt(x * x + y * y), 1 / cone)) - pi() / 2);
  public_lng := pg_temp.wrapped(meridian + degrees(atan2(x, -y) / cone));
END $$;

-- A published zone only moves with the place itself, except here.
ALTER TABLE lost_reports DISABLE TRIGGER trg_reports_public_point;
ALTER TABLE sightings DISABLE TRIGGER trg_sightings_public_point;
-- Nothing may wait for the commit, or the triggers could not be enabled again.
SET CONSTRAINTS ALL IMMEDIATE;

-- Where the real place was already erased, the old published point stands for it.
UPDATE lost_reports AS stored SET public_lat = moved.public_lat, public_lng = moved.public_lng
FROM (
  SELECT id, (pg_temp.public_point(coalesce(exact_lat, public_lat), coalesce(exact_lng, public_lng))).*
  FROM lost_reports WHERE public_lat IS NOT NULL) AS moved
WHERE stored.id = moved.id;

UPDATE sightings AS stored SET public_lat = moved.public_lat, public_lng = moved.public_lng
FROM (
  SELECT id, (pg_temp.public_point(coalesce(exact_lat, public_lat), coalesce(exact_lng, public_lng))).*
  FROM sightings WHERE public_lat IS NOT NULL) AS moved
WHERE stored.id = moved.id;

ALTER TABLE lost_reports ENABLE TRIGGER trg_reports_public_point;
ALTER TABLE sightings ENABLE TRIGGER trg_sightings_public_point;

DROP FUNCTION pg_temp.public_point(float8, float8);
DROP FUNCTION pg_temp.wrapped(float8);

COMMIT;
