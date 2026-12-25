// The queue with its real worker: what is written in the database gets done without
// anybody calling anything.
import { randomUUID } from 'node:crypto';
import { Injectable, Module } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { publishedReport } from '../common/testing/reports-fixtures.js';
import type { Person as Reporter } from '../common/testing/reports-app.js';
import { alertsOf } from '../digest/testing/alerts.js';
import type { Alerts } from '../digest/testing/alerts.js';
import { createPushApp } from '../push/testing/app.js';
import type { Person, PushApp } from '../push/testing/app.js';
import { JobsWorker } from './jobs.worker.js';

const HOME = { lat: 42.8467, lng: -2.6716 };
const SOON = { timeout: 8000, interval: 50 };

let clockRuns = 0;

@ClockProvider()
@Injectable()
class CountingClock implements Clock {
  run(): Promise<void> {
    clockRuns += 1;
    return Promise.resolve();
  }
}

@Module({ providers: [CountingClock] })
class CountingClockModule {}

let world: PushApp;
let alerts: Alerts;
let worker: JobsWorker;

beforeAll(async () => {
  world = await createPushApp('jobs', { imports: [{ module: CountingClockModule }] });
  alerts = alertsOf(world);
  worker = world.app.get(JobsWorker);
}, 60_000);
afterAll(() => world.close());

const reminder = (person: Person, reportId: string, notBefore?: Date) =>
  world.prisma.$transaction((tx) =>
    world.app.get<NotificationPort>(NOTIFICATION_PORT).notify(tx, {
      key: 'REPORT_REMINDER',
      recipient: { userId: person.userId },
      entity: { type: 'LOST_REPORT', id: reportId },
      occurrence: randomUUID(),
      params: { variant: 'first' },
      ...(notBefore && { notBefore }),
    }),
  );
const mailsTo = (person: Person) => world.mails.filter((mail) => mail.to.includes(person.email));
const report = async () => {
  const owner = await world.person();
  const { id, code } = await publishedReport(owner as unknown as Reporter, {
    location: { ...HOME, source: 'DEVICE' },
  });
  return { owner, id, code: code! };
};
const jobs = () =>
  world.prisma.$queryRaw<{ name: string; state: string }[]>`
    SELECT name, state::text AS state FROM queue.jobs`;

describe('the jobs of the API', () => {
  it('should not start by themselves in tests', async () => {
    const { owner, id } = await report();
    await reminder(owner, id);

    expect((await jobs()).map(({ state }) => state)).not.toContain('completed');
    expect(clockRuns).toBe(0);
    expect(mailsTo(owner)).toEqual([]);
  });

  it('should leave no job for a change that is undone', async () => {
    const { owner, id } = await report();
    const before = (await jobs()).length;

    const undone = world.prisma.$transaction(async (tx) => {
      await world.app.get<NotificationPort>(NOTIFICATION_PORT).notify(tx, {
        key: 'REPORT_REMINDER',
        recipient: { userId: owner.userId },
        entity: { type: 'LOST_REPORT', id },
        occurrence: randomUUID(),
        params: { variant: 'first' },
      });
      throw new Error('changed my mind');
    });

    await expect(undone).rejects.toThrow('changed my mind');
    expect(await jobs()).toHaveLength(before);
  });

  describe('once started', () => {
    beforeAll(() => worker.start());

    it('should run the clocks at once, for what fell due while it was stopped', async () => {
      await vi.waitFor(() => expect(clockRuns).toBe(1), SOON);
    });

    it('should send a message in a moment, and one for later at its time', async () => {
      const { owner, id } = await report();

      await reminder(owner, id);
      await vi.waitFor(() => expect(mailsTo(owner)).toHaveLength(1), SOON);

      const due = Date.now() + 2500;
      await reminder(owner, id, new Date(due));
      await vi.waitFor(() => expect(mailsTo(owner)).toHaveLength(2), SOON);
      expect(Date.now()).toBeGreaterThanOrEqual(due);
    });

    it('should tell the neighbours of what is published', async () => {
      const neighbour = await alerts.listener(HOME);

      await alerts.loss(HOME, 'Kira');

      await vi.waitFor(() => expect(alerts.heard(neighbour)).toHaveLength(1), SOON);
      expect(alerts.heard(neighbour)[0]!.title).toBe('Kira se ha perdido cerca de ti');
    });

    it('should come back for the email of a push that nobody confirmed', async () => {
      const { owner, code } = await report();
      await world.subscribe(owner);
      await alerts.sighting(HOME, { fromReportCode: code });
      const pushed = () =>
        world.prisma.notification.findFirstOrThrow({
          where: { recipientUserId: owner.userId, critical: true, channel: 'PUSH' },
        });
      await vi.waitFor(async () => expect((await pushed()).status).toBe('SENT'), SOON);
      expect(mailsTo(owner)).toEqual([]);

      // The three minutes, cut short.
      await world.prisma.notification.update({
        where: { id: (await pushed()).id },
        data: { fallbackDueAt: new Date(Date.now() + 500) },
      });

      await vi.waitFor(() => expect(mailsTo(owner)).toHaveLength(1), SOON);
    });

    it('should stop with the application, and leave the rest in the queue', async () => {
      await worker.onModuleDestroy();
      const { owner, id } = await report();
      await reminder(owner, id);

      await new Promise((resolve) => setTimeout(resolve, 1500));

      expect(mailsTo(owner)).toEqual([]);
      expect((await jobs()).filter(({ state }) => state === 'pending').length).toBeGreaterThan(0);
    });
  });
});
