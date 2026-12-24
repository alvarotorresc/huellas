import { randomUUID } from 'node:crypto';
import { keepsSightingAlive } from '@huellas/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { MATCHING_PORT } from '../common/ports/matching.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import type { Tx } from '../common/ports/tx.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { PrismaService } from '../database/prisma.service.js';
import { PostgisGeoQueries } from '../geo/postgis-geo-queries.js';
import { ApplyFieldsService } from '../matches/apply-fields.service.js';
import { OwnerMatches } from '../matches/owner-matches.service.js';
import { PendingMatchingClock } from './pending-matching.clock.js';
import { MATCHING_BUDGET_MS, MatchingOutOfTime } from './suggestions.service.js';
import { ago, north, World } from './testing/world.js';

// The real geographic queries, which a test can make slow.
let delay: ((tx: Tx) => Promise<unknown>) | undefined;
const geo = new PostgisGeoQueries();
const slowable: Pick<GeoQueries, 'reportsNear' | 'sightingsNear' | 'similarSightings'> = {
  reportsNear: async (tx, id) => {
    await delay?.(tx);
    return geo.reportsNear(tx, id);
  },
  sightingsNear: async (tx, id) => {
    await delay?.(tx);
    return geo.sightingsNear(tx, id);
  },
  similarSightings: (tx, id) => geo.similarSightings(tx, id),
};

// A database of its own: these rows would be in the way of tests that count them.
let database: IsolatedDatabase;
let test: TestApp;
let prisma: PrismaService;
let matching: MatchingPort;
let records: MatchPort;
let world: World;

beforeAll(async () => {
  database = await createIsolatedDatabase('matching');
  test = await createTestApp({
    overrides: [[GEO_QUERIES, slowable]],
    env: { DATABASE_URL: database.url },
  });
  prisma = test.app.get(PrismaService);
  matching = test.app.get<MatchingPort>(MATCHING_PORT);
  records = test.app.get<MatchPort>(MATCH_PORT);
});
afterAll(async () => {
  await test.app.close();
  await database.drop();
});
beforeEach(() => {
  delay = undefined;
  world = new World(prisma, test.app.get<ContactCrypto>(CONTACT_CRYPTO));
});

const onReport = (id: string) => prisma.$transaction((tx) => matching.onReport(tx, id));
const onSighting = (id: string) => prisma.$transaction((tx) => matching.onSighting(tx, id));
const matchesOfReport = (lostReportId: string) =>
  prisma.match.findMany({ where: { lostReportId }, orderBy: { createdAt: 'asc' } });
const matchOf = (lostReportId: string, sightingId: string) =>
  prisma.match.findUnique({
    where: { sightingId_lostReportId: { sightingId, lostReportId } },
  });

describe('suggestions of a report', () => {
  it('should suggest what passes the filters and scores enough, with its explanation', async () => {
    const report = await world.report();
    const alike = await world.sighting({ phone: '+34600000001' });
    const left = [
      await world.sighting({ species: 'CAT' }),
      await world.sighting({ at: north(world.here, 30_000) }),
      await world.sighting({ occurredAt: ago(40) }),
      await world.sighting({ authorUserId: report.ownerUserId }),
      await world.sighting({ size: 'LARGE', colors: ['WHITE'], collar: 'NO', collarColor: null }),
      await world.sighting({ status: 'ARCHIVED' }),
    ];

    await onReport(report.id);

    const matches = await matchesOfReport(report.id);
    expect(matches).toMatchObject([
      {
        sightingId: alike,
        origin: 'SUGGESTED',
        status: 'PENDING',
        score: 100,
        pointsInPlay: 60,
        endorsedBySighterAt: null,
        explanation: {
          matched: ['COLORS', 'SIZE', 'COLLAR'],
          distanceBand: 'LT_1',
          timeBand: 'SAME_DAY',
          chip: null,
        },
      },
    ]);
    expect(left.map((id) => matches.some((match) => match.sightingId === id))).not.toContain(true);
    // Nobody has touched it: it neither keeps the sighting alive nor drags it along.
    expect(keepsSightingAlive(matches[0]!)).toBe(false);
  });

  it('should take the same chip from anywhere and list a different one', async () => {
    const report = await world.report({ chipNumber: '941000000000001' });
    const far = await world.sighting({
      at: north(world.here, 200_000),
      occurredAt: ago(200),
      chipNumber: '941000000000001',
      phone: '+34600000001',
    });
    const other = await world.sighting({ chipNumber: '941000000000002' });

    await onReport(report.id);

    expect(await matchOf(report.id, far)).toMatchObject({ score: 100 });
    expect(await matchOf(report.id, other)).toMatchObject({
      score: 25,
      explanation: { chip: 'DIFFERENT' },
    });
    // A different chip is listed and never interrupts anybody.
    expect(await world.messages(other)).toEqual([]);
    expect(await world.messages(far)).toMatchObject([{ key: 'STRONG_MATCH' }]);
  });

  it('should write to nobody from a draft, and once when it is published', async () => {
    const report = await world.report({ status: 'DRAFT', publishedAt: null });
    const sighting = await world.sighting();

    await onReport(report.id);
    expect(await matchOf(report.id, sighting)).toMatchObject({ status: 'PENDING' });
    expect(await world.messages(sighting)).toEqual([]);

    await prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'OPEN', publishedAt: new Date() },
    });
    const before = Date.now();
    await onReport(report.id);
    await onReport(report.id);

    const rows = await prisma.notification.findMany({ where: { entityId: sighting } });
    expect(rows).toMatchObject([
      { key: 'STRONG_MATCH', channel: 'EMAIL', recipientUserId: report.ownerUserId },
    ]);
    // Two minutes for whoever reported to link the pair before the match says it.
    expect(rows[0]!.notBefore.getTime()).toBeGreaterThanOrEqual(before + 2 * 60_000);
  });

  it('should not interrupt with too little to compare', async () => {
    const report = await world.report();
    const sighting = await world.sighting({ collar: null, collarColor: null });

    await onReport(report.id);

    expect(await matchOf(report.id, sighting)).toMatchObject({ score: 70, pointsInPlay: 45 });
    expect(await world.messages(sighting)).toEqual([]);
  });

  it('should score again what nobody has decided, and freeze what somebody has', async () => {
    const report = await world.report();
    const pending = await world.sighting();
    const decided = await world.sighting();
    await onReport(report.id);
    await prisma.match.update({
      where: { sightingId_lostReportId: { sightingId: decided, lostReportId: report.id } },
      data: { status: 'UNSURE' },
    });

    await prisma.lostReport.update({ where: { id: report.id }, data: { size: 'SMALL' } });
    await onReport(report.id);

    expect((await matchOf(report.id, pending))?.score).toBeLessThan(100);
    expect(await matchOf(report.id, decided)).toMatchObject({ status: 'UNSURE', score: 100 });

    // Moved out of reach: the suggestion stays, without a number.
    const away = north(world.here, 60_000);
    await prisma.lostReport.update({
      where: { id: report.id },
      data: { exactLat: away.lat, exactLng: away.lng, publicLat: away.lat, publicLng: away.lng },
    });
    await onReport(report.id);

    expect(await matchOf(report.id, pending)).toMatchObject({ status: 'PENDING', score: null });
    expect(await matchOf(report.id, decided)).toMatchObject({ score: 100 });
  });

  it('should leave alone a draft that says neither where nor when, and a closed report', async () => {
    const draft = await world.report({
      status: 'DRAFT',
      publishedAt: null,
      lostAt: null,
      exactLat: null,
      exactLng: null,
      publicLat: null,
      publicLng: null,
    });
    const closed = await world.report({
      status: 'CLOSED',
      closedAt: new Date(),
      closeReason: 'FOUND',
    });
    await world.sighting();

    await onReport(draft.id);
    await onReport(closed.id);
    await onReport(randomUUID());

    expect(await matchesOfReport(draft.id)).toEqual([]);
    expect(await matchesOfReport(closed.id)).toEqual([]);
  });
});

describe('suggestions of a sighting', () => {
  it('should suggest it to every open report around and to none that is not', async () => {
    const open = await world.report();
    const draft = await world.report({ status: 'DRAFT', publishedAt: null });
    const sighting = await world.sighting();

    await onSighting(sighting);

    expect(await matchOf(open.id, sighting)).toMatchObject({ origin: 'SUGGESTED' });
    expect(await matchOf(draft.id, sighting)).toBeNull();
    expect(await world.messages(sighting)).toMatchObject([
      { key: 'STRONG_MATCH', to: open.ownerUserId },
    ]);
  });

  it('should tell a shelter that a report looks like one of its animals', async () => {
    const report = await world.report();
    const shelterId = await world.shelter();
    const sighting = await world.sighting({ shelterId });

    await onSighting(sighting);
    await onReport(report.id);

    expect(await world.messages(sighting)).toMatchObject([
      { key: 'STRONG_MATCH', to: report.ownerUserId },
      { key: 'SHELTER_REPORT_MATCH', to: shelterId },
    ]);
  });

  it('should not suggest a sighting that another owner has confirmed', async () => {
    const first = await world.report();
    const sighting = await world.sighting({ status: 'CONFIRMED' });
    await world.match(first.id, sighting, { status: 'ACCEPTED' });
    const later = await world.report();

    await onReport(later.id);
    await onSighting(sighting);

    expect(await matchesOfReport(later.id)).toEqual([]);
  });

  it('should ignore a sighting that does not exist', async () => {
    await expect(onSighting(randomUUID())).resolves.toBeUndefined();
  });

  it('should say "linked" and not "it looks alike" when the pair is linked in time', async () => {
    const report = await world.report();
    const sighting = await world.sighting({ phone: '+34600000001' });
    await onSighting(sighting);

    await prisma.$transaction((tx) => records.endorse(tx, sighting, [report.id]));
    await onSighting(sighting);

    const match = (await matchOf(report.id, sighting))!;
    // The suggestion keeps its origin, and now a person stands behind it.
    expect(match.origin).toBe('SUGGESTED');
    expect(keepsSightingAlive(match)).toBe(true);
    expect(await world.messages(sighting)).toEqual([
      { key: 'SIGHTING_LINKED', status: 'PENDING', to: report.ownerUserId },
    ]);
  });
});

describe('adding fields when matching is slow', () => {
  it('should keep what the owner asked for and leave the scoring pending', async () => {
    const report = await world.report();
    const sighting = await world.sighting({ sex: 'MALE' });
    const matchId = await world.match(report.id, sighting, { status: 'ACCEPTED' });
    delay = () => new Promise((done) => setTimeout(done, MATCHING_BUDGET_MS + 100));

    const answer = await test.app
      .get(ApplyFieldsService)
      .apply(report.ownerUserId, matchId, ['sex']);

    expect(answer.sex).toBe('MALE');
    const saved = await prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(saved.matchingPendingAt).not.toBeNull();
  });

  it('should not hide any other failure', async () => {
    const report = await world.report();
    const sighting = await world.sighting({ sex: 'MALE' });
    const matchId = await world.match(report.id, sighting, { status: 'ACCEPTED' });
    delay = () => Promise.reject(new Error('boom'));
    const fields = test.app.get(ApplyFieldsService);

    await expect(fields.apply(report.ownerUserId, matchId, ['sex'])).rejects.toThrow('boom');
  });
});

describe('running out of time', () => {
  const slowDatabase = (tx: Tx) =>
    tx.$queryRaw`SELECT pg_sleep(${MATCHING_BUDGET_MS / 1000 + 1})::text`;
  const slowCode = () => new Promise((done) => setTimeout(done, MATCHING_BUDGET_MS + 100));

  it.each([
    ['the database', slowDatabase],
    ['the scoring', slowCode],
  ])('should say so for a report when %s is slow, and finish it later', async (_name, slow) => {
    const report = await world.report();
    const sighting = await world.sighting();
    delay = slow;

    await prisma.$transaction(
      async (tx) => {
        await tx.lostReport.update({ where: { id: report.id }, data: { name: 'Published' } });
        await expect(matching.onReport(tx, report.id)).rejects.toBeInstanceOf(MatchingOutOfTime);
        // The transaction still works, and the statement timeout is back to normal.
        await tx.$queryRaw`SELECT pg_sleep(0.01)::text`;
      },
      { timeout: 10_000 },
    );

    const saved = await prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(saved).toMatchObject({ name: 'Published' });
    expect(saved.matchingPendingAt).not.toBeNull();
    expect(await matchesOfReport(report.id)).toEqual([]);

    delay = undefined;
    await test.app.get(PendingMatchingClock).run(new Date());

    expect(await matchOf(report.id, sighting)).not.toBeNull();
    expect(await prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } })).toMatchObject({
      matchingPendingAt: null,
    });
  });

  it('should not throw for a sighting, which is published in the same transaction', async () => {
    const report = await world.report();
    const sighting = await world.sighting();
    delay = slowCode;

    await prisma.$transaction(
      async (tx) => {
        await expect(matching.onSighting(tx, sighting)).resolves.toBeUndefined();
        await tx.$queryRaw`SELECT pg_sleep(0.01)::text`;
      },
      { timeout: 10_000 },
    );
    expect(
      (await prisma.sighting.findUniqueOrThrow({ where: { id: sighting } })).matchingPendingAt,
    ).not.toBeNull();

    delay = undefined;
    await test.app.get(PendingMatchingClock).run(new Date());

    expect(await matchOf(report.id, sighting)).not.toBeNull();
  });

  it('should leave pending only the one that fails', async () => {
    const failing = await world.report({ matchingPendingAt: ago(1) });
    delay = () => Promise.reject(new Error('boom'));

    await test.app.get(PendingMatchingClock).run(new Date());

    expect(
      (await prisma.lostReport.findUniqueOrThrow({ where: { id: failing.id } })).matchingPendingAt,
    ).not.toBeNull();
    expect(test.logs.join('')).toContain('Scoring left for the next run');
    delay = undefined;
    await test.app.get(PendingMatchingClock).run(new Date());
  });

  it('should pass on any other failure', async () => {
    const report = await world.report();
    delay = () => Promise.reject(new Error('boom'));

    await expect(onReport(report.id)).rejects.toThrow('boom');
  });
});

describe('what a draft is shown', () => {
  it('should leave out what was seen before the loss, past the doubt about the hour', async () => {
    const report = await world.report({ status: 'DRAFT', publishedAt: null });
    const earlier = await world.sighting({ occurredAt: ago(10) });
    const justBefore = await world.sighting({ occurredAt: ago(3) });
    await onReport(report.id);
    const list = () => test.app.get(OwnerMatches).ofReport(report.ownerUserId, report.id);
    const seen = async () => (await list()).map((match) => match.sighting.id).sort();
    expect(await seen()).toEqual([earlier, justBefore].sort());

    // They go back and say that it was lost an hour ago, not yesterday.
    await prisma.lostReport.update({ where: { id: report.id }, data: { lostAt: ago(1) } });
    await onReport(report.id);

    // Two hours before may still be it: nobody knows the hour that well.
    expect(await seen()).toEqual([justBefore]);

    await prisma.lostReport.update({ where: { id: report.id }, data: { lostAt: ago(24) } });
    await onReport(report.id);
    expect(await seen()).toEqual([earlier, justBefore].sort());
  });
});
