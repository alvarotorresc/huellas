// A neighbour finds a dog that nobody has reported and, weeks later, cannot keep
// her: a shelter takes her in. Her family turns up afterwards, and theirs is the
// profile that counts. Another dog reaches the same shelter from somebody who left
// no way of being written to, and a third is adopted before anybody looks for it.
import type {
  CreatedSighting,
  MatchDecisionResult,
  OwnerMatch,
  PublicSighting,
  ShelterAnimal,
  ShelterTransfer,
  Transfer,
} from '@huellas/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectNoPersonalData } from '../../src/common/testing/public-response.js';
import {
  administrator,
  ALL_DOG,
  foundShelter,
  lose,
  NEARBY,
  takenIn,
  transferVersion,
} from '../shelters/kit.js';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from './world.js';
import type { Person, World } from './world.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const FINDER_PHONE = '+34611222333';

let world: World;
let admin: Person;
let lucia: Person;
let pedro: Person;
let diego: Person;
let shelterId: string;

let sighting: CreatedSighting;
let transfer: Transfer;
let report: { id: string; code: string };
let matchId: string;
let finderLink: string;

const publicSighting = async (id: string) =>
  dataOf<PublicSighting>(await diego.get(`/public/sightings/${id}`).expect(200));

const panelAnimals = async () =>
  dataOf<ShelterAnimal[]>(await pedro.get(`/shelters/${shelterId}/animals`).expect(200));

const matchesOf = async (owner: Person, reportId: string) =>
  dataOf<OwnerMatch[]>(await owner.get(`/lost-reports/${reportId}/matches`).expect(200));

const animalStatus = async (id: string) =>
  (await world.prisma.animal.findUniqueOrThrow({ where: { id } })).status;

beforeAll(async () => {
  world = await createWorld('rescue');
  admin = await administrator(world);
  pedro = await world.person('pedro').signUp();
  diego = await world.person('diego').signUp();
  lucia = world.person('lucia');
  shelterId = (await foundShelter(world, admin, pedro)).shelterId;
});

afterAll(async () => {
  await world.close();
});

describe('from a doorway to a shelter, and then home', () => {
  it('should publish what the neighbour keeps, with her contact kept apart', async () => {
    const published = await lucia.report(
      {
        species: 'DOG',
        inCustody: true,
        currentLocation: 'HOME',
        location: { ...NEARBY, source: 'DEVICE' },
        occurredAt: hoursAgo(5),
        colors: ['BROWN'],
        size: 'MEDIUM',
        coatLength: 'SHORT',
        collar: 'NO',
        contact: { email: lucia.email, phone: FINDER_PHONE },
      },
      await picture(),
    );
    sighting = dataOf<CreatedSighting>(published);

    expect(sighting.candidates).toEqual([]);
    const mails = await world.deliver();
    expect(summary(mails)).toEqual(['SIGHTING_MAGIC_LINK → lucia']);
    finderLink = /#(s\.[\w.-]+)/.exec(mails[0]!.text)![1]!;
  });

  it('should let her say which shelter she took the dog to, once at a time', async () => {
    const ask = () =>
      lucia
        .post(`/sightings/${sighting.sighting.id}/transfers`)
        .set('x-sighting-token', sighting.sightingToken)
        .send({ shelterId });
    transfer = dataOf<Transfer>(await ask().expect(201));

    expect(transfer).toMatchObject({ status: 'REQUESTED', shelter: { id: shelterId } });
    expect(errorOf(await ask().expect(409)).code).toBe('TRANSFER_PENDING');
    // A reload finds it again, and nobody else does.
    const path = `/sightings/${sighting.sighting.id}/transfers`;
    const read = await lucia.get(path).set('x-sighting-token', sighting.sightingToken).expect(200);
    expect(dataOf<Transfer[]>(read)).toEqual([transfer]);
    await diego.get(path).expect(404);
    expect(summary(await world.deliver())).toEqual(['TRANSFER_REQUESTED → hola@ribera.example']);
  });

  it('should show the shelter the sighting, never who brought it', async () => {
    const listed = await pedro.get(`/shelters/${shelterId}/transfers`).expect(200);

    expect(dataOf<ShelterTransfer[]>(listed)).toMatchObject([
      { status: 'REQUESTED', sighting: { id: sighting.sighting.id, shelter: null } },
    ]);
    expectNoPersonalData(listed.body, {
      secrets: [lucia.email, FINDER_PHONE],
      exactPoints: [NEARBY],
    });
  });

  it('should pass it to the shelter when a member accepts', async () => {
    const version = await transferVersion(pedro, shelterId, transfer.id);
    const accepted = await pedro
      .post(`/transfers/${transfer.id}/accept`)
      .send({ version })
      .expect(200);

    expect(dataOf<ShelterTransfer>(accepted)).toMatchObject({
      status: 'ACCEPTED',
      sighting: { id: sighting.sighting.id, shelter: { id: shelterId }, inCustody: true },
    });
    expectNoPersonalData(accepted.body, { secrets: [lucia.email, FINDER_PHONE] });
    expect(summary(await world.deliver())).toEqual(['TRANSFER_RESOLVED → lucia']);
    expect(await panelAnimals()).toMatchObject([{ status: 'AT_SHELTER' }]);
  });

  it('should leave her nothing to change from then on', async () => {
    const id = sighting.sighting.id;
    const gone = await lucia
      .get(`/sightings/${id}`)
      .set('x-sighting-token', sighting.sightingToken)
      .expect(404);
    const link = await lucia
      .post('/auth/sighting-link/exchange')
      .send({ token: finderLink })
      .expect(400);

    expect(errorOf(gone).code).toBe('NOT_FOUND');
    expect(errorOf(link).code).toBe('LINK_EXPIRED');
    expectNoPersonalData((await diego.get(`/public/sightings/${id}`)).body, {
      secrets: [lucia.email, FINDER_PHONE],
      publicContacts: ['hola@ribera.example', '+34976000111'],
      exactPoints: [NEARBY],
    });
  });

  it('should not expire while the shelter keeps the dog', async () => {
    await world.runClocks(new Date(Date.now() + 200 * DAY_MS));

    expect((await publicSighting(sighting.sighting.id)).status).toBe('ACTIVE');
    await world.deliver();
  });

  it('should tell her family and the shelter when the report matches', async () => {
    report = await lose(diego, { ...ALL_DOG, name: 'Canela' }, NEARBY, 30);

    const [match] = await matchesOf(diego, report.id);
    matchId = match!.id;
    expect(match).toMatchObject({ status: 'PENDING', origin: 'SUGGESTED' });
    const mails = await world.deliver(new Date(Date.now() + 3 * 60 * 1000));
    expect(summary(mails)).toEqual(
      expect.arrayContaining([
        'SHELTER_REPORT_MATCH → hola@ribera.example',
        'STRONG_MATCH → diego',
      ]),
    );
  });

  it('should give the public contact of the shelter, at no cost and with no record', async () => {
    const decided = await diego
      .post(`/matches/${matchId}/decision`)
      .send({ status: 'ACCEPTED' })
      .expect(200);

    expect(dataOf<MatchDecisionResult>(decided).contact).toEqual({
      kind: 'SHELTER',
      name: 'Refugio Ribera',
      publicPhone: '+34976000111',
      publicEmail: 'hola@ribera.example',
      scamWarningKey: 'SCAM_WARNING',
    });
    expectNoPersonalData(decided.body, {
      secrets: [lucia.email, FINDER_PHONE],
      publicContacts: ['hola@ribera.example', '+34976000111'],
    });
    expect(await world.prisma.contactReveal.count()).toBe(0);
    // It is a claim: nothing changes until the shelter, which has the dog, agrees.
    expect(summary(await world.deliver())).toEqual([
      'SHELTER_CLAIM_REQUESTED → hola@ribera.example',
    ]);
    expect((await publicSighting(sighting.sighting.id)).status).toBe('ACTIVE');
    expect(await panelAnimals()).toMatchObject([{ status: 'AT_SHELTER' }]);
  });

  it('should close the profile the shelter made once it agrees, leaving one for the dog', async () => {
    await pedro
      .post(`/shelters/${shelterId}/sightings/${sighting.sighting.id}/claims/${matchId}/accept`)
      .expect(200);
    expect(summary(await world.deliver())).toEqual([
      'SHELTER_ANIMAL_RECLAIMED → hola@ribera.example',
      'SHELTER_CLAIM_ANSWERED → diego',
    ]);

    const [shelterAnimal] = await panelAnimals();
    const stored = await world.prisma.sighting.findUniqueOrThrow({
      where: { id: sighting.sighting.id },
    });
    const { animalId } = await world.prisma.lostReport.findUniqueOrThrow({
      where: { id: report.id },
    });

    expect(shelterAnimal!.status).toBe('RECLAIMED');
    expect(stored.animalId).toBe(animalId);
    const offered = await pedro
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: sighting.sighting.id })
      .expect(409);
    expect(errorOf(offered).code).toBe('SIGHTING_NOT_AVAILABLE');
  });

  it('should thank the shelter when the family closes the report', async () => {
    await diego
      .post(`/lost-reports/${report.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId: matchId })
      .expect(200);

    expect(summary(await world.deliver())).toEqual(['REPORT_CLOSED_THANKS → hola@ribera.example']);
    expect((await publicSighting(sighting.sighting.id)).status).toBe('ARCHIVED');
  });
});

describe('the other two ways it can go', () => {
  it('should lapse a request nobody answers in seven days', async () => {
    const neighbour = world.person('nora');
    const seen = dataOf<CreatedSighting>(
      await neighbour.report({
        species: 'DOG',
        inCustody: true,
        currentLocation: 'HOME',
        location: { ...NEARBY, source: 'DEVICE' },
        occurredAt: hoursAgo(2),
        colors: ['BLACK'],
        contact: { email: neighbour.email },
      }),
    );
    await neighbour
      .post(`/sightings/${seen.sighting.id}/transfers`)
      .set('x-sighting-token', seen.sightingToken)
      .send({ shelterId })
      .expect(201);
    await world.deliver();

    await world.runClocks(new Date(Date.now() + 6 * DAY_MS));
    expect(await world.deliver()).toEqual([]);
    await world.runClocks(new Date(Date.now() + 8 * DAY_MS));

    expect(summary(await world.deliver())).toEqual(['TRANSFER_RESOLVED → nora']);
    const lapsed = await world.prisma.transfer.findFirstOrThrow({
      where: { sightingId: seen.sighting.id },
    });
    expect(lapsed.status).toBe('EXPIRED');
  });

  it('should let the shelter record a dog left by somebody it cannot write to', async () => {
    const passerby = world.person('vecino');
    const seen = dataOf<CreatedSighting>(
      await passerby.report({
        species: 'DOG',
        inCustody: true,
        currentLocation: 'HOME',
        contact: { phone: '+34600123123' },
        location: { ...NEARBY, source: 'DEVICE' },
        occurredAt: hoursAgo(2),
        colors: ['WHITE'],
        size: 'SMALL',
      }),
    );
    const recorded = await pedro
      .post(`/shelters/${shelterId}/transfers/handover`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: seen.sighting.id, handedOverByNote: 'A man from the bakery' })
      .expect(201);

    expect(dataOf<ShelterTransfer>(recorded)).toMatchObject({
      status: 'ACCEPTED',
      handedOverByNote: 'A man from the bakery',
      sighting: { inCustody: true, shelter: { id: shelterId } },
    });
    expect(await world.deliver()).toEqual([]);
    expect(await animalStatus((await panelAnimals())[0]!.id)).toBe('AT_SHELTER');
  });

  it('should tell a late owner that the dog was adopted, and whom to write to', async () => {
    const stray = await takenIn(pedro, shelterId, { colors: ['BLACK', 'TAN'], size: 'LARGE' });
    const marta = await world.person('marta').signUp();
    const mine = await lose(
      marta,
      { species: 'DOG', name: 'Bruna', colors: ['BLACK', 'TAN'], size: 'LARGE' },
      NEARBY,
      40,
    );
    const [match] = await matchesOf(marta, mine.id);
    await world.deliver(new Date(Date.now() + 3 * 60 * 1000));

    const offered = dataOf<ShelterAnimal>(
      await pedro
        .post(`/shelters/${shelterId}/animals`)
        .set('Idempotency-Key', randomUUID())
        .send({ sightingId: stray.id })
        .expect(201),
    );
    for (const status of ['ADOPTION_RESERVED', 'ADOPTED']) {
      await pedro
        .patch(`/shelters/${shelterId}/animals/${offered.id}`)
        .send({ status })
        .expect(200);
    }

    const late = await marta
      .post(`/matches/${match!.id}/decision`)
      .send({ status: 'ACCEPTED' })
      .expect(409);
    expect(errorOf(late).code).toBe('SIGHTING_NOT_AVAILABLE');
    expect(await publicSighting(stray.id)).toMatchObject({
      status: 'CLOSED',
      adoptedVia: {
        shelterName: 'Refugio Ribera',
        publicPhone: '+34976000111',
        publicEmail: 'hola@ribera.example',
      },
    });
  });
});
