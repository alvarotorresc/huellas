// The real place of a loss or of a sighting belongs to whoever gave it. Everything
// the API says to anybody else comes from the published point, so two places of the
// same cell cannot be told apart by any answer. The same story is told twice, with
// every real place at one end of its cell the first time and at the other end the
// second, and then moved within it: nobody else may notice.
import { randomUUID } from 'node:crypto';
import { distanceMeters, publicPoint } from '@huellas/shared';
import type { CreatedSighting, LatLng, OwnerLostReport, OwnerMatch } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, createWorld, north, Visitor } from '../../src/sightings/testing/world.js';
import type { World } from '../../src/sightings/testing/world.js';
import { AnswerLog, data, publishReport } from './kit.js';

/** How far from the middle of its cell each real place is put. */
const OFFSET_METERS = 420;

/** The middle of a cell of the countryside, and of others at telling distances. */
const HOME = publicPoint({ lat: 38.75, lng: -4.9 });
const cellAt = (meters: number) => publicPoint(north(meters, HOME));
const CELLS = {
  home: HOME,
  /** About the 2 km within which a sighting with nothing to compare counts. */
  nearby: cellAt(1_700),
  /** About the edge of a band of distance. */
  across: cellAt(3_000),
  /** About the farthest a sighting is looked for. */
  far: cellAt(25_700),
};
type Cell = keyof typeof CELLS;

/** Real places of a cell, towards its northern or its southern corner. */
type End = 'north' | 'south';
const inCell = (cell: Cell, end: End, meters = OFFSET_METERS): LatLng =>
  north(end === 'north' ? meters : -meters, CELLS[cell]);

const DOG = { colors: ['BROWN', 'WHITE'], size: 'MEDIUM' };
const START = Date.now();
const hoursBefore = (hours: number) => new Date(START - hours * 60 * 60 * 1000).toISOString();

interface Told {
  id: string;
  visitor: Visitor;
}

/**
 * Owners in one end of their cells and finders in the other, so that the distances
 * between them are as different as they can be between the two tellings.
 */
async function tell(world: World, ownersAt: End) {
  const findersAt: End = ownersAt === 'north' ? 'south' : 'north';
  const log = new AnswerLog();
  const person = async () => new Visitor(world, await createUser(world));

  const owner = await person();
  const report = await publishReport(owner, inCell('home', ownersAt), {
    ...DOG,
    lostAt: hoursBefore(30),
  });
  const otherOwner = await person();
  const other = await publishReport(otherOwner, inCell('nearby', ownersAt), {
    ...DOG,
    name: 'Nala',
    lostAt: hoursBefore(30),
  });

  const send = async (finder: Visitor, cell: Cell, extra: object): Promise<Told> => {
    const response = await finder.publish(
      {
        species: 'DOG',
        inCustody: false,
        location: { ...inCell(cell, findersAt), source: 'DEVICE' },
        occurredAt: hoursBefore(2),
        ...extra,
      },
      { key: randomUUID() },
    );
    log.add(`publish from ${cell}`, response, { ownPlace: true });
    return { id: (response.body as { data: CreatedSighting }).data.sighting.id, visitor: finder };
  };

  const fromPage = await send(new Visitor(world), 'home', {
    ...DOG,
    fromReportCode: report.code!,
    contact: { phone: '+34611000001', email: 'finder@example.test' },
  });
  const signedIn = await send(await person(), 'nearby', DOG);
  const mute = await send(await person(), 'nearby', {});
  const band = await send(await person(), 'across', DOG);
  const edge = await send(new Visitor(world), 'far', {
    colors: ['BLACK'],
    fromReportCode: report.code!,
  });
  const edgeAlike = await send(await person(), 'far', DOG);
  const finders = [fromPage, signedIn, mute, band, edge, edgeAlike];
  // Answered only to whoever has a session, which is what an account is for.
  for (const finder of [signedIn, band, edgeAlike]) {
    log.add(
      'link',
      await finder.visitor
        .send('post', `/sightings/${finder.id}/links`)
        .send({ reportCodes: [report.code!] }),
      { ownPlace: true },
    );
  }

  // A draft anybody can make and move, with the traits copied from a public page.
  const stranger = await person();
  const { id: draftId } = data<OwnerLostReport>(
    await stranger
      .send('post', '/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'DOG' } }),
  );

  const look = async () => {
    const visitor = new Visitor(world);
    const from = north(1_000, CELLS.home);
    const bbox = [HOME.lng - 0.05, HOME.lat - 0.05, HOME.lng + 0.05, HOME.lat + 0.3].join(',');
    for (const path of [
      `/public/explore?lat=${from.lat}&lng=${from.lng}&radiusKm=50`,
      `/public/map?bbox=${bbox}`,
      `/public/lost-reports/${report.code}`,
      `/public/codes/${report.code}`,
      ...finders.map(({ id }) => `/public/sightings/${id}`),
    ]) {
      log.add('public', await visitor.send('get', path));
    }
    log.add('owner list', await owner.send('get', `/lost-reports/${report.id}/matches`));
    log.add('other list', await otherOwner.send('get', `/lost-reports/${other.id}/matches`));
    await stranger
      .send('patch', `/lost-reports/${draftId}`)
      .send({
        ...DOG,
        lostAt: hoursBefore(30),
        location: { ...north(500, CELLS.home), source: 'DEVICE' },
      })
      .expect(200);
    log.add('draft list', await stranger.send('get', `/lost-reports/${draftId}/matches`));
  };

  const accept = async () => {
    const matches = data<OwnerMatch[]>(
      await owner.send('get', `/lost-reports/${report.id}/matches`),
    );
    const match = matches.find((found) => found.sighting.id === fromPage.id)!;
    log.add(
      'accept',
      await owner.send('post', `/matches/${match.id}/decision`).send({ status: 'ACCEPTED' }),
    );
    log.add('match', await owner.send('get', `/matches/${match.id}`));
  };

  /** Everybody moves within their cell, the way somebody searching would. */
  const move = async () => {
    await owner
      .send('patch', `/lost-reports/${report.id}`)
      .send({ location: { ...inCell('home', findersAt, 200), source: 'DEVICE' } })
      .expect(200);
    for (const finder of [signedIn, mute, band, edgeAlike]) {
      const cell: Cell = finder === band ? 'across' : finder === edgeAlike ? 'far' : 'nearby';
      await finder.visitor
        .send('patch', `/sightings/${finder.id}`)
        .send({ location: { ...inCell(cell, ownersAt, 200), source: 'DEVICE' } })
        .expect(200);
    }
  };

  await look();
  const before = log.take();
  await move();
  await look();
  const moved = log.take();
  await accept();
  const accepted = log.take();

  return { before, moved, accepted };
}

describe('what anybody else reads', () => {
  const worlds: World[] = [];
  let first: Awaited<ReturnType<typeof tell>>;
  let second: Awaited<ReturnType<typeof tell>>;

  beforeAll(async () => {
    worlds.push(await createWorld('hidden_first'), await createWorld('hidden_second'));
    first = await tell(worlds[0]!, 'north');
    second = await tell(worlds[1]!, 'south');
  }, 180_000);

  afterAll(async () => {
    for (const world of worlds) await world.close();
  });

  it('should be told from places of the same cells, far apart from each other', () => {
    for (const cell of Object.keys(CELLS) as Cell[]) {
      for (const end of ['north', 'south'] as const) {
        expect(publicPoint(inCell(cell, end))).toEqual(CELLS[cell]);
      }
      expect(distanceMeters(inCell(cell, 'north'), inCell(cell, 'south'))).toBeGreaterThan(800);
    }
    // The story reaches the suggestions, the public pages and the acceptance.
    expect(first.before.join()).toContain('"bornLinked":true');
    expect(first.before.join()).toContain('"explanation"');
    expect(first.accepted.join()).toContain('"contact"');
  });

  it('should not depend on where in its cell each real place is', () => {
    expect(second.before).toEqual(first.before);
    expect(second.accepted).toEqual(first.accepted);
  });

  it('should not change when a real place moves within its cell', () => {
    // The publications and links are only told once.
    const read = (answers: string[]) =>
      answers.filter((answer) => !answer.startsWith('publish') && !answer.startsWith('link'));

    expect(read(first.moved)).toEqual(read(first.before));
    expect(read(second.moved)).toEqual(read(second.before));
  });
});
