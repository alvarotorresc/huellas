// What a shelter shows of itself to anybody: what it needs, the card of the
// directory and the animals waiting for a home anywhere. Nothing of a shelter out of
// public, nor of an animal adopted or taken down.
import { randomUUID } from 'node:crypto';
import type {
  AdoptionCard,
  PublicShelterPage,
  Shelter,
  ShelterAnimal,
  ShelterCard,
  ShelterPin,
} from '@levy/shared';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { caseOf, complain, resolve } from '../admin/kit.js';
import { createWorld, dataOf, errorOf, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import {
  administrator,
  foundShelter,
  NEARBY,
  publishIn,
  found,
  reauthenticate,
  REFUGE,
  takenIn,
} from './kit.js';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('showcase');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();
const anybody = () => world.person('reader');

async function refuge(organisationName = 'Refugio Ribera') {
  const member = await signed('refuge');
  const { shelterId, requestId } = await foundShelter(world, admin, member, {
    organisationName,
  });
  return { member, shelterId, requestId };
}
type Refuge = Awaited<ReturnType<typeof refuge>>;

async function offer({ member, shelterId }: Refuge, animal: object = {}, withPhoto = false) {
  const created = dataOf<ShelterAnimal>(
    await member
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'DOG', ...animal } })
      .expect(201),
  );
  if (withPhoto) {
    await member
      .post(`/shelters/${shelterId}/animals/${created.id}/photos`)
      .set('Idempotency-Key', randomUUID())
      .attach('file', await picture(), 'face.jpg')
      .expect(201);
  }
  return created;
}

const move = ({ member, shelterId }: Refuge, animal: ShelterAnimal, status: string) =>
  member.patch(`/shelters/${shelterId}/animals/${animal.id}`).send({ status }).expect(200);

const pageOf = async ({ shelterId }: Refuge) =>
  dataOf<PublicShelterPage>(await anybody().get(`/public/shelters/${shelterId}`).expect(200));

async function cardOf({ shelterId }: Refuge) {
  const listed = await anybody().get(`/public/shelters?lat=${NEARBY.lat}&lng=${NEARBY.lng}`);
  return dataOf<ShelterCard[]>(listed).find(({ id }) => id === shelterId);
}

async function adoptions(query = '') {
  const all: AdoptionCard[] = [];
  let cursor: string | null = null;
  do {
    const next: string = cursor ? `&cursor=${cursor}` : '';
    const answer = await anybody().get(`/public/animals?${query}${next}`).expect(200);
    all.push(...dataOf<AdoptionCard[]>(answer));
    cursor = (answer.body as { meta: { nextCursor: string | null } }).meta.nextCursor;
  } while (cursor);
  return all;
}

const offeredBy = async ({ shelterId }: Refuge, query = '') =>
  (await adoptions(query)).filter(({ shelter }) => shelter.id === shelterId);

/**
 * The titles that a shelter shows once a backup with those needs is restored and what
 * was erased since is erased again. All of it is undone.
 */
async function afterRestoring({ shelterId }: Refuge, needs: { title: string; detail: string }[]) {
  const [{ name }] = await world.prisma.$queryRaw<[{ name: string }]>`
    SELECT current_database()::text AS name`;
  const address = new URL(process.env.MIGRATION_DATABASE_URL!);
  address.pathname = `/${name}`;
  const owner = new pg.Client({ connectionString: address.href });
  await owner.connect();
  try {
    await owner.query('BEGIN');
    const { rows: notes } = await owner.query<{ note: object }>(
      `SELECT row_to_json(e) AS note FROM erasure_log e
       WHERE table_name = 'shelter_needs' AND row_key ->> 'shelter_id' = $1 ORDER BY seq`,
      [shelterId],
    );
    await owner.query('DELETE FROM shelter_needs WHERE shelter_id = $1', [shelterId]);
    for (const [index, { title, detail }] of needs.entries()) {
      await owner.query('INSERT INTO shelter_needs VALUES ($1, $2, $3, $4)', [
        shelterId,
        index + 1,
        title,
        detail,
      ]);
    }
    await owner.query('DELETE FROM erasure_log');
    const { rows: failed } = await owner.query('SELECT * FROM replay_erasures($1)', [
      JSON.stringify(notes.map(({ note }) => note)),
    ]);
    expect(failed).toEqual([]);
    const { rows } = await owner.query<{ title: string }>(
      'SELECT title FROM shelter_needs WHERE shelter_id = $1 ORDER BY position',
      [shelterId],
    );
    return rows.map(({ title }) => title);
  } finally {
    await owner.end();
  }
}

describe('what a shelter says it needs', () => {
  let shelter: Refuge;
  const needs = [
    { title: 'Pienso de perro', detail: 'Un saco dura cuatro días.' },
    { title: 'Mantas', detail: 'Se gastan en invierno.' },
    { title: 'Paseantes', detail: 'Los sábados por la mañana.' },
  ];
  const save = (body: object) => shelter.member.patch(`/shelters/${shelter.shelterId}`).send(body);

  beforeAll(async () => {
    shelter = await refuge('Refugio de las cosas');
  });

  it('should be read by anybody on its page, in the order it wrote them', async () => {
    const saved = await save({ needs }).expect(200);

    expect(dataOf<Shelter>(saved).needs).toEqual(needs);
    expect((await pageOf(shelter)).shelter.needs).toEqual(needs);
    expect(await cardOf(shelter)).not.toHaveProperty('needs');
  });

  it('should be reordered and shortened as a whole, and left alone by other edits', async () => {
    const [first, second, third] = needs;

    await save({ needs: [third, first] }).expect(200);
    expect((await pageOf(shelter)).shelter.needs).toEqual([third, first]);

    await save({ description: 'Otra cosa' }).expect(200);
    expect((await pageOf(shelter)).shelter.needs).toEqual([third, first]);

    await save({ needs: [] }).expect(200);
    expect((await pageOf(shelter)).shelter.needs).toEqual([]);

    await save({ needs: [second] }).expect(200);
    expect((await pageOf(shelter)).shelter.needs).toEqual([second]);
  });

  it.each([
    ['the last one', [0, 1], ['Pienso de perro', 'Mantas']],
    ['one in the middle', [0, 2], ['Pienso de perro']],
    ['the first one, with the rest in another order', [2, 1], []],
  ])('should not bring back %s from an older backup', async (_case, left, restored) => {
    const own = await refuge('Refugio de la copia');
    const path = `/shelters/${own.shelterId}`;
    await own.member.patch(path).send({ needs }).expect(200);
    await own.member
      .patch(path)
      .send({ needs: left.map((at) => needs[at]) })
      .expect(200);

    expect((await pageOf(own)).shelter.needs).toEqual(left.map((at) => needs[at]));
    expect(await afterRestoring(own, needs)).toEqual(restored);
  });

  it.each([
    ['a seventh', Array.from({ length: 7 }, () => needs[0])],
    ['an empty title', [{ title: ' ', detail: 'x' }]],
    ['a title too long', [{ title: 'a'.repeat(61), detail: 'x' }]],
    ['a line too long', [{ title: 'x', detail: 'a'.repeat(141) }]],
    ['two lines', [{ title: 'x', detail: 'a\nb' }]],
    ['what the database cannot hold', [{ title: 'x', detail: 'a\0b' }]],
    ['a field nobody asked', [{ title: 'x', detail: 'y', url: 'https://x.example' }]],
    ['something else', 'mantas'],
  ])('should refuse %s, and change nothing', async (_case, wrong) => {
    const before = (await pageOf(shelter)).shelter.needs;

    const refused = await save({ needs: wrong }).expect(400);

    expect(errorOf(refused).code).toBe('VALIDATION_ERROR');
    expect((await pageOf(shelter)).shelter.needs).toEqual(before);
  });

  it('should be written only by its members', async () => {
    const stranger = await signed('stranger');
    const path = `/shelters/${shelter.shelterId}`;

    await stranger.patch(path).send({ needs }).expect(404);
    await anybody().patch(path).send({ needs }).expect(401);
    const other = await refuge('Otra');
    await other.member.patch(path).send({ needs }).expect(404);
  });

  it('should be read by the administrator of a shelter that is reported', async () => {
    await save({ needs: [needs[0]] }).expect(200);
    await complain(world.person('paid'), { shelterId: shelter.shelterId, reason: 'SCAM' });

    const detail = await caseOf(admin, 'SHELTER', shelter.shelterId);

    expect(detail.content.texts.needs).toBe(`${needs[0]!.title}: ${needs[0]!.detail}`);
  });
});

describe('the card of a shelter in the directory', () => {
  it('should count what its page lists, with the photo of its latest animal in adoption', async () => {
    const shelter = await refuge('Refugio de las cuentas');
    const { member, shelterId } = shelter;
    await offer(shelter, { name: 'Vieja' }, true);
    await offer(shelter, { name: 'Nueva' }, true);
    const reserved = await offer(shelter);
    await move(shelter, reserved, 'ADOPTION_RESERVED');
    const gone = await offer(shelter);
    await move(shelter, gone, 'ADOPTION_RESERVED');
    await move(shelter, gone, 'ADOPTED');
    await takenIn(member, shelterId);
    // Offered for adoption, it is no longer one that waits for its family.
    const given = await takenIn(member, shelterId);
    await member
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: given.id })
      .expect(201);

    const page = await pageOf(shelter);
    const card = (await cardOf(shelter))!;

    expect(card.adoptionCount).toBe(
      page.animals.filter(({ status }) => status !== 'ADOPTED').length,
    );
    expect(card.adoptionCount).toBe(4);
    expect(card.waitingCount).toBe(page.sightings.length);
    expect(card.waitingCount).toBe(1);
    // The one offered last is the sighting's animal, then `Nueva`.
    const latest = page.animals.find(({ status, photos }) => status !== 'ADOPTED' && photos[0])!;
    expect(card.photo?.id).toBe(latest.photos[0]!.id);
    await anybody()
      .get(card.photo!.urls.medium.replace(/^.*\/api\/v1/, ''))
      .expect(200);
  });

  it('should show one that waits for its family when none is offered', async () => {
    const shelter = await refuge('Refugio sin adopciones');
    const waiting = await takenIn(shelter.member, shelter.shelterId);

    const card = (await cardOf(shelter))!;

    expect(card).toMatchObject({ adoptionCount: 0, waitingCount: 1 });
    expect(card.photo?.id).toBe(waiting.photo!.id);
  });

  it('should show no photo that was marked as hard to see, and none when there is none', async () => {
    const shelter = await refuge('Refugio sin fotos');
    await publishIn(
      shelter.member,
      shelter.shelterId,
      found({ sensitive: true }),
      await picture(),
    ).expect(201);
    await offer(shelter);

    expect(await cardOf(shelter)).toMatchObject({
      adoptionCount: 1,
      waitingCount: 1,
      photo: null,
    });
  });

  it('should be found by its name or its place, on the list and on the map', async () => {
    const shelter = await refuge('Protectora Ñandú');

    const listed = await anybody()
      .get(`/public/shelters?lat=${NEARBY.lat}&lng=${NEARBY.lng}&q=nandu`)
      .expect(200);
    const pins = await anybody().get('/public/shelters/pins?q=%C3%91AND%C3%9A').expect(200);

    expect(dataOf<ShelterCard[]>(listed).map(({ id }) => id)).toEqual([shelter.shelterId]);
    expect(dataOf<ShelterPin[]>(pins)).toEqual([
      { id: shelter.shelterId, name: 'Protectora Ñandú', location: REFUGE },
    ]);
    expect(
      dataOf<ShelterPin[]>(await anybody().get('/public/shelters/pins?q=').expect(200)).length,
    ).toBeGreaterThan(1);
    await anybody().get('/public/shelters/pins?lat=1').expect(400);
    await anybody()
      .get(`/public/shelters/pins?q=${'a'.repeat(101)}`)
      .expect(400);
    await anybody().get('/public/shelters/pins?q=a%00b').expect(400);
    await anybody().get(`/public/shelters?lat=${NEARBY.lat}&lng=${NEARBY.lng}&q=a%00b`).expect(400);
  });
});

describe('the animals waiting for a home anywhere', () => {
  it('should be only those a shelter still offers, with who offers them', async () => {
    const shelter = await refuge('Refugio de la lista');
    const dog = await offer(shelter, { name: 'Luna' }, true);
    const cat = await offer(shelter, { species: 'CAT', name: 'Simba' });
    await move(shelter, cat, 'ADOPTION_RESERVED');
    const gone = await offer(shelter, { name: 'Ida' });
    await move(shelter, gone, 'ADOPTION_RESERVED');
    await move(shelter, gone, 'ADOPTED');
    const withdrawn = await offer(shelter, { name: 'Retirada' });
    await complain(world.person('buyer'), {
      adoptionCode: withdrawn.code,
      reason: 'ANIMAL_FOR_SALE',
    });
    await resolve(admin, 'LISTING', withdrawn.id, 'REMOVE').expect(204);
    // Taken in and not offered.
    await takenIn(shelter.member, shelter.shelterId);

    const listed = await offeredBy(shelter);

    expect(listed.map(({ name, status }) => [name, status])).toEqual([
      ['Simba', 'ADOPTION_RESERVED'],
      ['Luna', 'ADOPTION_AVAILABLE'],
    ]);
    expect(listed[1]).toMatchObject({
      code: dog.code,
      shelter: { id: shelter.shelterId, name: 'Refugio de la lista' },
    });
    expect(listed[1]!.photo).not.toBeNull();
    expect(listed[0]!.photo).toBeNull();
    expect((await offeredBy(shelter, 'species=CAT')).map(({ name }) => name)).toEqual(['Simba']);
    expect((await offeredBy(shelter, 'species=DOG')).map(({ name }) => name)).toEqual(['Luna']);
  });

  it('should come in pages, the latest first, without repeating', async () => {
    const shelter = await refuge('Refugio lleno');
    const offered: string[] = [];
    for (let index = 0; index < 13; index += 1) offered.push((await offer(shelter)).code);

    const first = await anybody().get('/public/animals').expect(200);
    const listed = await offeredBy(shelter);

    expect(dataOf<AdoptionCard[]>(first)).toHaveLength(12);
    expect(listed.map(({ code }) => code)).toEqual(offered.reverse());
  });

  it('should refuse a cursor it did not give and what it does not know', async () => {
    for (const query of ['cursor=nonsense', 'species=BIRD', 'page=2', 'limit=1000']) {
      const refused = await anybody().get(`/public/animals?${query}`).expect(400);
      expect(errorOf(refused).code, query).toBe('VALIDATION_ERROR');
    }
    for (const forged of [
      ['2026-01-01', "' OR true"],
      ['-271821-04-20T00:00:00.000Z', randomUUID()],
    ]) {
      const cursor = Buffer.from(JSON.stringify(forged)).toString('base64url');
      await anybody().get(`/public/animals?cursor=${cursor}`).expect(400);
    }
  });

  it('should leave out everything of a shelter that is frozen or revoked', async () => {
    const frozen = await refuge('Refugio que se congela');
    const revoked = await refuge('Refugio que pierde la verificación');
    for (const each of [frozen, revoked]) {
      await offer(each, {}, true);
      await each.member
        .patch(`/shelters/${each.shelterId}`)
        .send({ needs: [{ title: 'Mantas', detail: 'Todas las que sobren.' }] })
        .expect(200);
      expect(await offeredBy(each)).toHaveLength(1);
    }

    await reauthenticate(world, frozen.member);
    const members = dataOf<{ id: string }[]>(
      await frozen.member.get(`/shelters/${frozen.shelterId}/members`).expect(200),
    );
    await frozen.member
      .delete(`/shelters/${frozen.shelterId}/members/${members[0]!.id}`)
      .send({ confirmFreeze: true })
      .expect(204);
    await admin
      .post(`/admin/verification-requests/${revoked.requestId}/revoke`)
      .send({ reason: 'Sells animals' })
      .expect(200);

    const pins = dataOf<ShelterPin[]>(await anybody().get('/public/shelters/pins').expect(200));
    for (const each of [frozen, revoked]) {
      expect(await offeredBy(each)).toEqual([]);
      expect(await cardOf(each)).toBeUndefined();
      expect(pins.map(({ id }) => id)).not.toContain(each.shelterId);
      await anybody().get(`/public/shelters/${each.shelterId}`).expect(404);
    }
    await revoked.member.patch(`/shelters/${revoked.shelterId}`).send({ needs: [] }).expect(403);
  });

  it('should carry nothing but what a card shows', async () => {
    const [card] = await adoptions();

    expect(Object.keys(card!).sort()).toEqual(
      [
        'approxAgeMonths',
        'breedKey',
        'code',
        'colors',
        'name',
        'photo',
        'sex',
        'shelter',
        'size',
        'species',
        'status',
      ].sort(),
    );
    expect(Object.keys(card!.shelter).sort()).toEqual(['id', 'name']);
  });
});
