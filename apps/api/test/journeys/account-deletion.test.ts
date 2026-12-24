// Marta cannot go on and deletes the account with the dog still lost. What other
// people did stays, without anything that leads back to Marta: checked in every
// column of every table, with the alert zones, the saved reports and the push
// subscription among what goes.
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import type {
  AnimalDto,
  CreatedSighting,
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
  PublicLostReport,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { days, round } from '../clocks/kit.js';
import { ZoneAlertLoop } from '../../src/digest/zone-alerts.loop.js';
import {
  createWorld,
  codeIn,
  dataOf,
  errorOf,
  HOUR_MS,
  hoursAgo,
  picture,
  summary,
} from './world.js';
import type { Person, World } from './world.js';

const HOME = { lat: 37.384317, lng: -6.001523 };
const NEARBY = { lat: 37.382513, lng: -5.998317 };
const MARTA_SAW_A_CAT = { lat: 37.388719, lng: -5.995123 };
const CARLOS_HOME = { lat: 37.389011, lng: -5.995507 };

const NAME = 'Tobillo';
const CHIP = '941000097531864';
const REPORT_PHONE = '+34611000111';
const SIGHTING_PHONE = '+34611000222';
const MARKS_NOTE = 'mancha con forma de estrella';
const COMMENT = 'estaba subido a la tapia de mi patio';
const AREA = 'Callejón del Olvido';
const OTHER_AREA = 'Triana';
// Far from everything else, so that nothing there looks like any animal here.
const HIDEOUT = { lat: 39.472913, lng: -6.372418 };
const HIDEOUT_NAME = 'Guarida secreta';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/marta-browser-subscription';

/** Keys as a browser makes them for its subscription. */
function browserKeys() {
  const pair = createECDH('prime256v1');
  pair.generateKeys();
  return {
    p256dh: pair.getPublicKey().toString('base64url'),
    auth: randomBytes(16).toString('base64url'),
  };
}

let world: World;
let marta: Person;
let javi: Person;
let ana: Person;
let carlos: Person;

let animal: AnimalDto;
let report: OwnerLostReport;
let javiSighting: CreatedSighting;
let martaSighting: CreatedSighting;
let carlosMatch: string;
/** From the email Javi got when publishing. */
let javiLink: string;

/** Every table and column that still holds any of `needles`, as `table.column`. */
async function holding(needles: string[]): Promise<string[]> {
  const columns = await world.prisma.$queryRaw<{ table: string; column: string }[]>`
    SELECT table_name AS table, column_name AS column FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name NOT IN ('_prisma_migrations', 'spatial_ref_sys')
    ORDER BY table_name, ordinal_position`;
  const found = new Set<string>();
  for (const { table, column } of columns) {
    for (const needle of needles) {
      // Names come from the catalogue, not from anything a person typed.
      const [row] = await world.prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT count(*) AS count FROM "${table}" WHERE position($1 IN "${column}"::text) > 0`,
        needle,
      );
      if (row!.count > 0n) found.add(`${table}.${column}`);
    }
  }
  return [...found];
}

/** The photos that have files on disk, a folder each. */
async function storedKeys(): Promise<string[]> {
  const entries = await readdir(world.photoFolder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && /^[0-9a-f]{32}$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

const personal = () => [
  marta.email,
  NAME,
  CHIP,
  REPORT_PHONE,
  SIGHTING_PHONE,
  MARKS_NOTE,
  COMMENT,
  AREA,
  String(HOME.lat),
  String(HOME.lng),
  String(MARTA_SAW_A_CAT.lat),
  HIDEOUT_NAME,
  ENDPOINT,
];

async function publishedReport(person: Person, animalId: string, at: typeof HOME, area = AREA) {
  const draft = dataOf<OwnerLostReport>(
    await person
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animalId })
      .expect(201),
  );
  await person
    .patch(`/lost-reports/${draft.id}`)
    .send({ location: { ...at, source: 'DEVICE' }, areaLabel: area, lostAt: hoursAgo(5) })
    .expect(200);
  const published = await person
    .post(`/lost-reports/${draft.id}/publish`)
    .set('Idempotency-Key', randomUUID())
    .expect(200);
  return dataOf<OwnerLostReport>(published);
}

async function newAnimal(person: Person, fields: object): Promise<AnimalDto> {
  const created = dataOf<AnimalDto>(
    await person.post('/animals').set('Idempotency-Key', randomUUID()).send(fields).expect(201),
  );
  await person
    .post(`/animals/${created.id}/photos`)
    .set('Idempotency-Key', randomUUID())
    .attach('file', await picture(), 'photo.jpg')
    .expect(201);
  return dataOf<AnimalDto>(await person.get(`/animals/${created.id}`).expect(200));
}

async function matchOf(person: Person, reportId: string, sightingId: string): Promise<OwnerMatch> {
  const matches = dataOf<OwnerMatch[]>(
    await person.get(`/lost-reports/${reportId}/matches`).expect(200),
  );
  return matches.find((match) => match.sighting.id === sightingId)!;
}

const decide = (person: Person, matchId: string, status: string) =>
  person.post(`/matches/${matchId}/decision`).send({ status }).expect(200);

const dog = (contact: object) => ({
  species: 'DOG',
  inCustody: false,
  location: { ...NEARBY, source: 'DEVICE' },
  occurredAt: hoursAgo(1),
  colors: ['BROWN'],
  size: 'MEDIUM',
  contact,
});

beforeAll(async () => {
  world = await createWorld('erasure');
  marta = world.person('marta');
  javi = world.person('javi');
  ana = world.person('ana');
  carlos = world.person('carlos');
  await marta.signUp();
  await carlos.signUp();

  animal = await newAnimal(marta, {
    species: 'DOG',
    name: NAME,
    colors: ['BROWN', 'WHITE'],
    size: 'MEDIUM',
    chipNumber: CHIP,
    marksNote: MARKS_NOTE,
  });

  // An older loss that ended well, where Marta read a contact.
  const older = await publishedReport(marta, animal.id, HOME);
  const seenByAna = dataOf<CreatedSighting>(
    await ana.report(dog({ phone: '+34699888777', email: ana.email })),
  );
  const olderMatch = await matchOf(marta, older.id, seenByAna.sighting.id);
  await decide(marta, olderMatch.id, 'ACCEPTED');
  await marta.post(`/lost-reports/${older.id}/close`).send({ reason: 'FOUND' }).expect(200);

  // The dog is lost again, and somebody links what they saw.
  report = await publishedReport(marta, animal.id, HOME);
  await marta
    .put(`/lost-reports/${report.id}/owner-phone`)
    .send({ phone: REPORT_PHONE })
    .expect(401);
  await reauthenticate();
  await marta
    .put(`/lost-reports/${report.id}/owner-phone`)
    .send({ phone: REPORT_PHONE })
    .expect(204);
  javiSighting = dataOf<CreatedSighting>(await javi.report(dog({ email: javi.email })));
  await javi
    .post(`/sightings/${javiSighting.sighting.id}/links`)
    .set('x-sighting-token', javiSighting.sightingToken)
    .send({ reportCodes: [report.code] })
    .expect(200);
  await decide(marta, (await matchOf(marta, report.id, javiSighting.sighting.id)).id, 'UNSURE');

  // Marta had also reported a cat, and its owner read Marta's contact.
  const cat = await newAnimal(carlos, {
    species: 'CAT',
    name: 'Michi',
    colors: ['BLACK'],
    size: 'SMALL',
  });
  const carlosReport = await publishedReport(carlos, cat.id, CARLOS_HOME, OTHER_AREA);
  martaSighting = dataOf<CreatedSighting>(
    await marta.report(
      {
        species: 'CAT',
        inCustody: true,
        currentLocation: 'HOME',
        location: { ...MARTA_SAW_A_CAT, source: 'DEVICE' },
        areaLabel: AREA,
        occurredAt: hoursAgo(1),
        colors: ['BLACK'],
        size: 'SMALL',
        comment: COMMENT,
        contact: { phone: SIGHTING_PHONE },
      },
      await picture(),
    ),
  );
  carlosMatch = (await matchOf(carlos, carlosReport.id, martaSighting.sighting.id)).id;
  const seen = dataOf<MatchDecisionResult>(await decide(carlos, carlosMatch, 'ACCEPTED'));
  expect(seen.contact).toMatchObject({ phone: SIGHTING_PHONE });

  // Marta also keeps a zone, is pushed to, and keeps an eye on the cat.
  await marta
    .post('/alert-zones')
    .set('Idempotency-Key', randomUUID())
    .send({
      name: HIDEOUT_NAME,
      location: HIDEOUT,
      radiusMeters: 700,
      notifyReports: true,
      notifySightings: true,
    })
    .expect(201);
  await marta
    .put('/me/push-subscription')
    .send({ channel: 'WEB_PUSH', credential: { endpoint: ENDPOINT, keys: browserKeys() } })
    .expect(204);
  await marta.put(`/saved-reports/${carlosReport.code}`).expect(204);
  await ana.report({
    species: 'CAT',
    inCustody: false,
    location: { ...HIDEOUT, source: 'DEVICE' },
    occurredAt: hoursAgo(1),
  });
  await world.app.get(ZoneAlertLoop).run();
  expect(await world.prisma.zoneAlert.count()).toBeGreaterThan(0);

  // Everything queued so far is sent: what follows is only about the deletion.
  const sent = await world.deliver();
  const email = sent.find((mail) => mail.key === 'SIGHTING_MAGIC_LINK' && mail.to === 'javi')!;
  javiLink = /\/e#(\S+)/.exec(email.text)![1]!;
  // Days go by.
  await world.prisma.deviceSession.updateMany({ data: { reauthenticatedAt: null } });
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

/** Proves the email again with the code in it. */
async function reauthenticate(): Promise<void> {
  await world.deliver();
  await marta.post('/auth/reauth/code').expect(202);
  const mails = await world.deliver();
  expect(summary(mails)).toEqual(['LOGIN_CODE → marta']);
  await marta
    .post('/auth/reauth/verify')
    .send({ code: codeIn(mails) })
    .expect(204);
}

describe('deleting an account with a dog still lost', () => {
  it('should find the personal data before anything is deleted', async () => {
    const where = await holding(personal());

    expect(where).toEqual(
      expect.arrayContaining([
        'animals.name',
        'lost_reports.exact_lat',
        'sightings.comment',
        'users.email',
      ]),
    );
  });

  it('should ask to prove the email again', async () => {
    const refused = await marta.delete('/me').expect(401);

    expect(errorOf(refused).code).toBe('REAUTH_REQUIRED');
    await reauthenticate();
  });

  it('should say first what goes', async () => {
    const preview = await marta.get('/me/deletion-preview').expect(200);

    expect(dataOf(preview)).toEqual({
      reports: 2,
      sightings: 1,
      animals: 1,
      zones: 1,
      sheltersLosingLastMember: [],
    });
  });

  it('should delete it, saying goodbye and closing the report without good news', async () => {
    // Marta's phone and Carlos's are remembered, so that sign-in stays open to them.
    expect(await world.prisma.knownDevice.count()).toBe(2);

    await marta.delete('/me').expect(204);

    expect(await world.prisma.knownDevice.count()).toBe(1);

    const mails = await world.deliver();
    expect(summary(mails)).toEqual([
      'ACCOUNT_DELETED_SUMMARY → marta',
      'REPORT_CLOSED_THANKS → javi',
    ]);
    expect(mails.find((mail) => mail.to === 'javi')).toMatchObject({
      subject: 'El anuncio se ha cerrado',
      text: expect.stringContaining('del que avisaste ya no está activo.') as string,
    });
    expect(await world.waiting()).toEqual([]);
    const user = await world.prisma.user.findFirstOrThrow({ where: { status: 'DELETED' } });
    expect(user.email).toBeNull();
    await marta.get('/me').expect(401);
  });

  it('should take the zones, what they heard, the saved reports and the pushes', async () => {
    const left = await Promise.all([
      world.prisma.alertZone.count(),
      world.prisma.zoneAlert.count(),
      world.prisma.savedReport.count(),
      world.prisma.deviceSession.count({ where: { pushChannel: { not: 'NONE' } } }),
    ]);

    expect(left).toEqual([0, 0, 0, 0]);
  });

  it('should leave an empty profile that nothing can change, with its code', async () => {
    const stored = await world.prisma.animal.findUniqueOrThrow({
      where: { id: animal.id },
      include: { owners: true, photos: true, shortCode: true },
    });

    expect(stored).toMatchObject({
      name: null,
      chipNumber: null,
      marksNote: null,
      owners: [],
      photos: [],
      species: 'DOG',
      colors: ['BROWN', 'WHITE'],
      status: 'UNRESOLVED',
    });
    expect(stored.anonymizedAt).not.toBeNull();
    expect(stored.shortCode).not.toBeNull();
    await expect(
      world.prisma.animal.update({ where: { id: animal.id }, data: { name: 'again' } }),
    ).rejects.toThrow(/trg_animals_anonymized_inert/);
  });

  it('should close the report as not found and take it out of public', async () => {
    const stored = await world.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });

    expect(stored).toMatchObject({ status: 'CLOSED', closeReason: 'OTHER', ownerUserId: null });
    for (const path of [
      `/public/lost-reports/${report.code}`,
      `/public/codes/${report.code}`,
      `/public/codes/${animal.code}`,
    ]) {
      expect(errorOf(await javi.get(path).expect(404)).code).toBe('NOT_AVAILABLE');
    }
  });

  it('should archive what was linked to it and tell its author only that', async () => {
    const sighting = await world.prisma.sighting.findUniqueOrThrow({
      where: { id: javiSighting.sighting.id },
      include: { matches: true },
    });

    expect(sighting.status).toBe('ARCHIVED');
    expect(sighting.matches.map((match) => match.status)).toContain('CLOSED');
    // Their link says why it no longer opens anything.
    const opened = await javi
      .post('/auth/sighting-link/exchange')
      .send({ token: javiLink })
      .expect(400);
    expect(errorOf(opened)).toMatchObject({
      code: 'LINK_EXPIRED',
      details: { status: 'ARCHIVED' },
    });
    const edit = await javi
      .patch(`/sightings/${sighting.id}`)
      .set('x-sighting-token', javiSighting.sightingToken)
      .send({ comment: 'sigue ahí' })
      .expect(409);
    expect(errorOf(edit).code).toBe('SIGHTING_NOT_EDITABLE');
  });

  it('should keep their sightings, with nothing that leads back to them', async () => {
    const stored = await world.prisma.sighting.findUniqueOrThrow({
      where: { id: martaSighting.sighting.id },
      include: { contact: true, photos: true },
    });

    expect(stored).toMatchObject({
      authorUserId: null,
      comment: null,
      areaLabel: null,
      exactLat: null,
      exactLng: null,
      contact: null,
      photos: [],
      species: 'CAT',
    });
    expect(stored.anonymizedAt).not.toBeNull();
    // Who read what stays for two years, without the address or the account of
    // whoever left.
    const reveals = await world.prisma.contactReveal.findMany();
    expect(reveals).toHaveLength(2);
    expect(reveals.map((reveal) => reveal.revealedByUserId)).toContain(null);
    const again = dataOf(await carlos.get(`/matches/${carlosMatch}/contact`).expect(200));
    expect(again).toEqual({
      kind: 'PERSON',
      currentLocation: 'HOME',
      scamWarningKey: 'SCAM_WARNING',
    });
    // Nobody is told that a contact they had read is gone.
    expect(await world.deliver()).toEqual([]);
  });

  it('should leave no personal data in any column of any table', async () => {
    expect(await holding(personal())).toEqual([]);
    const [geography] = await world.prisma.$queryRaw<[{ count: bigint }]>`
      SELECT (SELECT count(*) FROM lost_reports WHERE exact_geo IS NOT NULL
                AND anonymized_at IS NOT NULL)
           + (SELECT count(*) FROM sightings WHERE exact_geo IS NOT NULL
                AND anonymized_at IS NOT NULL) AS count`;
    expect(geography.count).toBe(0n);
  });

  it('should remove the files of their photos once the clocks run', async () => {
    const rows = await world.prisma.photo.findMany({ select: { storageKey: true } });
    const used = [...new Set(rows.map(({ storageKey }) => storageKey))].sort();
    expect((await storedKeys()).length).toBeGreaterThan(used.length);

    await world.runClocks(new Date(Date.now() + 2 * HOUR_MS));

    expect(await storedKeys()).toEqual(used);
  });

  it('should drop the contact left beside their report a month later', async () => {
    const left = () =>
      world.prisma.sightingContact.count({ where: { sightingId: javiSighting.sighting.id } });
    expect(await left()).toBe(1);

    days(31);
    await round(world);

    // The report went with the account and can never open again: nothing waits for it.
    expect(await left()).toBe(0);
  });

  it('should answer a poster with nothing', async () => {
    const page = await javi.get(`/public/lost-reports/${report.code}`).expect(404);

    expect(errorOf(page).code).toBe('NOT_AVAILABLE');
    expect((page.body as { data?: PublicLostReport }).data).toBeUndefined();
  });
});
