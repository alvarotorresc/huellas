// Whoever stops being a member keeps nothing: not the invitations they sent, not
// the mail about people, not the codes of the profiles.
import { randomUUID } from 'node:crypto';
import type { Shelter, TransferCode } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter, join, reauthenticate } from './kit.js';

const PUBLIC = 'hola@ribera.example';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('shelter_members');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

/** A shelter of one founder, and a colleague who is about to go. */
async function staffed() {
  const founder = await signed('founder');
  const { shelterId } = await foundShelter(world, admin, founder);
  const leaver = await signed('leaver');
  const membership = await join(world, founder, shelterId, leaver);
  const base = `/shelters/${shelterId}`;
  return { founder, leaver, shelterId, membership, base };
}
type Staffed = Awaited<ReturnType<typeof staffed>>;

async function remove({ founder, base, membership }: Staffed) {
  await reauthenticate(world, founder);
  await founder.delete(`${base}/members/${membership}`).send({}).expect(204);
  await world.deliver();
}

async function animal({ founder, base }: Staffed, ...statuses: string[]) {
  const created = dataOf<{ id: string; code: string }>(
    await founder
      .post(`${base}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'DOG', name: 'Trufa' } })
      .expect(201),
  );
  for (const status of statuses) {
    await founder.patch(`${base}/animals/${created.id}`).send({ status }).expect(200);
  }
  return created;
}

const adopted = (shelter: Staffed) => animal(shelter, 'ADOPTION_RESERVED', 'ADOPTED');

const codeFor = async (member: Person, base: string, animalId: string) =>
  dataOf<TransferCode>(
    await member.post(`${base}/animals/${animalId}/transfer-code`).send({}).expect(200),
  );

async function interested(code: string) {
  const visitor = world.person(`visitor-${randomUUID().slice(0, 6)}`);
  await visitor
    .post(`/public/animals/${code}/interests`)
    .set('Idempotency-Key', randomUUID())
    .send({
      name: 'Marta',
      email: visitor.email,
      phone: '+34600111222',
      captcha: await visitor.solvedCaptcha(),
    })
    .expect(202);
  return (await world.deliver()).filter((mail) => mail.key === 'SHELTER_ADOPTION_INTEREST');
}

describe('a member who is removed', () => {
  it('takes their pending invitations with them', async () => {
    const shelter = await staffed();
    const second = await signed('second');
    await reauthenticate(world, shelter.leaver);
    const invited = await shelter.leaver
      .post(`${shelter.base}/members`)
      .send({ email: second.email })
      .expect(201);
    await world.deliver();

    await remove(shelter);

    const { id } = dataOf<{ id: string }>(invited);
    await second.post(`/member-invitations/${id}/accept`).expect(404);
  });

  it('stops receiving what people send to the shelter', async () => {
    const shelter = await staffed();
    await shelter.leaver
      .patch(shelter.base)
      .send({ interestEmails: [shelter.leaver.email] })
      .expect(200);
    const listed = await animal(shelter);

    await remove(shelter);

    const [mail, ...others] = await interested(listed.code);
    expect(others).toEqual([]);
    expect(mail!.to).toBe(PUBLIC);
    const profile = dataOf<Shelter>(await shelter.founder.get(shelter.base).expect(200));
    expect(profile.interestEmails).toEqual([]);
  });

  it('cannot use a code they asked for, and the others still can issue one', async () => {
    const shelter = await staffed();
    const pet = await adopted(shelter);
    const kept = await codeFor(shelter.leaver, shelter.base, pet.id);
    await world.deliver();

    await remove(shelter);

    const refused = await shelter.leaver.post('/animal-transfers/accept').send({ code: kept.code });
    expect(errorOf(refused).code).toBe('TRANSFER_CODE_INVALID');
    const fresh = await codeFor(shelter.founder, shelter.base, pet.id);
    const adopter = await signed('adopter');
    await adopter.post('/animal-transfers/accept').send({ code: fresh.code }).expect(200);
  });

  it('keeps the codes their colleagues asked for working', async () => {
    const shelter = await staffed();
    const pet = await adopted(shelter);
    const code = await codeFor(shelter.founder, shelter.base, pet.id);

    await remove(shelter);

    const adopter = await signed('adopter');
    await adopter.post('/animal-transfers/accept').send({ code: code.code }).expect(200);
  });

  it('is shut out of the panel at once', async () => {
    const shelter = await staffed();
    await remove(shelter);

    for (const path of ['', '/members', '/animals', '/sightings', '/transfers']) {
      await shelter.leaver.get(`${shelter.base}${path}`).expect(404);
    }
  });
});

describe('the mail of a shelter', () => {
  it('goes only to its members or to its public contact', async () => {
    const shelter = await staffed();
    const refused = await shelter.founder
      .patch(shelter.base)
      .send({ interestEmails: [PUBLIC, 'somebody@elsewhere.example'] })
      .expect(400);
    expect(errorOf(refused)).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ field: 'interestEmails.1', code: 'not_a_member' }],
    });
    await shelter.founder
      .patch(shelter.base)
      .send({ interestEmails: [PUBLIC, shelter.leaver.email] })
      .expect(200);
  });

  it('never carries the code of a profile to a shared inbox', async () => {
    const shelter = await staffed();
    await shelter.founder
      .patch(shelter.base)
      .send({ interestEmails: [PUBLIC, shelter.founder.email] })
      .expect(200);
    const pet = await adopted(shelter);
    await world.deliver();

    await codeFor(shelter.leaver, shelter.base, pet.id);

    const sent = (await world.deliver()).filter((mail) => mail.key === 'ADOPTION_TRANSFER_CODE');
    expect(sent.map((mail) => mail.to)).toEqual([expect.stringMatching(/^leaver-/)]);
  });

  it('is left without the address of whoever deletes their account', async () => {
    const shelter = await staffed();
    await shelter.founder
      .patch(shelter.base)
      .send({ interestEmails: [shelter.leaver.email] })
      .expect(200);
    const second = await signed('second');
    await reauthenticate(world, shelter.leaver);
    await shelter.leaver.post(`${shelter.base}/members`).send({ email: second.email }).expect(201);
    await world.deliver();

    await reauthenticate(world, shelter.leaver);
    await shelter.leaver.delete('/me').send({}).expect(204);

    const profile = dataOf<Shelter>(await shelter.founder.get(shelter.base).expect(200));
    expect(profile.interestEmails).toEqual([]);
    expect(
      await world.prisma.shelterMember.count({
        where: { shelterId: shelter.shelterId, status: 'INVITED' },
      }),
    ).toBe(0);
  });
});

describe('the link of an invitation to an address with no account', () => {
  it('should lead to the panel, where the person signs in and finds it', async () => {
    const { founder, base } = await staffed();
    await reauthenticate(world, founder);
    const invited = dataOf<{ id: string }>(
      await founder
        .post(`${base}/members`)
        .send({ email: `${randomUUID()}@example.test` })
        .expect(201),
    );
    const { id } = await world.prisma.notification.findFirstOrThrow({
      where: { key: 'SHELTER_MEMBER_INVITE', entityId: invited.id },
    });
    const stranger = world.person(`stranger-${randomUUID().slice(0, 6)}`);

    const opened = dataOf(await stranger.get(`/notifications/${id}`).expect(200));

    // Nothing about the shelter nor about who was invited.
    expect(opened).toEqual({
      key: 'SHELTER_MEMBER_INVITE',
      destination: 'SHELTER_PANEL',
      state: 'CURRENT',
      entity: { type: 'MEMBERSHIP', id: invited.id },
    });
    await stranger.post(`/notifications/${id}/opened`).expect(204);
  });
});
