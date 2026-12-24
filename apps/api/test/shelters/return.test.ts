// An animal given back to whoever brought it, when its shelter lost its
// verification: they are told, and can act on their sighting again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publishSeen } from '../admin/kit.js';
import { asSighter, tokenIn } from '../clocks/kit.js';
import { createWorld, dataOf, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter, transferVersion } from './kit.js';

let world: World;
let admin: Person;
let lucia: Person;

beforeAll(async () => {
  world = await createWorld('shelter_return');
  admin = await administrator(world);
  lucia = await world.person('lucia').signUp();
});

afterAll(() => world.close());

describe('giving an animal back to whoever brought it', () => {
  it('should tell them, with a link that works again', async () => {
    const { shelterId, requestId } = await foundShelter(world, admin, lucia);
    const finder = world.person('nora');
    const published = await publishSeen(finder, {
      inCustody: true,
      currentLocation: 'HOME',
    });
    const { id } = published.sighting;
    await asSighter(finder.post(`/sightings/${id}/transfers`), published.sightingToken)
      .send({ shelterId })
      .expect(201);
    const [transfer] = await world.prisma.transfer.findMany({ where: { sightingId: id } });
    const version = await transferVersion(lucia, shelterId, transfer!.id);
    await lucia.post(`/transfers/${transfer!.id}/accept`).send({ version }).expect(200);
    await admin
      .post(`/admin/verification-requests/${requestId}/revoke`)
      .send({ reason: 'No longer a shelter' })
      .expect(200);
    await world.deliver();

    await admin
      .post(`/admin/cases/HELD_SIGHTING/${id}/resolve`)
      .send({ action: 'RETURN', note: 'Spoke to the refuge by phone' })
      .expect(204);
    const mails = await world.deliver();

    expect(summary(mails)).toEqual(['TRANSFER_RESOLVED → nora']);
    expect(mails[0]!.subject).toBe('El aviso vuelve a estar a tu nombre');
    expect(mails[0]!.text).toContain('Refugio Ribera');
    const exchanged = await finder
      .post('/auth/sighting-link/exchange')
      .send({ token: tokenIn(mails, 's') })
      .expect(200);
    const { sightingToken } = dataOf<{ sightingToken: string }>(exchanged);
    await asSighter(finder.post(`/sightings/${id}/renew`), sightingToken).expect(200);
  });
});
