// A shelter can be talked into saying yes and then closing what it holds. The
// administration puts it back as it was before that yes, and writes down why.
import { randomUUID } from 'node:crypto';
import type { CaseDetail, OwnerMatch } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, ALL_DOG, foundShelter, lose, reauthenticate, takenIn } from './kit.js';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('false_claim');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

/** A shelter offering a dog for adoption. */
async function offering() {
  const member = await signed('refuge');
  const { shelterId } = await foundShelter(world, admin, member);
  const { id: sighting } = await takenIn(member, shelterId);
  const animals = `/shelters/${shelterId}/animals`;
  const animal = dataOf<{ id: string; code: string }>(
    await member.post(animals).set('Idempotency-Key', randomUUID()).send({ sightingId: sighting }),
  );
  await member
    .patch(`${animals}/${animal.id}`)
    .send({ name: 'Canela', temperament: 'Muy tranquila', adoptionRequirements: 'Casa' })
    .expect(200);
  return { member, shelterId, sighting, animal };
}
type Shelter = Awaited<ReturnType<typeof offering>>;

async function claimant(shelter: Shelter) {
  const owner = await signed('owner');
  const report = await lose(owner, { ...ALL_DOG, name: 'Toby' });
  const proposed = await owner
    .post(`/lost-reports/${report.id}/matches`)
    .send({ sightingId: shelter.sighting, acknowledgeMismatch: true });
  const { id: matchId } = dataOf<{ id: string }>(proposed);
  return { owner, report, matchId };
}
type Claimant = Awaited<ReturnType<typeof claimant>>;

const decide = (made: Claimant, status: string) =>
  made.owner.post(`/matches/${made.matchId}/decision`).send({ status });
const sightings = (shelter: Shelter) => `/shelters/${shelter.shelterId}/sightings`;
const sayYes = (shelter: Shelter, made: Claimant) =>
  shelter.member
    .post(`${sightings(shelter)}/${shelter.sighting}/claims/${made.matchId}/accept`)
    .expect(200);
const closeIt = (shelter: Shelter) =>
  shelter.member.post(`${sightings(shelter)}/${shelter.sighting}/close`).expect(200);
const reopen = (id: string, note: unknown = 'The refuge rang: it was not theirs') =>
  admin.post(`/admin/sightings/${id}/reopen`).send({ note });

const row = (shelter: Shelter) =>
  world.prisma.sighting.findUniqueOrThrow({ where: { id: shelter.sighting } });
const profile = (shelter: Shelter) =>
  world.prisma.animal.findUniqueOrThrow({ where: { id: shelter.animal.id } });
const seenBy = async (made: Claimant) =>
  dataOf<OwnerMatch>(await made.owner.get(`/matches/${made.matchId}`).expect(200));
const listed = async (shelter: Shelter) =>
  dataOf<{ animals: { code: string }[] }>(
    await world.person('reader').get(`/public/shelters/${shelter.shelterId}`).expect(200),
  );

/** A false yes, followed by the shelter closing what it had. */
async function fooled() {
  const shelter = await offering();
  const real = await claimant(shelter);
  const liar = await claimant(shelter);
  await decide(liar, 'ACCEPTED').expect(200);
  await sayYes(shelter, liar);
  await closeIt(shelter);
  expect((await profile(shelter)).status).toBe('RECLAIMED');
  await world.deliver();
  return { shelter, real, liar };
}

describe('a sighting closed after a false claim', () => {
  it('goes back to the shelter as it was before the yes', async () => {
    const { shelter, real, liar } = await fooled();

    await reopen(shelter.sighting).expect(204);

    expect(await row(shelter)).toMatchObject({
      status: 'ACTIVE',
      closedAt: null,
      closeCause: null,
      shelterId: shelter.shelterId,
      animalId: shelter.animal.id,
    });
    expect((await profile(shelter)).status).toBe('ADOPTION_AVAILABLE');
    // Offered again, under the same code as before.
    const offered = (await listed(shelter)).animals.map(({ code }) => code);
    expect(offered).toContain(shelter.animal.code);
    expect((await seenBy(liar)).shelterClaim).toEqual({ state: 'REJECTED' });
    expect((await seenBy(real)).status).toBe('PENDING');
    const mails = await world.deliver();
    expect(mails.map(({ subject }) => subject)).toContain('Una confirmación ha quedado sin efecto');
  });

  it('lets the real owner ask and be answered, and never the liar again', async () => {
    const { shelter, real, liar } = await fooled();
    await reopen(shelter.sighting).expect(204);

    await decide(liar, 'PENDING').expect(200);
    await decide(liar, 'ACCEPTED').expect(200);
    expect((await seenBy(liar)).shelterClaim).toEqual({ state: 'REJECTED' });
    await decide(real, 'ACCEPTED').expect(200);
    await sayYes(shelter, real);

    expect((await row(shelter)).status).toBe('CONFIRMED');
  });

  it('never hears the liar from a new report either, after closing as found', async () => {
    const { shelter, liar } = await fooled();
    await liar.owner
      .post(`/lost-reports/${liar.report.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId: liar.matchId })
      .expect(200);
    await reopen(shelter.sighting).expect(204);

    const report = await lose(liar.owner, { ...ALL_DOG, name: 'Toby' });
    const proposed = await liar.owner
      .post(`/lost-reports/${report.id}/matches`)
      .send({ sightingId: shelter.sighting, acknowledgeMismatch: true });
    const again = { ...liar, report, matchId: dataOf<{ id: string }>(proposed).id };
    await decide(again, 'ACCEPTED').expect(200);

    expect((await seenBy(again)).shelterClaim).toEqual({ state: 'REJECTED' });
  });

  it('writes down who did it and why', async () => {
    const { shelter } = await fooled();

    await reopen(shelter.sighting, 'Papers checked at the refuge').expect(204);

    const entry = await world.prisma.adminAuditLog.findFirstOrThrow({
      where: { action: 'SIGHTING_REOPENED', targetId: shelter.sighting },
    });
    expect(entry).toMatchObject({
      targetType: 'SIGHTING',
      reason: 'Papers checked at the refuge',
    });
  });

  it.each([
    ['closed their report as found', 'close'],
    ['taken the yes back', 'undo'],
    ['deleted their account', 'erase'],
  ])('can be recovered when the liar has since %s', async (_case, step) => {
    const { shelter, liar } = await fooled();
    if (step === 'close') {
      await liar.owner
        .post(`/lost-reports/${liar.report.id}/close`)
        .send({ reason: 'FOUND', resolvingMatchId: liar.matchId })
        .expect(200);
    } else if (step === 'undo') {
      await decide(liar, 'REJECTED').expect(200);
    } else {
      await reauthenticate(world, liar.owner);
      await liar.owner.delete('/me').send({}).expect(204);
    }

    await reopen(shelter.sighting).expect(204);

    expect((await row(shelter)).status).toBe('ACTIVE');
    expect((await profile(shelter)).status).toBe('ADOPTION_AVAILABLE');
  });

  it('is offered to the administration only when it can be put back', async () => {
    const { shelter } = await fooled();
    const closed = await offering();
    await closeIt(closed);
    const offered = async (id: string) =>
      dataOf<CaseDetail>(await admin.get(`/admin/cases/SIGHTING/${id}`).expect(200)).content
        .reopenable;

    expect(await offered(shelter.sighting)).toBe(true);
    expect(await offered(closed.sighting)).toBe(false);
    await reopen(shelter.sighting).expect(204);
    expect(await offered(shelter.sighting)).toBe(false);
  });

  it.each(['revoked', 'frozen'])(
    'is not put back in the name of a shelter that has been %s',
    async (state) => {
      const { shelter } = await fooled();
      if (state === 'frozen') {
        await world.prisma.shelter.update({
          where: { id: shelter.shelterId },
          data: { status: 'FROZEN' },
        });
      } else {
        await world.prisma.verificationRequest.updateMany({
          where: { shelterId: shelter.shelterId },
          data: { status: 'REVOKED', revocationReason: 'Not a shelter' },
        });
      }

      const offered = dataOf<CaseDetail>(
        await admin.get(`/admin/cases/SIGHTING/${shelter.sighting}`).expect(200),
      );
      const refused = await reopen(shelter.sighting);

      expect(offered.content.reopenable).toBe(false);
      expect([refused.status, errorOf(refused).code]).toEqual([409, 'SHELTER_NOT_AVAILABLE']);
      expect((await row(shelter)).status).toBe('CLOSED');
    },
  );

  it('is recovered once, however many ask at the same time', async () => {
    const { shelter } = await fooled();

    const answers = await Promise.all([1, 2].map(() => reopen(shelter.sighting).then((a) => a)));

    expect(answers.map((answer) => answer.status).sort()).toEqual([204, 409]);
  });

  it('is left alone without a yes, while it is open, and without a reason', async () => {
    const closed = await offering();
    await closeIt(closed);
    const open = await offering();
    const made = await claimant(open);
    await decide(made, 'ACCEPTED').expect(200);
    await sayYes(open, made);
    const { shelter } = await fooled();

    for (const id of [closed.sighting, open.sighting]) {
      const refused = await reopen(id);
      expect([refused.status, errorOf(refused).code]).toEqual([409, 'INVALID_TRANSITION']);
    }
    await reopen(randomUUID()).expect(404);
    await reopen(shelter.sighting, ' ').expect(400);
    await shelter.member.post(`/admin/sightings/${shelter.sighting}/reopen`).expect(404);

    expect((await row(closed)).status).toBe('CLOSED');
    expect((await row(open)).status).toBe('CONFIRMED');
    expect((await row(shelter)).status).toBe('CLOSED');
  });
});
