// Marta loses their dog. Javi sees it from their bike and tells without an account,
// Lucía takes it in, Marta decides, calls, gets it back and closes the report,
// and whoever helped hears about it.
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import type {
  AnimalDto,
  AuthorSighting,
  CreatedSighting,
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
  PublicLostReport,
  PublicSighting,
} from '@huellas/shared';
import { distanceMeters } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { days, round } from '../clocks/kit.js';
import {
  createWorld,
  dataOf,
  errorOf,
  hoursAgo,
  minutesFromNow,
  picture,
  summary,
} from './world.js';
import type { Person, World } from './world.js';

// Seville: the street it ran away from, the bridge it was seen at and the
// doorway it turned up at, more than a kilometre from the bridge.
const CALLE_BETIS = { lat: 37.38431, lng: -6.00152 };
const PUENTE_DE_SAN_TELMO = { lat: 37.3825, lng: -5.9983 };
const DOORWAY = { lat: 37.379, lng: -6.0135 };
const PARIS = { lat: 48.8566, lng: 2.3522 };

const CHIP = '941000024681357';
const OWNER_PHONE = '+34611222333';
const LUCIA_PHONE = '+34622333444';

// The palette has no red, so the red collar is "another colour".
const TOBY = {
  species: 'DOG',
  name: 'Toby',
  colors: ['BROWN', 'WHITE'],
  size: 'MEDIUM',
  coatLength: 'SHORT',
  sex: 'MALE',
  collar: 'YES',
  collarColor: 'RED',
  marks: ['LIMPS'],
  chipNumber: CHIP,
};

let world: World;
let marta: Person;
let javi: Person;
let lucia: Person;
let passer: Person;

let animal: AnimalDto;
let report: OwnerLostReport;
let javiSighting: CreatedSighting;
let luciaSighting: CreatedSighting;
let earlier: string[];
let luciaMatch: OwnerMatch;
let result: MatchDecisionResult;

beforeAll(async () => {
  world = await createWorld('found');
  marta = world.person('marta');
  javi = world.person('javi');
  lucia = world.person('lucia');
  passer = world.person('passer');
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

const matchesOfReport = async () =>
  dataOf<OwnerMatch[]>(await marta.get(`/lost-reports/${report.id}/matches`).expect(200));

const decide = (matchId: string, status: string) =>
  marta.post(`/matches/${matchId}/decision`).send({ status });

const statusOfSighting = async (id: string) =>
  (await world.prisma.sighting.findUniqueOrThrow({ where: { id } })).status;

describe('a dog that is lost and comes home', () => {
  it('should let its owner sign up and keep a profile with two photos', async () => {
    await marta.signUp();

    const created = await marta.post('/animals').set('Idempotency-Key', randomUUID()).send(TOBY);
    animal = dataOf<AnimalDto>(created);
    for (let photo = 0; photo < 2; photo += 1) {
      await marta
        .post(`/animals/${animal.id}/photos`)
        .set('Idempotency-Key', randomUUID())
        .attach('file', await picture(), 'toby.jpg')
        .expect(201);
    }

    expect(created.status).toBe(201);
    expect(animal.status).toBe('AT_HOME');
    expect(animal.code).toMatch(/^.-[2-9A-HJKMNP-Z]{5}$/);
    // Two photos, each stored in every size.
    expect(await readdir(world.photoFolder, { recursive: true })).not.toHaveLength(0);
    expect(await world.deliver()).toEqual([]);
  });

  it('should prepare a draft that copies the profile', async () => {
    // Two strangers saw dogs around before Marta wrote anything down.
    const first = dataOf<CreatedSighting>(
      await passer.report({
        species: 'DOG',
        inCustody: false,
        location: { lat: CALLE_BETIS.lat + 0.004, lng: CALLE_BETIS.lng, source: 'DEVICE' },
        occurredAt: hoursAgo(3),
        colors: ['BROWN', 'WHITE'],
        size: 'LARGE',
        collar: 'YES',
        collarColor: 'RED',
        coatLength: 'SHORT',
      }),
    );
    const second = dataOf<CreatedSighting>(
      await passer.report({
        species: 'DOG',
        inCustody: false,
        location: { lat: CALLE_BETIS.lat + 0.035, lng: CALLE_BETIS.lng, source: 'DEVICE' },
        occurredAt: hoursAgo(3),
        colors: ['BROWN', 'BLACK'],
        size: 'MEDIUM',
        coatLength: 'MEDIUM',
      }),
    );
    earlier = [first.sighting.id, second.sighting.id];

    report = dataOf<OwnerLostReport>(
      await marta
        .post('/lost-reports')
        .set('Idempotency-Key', randomUUID())
        .send({ animalId: animal.id })
        .expect(201),
    );

    expect(report).toMatchObject({ status: 'DRAFT', code: null, ...TOBY });
    expect(report.photos).toHaveLength(2);
    // A passer-by who leaves no address gets no email.
    expect(await world.deliver()).toEqual([]);
  });

  it('should keep the point of the loss and publish only a zone around it', async () => {
    report = dataOf<OwnerLostReport>(
      await marta
        .patch(`/lost-reports/${report.id}`)
        .send({
          location: { ...CALLE_BETIS, source: 'ADDRESS' },
          areaLabel: 'Triana',
          lostAt: hoursAgo(4),
        })
        .expect(200),
    );
    await marta
      .put(`/lost-reports/${report.id}/owner-phone`)
      .send({ phone: OWNER_PHONE })
      .expect(204);

    expect(report.exactLocation).toEqual(CALLE_BETIS);
    expect(report.location).not.toMatchObject(CALLE_BETIS);
    expect(distanceMeters(report.location!, CALLE_BETIS)).toBeLessThanOrEqual(500);
  });

  it('should suggest the two earlier sightings, which cannot be accepted yet', async () => {
    const [likelier, other] = await matchesOfReport();

    expect([likelier!.sighting.id, other!.sighting.id]).toEqual(earlier);
    for (const match of [likelier!, other!]) {
      expect(match).toMatchObject({ status: 'PENDING', origin: 'SUGGESTED' });
    }
    await decide(likelier!.id, 'UNSURE').expect(200);
    await decide(other!.id, 'REJECTED').expect(200);
    const refused = await decide(likelier!.id, 'ACCEPTED').expect(409);
    expect(errorOf(refused).code).toBe('REPORT_NOT_OPEN');
  });

  it('should not publish a loss outside the country', async () => {
    await marta
      .patch(`/lost-reports/${report.id}`)
      .send({ location: { ...PARIS, source: 'DEVICE' } })
      .expect(200);

    const refused = await marta
      .post(`/lost-reports/${report.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .expect(400);

    expect(errorOf(refused).code).toBe('OUTSIDE_ACTIVE_COUNTRY');
    await marta
      .patch(`/lost-reports/${report.id}`)
      .send({ location: { ...CALLE_BETIS, source: 'ADDRESS' } })
      .expect(200);
  });

  it('should publish once, with a public page', async () => {
    const key = randomUUID();
    const publish = () =>
      marta.post(`/lost-reports/${report.id}/publish`).set('Idempotency-Key', key).expect(200);

    report = dataOf<OwnerLostReport>(await publish());
    const repeated = dataOf<OwnerLostReport>(await publish());

    expect(report.status).toBe('OPEN');
    expect(report.code).toMatch(/^.-/);
    expect(repeated.code).toBe(report.code);
    expect(await world.prisma.lostReport.count()).toBe(1);
    animal = dataOf<AnimalDto>(await marta.get(`/animals/${animal.id}`).expect(200));
    expect(animal.status).toBe('LOST');

    const page = dataOf<PublicLostReport>(
      await javi.get(`/public/lost-reports/${report.code}`).expect(200),
    );
    expect(page).toMatchObject({ state: 'OPEN', name: 'Toby', chipLast4: CHIP.slice(-4) });
    expect(JSON.stringify(page)).not.toContain(String(CALLE_BETIS.lat));
    expect(JSON.stringify(page)).not.toContain(OWNER_PHONE);
    const phone = await javi
      .post(`/public/lost-reports/${report.code}/phone`)
      .send({ captcha: await javi.solvedCaptcha() })
      .expect(200);
    expect(dataOf<{ phone: string }>(phone).phone).toBe(OWNER_PHONE);
    expect(await world.deliver()).toEqual([]);
  });

  it('should take a sighting from somebody without an account and email them its link', async () => {
    const published = await javi.report(
      {
        species: 'DOG',
        inCustody: false,
        location: { ...PUENTE_DE_SAN_TELMO, source: 'DEVICE' },
        occurredAt: hoursAgo(1 / 6),
        comment: 'Llevaba un collar rojo',
        contact: { email: javi.email },
      },
      await picture(),
    );
    expect(published.status).toBe(201);
    javiSighting = dataOf<CreatedSighting>(published);

    expect(javiSighting.sighting).toMatchObject({
      status: 'ACTIVE',
      contact: { email: javi.email },
    });
    expect(javiSighting.sighting.photo).not.toBeNull();
    const mails = await world.deliver();
    expect(summary(mails)).toEqual(['SIGHTING_MAGIC_LINK → javi']);
    expect(mails[0]!.text).toContain('/e#s.');
  });

  it('should offer the dog to whoever saw it, and tell the owner when linked', async () => {
    expect(javiSighting.candidates.map(({ report: found, score }) => [found.code, score])).toEqual([
      [report.code, 45],
    ]);

    await javi
      .post(`/sightings/${javiSighting.sighting.id}/links`)
      .set('x-sighting-token', javiSighting.sightingToken)
      .send({ reportCodes: [report.code] })
      .expect(200);

    const match = await world.prisma.match.findFirstOrThrow({
      where: { sightingId: javiSighting.sighting.id },
    });
    expect(match.status).toBe('PENDING');
    expect(match.endorsedBySighterAt).not.toBeNull();
    const mails = await world.deliver();
    expect(summary(mails)).toEqual(['SIGHTING_LINKED → marta']);
    expect(mails[0]!.subject).toBe('Alguien ha visto a Toby');
  });

  it('should leave a doubtful sighting visible to everybody', async () => {
    const match = (await matchesOfReport()).find(
      ({ sighting }) => sighting.id === javiSighting.sighting.id,
    )!;

    await decide(match.id, 'UNSURE').expect(200);

    const page = await lucia.get(`/public/sightings/${javiSighting.sighting.id}`).expect(200);
    expect(dataOf<PublicSighting>(page).status).toBe('ACTIVE');
    expect(await world.deliver()).toEqual([]);
  });

  it('should take a sighting of a dog that is held, keeping the contact encrypted', async () => {
    const published = await lucia.report({
      species: 'DOG',
      inCustody: true,
      currentLocation: 'VET',
      location: { ...DOORWAY, source: 'DEVICE' },
      occurredAt: hoursAgo(1 / 12),
      contact: { phone: LUCIA_PHONE, email: lucia.email },
      chipNumber: CHIP,
      breedKey: 'mixed',
    });
    expect(published.status).toBe(201);
    luciaSighting = dataOf<CreatedSighting>(published);

    const stored = await world.prisma.sightingContact.findUniqueOrThrow({
      where: { sightingId: luciaSighting.sighting.id },
    });
    expect(Buffer.from(stored.phoneCiphertext!).toString()).not.toContain(LUCIA_PHONE);
    expect(summary(await world.deliver())).toEqual(['SIGHTING_MAGIC_LINK → lucia']);
    // The match waits a moment, in case whoever saw it says it first.
    expect(await world.waiting()).toEqual(['STRONG_MATCH']);
  });

  it('should tell the owner once when the finder recognises the dog by its chip', async () => {
    expect(luciaSighting.candidates[0]).toMatchObject({ score: 100 });
    expect(luciaSighting.candidates[0]!.report.code).toBe(report.code);

    await lucia
      .post(`/sightings/${luciaSighting.sighting.id}/links`)
      .set('x-sighting-token', luciaSighting.sightingToken)
      .send({ reportCodes: [report.code] })
      .expect(200);

    expect(summary(await world.deliver())).toEqual(['SIGHTING_LINKED → marta']);
  });

  it('should not announce the same pair again two minutes later', async () => {
    expect(await world.deliver(minutesFromNow(3))).toEqual([]);
    expect(await world.waiting()).toEqual([]);
  });

  it('should show the contact to the owner who accepts, and record it', async () => {
    [luciaMatch] = (await matchesOfReport()) as [OwnerMatch];
    expect(luciaMatch.sighting.id).toBe(luciaSighting.sighting.id);
    expect(JSON.stringify(luciaMatch)).not.toContain(LUCIA_PHONE);

    result = dataOf<MatchDecisionResult>(await decide(luciaMatch.id, 'ACCEPTED').expect(200));

    expect(result.contact).toEqual({
      kind: 'PERSON',
      phone: LUCIA_PHONE,
      email: lucia.email,
      currentLocation: 'VET',
      scamWarningKey: 'SCAM_WARNING',
    });
    expect(result.suggestClose).toBe(true);
    expect(await statusOfSighting(luciaSighting.sighting.id)).toBe('CONFIRMED');
    const reveals = await world.prisma.contactReveal.findMany();
    expect(reveals).toHaveLength(1);
    expect(reveals[0]).toMatchObject({ countsTowardQuota: true, quotaSlot: 1 });
    const mails = await world.deliver();
    expect(summary(mails)).toEqual(['SIGHTING_CONFIRMED → lucia']);
    expect(mails[0]!.text).toContain(`el anuncio ${report.code}.`);
  });

  it('should write what the finder knew only when the owner asks', async () => {
    // The profile already had the chip, so the breed is all that is new.
    expect(result.suggestedFields).toEqual(['breedKey']);
    expect(
      dataOf<OwnerLostReport>(await marta.get(`/lost-reports/${report.id}`)).breedKey,
    ).toBeNull();

    await marta
      .post(`/matches/${luciaMatch.id}/apply-fields`)
      .send({ fields: ['breedKey'] })
      .expect(200);

    expect(dataOf<OwnerLostReport>(await marta.get(`/lost-reports/${report.id}`)).breedKey).toBe(
      'mixed',
    );
    expect(dataOf<AnimalDto>(await marta.get(`/animals/${animal.id}`)).breedKey).toBe('mixed');
  });

  it('should list as similar what was published close by, the bridge included', () => {
    expect(result.similar!.map(({ id }) => id)).toContain(javiSighting.sighting.id);
  });

  it('should close the report and thank whoever helped', async () => {
    const closed = await marta
      .post(`/lost-reports/${report.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId: luciaMatch.id })
      .expect(200);

    expect(dataOf<OwnerLostReport>(closed).status).toBe('CLOSED');
    expect(dataOf<AnimalDto>(await marta.get(`/animals/${animal.id}`)).status).toBe('AT_HOME');
    expect(await statusOfSighting(luciaSighting.sighting.id)).toBe('ARCHIVED');
    expect(await statusOfSighting(javiSighting.sighting.id)).toBe('ARCHIVED');
    const matches = await world.prisma.match.findMany({ where: { lostReportId: report.id } });
    expect(new Set(matches.map((match) => match.status))).toEqual(new Set(['CLOSED']));

    const mails = await world.deliver();
    expect(summary(mails)).toEqual(['REPORT_CLOSED_THANKS → javi', 'REPORT_CLOSED_THANKS → lucia']);
    expect(mails.map(({ subject }) => subject)).toEqual([
      'Toby ya está en casa',
      'Toby ya está en casa',
    ]);
    expect(await world.waiting()).toEqual([]);
  });

  it('should leave a page that only says that the dog is home', async () => {
    const page = await javi.get(`/public/lost-reports/${report.code}`).expect(200);
    const phone = await javi
      .post(`/public/lost-reports/${report.code}/phone`)
      .send({ captcha: await javi.solvedCaptcha() })
      .expect(404);
    const mine = await lucia
      .get(`/sightings/${luciaSighting.sighting.id}`)
      .set('x-sighting-token', luciaSighting.sightingToken)
      .expect(200);

    expect(dataOf<PublicLostReport>(page)).toEqual({
      code: report.code,
      state: 'CLOSED_FOUND',
      name: 'Toby',
    });
    expect(errorOf(phone).code).toBe('PHONE_NOT_AVAILABLE');
    expect(dataOf<AuthorSighting>(mine).status).toBe('ARCHIVED');
  });

  it('should forget the contacts a month later, and the page after three', async () => {
    const contacts = () =>
      world.prisma.sightingContact.count({
        where: { sightingId: { in: [javiSighting.sighting.id, luciaSighting.sighting.id] } },
      });
    days(31);
    expect(await round(world)).toEqual([]);
    expect(await contacts()).toBe(0);
    await javi.get(`/public/lost-reports/${report.code}`).expect(200);

    days(60);
    expect(await round(world)).toEqual([]);

    await javi.get(`/public/lost-reports/${report.code}`).expect(404);
  });

  it('should have kept contacts and exact points out of the logs', () => {
    const written = world.logs.join('');

    for (const secret of [marta.email, javi.email, lucia.email, OWNER_PHONE, LUCIA_PHONE, CHIP]) {
      expect(written).not.toContain(secret);
    }
    expect(written).not.toContain(String(CALLE_BETIS.lat));
  });
});
