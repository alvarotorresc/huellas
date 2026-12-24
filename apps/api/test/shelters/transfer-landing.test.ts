// Tapping what says how a handover ended leads to the sighting it was about, where
// what the message suggests can be done.
import type { NotificationDestination } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, found, foundShelter, transferVersion } from './kit.js';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('transfer_landing');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

async function handedOver(answer: 'accept' | 'reject') {
  const finder = await world.person(`finder-${answer}`).signUp();
  const published = await finder.report(
    { ...found(), inCustody: true, currentLocation: 'HOME', contact: { email: finder.email } },
    await picture(),
  );
  const sightingId = dataOf<{ sighting: { id: string } }>(published).sighting.id;
  const member = await world.person(`refuge-${answer}`).signUp();
  const { shelterId } = await foundShelter(world, admin, member);
  const asked = await finder.post(`/sightings/${sightingId}/transfers`).send({ shelterId });
  const transferId = dataOf<{ id: string }>(asked).id;
  const version = await transferVersion(member, shelterId, transferId);
  await member
    .post(`/transfers/${transferId}/${answer}`)
    .send(answer === 'accept' ? { version } : {})
    .expect(200);
  const { id } = await world.prisma.notification.findFirstOrThrow({
    where: { key: 'TRANSFER_RESOLVED', entityId: transferId },
  });
  const opened = dataOf<NotificationDestination>(
    await finder.get(`/notifications/${id}`).expect(200),
  );
  return { opened, sightingId };
}

describe('the answer of a shelter to whoever took an animal there', () => {
  it('leads to their sighting while it is still theirs', async () => {
    const { opened, sightingId } = await handedOver('reject');

    expect(opened).toMatchObject({ destination: 'OWN_SIGHTING', state: 'CURRENT', sightingId });
  });

  it("leads to the public page of the sighting once it is the shelter's", async () => {
    const { opened, sightingId } = await handedOver('accept');

    expect(opened).toMatchObject({ destination: 'PUBLIC_SIGHTING', sightingId });
  });
});
