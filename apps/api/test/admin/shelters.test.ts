// What a shelter cannot do unseen, and what the administrator can do about one:
// an animal recorded for somebody unreachable, a listing or a whole shelter
// reported, and an account that says everything is theirs.
import { randomUUID } from 'node:crypto';
import type {
  CaseSummary,
  MatchDecisionResult,
  OwnerMatch,
  ShelterAnimal,
  ShelterSighting,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, picture, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import {
  administrator,
  ALL_DOG,
  foundShelter,
  found,
  lose,
  NEARBY,
  takenIn,
} from '../shelters/kit.js';
import { caseOf, cases, complain, publishSeen, resolve, restore } from './kit.js';

const INBOXES = 'hola@ribera.example';

let world: World;
let admin: Person;
let lucia: Person;
let owner: Person;
let shelterId: string;

beforeAll(async () => {
  world = await createWorld('admin_shelters');
  admin = await administrator(world);
  lucia = await world.person('lucia').signUp();
  owner = await world.person('owner').signUp();
  ({ shelterId } = await foundShelter(world, admin, lucia));
});

afterAll(async () => {
  await world.close();
});

/** Left at the shelter by somebody who gave a phone and nothing else. */
async function unreachable() {
  const finder = world.person('phone-only');
  const published = await publishSeen(finder, {
    inCustody: true,
    currentLocation: 'HOME',
    contact: { phone: '+34600555444' },
  });
  return published.sighting.id;
}

const handover = (sightingId: string) =>
  lucia
    .post(`/shelters/${shelterId}/transfers/handover`)
    .set('Idempotency-Key', randomUUID())
    .send({ sightingId, handedOverByNote: 'Somebody left it at the door' });

describe('an animal a shelter records for somebody it cannot reach', () => {
  const recorded: string[] = [];

  it('should wait for the administrator, never in silence', async () => {
    for (let i = 0; i < 2; i++) {
      const id = await unreachable();
      await handover(id).expect(201);
      recorded.push(id);
    }

    const queue = await cases(admin, '?kind=HANDOVER');

    expect(queue.map((item) => item.id).sort()).toEqual([...recorded].sort());
    const detail = await caseOf(admin, 'HANDOVER', recorded[0]!);
    expect(detail.content.texts.handedOverByNote).toBe('Somebody left it at the door');
  });

  it('should be only a few a day', async () => {
    for (let i = 0; i < 3; i++) await handover(await unreachable()).expect(201);

    const refused = await handover(await unreachable());

    expect([refused.status, errorOf(refused).code]).toEqual([429, 'TOO_MANY_REQUESTS']);
    await world.deliver();
  });

  it('should be accepted as it is, or given back to everybody', async () => {
    const [fine, doubtful] = recorded as [string, string];

    await resolve(admin, 'HANDOVER', fine, 'DISMISS').expect(204);
    await resolve(admin, 'HANDOVER', doubtful, 'REACTIVATE').expect(204);
    await resolve(admin, 'HANDOVER', doubtful, 'DISMISS').expect(409);

    const rows = await world.prisma.sighting.findMany({ where: { id: { in: recorded } } });
    const holder = Object.fromEntries(rows.map((row) => [row.id, row.shelterId]));
    expect(holder).toEqual({ [fine]: shelterId, [doubtful]: null });
    expect((await cases(admin, '?kind=HANDOVER')).map((item) => item.id)).not.toContain(fine);
    await world.deliver();
  });
});

describe('what "they brought it in" cannot do', () => {
  // A shelter of its own, so that the day of the other one does not count here.
  let member: Person;
  let base: string;
  let other: string;

  beforeAll(async () => {
    member = await world.person('vera').signUp();
    const { shelterId: id } = await foundShelter(world, admin, member);
    base = `/shelters/${id}`;
    const neighbour = await world.person('nuria').signUp();
    other = (await foundShelter(world, admin, neighbour)).shelterId;
    await world.deliver();
  });

  const record = (sightingId: string) =>
    member
      .post(`${base}/transfers/handover`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId, handedOverByNote: 'Somebody left it at the door' });
  const waiting = async () => (await cases(admin, '?kind=HANDOVER&limit=100')).map(({ id }) => id);

  it('takes an animal that somebody only saw', async () => {
    const finder = world.person('passerby');
    const seen = await publishSeen(finder, { contact: undefined });

    const refused = await record(seen.sighting.id);

    expect([refused.status, errorOf(refused).code]).toEqual([409, 'INVALID_TRANSITION']);
  });

  it('goes over the shelter that whoever has the animal named', async () => {
    const finder = world.person('phone-only');
    const published = await publishSeen(finder, {
      inCustody: true,
      currentLocation: 'HOME',
      contact: { phone: '+34600555444' },
    });
    const id = published.sighting.id;
    await finder
      .post(`/sightings/${id}/transfers`)
      .set('x-sighting-token', published.sightingToken)
      .send({ shelterId: other })
      .expect(201);

    const refused = await record(id);

    expect([refused.status, errorOf(refused).code]).toEqual([409, 'TRANSFER_PENDING']);
    await world.deliver();
  });

  it('leaves the queue by being closed, and can still be taken back', async () => {
    const id = await unreachable();
    await record(id).expect(201);
    expect(await waiting()).toContain(id);

    await member.post(`${base}/sightings/${id}/close`).expect(200);

    expect(await waiting()).toContain(id);
    await resolve(admin, 'HANDOVER', id, 'REACTIVATE').expect(204);
    const after = await world.prisma.sighting.findUniqueOrThrow({
      where: { id },
      include: { animal: true },
    });
    expect(after).toMatchObject({
      status: 'ACTIVE',
      shelterId: null,
      closeCause: null,
      inCustody: false,
      animal: null,
    });
    expect(await waiting()).not.toContain(id);
  });
});

describe('an adoption listing that is reported', () => {
  let animal: ShelterAnimal;
  const publicCode = () => world.person('visitor').get(`/public/codes/${animal.code}`);

  beforeAll(async () => {
    const taken = await takenIn(lucia, shelterId);
    animal = dataOf<ShelterAnimal>(
      await lucia
        .post(`/shelters/${shelterId}/animals`)
        .set('Idempotency-Key', randomUUID())
        .send({ sightingId: taken.id })
        .expect(201),
    );
    await world.deliver();
  });

  it('should stay until the administrator takes it down', async () => {
    await complain(world.person('buyer'), {
      adoptionCode: animal.code,
      reason: 'ANIMAL_FOR_SALE',
    });
    await publicCode().expect(200);

    await resolve(admin, 'LISTING', animal.id, 'REMOVE').expect(204);

    await publicCode().expect(404);
    await world
      .person('viewer')
      .get(animal.photos[0]!.urls.thumb.replace('/api/v1', ''))
      .expect(404);
    expect(summary(await world.deliver())).toEqual([`CONTENT_REMOVED → ${INBOXES}`]);
  });

  it('should not be offered again by its shelter', async () => {
    const again = await lucia
      .patch(`/shelters/${shelterId}/animals/${animal.id}`)
      .send({ status: 'ADOPTION_RESERVED' });
    expect(again.status).toBe(409);
    const offered = await world.prisma.animal.findUniqueOrThrow({ where: { id: animal.id } });
    expect(offered.status).toBe('AT_SHELTER');

    await restore(admin, 'LISTING', animal.id).expect(204);

    await publicCode().expect(200);
    await restore(admin, 'LISTING', animal.id).expect(409);
  });
});

describe('an account that says every animal of a shelter is its own', () => {
  it('should stop at five a day and be put in front of the administrator', async () => {
    const sightings: ShelterSighting[] = [];
    for (let i = 0; i < 6; i++) sightings.push(await takenIn(lucia, shelterId, { size: 'SMALL' }));
    const greedy = await world.person('greedy').signUp();
    const report = await lose(greedy, { ...ALL_DOG, size: 'SMALL' }, NEARBY);
    await world.deliver(new Date(Date.now() + 3 * 60 * 1000));
    const mine = new Set(sightings.map((sighting) => sighting.id));
    const matches = dataOf<OwnerMatch[]>(
      await greedy.get(`/lost-reports/${report.id}/matches`).expect(200),
    ).filter((match) => mine.has(match.sighting.id));
    expect(matches.length).toBeGreaterThanOrEqual(6);

    const statuses = [];
    for (const match of matches.slice(0, 6)) {
      const answer = await greedy
        .post(`/matches/${match.id}/decision`)
        .send({ status: 'ACCEPTED' });
      statuses.push(answer.status);
      if (answer.status === 200) {
        expect(dataOf<MatchDecisionResult>(answer).contact).toMatchObject({ kind: 'SHELTER' });
      }
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    const account = await world.prisma.user.findUniqueOrThrow({ where: { email: greedy.email } });
    const flagged = (await cases(admin, '?kind=ACCOUNT')).map((item: CaseSummary) => item.id);
    expect(flagged).toEqual([account.id]);
    const { version } = await caseOf(admin, 'ACCOUNT', account.id);
    await resolve(admin, 'ACCOUNT', account.id, 'DISMISS', 'Checked', version).expect(204);
    await world.deliver();
  });
});

describe('a shelter that is reported', () => {
  it('should lose its verification when the administrator says so', async () => {
    await complain(world.person('paid'), { shelterId, reason: 'ANIMAL_FOR_SALE' });
    expect(await cases(admin, '?kind=SHELTER')).toMatchObject([{ id: shelterId }]);

    await resolve(admin, 'SHELTER', shelterId, 'REMOVE').expect(204);

    await world.person('visitor').get(`/public/shelters/${shelterId}`).expect(404);
    const mails = summary(await world.deliver());
    expect(mails).toContain(`VERIFICATION_RESOLVED → ${INBOXES}`);
    const held = await cases(admin, '?kind=HELD_SIGHTING&limit=100');
    expect(held.length).toBeGreaterThan(0);
    // Whoever runs it can still not publish there.
    const refused = await lucia
      .post(`/shelters/${shelterId}/sightings`)
      .set('Idempotency-Key', randomUUID())
      .field('data', JSON.stringify(found()))
      .attach('photo', await picture(), 'dog.jpg');
    expect(refused.status).toBe(403);
    await owner.get('/me').expect(200);
  });
});
