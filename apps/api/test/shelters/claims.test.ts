// An animal a shelter holds is asked for, never taken: saying "it is mine" changes
// nothing until the shelter answers, and whatever is undone leaves everything as it
// was.
import { randomUUID } from 'node:crypto';
import type { MatchDecisionResult, OwnerMatch, ShelterSighting } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import {
  administrator,
  ALL_DOG,
  foundShelter,
  lose,
  publishIn,
  found,
  takenIn,
  transferVersion,
} from './kit.js';

const CHIP = '941000024680135';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('claims');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

async function held(changes: object = {}) {
  const member = await signed('refuge');
  const { shelterId } = await foundShelter(world, admin, member);
  const sighting = await takenIn(member, shelterId, changes);
  const animals = `/shelters/${shelterId}/animals`;
  const sightings = `/shelters/${shelterId}/sightings`;
  return { member, shelterId, sighting: sighting.id, animals, sightings };
}
type Held = Awaited<ReturnType<typeof held>>;

async function offered(shelter: Held) {
  const animal = dataOf<{ id: string; code: string }>(
    await shelter.member
      .post(shelter.animals)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: shelter.sighting }),
  );
  await shelter.member
    .patch(`${shelter.animals}/${animal.id}`)
    .send({ name: 'Canela', temperament: 'Muy tranquila', adoptionRequirements: 'Casa' })
    .expect(200);
  return animal;
}

/** A report of a person, linked by hand to the animal of the shelter. */
async function claimant(shelter: Held, animal: object = {}) {
  const owner = await signed('owner');
  const report = await lose(owner, { ...ALL_DOG, name: 'Toby', ...animal });
  const proposed = await owner
    .post(`/lost-reports/${report.id}/matches`)
    .send({ sightingId: shelter.sighting, acknowledgeMismatch: true });
  expect(proposed.status, JSON.stringify(proposed.body)).toBeLessThan(300);
  return { owner, report, matchId: dataOf<{ id: string }>(proposed).id };
}
type Claimant = Awaited<ReturnType<typeof claimant>>;

const decide = (made: Claimant, status: string) =>
  made.owner.post(`/matches/${made.matchId}/decision`).send({ status });

const answer = (shelter: Held, made: Claimant, verb: 'accept' | 'reject') =>
  shelter.member.post(`${shelter.sightings}/${shelter.sighting}/claims/${made.matchId}/${verb}`);

const close = (made: Claimant, body: object) =>
  made.owner.post(`/lost-reports/${made.report.id}/close`).send(body);

const row = (shelter: Held) =>
  world.prisma.sighting.findUniqueOrThrow({ where: { id: shelter.sighting } });

const profile = (id: string) => world.prisma.animal.findUniqueOrThrow({ where: { id } });

async function page(shelter: Held) {
  return dataOf<{ sightings: { id: string }[]; animals: { code: string }[] }>(
    await world.person('reader').get(`/public/shelters/${shelter.shelterId}`).expect(200),
  );
}

async function panel(shelter: Held) {
  const list = dataOf<ShelterSighting[]>(
    await shelter.member.get(`${shelter.sightings}?withMatches=true`).expect(200),
  );
  return list.find((one) => one.id === shelter.sighting)!;
}

const seenBy = async (made: Claimant) =>
  dataOf<OwnerMatch>(await made.owner.get(`/matches/${made.matchId}`).expect(200));

describe('saying "it is mine" about an animal a shelter holds', () => {
  it('asks the shelter and hides the animal from nobody', async () => {
    const shelter = await held();
    const first = await claimant(shelter);
    const accepted = await decide(first, 'ACCEPTED').expect(200);

    // The claimant can reach the shelter at once.
    expect(dataOf<MatchDecisionResult>(accepted)).toMatchObject({
      contact: { kind: 'SHELTER' },
      match: { shelterClaim: { state: 'REQUESTED' } },
    });
    expect((await row(shelter)).status).toBe('ACTIVE');

    const real = await claimant(shelter);
    expect((await seenBy(real)).status).toBe('PENDING');
    await decide(real, 'ACCEPTED').expect(200);
    expect((await seenBy(real)).shelterClaim).toEqual({ state: 'REQUESTED' });

    const claims = (await panel(shelter)).matches!.filter((match) => match.claim);
    expect(claims.map((match) => match.claim!.matchId).sort()).toEqual(
      [first.matchId, real.matchId].sort(),
    );
    expect(claims.every((match) => !match.confirmed)).toBe(true);
  });

  it('writes to the shelter once for each claim', async () => {
    const shelter = await held();
    await world.deliver();
    const made = await claimant(shelter);
    await decide(made, 'ACCEPTED').expect(200);
    const first = (await world.deliver()).filter((mail) => mail.key === 'SHELTER_CLAIM_REQUESTED');
    expect(first).toHaveLength(1);
    await decide(made, 'PENDING').expect(200);
    await decide(made, 'ACCEPTED').expect(200);
    const again = (await world.deliver()).filter((mail) => mail.key === 'SHELTER_CLAIM_REQUESTED');
    expect(again).toHaveLength(0);
  });

  it('puts the claim with the whole chip number first and says it is urgent', async () => {
    const shelter = await held({ chipNumber: CHIP });
    await world.deliver();
    const other = await claimant(shelter);
    await decide(other, 'ACCEPTED').expect(200);
    const owner = await claimant(shelter, { chipNumber: CHIP });
    await decide(owner, 'ACCEPTED').expect(200);

    const [first] = (await panel(shelter)).matches!;
    expect(first!.claim).toEqual({ matchId: owner.matchId, state: 'REQUESTED', chipMatch: true });
    const urgent = (await world.deliver()).filter((mail) => /urgente/i.test(mail.subject));
    expect(urgent).toHaveLength(1);
    // Still the shelter's to decide: it has the animal in front of it.
    expect((await row(shelter)).status).toBe('ACTIVE');
  });

  it('cannot be used to learn what the shelter recorded', async () => {
    const shelter = await held({ chipNumber: CHIP });
    const made = await claimant(shelter);
    const accepted = await decide(made, 'ACCEPTED').expect(200);
    const result = dataOf<MatchDecisionResult>(accepted);
    expect(result.suggestedFields).toBeUndefined();
    expect(result.suggestClose).toBe(false);

    const applied = await made.owner
      .post(`/matches/${made.matchId}/apply-fields`)
      .send({ fields: ['chipNumber'] });
    expect(applied.status).toBe(409);
    expect(errorOf(applied).code).toBe('MATCH_NOT_ACCEPTED');
  });

  it('counts in the contacts of the day of the account', async () => {
    const owner = await signed('greedy');
    const report = await lose(owner, { ...ALL_DOG, name: 'Toby' });
    const statuses: number[] = [];
    const member = await signed('refuge');
    const { shelterId } = await foundShelter(world, admin, member);
    for (let i = 0; i < 6; i += 1) {
      const sighting = await takenIn(member, shelterId);
      const proposed = await owner
        .post(`/lost-reports/${report.id}/matches`)
        .send({ sightingId: sighting.id, acknowledgeMismatch: true });
      const { id } = dataOf<{ id: string }>(proposed);
      statuses.push(
        (await owner.post(`/matches/${id}/decision`).send({ status: 'ACCEPTED' })).status,
      );
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });
});

describe('a claim that was never true', () => {
  it('closed as found, the animal stays where it was', async () => {
    const shelter = await held();
    const fake = await claimant(shelter);
    await decide(fake, 'ACCEPTED').expect(200);
    await close(fake, { reason: 'FOUND', resolvingMatchId: fake.matchId }).expect(200);

    expect((await row(shelter)).status).toBe('ACTIVE');
    expect((await page(shelter)).sightings.map(({ id }) => id)).toContain(shelter.sighting);
    await shelter.member
      .post(shelter.animals)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: shelter.sighting })
      .expect(201);
  });

  it('taken back, leaves the adoption listing as it was', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const before = await profile(animal.id);
    const fake = await claimant(shelter);
    await decide(fake, 'ACCEPTED').expect(200);
    await decide(fake, 'PENDING').expect(200);

    const after = await profile(animal.id);
    expect(after.status).toBe('ADOPTION_AVAILABLE');
    expect(after).toMatchObject({ name: before.name, temperament: before.temperament });
    expect((await page(shelter)).animals.map(({ code }) => code)).toContain(animal.code);
    expect((await panel(shelter)).matches!.filter((match) => match.claim)).toEqual([]);
  });
});

describe('what the shelter answers', () => {
  it('accepting closes its listing and blocks the other claims', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const owner = await claimant(shelter);
    const other = await claimant(shelter);
    await decide(owner, 'ACCEPTED').expect(200);
    await decide(other, 'ACCEPTED').expect(200);
    await world.deliver();

    await answer(shelter, owner, 'accept').expect(200);

    expect((await row(shelter)).status).toBe('CONFIRMED');
    expect((await profile(animal.id)).status).toBe('RECLAIMED');
    expect((await seenBy(owner)).shelterClaim).toEqual({ state: 'ACCEPTED' });
    expect((await seenBy(other)).status).toBe('BLOCKED');
    const told = await world.deliver();
    expect(told.filter((mail) => mail.key === 'SHELTER_CLAIM_ANSWERED')).toHaveLength(1);
  });

  it('accepting and then rejecting puts everything back', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const owner = await claimant(shelter);
    const other = await claimant(shelter);
    await decide(owner, 'ACCEPTED').expect(200);
    await decide(other, 'ACCEPTED').expect(200);
    await answer(shelter, owner, 'accept').expect(200);
    await answer(shelter, owner, 'reject').expect(200);

    expect(await row(shelter)).toMatchObject({ status: 'ACTIVE', animalId: animal.id });
    expect((await profile(animal.id)).status).toBe('ADOPTION_AVAILABLE');
    expect((await seenBy(owner)).shelterClaim).toEqual({ state: 'REJECTED' });
    expect(await seenBy(other)).toMatchObject({
      status: 'ACCEPTED',
      shelterClaim: { state: 'REQUESTED' },
    });
    expect((await page(shelter)).animals.map(({ code }) => code)).toContain(animal.code);
  });

  it('the owner taking it back after that also puts everything back', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const owner = await claimant(shelter);
    await decide(owner, 'ACCEPTED').expect(200);
    await answer(shelter, owner, 'accept').expect(200);
    await world.deliver();
    await decide(owner, 'REJECTED').expect(200);

    expect(await row(shelter)).toMatchObject({ status: 'ACTIVE', animalId: animal.id });
    expect((await profile(animal.id)).status).toBe('ADOPTION_AVAILABLE');
    const told = await world.deliver();
    expect(told.map((mail) => mail.key)).toContain('SHELTER_CLAIM_REQUESTED');
  });

  it('a no is remembered, also from another report of the same person', async () => {
    const shelter = await held();
    const made = await claimant(shelter);
    await decide(made, 'ACCEPTED').expect(200);
    await answer(shelter, made, 'reject').expect(200);
    await close(made, { reason: 'OTHER' }).expect(200);
    await world.deliver();

    const report = await lose(made.owner, { ...ALL_DOG, name: 'Again' });
    const proposed = await made.owner
      .post(`/lost-reports/${report.id}/matches`)
      .send({ sightingId: shelter.sighting, acknowledgeMismatch: true });
    const matchId = dataOf<{ id: string }>(proposed).id;
    const asked = await made.owner
      .post(`/matches/${matchId}/decision`)
      .send({ status: 'ACCEPTED' })
      .expect(200);

    expect(dataOf<MatchDecisionResult>(asked).match.shelterClaim).toEqual({ state: 'REJECTED' });
    const mails = await world.deliver();
    expect(mails.filter((mail) => mail.key === 'SHELTER_CLAIM_REQUESTED')).toEqual([]);
  });

  it('has to be given before the animal leaves the shelter', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const made = await claimant(shelter);
    await decide(made, 'ACCEPTED').expect(200);
    const base = `${shelter.animals}/${animal.id}`;
    await shelter.member.patch(base).send({ status: 'ADOPTION_RESERVED' }).expect(200);

    const adopted = await shelter.member.patch(base).send({ status: 'ADOPTED' });
    expect(errorOf(adopted).code).toBe('CLAIM_PENDING');
    const closed = await shelter.member.post(`${shelter.sightings}/${shelter.sighting}/close`);
    expect(errorOf(closed).code).toBe('CLAIM_PENDING');

    await answer(shelter, made, 'reject').expect(200);
    await shelter.member.patch(base).send({ status: 'ADOPTED' }).expect(200);
  });

  it('cannot be given to a claim that was taken back, nor by anybody else', async () => {
    const shelter = await held();
    const made = await claimant(shelter);
    await decide(made, 'ACCEPTED').expect(200);
    const stranger = await held();
    await stranger.member
      .post(`${stranger.sightings}/${shelter.sighting}/claims/${made.matchId}/accept`)
      .expect(404);
    await made.owner
      .post(`${shelter.sightings}/${shelter.sighting}/claims/${made.matchId}/accept`)
      .expect(404);

    await decide(made, 'UNSURE').expect(200);
    const late = await answer(shelter, made, 'accept');
    expect(errorOf(late).code).toBe('CLAIM_WITHDRAWN');
  });
});

describe('a yes that stops holding', () => {
  async function confirmed() {
    const shelter = await held();
    const animal = await offered(shelter);
    const owner = await claimant(shelter);
    await decide(owner, 'ACCEPTED').expect(200);
    await answer(shelter, owner, 'accept').expect(200);
    await world.deliver();
    return { shelter, animal, owner };
  }
  const toShelter = async () =>
    (await world.deliver()).filter((mail) => mail.key === 'SHELTER_CLAIM_REQUESTED');

  it('is told to the shelter when the report ends without that animal', async () => {
    const { shelter, animal, owner } = await confirmed();
    await close(owner, { reason: 'OTHER' }).expect(200);

    expect((await row(shelter)).status).toBe('ACTIVE');
    expect((await profile(animal.id)).status).toBe('ADOPTION_AVAILABLE');
    const told = await toShelter();
    expect(told).toHaveLength(1);
    expect(told[0]!.text).toContain('sin efecto');
  });

  it('is told once when the owner takes it back', async () => {
    const { owner } = await confirmed();
    await decide(owner, 'UNSURE').expect(200);

    expect(await toShelter()).toHaveLength(1);
  });

  it('is not told to the shelter that takes it back itself', async () => {
    const { shelter, owner } = await confirmed();
    await answer(shelter, owner, 'reject').expect(200);

    expect(await toShelter()).toEqual([]);
  });

  it('leaves one consistent answer when both sides move at once', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const owner = await claimant(shelter);
    await decide(owner, 'ACCEPTED').expect(200);

    const [accepted, undone] = await Promise.all([
      answer(shelter, owner, 'accept'),
      decide(owner, 'PENDING'),
    ]);

    expect([200, 409]).toContain(accepted.status);
    expect(undone.status).toBe(200);
    expect((await row(shelter)).status).toBe('ACTIVE');
    expect((await profile(animal.id)).status).toBe('ADOPTION_AVAILABLE');
  });
});

describe('the administration', () => {
  const takeDown = (made: Claimant) =>
    admin
      .post(`/admin/cases/REPORT/${made.report.id}/resolve`)
      .send({ action: 'REMOVE', note: 'False report', reason: 'SCAM' })
      .expect(204);

  it('taking down a report gives back what it had been given', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const fake = await claimant(shelter);
    await decide(fake, 'ACCEPTED').expect(200);
    await answer(shelter, fake, 'accept').expect(200);
    await takeDown(fake);

    expect(await row(shelter)).toMatchObject({ status: 'ACTIVE', animalId: animal.id });
    expect((await profile(animal.id)).status).toBe('ADOPTION_AVAILABLE');
  });

  it('also what was put away when the report closed', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const fake = await claimant(shelter);
    await decide(fake, 'ACCEPTED').expect(200);
    await answer(shelter, fake, 'accept').expect(200);
    await close(fake, { reason: 'FOUND', resolvingMatchId: fake.matchId }).expect(200);
    expect((await row(shelter)).status).toBe('ARCHIVED');
    await takeDown(fake);

    expect(await row(shelter)).toMatchObject({ status: 'ACTIVE', animalId: animal.id });
    expect((await profile(animal.id)).status).toBe('ADOPTION_AVAILABLE');
    await shelter.member.post(`${shelter.sightings}/${shelter.sighting}/close`).expect(200);
  });

  it('shows the shelter what was put away as found, and lets it take its yes back', async () => {
    const shelter = await held();
    const animal = await offered(shelter);
    const family = await claimant(shelter);
    await decide(family, 'ACCEPTED').expect(200);
    await answer(shelter, family, 'accept').expect(200);
    await close(family, { reason: 'FOUND', resolvingMatchId: family.matchId }).expect(200);

    expect(await panel(shelter)).toMatchObject({
      status: 'ARCHIVED',
      closedAsFound: { matchId: family.matchId },
    });

    // The animal never left: the shelter takes its yes back.
    await answer(shelter, family, 'reject').expect(200);

    const reopened = await panel(shelter);
    expect(reopened.status).toBe('ACTIVE');
    expect(reopened).not.toHaveProperty('closedAsFound');
    expect((await profile(animal.id)).status).toBe('ADOPTION_AVAILABLE');
    expect((await page(shelter)).animals.map(({ code }) => code)).toContain(animal.code);
  });

  it('asks the shelter again when the family it reopened after reports it once more', async () => {
    const shelter = await held();
    const family = await claimant(shelter);
    await decide(family, 'ACCEPTED').expect(200);
    await answer(shelter, family, 'accept').expect(200);
    await close(family, { reason: 'FOUND', resolvingMatchId: family.matchId }).expect(200);
    await answer(shelter, family, 'reject').expect(200);
    await world.deliver();

    // The same dog is lost again, or the shelter reopened it by mistake.
    const report = await lose(family.owner, { ...ALL_DOG, name: 'Toby' });
    const proposed = await family.owner
      .post(`/lost-reports/${report.id}/matches`)
      .send({ sightingId: shelter.sighting, acknowledgeMismatch: true });
    const again = { ...family, report, matchId: dataOf<{ id: string }>(proposed).id };
    await decide(again, 'ACCEPTED').expect(200);

    expect((await seenBy(again)).shelterClaim).toEqual({ state: 'REQUESTED' });
    const mails = await world.deliver();
    expect(mails.map((mail) => mail.key)).toContain('SHELTER_CLAIM_REQUESTED');
  });

  it('reopens one that had no profile of the shelter', async () => {
    const shelter = await held();
    const family = await claimant(shelter);
    await decide(family, 'ACCEPTED').expect(200);
    await answer(shelter, family, 'accept').expect(200);
    await close(family, { reason: 'FOUND', resolvingMatchId: family.matchId }).expect(200);

    await answer(shelter, family, 'reject').expect(200);

    expect((await row(shelter)).status).toBe('ACTIVE');
  });

  it('gives back a sighting of a neighbour that a false report had put away', async () => {
    const finder = await signed('finder');
    const published = await finder.report(
      { ...found(), inCustody: false, contact: { email: finder.email } },
      await picture(),
    );
    const sighting = dataOf<{ sighting: { id: string } }>(published).sighting.id;
    const liar = await signed('liar');
    const report = await lose(liar, { ...ALL_DOG, name: 'Toby' });
    const proposed = await liar
      .post(`/lost-reports/${report.id}/matches`)
      .send({ sightingId: sighting, acknowledgeMismatch: true });
    const matchId = dataOf<{ id: string }>(proposed).id;
    await liar.post(`/matches/${matchId}/decision`).send({ status: 'ACCEPTED' }).expect(200);
    const made = { owner: liar, report, matchId };
    await close(made, { reason: 'FOUND', resolvingMatchId: matchId }).expect(200);
    await takeDown(made);

    const after = await world.prisma.sighting.findUniqueOrThrow({ where: { id: sighting } });
    expect(after.status).toBe('ACTIVE');
  });
});

describe('an animal confirmed before the shelter had it', () => {
  it('becomes a claim the shelter answers', async () => {
    const finder = await signed('brings');
    const published = await finder.report(
      {
        ...found(),
        inCustody: true,
        currentLocation: 'HOME',
        contact: { email: finder.email },
      },
      await picture(),
    );
    const sighting = dataOf<{ sighting: { id: string } }>(published).sighting.id;
    const owner = await signed('owner');
    const report = await lose(owner, { ...ALL_DOG, name: 'Toby' });
    const proposed = await owner
      .post(`/lost-reports/${report.id}/matches`)
      .send({ sightingId: sighting, acknowledgeMismatch: true });
    const matchId = dataOf<{ id: string }>(proposed).id;
    await owner.post(`/matches/${matchId}/decision`).send({ status: 'ACCEPTED' }).expect(200);

    const member = await signed('refuge');
    const { shelterId } = await foundShelter(world, admin, member);
    const asked = await finder.post(`/sightings/${sighting}/transfers`).send({ shelterId });
    const transferId = dataOf<{ id: string }>(asked).id;
    const version = await transferVersion(member, shelterId, transferId);
    await member.post(`/transfers/${transferId}/accept`).send({ version }).expect(200);

    const after = await world.prisma.sighting.findUniqueOrThrow({ where: { id: sighting } });
    expect(after.status).toBe('ACTIVE');
    expect(after.animalId).not.toBeNull();
    const match = await world.prisma.match.findUniqueOrThrow({
      where: { id: matchId },
      include: { shelterClaim: true },
    });
    expect(match).toMatchObject({ status: 'ACCEPTED', holdsSighting: false });
    expect(match.shelterClaim?.status).toBe('REQUESTED');
  });
});

describe('a shelter that publishes', () => {
  it('lists first the animals somebody is waiting for an answer about', async () => {
    const shelter = await held();
    const made = await claimant(shelter);
    await decide(made, 'ACCEPTED').expect(200);
    await publishIn(shelter.member, shelter.shelterId, found(), await picture()).expect(201);
    const list = dataOf<ShelterSighting[]>(
      await shelter.member.get(`${shelter.sightings}?withMatches=true`).expect(200),
    );
    expect(list[0]!.id).toBe(shelter.sighting);
  });

  it('lists the latest taken in first, whatever the order they were entered', async () => {
    const shelter = await held({ occurredAt: hoursAgo(1) });
    const older = await takenIn(shelter.member, shelter.shelterId, { occurredAt: hoursAgo(90) });
    const middle = await takenIn(shelter.member, shelter.shelterId, { occurredAt: hoursAgo(30) });

    const list = dataOf<ShelterSighting[]>(
      await shelter.member.get(`${shelter.sightings}?withMatches=true`).expect(200),
    );

    expect(list.map(({ id }) => id)).toEqual([shelter.sighting, middle.id, older.id]);
  });
});
