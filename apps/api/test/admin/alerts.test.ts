// What the administrator is told by email: one summary a day, and at once only
// what cannot wait, which no flood can turn into an inbox full of messages.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NOTIFICATION_PORT } from '../../src/common/ports/notification.port.js';
import type { NotificationPort } from '../../src/common/ports/notification.port.js';
import { createWorld } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator } from '../shelters/kit.js';
import { complain, publishSeen } from './kit.js';

const HOUR = 60 * 60 * 1000;

let world: World;
let admin: Person;
/** Sightings whose contact has been read, which makes a scam about them grave. */
let readOnes: string[];

beforeAll(async () => {
  world = await createWorld('alerts');
  admin = await administrator(world);
  readOnes = [];
  for (let i = 0; i < 8; i++) {
    const finder = world.person(`finder-${i}`);
    const { sighting } = await publishSeen(finder);
    await admin
      .post(`/admin/sightings/${sighting.id}/contact-access`)
      .send({ reason: 'Test of the alerts' })
      .expect(200);
    readOnes.push(sighting.id);
  }
  await world.deliver();
});

afterAll(async () => {
  await world.close();
});

beforeEach(() => {
  world.directMails.length = 0;
});

/** What reached the administrator after the clocks ran at `at`. */
async function mailed(at: Date) {
  await world.runClocks(at);
  await world.deliver();
  const mails = world.directMails.filter((mail) => mail.to === admin.name);
  world.directMails.length = 0;
  return mails;
}

const urgent = (mails: { subject: string }[]) =>
  mails.filter((mail) => mail.subject.startsWith('Algo grave'));

const report = async (sightingId: string) => {
  const answer = await complain(world.person('reporter'), { sightingId });
  expect(answer.status).toBe(202);
};

describe('urgent messages', () => {
  it('should not be sent for an ordinary report', async () => {
    const { sighting } = await publishSeen(world.person('plain'));
    await report(sighting.id);
    await world.deliver();

    expect(urgent(await mailed(new Date()))).toEqual([]);
  });

  it('should be sent once for a scam where a contact was read', async () => {
    await report(readOnes[0]!);
    const at = new Date();

    const mails = urgent(await mailed(at));

    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain('Hay 1 asuntos');
    expect(urgent(await mailed(at))).toEqual([]);
  });

  it('should hold everything new for three hours, and then say it in one', async () => {
    const start = Date.now();
    for (const id of readOnes.slice(1)) await report(id);

    for (const later of [1, 2 * HOUR]) {
      expect(urgent(await mailed(new Date(start + later)))).toEqual([]);
    }
    const mails = urgent(await mailed(new Date(start + 3 * HOUR + 60_000)));

    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain('Hay 7 asuntos');
    expect(urgent(await mailed(new Date(start + 7 * HOUR)))).toEqual([]);
  });
});

describe('the daily summary', () => {
  const morning = (days: number, hour: number) => {
    const at = new Date(Date.now() + days * 24 * HOUR);
    at.setUTCHours(hour, 0, 0, 0);
    return at;
  };
  const digests = (mails: { subject: string }[]) =>
    mails.filter((mail) => mail.subject.startsWith('El resumen'));

  it('should be sent once a day, from eight in the morning, with figures only', async () => {
    // Nine or ten in the morning in Madrid, whatever the season.
    const mails = digests(await mailed(morning(2, 8)));
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: admin.name });
    const { text } = mails[0] as { text: string };
    expect(text).toContain('9 avisos denunciados');
    expect(text).not.toContain('@');

    expect(digests(await mailed(morning(2, 9)))).toEqual([]);
    expect(digests(await mailed(morning(2, 20)))).toEqual([]);
    expect(digests(await mailed(morning(3, 2)))).toEqual([]);
    expect(digests(await mailed(morning(3, 8)))).toHaveLength(1);
  });
});

describe('accounts that reach their limit', () => {
  it('should be told about once a day, however many there are', async () => {
    const administratorRow = await world.prisma.user.findFirstOrThrow({ where: { isAdmin: true } });
    const port = world.app.get<NotificationPort>(NOTIFICATION_PORT);
    for (let i = 0; i < 6; i++) {
      await world.prisma.$transaction((tx) =>
        port.notify(tx, {
          key: 'ADMIN_ACCOUNT_FLAGGED',
          recipient: { userId: administratorRow.id },
          entity: { type: 'COMPLAINT', id: randomUUID() },
        }),
      );
    }

    const mails = await world.deliver();

    expect(mails.map((mail) => mail.key)).toEqual(['ADMIN_ACCOUNT_FLAGGED']);
    expect(await world.deliver()).toEqual([]);
  });
});
