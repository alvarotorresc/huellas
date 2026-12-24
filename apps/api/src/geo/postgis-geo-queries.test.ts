import { afterAll, describe, expect, it } from 'vitest';
import type { Tx } from '../common/ports/tx.js';
import { PAGE_SIZE, PostgisGeoQueries } from './postgis-geo-queries.js';
import {
  ago,
  HERE,
  north,
  report,
  rolledBack,
  shelter,
  sighting,
  testClient,
  user,
} from './testing/database.js';

const prisma = testClient();
const queries = new PostgisGeoQueries();
afterAll(() => prisma.$disconnect());

const inDatabase = (test: (tx: Tx) => Promise<void>) => () => rolledBack(prisma, test);
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

const CHIP = '941000000000777';

describe('reportsNear', () => {
  it(
    'should return the open reports of the species within reach, nearest first',
    inDatabase(async (tx) => {
      const far = await report(tx, { at: north(25_200) });
      const near = await report(tx, { at: north(100) });
      await report(tx, { at: north(27_000) });
      await report(tx, { species: 'CAT' });
      await report(tx, { status: 'DRAFT' });
      await report(tx, { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' });
      await report(tx, { status: 'WITHDRAWN' });
      const seen = await sighting(tx);

      const found = await queries.reportsNear(tx, seen);

      expect(ids(found)).toEqual([near, far]);
      expect(found[0]?.distanceMeters).toBeCloseTo(100, -1);
    }),
  );

  it(
    'should leave out losses declared more than six hours after the sighting',
    inDatabase(async (tx) => {
      const before = await report(tx, { lostAt: ago(5) });
      await report(tx, { lostAt: ago(3), at: north(10) });
      const seen = await sighting(tx, { occurredAt: ago(10) });

      expect(ids(await queries.reportsNear(tx, seen))).toEqual([before]);
    }),
  );

  it(
    'should follow the chip whatever the distance and the date',
    inDatabase(async (tx) => {
      const moved = await report(tx, {
        at: north(200_000),
        chipNumber: CHIP,
        lostAt: new Date(),
      });
      await report(tx, { at: north(200_000), species: 'CAT', chipNumber: CHIP });
      const seen = await sighting(tx, { chipNumber: CHIP, occurredAt: ago(48) });

      const found = await queries.reportsNear(tx, seen);

      expect(ids(found)).toEqual([moved]);
      expect(found[0]?.distanceMeters).toBeGreaterThan(199_000);
    }),
  );

  it(
    'should never pair somebody with their own report',
    inDatabase(async (tx) => {
      const me = await user(tx);
      await report(tx, { ownerUserId: me, chipNumber: CHIP });
      const theirs = await report(tx);
      const seen = await sighting(tx, { authorUserId: me, chipNumber: CHIP });

      expect(ids(await queries.reportsNear(tx, seen))).toEqual([theirs]);
    }),
  );

  it(
    'should offer nothing for a sighting that is no longer free',
    inDatabase(async (tx) => {
      await report(tx);
      const confirmed = await sighting(tx, { status: 'CONFIRMED' });

      expect(await queries.reportsNear(tx, confirmed)).toEqual([]);
    }),
  );
});

describe('sightingsNear', () => {
  it(
    'should return the free sightings that could be the animal of a report',
    inDatabase(async (tx) => {
      const me = await user(tx);
      const lost = await report(tx, { ownerUserId: me, lostAt: ago(12) });
      const near = await sighting(tx, { at: north(50) });
      const anonymous = await sighting(tx, { at: north(2_000), occurredAt: ago(17) });
      const sheltered = await sighting(tx, {
        at: north(3_000),
        inCustody: true,
        currentLocation: 'SHELTER',
        shelterId: await shelter(tx),
      });
      await sighting(tx, { at: north(27_000) });
      await sighting(tx, { species: 'CAT' });
      await sighting(tx, { occurredAt: ago(19) });
      await sighting(tx, { status: 'CONFIRMED' });
      await sighting(tx, { status: 'ARCHIVED' });
      await sighting(tx, { authorUserId: me });

      expect(ids(await queries.sightingsNear(tx, lost))).toEqual([near, anonymous, sheltered]);
    }),
  );

  it(
    'should follow the chip whatever the distance and the date',
    inDatabase(async (tx) => {
      const lost = await report(tx, { chipNumber: CHIP, lostAt: new Date() });
      const moved = await sighting(tx, {
        at: north(300_000),
        chipNumber: CHIP,
        occurredAt: ago(72),
      });

      expect(ids(await queries.sightingsNear(tx, lost))).toEqual([moved]);
    }),
  );

  it(
    'should suggest for a draft once it says where and when',
    inDatabase(async (tx) => {
      const draft = await report(tx, { status: 'DRAFT', publishedAt: null });
      const blank = await report(tx, { status: 'DRAFT', publishedAt: null, lostAt: null });
      const seen = await sighting(tx);

      expect(ids(await queries.sightingsNear(tx, draft))).toEqual([seen]);
      expect(await queries.sightingsNear(tx, blank)).toEqual([]);
    }),
  );
});

describe('similarSightings', () => {
  it(
    'should return free sightings close by and within three days',
    inDatabase(async (tx) => {
      const seen = await sighting(tx, { status: 'CONFIRMED' });
      const close = await sighting(tx, { at: north(1_700), occurredAt: ago(70) });
      await sighting(tx, { at: north(1_900) });
      await sighting(tx, { at: north(10), occurredAt: ago(80) });
      await sighting(tx, { species: 'CAT' });
      await sighting(tx, { status: 'CONFIRMED' });

      expect(ids(await queries.similarSightings(tx, seen))).toEqual([close]);
    }),
  );
});

describe('the real places', () => {
  it(
    'should play no part in what is near, only the published points',
    inDatabase(async (tx) => {
      // Published at one same point, with real places hundreds of meters apart.
      const published = { publicLat: HERE.lat, publicLng: HERE.lng };
      const lost = await report(tx, { ...published, at: north(-400) });
      const seen = await sighting(tx, { ...published, at: north(450) });
      const other = await sighting(tx, { ...published, at: north(100) });

      expect(await queries.reportsNear(tx, seen)).toEqual([{ id: lost, distanceMeters: 0 }]);
      expect(ids(await queries.sightingsNear(tx, lost)).sort()).toEqual([seen, other].sort());
      expect(await queries.similarSightings(tx, seen)).toEqual([{ id: other, distanceMeters: 0 }]);
    }),
  );
});

describe('exploreAround', () => {
  it(
    'should mix reports and listed sightings, ordered by their public point',
    inDatabase(async (tx) => {
      const lost = await report(tx, { at: north(1_000) });
      const seen = await sighting(tx, { at: north(10) });
      const held = await sighting(tx, {
        at: north(2_000),
        status: 'CONFIRMED',
        inCustody: true,
        currentLocation: 'HOME',
      });
      await report(tx, { status: 'DRAFT' });
      await report(tx, { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' });
      await sighting(tx, { status: 'ARCHIVED' });
      const frozen = await shelter(tx);
      await sighting(tx, {
        at: north(5),
        inCustody: true,
        currentLocation: 'SHELTER',
        shelterId: frozen,
      });
      await tx.shelter.update({ where: { id: frozen }, data: { status: 'FROZEN' } });
      await sighting(tx, { at: north(9_000) });

      const { items, nextCursor } = await queries.exploreAround(tx, HERE, 5_000, {});

      expect(items.map(({ id, kind }) => [id, kind])).toEqual([
        [seen, 'SEEN'],
        [lost, 'LOST'],
        [held, 'IN_CUSTODY'],
      ]);
      expect(nextCursor).toBeNull();
      // The zone that was published, never the real place.
      expect(items[0]).toMatchObject(north(240));
      expect(items[0]?.distanceMeters).toBeCloseTo(240, -1);
    }),
  );

  it(
    'should list a report before the sightings published at the same point',
    inDatabase(async (tx) => {
      const seen = [await sighting(tx), await sighting(tx)];
      const lost = await report(tx);

      const { items } = await queries.exploreAround(tx, HERE, 1_000, {});

      expect(ids(items)).toEqual([lost, ...seen.sort()]);
    }),
  );

  it.each([
    ['LOST', 'lost'],
    ['SEEN', 'seen'],
    ['IN_CUSTODY', 'held'],
  ] as const)('should keep only what is %s', (kind, expected) =>
    rolledBack(prisma, async (tx) => {
      const content = {
        lost: await report(tx),
        seen: await sighting(tx),
        held: await sighting(tx, { inCustody: true, currentLocation: 'VET' }),
      };

      const { items } = await queries.exploreAround(tx, HERE, 1_000, { kind });

      expect(ids(items)).toEqual([content[expected]]);
    }),
  );

  it(
    'should filter by species and by the date of the event',
    inDatabase(async (tx) => {
      const recentCat = await report(tx, { species: 'CAT', lostAt: ago(2) });
      await report(tx, { species: 'CAT', lostAt: ago(72) });
      await report(tx);
      const catSeen = await sighting(tx, { species: 'CAT', occurredAt: ago(1) });
      await sighting(tx, { species: 'CAT', occurredAt: ago(72) });

      const { items } = await queries.exploreAround(tx, HERE, 1_000, {
        species: 'CAT',
        since: ago(24),
      });

      expect(ids(items).sort()).toEqual([recentCat, catSeen].sort());
    }),
  );

  it(
    'should page through everything once, also at equal distances',
    inDatabase(async (tx) => {
      const all: string[] = [];
      for (let index = 0; index < PAGE_SIZE + 5; index += 1) {
        all.push(await sighting(tx, { at: north(index % 3) }), await report(tx));
      }

      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await queries.exploreAround(tx, HERE, 1_000, {}, cursor);
        expect(page.items.length).toBeLessThanOrEqual(PAGE_SIZE);
        seen.push(...ids(page.items));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);

      expect(seen).toHaveLength(all.length);
      expect(new Set(seen)).toEqual(new Set(all));
    }),
  );

  it.each([
    'not a cursor',
    Buffer.from('{}').toString('base64url'),
    Buffer.from('[1,"x"]').toString('base64url'),
    Buffer.from('[1,2,"5eed0000-0000-4000-8000-000000000041"]').toString('base64url'),
  ])('should refuse the cursor %s', (cursor) =>
    rolledBack(prisma, async (tx) => {
      await expect(queries.exploreAround(tx, HERE, 1_000, {}, cursor)).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        status: 400,
      });
    }),
  );
});

describe('publicInBbox', () => {
  const view = { south: 41.75, west: -2.5, north: 41.77, east: -2.44 };

  it(
    'should return the public points inside the view, those near the middle first',
    inDatabase(async (tx) => {
      const corner = await report(tx, { at: { lat: 41.7505, lng: -2.499 } });
      const middle = await sighting(tx);
      await report(tx, { at: { lat: 41.76, lng: -2.43 } });
      // Its zone falls just north of the view although the real point is inside.
      await sighting(tx, { at: { lat: 41.769, lng: -2.47 } });

      const points = await queries.publicInBbox(tx, view, {}, 10);

      expect(points).toEqual([
        { id: middle, kind: 'SEEN', ...north(230) },
        { id: corner, kind: 'LOST', ...north(230, { lat: 41.7505, lng: -2.499 }) },
      ]);
      expect(await queries.publicInBbox(tx, view, {}, 1)).toHaveLength(1);
    }),
  );
});

describe('zonesContaining', () => {
  it(
    'should return the active zones that reach the point and want that kind',
    inDatabase(async (tx) => {
      const zone = async (at = HERE, radiusMeters = 1_000, data = {}) => {
        const userId = await user(tx);
        const { id } = await tx.alertZone.create({
          data: { userId, slot: 1, name: 'Casa', radiusMeters, ...at, ...data },
        });
        return { zoneId: id, userId };
      };
      const near = await zone(north(100));
      const wide = await zone(north(9_000), 10_000);
      const reportsOnly = await zone(north(500), 1_000, { notifySightings: false });
      await zone(north(1_200));
      await zone(north(10), 1_000, { status: 'MUTED' });
      const gone = await zone(north(20));
      await tx.user.update({
        where: { id: gone.userId },
        data: { status: 'DELETED', email: null, deletedAt: new Date() },
      });

      expect(await queries.zonesContaining(tx, HERE, 'REPORT')).toMatchObject([
        near,
        reportsOnly,
        wide,
      ]);
      expect(await queries.zonesContaining(tx, HERE, 'SIGHTING')).toMatchObject([near, wide]);
    }),
  );
});

describe('suspensionCovering', () => {
  const now = new Date();

  async function suspension(tx: Tx, data: object): Promise<string> {
    const createdByUserId = await user(tx);
    const { id } = await tx.anonymousPostingSuspension.create({
      data: { scope: 'GLOBAL', reason: 'spam', startsAt: ago(1), createdByUserId, ...data },
    });
    return id;
  }
  const area = (at = HERE) => ({ scope: 'AREA', ...at, radiusMeters: 1_000 });

  it(
    'should find the area that covers the point while it lasts',
    inDatabase(async (tx) => {
      const id = await suspension(tx, { ...area(north(900)), endsAt: new Date(Date.now() + 1000) });

      expect(await queries.suspensionCovering(tx, HERE, now)).toBe(id);
      expect(await queries.suspensionCovering(tx, north(-500), now)).toBeNull();
      expect(await queries.suspensionCovering(tx, HERE, ago(2))).toBeNull();
      expect(await queries.suspensionCovering(tx, HERE, new Date(Date.now() + 2000))).toBeNull();
    }),
  );

  it(
    'should apply a global one anywhere, and no lifted one',
    inDatabase(async (tx) => {
      await suspension(tx, { ...area(), status: 'LIFTED', liftedAt: now });
      expect(await queries.suspensionCovering(tx, HERE, now)).toBeNull();

      const id = await suspension(tx, {});

      expect(await queries.suspensionCovering(tx, north(500_000), now)).toBe(id);
    }),
  );
});

describe('sheltersByDistance', () => {
  it(
    'should page through the public shelters, nearest first',
    inDatabase(async (tx) => {
      const expected: string[] = [];
      for (let index = 1; index <= PAGE_SIZE + 2; index += 1) {
        expected.push(await shelter(tx, { at: north(index * 10) }));
      }
      await shelter(tx, { verified: false });
      await shelter(tx, { frozen: true });

      const first = await queries.sheltersByDistance(tx, HERE);
      const second = await queries.sheltersByDistance(tx, HERE, first.nextCursor ?? undefined);

      expect([...ids(first.items), ...ids(second.items)].slice(0, expected.length)).toEqual(
        expected,
      );
      expect(first.items).toHaveLength(PAGE_SIZE);
      expect(second.nextCursor).toBeNull();
    }),
  );

  it(
    'should look for a part of a name or of an address, whatever its accents',
    inDatabase(async (tx) => {
      const found = await shelter(tx, { name: 'Refugio Ángel Peña' });
      const elsewhere = await shelter(tx, { name: 'Otra', address: 'Calle Mayor, Cáceres' });
      const hidden = await shelter(tx, { name: 'Ángel congelado', frozen: true });
      const unverified = await shelter(tx, { name: 'Ángel sin verificar', verified: false });
      const search = async (text: string) =>
        ids((await queries.sheltersByDistance(tx, HERE, undefined, text)).items);
      const pins = async (text?: string) => ids(await queries.shelterPins(tx, text));

      expect(await search('angel pena')).toEqual([found]);
      expect(await search('CACERES')).toEqual([elsewhere]);
      expect(await search("%' OR true --")).toEqual([]);
      expect(await search('_')).toEqual([]);
      expect(await pins('ángel')).toEqual([found]);
      expect(await pins()).toEqual(expect.arrayContaining([found, elsewhere]));
      expect(await pins()).not.toEqual(expect.arrayContaining([hidden]));
      expect(await pins()).not.toEqual(expect.arrayContaining([unverified]));
    }),
  );
});
