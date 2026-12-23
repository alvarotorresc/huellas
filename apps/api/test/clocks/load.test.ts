// The clocks under strain: a thousand reports falling due on one day with a daily
// ration of email, two processes at once, a scheduler that was stopped, a renewal
// that meets the archive, and the nights the clocks change.
import { randomUUID } from 'node:crypto';
import { publicPoint } from '@huellas/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockScheduler } from '../../src/clocks/clock-scheduler.js';
import { ENV } from '../../src/config/env.js';
import type { Env } from '../../src/config/env.js';
import { ReportArchiveClock } from '../../src/lost-reports/report-archive.clock.js';
import { ReportReminderClock } from '../../src/lost-reports/report-reminder.clock.js';
import { ReportRenewalService } from '../../src/lost-reports/report-renewal.service.js';
import { NotificationDispatcher } from '../../src/notifications/dispatcher.js';
import { createTestApp } from '../app.js';
import { createWorld } from '../journeys/world.js';
import type { World } from '../journeys/world.js';
import { days, setClock } from './kit.js';

const HOME = { lat: 37.38, lng: -6 };

let world: World;

beforeAll(async () => {
  setClock('2027-02-01T10:00:00+01:00');
  vi.stubEnv('MAIL_DAILY_CAP', '300');
  world = await createWorld('clock_load');
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

beforeEach(async () => {
  await world.prisma.notification.deleteMany();
  await world.prisma.match.deleteMany();
  await world.prisma.sighting.deleteMany();
  await world.prisma.lostReport.deleteMany();
  await world.prisma.animal.deleteMany();
});

/** Open reports published now, each of somebody else, straight into the database. */
async function openReports(count: number) {
  const zone = publicPoint(HOME);
  const rows = Array.from({ length: count }, () => ({
    id: randomUUID(),
    userId: randomUUID(),
    animalId: randomUUID(),
  }));
  await world.prisma.user.createMany({
    data: rows.map(({ userId }) => ({ id: userId, email: `${userId}@example.test` })),
  });
  await world.prisma.animal.createMany({
    data: rows.map(({ animalId }) => ({ id: animalId, species: 'DOG', status: 'LOST' })),
  });
  await world.prisma.animalOwner.createMany({
    data: rows.map(({ animalId, userId }) => ({ animalId, userId })),
  });
  await world.prisma.lostReport.createMany({
    data: rows.map(({ id, userId, animalId }) => ({
      id,
      animalId,
      ownerUserId: userId,
      status: 'OPEN',
      species: 'DOG',
      lostAt: new Date(),
      publishedAt: new Date(),
      locationSource: 'DEVICE',
      exactLat: HOME.lat,
      exactLng: HOME.lng,
      publicLat: zone.lat,
      publicLng: zone.lng,
    })),
  });
  return rows;
}

const clocks = () => world.app.get(ClockScheduler).runAll(new Date());
const messages = (key: 'REPORT_REMINDER' | 'REPORT_ARCHIVED') =>
  world.prisma.notification.findMany({ where: { key } });
const sent = () =>
  world.prisma.notification.count({ where: { key: 'REPORT_REMINDER', status: 'SENT' } });
const dispatch = () => world.app.get(NotificationDispatcher).dispatchDue(new Date());

describe('a thousand reports that fall due on the same day', () => {
  it(
    'should send what the ration allows each day, once to each, and never stop the codes',
    { timeout: 120_000 },
    async () => {
      setClock('2027-02-01T10:00:00+01:00');
      await openReports(1000);
      days(30);

      await clocks();
      await clocks();
      expect(await messages('REPORT_REMINDER')).toHaveLength(1000);

      await dispatch();
      // Four fifths of the three hundred of the day, give or take those in flight.
      const first = await sent();
      expect(first).toBeGreaterThanOrEqual(240);
      expect(first).toBeLessThanOrEqual(243);

      // Looked at again every hour, and still held until tomorrow.
      for (let hour = 12; hour < 18; hour += 2) {
        setClock(`2027-03-03T${hour}:00:00+01:00`);
        await dispatch();
      }
      expect(await sent()).toBe(first);
      // Somebody signing in is not kept waiting behind them.
      await world.person('newcomer').signUp();

      for (let day = 4; day <= 7; day += 1) {
        setClock(`2027-03-0${day}T10:00:00+01:00`);
        const before = await sent();
        await dispatch();
        expect((await sent()) - before).toBeLessThanOrEqual(243);
      }
      expect(await sent()).toBe(1000);
      const recipients = new Set((await messages('REPORT_REMINDER')).map((m) => m.recipientUserId));
      expect(recipients.size).toBe(1000);
    },
  );
});

describe('two processes', () => {
  it('should remind and archive each report once', async () => {
    setClock('2027-02-01T10:00:00+01:00');
    await openReports(15);
    days(30);
    const second = await createTestApp({
      env: { DATABASE_URL: world.app.get<Env>(ENV).DATABASE_URL },
    });
    const other = second.app.get(ReportReminderClock);
    const now = new Date();

    // Also without the lock of the scheduler between them.
    await Promise.all([
      clocks(),
      second.app.get(ClockScheduler).runAll(now),
      world.app.get(ReportReminderClock).run(now),
      other.run(now),
    ]);

    expect(await messages('REPORT_REMINDER')).toHaveLength(15);
    days(60);
    await Promise.all([
      world.app.get(ReportArchiveClock).run(new Date()),
      second.app.get(ReportArchiveClock).run(new Date()),
    ]);
    expect(await messages('REPORT_ARCHIVED')).toHaveLength(15);
    await second.app.close();
  });
});

describe('a renewal that meets the archive', () => {
  it('should end renewed or put away, never half of each', async () => {
    setClock('2027-02-01T10:00:00+01:00');
    const rows = await openReports(30);
    days(90);
    const renewal = world.app.get(ReportRenewalService);

    const [answers] = await Promise.all([
      Promise.allSettled(
        rows.map(({ userId, id }, index) =>
          // Half with the button of the account, half with the link of an email.
          index % 2 ? renewal.renew(userId, id) : renewal.keep(userId, id),
        ),
      ),
      world.app.get(ReportArchiveClock).run(new Date()),
    ]);
    await dispatch();

    for (const [index, { id }] of rows.entries()) {
      const report = await world.prisma.lostReport.findUniqueOrThrow({
        where: { id },
        include: { animal: true },
      });
      const answer = answers[index]!;
      // A tap on the link keeps it, whichever got there first.
      if (index % 2 === 0) expect(answer.status).toBe('fulfilled');
      if (answer.status === 'rejected') {
        expect(answer.reason).toMatchObject({ code: 'REPORT_NOT_OPEN' });
      }
      const renewed = answer.status === 'fulfilled';
      expect([report.status, report.animal.status]).toEqual(
        renewed ? ['OPEN', 'LOST'] : ['ARCHIVED', 'UNRESOLVED'],
      );
      // Nobody is told that what they have just renewed was put away.
      const told = await world.prisma.notification.count({
        where: { key: 'REPORT_ARCHIVED', entityId: id, status: 'SENT' },
      });
      expect(told).toBe(renewed ? 0 : 1);
    }
  });
});

describe('a scheduler that was stopped', () => {
  it('should ask once for what fell due meanwhile, and only the latest question', async () => {
    setClock('2027-02-01T10:00:00+01:00');
    const [old] = await openReports(1);
    days(31);
    const [recent] = await openReports(1);
    // Three days past the second reminder of one and the first of the other.
    days(32);

    await clocks();
    await clocks();

    const queued = await messages('REPORT_REMINDER');
    const about = (id: string) =>
      queued.filter((m) => m.entityId === id).map((m) => (m.params as { variant: string }).variant);
    expect(about(old!.id)).toEqual(['second']);
    expect(about(recent!.id)).toEqual(['first']);
  });

  it('should put away without reminders what is past its ninety days', async () => {
    setClock('2027-02-01T10:00:00+01:00');
    await openReports(1);
    days(93);

    await clocks();

    expect(await messages('REPORT_REMINDER')).toEqual([]);
    expect(await messages('REPORT_ARCHIVED')).toHaveLength(1);
  });
});

describe('the nights the clocks change', () => {
  const dueAt = async (published: string, before: string, at: string) => {
    setClock(published);
    await openReports(1);
    setClock(before);
    await clocks();
    expect(await messages('REPORT_REMINDER')).toEqual([]);
    setClock(at);
    await clocks();
    expect(await messages('REPORT_REMINDER')).toHaveLength(1);
  };

  it('should keep the hour of the day in October, a day of twenty-five hours', async () => {
    await dueAt(
      '2027-10-02T10:00:00+02:00',
      // Thirty times twenty-four hours would already be due.
      '2027-11-01T09:00:00+01:00',
      '2027-11-01T10:00:00+01:00',
    );
  });

  it('should fall an hour later when its time of day does not exist in March', async () => {
    // Half past two, thirty days before the night that skips from two to three.
    await dueAt(
      '2027-02-26T02:30:00+01:00',
      '2027-03-28T01:59:00+01:00',
      '2027-03-28T03:30:00+02:00',
    );
  });
});
