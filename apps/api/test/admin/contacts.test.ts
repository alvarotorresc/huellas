// Contacts that only the administrator can unblock, and what taking a report down
// does with what it had confirmed.
import type {
  MatchDecisionResult,
  OwnerMatch,
  PublicSighting,
  RevealedContactDto,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, ALL_DOG, lose, NEARBY } from '../shelters/kit.js';
import { caseOf, cases, complain, publishSeen, resolve, restore } from './kit.js';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('admin_contacts');
  admin = await administrator(world);
});

afterAll(async () => {
  await world.close();
});

async function matchOf(owner: Person, reportId: string, sightingId: string): Promise<string> {
  await world.deliver(new Date(Date.now() + 3 * 60 * 1000));
  const matches = dataOf<OwnerMatch[]>(
    await owner.get(`/lost-reports/${reportId}/matches`).expect(200),
  );
  return matches.find((match) => match.sighting.id === sightingId)!.id;
}

const accept = (owner: Person, matchId: string) =>
  owner.post(`/matches/${matchId}/decision`).send({ status: 'ACCEPTED' });

describe('a finder who left only a phone, once two such contacts were read', () => {
  let owner: Person;
  let reportId: string;
  const waiting: { sightingId: string; matchId: string }[] = [];

  beforeAll(async () => {
    owner = await world.person('owner').signUp();
    ({ id: reportId } = await lose(owner, { ...ALL_DOG, name: 'Toby' }, NEARBY));
    for (let i = 0; i < 4; i++) {
      const { sighting } = await publishSeen(world.person(`phone-${i}`), {
        contact: { phone: `+3460000000${i}` },
      });
      const matchId = await matchOf(owner, reportId, sighting.id);
      const answer = await accept(owner, matchId).expect(200);
      if (i < 2) {
        await owner.get(`/matches/${matchId}/contact`).expect(200);
      } else {
        expect(dataOf<MatchDecisionResult>(answer).contact).toBeUndefined();
        waiting.push({ sightingId: sighting.id, matchId });
      }
    }
    await world.deliver();
  });

  it('should be put in front of the administrator, without the number', async () => {
    const queue = await cases(admin, '?kind=CONTACT_REQUEST');

    expect(queue).toHaveLength(2);
    expect(queue[0]).toMatchObject({ urgency: 'CONTACT', actions: ['APPROVE', 'REJECT'] });
    const detail = await caseOf(admin, 'CONTACT_REQUEST', queue[0]!.id);
    expect(detail.content).toMatchObject({ name: 'Toby', hasPhone: true, hasEmail: false });
    expect(JSON.stringify([queue, detail])).not.toContain('+3460000000');
  });

  it('should be given or refused, once, and the owner hears a yes', async () => {
    const queue = await cases(admin, '?kind=CONTACT_REQUEST');
    const ids = await Promise.all(
      queue.map(async (item) => ({
        id: item.id,
        sightingId: (await caseOf(admin, 'CONTACT_REQUEST', item.id)).content.sightingId,
      })),
    );
    const caseFor = (sightingId: string) => ids.find((item) => item.sightingId === sightingId)!.id;
    const [yes, no] = waiting as [(typeof waiting)[number], (typeof waiting)[number]];

    const answers = await Promise.all([
      resolve(admin, 'CONTACT_REQUEST', caseFor(yes.sightingId), 'APPROVE'),
      resolve(admin, 'CONTACT_REQUEST', caseFor(yes.sightingId), 'APPROVE'),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([204, 409]);
    expect(summary(await world.deliver())).toEqual(['CONTACT_PERMISSION_GRANTED → owner']);

    await resolve(admin, 'CONTACT_REQUEST', caseFor(no.sightingId), 'REJECT').expect(204);
    expect(await world.deliver()).toEqual([]);
    expect(await cases(admin, '?kind=CONTACT_REQUEST')).toEqual([]);
    // The account was queued for the same thing, so that is answered too.
    expect(await cases(admin, '?kind=ACCOUNT')).toEqual([]);

    await accept(owner, yes.matchId).expect(200);
    const contact = await owner.get(`/matches/${yes.matchId}/contact`).expect(200);
    expect(dataOf<RevealedContactDto>(contact)).toMatchObject({ phone: '+34600000002' });
    await accept(owner, no.matchId).expect(200);
    await owner.get(`/matches/${no.matchId}/contact`).expect(409);
    await world.deliver();
  });
});

describe('taking down a report that had confirmed a sighting', () => {
  let cheat: Person;
  let finder: Person;
  let report: { id: string; code: string };
  let sightingId: string;

  const state = async () =>
    dataOf<PublicSighting>(await finder.get(`/public/sightings/${sightingId}`).expect(200)).status;

  beforeAll(async () => {
    cheat = await world.person('cheat').signUp();
    finder = world.person('finder');
    report = await lose(cheat, { ...ALL_DOG, name: 'Copy' }, NEARBY);
    sightingId = (await publishSeen(finder, { inCustody: true, currentLocation: 'HOME' })).sighting
      .id;
    const matchId = await matchOf(cheat, report.id, sightingId);
    await accept(cheat, matchId).expect(200);
    await world.deliver();
    expect(await state()).toBe('CONFIRMED');
    await complain(world.person('real-owner'), { reportCode: report.code });
  });

  it('should give the sighting back to everybody and warn whoever saw the animal', async () => {
    await resolve(admin, 'REPORT', report.id, 'REMOVE').expect(204);

    expect(await state()).toBe('ACTIVE');
    const mails = await world.deliver();
    expect(summary(mails)).toEqual([
      'CONTENT_REMOVED → cheat',
      'SIGHTING_CONFIRMATION_REVERTED → finder',
    ]);
    const warned = mails.find((mail) => mail.to === 'finder')!;
    expect(warned.text).toContain('no entregues al animal');
    // Read once, and no more.
    const [match] = dataOf<OwnerMatch[]>(
      await cheat.get(`/lost-reports/${report.id}/matches`).expect(200),
    );
    await cheat.get(`/matches/${match!.id}/contact`).expect(409);
  });

  it('should put the report back without confirming anything on its own', async () => {
    await restore(admin, 'REPORT', report.id).expect(204);

    await finder.get(`/public/lost-reports/${report.code}`).expect(200);
    expect(await state()).toBe('ACTIVE');
    await world.deliver();
  });

  it('should put back a sighting whose contact has been deleted, as only seen', async () => {
    // Nobody reported it, so the administrator has to say why.
    await resolve(admin, 'SIGHTING', sightingId, 'REMOVE').expect(400);
    await admin
      .post(`/admin/cases/SIGHTING/${sightingId}/resolve`)
      .send({ action: 'REMOVE', note: 'Test', reason: 'OTHER' })
      .expect(204);
    await world.runClocks(new Date(Date.now() + 31 * 24 * 60 * 60 * 1000));
    expect(await world.prisma.sightingContact.count({ where: { sightingId } })).toBe(0);

    await restore(admin, 'SIGHTING', sightingId).expect(204);

    const back = dataOf<PublicSighting>(
      await finder.get(`/public/sightings/${sightingId}`).expect(200),
    );
    expect(back).toMatchObject({ status: 'ACTIVE', inCustody: false });
  });
});
