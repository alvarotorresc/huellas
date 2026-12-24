import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Restoring a backup must not bring back what was erased since. Here a savepoint
// is the backup: rolling back to it is the restore, which loses the notes too, so
// they are copied out before, as the backup job does.

// A database of its own: it reads every note, and the other tests write their own.
const client = new pg.Client({ connectionString: process.env.ERASURES_DATABASE_URL });

/** Tables whose content expires within a day or names nobody. */
const NOT_WATCHED = [
  'auth_challenges',
  'country_areas',
  'erasure_log',
  'google_nonces',
  'idempotency_keys',
  'product_events',
  'rate_limit_hits',
  'system_flags',
  'zone_fanouts',
];

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

beforeAll(() => client.connect());
afterAll(() => client.end());

beforeEach(async () => {
  await client.query('BEGIN');
  await client.query(`
    INSERT INTO users (id, email) VALUES ('${id(1)}', 'owner@example.test');
    INSERT INTO animals (id, species, name, status, chip_number, updated_at)
      VALUES ('${id(11)}', 'DOG', 'Toby', 'LOST', '941000000000001', now());
    INSERT INTO animal_owners (animal_id, user_id) VALUES ('${id(11)}', '${id(1)}');
    INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, name, lost_at,
                              published_at, exact_lat, exact_lng, public_lat, public_lng, updated_at)
      VALUES ('${id(21)}', '${id(11)}', '${id(1)}', 'OPEN', 'DOG', 'Toby', now() - interval '1 day',
              now(), 37.3850, -6.0030, 37.3860, -6.0040, now());
    INSERT INTO photos (id, lost_report_id, position, storage_key, width, height, byte_size)
      VALUES ('${id(31)}', '${id(21)}', 1, 'aa/bb', 10, 10, 10);
    INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
      VALUES ('${id(41)}', '${id(1)}', 1, 'Casa', 37.3850, -6.0030, 2000);
    INSERT INTO saved_reports (user_id, lost_report_id) VALUES ('${id(1)}', '${id(21)}');
  `);
  await client.query('SAVEPOINT backup');
});

afterEach(async () => {
  await client.query('ROLLBACK');
});

interface Note {
  id?: string;
  table_name: string;
  row_key: Record<string, unknown>;
  changes: Record<string, unknown> | null;
}

async function copyNotes(): Promise<Note[]> {
  const { rows } = await client.query<{ note: Note }>(
    'SELECT row_to_json(e) AS note FROM erasure_log e ORDER BY seq',
  );
  return rows.map((row) => row.note);
}

/** Restores the backup and replays the notes, returning those that failed. */
async function restoreAndReplay(notes: Note[]) {
  await client.query('ROLLBACK TO SAVEPOINT backup');
  return replay(notes);
}

async function replay(notes: Note[]) {
  const { rows } = await client.query<Record<string, string>>('SELECT * FROM replay_erasures($1)', [
    JSON.stringify(notes),
  ]);
  return rows;
}

async function one(sql: string): Promise<Record<string, unknown> | undefined> {
  return (await client.query<Record<string, unknown>>(sql)).rows[0];
}

const count = async (table: string) => Number((await one(`SELECT count(*) AS n FROM ${table}`))!.n);

/** What deleting the account does to these rows, in the order it does it. */
const DELETE_THE_ACCOUNT = `
  UPDATE lost_reports SET status = 'CLOSED', closed_at = now(), close_reason = 'OTHER',
    exact_lat = NULL, exact_lng = NULL WHERE id = '${id(21)}';
  DELETE FROM photos WHERE lost_report_id = '${id(21)}';
  UPDATE lost_reports SET owner_user_id = NULL, name = NULL, anonymized_at = now()
    WHERE id = '${id(21)}';
  DELETE FROM animal_owners WHERE animal_id = '${id(11)}';
  UPDATE animals SET name = NULL, chip_number = NULL, anonymized_at = now() WHERE id = '${id(11)}';
  DELETE FROM saved_reports WHERE user_id = '${id(1)}';
  DELETE FROM alert_zones WHERE user_id = '${id(1)}';
  UPDATE users SET status = 'DELETED', email = NULL, deleted_at = now() WHERE id = '${id(1)}';
`;

describe('the notes of what was erased', () => {
  it('should watch the deletions of every table of the application', async () => {
    const { rows } = await client.query<{ name: string }>(`
      SELECT c.relname AS name FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND c.relname NOT IN ('_prisma_migrations', 'spatial_ref_sys')
        AND NOT EXISTS (
          SELECT FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname LIKE 'trg_%_erased_rows')
      ORDER BY 1`);

    // A new table is either watched or said here to hold nothing anybody erases.
    expect(rows.map((row) => row.name)).toEqual(NOT_WATCHED);
  });

  it('should note an erasure without the values it erased', async () => {
    await client.query(DELETE_THE_ACCOUNT);

    const notes = await copyNotes();

    expect(notes.map((note) => note.table_name)).toContain('users');
    const text = JSON.stringify(notes);
    for (const value of ['owner@example.test', 'Toby', '941000000000001', '37.385', 'Casa']) {
      expect(text).not.toContain(value);
    }
  });

  it('should note nothing for a change that erases nothing', async () => {
    await client.query(`UPDATE lost_reports SET name = 'Toby II' WHERE id = '${id(21)}'`);

    expect(await copyNotes()).toEqual([]);
  });

  it('should erase again, over a restored database, a whole deleted account', async () => {
    await client.query(DELETE_THE_ACCOUNT);
    const notes = await copyNotes();

    expect(await restoreAndReplay(notes)).toEqual([]);

    expect(await one(`SELECT email, status FROM users WHERE id = '${id(1)}'`)).toEqual({
      email: null,
      status: 'DELETED',
    });
    expect(
      await one(`SELECT name, owner_user_id, exact_lat, exact_geo, status FROM lost_reports`),
    ).toEqual({
      name: null,
      owner_user_id: null,
      exact_lat: null,
      exact_geo: null,
      status: 'CLOSED',
    });
    expect(await one('SELECT name, chip_number FROM animals')).toEqual({
      name: null,
      chip_number: null,
    });
    for (const table of ['photos', 'animal_owners', 'alert_zones', 'saved_reports']) {
      expect(await count(table), table).toBe(0);
    }
  });

  it('should keep the notes after replaying, and change nothing the second time', async () => {
    await client.query(`DELETE FROM alert_zones WHERE id = '${id(41)}'`);
    const notes = await copyNotes();
    await restoreAndReplay(notes);

    expect(await replay(notes)).toEqual([]);

    // The original, and the one the replayed deletion wrote by itself.
    expect((await copyNotes()).length).toBe(2);
  });

  it('should restore twice, with the notes that the first replay wrote too', async () => {
    await client.query(DELETE_THE_ACCOUNT);
    await restoreAndReplay(await copyNotes());
    // They now hold each erasure twice: the original, and the replayed one.
    const notes = await copyNotes();

    expect(await restoreAndReplay(notes)).toEqual([]);
    expect(await one('SELECT name, chip_number FROM animals')).toEqual({
      name: null,
      chip_number: null,
    });
  });

  it('should take a row the backup never had as already erased', async () => {
    await client.query(`
      INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
        VALUES ('${id(42)}', '${id(1)}', 2, 'Trabajo', 37.3850, -6.0030, 2000);
      DELETE FROM alert_zones WHERE id = '${id(42)}';`);
    const notes = await copyNotes();

    expect(await restoreAndReplay(notes)).toEqual([]);
    expect(await copyNotes()).toHaveLength(1);
  });

  it('should empty the values when the states of the row cannot be set again', async () => {
    // A state that the row in the backup cannot take: it is still open there.
    const notes: Note[] = [
      {
        id: id(98),
        table_name: 'lost_reports',
        row_key: { id: id(21) },
        changes: { name: null, status: 'OPEN', closed_at: '2026-01-01T00:00:00Z' },
      },
    ];

    expect(await replay(notes)).toEqual([]);
    expect(await one('SELECT name, status, closed_at FROM lost_reports')).toEqual({
      name: null,
      status: 'OPEN',
      closed_at: null,
    });
  });

  it('should say which erasures it could not apply', async () => {
    const failed = await replay([
      { id: id(99), table_name: 'no_such_table', row_key: { id: id(1) }, changes: null },
    ]);

    expect(failed).toEqual([
      expect.objectContaining({ failed_id: id(99), failed_table: 'no_such_table' }),
    ]);
  });

  it.each(['SELECT * FROM erasure_log', 'DELETE FROM erasure_log', `SELECT replay_erasures('[]')`])(
    'should keep the role of the API away from them: %s',
    async (statement) => {
      await client.query('SET LOCAL ROLE huellas_app');

      // insufficient_privilege
      await expect(client.query(statement)).rejects.toMatchObject({ code: '42501' });
    },
  );

  it('should note what the role of the API erases', async () => {
    await client.query('SET LOCAL ROLE huellas_app');
    await client.query(`DELETE FROM alert_zones WHERE id = '${id(41)}'`);
    await client.query('RESET ROLE');

    expect(await copyNotes()).toEqual([
      expect.objectContaining({ table_name: 'alert_zones', row_key: { id: id(41) } }),
    ]);
  });
});
