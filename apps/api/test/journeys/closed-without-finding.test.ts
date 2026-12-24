// The dog has not come back and Marta closes the report. Whoever said something
// about it hears that the report ended, once each and without good news, and what
// only the system had related to it goes on as if nothing had happened.
import { randomUUID } from 'node:crypto';
import type {
  AnimalDto,
  CreatedSighting,
  OwnerLostReport,
  OwnerMatch,
  PublicLostReport,
  PublicSighting,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from './world.js';
import type { Person, World } from './world.js';

const HOME = { lat: 39.47025, lng: -0.37685 };
const north = (degrees: number) => ({ lat: HOME.lat + degrees, lng: HOME.lng, source: 'DEVICE' });

const DOG = {
  species: 'DOG',
  inCustody: false,
  occurredAt: hoursAgo(1),
  colors: ['BROWN'],
  size: 'MEDIUM',
};

let world: World;
let marta: Person;
let javi: Person;
let pedro: Person;

let report: OwnerLostReport;
let javiSightings: string[];
let pedroSighting: string;

beforeAll(async () => {
  world = await createWorld('not_found');
  marta = world.person('marta');
  javi = world.person('javi');
  pedro = world.person('pedro');
  await marta.signUp();

  const draft = dataOf<OwnerLostReport>(
    await marta
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({
        animal: { species: 'DOG', name: 'Toby', colors: ['BROWN', 'WHITE'], size: 'MEDIUM' },
      })
      .expect(201),
  );
  await marta
    .patch(`/lost-reports/${draft.id}`)
    .send({ location: north(0), areaLabel: 'Ruzafa', lostAt: hoursAgo(5) })
    .expect(200);
  await marta
    .post(`/lost-reports/${draft.id}/photos`)
    .set('Idempotency-Key', randomUUID())
    .attach('file', await picture(), 'toby.jpg')
    .expect(201);
  report = dataOf<OwnerLostReport>(
    await marta
      .post(`/lost-reports/${draft.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .expect(200),
  );

  // Javi sees it twice and says both times that it is theirs.
  javiSightings = [];
  for (const offset of [0.002, 0.004]) {
    const seen = dataOf<CreatedSighting>(
      await javi.report({ ...DOG, location: north(offset), contact: { email: javi.email } }),
    );
    await javi
      .post(`/sightings/${seen.sighting.id}/links`)
      .set('x-sighting-token', seen.sightingToken)
      .send({ reportCodes: [report.code] })
      .expect(200);
    javiSightings.push(seen.sighting.id);
  }
  // Pedro reports a dog that looks alike and never says it is this one.
  pedroSighting = dataOf<CreatedSighting>(
    await pedro.report({ ...DOG, location: north(0.006), contact: { email: pedro.email } }),
  ).sighting.id;
  await world.deliver();
});

afterAll(async () => {
  await world.close();
});

const statusOfSighting = async (id: string) =>
  (await world.prisma.sighting.findUniqueOrThrow({ where: { id } })).status;

describe('a report closed with the dog still missing', () => {
  it('should close it and thank each person once, without good news', async () => {
    const listed = dataOf<OwnerMatch[]>(
      await marta.get(`/lost-reports/${report.id}/matches`).expect(200),
    );
    expect(listed.map((match) => match.sighting.id).sort()).toEqual(
      [...javiSightings, pedroSighting].sort(),
    );

    const closed = await marta
      .post(`/lost-reports/${report.id}/close`)
      .send({ reason: 'OTHER' })
      .expect(200);

    expect(dataOf<OwnerLostReport>(closed)).toMatchObject({
      status: 'CLOSED',
      closeReason: 'OTHER',
    });
    const mails = await world.deliver();
    expect(summary(mails)).toEqual(['REPORT_CLOSED_THANKS → javi']);
    expect(mails[0]).toMatchObject({
      subject: 'El anuncio se ha cerrado',
      text: expect.stringContaining('del que avisaste ya no está activo.') as string,
    });
    expect(mails[0]!.text).not.toContain('Toby');
    expect(await world.waiting()).toEqual([]);
  });

  it('should archive what a person linked and leave the rest as it was', async () => {
    for (const id of javiSightings) expect(await statusOfSighting(id)).toBe('ARCHIVED');
    expect(await statusOfSighting(pedroSighting)).toBe('ACTIVE');
    const page = await marta.get(`/public/sightings/${pedroSighting}`).expect(200);
    expect(dataOf<PublicSighting>(page).status).toBe('ACTIVE');
  });

  it('should leave a neutral page and no number to ask for', async () => {
    const page = await javi.get(`/public/lost-reports/${report.code}`).expect(200);
    const phone = await javi
      .post(`/public/lost-reports/${report.code}/phone`)
      .send({ captcha: await javi.solvedCaptcha() })
      .expect(404);

    expect(dataOf<PublicLostReport>(page)).toEqual({
      code: report.code,
      state: 'CLOSED_OTHER',
      name: 'Toby',
    });
    expect(errorOf(phone).code).toBe('PHONE_NOT_AVAILABLE');
  });

  it('should keep the dog unresolved, free to be searched for again', async () => {
    const animal = dataOf<AnimalDto>(await marta.get(`/animals/${report.animalId}`).expect(200));
    expect(animal.status).toBe('UNRESOLVED');

    const reopened = await marta.post(`/lost-reports/${report.id}/close`).send({ reason: 'FOUND' });
    expect(errorOf(reopened).code).toBe('REPORT_NOT_OPEN');
    const next = await marta
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animalId: animal.id })
      .expect(201);

    expect(dataOf<OwnerLostReport>(next)).toMatchObject({ status: 'DRAFT', name: 'Toby' });
  });
});
