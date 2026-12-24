// Whoever saw the animal is the only check on a false «it is mine», so what a
// confirmation says it can do has to be doable from wherever it is read, also
// when it arrives as a push.
import { randomUUID } from 'node:crypto';
import type { FinderContact, NotificationDestination, OwnerMatch } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Person as Reporter } from '../../src/common/testing/reports-app.js';
import { publishedReport } from '../../src/common/testing/reports-fixtures.js';
import { alertsOf } from '../../src/digest/testing/alerts.js';
import type { Listener } from '../../src/digest/testing/alerts.js';
import { createPushApp } from '../../src/push/testing/app.js';
import type { Person, PushApp } from '../../src/push/testing/app.js';

let world: PushApp;

beforeAll(async () => {
  world = await createPushApp('confirmation_push');
});
afterAll(() => world.close());

const DOG = { colors: ['BROWN', 'WHITE'], size: 'MEDIUM' };
const body = <Data>(response: { body: unknown }) => (response.body as { data: Data }).data;
const TOKEN = /\/e#(c\.[\da-f-]{36}\.[\w-]+)/;
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

/** A finder with a browser, whose sighting a family then says is their dog. */
async function confirmed({ pushWorks = true } = {}) {
  const alerts = alertsOf(world);
  const at = { lat: 39.47, lng: -0.37 };
  const owner = await world.person();
  const report = await publishedReport(owner as unknown as Reporter, {
    location: { ...at, source: 'DEVICE' },
    ...DOG,
  });
  const person = await world.person();
  const finder: Listener = { ...person, browser: await world.subscribe(person) };
  // Also with an address left on the sighting, the push takes the place of the email.
  const { sighting } = await alerts.sighting(
    at,
    { ...DOG, contact: { email: finder.email } },
    finder,
  );
  if (!pushWorks) world.push.refuse(finder.browser.endpoint, { status: 410 });

  const matches = body<OwnerMatch[]>(
    await owner.as(owner.client.get(`/api/v1/lost-reports/${report.id}/matches`)).expect(200),
  );
  const match = matches.find((each) => each.sighting.id === sighting.id)!;
  await owner
    .as(owner.client.post(`/api/v1/matches/${match.id}/decision`))
    .set('Idempotency-Key', randomUUID())
    .send({ status: 'ACCEPTED' })
    .expect(200);
  await world.dispatch(inMinutes(1));
  await world.dispatch(inMinutes(30));
  return { finder, sightingId: sighting.id };
}

const view = async (finder: Person, token: string) =>
  body<FinderContact>(
    await finder.client.post('/api/v1/contact-requests/view').send({ token }).expect(200),
  );

const undo = async (finder: Person, token: string) =>
  body<FinderContact>(
    await finder.client.post('/api/v1/contact-requests/undo').send({ token }).expect(200),
  );

describe('a confirmation that arrives as a push', () => {
  it('can be taken back and reported by whoever it was for, once they open it', async () => {
    const { finder, sightingId } = await confirmed();
    const pushed = alertsOf(world).heard(finder).at(-1)! as unknown as {
      notificationId: string;
      url: string;
      actions: string;
    };
    const path = `/api/v1/notifications/${pushed.notificationId}`;
    // The way out is a button that opens the same screen: it takes nothing back.
    expect(JSON.parse(pushed.actions)).toContainEqual({ title: 'No me fío', url: pushed.url });
    // The push itself answers nothing: it crosses other services and a lock screen.
    expect(JSON.stringify(pushed)).not.toMatch(/c\.[\da-f-]{36}\./);
    await finder.client.get(path).expect(401);

    const opened = body<NotificationDestination>(
      await finder.as(finder.client.get(path)).expect(200),
    );
    expect(await view(finder, opened.contactToken!)).toMatchObject({
      confirmed: true,
      canUndo: true,
    });
    expect(await undo(finder, opened.contactToken!)).toMatchObject({
      confirmed: false,
      canUndo: false,
    });
    const sighting = await world.prisma.sighting.findUniqueOrThrow({ where: { id: sightingId } });
    expect(sighting.status).toBe('ACTIVE');
    expect(await world.prisma.complaint.count()).toBeGreaterThan(0);
  });

  it('keeps the way to take it back in the email sent when the push cannot arrive', async () => {
    const { finder } = await confirmed({ pushWorks: false });

    const mail = world.mails.find(
      (each) => each.to.includes(finder.email) && each.subject.includes('es el animal que viste'),
    )!;
    const token = TOKEN.exec(mail.text)?.[1];
    expect(token, mail.text).toBeDefined();
    expect((await view(finder, token!)).canUndo).toBe(true);
  });
});
