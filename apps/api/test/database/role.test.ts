import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('the database role of the API', () => {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

  beforeAll(() => client.connect());
  afterAll(() => client.end());

  it('should have no privilege over the server and own nothing', async () => {
    const { rows } = await client.query(`
      SELECT current_user AS role, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls,
             (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS owned,
             (SELECT count(*)::int FROM pg_auth_members WHERE member = r.oid) AS memberships
      FROM pg_roles r WHERE rolname = current_user`);

    expect(rows).toEqual([
      {
        role: 'huellas_app',
        rolsuper: false,
        rolcreaterole: false,
        rolcreatedb: false,
        rolbypassrls: false,
        owned: 0,
        memberships: 0,
      },
    ]);
  });

  it.each([
    'ALTER TABLE lost_reports DISABLE TRIGGER ALL',
    'ALTER TABLE lost_reports DROP CONSTRAINT ck_reports_reminders',
    'DROP TRIGGER trg_audit_rows ON admin_audit_logs',
    'CREATE OR REPLACE FUNCTION reject(text, text) RETURNS void LANGUAGE sql AS $$ $$',
    'SET session_replication_role = replica',
    'TRUNCATE short_codes',
    'DROP TABLE short_codes',
    'CREATE TABLE intruder (id int)',
    'SELECT * FROM _prisma_migrations',
    'DELETE FROM spatial_ref_sys',
    'DELETE FROM erasure_log',
  ])('should not be allowed to run: %s', async (statement) => {
    // insufficient_privilege
    await expect(client.query(statement)).rejects.toMatchObject({ code: '42501' });
  });

  it('should read and write every application table and sequence', async () => {
    const { rows } = await client.query<{ name: string }>(`
      SELECT c.relname AS name FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace
        AND c.relname NOT IN (
          '_prisma_migrations', 'spatial_ref_sys', 'erasure_log', 'erasure_log_seq_seq')
        AND CASE c.relkind
          WHEN 'r' THEN NOT (has_table_privilege(c.oid, 'SELECT') AND has_table_privilege(c.oid, 'INSERT')
                             AND has_table_privilege(c.oid, 'UPDATE') AND has_table_privilege(c.oid, 'DELETE'))
          WHEN 'S' THEN NOT has_sequence_privilege(c.oid, 'USAGE')
          ELSE false
        END`);

    expect(rows).toEqual([]);
  });
});
