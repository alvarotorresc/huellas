import { randomUUID } from 'node:crypto';
import { distanceMeters } from '@huellas/shared';
import type { AnimalDto, OwnerLostReport, PhotoDto, UpdatedLostReport } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { Person, ReportsApp } from '../common/testing/reports-app.js';
import {
  addPhoto,
  completeDraft,
  completion,
  createDraft,
  dataOf,
  HOME,
  hoursAgo,
  PARIS,
  publish,
  publishedReport,
} from '../common/testing/reports-fixtures.js';

let harness: ReportsApp;

beforeAll(async () => {
  harness = await createReportsApp();
});
afterAll(async () => {
  await harness.close();
});

const url = (path = '') => `/api/v1/lost-reports${path}`;
const rowOf = (id: string) => harness.prisma.lostReport.findUniqueOrThrow({ where: { id } });
const animalOf = (id: string) => harness.prisma.animal.findUniqueOrThrow({ where: { id } });
const errorOf = (response: { body: unknown }) =>
  (response.body as { error: { code: string; details?: unknown } }).error;

const get = (person: Person, path = '') => person.as(person.client.get(url(path)));
const post = (person: Person, path: string) => person.as(person.client.post(url(path)));
const patch = (person: Person, id: string, body: object) =>
  person.as(person.client.patch(url(`/${id}`))).send(body);

async function newAnimal(person: Person, fields: object = {}): Promise<AnimalDto> {
  const response = await person
    .as(person.client.post('/api/v1/animals'))
    .set('Idempotency-Key', randomUUID())
    .send({ species: 'DOG', name: 'Toby', chipNumber: '941000000000001', ...fields })
    .expect(201);
  return dataOf<AnimalDto>(response);
}

describe('drafts', () => {
  it('should prepare one from scratch with a profile that stays at home', async () => {
    const person = await newPerson(harness);

    const draft = await createDraft(person, {
      animal: {
        species: 'CAT',
        name: 'Nala',
        colors: ['BLACK'],
        chipNumber: '941 000 000 000 002',
      },
    });

    expect(draft).toMatchObject({
      status: 'DRAFT',
      code: null,
      species: 'CAT',
      chipNumber: '941000000000002',
      location: null,
      exactLocation: null,
      hasPhone: false,
      matchCounts: { pending: 0, accepted: 0, unsure: 0 },
    });
    expect(await animalOf(draft.animalId)).toMatchObject({ status: 'AT_HOME', name: 'Nala' });
    expect((await rowOf(draft.id)).animalBornWithReport).toBe(true);
  });

  it('should copy the profile and its photos, and leave the profile alone', async () => {
    const person = await newPerson(harness);
    const animal = await newAnimal(person);
    await person
      .as(person.client.post(`/api/v1/animals/${animal.id}/photos`))
      .set('Idempotency-Key', randomUUID())
      .attach('file', Buffer.from('image of Toby'), 'toby.jpg')
      .expect(201);

    const draft = await createDraft(person, { animalId: animal.id });
    await patch(person, draft.id, { name: 'Tobi' }).expect(200);

    expect(draft.photos).toHaveLength(1);
    expect(draft.name).toBe('Toby');
    expect((await animalOf(animal.id)).name).toBe('Toby');
    expect((await rowOf(draft.id)).animalBornWithReport).toBe(false);
    const keys = await harness.prisma.photo.findMany({
      where: { OR: [{ animalId: animal.id }, { lostReportId: draft.id }] },
      select: { storageKey: true },
    });
    expect(new Set(keys.map((photo) => photo.storageKey)).size).toBe(1);
  });

  it('should create one report and one animal for a repeated request', async () => {
    const person = await newPerson(harness);
    const key = randomUUID();
    const send = () =>
      post(person, '')
        .set('Idempotency-Key', key)
        .send({ animal: { species: 'DOG' } });

    const [first, second] = await Promise.all([send(), send()]);
    const third = await send().expect(201);

    expect([first.status, second.status].every((status) => status === 201 || status === 409)).toBe(
      true,
    );
    const reports = await harness.prisma.lostReport.findMany({
      where: { ownerUserId: person.userId },
    });
    expect(reports).toHaveLength(1);
    expect(dataOf<OwnerLostReport>(third).id).toBe(reports[0]!.id);
    expect(await harness.prisma.animalOwner.count({ where: { userId: person.userId } })).toBe(1);
    await post(person, '')
      .send({ animal: { species: 'DOG' } })
      .expect(400);
  });

  it.each([
    [{}],
    [{ animalId: randomUUID(), animal: { species: 'DOG' } }],
    [{ animal: { species: 'DOG' }, status: 'OPEN' }],
    [{ animal: { species: 'DOG', breedKey: 'siames' } }],
  ])('should reject %o', async (body) => {
    const person = await newPerson(harness);

    const response = await post(person, '').set('Idempotency-Key', randomUUID()).send(body);

    expect(response.status).toBe(400);
  });

  it('should not prepare one of an animal that already has an open report', async () => {
    const person = await newPerson(harness);
    const report = await publishedReport(person);

    const response = await post(person, '')
      .set('Idempotency-Key', randomUUID())
      .send({ animalId: report.animalId })
      .expect(409);

    expect(errorOf(response)).toMatchObject({
      code: 'ANIMAL_HAS_OPEN_REPORT',
      details: { reportId: report.id },
    });
  });

  it('should discard a draft with the profile typed in for it', async () => {
    const person = await newPerson(harness);
    const draft = await completeDraft(person);

    await person.as(person.client.delete(url(`/${draft.id}`))).expect(204);

    expect(await harness.prisma.lostReport.count({ where: { id: draft.id } })).toBe(0);
    expect(await harness.prisma.animal.count({ where: { id: draft.animalId } })).toBe(0);
    expect(await harness.prisma.photo.count({ where: { lostReportId: draft.id } })).toBe(0);
    await person.as(person.client.delete(url(`/${draft.id}`))).expect(404);
  });

  it('should keep a profile that the person had, or that something else uses', async () => {
    const person = await newPerson(harness);
    const animal = await newAnimal(person);
    const fromProfile = await createDraft(person, { animalId: animal.id });
    const fromScratch = await createDraft(person);
    await createDraft(person, { animalId: fromScratch.animalId });

    await person.as(person.client.delete(url(`/${fromProfile.id}`))).expect(204);
    await person.as(person.client.delete(url(`/${fromScratch.id}`))).expect(204);

    expect(await animalOf(animal.id)).toMatchObject({ name: 'Toby' });
    expect(await animalOf(fromScratch.animalId)).toMatchObject({ status: 'AT_HOME' });
  });

  it('should not discard a published report', async () => {
    const person = await newPerson(harness);
    const report = await publishedReport(person);

    const response = await person.as(person.client.delete(url(`/${report.id}`))).expect(409);

    expect(errorOf(response).code).toBe('NOT_A_DRAFT');
  });
});

describe('editing', () => {
  it('should publish a zone around the point and keep it when other things change', async () => {
    const person = await newPerson(harness);
    const draft = await createDraft(person);

    const placed = dataOf<UpdatedLostReport>(
      await patch(person, draft.id, completion()).expect(200),
    );
    const renamed = dataOf<UpdatedLostReport>(
      await patch(person, draft.id, { name: 'Tobi', location: { ...HOME, source: 'ADDRESS' } }),
    );

    expect(placed.exactLocation).toEqual(HOME);
    expect(distanceMeters(HOME, placed.location!)).toBeGreaterThan(20);
    expect(distanceMeters(HOME, placed.location!)).toBeLessThan(500);
    expect(renamed.location).toEqual(placed.location);
    expect(renamed.locationSource).toBe('ADDRESS');
  });

  it('should offer to update the profile only when it now differs', async () => {
    const person = await newPerson(harness);
    const animal = await newAnimal(person);
    const draft = await createDraft(person, { animalId: animal.id });

    const zone = await patch(person, draft.id, completion()).expect(200);
    const same = await patch(person, draft.id, { name: 'Toby' }).expect(200);
    const renamed = await patch(person, draft.id, { name: 'Tobi' }).expect(200);

    expect(dataOf<UpdatedLostReport>(zone).offerAnimalUpdate).toBe(true);
    expect(dataOf<UpdatedLostReport>(same).offerAnimalUpdate).toBe(false);
    expect(dataOf<UpdatedLostReport>(renamed).offerAnimalUpdate).toBe(true);
  });

  it('should copy the report and its photos into the profile when asked', async () => {
    const person = await newPerson(harness);
    const animal = await newAnimal(person);
    const draft = await createDraft(person, { animalId: animal.id });
    await patch(person, draft.id, { name: 'Tobi', colors: ['TAN'] }).expect(200);
    await addPhoto(person, draft.id).expect(201);

    const response = await post(person, `/${draft.id}/update-animal`).expect(200);

    expect(dataOf<AnimalDto>(response)).toMatchObject({
      id: animal.id,
      name: 'Tobi',
      colors: ['TAN'],
      chipNumber: '941000000000001',
    });
    expect(dataOf<AnimalDto>(response).photos).toHaveLength(1);
  });

  it.each([
    [{ marksNote: 'Llama al 612 345 678' }, 'CONTACT_IN_TEXT'],
    [{ name: 'ana@example.org' }, 'CONTACT_IN_TEXT'],
    [{ areaLabel: 'Calle Betis 12' }, 'VALIDATION_ERROR'],
    [{ lostAt: new Date(Date.now() + 3_600_000).toISOString() }, 'VALIDATION_ERROR'],
    [{ collarColor: 'BLACK', collar: 'NO' }, 'VALIDATION_ERROR'],
    [{ status: 'OPEN' }, 'VALIDATION_ERROR'],
    [{ ownerUserId: randomUUID() }, 'VALIDATION_ERROR'],
  ])('should reject %o', async (changes, code) => {
    const person = await newPerson(harness);
    const draft = await createDraft(person);

    const response = await patch(person, draft.id, changes).expect(400);

    expect(errorOf(response).code).toBe(code);
  });

  it('should not let an open report become incomplete or leave the country', async () => {
    const person = await newPerson(harness);
    const report = await publishedReport(person);

    const emptied = await patch(person, report.id, { colors: [] }).expect(409);
    const abroad = await patch(person, report.id, {
      location: { ...PARIS, source: 'DEVICE' },
    }).expect(400);
    const later = await patch(person, report.id, {
      lostAt: new Date(Date.now() + 600_000).toISOString(),
    }).expect(400);
    const photoless = await person
      .as(person.client.delete(url(`/${report.id}/photos/${report.photos[0]!.id}`)))
      .expect(409);

    expect(errorOf(emptied).code).toBe('REPORT_INCOMPLETE');
    expect(errorOf(abroad).code).toBe('OUTSIDE_ACTIVE_COUNTRY');
    expect(errorOf(later).code).toBe('VALIDATION_ERROR');
    expect(errorOf(photoless).code).toBe('REPORT_INCOMPLETE');
    expect(await harness.prisma.photo.count({ where: { lostReportId: report.id } })).toBe(1);
  });

  it('should keep the species of a report that has matches', async () => {
    const person = await newPerson(harness);
    const report = await publishedReport(person);
    const sighting = await harness.prisma.sighting.create({
      data: {
        species: 'DOG',
        inCustody: false,
        occurredAt: hoursAgo(1),
        exactLat: HOME.lat,
        exactLng: HOME.lng,
        publicLat: HOME.lat,
        publicLng: HOME.lng,
      },
    });
    await harness.prisma.match.create({
      data: { lostReportId: report.id, sightingId: sighting.id, origin: 'SUGGESTED' },
    });

    const response = await patch(person, report.id, { species: 'CAT' }).expect(409);

    expect(errorOf(response).code).toBe('SPECIES_LOCKED');
  });

  it('should not touch a report that is no longer a draft or open', async () => {
    const person = await newPerson(harness);
    const report = await publishedReport(person);
    await post(person, `/${report.id}/close`).send({ reason: 'FOUND' }).expect(200);

    const edit = await patch(person, report.id, { name: 'Otro' }).expect(409);
    const photo = await addPhoto(person, report.id).expect(409);

    expect(errorOf(edit).code).toBe('REPORT_NOT_EDITABLE');
    expect(errorOf(photo).code).toBe('REPORT_NOT_EDITABLE');
  });
});

describe('photos', () => {
  it('should take three, reorder them and remove them', async () => {
    const person = await newPerson(harness);
    const draft = await createDraft(person);
    for (let index = 0; index < 3; index += 1) await addPhoto(person, draft.id).expect(201);

    const fourth = await addPhoto(person, draft.id).expect(409);
    const [first] = (dataOf<OwnerLostReport>(await get(person, `/${draft.id}`)).photos ??
      []) as PhotoDto[];
    await person
      .as(person.client.patch(url(`/${draft.id}/photos/${first!.id}`)))
      .send({ position: 3, focal: { x: 0.1, y: 0.2 } })
      .expect(200);
    await person.as(person.client.delete(url(`/${draft.id}/photos/${first!.id}`))).expect(204);

    expect(errorOf(fourth).code).toBe('PHOTO_LIMIT_REACHED');
    expect(await harness.prisma.photo.count({ where: { lostReportId: draft.id } })).toBe(2);
  });

  it('should add one photo for a repeated upload', async () => {
    const person = await newPerson(harness);
    const draft = await createDraft(person);
    const key = randomUUID();
    const send = () =>
      person
        .as(person.client.post(url(`/${draft.id}/photos`)))
        .set('Idempotency-Key', key)
        .attach('file', Buffer.from('image of the same dog'), 'toby.jpg');

    await send().expect(201);
    await send().expect(201);

    expect(await harness.prisma.photo.count({ where: { lostReportId: draft.id } })).toBe(1);
  });
});

describe('publishing', () => {
  it('should open the report, give it a code and mark the animal lost', async () => {
    const person = await newPerson(harness);
    const draft = await completeDraft(person);

    const report = dataOf<OwnerLostReport>(await publish(person, draft.id).expect(200));

    expect(report).toMatchObject({
      status: 'OPEN',
      code: expect.stringMatching(/^L-[2-9A-HJKMNP-Z]{5}$/) as string,
    });
    expect(report.publishedAt).not.toBeNull();
    expect(await animalOf(draft.animalId)).toMatchObject({ status: 'LOST' });
    expect(harness.scoring.reports).toContain(draft.id);
    expect(await rowOf(draft.id)).toMatchObject({ countryCode: 'ES', matchingPendingAt: null });
  });

  it('should publish even if the search for sightings fails, and keep it pending', async () => {
    const person = await newPerson(harness);
    const draft = await completeDraft(person);
    harness.scoring.fail = true;

    try {
      await publish(person, draft.id).expect(200);
    } finally {
      harness.scoring.fail = false;
    }

    expect((await rowOf(draft.id)).matchingPendingAt).not.toBeNull();
  });

  it('should say what is missing', async () => {
    const person = await newPerson(harness);
    const draft = await createDraft(person);

    const response = await publish(person, draft.id).expect(409);

    expect(errorOf(response)).toMatchObject({
      code: 'REPORT_INCOMPLETE',
      details: ['photos', 'colors', 'size', 'location', 'lostAt'].map((field) => ({
        field,
        code: 'required',
      })),
    });
  });

  it('should not publish outside an active country', async () => {
    const person = await newPerson(harness);
    const draft = await completeDraft(person, { location: { ...PARIS, source: 'DEVICE' } });

    const response = await publish(person, draft.id).expect(400);

    expect(errorOf(response).code).toBe('OUTSIDE_ACTIVE_COUNTRY');
    expect((await rowOf(draft.id)).status).toBe('DRAFT');
  });

  it.each([
    ['the same key twice at once', (key: string) => [key, key]],
    ['two keys at once', (key: string) => [key, randomUUID()]],
  ])('should publish once with %s', async (_case, keys) => {
    const person = await newPerson(harness);
    const draft = await completeDraft(person);
    const before = harness.scoring.reports.length;

    const responses = await Promise.all(
      keys(randomUUID()).map((key) => publish(person, draft.id, key)),
    );

    expect(responses.some((response) => response.status === 200)).toBe(true);
    expect(responses.every((response) => [200, 409].includes(response.status))).toBe(true);
    expect(await harness.prisma.shortCode.count({ where: { lostReportId: draft.id } })).toBe(1);
    expect(harness.scoring.reports.length).toBe(before + 1);
    expect(
      await harness.prisma.rateLimitHit.count({ where: { bucket: 'report-account' } }),
    ).toBeGreaterThan(0);
    // A later retry answers the same publication.
    const retry = await publish(person, draft.id).expect(200);
    expect(dataOf<OwnerLostReport>(retry).status).toBe('OPEN');
  });

  it('should open only one of two drafts of the same animal', async () => {
    const person = await newPerson(harness);
    const first = await completeDraft(person);
    const second = await createDraft(person, { animalId: first.animalId });
    await patch(person, second.id, completion()).expect(200);
    await addPhoto(person, second.id).expect(201);

    const responses = await Promise.all([publish(person, first.id), publish(person, second.id)]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const refused = responses.find((response) => response.status === 409)!;
    expect(errorOf(refused).code).toBe('ANIMAL_HAS_OPEN_REPORT');
  });

  it('should stop at three publications a day, counting neither refusals nor repeats', async () => {
    const person = await newPerson(harness);
    const incomplete = await createDraft(person);
    await publish(person, incomplete.id).expect(409);
    const reports = [await publishedReport(person), await publishedReport(person)];
    await publish(person, reports[0]!.id).expect(200);
    await publishedReport(person);
    const fourth = await completeDraft(person);

    const response = await publish(person, fourth.id).expect(429);

    expect(errorOf(response).code).toBe('TOO_MANY_REQUESTS');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('should ask for an idempotency key', async () => {
    const person = await newPerson(harness);
    const draft = await completeDraft(person);

    const response = await person.as(person.client.post(url(`/${draft.id}/publish`))).expect(400);

    expect(errorOf(response).code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('should reopen the search of an animal whose earlier report was withdrawn', async () => {
    const person = await newPerson(harness);
    const report = await publishedReport(person);
    await harness.prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'WITHDRAWN' },
    });
    const edit = await patch(person, report.id, { name: 'Tobi' }).expect(409);

    const next = await publishedReport(person, {}, { animalId: report.animalId });

    expect(errorOf(edit).code).toBe('CONTENT_WITHDRAWN');
    expect(next.status).toBe('OPEN');
  });
});

describe('the phone number of the owner', () => {
  const PHONE = '+34612345678';
  const path = (id: string) => url(`/${id}/owner-phone`);
  const put = (person: Person, id: string, phone = PHONE) =>
    person.as(person.client.put(path(id))).send({ phone });

  it('should be stored encrypted and only be read by its owner after proving it', async () => {
    const person = await newPerson(harness);
    const draft = await createDraft(person);
    await put(person, draft.id, '+34 612 345 678').expect(204);

    const stale = await person.as(person.client.get(path(draft.id))).expect(401);
    await person.client.reauthenticate(person.session);
    const read = await person.as(person.client.get(path(draft.id))).expect(200);
    const report = await get(person, `/${draft.id}`).expect(200);

    expect(errorOf(stale).code).toBe('REAUTH_REQUIRED');
    expect(read.headers['cache-control']).toBe('no-store');
    expect(dataOf(read)).toEqual({ phone: PHONE });
    expect(dataOf<OwnerLostReport>(report).hasPhone).toBe(true);
    expect(JSON.stringify(report.body)).not.toContain('612345678');
    const { ownerPhoneCiphertext } = await rowOf(draft.id);
    expect(Buffer.from(ownerPhoneCiphertext!).toString('utf8')).not.toContain('612345678');
    expect(harness.logs.join('')).not.toContain('612345678');
  });

  it('should ask to prove who one is to change or remove it once published', async () => {
    const person = await newPerson(harness);
    const report = await publishedReport(person);

    await put(person, report.id).expect(401);
    await person.as(person.client.delete(path(report.id))).expect(401);
    await person.client.reauthenticate(person.session);
    await put(person, report.id).expect(204);
    const removed = await person.as(person.client.delete(path(report.id))).expect(200);
    await person.as(person.client.get(path(report.id))).expect(404);

    expect(dataOf(removed)).toEqual({ warningKey: 'PHONE_ALREADY_SHARED' });
    expect((await rowOf(report.id)).ownerPhoneCiphertext).toBeNull();
  });

  it.each(['612345678', '', 'llámame', '+34612345678901234567'])(
    'should reject "%s" without repeating it',
    async (phone) => {
      const person = await newPerson(harness);
      const draft = await createDraft(person);

      const response = await put(person, draft.id, phone).expect(400);

      if (phone) expect(JSON.stringify(response.body)).not.toContain(phone);
    },
  );
});

describe('somebody else', () => {
  it('should see and change nothing of a report that is not theirs', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    const draft = await completeDraft(owner);
    const other = await newPerson(harness);
    await other.client.reauthenticate(other.session);
    const photo = report.photos[0]!.id;
    const before = await rowOf(report.id);

    for (const id of [report.id, draft.id, randomUUID()]) {
      const attempts = [
        get(other, `/${id}`),
        patch(other, id, { name: 'Mine' }),
        other.as(other.client.delete(url(`/${id}`))),
        post(other, `/${id}/update-animal`),
        publish(other, id),
        post(other, `/${id}/close`).send({ reason: 'FOUND' }),
        other.as(other.client.put(url(`/${id}/owner-phone`))).send({ phone: '+34600000000' }),
        other.as(other.client.get(url(`/${id}/owner-phone`))),
        other.as(other.client.delete(url(`/${id}/owner-phone`))),
        addPhoto(other, id),
        other.as(other.client.patch(url(`/${id}/photos/${photo}`))).send({ position: 2 }),
        other.as(other.client.delete(url(`/${id}/photos/${photo}`))),
      ];
      for (const response of await Promise.all(attempts)) {
        expect(response.status).toBe(404);
        expect(errorOf(response).code).toBe('NOT_FOUND');
      }
    }
    expect(dataOf<OwnerLostReport[]>(await get(other))).toEqual([]);
    expect(await rowOf(report.id)).toEqual(before);
    expect((await rowOf(draft.id)).status).toBe('DRAFT');
    await post(other, '')
      .set('Idempotency-Key', randomUUID())
      .send({ animalId: report.animalId })
      .expect(404);
  });

  it('should not reach a photo of their own report through another one', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    const other = await newPerson(harness);
    const theirs = await createDraft(other);

    await other
      .as(other.client.delete(url(`/${theirs.id}/photos/${report.photos[0]!.id}`)))
      .expect(404);

    expect(await harness.prisma.photo.count({ where: { lostReportId: report.id } })).toBe(1);
  });

  it('should need a session', async () => {
    await harness.client().get(url()).expect(401);
    await harness
      .client()
      .post(url())
      .send({ animal: { species: 'DOG' } })
      .expect(401);
  });
});
