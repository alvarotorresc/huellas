// The question put to whoever saw an animal reaches them once from each account
// about each sighting, whatever report it asks from.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld } from '../journeys/world.js';
import type { World } from '../journeys/world.js';
import {
  accept,
  anEmail,
  answer,
  close,
  linkToken,
  publish,
  sighting,
  undo,
} from './journey-kit.js';

let world: World;
let place = 0;
const corner = () => {
  place += 1;
  return { lat: 37.6 + place * 0.4, lng: -5.2 };
};

beforeAll(async () => {
  world = await createWorld('one_question');
}, 120_000);
afterAll(() => world.close());

const later = () => new Date(Date.now() + 3_600_000);
const questions = async () =>
  (await world.deliver(later())).filter((mail) => mail.key === 'CONTACT_PERMISSION_REQUESTED');

/** An account that already read its contact of the month, and asks for a second. */
async function asker(name: string) {
  const here = corner();
  const finder = await sighting(world, { email: anEmail() }, { place: here });
  const other = await sighting(world, { email: anEmail() }, { place: here });
  const owner = await world.person(name).signUp();
  const report = await publish(owner, { place: here });
  await accept(owner, report.id, other.id);
  await world.deliver(later());
  return { here, finder, owner, report };
}

describe('the question to whoever saw the animal', () => {
  it('should not reach them again from the same account after a no', async () => {
    const { here, finder, owner, report } = await asker('insistent');
    await accept(owner, report.id, finder.id);
    const [first] = await questions();
    await answer(world.person('asked'), linkToken([first!])!, false).expect(200);
    await close(owner, report.id, { reason: 'OTHER' }).expect(200);

    let again = 0;
    for (const name of ['Por favor es urgente', 'Mi hijo no deja de llorar']) {
      const next = await publish(owner, { place: here, name });
      const decided = await accept(owner, next.id, finder.id);
      expect(decided.contact).toBeUndefined();
      expect(decided.match?.contactRequest).toMatchObject({ state: 'DECLINED' });
      again += (await questions()).length;
      await close(owner, next.id, { reason: 'OTHER' }).expect(200);
    }
    expect(again).toBe(0);
  }, 120_000);

  it('should be put once, also to whoever never answered', async () => {
    const { here, finder, owner, report } = await asker('patient');
    await accept(owner, report.id, finder.id);
    expect(await questions()).toHaveLength(1);
    await close(owner, report.id, { reason: 'OTHER' }).expect(200);

    const next = await publish(owner, { place: here });
    const decided = await accept(owner, next.id, finder.id);

    expect(decided.match?.contactRequest).toMatchObject({ state: 'WAITING' });
    expect(await questions()).toEqual([]);
  }, 120_000);

  it('should never let an account take again what its author said was not theirs', async () => {
    const here = corner();
    const account = await world.person('author-without-contact').signUp();
    const finder = await sighting(world, null, { place: here, account });
    const liar = await world.person('second-try').signUp();
    const fake = await publish(liar, { place: here });
    await world.deliver(later());
    await accept(liar, fake.id, finder.id);
    const token = linkToken(await world.deliver(later()))!;
    await undo(world.person('author-again'), token).expect(200);
    await close(liar, fake.id, { reason: 'OTHER' }).expect(200);

    const next = await publish(liar, { place: here });
    const decided = await accept(liar, next.id, finder.id);

    expect(decided.match).toMatchObject({ contactRequest: { state: 'DECLINED' } });
    expect(decided.match?.status).not.toBe('ACCEPTED');
  }, 120_000);
});
