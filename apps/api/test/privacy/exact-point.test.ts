// The exact point of where an animal was lost is what searching starts from. Once a
// report cannot be opened again, nothing needs it.
import type { OwnerLostReport } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { days, round, setClock } from '../clocks/kit.js';
import { createWorld, dataOf, errorOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { publish } from './journey-kit.js';

let world: World;

beforeAll(async () => {
  setClock('2027-01-10T10:00:00+01:00');
  world = await createWorld('exact_point');
});
afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

const row = (id: string) => world.prisma.lostReport.findUniqueOrThrow({ where: { id } });
const read = async (owner: Person, id: string) =>
  dataOf<OwnerLostReport>(await owner.get(`/lost-reports/${id}`).expect(200));

async function published(who: string) {
  const owner = await world.person(who).signUp();
  const report = await publish(owner, { name: who });
  expect((await row(report.id)).exactLat).not.toBeNull();
  return { owner, report };
}

/** A report nobody has said anything about for three months. */
async function archived(who: string) {
  const made = await published(who);
  days(91);
  await round(world);
  expect((await row(made.report.id)).status).toBe('ARCHIVED');
  return made;
}

describe('the exact point of a report', () => {
  it.each(['FOUND', 'OTHER'])('goes as it closes as %s, and the zone stays', async (reason) => {
    const { owner, report } = await published(`closer-${reason.toLowerCase()}`);
    const before = await row(report.id);

    await owner.post(`/lost-reports/${report.id}/close`).send({ reason }).expect(200);

    expect(await row(report.id)).toMatchObject({
      status: 'CLOSED',
      exactLat: null,
      exactLng: null,
      locationSource: null,
      publicLat: before.publicLat,
      publicLng: before.publicLng,
    });
    const [{ exact }] = await world.prisma.$queryRaw<[{ exact: boolean }]>`
      SELECT exact_geo IS NOT NULL AS exact FROM lost_reports WHERE id = ${report.id}::uuid`;
    expect(exact).toBe(false);
    const shown = await read(owner, report.id);
    expect([shown.exactLocation, shown.location === null]).toEqual([null, false]);
  });

  it('stays while an archived report can be brought back, to search again', async () => {
    const { owner, report } = await archived('waiting');
    days(300);
    await round(world);
    // Sessions do not last that long.
    await owner.signUp();

    await owner.post(`/lost-reports/${report.id}/reopen`).expect(200);

    expect(await row(report.id)).toMatchObject({ status: 'OPEN' });
    expect((await row(report.id)).exactLat).not.toBeNull();
  });

  it('goes a year after archiving, when it cannot be brought back any more', async () => {
    const { owner, report } = await archived('late');
    days(367);
    await round(world);
    await owner.signUp();

    expect(await row(report.id)).toMatchObject({ status: 'ARCHIVED', exactLat: null });
    const refused = await owner.post(`/lost-reports/${report.id}/reopen`);
    expect([refused.status, errorOf(refused).code]).toEqual([409, 'REPORT_CANNOT_REOPEN']);
  });

  it('goes once the animal of an archived report came home', async () => {
    const { owner, report } = await archived('home');
    const { animalId } = await row(report.id);

    await owner.post(`/animals/${animalId}/came-back`).expect(200);

    expect(await row(report.id)).toMatchObject({ exactLat: null, exactLng: null });
    const refused = await owner.post(`/lost-reports/${report.id}/reopen`);
    expect([refused.status, errorOf(refused).code]).toEqual([409, 'REPORT_CANNOT_REOPEN']);
  });
});
