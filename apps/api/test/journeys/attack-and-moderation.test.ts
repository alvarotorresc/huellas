// A Saturday of false sightings. Captcha and limits slow them, neighbours report
// them, the administrator takes them down and switches anonymous publication off
// for the area; meanwhile an account collects contacts and is stopped at five.
import { randomUUID } from 'node:crypto';
import type {
  CaseDetail,
  CaseSummary,
  CreatedSighting,
  OwnerMatch,
  PublicSighting,
  RevealEntry,
  Suspension,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { administrator, ALL_DOG, lose, NEARBY, reauthenticate } from '../shelters/kit.js';
import { complain, resolve, restore } from '../admin/kit.js';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from './world.js';
import type { Person, World } from './world.js';

let world: World;
let admin: Person;
let greedy: Person;
let neighbours: Person[];
const fakes: string[] = [];

/** A brown dog seen near the refuge. */
const sighting = (changes: object = {}) => ({
  species: 'DOG',
  inCustody: false,
  location: { ...NEARBY, source: 'DEVICE' },
  areaLabel: 'La Cartuja',
  occurredAt: hoursAgo(1),
  colors: ['BROWN'],
  size: 'MEDIUM',
  ...changes,
});

const publish = async (person: Person, changes: object = {}) =>
  person.report(sighting(changes), await picture());

const published = async (person: Person, changes: object = {}) =>
  dataOf<CreatedSighting>(await publish(person, changes));

const publicSighting = (id: string) => world.person('visitor').get(`/public/sightings/${id}`);

const explore = async () => {
  const response = await world
    .person('visitor')
    .get(`/public/explore?lat=${NEARBY.lat}&lng=${NEARBY.lng}&radiusKm=25`)
    .expect(200);
  return JSON.stringify(response.body);
};

const queue = async (query = '?limit=100') =>
  dataOf<CaseSummary[]>(await admin.get(`/admin/cases${query}`).expect(200));

beforeAll(async () => {
  world = await createWorld('attack');
  admin = await administrator(world);
  neighbours = [];
  for (const name of ['pedro', 'rosa']) neighbours.push(await world.person(name).signUp());
  await world.deliver();
});

afterAll(async () => {
  await world.close();
});

describe('a wave of false sightings', () => {
  it('should be slowed down, and go on from another network', async () => {
    // Twelve in an hour, none with a way of reaching whoever wrote them.
    for (let network = 0; network < 4; network++) {
      const from = world.person(`faker-${network}`);
      for (let i = 0; i < 3; i++) {
        fakes.push((await published(from, { colors: ['BROWN'] })).sighting.id);
      }
      const stopped = await publish(from);
      expect([stopped.status, errorOf(stopped).code]).toEqual([429, 'TOO_MANY_REQUESTS']);
    }

    expect(fakes).toHaveLength(12);
    expect(await world.deliver()).toEqual([]);
  });

  it('should be reported by neighbours, with or without an account, and stay', async () => {
    const [pedro, rosa] = neighbours as [Person, Person];
    for (const id of fakes) {
      expect((await complain(pedro, { sightingId: id, reason: 'SPAM' })).status).toBe(
        id === fakes[10] || id === fakes[11] ? 429 : 202,
      );
    }
    for (const id of fakes.slice(8)) {
      expect((await complain(rosa, { sightingId: id }, { captcha: false })).status).toBe(202);
    }
    expect(
      (await complain(world.person('passer-by'), { sightingId: fakes[10], reason: 'SPAM' })).status,
    ).toBe(202);

    const waiting = await queue();
    expect(waiting.map((item) => item.id).sort()).toEqual([...fakes].sort());
    expect(waiting.every((item) => item.urgency === 'LIVE')).toBe(true);
    // Nothing is taken down because it was reported.
    await publicSighting(fakes[0]!).expect(200);
    expect(await world.deliver()).toEqual([]);
  });

  it('should be taken down by the administrator, and nobody can be told', async () => {
    await admin.post(`/admin/cases/SIGHTING/${fakes[0]}/claim`).expect(204);
    for (const id of fakes) await resolve(admin, 'SIGHTING', id, 'REMOVE').expect(204);

    for (const id of fakes) await publicSighting(id).expect(404);
    const listed = await explore();
    expect(fakes.filter((id) => listed.includes(id))).toEqual([]);
    expect(await queue()).toEqual([]);
    // They left no contact, and whoever reported hears nothing either.
    expect(await world.deliver()).toEqual([]);
    expect(await world.waiting()).toEqual([]);
  });
});

describe('switching anonymous publication off', () => {
  let suspension: Suspension;

  it('should stop the next one, showing the effect and not the reason', async () => {
    suspension = dataOf<Suspension>(
      await admin
        .post('/admin/suspensions')
        .send({ scope: 'AREA', location: NEARBY, radiusMeters: 5000, reason: 'Invented dogs' })
        .expect(201),
    );

    const refused = await publish(world.person('faker-again'));

    expect([refused.status, errorOf(refused).code]).toEqual([403, 'ANONYMOUS_POSTING_SUSPENDED']);
    expect(JSON.stringify(refused.body)).not.toContain('Invented dogs');
  });

  it('should not touch whoever has an account', async () => {
    const response = await publish(neighbours[0]!);

    expect(response.status).toBe(201);
    await world.deliver();
  });

  it('should be lifted by hand, keeping what happened', async () => {
    await admin.post(`/admin/suspensions/${suspension.id}/lift`).expect(200);

    expect((await publish(world.person('honest'))).status).toBe(201);
    const [kept] = dataOf<Suspension[]>(await admin.get('/admin/suspensions'));
    expect(kept).toMatchObject({ status: 'LIFTED', reason: 'Invented dogs' });
    expect(kept!.liftedAt).not.toBeNull();
    await world.deliver();
  });
});

describe('an account that collects contacts', () => {
  const finders: { finder: Person; sightingId: string; matchId: string }[] = [];
  let report: { id: string; code: string };

  // Six sightings, five contacts and a dozen rounds of mail.
  it('should be given five, and no more', { timeout: 90_000 }, async () => {
    greedy = await world.person('greedy').signUp();
    report = await lose(greedy, { ...ALL_DOG, name: 'Nobody' }, NEARBY);
    for (let i = 0; i < 6; i++) {
      const finder = world.person(`finder-${i}`);
      const { sighting: seen } = await published(finder, { contact: { email: finder.email } });
      await world.deliver(new Date(Date.now() + 3 * 60 * 1000));
      const matches = dataOf<OwnerMatch[]>(
        await greedy.get(`/lost-reports/${report.id}/matches`).expect(200),
      );
      const match = matches.find((item) => item.sighting.id === seen.id)!;
      finders.push({ finder, sightingId: seen.id, matchId: match.id });
    }
    await world.deliver();

    const accept = (matchId: string) =>
      greedy.post(`/matches/${matchId}/decision`).send({ status: 'ACCEPTED' });
    for (const [index, { finder, matchId }] of finders.slice(0, 5).entries()) {
      await accept(matchId).expect(200);
      // After the first, each person is asked, and these five say yes.
      if (index > 0) {
        const asked = (await world.deliver()).find(
          (mail) => mail.key === 'CONTACT_PERMISSION_REQUESTED',
        )!;
        const token = /\/e#(\S+)/.exec(asked.text)![1]!;
        await finder.post('/contact-requests/answer').send({ token, grant: true }).expect(200);
      }
      await greedy.get(`/matches/${matchId}/contact`).expect(200);
      // Each of them is told which report accepted theirs.
      expect(summary(await world.deliver())).toContain(`SIGHTING_CONFIRMED → ${finder.name}`);
    }

    const refused = await accept(finders[5]!.matchId).expect(429);
    expect(errorOf(refused).code).toBe('ACCEPT_LIMIT_REACHED');
    expect(summary(await world.deliver())).toEqual(['ADMIN_ACCOUNT_FLAGGED → admin']);
    const [flagged] = await queue('?kind=ACCOUNT');
    expect(flagged).toMatchObject({ urgency: 'CONTACT', reasons: ['DAILY_LIMIT_EXCEEDED'] });
  });

  it('should be reported by whoever it confirmed, and lose that sighting', async () => {
    const [{ finder, sightingId }] = finders as [(typeof finders)[number]];
    for (const { finder: person, sightingId: id } of finders.slice(0, 5)) {
      expect((await complain(person, { sightingId: id })).status).toBe(202);
    }
    // Sightings whose contact was read come before anything else.
    const waiting = await queue();
    expect(waiting.every((item) => item.urgency === 'CONTACT')).toBe(true);

    await admin
      .post(`/admin/cases/SIGHTING/${sightingId}/resolve`)
      .send({ action: 'REMOVE', note: 'Used to collect contacts', reason: 'SCAM' })
      .expect(204);

    // This one left an email, so is told the reason and how to answer, not by whom.
    const mails = await world.deliver();
    expect(summary(mails)).toEqual([`CONTENT_REMOVED → ${finder.name}`]);
    expect(mails[0]!.text).toContain('Motivo: Estafa');
    expect(mails[0]!.text).not.toContain(greedy.email);
    await publicSighting(sightingId).expect(404);
  });

  it('should get back what was taken down by mistake, as it was', async () => {
    const { sightingId } = finders[0]!;

    await restore(admin, 'SIGHTING', sightingId).expect(204);

    const back = dataOf<PublicSighting>(await publicSighting(sightingId).expect(200));
    expect(back.status).toBe('CONFIRMED');
    await world.deliver();
  });

  it('should leave the record of who read each contact when the account goes', async () => {
    const account = await world.prisma.user.findUniqueOrThrow({ where: { email: greedy.email } });
    const detail = dataOf<CaseDetail>(
      await admin.get(`/admin/cases/ACCOUNT/${account.id}`).expect(200),
    );
    // Each reading leaves a row: two of the first, one of each of the others.
    expect(detail.reveals).toHaveLength(6);

    await reauthenticate(world, greedy);
    await greedy.delete('/me').send({}).expect(204);
    await world.deliver();

    const { sightingId } = finders[0]!;
    const reveals = dataOf<RevealEntry[]>(
      await admin.get(`/admin/reveals?sightingId=${sightingId}`).expect(200),
    );
    expect(reveals.length).toBeGreaterThan(0);
    expect(reveals.every((reveal) => reveal.accountId === null)).toBe(true);
    expect(JSON.stringify(reveals)).not.toContain(greedy.email);
  });

  it('should have left every step of the administration on the record', async () => {
    const rows = await world.prisma.adminAuditLog.findMany();
    const actions = new Set(rows.map((row) => row.action));

    for (const action of [
      'CASE_CLAIM',
      'CASE_REMOVE',
      'CASE_RESTORE',
      'CASE_VIEWED',
      'CASES_VIEWED',
      'REVEALS_VIEWED',
      'SUSPENSION_STARTED',
      'SUSPENSION_LIFTED',
    ]) {
      expect([action, actions.has(action)]).toEqual([action, true]);
    }
    const text = JSON.stringify(rows);
    expect(text).not.toContain('@example.test');
    await expect(
      world.prisma.adminAuditLog.updateMany({ data: { action: randomUUID() } }),
    ).rejects.toThrow();
  });
});
