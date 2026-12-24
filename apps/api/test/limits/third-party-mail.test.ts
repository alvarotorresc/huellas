// What other people can make the service write to one address: there is a day's
// worth of it, and filling it keeps nobody else from being heard.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAPTCHA_CONFIG } from '../../src/captcha/captcha.service.js';
import { QUOTAS } from '../../src/rate-limit/index.js';
import { createWorld, dataOf } from '../journeys/world.js';
import type { Mail, Person, World } from '../journeys/world.js';
import { ALL_DOG, found, lose } from '../shelters/kit.js';

let world: World;

beforeAll(async () => {
  const cheap = { minCounter: 1, maxCounter: 20, ttlSeconds: 600 };
  world = await createWorld('limits_third_party_mail', [[CAPTCHA_CONFIG, cheap]]);
});
afterAll(() => world.close());

const CHIP = '941000012345678';
const person = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`);
const soon = () => new Date(Date.now() + 5 * 60_000);
const deliver = () => world.deliver(soon());

/** Sightings somebody published without an account, leaving the address they liked. */
async function seenBy(address: string, howMany: number): Promise<string[]> {
  const ids: string[] = [];
  for (let n = 0; n < howMany; n += 1) {
    const published = await person('passer').report(
      found({ inCustody: false, contact: { email: address }, chipNumber: CHIP }),
    );
    expect(published.status, JSON.stringify(published.body)).toBe(201);
    ids.push(dataOf<{ sighting: { id: string } }>(published).sighting.id);
  }
  return ids;
}

/** An owner of their own, who says those sightings are their animal. */
async function owner(): Promise<{ account: Person; reportId: string }> {
  const account = await person('owner').signUp();
  const report = await lose(account, { ...ALL_DOG, name: 'Toby', chipNumber: CHIP });
  return { account, reportId: report.id };
}

async function link(by: { account: Person; reportId: string }, sightingId: string) {
  const linked = await by.account
    .post(`/lost-reports/${by.reportId}/matches`)
    .send({ sightingId, acknowledgeMismatch: true });
  const matchId = (linked.body as { data?: { id?: string; matchId?: string } }).data;
  expect(matchId, JSON.stringify(linked.body)).toBeTruthy();
  return (matchId!.matchId ?? matchId!.id)!;
}

const decide = (by: { account: Person }, matchId: string, status: string) =>
  by.account.post(`/matches/${matchId}/decision`).send({ status }).expect(200);

const to = (mails: Mail[], address: string) => mails.filter((mail) => mail.to === address);

const CONFIRMED = 'SIGHTING_CONFIRMED';
const REVERTED = 'SIGHTING_CONFIRMATION_REVERTED';
const aboutThem = (mails: Mail[], address: string) =>
  to(mails, address).filter((mail) => mail.key === CONFIRMED || mail.key === REVERTED);

describe('saying «it is mine» and taking it back', () => {
  it('writes about one sighting twice each way in a day, and no more', async () => {
    const victim = `${randomUUID()}@elsewhere.example`;
    const by = await owner();
    const [sightingId] = await seenBy(victim, 1);
    await deliver();
    const matchId = await link(by, sightingId!);

    const mails: Mail[] = [];
    for (let round = 0; round < 3; round += 1) {
      await by.account.post(`/matches/${matchId}/decision`).send({ status: 'ACCEPTED' });
      mails.push(...(await deliver()));
      await decide(by, matchId, 'UNSURE');
      mails.push(...(await deliver()));
    }

    expect(to(mails, victim).map((mail) => mail.key)).toEqual([
      CONFIRMED,
      REVERTED,
      CONFIRMED,
      REVERTED,
    ]);
  });
});

describe('an address somebody else types', () => {
  it('gets only so much in a day from one account, and hears everybody else', async () => {
    const victim = `${randomUUID()}@elsewhere.example`;
    const attacker = await owner();
    const sightings = await seenBy(victim, 5);
    const mails: Mail[] = [...(await deliver())];
    const matches: string[] = [];
    // Everything confirmed first and taken back afterwards, which writes the most.
    for (const sightingId of sightings.slice(0, 4)) {
      const matchId = await link(attacker, sightingId);
      await decide(attacker, matchId, 'ACCEPTED');
      matches.push(matchId);
      mails.push(...(await deliver()));
    }
    for (const matchId of matches) {
      for (const status of ['UNSURE', 'ACCEPTED', 'UNSURE', 'ACCEPTED']) {
        await attacker.account.post(`/matches/${matchId}/decision`).send({ status });
        mails.push(...(await deliver()));
      }
    }
    // Two sightings, each said, taken back, said again and taken back.
    expect(aboutThem(mails, victim)).toHaveLength(
      QUOTAS.confirmedSightingsPerAccountAndAddress * 4,
    );
    expect(to(mails, victim).length).toBeLessThanOrEqual(5 + 8);

    // The address is full. Somebody else who has lost that dog is still answered,
    // with the first thing they say.
    const family = await owner();
    const matchId = await link(family, sightings[4]!);
    await decide(family, matchId, 'ACCEPTED');
    expect(to(await deliver(), victim).map((mail) => mail.key)).toEqual([CONFIRMED]);
  });

  it('never leaves «confirmed» as the last word about what was taken back', async () => {
    const victim = `${randomUUID()}@elsewhere.example`;
    const by = await owner();
    const [first, second] = await seenBy(victim, 2);
    await deliver();
    const matchId = await link(by, first!);
    await decide(by, matchId, 'ACCEPTED');
    expect(aboutThem(await deliver(), victim)).toHaveLength(1);
    // Others fill the address before the owner changes their mind.
    await seenBy(victim, QUOTAS.mailsPerAddressPerDay);
    await deliver();
    await link(by, second!);

    await decide(by, matchId, 'UNSURE');

    expect(to(await deliver(), victim).map((mail) => mail.key)).toEqual([REVERTED]);
  });

  it('sends the next day what did not fit, and no more than a day holds', async () => {
    const waiting = await world.prisma.notification.count({
      where: { status: 'PENDING', channel: 'EMAIL', recipientSightingId: { not: null } },
    });
    expect(waiting).toBeGreaterThan(0);

    const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);
    const late = (await world.deliver(tomorrow)).filter((mail) => mail.to.includes('elsewhere'));

    expect(late.length).toBeGreaterThan(0);
    expect(late.length).toBeLessThanOrEqual(QUOTAS.mailsPerAddressPerDay);
  });

  it('forgets which address it was a few days later', async () => {
    const kept = () => world.prisma.notification.count({ where: { toDigest: { not: null } } });
    expect(await kept()).toBeGreaterThan(0);

    await world.runClocks(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000));

    expect(await kept()).toBe(0);
  });
});
