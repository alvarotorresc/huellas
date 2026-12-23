// What "it is mine" may do to a sighting depends on whether its author can find out
// and take it back. Somebody who left no email and has no account cannot, so the
// sighting stays as it was for everybody else.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld } from '../journeys/world.js';
import type { World } from '../journeys/world.js';
import {
  accept,
  anEmail,
  close,
  decide,
  linkToken,
  matches,
  matchOf,
  nextPhone,
  publish,
  sighting,
  undo,
} from './journey-kit.js';
import type { Seen } from './journey-kit.js';

let world: World;
let place = 0;
/** Each test in its own corner, far from the others, so that lists do not mix. */
const corner = () => {
  place += 1;
  return { lat: 37.6 + place * 0.4, lng: -5.2 };
};

beforeAll(async () => {
  world = await createWorld('unreachable');
}, 120_000);
afterAll(() => world.close());

const stored = (seen: Seen) => world.prisma.sighting.findUniqueOrThrow({ where: { id: seen.id } });
const seenBy = async (name: string, here: { lat: number; lng: number }) => {
  const owner = await world.person(name).signUp();
  const report = await publish(owner, { place: here });
  return { owner, report, ids: (await matches(owner, report.id)).map((m) => m.sighting.id) };
};

describe('a sighting with nobody to tell', () => {
  it.each([
    ['only a phone', () => ({ phone: nextPhone() })],
    ['no contact at all', () => null],
  ])('should stay as it was and in front of everybody with %s', async (label, contact) => {
    const here = corner();
    const seen = await sighting(world, contact(), { place: here });
    const liar = await world.person(`liar-${label.replaceAll(' ', '-')}`).signUp();
    const fake = await publish(liar, { place: here });

    const taken = await accept(liar, fake.id, seen.id);

    expect(taken.match?.status).toBe('ACCEPTED');
    expect(await stored(seen)).toMatchObject({ status: 'ACTIVE', animalId: null });
    const real = await seenBy(`real-${label.replaceAll(' ', '-')}`, here);
    expect(real.ids).toContain(seen.id);
    // The real owner decides about it like about any other.
    expect((await accept(real.owner, real.report.id, seen.id)).match?.status).toBe('ACCEPTED');
  });

  it('should still hand the phone of whoever left only that to the owner', async () => {
    const here = corner();
    const phone = nextPhone();
    const seen = await sighting(world, { phone }, { place: here });
    const owner = await world.person('phone-reader').signUp();
    const report = await publish(owner, { place: here });

    expect((await accept(owner, report.id, seen.id)).contact).toMatchObject({ phone });
    await decide(owner, await matchOf(owner, report.id, seen.id), 'REJECTED').expect(200);
    expect(await stored(seen)).toMatchObject({ status: 'ACTIVE' });
  });

  it('should be out of reach of a report that says it found the animal through it', async () => {
    const here = corner();
    const seen = await sighting(world, { phone: nextPhone() }, { place: here });
    const liar = await world.person('finder-of-nothing').signUp();
    const fake = await publish(liar, { place: here });
    await accept(liar, fake.id, seen.id);

    await close(liar, fake.id, {
      reason: 'FOUND',
      resolvingMatchId: await matchOf(liar, fake.id, seen.id),
    }).expect(200);

    expect(await stored(seen)).toMatchObject({ status: 'ACTIVE', closeCause: null });
    expect((await seenBy('after-the-fake-found', here)).ids).toContain(seen.id);
  });
});

describe('a sighting whose author can be told', () => {
  it('should be theirs alone, and the confirmation reach an account without contact email', async () => {
    const here = corner();
    const author = await world.person('author').signUp();
    const seen = await sighting(world, { phone: nextPhone() }, { place: here, account: author });
    const liar = await world.person('claimer').signUp();
    const fake = await publish(liar, { place: here });
    await world.deliver();

    await accept(liar, fake.id, seen.id);
    const mails = (await world.deliver(new Date(Date.now() + 3_600_000))).filter(
      (mail) => mail.to === 'author',
    );

    expect(await stored(seen)).toMatchObject({ status: 'CONFIRMED' });
    const token = linkToken(mails);
    expect(token).toBeDefined();
    await undo(world.person('the-author-again'), token!).expect(200);
    expect(await stored(seen)).toMatchObject({ status: 'ACTIVE' });
  });

  it('should reach an account that left no contact at all', async () => {
    const here = corner();
    const author = await world.person('quiet-author').signUp();
    const seen = await sighting(world, null, { place: here, account: author });
    const owner = await world.person('claimer-of-the-quiet').signUp();
    const report = await publish(owner, { place: here });
    await world.deliver();

    await accept(owner, report.id, seen.id);

    const mails = await world.deliver(new Date(Date.now() + 3_600_000));
    expect(linkToken(mails.filter((mail) => mail.to === 'quiet-author'))).toBeDefined();
  });

  it('should count against the day when accepted, with or without contact to read', async () => {
    const here = corner();
    const statuses = [];
    const seen: Seen[] = [];
    for (let index = 0; index < 7; index += 1) {
      const account = await world.person(`silent-${index}`).signUp();
      seen.push(await sighting(world, null, { place: here, account }));
    }
    const liar = await world.person('collector').signUp();
    const fake = await publish(liar, { place: here });
    for (const one of seen) statuses.push((await accept(liar, fake.id, one.id)).status);

    expect(statuses.filter((status) => status === 200)).toHaveLength(5);
    expect(statuses.at(-1)).toBe(429);
    const { id } = await world.prisma.user.findUniqueOrThrow({ where: { email: liar.email } });
    expect(await world.prisma.complaint.count({ where: { accountUserId: id } })).toBe(1);
  });

  it('should not count what only the owner sees against the day', async () => {
    const here = corner();
    const seen: Seen[] = [];
    for (let index = 0; index < 7; index += 1) {
      seen.push(await sighting(world, null, { place: here }));
    }
    const owner = await world.person('tidy-owner').signUp();
    const report = await publish(owner, { place: here });

    for (const one of seen) expect((await accept(owner, report.id, one.id)).status).toBe(200);
  });

  it('should archive it when found through it, and let its author reopen it', async () => {
    const here = corner();
    const seen = await sighting(world, { email: anEmail() }, { place: here });
    const liar = await world.person('closer').signUp();
    const fake = await publish(liar, { place: here });
    await world.deliver();
    await accept(liar, fake.id, seen.id);
    const token = linkToken(await world.deliver(new Date(Date.now() + 3_600_000)))!;

    await close(liar, fake.id, {
      reason: 'FOUND',
      resolvingMatchId: await matchOf(liar, fake.id, seen.id),
    }).expect(200);
    expect(await stored(seen)).toMatchObject({ status: 'ARCHIVED', closedAt: null });

    await undo(world.person('the-finder'), token).expect(200);

    expect(await stored(seen)).toMatchObject({ status: 'ACTIVE', archivedAt: null });
    expect((await seenBy('after-reopening', here)).ids).toContain(seen.id);
  });
});
