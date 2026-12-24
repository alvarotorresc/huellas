import { randomUUID } from 'node:crypto';
import { ALPHABET } from '@huellas/shared';
import type {
  CodeLookup,
  ExploreCard,
  MapPoint,
  OwnerLostReport,
  PublicLostReport,
  PublicSighting,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encryptOwnerPhone } from '../common/owner-phone.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { expectNoPersonalData } from '../common/testing/public-response.js';
import type { PersonalData } from '../common/testing/public-response.js';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { Person, ReportsApp } from '../common/testing/reports-app.js';
import {
  completeDraft,
  createDraft,
  dataOf,
  HOME,
  hoursAgo,
  publish,
  publishedReport,
  seedSighting,
} from '../common/testing/reports-fixtures.js';

let harness: ReportsApp;
let owner: Person;
let report: OwnerLostReport;
let secret: PersonalData;

const PHONE = '+34612555777';
const CHIP = '941000000005555';

async function setPhone(person: Person, reportId: string, phone = PHONE) {
  await person.client.reauthenticate(person.session);
  await person
    .as(person.client.put(`/api/v1/lost-reports/${reportId}/owner-phone`))
    .send({ phone })
    .expect(204);
}

beforeAll(async () => {
  harness = await createReportsApp();
  owner = await newPerson(harness);
  report = await publishedReport(owner, { chipNumber: CHIP, name: 'Toby' });
  await setPhone(owner, report.id);
  secret = { exactPoints: [HOME], secrets: [PHONE, CHIP, owner.session.email, owner.userId] };
});
afterAll(async () => {
  await harness.close();
});

const visitor = () => harness.client();
const get = (path: string) => visitor().get(`/api/v1${path}`);
const errorOf = (response: { body: unknown }) =>
  (response.body as { error: { code: string } }).error;
const close = (person: Person, id: string, reason: 'FOUND' | 'OTHER') =>
  person
    .as(person.client.post(`/api/v1/lost-reports/${id}/close`))
    .send({ reason })
    .expect(200);

describe('the page of a report', () => {
  it('should show an open report without anything that identifies or locates', async () => {
    const response = await get(`/public/lost-reports/${report.code}`).expect(200);

    const page = dataOf<PublicLostReport>(response);
    expect(page).toMatchObject({
      code: report.code,
      state: 'OPEN',
      name: 'Toby',
      chipLast4: '5555',
      areaLabel: 'Triana, Sevilla',
      hasPhone: true,
    });
    expect(page.state === 'OPEN' && page.location.radiusMeters).toBe(500);
    expectNoPersonalData(response.body, secret);
  });

  it.each(['', ' ', '-'])('should read a code written with "%s"', async (separator) => {
    const [prefix, code] = report.code!.split('-');
    const written = encodeURIComponent(
      separator === '' ? code!.toLowerCase() : `${prefix!.toLowerCase()}${separator}${code}`,
    );

    await get(`/public/lost-reports/${written}`).expect(200);
  });

  it.each([
    ['FOUND', 'CLOSED_FOUND'],
    ['OTHER', 'CLOSED_OTHER'],
  ] as const)('should only say that it closed for %s', async (reason, state) => {
    const person = await newPerson(harness);
    const closing = await publishedReport(person, { name: 'Nala' });
    await setPhone(person, closing.id);
    await close(person, closing.id, reason);

    const response = await get(`/public/lost-reports/${closing.code}`).expect(200);
    const asking = visitor();
    const phone = await asking
      .post(`/api/v1/public/lost-reports/${closing.code}/phone`)
      .send({ captcha: await asking.solveCaptcha() })
      .expect(404);

    // No photos, place or description: there is nothing to make a poster from.
    expect(dataOf(response)).toEqual({ code: closing.code, state, name: 'Nala' });
    expect(errorOf(phone).code).toBe('PHONE_NOT_AVAILABLE');
    await visitor().get(`/api/v1/media/${closing.photos[0]!.id}/thumb`).expect(404);
  });

  it('should answer the same for whatever is not public', async () => {
    const person = await newPerson(harness);
    const long = await publishedReport(person);
    await close(person, long.id, 'FOUND');
    await harness.prisma.lostReport.update({
      where: { id: long.id },
      data: { closedAt: new Date(Date.now() - 91 * 24 * 3_600_000) },
    });
    const archived = await publishedReport(person);
    await harness.prisma.lostReport.update({
      where: { id: archived.id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    const withdrawn = await publishedReport(person);
    await harness.prisma.lostReport.update({
      where: { id: withdrawn.id },
      data: { status: 'WITHDRAWN' },
    });
    const draft = await completeDraft(await newPerson(harness));
    const leaving = await newPerson(harness);
    const erased = await publishedReport(leaving);
    await leaving.client.reauthenticate(leaving.session);
    await leaving.as(leaving.client.delete('/api/v1/me')).send({}).expect(204);

    const codes = [long.code, archived.code, withdrawn.code, erased.code, 'H-22222', 'nonsense'];
    const animal = await harness.prisma.animal.findUniqueOrThrow({
      where: { id: draft.animalId },
      include: { shortCode: true },
    });
    const responses = await Promise.all(
      [...codes, animal.shortCode!.code].flatMap((code) => [
        get(`/public/lost-reports/${code}`),
        get(`/public/codes/${code}`),
      ]),
    );

    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body).toEqual(responses[0]!.body);
    }
    expect(errorOf(responses[0]!).code).toBe('NOT_AVAILABLE');
  });

  it('should be found by its code and by the code of the lost animal', async () => {
    const animal = await harness.prisma.shortCode.findUniqueOrThrow({
      where: { animalId: report.animalId },
    });

    const byReport = await get(`/public/codes/${report.code}`).expect(200);
    const byAnimal = await get(`/public/codes/${animal.code}`).expect(200);

    expect(dataOf<CodeLookup>(byReport)).toMatchObject({
      kind: 'report',
      report: { code: report.code },
    });
    expect(byAnimal.body).toEqual(byReport.body);
    expectNoPersonalData(byAnimal.body, secret);
  });

  it('should offer an animal for adoption only while its shelter is in order', async () => {
    const person = await newPerson(harness);
    const shelter = await harness.prisma.shelter.create({
      data: {
        name: 'Refugio Triana',
        kind: 'RESCUE',
        address: 'Calle Betis, Sevilla',
        lat: HOME.lat,
        lng: HOME.lng,
        publicEmail: 'refugio@example.test',
      },
    });
    await harness.prisma.verificationRequest.create({
      data: {
        requesterUserId: person.userId,
        shelterId: shelter.id,
        status: 'APPROVED',
        organisationName: shelter.name,
        organisationKind: 'RESCUE',
        address: shelter.address,
        lat: HOME.lat,
        lng: HOME.lng,
        contactEmail: 'refugio@example.test',
      },
    });
    const { id } = await harness.prisma.animal.create({
      data: {
        species: 'CAT',
        name: 'Canela',
        chipNumber: CHIP,
        status: 'ADOPTION_AVAILABLE',
        shelterId: shelter.id,
      },
    });
    await harness.prisma.shortCode.create({ data: { code: 'ADPT2', animalId: id } });

    const sighting = await seedSighting(harness, { animalId: id });
    await harness.prisma.sighting.update({
      where: { id: sighting },
      data: { status: 'CLOSED', closedAt: new Date(), closeCause: 'ADOPTED' },
    });
    const page = () => get(`/public/sightings/${sighting}`).expect(200);

    const offered = await get('/public/codes/ADPT2').expect(200);
    const adopted = await page();
    await harness.prisma.shelter.update({ where: { id: shelter.id }, data: { status: 'FROZEN' } });
    await get('/public/codes/ADPT2').expect(404);
    const frozen = await page();

    expect(dataOf<PublicSighting>(adopted).adoptedVia).toEqual({
      shelterName: 'Refugio Triana',
      publicPhone: null,
      publicEmail: 'refugio@example.test',
    });
    expect(dataOf<PublicSighting>(frozen).adoptedVia).toBeNull();

    expect(dataOf<CodeLookup>(offered)).toMatchObject({
      kind: 'adoption',
      animal: { name: 'Canela', status: 'ADOPTION_AVAILABLE', chipLast4: '5555' },
      shelter: { id: shelter.id, name: 'Refugio Triana' },
    });
    expectNoPersonalData(offered.body, secret);
  });

  it('should limit searches by code', async () => {
    const client = visitor();
    for (let index = 0; index < 20; index += 1) {
      await client.get('/api/v1/public/codes/H-22222').expect(404);
    }

    const response = await client.get('/api/v1/public/codes/H-22222').expect(429);

    expect(response.headers['retry-after']).toBeDefined();
  });
});

describe('the phone number', () => {
  const ask = async (code: string | null, client = visitor()) => {
    const captcha = await client.solveCaptcha();
    return client.post(`/api/v1/public/lost-reports/${code}/phone`).send({ captcha });
  };

  it('should be given on request, with the warning and not to be cached', async () => {
    const response = await ask(report.code);
    expect(response.status).toBe(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(dataOf(response)).toEqual({ phone: PHONE, scamWarningKey: 'SCAM_WARNING' });
    expect(harness.logs.join('')).not.toContain('612555777');
  });

  it('should cost a proof of work, each one used once', async () => {
    const client = visitor();
    const path = `/api/v1/public/lost-reports/${report.code}/phone`;
    const without = await client.post(path).expect(400);
    const captcha = await client.solveCaptcha();
    await client.post(path).send({ captcha }).expect(200);
    const spent = await client.post(path).send({ captcha }).expect(400);

    expect(errorOf(without).code).toBe('CAPTCHA_REQUIRED');
    expect(errorOf(spent).code).toBe('CAPTCHA_INVALID');
  });

  it('should stop at three a day for one report and say nothing about the limit', async () => {
    const client = visitor();
    for (let index = 0; index < 3; index += 1)
      expect((await ask(report.code, client)).status).toBe(200);
    const person = await newPerson(harness);
    const silent = await publishedReport(person);

    const limited = await ask(report.code, client);
    expect(limited.status).toBe(404);
    const withoutPhone = await ask(silent.code, client);
    expect(withoutPhone.status).toBe(404);

    expect(limited.body).toEqual(withoutPhone.body);
    expect(limited.headers['retry-after']).toBeUndefined();
    expect((await ask(report.code)).status).toBe(200);
  });

  /** Copies of the published report, with a code and a number of its own each. */
  async function reportsWithPhone(prefix: string, count: number): Promise<string[]> {
    const crypto = harness.app.get<ContactCrypto>(CONTACT_CRYPTO);
    const source = await harness.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    const codes: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const code = `${prefix}${ALPHABET[index]}`;
      const { id: animalId } = await harness.prisma.animal.create({ data: { species: 'DOG' } });
      const { id } = await harness.prisma.lostReport.create({
        data: {
          animalId,
          ownerUserId: owner.userId,
          status: 'OPEN',
          species: 'DOG',
          lostAt: source.lostAt,
          publishedAt: source.publishedAt,
          exactLat: source.exactLat,
          exactLng: source.exactLng,
          publicLat: source.publicLat,
          publicLng: source.publicLng,
          shortCode: { create: { code } },
        },
      });
      await harness.prisma.lostReport.update({
        where: { id },
        data: encryptOwnerPhone(crypto, id, PHONE),
      });
      codes.push(code);
    }
    return codes;
  }

  it('should count together the IPv6 networks of one /48', async () => {
    const codes = await reportsWithPhone('PSTE', 31);
    const network = (index: number) => harness.client(`2001:db8:77:${index}::1`);
    const statuses: number[] = [];

    for (const [index, code] of codes.entries()) {
      statuses.push((await ask(code, network(index % 4))).status);
    }

    // No network asked for more than eight, and the site still stops at thirty.
    expect(statuses).toEqual([...Array<number>(30).fill(200), 404]);
    expect((await ask(codes[30]!, harness.client('2001:db8:78::1'))).status).toBe(200);
  });

  it('should stop at ten different reports a day from one origin', async () => {
    const codes = await reportsWithPhone('PHNE', 11);
    const client = visitor();

    for (const code of codes.slice(0, 10)) expect((await ask(code, client)).status).toBe(200);
    expect((await ask(codes[10]!, client)).status).toBe(404);
    // One already asked for costs nothing.
    expect((await ask(codes[0]!, client)).status).toBe(200);
  });
});

describe('explore', () => {
  // Far from everything else in the database, so that only this set is found.
  const here = { lat: 43.0097, lng: -7.5567 };
  // Two and seven kilometres away: the published zone of each moves up to half a
  // kilometre, which must not take it out of its range of distance.
  const near = { lat: 43.0277, lng: -7.5567 };
  const far = { lat: 43.077, lng: -7.5567 };
  let lost: OwnerLostReport;
  let seen: string;
  let held: string;
  let archived: string;
  const query = (extra = '') => `/public/explore?lat=${here.lat}&lng=${here.lng}${extra}`;
  const keyOf = (card: ExploreCard) => (card.type === 'LOST' ? card.code : card.sightingId);

  beforeAll(async () => {
    const person = await newPerson(harness);
    lost = await publishedReport(person, { location: { ...near, source: 'DEVICE' } });
    seen = await seedSighting(harness, { at: here, occurredAt: hoursAgo(1), comment: 'Cojea' });
    held = await seedSighting(harness, {
      at: far,
      inCustody: false,
      species: 'CAT',
      occurredAt: hoursAgo(72),
    });
    archived = await seedSighting(harness, { at: here, status: 'ARCHIVED' });
    await createDraft(person, { animal: { species: 'DOG' } });
  });

  it('should list what is public around, nearest first, in ranges of distance', async () => {
    const response = await get(query()).expect(200);

    const cards = dataOf<ExploreCard[]>(response);
    expect(cards.map(keyOf)).toEqual([seen, lost.code, held]);
    expect(cards.map((card) => card.distanceBand)).toEqual(['LT_1', '1_3', '5_10']);
    expect(cards.map(keyOf)).not.toContain(archived);
    expect((response.body as { meta: object }).meta).toEqual({ nextCursor: null, hasMore: false });
    expectNoPersonalData(response.body, { exactPoints: [here, near, far], secrets: [CHIP] });
  });

  it.each([
    ['&species=CAT', () => [held]],
    ['&type=lost', () => [lost.code]],
    ['&type=seen&species=DOG', () => [seen]],
    ['&type=in_custody', () => []],
    ['&radiusKm=3', () => [seen, lost.code]],
    [`&since=${hoursAgo(24).toISOString()}`, () => [seen, lost.code]],
  ])('should filter with %s', async (extra, expected) => {
    const response = await get(query(extra)).expect(200);

    expect(dataOf<ExploreCard[]>(response).map(keyOf)).toEqual(expected());
  });

  it('should page with a cursor until the end', async () => {
    const center = { lat: 42.2406, lng: -8.7207 };
    const seeded: string[] = [];
    for (let index = 0; index < 25; index += 1) {
      seeded.push(await seedSighting(harness, { at: center }));
    }
    const url = `/public/explore?lat=${center.lat}&lng=${center.lng}&radiusKm=5`;

    const first = await get(url).expect(200);
    const { nextCursor, hasMore } = (
      first.body as { meta: { nextCursor: string; hasMore: boolean } }
    ).meta;
    const second = await get(`${url}&cursor=${encodeURIComponent(nextCursor)}`).expect(200);

    expect(hasMore).toBe(true);
    const found = [...dataOf<ExploreCard[]>(first), ...dataOf<ExploreCard[]>(second)].map(keyOf);
    expect(found).toHaveLength(25);
    expect(new Set(found)).toEqual(new Set(seeded));
    await get(`${url}&cursor=broken`).expect(400);
  });

  it('should show the points of a map view and refuse one too wide', async () => {
    const bbox = '-7.8,42.9,-7.3,43.2';

    const response = await get(`/public/map?bbox=${bbox}`).expect(200);
    const lostOnly = await get(`/public/map?bbox=${bbox}&type=lost`).expect(200);
    const wide = await get('/public/map?bbox=-30,20,20,60').expect(400);
    await get('/public/map?bbox=1,2,3').expect(400);

    const points = dataOf<MapPoint[]>(response);
    expect(points).toHaveLength(3);
    expect(dataOf<MapPoint[]>(lostOnly)).toEqual([
      expect.objectContaining({ type: 'LOST', code: lost.code, species: 'DOG' }),
    ]);
    expect(errorOf(wide).code).toBe('AREA_TOO_LARGE');
    expectNoPersonalData(response.body, { exactPoints: [here, near, far] });
  });

  it('should limit how often one origin explores', async () => {
    const client = visitor();
    for (let index = 0; index < 60; index += 1) {
      await client.get(`/api/v1${query('&radiusKm=1')}`).expect(200);
    }

    await client.get('/api/v1/public/map?bbox=-6.1,37.3,-5.9,37.5').expect(429);
  });
});

describe('the page of a sighting', () => {
  it('should show a live one and, by its address, an archived or closed one', async () => {
    const id = await seedSighting(harness, { comment: 'Va solo', chipNumber: CHIP });
    await harness.prisma.sightingContact.create({
      data: { sightingId: id, phoneCiphertext: Buffer.from([1, 2, 3]), keyVersion: 1 },
    });

    const live = await get(`/public/sightings/${id}`).expect(200);
    await harness.prisma.sighting.update({ where: { id }, data: { status: 'ARCHIVED' } });
    const archived = await get(`/public/sightings/${id}`).expect(200);

    expect(dataOf<PublicSighting>(live)).toMatchObject({
      id,
      status: 'ACTIVE',
      comment: 'Va solo',
      chipLast4: '5555',
      shelter: null,
      adoptedVia: null,
    });
    expect(dataOf<PublicSighting>(archived).status).toBe('ARCHIVED');
    expectNoPersonalData(live.body, secret);
  });

  it('should answer the same for a withdrawn one and one that does not exist', async () => {
    const id = await seedSighting(harness);
    await harness.prisma.sighting.update({
      where: { id },
      data: { status: 'WITHDRAWN', statusBeforeWithdrawal: 'ACTIVE' },
    });

    const withdrawn = await get(`/public/sightings/${id}`).expect(404);
    const missing = await get(`/public/sightings/${randomUUID()}`).expect(404);
    const invalid = await get('/public/sightings/abc').expect(404);

    expect(missing.body).toEqual(withdrawn.body);
    expect(invalid.body).toEqual(withdrawn.body);
    expect(errorOf(withdrawn).code).toBe('NOT_AVAILABLE');
  });
});

describe('publishing', () => {
  it('should not give a code that answers before it is published', async () => {
    const person = await newPerson(harness);
    const draft = await completeDraft(person);

    expect(draft.code).toBeNull();
    await publish(person, draft.id).expect(200);
  });
});
