// What is refused: by role, by state, by distance and by number.
import { randomUUID } from 'node:crypto';
import type {
  CreatedSighting,
  PublicShelterPage,
  ShelterAnimal,
  ShelterSighting,
  ShelterTransfer,
  Transfer,
  Verification,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import {
  administrator,
  application,
  askToBeShelter,
  found,
  foundShelter,
  NEARBY,
  publishIn,
  reauthenticate,
  takenIn,
} from './kit.js';

/** A street of Lisbon, and Madrid, 270 km from the shelter. */
const ABROAD = { lat: 38.7223, lng: -9.1393 };
const FAR = { lat: 40.4168, lng: -3.7038 };

let world: World;
let admin: Person;
let lucia: Person;
let stranger: Person;
let shelterId: string;
let requestId: string;

beforeAll(async () => {
  world = await createWorld('shelter_refusals');
  admin = await administrator(world);
  lucia = await world.person('lucia').signUp();
  stranger = await world.person('stranger').signUp();
  ({ shelterId, requestId } = await foundShelter(world, admin, lucia));
});

afterAll(async () => {
  await world.close();
});

const codeOfRefusal = async (test: PromiseLike<{ status: number; body: unknown }>) => {
  const response = await test;
  return [response.status, errorOf(response).code];
};

async function seen(person: Person, changes: object = {}): Promise<CreatedSighting> {
  const published = await person.report({
    species: 'DOG',
    inCustody: false,
    location: { ...NEARBY, source: 'DEVICE' },
    occurredAt: hoursAgo(2),
    colors: ['BLACK'],
    ...changes,
  });
  return dataOf<CreatedSighting>(published);
}

describe('the verification of a shelter', () => {
  it('should not exist for anybody but the administrator', async () => {
    const path = `/admin/verification-requests/${requestId}/revoke`;

    expect(await codeOfRefusal(lucia.get('/admin/verification-requests'))).toEqual([
      404,
      'NOT_FOUND',
    ]);
    expect(await codeOfRefusal(stranger.post(path).send({ reason: 'x' }))).toEqual([
      404,
      'NOT_FOUND',
    ]);
    // A new session of the administrator has not passed the second factor.
    const again = await world.person('admin').signUp();
    await world.prisma.user.update({ where: { email: admin.email }, data: { isAdmin: false } });
    await world.prisma.user.update({ where: { email: again.email }, data: { isAdmin: true } });
    expect(await codeOfRefusal(again.get('/admin/verification-requests'))).toEqual([
      401,
      'SECOND_FACTOR_REQUIRED',
    ]);
    await world.prisma.user.update({ where: { email: again.email }, data: { isAdmin: false } });
    await world.prisma.user.update({ where: { email: admin.email }, data: { isAdmin: true } });
  });

  it('should need a reason, and go only forwards', async () => {
    const base = `/admin/verification-requests/${requestId}`;

    expect(await codeOfRefusal(admin.post(`${base}/revoke`).send({}))).toEqual([
      400,
      'REASON_REQUIRED',
    ]);
    const late = admin.post(`${base}/approve`).send({ version: 'read' });
    expect(await codeOfRefusal(late)).toEqual([409, 'INVALID_TRANSITION']);
    expect(await codeOfRefusal(admin.post(`${base}/reject`).send({ reason: 'Late' }))).toEqual([
      409,
      'INVALID_TRANSITION',
    ]);
    expect(
      await codeOfRefusal(lucia.put(`/verification-requests/${requestId}`).send(application())),
    ).toEqual([409, 'NOT_REJECTED']);
    expect(
      await codeOfRefusal(stranger.put(`/verification-requests/${requestId}`).send(application())),
    ).toEqual([404, 'NOT_FOUND']);
    expect(
      await codeOfRefusal(
        admin.post(`/admin/shelters/${shelterId}/reactivate`).send({ inviteEmail: 'a@b.example' }),
      ),
    ).toEqual([409, 'NOT_FROZEN']);
  });

  it('should be for a place in an active country, and be listed to whoever asked', async () => {
    expect(await codeOfRefusal(askToBeShelter(stranger, { location: ABROAD }))).toEqual([
      400,
      'OUTSIDE_ACTIVE_COUNTRY',
    ]);
    await askToBeShelter(stranger).expect(201);

    const mine = await stranger.get('/verification-requests/mine').expect(200);
    expect(dataOf<Verification[]>(mine)).toMatchObject([{ status: 'REQUESTED', shelterId: null }]);
    const queue = await admin.get('/admin/verification-requests').expect(200);
    expect(dataOf<Verification[]>(queue)).toHaveLength(1);
    expect(JSON.stringify(queue.body)).not.toContain(stranger.email);
  });
});

describe('the members of a shelter', () => {
  it('should prove who they are to invite or remove', async () => {
    const path = `/shelters/${shelterId}/members`;

    expect(await codeOfRefusal(lucia.post(path).send({ email: 'eva@example.test' }))).toEqual([
      401,
      'REAUTH_REQUIRED',
    ]);
    expect(await codeOfRefusal(lucia.delete(`${path}/${randomUUID()}`))).toEqual([
      401,
      'REAUTH_REQUIRED',
    ]);
  });

  it('should not invite the same person twice, and take an invitation back', async () => {
    await reauthenticate(world, lucia);
    const path = `/shelters/${shelterId}/members`;
    const invited = await lucia.post(path).send({ email: 'Eva@Example.test' }).expect(201);
    const { id, email } = dataOf<{ id: string; email: string }>(invited);

    expect(email).toBe('ev***@example.test');
    for (const address of ['eva@example.test', lucia.email]) {
      expect(await codeOfRefusal(lucia.post(path).send({ email: address }))).toEqual([
        409,
        'ALREADY_MEMBER',
      ]);
    }
    await lucia.delete(`${path}/${id}`).expect(204);
    expect(await world.prisma.shelterMember.count({ where: { id } })).toBe(0);
  });

  it('should send a bounded number of invitations a day', async () => {
    const path = `/shelters/${shelterId}/members`;
    const statuses: number[] = [];
    for (let index = 0; index < 20; index += 1) {
      const answer = await lucia.post(path).send({ email: `friend${index}@example.test` });
      statuses.push(answer.status);
    }
    // Three of the twenty of the day were spent above.
    expect(statuses.filter((status) => status === 201)).toHaveLength(17);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('what a shelter takes in', () => {
  it('should be published once however often it is sent, and only in the country', async () => {
    const key = randomUUID();
    const data = found();
    const photo = await picture();
    const first = await publishIn(lucia, shelterId, data, photo, key).expect(201);
    const second = await publishIn(lucia, shelterId, data, photo, key).expect(201);

    expect(dataOf<ShelterSighting>(second).id).toBe(dataOf<ShelterSighting>(first).id);
    const abroad = found({ location: { ...ABROAD, source: 'DEVICE' } });
    expect(await codeOfRefusal(publishIn(lucia, shelterId, abroad))).toEqual([
      400,
      'OUTSIDE_ACTIVE_COUNTRY',
    ]);
    const withContact = found({ contact: { phone: '+34600000000' } });
    expect(await codeOfRefusal(publishIn(lucia, shelterId, withContact))).toEqual([
      400,
      'VALIDATION_ERROR',
    ]);
  });
});

describe('handing an animal over', () => {
  let nora: Person;
  let sighting: CreatedSighting;
  const ask = (changes: CreatedSighting, to = shelterId) =>
    nora
      .post(`/sightings/${changes.sighting.id}/transfers`)
      .set('x-sighting-token', changes.sightingToken)
      .send({ shelterId: to });

  beforeAll(async () => {
    nora = await world.person('nora').signUp();
    sighting = await seen(nora, {
      inCustody: true,
      currentLocation: 'HOME',
      contact: { email: nora.email },
    });
  });

  it('should be asked for by whoever has the animal, to a shelter within reach', async () => {
    const onlySeen = await seen(nora);
    const far = await seen(nora, {
      inCustody: true,
      currentLocation: 'HOME',
      location: { ...FAR, source: 'DEVICE' },
      contact: { email: nora.email },
    });

    expect(await codeOfRefusal(ask(onlySeen))).toEqual([409, 'INVALID_TRANSITION']);
    expect(await codeOfRefusal(ask(far))).toEqual([409, 'NOT_IN_SHELTER_REACH']);
    expect(await codeOfRefusal(ask(sighting, randomUUID()))).toEqual([
      409,
      'SHELTER_NOT_AVAILABLE',
    ]);
    // Somebody else's sighting is not there to be moved.
    expect(
      await codeOfRefusal(
        stranger.post(`/sightings/${sighting.sighting.id}/transfers`).send({ shelterId }),
      ),
    ).toEqual([404, 'NOT_FOUND']);
  });

  it('should leave everything as it was when the shelter says no', async () => {
    const asked = dataOf<Transfer>(await ask(sighting).expect(201));
    await lucia.post(`/transfers/${asked.id}/reject`).expect(200);
    await lucia.post(`/transfers/${asked.id}/reject`).expect(200);

    expect(
      await codeOfRefusal(lucia.post(`/transfers/${asked.id}/accept`).send({ version: 'read' })),
    ).toEqual([409, 'TRANSFER_RESOLVED']);
    const mine = await nora.get(`/sightings/${sighting.sighting.id}`).expect(200);
    expect(mine.body).toMatchObject({ data: { shelter: null, currentLocation: 'HOME' } });
    // Another try is allowed, as often as needed.
    await ask(sighting).expect(201);
    expect(
      await codeOfRefusal(stranger.post(`/transfers/${asked.id}/accept`).send({ version: 'read' })),
    ).toEqual([404, 'NOT_FOUND']);
  });

  it('should not let a shelter take what its author can ask about', async () => {
    const handover = (sightingId: string) =>
      lucia
        .post(`/shelters/${shelterId}/transfers/handover`)
        .set('Idempotency-Key', randomUUID())
        .send({ sightingId, handedOverByNote: 'A neighbour' });
    // Kept by somebody who left a phone and nothing else.
    const kept = { inCustody: true, currentLocation: 'HOME', contact: { phone: '+34600111999' } };
    const unreachable = await seen(world.person('passerby'), kept);
    const distant = await seen(world.person('walker'), {
      ...kept,
      location: { ...FAR, source: 'DEVICE' },
    });

    expect(await codeOfRefusal(handover(sighting.sighting.id))).toEqual([
      409,
      'FINDER_CAN_REQUEST',
    ]);
    expect(await codeOfRefusal(handover(distant.sighting.id))).toEqual([
      409,
      'NOT_IN_SHELTER_REACH',
    ]);
    const taken = dataOf<ShelterTransfer>(await handover(unreachable.sighting.id).expect(201));
    expect(taken.status).toBe('ACCEPTED');
    // Its new profile is offered by asking to, not by editing its status.
    const [profile] = dataOf<ShelterAnimal[]>(await lucia.get(`/shelters/${shelterId}/animals`));
    const path = `/shelters/${shelterId}/animals/${profile!.id}`;
    expect(profile!.status).toBe('AT_SHELTER');
    expect(await codeOfRefusal(lucia.patch(path).send({ status: 'ADOPTION_AVAILABLE' }))).toEqual([
      409,
      'INVALID_TRANSITION',
    ]);
    expect(await codeOfRefusal(handover(unreachable.sighting.id))).toEqual([
      409,
      'SIGHTING_NOT_AVAILABLE',
    ]);
  });
});

describe('the animals offered for adoption', () => {
  const offer = (body: object) =>
    lucia.post(`/shelters/${shelterId}/animals`).set('Idempotency-Key', randomUUID()).send(body);
  let own: ShelterAnimal;

  it('should include those the shelter already had, with their photos', async () => {
    own = dataOf<ShelterAnimal>(
      await offer({
        animal: { species: 'CAT', name: 'Miso', colors: ['GREY'], chipNumber: '900123456789012' },
      }).expect(201),
    );
    const photos = `/shelters/${shelterId}/animals/${own.id}/photos`;
    const added = await lucia
      .post(photos)
      .set('Idempotency-Key', randomUUID())
      .attach('file', await picture(), 'miso.jpg')
      .expect(201);
    const { id: photoId } = dataOf<{ id: string }>(added);
    await lucia
      .patch(`${photos}/${photoId}`)
      .send({ focal: { x: 0.2, y: 0.3 } })
      .expect(200);

    const page = await stranger.get(`/public/codes/${own.code}`).expect(200);
    expect(page.body).toMatchObject({
      data: { kind: 'adoption', animal: { name: 'Miso', chipLast4: '9012' } },
    });
    await lucia.delete(`${photos}/${photoId}`).expect(204);
    const [listed] = dataOf<ShelterAnimal[]>(await lucia.get(`/shelters/${shelterId}/animals`));
    expect(listed).toMatchObject({ chipNumber: '900123456789012', photos: [] });
  });

  it('should keep a photo marked as sensitive off the profile', async () => {
    const data = found({ sensitive: true, colors: ['TAN'] });
    const published = await publishIn(lucia, shelterId, data, await picture()).expect(201);
    const { id } = dataOf<ShelterSighting>(published);
    const animal = dataOf<ShelterAnimal>(await offer({ sightingId: id }).expect(201));

    expect(animal.photos).toEqual([]);
    // Offering it again answers with the same profile.
    expect(dataOf<ShelterAnimal>(await offer({ sightingId: id }).expect(201)).id).toBe(animal.id);
  });

  it('should be its own and move only the way adoptions do', async () => {
    const someonesElse = await seen(world.person('other'));
    const path = `/shelters/${shelterId}/animals/${own.id}`;

    expect(await codeOfRefusal(offer({ sightingId: someonesElse.sighting.id }))).toEqual([
      409,
      'SIGHTING_NOT_OWNED',
    ]);
    expect(await codeOfRefusal(lucia.patch(path).send({ status: 'ADOPTED' }))).toEqual([
      409,
      'INVALID_TRANSITION',
    ]);
    expect(await codeOfRefusal(lucia.post(`${path}/transfer-code`))).toEqual([
      409,
      'ANIMAL_NOT_ADOPTED',
    ]);
    expect(
      await codeOfRefusal(lucia.get(`/shelters/${shelterId}/animals/${randomUUID()}/interests`)),
    ).toEqual([404, 'NOT_FOUND']);
  });

  it('should not let codes be guessed', async () => {
    const guess = (code: string) => stranger.post('/animal-transfers/accept').send({ code });
    const statuses: number[] = [];
    for (let index = 0; index < 11; index += 1) statuses.push((await guess('AAAAA-AAAAA')).status);

    expect(statuses).toEqual([...Array<number>(10).fill(400), 429]);
  });

  it('should forget what somebody asked when their account goes', async () => {
    const curious = await world.person('curious').signUp();
    await curious
      .post(`/public/animals/${own.code}/interests`)
      .set('Idempotency-Key', randomUUID())
      .send({ name: 'Curious', email: curious.email, captcha: await curious.solvedCaptcha() })
      .expect(202);
    await world.deliver();
    await reauthenticate(world, curious);
    await curious.delete('/me').send({}).expect(204);

    expect(await world.prisma.adoptionInterest.count()).toBe(0);
    await takenIn(lucia, shelterId, { colors: ['BROWN'] });
  });
});

describe('the public page and the profile', () => {
  it('should answer alike for whatever is not there', async () => {
    for (const id of ['not-a-shelter', randomUUID()]) {
      expect(await codeOfRefusal(stranger.get(`/public/shelters/${id}`))).toEqual([
        404,
        'NOT_AVAILABLE',
      ]);
    }
    for (const code of ['nonsense', 'ZZZZZ']) {
      const attempt = stranger
        .post(`/public/animals/${code}/interests`)
        .set('Idempotency-Key', randomUUID())
        .send({ name: 'Ana', email: 'ana@example.test' });
      expect(await codeOfRefusal(attempt)).toEqual([404, 'NOT_AVAILABLE']);
    }
  });

  it('should keep the seat of a shelter in an active country', async () => {
    const path = `/shelters/${shelterId}`;

    expect(await codeOfRefusal(lucia.patch(path).send({ location: ABROAD }))).toEqual([
      400,
      'OUTSIDE_ACTIVE_COUNTRY',
    ]);
    const moved = await lucia.patch(path).send({ location: NEARBY, publicPhone: null }).expect(200);
    expect(moved.body).toMatchObject({ data: { location: NEARBY, publicPhone: null } });
  });

  it('should list an adopted animal as such until its adopter has the profile', async () => {
    const offered = await lucia
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'DOG', name: 'Duna' } })
      .expect(201);
    const { id, code } = dataOf<ShelterAnimal>(offered);
    const path = `/shelters/${shelterId}/animals/${id}`;
    await lucia
      .post(`${path}/photos`)
      .set('Idempotency-Key', randomUUID())
      .attach('file', await picture(), 'duna.jpg')
      .expect(201);
    await lucia.patch(path).send({ status: 'ADOPTION_RESERVED' }).expect(200);
    await lucia.patch(path).send({ status: 'ADOPTED' }).expect(200);

    const page = await stranger.get(`/public/shelters/${shelterId}`).expect(200);
    const listed = dataOf<PublicShelterPage>(page).animals.find((animal) => animal.code === code)!;

    expect(listed.status).toBe('ADOPTED');
    // No longer public, so it opens only with the signature the page carries.
    await stranger.get(listed.photos[0]!.urls.thumb.replace(/^.*\/api\/v1/, '')).expect(200);
  });
});

describe('a sighting the shelter can no longer act on', () => {
  it('should not be closed nor handed over', async () => {
    const held = await takenIn(lucia, shelterId, { colors: ['GREY'] });
    const passerby = await seen(world.person('tourist'));
    const rows = { where: { id: { in: [held.id, passerby.sighting.id] } } };
    const close = () => lucia.post(`/shelters/${shelterId}/sightings/${held.id}/close`);
    const handover = () =>
      lucia
        .post(`/shelters/${shelterId}/transfers/handover`)
        .set('Idempotency-Key', randomUUID())
        .send({ sightingId: passerby.sighting.id, handedOverByNote: 'A neighbour' });

    // As the administration leaves what it withdraws.
    await world.prisma.sighting.updateMany({
      ...rows,
      data: { status: 'WITHDRAWN', statusBeforeWithdrawal: 'ACTIVE' },
    });
    expect(await codeOfRefusal(close())).toEqual([409, 'CONTENT_WITHDRAWN']);
    expect(await codeOfRefusal(handover())).toEqual([409, 'CONTENT_WITHDRAWN']);

    await world.prisma.sighting.updateMany({
      ...rows,
      data: { status: 'ACTIVE', statusBeforeWithdrawal: null },
    });
    await world.prisma.sighting.updateMany({ ...rows, data: { status: 'ARCHIVED' } });
    expect(await codeOfRefusal(close())).toEqual([409, 'SIGHTING_NOT_EDITABLE']);
    expect(await codeOfRefusal(handover())).toEqual([409, 'SIGHTING_NOT_AVAILABLE']);
    const unknown = lucia.post(`/shelters/${shelterId}/sightings/${randomUUID()}/close`);
    expect(await codeOfRefusal(unknown)).toEqual([404, 'NOT_FOUND']);
  });
});

describe('leaving with invitations out', () => {
  it('should cancel them when the shelter freezes, and keep a deleted account out', async () => {
    const eva = await world.person('eva2').signUp();
    const leo = await world.person('leo').signUp();
    const iris = await world.person('iris').signUp();
    const other = (await foundShelter(world, admin, eva, { organisationName: 'Segunda' }))
      .shelterId;
    await reauthenticate(world, eva);
    const invited = await eva
      .post(`/shelters/${other}/members`)
      .send({ email: leo.email })
      .expect(201);
    const { id } = dataOf<{ id: string }>(invited);
    await eva.post(`/shelters/${other}/members`).send({ email: iris.email }).expect(201);
    await world.deliver();
    await leo.post(`/member-invitations/${id}/accept`).expect(200);
    await leo.post(`/member-invitations/${id}/accept`).expect(200);

    // Another member stays, so the shelter goes on without the one who left.
    await reauthenticate(world, leo);
    await leo.delete('/me').send({}).expect(204);
    expect(await world.prisma.shelter.findUniqueOrThrow({ where: { id: other } })).toMatchObject({
      status: 'ACTIVE',
    });
    expect(await world.prisma.shelterMember.count({ where: { id, userId: null } })).toBe(1);

    const members = dataOf<{ id: string; you: boolean }[]>(
      await eva.get(`/shelters/${other}/members`),
    );
    const mine = members.find((member) => member.you)!.id;
    await eva
      .delete(`/shelters/${other}/members/${mine}`)
      .send({ confirmFreeze: true })
      .expect(204);

    expect(
      await world.prisma.shelterMember.count({ where: { status: 'INVITED', shelterId: other } }),
    ).toBe(0);
    expect(dataOf<unknown[]>(await iris.get('/member-invitations'))).toEqual([]);
  });
});
