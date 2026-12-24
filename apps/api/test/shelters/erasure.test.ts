// Deleting the account of whoever brought an animal takes what they wrote and
// photographed, from the sighting and from the profile the shelter made of it:
// checked in every table and every file.
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import type { PublicSighting } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter, NEARBY, reauthenticate, transferVersion } from './kit.js';

const COMMENT = 'Soy Marta, lo tengo en el tercero izquierda';
const MARKS_NOTE = 'una mancha que solo se ve desde mi sofa';
const CHIP = '941000055443322';
const PHONE = '+34699123987';
const HOUR_AND_MORE = 2 * 60 * 60 * 1000;

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('shelter_erasure');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

/** Every row of every table, as text. */
async function everything(): Promise<string> {
  const tables = await world.prisma.$queryRaw<{ name: string }[]>`
    SELECT tablename::text AS name FROM pg_tables WHERE schemaname = 'public'
    AND tablename NOT IN (
      -- The API cannot read the notes of erasures, which hold no values: see
      -- test/database/erasure-log.test.ts.
      '_prisma_migrations', 'spatial_ref_sys', 'country_areas', 'erasure_log')`;
  const rows: string[] = [];
  for (const { name } of tables) {
    const found = await world.prisma.$queryRawUnsafe<{ row: string }[]>(
      `SELECT row_to_json(t)::text AS row FROM "${name}" t`,
    );
    rows.push(...found.map(({ row }) => row));
  }
  return rows.join('\n');
}

async function photoFiles(): Promise<number> {
  const entries = await readdir(world.photoFolder, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).length;
}

describe('whoever brought an animal to a shelter and deletes their account', () => {
  it('leaves no photo, no words and no file behind', async () => {
    const member = await signed('refuge');
    const { shelterId } = await foundShelter(world, admin, member);
    const finder = await signed('finder');
    const published = await finder.report(
      {
        species: 'DOG',
        inCustody: true,
        currentLocation: 'HOME',
        location: { ...NEARBY, source: 'DEVICE' },
        areaLabel: 'La Cartuja',
        occurredAt: hoursAgo(2),
        colors: ['BROWN'],
        comment: COMMENT,
        marksNote: MARKS_NOTE,
        chipNumber: CHIP,
        contact: { email: finder.email, phone: PHONE },
      },
      await picture(),
    );
    const id = dataOf<{ sighting: { id: string } }>(published).sighting.id;
    const asked = await finder.post(`/sightings/${id}/transfers`).send({ shelterId });
    const transferId = dataOf<{ id: string }>(asked).id;
    const version = await transferVersion(member, shelterId, transferId);
    await member.post(`/transfers/${transferId}/accept`).send({ version }).expect(200);
    await world.deliver();
    expect(await photoFiles()).toBeGreaterThan(0);

    await reauthenticate(world, finder);
    await finder.delete('/me').send({}).expect(204);
    await world.deliver();
    await world.runClocks(new Date(Date.now() + HOUR_AND_MORE));

    const page = dataOf<PublicSighting>(
      await world.person('reader').get(`/public/sightings/${id}`).expect(200),
    );
    expect(page).toMatchObject({ comment: null, photo: null });
    const all = await everything();
    for (const gone of [finder.email, COMMENT, MARKS_NOTE, CHIP, PHONE]) {
      expect(all).not.toContain(gone);
    }
    expect(await photoFiles()).toBe(0);
  });
});
