// Two dogs are missing in the same neighbourhood and somebody sees one that could
// be either. Both owners hear about it, one says it is theirs, which takes the
// sighting away from the other, and then takes it back.
import { randomUUID } from 'node:crypto';
import type {
  CreatedSighting,
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
  PublicSighting,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from './world.js';
import type { Person, World } from './world.js';

// The sighting is 1.2 km from where Nala was lost and 2.8 km from where Toby was.
const NALA_HOME = { lat: 41.6521, lng: -0.8819 };
const SEEN_AT = { lat: 41.6413, lng: -0.8819 };
const TOBY_HOME = { lat: 41.6665, lng: -0.8819 };

let world: World;
let carlos: Person;
let marta: Person;
let finder: Person;

let nala: OwnerLostReport;
let toby: OwnerLostReport;
let sighting: CreatedSighting;
let nalaMatch: string;
let tobyMatch: string;

async function lose(owner: Person, animal: object, at: typeof NALA_HOME, hours: number) {
  const draft = dataOf<OwnerLostReport>(
    await owner
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animal })
      .expect(201),
  );
  await owner
    .patch(`/lost-reports/${draft.id}`)
    .send({ location: { ...at, source: 'DEVICE' }, lostAt: hoursAgo(hours) })
    .expect(200);
  await owner
    .post(`/lost-reports/${draft.id}/photos`)
    .set('Idempotency-Key', randomUUID())
    .attach('file', await picture(), 'dog.jpg')
    .expect(201);
  const published = await owner
    .post(`/lost-reports/${draft.id}/publish`)
    .set('Idempotency-Key', randomUUID())
    .expect(200);
  return dataOf<OwnerLostReport>(published);
}

beforeAll(async () => {
  world = await createWorld('two_owners');
  carlos = world.person('carlos');
  marta = world.person('marta');
  finder = world.person('finder');
  await carlos.signUp();
  await marta.signUp();
  nala = await lose(
    carlos,
    {
      species: 'DOG',
      name: 'Nala',
      colors: ['BROWN'],
      size: 'MEDIUM',
      coatLength: 'SHORT',
      collar: 'NO',
    },
    NALA_HOME,
    50,
  );
  toby = await lose(
    marta,
    {
      species: 'DOG',
      name: 'Toby',
      colors: ['BROWN', 'WHITE'],
      size: 'MEDIUM',
      coatLength: 'SHORT',
      collar: 'YES',
      collarColor: 'OTHER',
    },
    TOBY_HOME,
    30,
  );
});

afterAll(async () => {
  await world.close();
});

const matchFor = async (owner: Person, report: OwnerLostReport) =>
  dataOf<OwnerMatch[]>(await owner.get(`/lost-reports/${report.id}/matches`).expect(200))[0]!;

const decide = (owner: Person, matchId: string, status: string) =>
  owner.post(`/matches/${matchId}/decision`).send({ status });

const statusOfSighting = async () =>
  dataOf<PublicSighting>(await finder.get(`/public/sightings/${sighting.sighting.id}`)).status;

describe('one sighting that two owners could claim', () => {
  it('should be offered to whoever saw it with both dogs', async () => {
    sighting = dataOf<CreatedSighting>(
      await finder.report({
        species: 'DOG',
        inCustody: false,
        location: { ...SEEN_AT, source: 'DEVICE' },
        occurredAt: hoursAgo(1),
        colors: ['BROWN'],
        size: 'MEDIUM',
        collar: 'YES',
        contact: { email: finder.email },
      }),
    );

    expect(sighting.candidates.map(({ report }) => report.code).sort()).toEqual(
      [nala.code, toby.code].sort(),
    );
    expect(summary(await world.deliver())).toEqual(['SIGHTING_MAGIC_LINK → finder']);
  });

  it('should tell both owners once, when both are linked', async () => {
    await finder
      .post(`/sightings/${sighting.sighting.id}/links`)
      .set('x-sighting-token', sighting.sightingToken)
      .send({ reportCodes: [nala.code, toby.code] })
      .expect(200);

    expect(summary(await world.deliver())).toEqual([
      'SIGHTING_LINKED → carlos',
      'SIGHTING_LINKED → marta',
    ]);
    expect(await world.waiting()).toEqual([]);
    nalaMatch = (await matchFor(carlos, nala)).id;
    tobyMatch = (await matchFor(marta, toby)).id;
  });

  it('should take the sighting away from the other once one accepts it', async () => {
    const accepted = await decide(carlos, nalaMatch, 'ACCEPTED').expect(200);

    expect(dataOf<MatchDecisionResult>(accepted).contact).toMatchObject({ email: finder.email });
    expect(await statusOfSighting()).toBe('CONFIRMED');
    expect(summary(await world.deliver())).toEqual(['SIGHTING_CONFIRMED → finder']);
  });

  it('should show the other owner why they cannot decide any more', async () => {
    const theirs = await matchFor(marta, toby);
    const refused = await decide(marta, tobyMatch, 'ACCEPTED').expect(409);
    const contact = await marta.get(`/matches/${tobyMatch}/contact`).expect(409);

    expect(theirs).toMatchObject({ status: 'BLOCKED', blockedByAnotherReport: true });
    expect(JSON.stringify(theirs)).not.toContain(finder.email);
    expect(errorOf(refused).code).toBe('MATCH_BLOCKED');
    expect(errorOf(contact).code).toBe('MATCH_NOT_ACCEPTED');
  });

  it('should give it back to both when the first one changes their mind', async () => {
    await decide(carlos, nalaMatch, 'PENDING').expect(200);

    expect(await statusOfSighting()).toBe('ACTIVE');
    expect((await matchFor(marta, toby)).status).toBe('PENDING');
    // The other owner never heard about the blocking, and hears nothing now.
    expect(summary(await world.deliver())).toEqual(['SIGHTING_CONFIRMATION_REVERTED → finder']);
    const contact = await carlos.get(`/matches/${nalaMatch}/contact`).expect(409);
    expect(errorOf(contact).code).toBe('MATCH_NOT_ACCEPTED');
  });

  it('should leave the sighting for others when neither recognises it', async () => {
    await decide(carlos, nalaMatch, 'REJECTED').expect(200);
    await decide(marta, tobyMatch, 'REJECTED').expect(200);

    expect(await statusOfSighting()).toBe('ACTIVE');
    expect(await world.deliver()).toEqual([]);
    expect(await world.waiting()).toEqual([]);
  });

  it('should keep every decision with its author, and the contact that was read', async () => {
    const history = async (matchId: string) =>
      (
        await world.prisma.matchDecision.findMany({
          where: { matchId },
          orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }],
        })
      ).map(({ toStatus, actorKind }) => `${actorKind} ${toStatus}`);

    expect(await history(nalaMatch)).toEqual(['OWNER ACCEPTED', 'OWNER PENDING', 'OWNER REJECTED']);
    expect(await history(tobyMatch)).toEqual([
      'SYSTEM BLOCKED',
      'SYSTEM PENDING',
      'OWNER REJECTED',
    ]);
    // Taking it back does not give the day's reveal back.
    const reveals = await world.prisma.contactReveal.findMany({
      where: { countsTowardQuota: true },
    });
    expect(reveals.map(({ quotaSlot }) => quotaSlot)).toEqual([1]);
  });
});
