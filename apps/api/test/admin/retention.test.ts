// Every period after which something is deleted, each with what must still be
// there the day before.
import { randomUUID } from 'node:crypto';
import { publicPoint } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MATCH_PORT } from '../../src/common/ports/match.port.js';
import type { MatchPort } from '../../src/common/ports/match.port.js';
import { PHOTO_STORAGE } from '../../src/common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../../src/common/ports/photo-storage.port.js';
import { DISK_PROBE } from '../../src/system-flags/spend.config.js';
import { createWorld } from '../journeys/world.js';
import type { World } from '../journeys/world.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
const monthsAgo = (months: number) => {
  const date = new Date(now);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date;
};
const disk = { percent: 20 };

let world: World;
let ownerId: string;

beforeAll(async () => {
  world = await createWorld('retention', [
    [DISK_PROBE, () => Promise.resolve({ used: disk.percent, capacity: 100 })],
  ]);
  ownerId = (await user()).id;
});

afterAll(async () => {
  await world.close();
});

const user = () => world.prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });

const place = { lat: 41.65, lng: -0.88 };
const zone = publicPoint(place);
const located = {
  exactLat: place.lat,
  exactLng: place.lng,
  publicLat: zone.lat,
  publicLng: zone.lng,
};

type Ending = 'ACTIVE' | 'CLOSED' | 'ARCHIVED' | 'WITHDRAWN';

/** A sighting with a contact and an edit link, ended when it says. */
async function sighting(status: Ending, ended = now) {
  const { id } = await world.prisma.sighting.create({
    data: {
      ...located,
      species: 'DOG',
      inCustody: false,
      occurredAt: monthsAgo(40),
      publishedAt: monthsAgo(40),
      status,
      ...(status === 'CLOSED' && { closedAt: ended, closeCause: 'AUTHOR' }),
      ...(status === 'ARCHIVED' && { archivedAt: ended }),
      ...(status === 'WITHDRAWN' && { withdrawnAt: ended, statusBeforeWithdrawal: 'ACTIVE' }),
      contact: {
        create: { emailCiphertext: Buffer.from('x'), emailDigest: randomUUID(), keyVersion: 1 },
      },
      magicLinks: { create: {} },
    },
  });
  return id;
}

async function report(status: 'OPEN' | 'ARCHIVED' | 'WITHDRAWN' | 'CLOSED', ended = now) {
  const animal = await world.prisma.animal.create({ data: { species: 'DOG', status: 'LOST' } });
  const { id } = await world.prisma.lostReport.create({
    data: {
      ...located,
      animalId: animal.id,
      ownerUserId: ownerId,
      species: 'DOG',
      status,
      lostAt: monthsAgo(40),
      publishedAt: monthsAgo(40),
      ...(status === 'ARCHIVED' && { archivedAt: ended }),
      ...(status === 'WITHDRAWN' && { withdrawnAt: ended }),
      ...(status === 'CLOSED' && { closedAt: ended, closeReason: 'FOUND' }),
    },
  });
  return id;
}

async function photoOf(owner: { sightingId: string } | { lostReportId: string }) {
  const storageKey = randomUUID().replaceAll('-', '');
  await world.app.get<PhotoStorage>(PHOTO_STORAGE).put(storageKey, 'thumb', Buffer.from('p'));
  await world.prisma.photo.create({
    data: { ...owner, position: 1, storageKey, width: 1, height: 1, byteSize: 1 },
  });
  return storageKey;
}

const contacts = async (ids: string[]) =>
  Promise.all(
    ids.map((sightingId) => world.prisma.sightingContact.count({ where: { sightingId } })),
  );

describe('the contact left with a sighting', () => {
  it('should go thirty days after the sighting stops being alive', async () => {
    const kept = [
      await sighting('ACTIVE'),
      await sighting('CLOSED', daysAgo(29)),
      await sighting('ARCHIVED', daysAgo(29)),
      await sighting('WITHDRAWN', daysAgo(29)),
    ];
    const gone = [
      await sighting('CLOSED', daysAgo(31)),
      await sighting('ARCHIVED', daysAgo(31)),
      await sighting('WITHDRAWN', daysAgo(31)),
    ];

    await world.runClocks(now);

    expect(await contacts(kept)).toEqual([1, 1, 1, 1]);
    expect(await contacts(gone)).toEqual([0, 0, 0]);
    const links = await world.prisma.magicLink.findMany({
      where: { sightingId: { in: gone }, revokedAt: null },
    });
    expect(links).toEqual([]);
  });

  it('should wait while the report it was archived with can be reopened', async () => {
    const held = async (archivedMonths: number) => {
      const reportId = await report('ARCHIVED', monthsAgo(archivedMonths));
      const id = await sighting('ARCHIVED', monthsAgo(archivedMonths));
      await world.prisma.match.create({
        data: {
          sightingId: id,
          lostReportId: reportId,
          origin: 'PROPOSED_BY_SIGHTER',
          status: 'UNSURE',
        },
      });
      return id;
    };
    const reopenable = await held(11);
    const closedForGood = await held(14);

    await world.runClocks(now);

    expect(await contacts([reopenable, closedForGood])).toEqual([1, 0]);
  });
});

describe('what comes back after its contact was deleted', () => {
  it('should come back as only seen, since nobody can be reached', async () => {
    const id = await sighting('CLOSED', daysAgo(40));
    await world.prisma.sighting.update({
      where: { id },
      data: { inCustody: true, currentLocation: 'HOME', closeCause: 'REPORT_CLOSED' },
    });
    await world.runClocks(now);
    const animal = await world.prisma.animal.create({ data: { species: 'DOG' } });

    await world.prisma.$transaction((tx) =>
      world.app.get<MatchPort>(MATCH_PORT).release(tx, id, animal.id),
    );

    const back = await world.prisma.sighting.findUniqueOrThrow({ where: { id } });
    expect(back).toMatchObject({ status: 'ACTIVE', inCustody: false, currentLocation: null });
  });
});

describe('the phone of the owner of a report', () => {
  it('should go once the report can no longer be brought back', async () => {
    const withPhone = async (status: 'OPEN' | 'ARCHIVED', months: number) => {
      const id = await report(status, monthsAgo(months));
      await world.prisma.lostReport.update({
        where: { id },
        data: { ownerPhoneCiphertext: Buffer.from('x'), ownerPhoneKeyVersion: 1 },
      });
      return id;
    };
    const ids = [
      await withPhone('OPEN', 0),
      await withPhone('ARCHIVED', 11),
      await withPhone('ARCHIVED', 13),
    ];

    await world.runClocks(now);

    const rows = await world.prisma.lostReport.findMany({ where: { id: { in: ids } } });
    const kept = ids.map((id) => rows.find((row) => row.id === id)!.ownerPhoneCiphertext !== null);
    expect(kept).toEqual([true, true, false]);
  });
});

describe('the photos of what was archived or closed', () => {
  it('should go after a year, or after six months once the disk is filling', async () => {
    const storage = world.app.get<PhotoStorage>(PHOTO_STORAGE);
    const recent = await report('ARCHIVED', monthsAgo(7));
    const old = await report('ARCHIVED', monthsAgo(13));
    const keys = {
      open: await photoOf({ lostReportId: await report('OPEN') }),
      recent: await photoOf({ lostReportId: recent }),
      old: await photoOf({ lostReportId: old }),
      closedOld: await photoOf({ sightingId: await sighting('CLOSED', monthsAgo(13)) }),
      reportClosedLately: await photoOf({
        lostReportId: await report('CLOSED', monthsAgo(7)),
      }),
      reportClosedLongAgo: await photoOf({
        lostReportId: await report('CLOSED', monthsAgo(13)),
      }),
    };
    const left = async () => {
      const rows = await world.prisma.photo.findMany({ select: { storageKey: true } });
      return Object.entries(keys)
        .filter(([, key]) => rows.some((row) => row.storageKey === key))
        .map(([name]) => name);
    };

    await world.runClocks(now);
    expect(await left()).toEqual(['open', 'recent', 'reportClosedLately']);
    await expect(storage.get(keys.old, 'thumb')).rejects.toThrow();
    // The record of what happened stays.
    expect(await world.prisma.lostReport.count({ where: { id: old } })).toBe(1);

    disk.percent = 80;
    await world.runClocks(now);
    disk.percent = 20;
    expect(await left()).toEqual(['open']);
  });
});

describe('what was kept to protect people', () => {
  it('should go after two years: withdrawn content', async () => {
    const kept = [await sighting('WITHDRAWN', monthsAgo(23))];
    const gone = await sighting('WITHDRAWN', monthsAgo(25));
    const goneReport = await report('WITHDRAWN', monthsAgo(25));
    const keptReport = await report('WITHDRAWN', monthsAgo(23));

    await world.runClocks(now);

    expect(await world.prisma.sighting.count({ where: { id: { in: [...kept, gone] } } })).toBe(1);
    const reports = await world.prisma.lostReport.findMany({
      where: { id: { in: [goneReport, keptReport] } },
    });
    expect(reports.map(({ id }) => id)).toEqual([keptReport]);
  });

  it('should go after two years: complaints, suspensions and the record', async () => {
    const target = await sighting('ACTIVE');
    const complaint = (months: number) =>
      world.prisma.complaint.create({
        data: {
          sightingId: target,
          reason: 'SPAM',
          status: 'RESOLVED_DISMISSED',
          resolvedAt: monthsAgo(months),
        },
      });
    const suspension = (months: number) =>
      world.prisma.anonymousPostingSuspension.create({
        data: {
          scope: 'GLOBAL',
          status: 'LIFTED',
          reason: 'x',
          startsAt: monthsAgo(months + 1),
          liftedAt: monthsAgo(months),
          createdByUserId: ownerId,
        },
      });
    const logged = (months: number) =>
      world.prisma.adminAuditLog.create({
        data: {
          adminUserId: ownerId,
          action: `AGED_${months}`,
          targetType: 'TEST',
          createdAt: monthsAgo(months),
        },
      });
    for (const months of [23, 25]) {
      await complaint(months);
      await suspension(months);
      await logged(months);
    }

    await world.runClocks(now);

    expect(await world.prisma.complaint.count({ where: { sightingId: target } })).toBe(1);
    expect(await world.prisma.anonymousPostingSuspension.count()).toBe(1);
    const entries = await world.prisma.adminAuditLog.findMany({ where: { targetType: 'TEST' } });
    expect(entries.map(({ action }) => action)).toEqual(['AGED_23']);
  });
});

describe('everything else that has served its time', () => {
  it('should forget addresses and devices', async () => {
    const hit = (days: number) =>
      world.prisma.rateLimitHit.create({
        data: { bucket: 'test', subjectHash: `aged-${days}`, createdAt: daysAgo(days) },
      });
    const device = (expiresAt: Date) =>
      world.prisma.knownDevice.create({
        data: { tokenHash: randomUUID(), emailHash: 'h', expiresAt },
      });
    await hit(29);
    await hit(31);
    await device(daysAgo(1));
    const { id } = await device(daysAgo(-1));

    await world.runClocks(now);

    const hits = await world.prisma.rateLimitHit.findMany({ where: { bucket: 'test' } });
    expect(hits.map(({ subjectHash }) => subjectHash)).toEqual(['aged-29']);
    expect((await world.prisma.knownDevice.findMany()).map((row) => row.id)).toEqual([id]);
  });

  it('should forget who asked to adopt and who was turned down, after a year', async () => {
    const shelter = await world.prisma.shelter.create({
      data: {
        name: 'Refugio',
        kind: 'RESCUE',
        address: 'Calle Sin Nombre',
        lat: place.lat,
        lng: place.lng,
        publicEmail: 'refugio@example.test',
      },
    });
    const animal = await world.prisma.animal.create({
      data: { species: 'CAT', shelterId: shelter.id, status: 'ADOPTION_AVAILABLE' },
    });
    for (const months of [11, 13]) {
      await world.prisma.adoptionInterest.create({
        data: {
          animalId: animal.id,
          shelterId: shelter.id,
          name: 'N',
          email: `m${months}@example.test`,
          createdAt: monthsAgo(months),
        },
      });
      await world.prisma.verificationRequest.create({
        data: {
          requesterUserId: (await user()).id,
          organisationName: `Org ${months}`,
          organisationKind: 'RESCUE',
          address: 'x',
          lat: 0,
          lng: 0,
          contactEmail: 'a@example.test',
          status: 'REJECTED',
          rejectionReason: 'x',
          resolvedAt: monthsAgo(months),
        },
      });
    }

    await world.runClocks(now);

    expect(await world.prisma.adoptionInterest.findMany()).toMatchObject([
      { email: 'm11@example.test' },
    ]);
    expect(await world.prisma.verificationRequest.findMany()).toMatchObject([
      { organisationName: 'Org 11' },
    ]);
  });

  it('should keep of an old message only which report it was about', async () => {
    const sent = (days: number) =>
      world.prisma.notification.create({
        data: {
          key: 'SIGHTING_LINKED',
          critical: true,
          channel: 'EMAIL',
          status: 'SENT',
          sentAt: daysAgo(days),
          dedupeKey: randomUUID(),
          params: { lostReportId: 'a-report', variant: 'x' },
        },
      });
    const recent = await sent(89);
    const old = await sent(91);

    await world.runClocks(now);

    const params = async (id: string) =>
      (await world.prisma.notification.findUniqueOrThrow({ where: { id } })).params;
    expect(await params(recent.id)).toEqual({ lostReportId: 'a-report', variant: 'x' });
    expect(await params(old.id)).toEqual({ lostReportId: 'a-report' });
  });

  it('should forget what was heard through a zone after ninety days', async () => {
    const heard = async (days: number) =>
      world.prisma.zoneAlert.create({
        data: {
          userId: (await user()).id,
          sightingId: await sighting('ACTIVE'),
          distanceMeters: 1,
          handledAt: daysAgo(days),
        },
      });
    const { id } = await heard(89);
    await heard(91);

    await world.runClocks(now);

    expect((await world.prisma.zoneAlert.findMany()).map((row) => row.id)).toEqual([id]);
  });
});
