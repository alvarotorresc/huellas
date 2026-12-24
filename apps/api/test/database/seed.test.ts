import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const seed = readFileSync(new URL('../../prisma/seed.sql', import.meta.url), 'utf8');

describe('the development data', () => {
  const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const load = async () => {
    await client.query(seed);
    // What COMMIT would check.
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await client.query('SET CONSTRAINTS ALL DEFERRED');
  };
  const counts = async () => {
    const { rows } = await client.query<Record<string, number>>(`
      SELECT (SELECT count(*)::int FROM sightings WHERE id::text LIKE '5eed%') AS sightings,
             (SELECT count(*)::int FROM matches WHERE id::text LIKE '5eed%') AS matches,
             (SELECT count(*)::int FROM match_decisions WHERE id::text LIKE '5eed%') AS decisions`);
    return rows[0];
  };

  beforeAll(async () => {
    await client.connect();
    await client.query('BEGIN');
    await load();
  });
  afterAll(async () => {
    await client.query('ROLLBACK');
    await client.end();
  });

  it('should satisfy every constraint and add nothing the second time', async () => {
    const first = await counts();

    await load();

    expect(first).toEqual({ sightings: 4, matches: 4, decisions: 3 });
    expect(await counts()).toEqual(first);
  });

  // Other test files write reports in the same database, some of them of a Toby.
  const SEEDED_TOBY = "r.name = 'Toby' AND r.id::text LIKE '5eed%'";

  it('should leave the sighting of the dog at the vet waiting for a decision', async () => {
    const { rows } = await client.query(`
      SELECT m.status FROM matches m JOIN sightings s ON s.id = m.sighting_id
      JOIN lost_reports r ON r.id = m.lost_report_id
      WHERE ${SEEDED_TOBY} AND s.current_location = 'VET' AND s.chip_number = r.chip_number`);

    expect(rows).toEqual([{ status: 'PENDING' }]);
  });

  it('should have a verified shelter with its member and a dog in adoption', async () => {
    const { rows } = await client.query(`
      SELECT v.status, m.status AS member, a.status AS animal FROM shelters s
      JOIN verification_requests v ON v.shelter_id = s.id
      JOIN shelter_members m ON m.shelter_id = s.id
      JOIN animals a ON a.shelter_id = s.id
      WHERE s.id = '5eed0000-0000-4000-8000-000000000071' AND a.id::text LIKE '5eed%'`);

    expect(rows).toEqual([{ status: 'APPROVED', member: 'ACTIVE', animal: 'ADOPTION_AVAILABLE' }]);
  });

  it('should have what that shelter needs, in order', async () => {
    const { rows } = await client.query<{ position: number }>(`
      SELECT position FROM shelter_needs
      WHERE shelter_id = '5eed0000-0000-4000-8000-000000000071' ORDER BY position`);

    expect(rows.map(({ position }) => position)).toEqual([1, 2, 3]);
  });

  it('should place the bike sighting more than a kilometre from the loss', async () => {
    const { rows } = await client.query<{ meters: number }>(`
      SELECT ST_Distance(s.exact_geo, r.exact_geo) AS meters FROM sightings s, lost_reports r
      WHERE s.id = '5eed0000-0000-4000-8000-000000000043' AND ${SEEDED_TOBY}`);

    expect(rows[0]?.meters).toBeGreaterThan(1000);
    expect(rows[0]?.meters).toBeLessThan(3000);
  });
});
