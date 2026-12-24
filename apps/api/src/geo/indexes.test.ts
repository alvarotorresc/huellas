// Proof that the queries still use their indexes with plenty of rows. Half of the
// content is spread over the peninsula and half packed into one city, which is
// the hard case. Run with GEO_TIMINGS=1 to print how long each query takes.
import { createHash } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Tx } from '../common/ports/tx.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { PostgisGeoQueries } from './postgis-geo-queries.js';

const REPORTS = 30_000;
const SIGHTINGS = 60_000;
const ZONES = 30_000;
const SHELTERS = 3_000;
const CITY = { lat: 40.4169, lng: -3.7035 };

// The owner of the tables, because only it may refresh the planner statistics.
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL }),
});
const queries = new PostgisGeoQueries();

/** A repeatable uuid for the row `n` of a kind. */
const id = (kind: string, n: number | string) => `md5('${kind}' || ${n})::uuid`;

/** Even rows are spread over the peninsula, odd rows packed around the city. */
const lat = `CASE WHEN n % 2 = 0 THEN 36.5 + random() * 6.5 ELSE ${CITY.lat} + (random() - 0.5) * 0.3 END`;
const lng = `CASE WHEN n % 2 = 0 THEN -8.0 + random() * 8.0 ELSE ${CITY.lng} + (random() - 0.5) * 0.4 END`;
const spread = (count: number) => `
  (SELECT n, ${lat} AS lat, ${lng} AS lng,
          (ARRAY['DOG','CAT'])[1 + (n / 2) % 2]::"Species" AS species,
          now() - random() * interval '20 days' AS at
   FROM generate_series(1, ${count}) AS n) AS rows`;

const SEED = [
  `INSERT INTO users (id) SELECT ${id('user', 'n')} FROM generate_series(1, ${ZONES}) AS n`,
  `INSERT INTO animals (id, species, status, updated_at)
   SELECT ${id('animal', 'n')}, (ARRAY['DOG','CAT'])[1 + (n / 2) % 2]::"Species", 'LOST', now()
   FROM generate_series(1, ${REPORTS}) AS n`,
  `INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, chip_number, lost_at,
     published_at, exact_lat, exact_lng, public_lat, public_lng, updated_at)
   SELECT ${id('report', 'n')}, ${id('animal', 'n')}, ${id('user', 'n')}, 'OPEN', species,
          lpad(n::text, 15, '0'), at, now(), lat, lng, lat + 0.002, lng, now()
   FROM ${spread(REPORTS)}`,
  `INSERT INTO sightings (id, in_custody, species, chip_number, occurred_at, published_at,
     exact_lat, exact_lng, public_lat, public_lng, updated_at)
   SELECT ${id('sighting', 'n')}, false, species, lpad(n::text, 15, '0'), at, now(),
          lat, lng, lat + 0.002, lng, now()
   FROM ${spread(SIGHTINGS)}`,
  `INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
   SELECT ${id('zone', 'n')}, ${id('user', 'n')}, 1, 'Zona', lat, lng, 500 + (n % 20) * 500
   FROM ${spread(ZONES)}`,
  `INSERT INTO shelters (id, name, kind, address, lat, lng, public_email, updated_at)
   SELECT ${id('shelter', 'n')}, 'Refugio', 'RESCUE', 'Calle', lat, lng, 'a@example.test', now()
   FROM ${spread(SHELTERS)}`,
  `INSERT INTO verification_requests (id, requester_user_id, shelter_id, status, organisation_name,
     organisation_kind, address, lat, lng, contact_email)
   SELECT ${id('request', 'n')}, ${id('user', 'n')}, ${id('shelter', 'n')}, 'APPROVED', 'Refugio',
          'RESCUE', 'Calle', 40, -3, 'a@example.test'
   FROM generate_series(1, ${SHELTERS}) AS n`,
  'ANALYZE users, animals, lost_reports, sightings, alert_zones, shelters, verification_requests',
];

interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  Plans?: PlanNode[];
}
interface Explained {
  Plan: PlanNode;
  'Execution Time': number;
}

const nodesOf = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)];

type Run = (tx: Tx) => Promise<unknown>;

/** Runs `query` for real, but asking the database how it went about it. */
async function explain(tx: Tx, query: Run): Promise<Explained> {
  let explained: Explained | undefined;
  const spy = {
    $queryRaw: async (first: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => {
      const sql = 'raw' in first ? Prisma.sql(first, ...values) : first;
      const [row] = await tx.$queryRaw<{ 'QUERY PLAN': Explained[] }[]>(
        Prisma.sql`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`,
      );
      explained = row?.['QUERY PLAN'][0];
      return [];
    },
  };
  await query(spy as unknown as Tx);
  if (!explained) throw new Error('The query never reached the database');
  return explained;
}

/** The same id as the seed gives the row `n` of a kind. */
const rowId = (kind: string, n: number) =>
  createHash('md5')
    .update(`${kind}${n}`)
    .digest('hex')
    .replace(/(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');

const CASES: [string, string[], Run][] = [
  ['countryAt', [], (tx) => queries.countryAt(tx, CITY)],
  [
    'reportsNear',
    ['lost_reports_public_geo_idx', 'lost_reports_chip_number_idx'],
    (tx) => queries.reportsNear(tx, rowId('sighting', 1)),
  ],
  [
    'sightingsNear',
    ['sightings_public_geo_idx', 'sightings_chip_number_idx'],
    (tx) => queries.sightingsNear(tx, rowId('report', 1)),
  ],
  [
    'similarSightings',
    ['sightings_public_geo_idx'],
    (tx) => queries.similarSightings(tx, rowId('sighting', 1)),
  ],
  [
    'exploreAround, 5 km',
    ['lost_reports_public_geo_idx', 'sightings_public_geo_idx'],
    (tx) => queries.exploreAround(tx, CITY, 5_000, {}),
  ],
  [
    // So wide that the planner may rather filter by species first: any index will do.
    'exploreAround, 500 km, filtered',
    [],
    (tx) => queries.exploreAround(tx, CITY, 500_000, { species: 'CAT' }),
  ],
  [
    'publicInBbox',
    ['lost_reports_public_geo_idx', 'sightings_public_geo_idx'],
    (tx) =>
      queries.publicInBbox(tx, { south: 40.38, west: -3.75, north: 40.45, east: -3.66 }, {}, 500),
  ],
  ['zonesContaining', ['alert_zones_geo_idx'], (tx) => queries.zonesContaining(tx, CITY, 'REPORT')],
  ['suspensionCovering', [], (tx) => queries.suspensionCovering(tx, CITY, new Date())],
  ['sheltersByDistance', ['shelters_geo_idx'], (tx) => queries.sheltersByDistance(tx, CITY)],
];

const plans = new Map<string, Explained>();
class Rollback extends Error {}

beforeAll(async () => {
  try {
    await prisma.$transaction(
      async (tx) => {
        for (const statement of SEED) await tx.$executeRaw(Prisma.raw(statement));
        for (const [name, , query] of CASES) plans.set(name, await explain(tx, query));
        throw new Rollback();
      },
      { timeout: 240_000 },
    );
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
  if (process.env.GEO_TIMINGS) {
    for (const [name, plan] of plans) {
      process.stdout.write(`${name}: ${plan['Execution Time'].toFixed(1)} ms\n`);
    }
  }
}, 300_000);

afterAll(() => prisma.$disconnect());

describe('with tens of thousands of rows', () => {
  it.each(CASES)('should answer %s through its indexes', (name, indexes) => {
    const nodes = nodesOf(plans.get(name)!.Plan);
    const used = nodes.flatMap((node) => node['Index Name'] ?? []);
    const scanned = nodes
      .filter((node) => node['Node Type'] === 'Seq Scan')
      .map((node) => node['Relation Name']);

    expect(used).toEqual(expect.arrayContaining(indexes));
    for (const table of ['lost_reports', 'sightings', 'alert_zones']) {
      expect(scanned).not.toContain(table);
    }
  });
});
