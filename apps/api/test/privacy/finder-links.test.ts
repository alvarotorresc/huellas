// The link with which whoever saw an animal answers without an account stops
// working some time after the report it is about ended.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf } from '../journeys/world.js';
import type { World } from '../journeys/world.js';
import {
  accept,
  anEmail,
  close,
  linkToken,
  matchOf,
  publish,
  sighting,
  undo,
} from './journey-kit.js';

const DAY_MS = 24 * 60 * 60 * 1000;

let world: World;
let place = 0;
const corner = () => {
  place += 1;
  return { lat: 37.6 + place * 0.4, lng: -5.2 };
};

beforeAll(async () => {
  world = await createWorld('finder_links');
}, 120_000);
afterAll(() => world.close());

const later = () => new Date(Date.now() + 3_600_000);

describe('the link of a finder', () => {
  async function confirmed({ closing = true } = {}) {
    const here = corner();
    const finder = await sighting(world, { email: anEmail() }, { place: here });
    const owner = await world.person('old-owner').signUp();
    const report = await publish(owner, { place: here });
    await world.deliver(later());
    await accept(owner, report.id, finder.id);
    const token = linkToken(await world.deliver(later()))!;
    if (closing) {
      await close(owner, report.id, {
        reason: 'FOUND',
        resolvingMatchId: await matchOf(owner, report.id, finder.id),
      }).expect(200);
    }
    return { report, token };
  }

  const closedAgo = (reportId: string, days: number) => {
    const then = new Date(Date.now() - days * DAY_MS);
    return world.prisma.lostReport.update({
      where: { id: reportId },
      data: { closedAt: then, publishedAt: then, lostAt: then },
    });
  };

  it('should still open while the closing is recent', async () => {
    const { report, token } = await confirmed();
    await closedAgo(report.id, 89);

    const view = await world.person('reader').post('/contact-requests/view').send({ token });

    expect(dataOf<{ canUndo: boolean }>(view).canUndo).toBe(true);
  }, 120_000);

  it('should stop opening long after the report was over', async () => {
    const { report, token } = await confirmed();
    await closedAgo(report.id, 91);
    const reader = world.person('late-reader');

    await reader.post('/contact-requests/view').send({ token }).expect(400);
    await undo(reader, token).expect(400);

    expect(await world.prisma.complaint.count({ where: { lostReportId: report.id } })).toBe(0);
  }, 120_000);

  it('should stop opening long after the report was taken down', async () => {
    const { report, token } = await confirmed({ closing: false });
    // As the administration leaves a report it withdrew while it was open.
    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date(Date.now() - 91 * DAY_MS) },
    });

    await world.person('much-later').post('/contact-requests/view').send({ token }).expect(400);
  }, 120_000);
});
