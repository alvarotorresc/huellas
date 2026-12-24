// Who keeps seeing what once an animal is with a shelter, what an owner costs when
// the other side is a shelter, and what a revoked one can no longer do.
import { randomUUID } from 'node:crypto';
import type {
  CreatedSighting,
  MatchDecisionResult,
  OwnerMatch,
  ShelterAnimal,
  ShelterSighting,
  ShelterTransfer,
  Transfer,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import {
  administrator,
  ALL_DOG,
  foundShelter,
  lose,
  NEARBY,
  reauthenticate,
  takenIn,
  transferVersion,
} from './kit.js';

const PHONE = '+34699000111';

let world: World;
let admin: Person;
let lucia: Person;
let shelterId: string;
let requestId: string;

beforeAll(async () => {
  world = await createWorld('shelter_custody');
  admin = await administrator(world);
  lucia = await world.person('lucia').signUp();
  ({ shelterId, requestId } = await foundShelter(world, admin, lucia));
});

afterAll(async () => {
  await world.close();
});

const afterTwoMinutes = () => new Date(Date.now() + 3 * 60 * 1000);

/** A dog somebody keeps at home, with an account or without one. */
async function keep(finder: Person, changes: object = {}): Promise<CreatedSighting> {
  const published = await finder.report(
    {
      species: 'DOG',
      inCustody: true,
      currentLocation: 'HOME',
      location: { ...NEARBY, source: 'DEVICE' },
      occurredAt: hoursAgo(3),
      colors: ['BROWN'],
      size: 'MEDIUM',
      coatLength: 'SHORT',
      collar: 'NO',
      contact: { email: finder.email, phone: PHONE },
      ...changes,
    },
    await picture(),
  );
  return dataOf<CreatedSighting>(published);
}

async function handIn(finder: Person, { sighting, sightingToken }: CreatedSighting) {
  const asked = await finder
    .post(`/sightings/${sighting.id}/transfers`)
    .set('x-sighting-token', sightingToken)
    .send({ shelterId })
    .expect(201);
  return dataOf<Transfer>(asked).id;
}

const accept = async (transferId: string) => {
  const version = await transferVersion(lucia, shelterId, transferId);
  const accepted = await lucia
    .post(`/transfers/${transferId}/accept`)
    .send({ version })
    .expect(200);
  return dataOf<ShelterTransfer>(accepted);
};

const matchOf = async (owner: Person, reportId: string, sightingId: string) => {
  const matches = dataOf<OwnerMatch[]>(await owner.get(`/lost-reports/${reportId}/matches`));
  return matches.find((match) => match.sighting.id === sightingId)!;
};

const decide = (owner: Person, matchId: string, status = 'ACCEPTED') =>
  owner.post(`/matches/${matchId}/decision`).send({ status });

describe('a dog claimed before it reaches the shelter', () => {
  let finder: Person;
  let owner: Person;
  let found: CreatedSighting;
  let report: { id: string; code: string };
  let matchId: string;
  let undoToken: string;
  let responses: unknown[];

  beforeAll(async () => {
    finder = world.person('vera');
    owner = await world.person('carlos').signUp();
    found = await keep(finder);
    report = await lose(owner, { ...ALL_DOG, name: 'Nala' }, NEARBY);
    await finder
      .post(`/sightings/${found.sighting.id}/links`)
      .set('x-sighting-token', found.sightingToken)
      .send({ reportCodes: [report.code] })
      .expect(200);
    await world.deliver();
    matchId = (await matchOf(owner, report.id, found.sighting.id)).id;
    await decide(owner, matchId).expect(200);
    const mails = await world.deliver();
    undoToken = /#(c\.[\w.-]+)/.exec(mails.find((mail) => mail.to === 'vera')!.text)![1]!;
  });

  it('should become a claim the shelter answers, and tell the owner where it is now', async () => {
    const profiles = await world.prisma.animal.count();
    const accepted = await accept(await handIn(finder, found));

    expect(accepted.confirmedBy).toMatchObject([{ reportName: 'Nala' }]);
    // The shelter has its own profile of the dog until it agrees whose it is.
    expect(await world.prisma.animal.count()).toBe(profiles + 1);
    expect((await matchOf(owner, report.id, found.sighting.id)).shelterClaim).toEqual({
      state: 'REQUESTED',
    });
    const mails = await world.deliver();
    expect(summary(mails)).toEqual([
      'ANIMAL_NOW_AT_SHELTER → carlos',
      'SHELTER_CLAIM_REQUESTED → hola@ribera.example',
      'TRANSFER_REQUESTED → hola@ribera.example',
      'TRANSFER_RESOLVED → vera',
    ]);
    responses = [accepted];
  });

  it('should answer the owner with the shelter from then on', async () => {
    const contact = await owner.get(`/matches/${matchId}/contact`).expect(200);

    expect(contact.body).toMatchObject({
      data: { kind: 'SHELTER', publicEmail: 'hola@ribera.example' },
    });
    responses.push(contact.body, (await owner.get(`/lost-reports/${report.id}/matches`)).body);
  });

  it('should show her contact to nobody else afterwards', async () => {
    const id = found.sighting.id;
    responses.push(
      (await lucia.get(`/shelters/${shelterId}/transfers`).expect(200)).body,
      (await lucia.get(`/shelters/${shelterId}/sightings?withMatches=true`).expect(200)).body,
      (await lucia.get(`/shelters/${shelterId}/animals`).expect(200)).body,
      (await owner.get(`/public/sightings/${id}`).expect(200)).body,
      (await owner.get(`/public/shelters/${shelterId}`).expect(200)).body,
    );
    for (const body of responses) {
      expect(JSON.stringify(body)).not.toContain(finder.email);
      expect(JSON.stringify(body)).not.toContain(PHONE.slice(1));
    }
  });

  it('should close the links she was sent before handing the dog in', async () => {
    const view = await finder.post('/contact-requests/view').send({ token: undoToken });
    const undo = await finder.post('/contact-requests/undo').send({ token: undoToken });

    expect([view.status, undo.status]).toEqual([400, 400]);
    expect(errorOf(undo).code).toBe('LINK_EXPIRED');
    expect((await matchOf(owner, report.id, found.sighting.id)).status).toBe('ACCEPTED');
  });
});

describe('the contacts of an owner and a shelter', () => {
  it('should not count what a shelter publishes against the free contact', async () => {
    const owner = await world.person('marta').signUp();
    const held = await takenIn(lucia, shelterId, { colors: ['BLACK'], size: 'LARGE' });
    const first = await lose(owner, { ...ALL_DOG, colors: ['BLACK'], size: 'LARGE' }, NEARBY, 20);
    await world.deliver(afterTwoMinutes());
    await decide(owner, (await matchOf(owner, first.id, held.id)).id).expect(200);

    // Her first contact of a person in thirty days is still shown at once.
    const finder = world.person('nico');
    const seen = await keep(finder, { colors: ['WHITE'], size: 'SMALL' });
    const second = await lose(owner, { ...ALL_DOG, colors: ['WHITE'], size: 'SMALL' }, NEARBY, 20);
    await world.deliver(afterTwoMinutes());
    const shown = await decide(
      owner,
      (await matchOf(owner, second.id, seen.sighting.id)).id,
    ).expect(200);

    expect(dataOf<MatchDecisionResult>(shown).contact).toMatchObject({ email: finder.email });
    await world.deliver();
  });

  it('should drop a question left waiting once the shelter has the dog', async () => {
    const owner = await world.person('pilar').signUp();
    const first = world.person('oto');
    const seenFirst = await keep(first, { colors: ['GREY'], size: 'SMALL' });
    const firstReport = await lose(owner, { ...ALL_DOG, colors: ['GREY'], size: 'SMALL' }, NEARBY);
    await world.deliver(afterTwoMinutes());
    await decide(owner, (await matchOf(owner, firstReport.id, seenFirst.sighting.id)).id);

    const second = world.person('ivan');
    const seenSecond = await keep(second, { colors: ['TAN'], size: 'LARGE' });
    const report = await lose(owner, { ...ALL_DOG, colors: ['TAN'], size: 'LARGE' }, NEARBY);
    await world.deliver(afterTwoMinutes());
    const asked = await matchOf(owner, report.id, seenSecond.sighting.id);
    await decide(owner, asked.id).expect(200);
    expect((await matchOf(owner, report.id, seenSecond.sighting.id)).contactRequest?.state).toBe(
      'WAITING',
    );

    await accept(await handIn(second, seenSecond));

    const waiting = await matchOf(owner, report.id, seenSecond.sighting.id);
    expect(waiting.contactRequest).toBeUndefined();
    const decided = await decide(owner, asked.id).expect(200);
    expect(dataOf<MatchDecisionResult>(decided).contact).toMatchObject({ kind: 'SHELTER' });
    await world.deliver();
  });
});

describe('an owner who turns up in person', () => {
  it('should get the dog back even when it was already reserved', async () => {
    const held = await takenIn(lucia, shelterId, { colors: ['BROWN', 'WHITE'] });
    const offered = await lucia
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: held.id })
      .expect(201);
    const { id } = dataOf<ShelterAnimal>(offered);
    await lucia
      .patch(`/shelters/${shelterId}/animals/${id}`)
      .send({ status: 'ADOPTION_RESERVED' })
      .expect(200);

    const closed = await lucia
      .post(`/shelters/${shelterId}/sightings/${held.id}/close`)
      .expect(200);

    expect(dataOf<ShelterSighting>(closed)).toMatchObject({ status: 'CLOSED', animal: null });
    expect(await world.prisma.animal.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'AT_HOME',
      shelterId: null,
    });
    // Closing again changes nothing.
    await lucia.post(`/shelters/${shelterId}/sightings/${held.id}/close`).expect(200);
  });
});

describe('deleting the account of whoever brought an animal', () => {
  it('should leave the animal at the shelter and nothing of them with it', async () => {
    const finder = await world.person('lola').signUp();
    const found = await keep(finder, { colors: ['BLACK', 'WHITE'] });
    await accept(await handIn(finder, found));
    const pending = await keep(finder, { colors: ['TRICOLOR'] });
    const pendingId = await handIn(finder, pending);
    await world.deliver();

    await reauthenticate(world, finder);
    await finder.delete('/me').send({}).expect(204);
    await world.deliver();

    const id = found.sighting.id;
    expect(await world.prisma.sightingContact.count({ where: { sightingId: id } })).toBe(0);
    const stored = await world.prisma.sighting.findUniqueOrThrow({ where: { id } });
    expect(stored).toMatchObject({ shelterId, status: 'ACTIVE', authorUserId: null });
    expect([stored.exactLat, stored.exactLng]).toEqual([stored.publicLat, stored.publicLng]);
    const [lapsed] = await world.prisma.transfer.findMany({ where: { id: pendingId } });
    expect(lapsed).toMatchObject({ status: 'EXPIRED', fromUserId: null });
    expect(await world.prisma.transfer.count({ where: { fromUserId: { not: null } } })).toBe(0);
  });
});

describe('a shelter that loses its verification with animals inside', () => {
  let sightingId: string;
  let animal: ShelterAnimal;
  let waiting: { finder: Person; transferId: string; found: CreatedSighting };

  beforeAll(async () => {
    sightingId = (await takenIn(lucia, shelterId, { colors: ['TABBY'], species: 'CAT' })).id;
    const offered = await lucia
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'CAT', name: 'Pipa', colors: ['BLACK'] } })
      .expect(201);
    animal = dataOf<ShelterAnimal>(offered);
    await lucia
      .post(`/shelters/${shelterId}/animals/${animal.id}/photos`)
      .set('Idempotency-Key', randomUUID())
      .attach('file', await picture(), 'pipa.jpg')
      .expect(201);
    const finder = world.person('rita');
    const found = await keep(finder, { colors: ['WHITE', 'BROWN'] });
    waiting = { finder, found, transferId: await handIn(finder, found) };
    await world.deliver();
    await admin
      .post(`/admin/verification-requests/${requestId}/revoke`)
      .send({ reason: 'An animal was sold' })
      .expect(200);
  });

  it('should free whoever was waiting for an answer, and tell them', async () => {
    const mails = await world.deliver();

    expect(mails.map((mail) => mail.to)).toContain('rita');
    const transfer = await world.prisma.transfer.findUniqueOrThrow({
      where: { id: waiting.transferId },
    });
    expect(transfer.status).toBe('EXPIRED');
    const again = await waiting.finder
      .post(`/sightings/${waiting.found.sighting.id}/transfers`)
      .set('x-sighting-token', waiting.found.sightingToken)
      .send({ shelterId })
      .expect(409);
    expect(errorOf(again).code).toBe('SHELTER_NOT_AVAILABLE');
  });

  it('should hide its animals, their photos and their codes', async () => {
    const visitor = world.person('visitor');
    const photo = await world.prisma.photo.findFirstOrThrow({ where: { animalId: animal.id } });

    await visitor.get(`/public/shelters/${shelterId}`).expect(404);
    await visitor.get(`/public/codes/${animal.code}`).expect(404);
    await visitor.get(`/public/sightings/${sightingId}`).expect(404);
    await visitor.get(`/media/${photo.id}/thumb`).expect(404);
    const interest = await visitor
      .post(`/public/animals/${animal.code}/interests`)
      .set('Idempotency-Key', randomUUID())
      .send({ name: 'Ana', email: 'ana@example.test', captcha: await visitor.solvedCaptcha() })
      .expect(404);
    expect(errorOf(interest).code).toBe('NOT_AVAILABLE');
  });

  it('should let its members do nothing more with them', async () => {
    const refused = [
      lucia.get(`/shelters/${shelterId}/sightings`),
      lucia.get(`/shelters/${shelterId}/animals`),
      lucia.get(`/shelters/${shelterId}/transfers`),
      lucia.patch(`/shelters/${shelterId}`).send({ name: 'Another name' }),
      lucia.patch(`/shelters/${shelterId}/animals/${animal.id}`).send({ status: 'ADOPTED' }),
      lucia.post(`/shelters/${shelterId}/sightings/${sightingId}/close`),
      lucia
        .post(`/shelters/${shelterId}/sightings`)
        .set('Idempotency-Key', randomUUID())
        .field(
          'data',
          JSON.stringify({
            species: 'DOG',
            location: { ...NEARBY, source: 'DEVICE' },
            occurredAt: hoursAgo(1),
          }),
        ),
    ];

    for (const attempt of refused) {
      expect([(await attempt).status, attempt.url]).toEqual([403, attempt.url]);
    }
    const profile = await lucia.get(`/shelters/${shelterId}`).expect(200);
    expect(profile.body).toMatchObject({ data: { verification: 'REVOKED' } });
  });
});
