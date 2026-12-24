// What was taken down by mistake comes back with its time intact: the days it was
// off do not count towards archiving a report or expiring a sighting.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { days, round, setClock } from '../clocks/kit.js';
import { createWorld, summary } from '../journeys/world.js';
import type { World } from '../journeys/world.js';
import { publish } from '../privacy/journey-kit.js';
import { administrator } from '../shelters/kit.js';
import { publishSeen, resolve, restore } from './kit.js';

let world: World;

beforeAll(async () => {
  setClock('2027-01-10T10:00:00+01:00');
  world = await createWorld('restore_deadlines');
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

describe('putting back what was taken down', () => {
  it('should not archive or expire it the moment it is back', async () => {
    let admin = await administrator(world);
    const owner = await world.person('owner').signUp();
    const report = await publish(owner);
    const finder = world.person('finder');
    const { sighting } = await publishSeen(finder, { colors: ['BLACK'], size: 'LARGE' });
    const remove = (kind: string, id: string) => resolve(admin, kind, id, 'REMOVE').expect(204);
    await world.prisma.complaint.createMany({
      data: [
        { lostReportId: report.id, reason: 'SPAM' },
        { sightingId: sighting.id, reason: 'SPAM' },
      ],
    });
    await remove('REPORT', report.id);
    await remove('SIGHTING', sighting.id);
    await world.deliver();

    // The second factor of the administrator does not last that long.
    days(100);
    await world.prisma.user.updateMany({ where: { isAdmin: true }, data: { isAdmin: false } });
    await world.prisma.adminSecondFactor.deleteMany();
    admin = await administrator(world);
    await restore(admin, 'REPORT', report.id).expect(204);
    await restore(admin, 'SIGHTING', sighting.id).expect(204);
    await world.deliver();

    days(14);
    expect(summary(await round(world))).toEqual([]);
    const stored = await world.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(stored.status).toBe('OPEN');
    expect(
      await world.prisma.sighting.findUniqueOrThrow({ where: { id: sighting.id } }),
    ).toMatchObject({ status: 'ACTIVE' });

    days(16);
    expect(summary(await round(world))).toEqual(['REPORT_REMINDER → owner']);
  });
});
