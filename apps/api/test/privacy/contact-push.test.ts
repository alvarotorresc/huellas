// The question about a contact that arrives as a push. It crosses push services and
// stays on a lock screen, so it must not carry what answers it: the application
// asks for that once the account it was for has opened it.
import { randomUUID } from 'node:crypto';
import type { FinderContact, NotificationDestination, OwnerMatch } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Person as Reporter } from '../../src/common/testing/reports-app.js';
import { publishedReport } from '../../src/common/testing/reports-fixtures.js';
import { alertsOf } from '../../src/digest/testing/alerts.js';
import type { Heard, Listener } from '../../src/digest/testing/alerts.js';
import { createPushApp } from '../../src/push/testing/app.js';
import type { Person, PushApp } from '../../src/push/testing/app.js';

let world: PushApp;

beforeAll(async () => {
  world = await createPushApp('contact_push');
});
afterAll(() => world.close());

const DOG = { colors: ['BROWN', 'WHITE'], size: 'MEDIUM' };
const body = <Data>(response: { body: unknown }) => (response.body as { data: Data }).data;

/** A finder with a browser, who left a phone and no address on the sighting. */
async function askedByPush() {
  const alerts = alertsOf(world);
  const at = { lat: 39.47, lng: -0.37 };
  const owner = await world.person();
  const report = await publishedReport(owner as unknown as Reporter, {
    location: { ...at, source: 'DEVICE' },
    ...DOG,
  });
  const finder: Listener = await (async () => {
    const person = await world.person();
    return { ...person, browser: await world.subscribe(person) };
  })();
  const seen = async (author: Person, phone: string) =>
    await alerts.sighting(at, { ...DOG, contact: { phone } }, author);

  const accept = async (sightingId: string) => {
    const matches = body<OwnerMatch[]>(
      await owner.as(owner.client.get(`/api/v1/lost-reports/${report.id}/matches`)).expect(200),
    );
    const match = matches.find((each) => each.sighting.id === sightingId)!;
    await owner
      .as(owner.client.post(`/api/v1/matches/${match.id}/decision`))
      .set('Idempotency-Key', randomUUID())
      .send({ status: 'ACCEPTED' })
      .expect(200);
  };
  // The first contact of the month is shown at once; the next one is asked for.
  await accept((await seen(await world.person(), '+34622000001')).sighting.id);
  await accept((await seen(finder, '+34622000002')).sighting.id);
  await alerts.run();

  const pushed = alerts.heard(finder).at(-1) as Heard & { url: string };
  return { finder, pushed };
}

describe('the question that goes by push', () => {
  it('should carry a link that answers nothing, and give the token to whom it is for', async () => {
    const { finder, pushed } = await askedByPush();
    const path = `/api/v1/notifications/${pushed.notificationId}`;

    expect(pushed.url.endsWith(`/n/${pushed.notificationId}`)).toBe(true);
    expect(JSON.stringify(pushed)).not.toMatch(/c\.[\da-f-]{36}\./);

    const opened = body<NotificationDestination>(
      await finder.as(finder.client.get(path)).expect(200),
    );
    expect(opened.contactToken).toMatch(/^c\./);
    const view = body<FinderContact>(
      await finder.client
        .post('/api/v1/contact-requests/view')
        .send({ token: opened.contactToken })
        .expect(200),
    );
    expect(view.canAnswer).toBe(true);

    const other = await world.person();
    await other.as(other.client.get(path)).expect(404);
    await finder.client.get(path).expect(401);
  });
});
