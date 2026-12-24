// A thousand people listening to the same place, and two processes delivering to
// them at once.
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { completeDraft, publish } from '../common/testing/reports-fixtures.js';
import type { Person as Reporter } from '../common/testing/reports-app.js';
import { NotificationDispatcher } from '../notifications/dispatcher.js';
import { createPushApp, secondProcess } from '../push/testing/app.js';
import type { PushApp } from '../push/testing/app.js';
import { ZoneFanout } from '../zones/zone-fanout.js';
import { ZoneAlertLoop } from './zone-alerts.loop.js';

const PEOPLE = 1000;
const PLACE = { lat: 38.91612, lng: -6.34366 };

let world: PushApp;
let other: { app: NestExpressApplication };

beforeAll(async () => {
  world = await createPushApp('scale');
  other = await secondProcess(world);
}, 120_000);
afterAll(async () => {
  await other.app.close();
  await world.close();
}, 60_000);

/** `PEOPLE` with a subscribed browser and a zone around the place. */
async function listeners(): Promise<void> {
  const browser = world.push.browser();
  const ids = Array.from({ length: PEOPLE }, () => randomUUID());
  await world.prisma.user.createMany({
    data: ids.map((id) => ({ id, email: `listener-${id}@example.test` })),
  });
  await world.prisma.deviceSession.createMany({
    data: ids.map((userId) => ({
      userId,
      tokenHash: randomUUID(),
      platform: 'WEB',
      pushChannel: 'WEB_PUSH',
      pushCredential: { endpoint: `${browser.endpoint}-${userId}`, ...browser.keys },
      expiresAt: new Date(Date.now() + 86_400_000),
    })),
  });
  await world.prisma.alertZone.createMany({
    data: ids.map((userId) => ({ userId, slot: 1, name: 'Casa', ...PLACE, radiusMeters: 2000 })),
  });
}

/** How long publishing one report takes, and when it was done. */
async function publishOne(): Promise<number> {
  const owner = (await world.person()) as unknown as Reporter;
  const draft = await completeDraft(owner, { location: { ...PLACE, source: 'DEVICE' } });
  const start = performance.now();
  await publish(owner, draft.id).expect(200);
  return performance.now() - start;
}

const timed = async (work: () => Promise<unknown>) => {
  const start = performance.now();
  await work();
  return Math.round(performance.now() - start);
};

describe('a thousand people in the same zone', { timeout: 240_000 }, () => {
  it('should not slow publishing down, and each should hear once from two processes', async () => {
    const alone = await publishOne();
    await world.app.get(ZoneAlertLoop).run();
    await listeners();

    const crowded = await publishOne();

    const due = () => new Date(Date.now() + 1000);
    const both = [world.app, other.app];
    const fanned = await timed(() => world.app.get(ZoneFanout).run());
    process.stdout.write(`fanout ${fanned} ms\n`);
    const matched = await timed(() =>
      Promise.all(both.map((app) => app.get(ZoneAlertLoop).run(new Date()))),
    );
    const sent = await timed(() =>
      Promise.all(
        both.map(async (app) => {
          while ((await app.get(NotificationDispatcher).dispatchDue(due())) > 0);
        }),
      ),
    );
    process.stdout.write(
      `publishing: ${Math.round(alone)} ms alone, ${Math.round(crowded)} ms with ${PEOPLE}; ` +
        `matching and queuing: ${matched} ms; sending: ${sent} ms\n`,
    );

    // Far below what writing a thousand rows would add.
    expect(crowded).toBeLessThan(alone + 500);
    expect(await world.prisma.zoneAlert.count()).toBe(PEOPLE);
    expect(await world.prisma.zoneFanout.count()).toBe(0);
    expect(await world.prisma.notification.count({ where: { status: 'SENT' } })).toBe(PEOPLE);
    expect(await world.prisma.notification.count()).toBe(PEOPLE);
    expect(new Set(world.push.web.map((request) => request.path)).size).toBe(PEOPLE);
    expect(world.push.web).toHaveLength(PEOPLE);
  });
});
