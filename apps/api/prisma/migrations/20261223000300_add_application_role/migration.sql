-- The API connects with a role that owns nothing, so it cannot disable triggers,
-- drop constraints or truncate tables. Migrations run as the owner of the tables.
-- No password is set here: outside local development the operator sets one with
-- ALTER ROLE, or creates the role before the first migration.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'huellas_app') THEN
    CREATE ROLE huellas_app LOGIN;
  END IF;
EXCEPTION
  -- Roles belong to the server, not to one database: another one may create it first.
  WHEN duplicate_object OR unique_violation THEN NULL;
END $$;

GRANT USAGE ON SCHEMA public TO huellas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO huellas_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO huellas_app;

-- Tables added by later migrations.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO huellas_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO huellas_app;

-- Neither is application data.
REVOKE INSERT, UPDATE, DELETE ON spatial_ref_sys FROM huellas_app;
DO $$
BEGIN
  -- Absent in the shadow database that `prisma migrate dev` replays migrations into.
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON public._prisma_migrations FROM huellas_app;
  END IF;
END $$;
