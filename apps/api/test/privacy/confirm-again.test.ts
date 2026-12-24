// The last thing whoever saw the animal was told is always true, and an owner who
// keeps changing their mind waits for the next day before writing to them again.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createWorld, errorOf } from '../journeys/world.js';
import type { Mail, World } from '../journeys/world.js';
import * as kit from './journey-kit.js';

const soon = () => new Date(Date.now() + 60_000);
let world: World;
beforeAll(async () => {
  world = await createWorld('confirm_again');
});
afterAll(async () => {
  await world.close();
});
afterEach(() => vi.useRealTimers());

async function matched() {
  const owner = await world.person('owner').signUp();
  const report = await kit.publish(owner);
  const email = kit.anEmail();
  const seen = await kit.sighting(world, { email });
  const match = await kit.matchOf(owner, report.id, seen.id);
  await world.deliver(soon());
  const said = (mails: Mail[]) => mails.filter((mail) => mail.to === email).map((mail) => mail.key);
  return {
    owner,
    sightingId: seen.id,
    match,
    told: async () => said(await world.deliver(soon())),
    decide: (status: string) => kit.decide(owner, match, status),
  };
}

const status = async (id: string) =>
  (await world.prisma.sighting.findUniqueOrThrow({ where: { id } })).status;

describe('saying «it is mine» again on the same day', () => {
  it('tells every change, once honestly, and then waits until tomorrow', async () => {
    const story = await matched();

    await story.decide('ACCEPTED').expect(200);
    expect(await story.told()).toEqual(['SIGHTING_CONFIRMED']);
    await story.decide('UNSURE').expect(200);
    expect(await story.told()).toEqual(['SIGHTING_CONFIRMATION_REVERTED']);
    await story.decide('ACCEPTED').expect(200);
    expect(await story.told()).toEqual(['SIGHTING_CONFIRMED']);
    expect(await status(story.sightingId)).toBe('CONFIRMED');
    await story.decide('UNSURE').expect(200);
    expect(await story.told()).toEqual(['SIGHTING_CONFIRMATION_REVERTED']);

    const refused = await story.decide('ACCEPTED').expect(429);
    expect(errorOf(refused).code).toBe('ACCEPT_AGAIN_TOMORROW');
    expect(await story.told()).toEqual([]);
    expect(await status(story.sightingId)).toBe('ACTIVE');

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60 * 1000 });
    await story.decide('ACCEPTED').expect(200);
    expect(await story.told()).toEqual(['SIGHTING_CONFIRMED']);
  });

  it('tells what could not leave at once in the order it happened', async () => {
    const story = await matched();
    await story.decide('ACCEPTED').expect(200);
    await story.decide('UNSURE').expect(200);

    expect(await story.told()).toEqual(['SIGHTING_CONFIRMED', 'SIGHTING_CONFIRMATION_REVERTED']);

    await story.decide('ACCEPTED').expect(200);
    expect(await story.told()).toEqual(['SIGHTING_CONFIRMED']);
  });

  it('never sends a held one after a newer one has left', async () => {
    const story = await matched();
    await story.decide('ACCEPTED').expect(200);
    await world.prisma.notification.updateMany({
      where: { key: 'SIGHTING_CONFIRMED', entityId: story.sightingId },
      data: { notBefore: new Date(Date.now() + 2 * 60 * 60 * 1000) },
    });
    await story.decide('UNSURE').expect(200);

    expect(await story.told()).toEqual(['SIGHTING_CONFIRMATION_REVERTED']);
    const later = await world.deliver(new Date(Date.now() + 3 * 60 * 60 * 1000));
    expect(later.map((mail) => mail.key)).not.toContain('SIGHTING_CONFIRMED');
  });
});
