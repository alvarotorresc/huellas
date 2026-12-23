// Who may read the contact of whoever saw an animal: the first one of an account in
// thirty days is shown at once, the rest only with the permission of whoever left it.
// And how little a made-up or a harvesting account gets out of it.
import { randomUUID } from 'node:crypto';
import type {
  CreatedSighting,
  FinderContact,
  LatLng,
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
} from '@huellas/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AccountService } from '../../src/account/account.service.js';
import { ContactLinks } from '../../src/matches/contact-links.js';
import { RevealRetentionClock } from '../../src/matches/reveal-retention.clock.js';
import {
  ago,
  createUser,
  createWorld,
  errorOf,
  somewhere,
  Visitor,
} from '../../src/sightings/testing/world.js';
import type { World } from '../../src/sightings/testing/world.js';
import { data, publishReport } from './kit.js';

const DAY_MS = 24 * 60 * 60 * 1000;

let world: World;

beforeAll(async () => {
  world = await createWorld('permission');
});
afterAll(async () => {
  await world.close();
});
afterEach(() => {
  vi.useRealTimers();
});

const later = (days: number) =>
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + days * DAY_MS });

const DOG = { colors: ['BROWN', 'WHITE'], size: 'MEDIUM' };
const person = async (userId?: string) => new Visitor(world, userId ?? (await createUser(world)));
const report = (owner: Visitor, at: LatLng, extra: object = {}) =>
  publishReport(owner, at, { ...DOG, lostAt: ago(24), ...extra });

let phones = 0;
const nextPhone = () => `+346220${String((phones += 1)).padStart(5, '0')}`;

interface Seen {
  id: string;
  phone: string;
}

/** A sighting from somebody without an account, with an address unless told not. */
async function seen(
  at: LatLng,
  { email = true, finder = new Visitor(world), extra = {} } = {},
): Promise<Seen> {
  const phone = nextPhone();
  const response = await finder.publish({
    species: 'DOG',
    inCustody: false,
    location: { ...at, source: 'DEVICE' },
    occurredAt: ago(1),
    contact: { phone, ...(email && { email: `${randomUUID()}@example.test` }) },
    ...DOG,
    ...extra,
  });
  expect(response.status).toBe(201);
  return { id: (response.body as { data: CreatedSighting }).data.sighting.id, phone };
}

const matchesOf = async (owner: Visitor, reportId: string) =>
  data<OwnerMatch[]>(await owner.send('get', `/lost-reports/${reportId}/matches`).expect(200));

const matchFor = async (owner: Visitor, mine: OwnerLostReport, sighting: Seen) =>
  (await matchesOf(owner, mine.id)).find((match) => match.sighting.id === sighting.id)!.id;

const decide = (owner: Visitor, matchId: string, status = 'ACCEPTED') =>
  owner.send('post', `/matches/${matchId}/decision`).send({ status });

const accept = async (owner: Visitor, matchId: string) =>
  data<MatchDecisionResult>(await decide(owner, matchId).expect(200));

/** What the link in the email of whoever saw the animal carries. */
const linkOf = (matchId: string) => world.app.get(ContactLinks).token(matchId);

const open = (path: 'view' | 'answer' | 'undo', body: object) =>
  new Visitor(world).send('post', `/contact-requests/${path}`).send(body);

const answer = (matchId: string, grant: boolean) =>
  open('answer', { token: linkOf(matchId), grant });

const sightingOf = (id: string) => world.prisma.sighting.findUniqueOrThrow({ where: { id } });
const revealsOf = (sighting: Seen) =>
  world.prisma.contactReveal.findMany({ where: { sightingId: sighting.id } });
const messages = async (sighting: Seen) =>
  (await world.prisma.notification.findMany({ where: { entityId: sighting.id } })).map(
    (row) => row.key,
  );

/** An owner who already read one contact, so that the next one has to be asked. */
async function ownerAfterOne() {
  const at = somewhere();
  const owner = await person();
  const mine = await report(owner, at);
  const first = await seen(at);
  await accept(owner, await matchFor(owner, mine, first));
  const second = await seen(at);
  return { at, owner, mine, second, matchId: await matchFor(owner, mine, second) };
}

describe('the second contact in thirty days', () => {
  it('should ask first, and leave the sighting free for others meanwhile', async () => {
    const { at, owner, second, matchId } = await ownerAfterOne();

    const asked = await accept(owner, matchId);

    expect(asked.contact).toBeUndefined();
    expect(asked.match).toMatchObject({
      status: 'PENDING',
      contactRequest: { state: 'WAITING' },
    });
    expect(await revealsOf(second)).toEqual([]);
    expect(await sightingOf(second.id)).toMatchObject({ status: 'ACTIVE' });
    expect(await messages(second)).toContain('CONTACT_PERMISSION_REQUESTED');
    await owner.send('get', `/matches/${matchId}/contact`).expect(409);
    // Asking again writes to nobody a second time.
    await accept(owner, matchId);
    expect(await messages(second)).toHaveLength(1 + 1);
    // Another owner is not kept waiting.
    const other = await person();
    const theirs = await report(other, at);
    const taken = await accept(other, await matchFor(other, theirs, second));
    expect(taken.contact).toMatchObject({ phone: second.phone });
  });

  it('should show the report and its photo to whoever is asked', async () => {
    const { owner, mine, matchId } = await ownerAfterOne();
    await accept(owner, matchId);

    const view = data<FinderContact>(await open('view', { token: linkOf(matchId) }).expect(200));

    expect(view).toMatchObject({ canAnswer: true, answer: null, canUndo: false });
    expect(view.report).toMatchObject({ code: mine.code, state: 'OPEN' });
    expect(JSON.stringify(view)).not.toContain('exact');
  });

  it('should show the contact and tell the owner once the answer is yes', async () => {
    const { owner, second, matchId } = await ownerAfterOne();
    await accept(owner, matchId);

    const said = data<FinderContact>(await answer(matchId, true).expect(200));

    expect(said).toMatchObject({ answer: true, canAnswer: false, canUndo: true });
    expect(await sightingOf(second.id)).toMatchObject({ status: 'CONFIRMED' });
    expect(await messages(second)).toContain('CONTACT_PERMISSION_GRANTED');
    const read = await owner.send('get', `/matches/${matchId}/contact`).expect(200);
    expect(data(read)).toMatchObject({ phone: second.phone });
    expect(await revealsOf(second)).toHaveLength(1);
    // The same answer twice changes nothing.
    await answer(matchId, true).expect(200);
    await answer(matchId, false).expect(409);
  });

  it('should reveal nothing after a no, nor ask again', async () => {
    const { owner, second, matchId } = await ownerAfterOne();
    await accept(owner, matchId);
    await answer(matchId, false).expect(200);

    const again = await accept(owner, matchId);

    expect(again.contact).toBeUndefined();
    expect(again.match.contactRequest).toEqual({ state: 'DECLINED', expiresAt: null });
    expect(await revealsOf(second)).toEqual([]);
    later(40);
    expect((await accept(owner, matchId)).contact).toBeUndefined();
  });

  it('should reveal nothing on silence, and close the question', async () => {
    const { owner, second, matchId } = await ownerAfterOne();
    await accept(owner, matchId);
    later(8);

    const waited = await accept(owner, matchId);
    const late = await answer(matchId, true).expect(409);

    expect(errorOf(late).code).toBe('CONTACT_REQUEST_CLOSED');
    expect(waited.match.contactRequest).toEqual({ state: 'NO_ANSWER', expiresAt: null });
    expect(await revealsOf(second)).toEqual([]);
  });

  it('should be shown at once again after thirty days', async () => {
    const { owner, second, matchId } = await ownerAfterOne();
    later(31);

    expect((await accept(owner, matchId)).contact).toMatchObject({ phone: second.phone });
  });

  it('should not ask when the whole chip number matches', async () => {
    const at = somewhere();
    const owner = await person();
    const chipNumber = '941000012345678';
    const mine = await report(owner, at, { chipNumber });
    await accept(owner, await matchFor(owner, mine, await seen(at)));
    const read = await seen(at, { extra: { chipNumber } });

    const result = await accept(owner, await matchFor(owner, mine, read));

    expect(result.contact).toMatchObject({ phone: read.phone });
  });

  it('should ask the account of a finder who left only a phone', async () => {
    const { at, owner, mine } = await ownerAfterOne();
    const signedIn = await seen(at, { email: false, finder: await person() });
    const matchId = await matchFor(owner, mine, signedIn);

    expect((await accept(owner, matchId)).match.contactRequest).toMatchObject({
      state: 'WAITING',
    });
  });

  it('should leave a third contact nobody can be asked about to the administration', async () => {
    const at = somewhere();
    const owner = await person();
    const mine = await report(owner, at);
    const unaskable = [
      await seen(at, { email: false }),
      await seen(at, { email: false }),
      await seen(at, { email: false }),
    ];
    const ids = [];
    for (const sighting of unaskable) ids.push(await matchFor(owner, mine, sighting));

    expect((await accept(owner, ids[0]!)).contact).toMatchObject({ kind: 'PERSON' });
    expect((await accept(owner, ids[1]!)).contact).toMatchObject({ kind: 'PERSON' });
    const third = await accept(owner, ids[2]!);

    expect(third.contact).toBeUndefined();
    expect(third.match.contactRequest).toEqual({ state: 'UNDER_REVIEW', expiresAt: null });
    expect(await revealsOf(unaskable[2]!)).toEqual([]);
    expect(
      await world.prisma.complaint.findMany({ where: { accountUserId: owner.userId } }),
    ).toMatchObject([{ origin: 'SYSTEM', reason: 'CONTACT_LIMIT_EXCEEDED' }]);
  });
});

describe('harvesting contacts', () => {
  /** Accepts everything it is offered; returns how many contacts it got. */
  async function harvest(thief: Visitor, mine: OwnerLostReport): Promise<number> {
    let got = 0;
    for (const match of await matchesOf(thief, mine.id)) {
      const response = await decide(thief, match.id);
      if (response.status === 200 && data<MatchDecisionResult>(response).contact) got += 1;
    }
    return got;
  }

  it('should give one account three contacts in thirty days at the most', async () => {
    const at = somewhere();
    for (let index = 0; index < 4; index += 1) await seen(at);
    for (let index = 0; index < 4; index += 1) await seen(at, { email: false });
    const thief = await person();
    const generic = await publishReport(thief, at, {
      colors: ['MIXED'],
      size: 'MEDIUM',
      lostAt: ago(24),
    });
    expect((await matchesOf(thief, generic.id)).length).toBeGreaterThanOrEqual(8);

    const got = await harvest(thief, generic);

    // One with an address, shown first, and the two nobody can be asked about.
    expect(got).toBeLessThanOrEqual(3);
    expect(got).toBeGreaterThanOrEqual(1);
  });

  it('should not start again when the account is deleted and made anew', async () => {
    const at = somewhere();
    const sightings = [await seen(at), await seen(at), await seen(at)];
    const email = `${randomUUID()}@example.test`;
    const signUp = async () => {
      const { id } = await world.prisma.user.create({ data: { email } });
      return person(id);
    };
    const first = await signUp();
    const mine = await report(first, at);
    await accept(first, await matchFor(first, mine, sightings[0]!));

    await world.app.get(AccountService).delete(first.userId!, false);

    const [kept] = await revealsOf(sightings[0]!);
    expect(kept).toMatchObject({ revealedByUserId: null });
    expect(JSON.stringify(kept)).not.toContain(email);
    const again = await signUp();
    const fresh = await report(again, at);
    const asked = await accept(again, await matchFor(again, fresh, sightings[1]!));
    expect(asked.contact).toBeUndefined();
    expect(asked.match.contactRequest).toMatchObject({ state: 'WAITING' });
  });

  it('should remove the record of a contact after two years', async () => {
    const { second, owner, matchId } = await ownerAfterOne();
    await accept(owner, matchId);
    const clock = world.app.get(RevealRetentionClock);
    const reveals = () =>
      world.prisma.contactReveal.count({ where: { revealedByUserId: owner.userId } });
    const requests = () => world.prisma.contactRequest.count({ where: { matchId } });

    await clock.run(new Date(Date.now() + 700 * DAY_MS));
    expect(await requests()).toBe(1);
    expect(await reveals()).toBeGreaterThan(0);

    await clock.run(new Date(Date.now() + 740 * DAY_MS));
    expect(await requests()).toBe(0);
    expect(await reveals()).toBe(0);
    expect(await sightingOf(second.id)).toMatchObject({ status: 'ACTIVE' });
  });

  it('should count questions against the contacts of the day', async () => {
    const at = somewhere();
    const owner = await person();
    const mine = await report(owner, at);
    const ids = [];
    for (let index = 0; index < 6; index += 1) {
      ids.push(await matchFor(owner, mine, await seen(at)));
    }
    for (const id of ids.slice(0, 5)) await accept(owner, id);

    const refused = await decide(owner, ids[5]!).expect(429);

    expect(errorOf(refused).code).toBe('ACCEPT_LIMIT_REACHED');
  });
});

describe('taking a confirmation back', () => {
  async function confirmed() {
    const at = somewhere();
    const owner = await person();
    const mine = await report(owner, at);
    const sighting = await seen(at);
    const matchId = await matchFor(owner, mine, sighting);
    await accept(owner, matchId);
    return { at, owner, mine, sighting, matchId };
  }

  it('should free the sighting, report the report and refuse it from then on', async () => {
    const { owner, mine, sighting, matchId } = await confirmed();

    const undone = data<FinderContact>(
      await open('undo', { token: linkOf(matchId), reason: 'SCAM' }).expect(200),
    );

    expect(undone).toMatchObject({ canUndo: false, answer: false });
    expect(await sightingOf(sighting.id)).toMatchObject({ status: 'ACTIVE' });
    expect(
      await world.prisma.complaint.findMany({ where: { lostReportId: mine.id } }),
    ).toMatchObject([{ origin: 'PERSON', reason: 'SCAM' }]);
    await owner.send('get', `/matches/${matchId}/contact`).expect(409);
    const again = await accept(owner, matchId);
    expect(again.contact).toBeUndefined();
    expect(again.match).toMatchObject({
      status: 'REJECTED',
      contactRequest: { state: 'DECLINED' },
    });
    // Twice is once.
    await open('undo', { token: linkOf(matchId) }).expect(200);
    expect(await world.prisma.complaint.count({ where: { lostReportId: mine.id } })).toBe(1);
  });

  it('should reopen a sighting that the report closed as found through it', async () => {
    const { owner, mine, sighting, matchId } = await confirmed();
    await owner
      .send('post', `/lost-reports/${mine.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId: matchId })
      .expect(200);

    await open('undo', { token: linkOf(matchId) }).expect(200);

    expect(await sightingOf(sighting.id)).toMatchObject({
      status: 'ACTIVE',
      closedAt: null,
      closeCause: null,
    });
  });

  it('should open nothing with a token that is not the one of the email', async () => {
    const { matchId } = await confirmed();
    const token = linkOf(matchId);

    for (const wrong of ['', 'c.x.y', `${token}x`, token.replace(/^c/, 's')]) {
      const refused = await open('view', { token: wrong }).expect(400);
      expect(errorOf(refused).code).toBe('LINK_EXPIRED');
    }
    const early = await open('answer', { token, grant: true }).expect(409);
    expect(errorOf(early).code).toBe('CONTACT_REQUEST_CLOSED');
  });
});
