import { randomInt, randomUUID } from 'node:crypto';
import { keepsSightingAlive } from '@huellas/shared';
import type { MatchDecisionResult, OwnerMatch } from '@huellas/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../test/app.js';
import type { TestApp } from '../../test/app.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { REVEAL_PORT } from '../common/ports/reveal.port.js';
import type { RevealPort } from '../common/ports/reveal.port.js';
import { fakeSessions, TEST_USER_HEADER } from '../common/testing/fake-sessions.js';
import { expectNoPersonalData } from '../common/testing/public-response.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import { PrismaService } from '../database/prisma.service.js';
import { north, World } from '../matching/testing/world.js';
import { MatchesErasureStep } from './matches-erasure.step.js';

const PHONE = '+34611222333';
const EMAIL = 'lucia@example.test';

// A database of its own: these rows would be in the way of tests that count them.
let database: IsolatedDatabase;
let test: TestApp;
let prisma: PrismaService;
let records: MatchPort;
let world: World;

beforeAll(async () => {
  // Every request comes from its own address, so the default limit never bites.
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  database = await createIsolatedDatabase('matches');
  test = await createTestApp({ ...fakeSessions, env: { DATABASE_URL: database.url } });
  // One server for the whole file, so that requests can run at the same time.
  await test.app.listen(0);
  prisma = test.app.get(PrismaService);
  records = test.app.get<MatchPort>(MATCH_PORT);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await test.app.close();
  await database.drop();
});
beforeEach(() => {
  world = new World(prisma, test.app.get<ContactCrypto>(CONTACT_CRYPTO));
});

function call(userId: string, method: 'get' | 'post', path: string) {
  const address = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}`;
  return request(test.app.getHttpServer())
    [method](`/api/v1${path}`)
    .set(TEST_USER_HEADER, userId)
    .set('X-Forwarded-For', address);
}

const decide = (userId: string, matchId: string, status: string) =>
  call(userId, 'post', `/matches/${matchId}/decision`).send({ status });
const contactOf = (userId: string, matchId: string) =>
  call(userId, 'get', `/matches/${matchId}/contact`);

const data = <T>(response: { body: unknown }) => (response.body as { data: T }).data;
const codeOf = (response: { body: unknown }) =>
  (response.body as { error: { code: string } }).error.code;

async function accept(userId: string, matchId: string): Promise<MatchDecisionResult> {
  return data(await decide(userId, matchId, 'ACCEPTED').expect(200));
}

const statusOf = async (matchId: string) =>
  (await prisma.match.findUniqueOrThrow({ where: { id: matchId } })).status;
const sightingOf = (id: string) => prisma.sighting.findUniqueOrThrow({ where: { id } });
const revealsOf = (sightingId: string) =>
  prisma.contactReveal.findMany({ where: { sightingId }, orderBy: { revealedAt: 'asc' } });
const historyOf = async (matchId: string) =>
  (
    await prisma.matchDecision.findMany({
      where: { matchId },
      orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }],
    })
  ).map(({ fromStatus, toStatus, actorKind }) => [fromStatus, toStatus, actorKind]);

/** Two owners looking for similar dogs, and one sighting suggested to both. */
async function twoOwners(sightingData: Parameters<World['sighting']>[0] = {}) {
  const [mine, theirs] = [await world.report(), await world.report()];
  const sighting = await world.sighting({ phone: PHONE, email: EMAIL, ...sightingData });
  return {
    mine,
    theirs,
    sighting,
    myMatch: await world.match(mine.id, sighting),
    theirMatch: await world.match(theirs.id, sighting),
  };
}

/** An owner with `count` suggested sightings, each with its own phone. */
async function manyMatches(count: number) {
  const report = await world.report();
  const matches: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const sighting = await world.sighting({ phone: `+3460000010${index}` });
    matches.push(await world.match(report.id, sighting));
  }
  return { report, matches };
}

describe('accepting', () => {
  it('should show the contact, take the sighting from others and write it all down', async () => {
    const { mine, sighting, myMatch, theirMatch } = await twoOwners({
      inCustody: true,
      currentLocation: 'HOME',
    });

    const response = await decide(mine.ownerUserId, myMatch, 'ACCEPTED').expect(200);
    const result = data<MatchDecisionResult>(response);

    expect(result.contact).toEqual({
      kind: 'PERSON',
      phone: PHONE,
      email: EMAIL,
      currentLocation: 'HOME',
      scamWarningKey: 'SCAM_WARNING',
    });
    expect(result.match).toMatchObject({ status: 'ACCEPTED', blockedByAnotherReport: false });
    expect(result.suggestClose).toBe(true);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(await statusOf(theirMatch)).toBe('BLOCKED');
    expect(await sightingOf(sighting)).toMatchObject({
      status: 'CONFIRMED',
      animalId: mine.animalId,
    });
    expect(await revealsOf(sighting)).toMatchObject([
      {
        matchId: myMatch,
        viewer: 'OWNER',
        revealedByUserId: mine.ownerUserId,
        countsTowardQuota: true,
        quotaSlot: 1,
      },
    ]);
    expect(await historyOf(myMatch)).toEqual([['PENDING', 'ACCEPTED', 'OWNER']]);
    expect(await historyOf(theirMatch)).toEqual([['PENDING', 'BLOCKED', 'SYSTEM']]);
    expect(await world.messages(sighting)).toEqual([
      { key: 'SIGHTING_CONFIRMED', status: 'PENDING', to: sighting },
    ]);
    // Neither the number nor the address reaches the logs or the queue.
    const written = test.logs.join('') + JSON.stringify(await prisma.notification.findMany());
    expect(written).not.toContain('611222333');
    expect(written).not.toContain(EMAIL);
  });

  it('should answer the same again without writing to anybody twice', async () => {
    const { mine, sighting, myMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);

    const again = await accept(mine.ownerUserId, myMatch);

    expect(again.contact).toMatchObject({ phone: PHONE });
    expect(await historyOf(myMatch)).toHaveLength(1);
    expect(await world.messages(sighting)).toHaveLength(1);
    // Each reading leaves a row, and only the first one counts.
    expect((await revealsOf(sighting)).map((row) => row.countsTowardQuota)).toEqual([true, false]);
  });

  it('should tell the other owner the sighting is taken, without saying by whom', async () => {
    const { mine, theirs, myMatch, theirMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);

    const match = data<OwnerMatch>(
      await call(theirs.ownerUserId, 'get', `/matches/${theirMatch}`).expect(200),
    );

    expect(match).toMatchObject({ status: 'BLOCKED', blockedByAnotherReport: true });
    for (const attempt of [
      decide(theirs.ownerUserId, theirMatch, 'ACCEPTED'),
      decide(theirs.ownerUserId, theirMatch, 'REJECTED'),
    ]) {
      expect(codeOf(await attempt.expect(409))).toBe('MATCH_BLOCKED');
    }
    expect(codeOf(await contactOf(theirs.ownerUserId, theirMatch).expect(409))).toBe(
      'MATCH_NOT_ACCEPTED',
    );
  });

  it('should show nothing for a sighting without contact, at no cost', async () => {
    const report = await world.report();
    const sighting = await world.sighting();
    const matchId = await world.match(report.id, sighting);

    const result = await accept(report.ownerUserId, matchId);

    expect(result).not.toHaveProperty('contact');
    expect(result.suggestClose).toBe(false);
    expect(await revealsOf(sighting)).toEqual([]);
    expect(data(await contactOf(report.ownerUserId, matchId).expect(200))).toEqual({
      kind: 'PERSON',
      currentLocation: null,
      scamWarningKey: 'SCAM_WARNING',
    });
  });

  it('should give what a shelter publishes, with nothing to record or count', async () => {
    const report = await world.report();
    const shelterId = await world.shelter();
    const sighting = await world.sighting({ shelterId });
    const matchId = await world.match(report.id, sighting);

    const result = await accept(report.ownerUserId, matchId);

    expect(result.contact).toMatchObject({
      kind: 'SHELTER',
      name: 'Refugio de prueba',
      publicPhone: '+34955000000',
    });
    expect(result.match.sighting.shelter).toMatchObject({ id: shelterId });
    expect(await revealsOf(sighting)).toEqual([]);
    expect(await world.messages(sighting)).toEqual([
      { key: 'SHELTER_SIGHTING_CONFIRMED', status: 'PENDING', to: shelterId },
    ]);

    // Undoing it tells nobody that it was undone.
    await decide(report.ownerUserId, matchId, 'PENDING').expect(200);
    expect((await world.messages(sighting)).map((message) => message.key)).not.toContain(
      'SIGHTING_CONFIRMATION_REVERTED',
    );
  });

  it('should not be possible on a draft, where the rest can be decided', async () => {
    const report = await world.report({ status: 'DRAFT', publishedAt: null });
    const sighting = await world.sighting({ phone: PHONE });
    const matchId = await world.match(report.id, sighting);

    expect(codeOf(await decide(report.ownerUserId, matchId, 'ACCEPTED').expect(409))).toBe(
      'REPORT_NOT_OPEN',
    );
    await decide(report.ownerUserId, matchId, 'UNSURE').expect(200);
    await decide(report.ownerUserId, matchId, 'REJECTED').expect(200);

    expect(await revealsOf(sighting)).toEqual([]);
    expect(await historyOf(matchId)).toEqual([
      ['PENDING', 'UNSURE', 'OWNER'],
      ['UNSURE', 'REJECTED', 'OWNER'],
    ]);
  });

  it.each([
    [{ status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' }, 'REPORT_NOT_OPEN'],
    [{ status: 'WITHDRAWN', withdrawnAt: new Date() }, 'CONTENT_WITHDRAWN'],
  ] as const)('should refuse any decision on a report that is %o', async (change, code) => {
    const { mine, myMatch } = await twoOwners();
    await prisma.lostReport.update({ where: { id: mine.id }, data: change });

    expect(codeOf(await decide(mine.ownerUserId, myMatch, 'UNSURE').expect(409))).toBe(code);
  });

  it.each(['ARCHIVED', 'CLOSED'] as const)(
    'should refuse a sighting that is %s',
    async (status) => {
      const { mine, sighting, myMatch } = await twoOwners();
      await prisma.sighting.update({
        where: { id: sighting },
        data:
          status === 'CLOSED'
            ? { status, closedAt: new Date(), closeCause: 'AUTHOR' }
            : { status, archivedAt: new Date() },
      });

      expect(codeOf(await decide(mine.ownerUserId, myMatch, 'ACCEPTED').expect(409))).toBe(
        'SIGHTING_NOT_AVAILABLE',
      );
      expect(await revealsOf(sighting)).toEqual([]);
    },
  );

  it('should check what it is sent', async () => {
    const { mine, myMatch } = await twoOwners();

    for (const body of [{}, { status: 'BLOCKED' }, { status: 'ACCEPTED', userId: 'x' }]) {
      const response = await call(mine.ownerUserId, 'post', `/matches/${myMatch}/decision`)
        .send(body)
        .expect(400);
      expect(codeOf(response)).toBe('VALIDATION_ERROR');
    }
    await call(mine.ownerUserId, 'get', '/matches/1/contact').expect(400);
  });
});

describe('undoing', () => {
  it('should drop the message waiting for the owner who is blocked', async () => {
    const { mine, theirs, sighting, myMatch } = await twoOwners();
    await prisma.$transaction((tx) => records.endorse(tx, sighting, [theirs.id]));

    await accept(mine.ownerUserId, myMatch);

    expect(await world.messages(sighting)).toContainEqual({
      key: 'SIGHTING_LINKED',
      status: 'CANCELLED',
      to: theirs.ownerUserId,
    });
  });

  it('should stop serving the contact and give the sighting back to everybody', async () => {
    const { mine, sighting, myMatch, theirMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);
    await contactOf(mine.ownerUserId, myMatch).expect(200);

    const response = await decide(mine.ownerUserId, myMatch, 'PENDING').expect(200);

    expect(data<MatchDecisionResult>(response)).not.toHaveProperty('contact');
    expectNoPersonalData(response.body, { secrets: [PHONE, EMAIL] });
    expect(codeOf(await contactOf(mine.ownerUserId, myMatch).expect(409))).toBe(
      'MATCH_NOT_ACCEPTED',
    );
    expect(await statusOf(theirMatch)).toBe('PENDING');
    expect(await sightingOf(sighting)).toMatchObject({ status: 'ACTIVE', animalId: null });
    expect(await historyOf(myMatch)).toEqual([
      ['PENDING', 'ACCEPTED', 'OWNER'],
      ['ACCEPTED', 'PENDING', 'OWNER'],
    ]);
    expect(await historyOf(theirMatch)).toEqual([
      ['PENDING', 'BLOCKED', 'SYSTEM'],
      ['BLOCKED', 'PENDING', 'SYSTEM'],
    ]);
    // The disclosure stays on record.
    expect(await revealsOf(sighting)).toHaveLength(2);
    expect((await world.messages(sighting)).map((message) => message.key)).toContain(
      'SIGHTING_CONFIRMATION_REVERTED',
    );
  });

  it('should give the others back the state they had, whatever it was', async () => {
    const { mine, theirs, myMatch, theirMatch } = await twoOwners();
    await decide(theirs.ownerUserId, theirMatch, 'REJECTED').expect(200);
    await accept(mine.ownerUserId, myMatch);

    await decide(mine.ownerUserId, myMatch, 'UNSURE').expect(200);

    expect(await statusOf(myMatch)).toBe('UNSURE');
    expect(await statusOf(theirMatch)).toBe('REJECTED');
  });

  it('should tell the owner behind about a sighting somebody linked to their report', async () => {
    const { mine, theirs, sighting, myMatch, theirMatch } = await twoOwners();
    await prisma.match.update({
      where: { id: theirMatch },
      data: { endorsedBySighterAt: new Date() },
    });
    await accept(mine.ownerUserId, myMatch);

    await decide(mine.ownerUserId, myMatch, 'PENDING').expect(200);

    const messages = await world.messages(sighting);
    expect(messages).toContainEqual({
      key: 'SIGHTING_LINKED',
      status: 'PENDING',
      to: theirs.ownerUserId,
    });
    // Nobody is told about their own act.
    expect(messages.filter((m) => m.to === mine.ownerUserId && m.status === 'PENDING')).toEqual([]);
  });

  it('should not write to an owner behind whose report is no longer open', async () => {
    const { mine, theirs, sighting, myMatch, theirMatch } = await twoOwners();
    await prisma.match.update({
      where: { id: theirMatch },
      data: { endorsedBySighterAt: new Date() },
    });
    await accept(mine.ownerUserId, myMatch);
    await prisma.lostReport.update({
      where: { id: theirs.id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });

    await decide(mine.ownerUserId, myMatch, 'PENDING').expect(200);

    expect((await world.messages(sighting)).map((message) => message.to)).not.toContain(
      theirs.ownerUserId,
    );
  });

  it('should bound how often one match can be accepted again', async () => {
    const { mine, myMatch } = await twoOwners();
    for (let round = 0; round < 3; round += 1) {
      await accept(mine.ownerUserId, myMatch);
      await decide(mine.ownerUserId, myMatch, 'PENDING').expect(200);
    }

    expect(codeOf(await decide(mine.ownerUserId, myMatch, 'ACCEPTED').expect(429))).toBe(
      'TOO_MANY_REQUESTS',
    );
    expect(await statusOf(myMatch)).toBe('PENDING');
  });
});

describe('two people at once', () => {
  it('should let only one of two owners accept, and tell the other nothing', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { mine, theirs, sighting, myMatch, theirMatch } = await twoOwners();

      const responses = await Promise.all([
        decide(mine.ownerUserId, myMatch, 'ACCEPTED'),
        decide(theirs.ownerUserId, theirMatch, 'ACCEPTED'),
      ]);

      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      const loser = responses.find((r) => r.status === 409)!;
      expect(codeOf(loser)).toBe('MATCH_BLOCKED');
      expectNoPersonalData(loser.body, { secrets: [PHONE, EMAIL] });
      expect((await Promise.all([statusOf(myMatch), statusOf(theirMatch)])).sort()).toEqual([
        'ACCEPTED',
        'BLOCKED',
      ]);
      expect(await revealsOf(sighting)).toHaveLength(1);
    }
  });

  it('should stay consistent when one undoes while the other decides', async () => {
    for (let round = 0; round < 8; round += 1) {
      const { mine, theirs, sighting, myMatch, theirMatch } = await twoOwners();
      await accept(mine.ownerUserId, myMatch);
      const decision = round % 2 ? 'ACCEPTED' : 'REJECTED';

      const [undo, other] = await Promise.all([
        decide(mine.ownerUserId, myMatch, 'PENDING'),
        decide(theirs.ownerUserId, theirMatch, decision),
      ]);

      expect(undo.status).toBe(200);
      // Either it arrived while the sighting was still taken, or after.
      expect([200, 409]).toContain(other.status);
      const expected =
        other.status === 409 ? 'PENDING' : decision === 'ACCEPTED' ? 'ACCEPTED' : 'REJECTED';
      expect(await statusOf(theirMatch)).toBe(expected);
      expect(await statusOf(myMatch)).toBe(expected === 'ACCEPTED' ? 'BLOCKED' : 'PENDING');
      expect((await sightingOf(sighting)).status).toBe(
        expected === 'ACCEPTED' ? 'CONFIRMED' : 'ACTIVE',
      );
      expectNoPersonalData(undo.body, { secrets: [PHONE, EMAIL] });
    }
  });

  it('should never leave an accepted match on a report that is being closed', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { mine, myMatch } = await twoOwners();
      const close = prisma.$transaction(async (tx) => {
        await tx.lostReport.update({
          where: { id: mine.id },
          data: { status: 'CLOSED', closedAt: new Date(), closeReason: 'OTHER' },
        });
        await records.close(tx, mine.id);
      });

      await Promise.all([decide(mine.ownerUserId, myMatch, 'ACCEPTED'), close]);

      expect(await statusOf(myMatch)).toBe('CLOSED');
      await contactOf(mine.ownerUserId, myMatch).expect(409);
    }
  });
});

describe('harvesting phone numbers', () => {
  it('should stop at five new contacts a day and put the account up for review', async () => {
    const admin =
      (await prisma.user.findFirst({ where: { isAdmin: true } }))?.id ??
      (await world.user({ isAdmin: true }));
    const { report, matches } = await manyMatches(7);
    const owner = report.ownerUserId;
    for (const matchId of matches.slice(0, 5)) await accept(owner, matchId);

    for (const matchId of [matches[5]!, matches[6]!, matches[5]!]) {
      const response = await decide(owner, matchId, 'ACCEPTED').expect(429);
      expect(codeOf(response)).toBe('ACCEPT_LIMIT_REACHED');
      expect(JSON.stringify(response.body)).not.toContain('+346000001');
      // Nothing of the decision stays: not the state, not the confirmation.
      expect(await statusOf(matchId)).toBe('PENDING');
      await contactOf(owner, matchId).expect(409);
    }

    const complaints = await prisma.complaint.findMany({ where: { accountUserId: owner } });
    expect(complaints).toMatchObject([{ origin: 'SYSTEM', reason: 'DAILY_LIMIT_EXCEEDED' }]);
    expect(await world.messages(complaints[0]!.id)).toEqual([
      { key: 'ADMIN_ACCOUNT_FLAGGED', status: 'PENDING', to: admin },
    ]);

    // Undoing does not give a slot back, and what was already read stays free.
    await decide(owner, matches[0]!, 'PENDING').expect(200);
    await decide(owner, matches[5]!, 'ACCEPTED').expect(429);
    await accept(owner, matches[0]!);
    await contactOf(owner, matches[1]!).expect(200);
  });

  it('should count acceptances made all at once', async () => {
    const { report, matches } = await manyMatches(9);

    const responses = await Promise.all(
      matches.map((matchId) => decide(report.ownerUserId, matchId, 'ACCEPTED')),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(5);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(4);
    const phones = responses.flatMap((r) => JSON.stringify(r.body).match(/\+346000001\d\d/g) ?? []);
    expect(phones).toHaveLength(5);
  });

  it('should count again tomorrow', async () => {
    const { report, matches } = await manyMatches(6);
    for (const matchId of matches.slice(0, 5)) await accept(report.ownerUserId, matchId);

    await prisma.$executeRaw`
      DELETE FROM contact_reveals WHERE revealed_by_user_id = ${report.ownerUserId}::uuid
        AND quota_slot = 1`;

    await accept(report.ownerUserId, matches[5]!);
  });

  it('should answer a stranger as if nothing existed, however the identifiers change', async () => {
    const { mine, sighting, myMatch, theirs, theirMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);
    const stranger = (await world.report()).ownerUserId;

    for (const userId of [stranger, theirs.ownerUserId]) {
      for (const [matchId, reportId] of [
        [myMatch, mine.id],
        [randomUUID(), randomUUID()],
        // The identifier of another thing altogether.
        [sighting, sighting],
      ] as const) {
        for (const attempt of [
          call(userId, 'get', `/matches/${matchId}`),
          contactOf(userId, matchId),
          decide(userId, matchId, 'ACCEPTED'),
          decide(userId, matchId, 'PENDING'),
          call(userId, 'post', `/matches/${matchId}/apply-fields`).send({ fields: ['size'] }),
          call(userId, 'get', `/lost-reports/${reportId}/matches`),
        ]) {
          const response = await attempt.expect(404);
          expect(response.body).toEqual({
            error: { code: 'NOT_FOUND', message: expect.any(String) as string },
          });
        }
      }
    }
    // Their own match of the same sighting is no way in either.
    await contactOf(theirs.ownerUserId, theirMatch).expect(409);
    expect(await statusOf(myMatch)).toBe('ACCEPTED');
    expect(await revealsOf(sighting)).toHaveLength(1);
  });

  it('should ask for a session', async () => {
    const { myMatch } = await twoOwners();

    for (const path of [`/matches/${myMatch}`, `/matches/${myMatch}/contact`]) {
      await request(test.app.getHttpServer()).get(`/api/v1${path}`).expect(401);
    }
    await request(test.app.getHttpServer())
      .post(`/api/v1/matches/${myMatch}/decision`)
      .send({ status: 'ACCEPTED' })
      .expect(401);
  });

  it('should disclose through the port only to the owner who accepted', async () => {
    const reveals = test.app.get<RevealPort>(REVEAL_PORT);
    const { mine, theirs, myMatch } = await twoOwners();
    const reveal = (userId: string) =>
      prisma.$transaction((tx) => reveals.reveal(tx, myMatch, userId));

    await expect(reveal(mine.ownerUserId)).rejects.toMatchObject({ code: 'MATCH_NOT_ACCEPTED' });
    await accept(mine.ownerUserId, myMatch);
    await expect(reveal(theirs.ownerUserId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(reveal(mine.ownerUserId)).resolves.toMatchObject({ phone: PHONE });
  });

  it.each([
    [
      'the sighting is closed',
      { status: 'CLOSED', closedAt: new Date(), closeCause: 'AUTHOR' },
      409,
    ],
    [
      'the sighting is withdrawn',
      { status: 'WITHDRAWN', withdrawnAt: new Date(), statusBeforeWithdrawal: 'CONFIRMED' },
      404,
    ],
  ] as const)('should stop serving the contact when %s', async (_case, change, status) => {
    const { mine, sighting, myMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);

    await prisma.sighting.update({ where: { id: sighting }, data: change });

    const response = await contactOf(mine.ownerUserId, myMatch).expect(status);
    expectNoPersonalData(response.body, { secrets: [PHONE, EMAIL] });
  });

  it('should stop serving the contact of a report taken down', async () => {
    const { mine, myMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);

    await prisma.lostReport.update({
      where: { id: mine.id },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
    });

    expect(codeOf(await contactOf(mine.ownerUserId, myMatch).expect(409))).toBe('REPORT_NOT_OPEN');
  });

  it('should keep serving it while an archived report can still be reopened', async () => {
    const { mine, myMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);

    await prisma.lostReport.update({
      where: { id: mine.id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });

    await contactOf(mine.ownerUserId, myMatch).expect(200);
  });
});

describe('the list of a report', () => {
  const listOf = async (userId: string, reportId: string) =>
    data<OwnerMatch[]>(await call(userId, 'get', `/lost-reports/${reportId}/matches`).expect(200));

  it('should put the most alike first, and whoever has the animal before who saw it', async () => {
    const report = await world.report({ chipNumber: '941000000000009' });
    const owner = report.ownerUserId;
    const at = north(world.here, 800);
    const weak = await world.sighting({ at });
    const seen = await world.sighting({ at });
    const held = await world.sighting({
      at,
      inCustody: true,
      currentLocation: 'VET',
      phone: PHONE,
      chipNumber: '941000000000008',
      comment: 'Muy tranquilo',
    });
    const chip = await world.sighting({ at, chipNumber: '941000000000009' });
    await world.match(report.id, weak, { score: 45, explanation: undefined, pointsInPlay: 0 });
    await world.match(report.id, seen, { score: 90 });
    await world.match(report.id, held, { score: 90 });
    await world.match(report.id, chip, {
      score: 100,
      explanation: {
        minimal: false,
        matched: [],
        partial: [],
        mismatched: [],
        distanceBand: 'LT_1',
        timeBand: 'SAME_DAY',
        chip: 'SAME',
      },
    });

    const response = await call(owner, 'get', `/lost-reports/${report.id}/matches`).expect(200);
    const list = data<OwnerMatch[]>(response);

    expect(list.map((match) => match.sighting.id)).toEqual([chip, held, seen, weak]);
    expect(list[0]).toMatchObject({ score: 100, chip: 'SAME' });
    expect(list[1]!.sighting).toMatchObject({ chipLast4: '0008', comment: 'Muy tranquilo' });
    expect(list[3]).toMatchObject({ explanation: null, chip: null });
    expectNoPersonalData(response.body, {
      exactPoints: [at],
      secrets: [PHONE, '941000000000008'],
    });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('should say which pairs no longer pass the rules', async () => {
    const report = await world.report();
    const sighting = await world.sighting({
      at: north(world.here, 40_000),
      occurredAt: new Date(Date.now() - 1000 * 60 * 60 * 48),
    });
    await world.match(report.id, sighting, { origin: 'PROPOSED_BY_OWNER', score: null });

    expect(await listOf(report.ownerUserId, report.id)).toMatchObject([
      { score: null, fit: { outOfTime: true, outOfRange: true } },
    ]);
  });

  it('should drop what nobody looked at when its sighting is over, and what was withdrawn', async () => {
    const report = await world.report();
    const over = await world.sighting({ status: 'ARCHIVED' });
    const kept = await world.sighting({ status: 'ARCHIVED' });
    const gone = await world.sighting();
    const unverified = await world.sighting({
      shelterId: await world.shelter({ verified: true }),
    });
    await world.match(report.id, over);
    await world.match(report.id, kept, { status: 'UNSURE' });
    await world.match(report.id, gone, { status: 'REJECTED' });
    await world.match(report.id, unverified);
    await prisma.sighting.update({
      where: { id: gone },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date(), statusBeforeWithdrawal: 'ACTIVE' },
    });
    await prisma.verificationRequest.updateMany({
      where: { shelter: { sightings: { some: { id: unverified } } } },
      data: { status: 'REVOKED' },
    });

    const list = await listOf(report.ownerUserId, report.id);

    expect(list.map((match) => match.sighting.id)).toEqual([kept]);
  });

  it('should show the photo, the adoption and the published zone when there are any', async () => {
    const report = await world.report();
    const shelterId = await world.shelter();
    await prisma.shelter.update({ where: { id: shelterId }, data: { publicPhone: null } });
    const sighting = await world.sighting({ shelterId });
    await prisma.photo.create({
      data: {
        sightingId: sighting,
        position: 1,
        storageKey: randomUUID(),
        width: 800,
        height: 600,
        byteSize: 1000,
        sensitive: true,
      },
    });
    const matchId = await world.match(report.id, sighting);
    const accepted = await accept(report.ownerUserId, matchId);
    expect(accepted.contact).not.toHaveProperty('publicPhone');
    await prisma.sighting.update({
      where: { id: sighting },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closeCause: 'ADOPTED',
        exactLat: null,
        exactLng: null,
        publicLat: null,
        publicLng: null,
        anonymizedAt: new Date(),
      },
    });

    const [listed] = await listOf(report.ownerUserId, report.id);

    expect(listed).toMatchObject({
      fit: { outOfTime: false, outOfRange: false },
      sighting: {
        location: null,
        photo: { sensitive: true },
        adoptedVia: { shelterName: 'Refugio de prueba', publicPhone: null },
      },
    });
  });

  it('should hide what a shelter without verification holds', async () => {
    const report = await world.report();
    const shelterId = await world.shelter();
    await world.match(report.id, await world.sighting({ shelterId }));
    await prisma.verificationRequest.deleteMany({ where: { shelterId } });

    expect(await listOf(report.ownerUserId, report.id)).toEqual([]);
  });

  it('should show ten at most on a draft', async () => {
    const report = await world.report({ status: 'DRAFT', publishedAt: null });
    for (let index = 0; index < 11; index += 1) {
      await world.match(report.id, await world.sighting());
    }

    expect(await listOf(report.ownerUserId, report.id)).toHaveLength(10);
  });
});

describe('once accepted', () => {
  it('should show the other sightings that may be the same animal, without the own ones', async () => {
    const { mine, sighting, myMatch } = await twoOwners();
    const alike = await world.sighting({ at: north(world.here, 300), phone: '+34699999999' });
    await world.sighting({ at: north(world.here, 100), authorUserId: mine.ownerUserId });
    await world.sighting({ at: north(world.here, 3_000) });

    const response = await decide(mine.ownerUserId, myMatch, 'ACCEPTED').expect(200);
    const result = data<MatchDecisionResult>(response);

    expect(result.similar?.map((found) => found.id)).toEqual([alike]);
    expect(result.similar).not.toContainEqual(expect.objectContaining({ id: sighting }));
    expectNoPersonalData(result.similar, { secrets: ['+34699999999'] });
  });

  it('should not offer the colour of a collar the report says it did not wear', async () => {
    const report = await world.report({ collar: 'NO', collarColor: null });
    const matchId = await world.match(report.id, await world.sighting());

    expect((await accept(report.ownerUserId, matchId)).suggestedFields).toBeUndefined();
  });

  it('should copy into the report and the animal only what the owner picks', async () => {
    const report = await world.report({ collar: null, collarColor: null });
    await prisma.photo.create({
      data: {
        lostReportId: report.id,
        position: 1,
        storageKey: randomUUID(),
        width: 800,
        height: 600,
        byteSize: 1000,
      },
    });
    const sighting = await world.sighting({
      chipNumber: '941000000000007',
      sex: 'MALE',
      coatLength: 'SHORT',
      marks: ['LIMPS'],
      breedKey: 'beagle',
    });
    const matchId = await world.match(report.id, sighting);
    const apply = (fields: string[]) =>
      call(report.ownerUserId, 'post', `/matches/${matchId}/apply-fields`).send({ fields });

    // The whole chip number is only for who has accepted the sighting.
    expect(codeOf(await apply(['chipNumber']).expect(409))).toBe('MATCH_NOT_ACCEPTED');
    const accepted = await accept(report.ownerUserId, matchId);
    expect(accepted.suggestedFields).toEqual([
      'breedKey',
      'sex',
      'coatLength',
      'collar',
      'collarColor',
      'marks',
      'chipNumber',
    ]);
    expect(await prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } })).toMatchObject({
      chipNumber: null,
      sex: null,
    });
    for (const fields of [['size'], ['chipNumber', 'name']]) {
      expect(codeOf(await apply(fields).expect(409))).toBe('FIELD_NOT_OFFERED');
    }
    await prisma.animal.update({ where: { id: report.animalId }, data: { sex: 'FEMALE' } });

    const response = await apply(['chipNumber', 'sex', 'collarColor', 'marks']).expect(200);

    const copied = { chipNumber: '941000000000007', collar: 'YES', collarColor: 'RED' };
    expect(data(response)).toMatchObject({
      ...copied,
      sex: 'MALE',
      marks: ['LIMPS'],
      coatLength: null,
      matchCounts: { pending: 0, accepted: 1, unsure: 0 },
    });
    // What the profile already said is not overwritten.
    expect(await prisma.animal.findUniqueOrThrow({ where: { id: report.animalId } })).toMatchObject(
      { ...copied, sex: 'FEMALE' },
    );

    await prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    expect(codeOf(await apply(['coatLength']).expect(409))).toBe('REPORT_NOT_EDITABLE');
  });
});

describe('closing a report', () => {
  it('should close its matches and stop serving contacts', async () => {
    const { mine, sighting, myMatch, theirMatch } = await twoOwners();
    await accept(mine.ownerUserId, myMatch);
    const waiting = await world.match(mine.id, await world.sighting());

    await prisma.$transaction((tx) => records.close(tx, mine.id));

    expect(await statusOf(myMatch)).toBe('CLOSED');
    expect(await statusOf(waiting)).toBe('CLOSED');
    expect(await statusOf(theirMatch)).toBe('BLOCKED');
    // It decides nothing about the sightings.
    expect((await sightingOf(sighting)).status).toBe('CONFIRMED');
    expect(codeOf(await contactOf(mine.ownerUserId, myMatch).expect(409))).toBe(
      'MATCH_NOT_ACCEPTED',
    );
    expect(codeOf(await decide(mine.ownerUserId, myMatch, 'PENDING').expect(409))).toBe(
      'MATCH_CLOSED',
    );
  });
});

describe('linking by whoever reported', () => {
  const endorse = (sightingId: string, reportIds: string[]) =>
    prisma.$transaction((tx) => records.endorse(tx, sightingId, reportIds));

  it('should propose the pairs the matching had not written', async () => {
    const report = await world.report();
    const sighting = await world.sighting();

    await endorse(sighting, [report.id, report.id]);
    await endorse(sighting, [report.id]);
    await endorse(sighting, []);

    const match = await prisma.match.findFirstOrThrow({ where: { sightingId: sighting } });
    expect(match).toMatchObject({ origin: 'PROPOSED_BY_SIGHTER', status: 'PENDING', score: 100 });
    expect(keepsSightingAlive(match)).toBe(true);
    expect(await world.messages(sighting)).toEqual([
      { key: 'SIGHTING_LINKED', status: 'PENDING', to: report.ownerUserId },
    ]);
  });

  it('should not interrupt an owner who has already said no', async () => {
    const report = await world.report();
    const sighting = await world.sighting();
    await world.match(report.id, sighting, { status: 'REJECTED' });

    await endorse(sighting, [report.id]);

    expect(await world.messages(sighting)).toEqual([]);
  });

  it('should refuse whatever would not be offered, so that nobody is pestered', async () => {
    const author = await world.user();
    const sighting = await world.sighting({ authorUserId: author });
    const good = await world.report();
    const refused = [
      await world.report({ at: north(world.here, 30_000) }),
      await world.report({ species: 'CAT' }),
      await world.report({ size: 'LARGE', colors: ['WHITE'], collar: 'NO', collarColor: null }),
      await world.report({ status: 'DRAFT', publishedAt: null }),
      await world.report({ ownerUserId: author }),
    ].map((report) => report.id);

    for (const id of [...refused, randomUUID()]) {
      await expect(endorse(sighting, [good.id, id])).rejects.toMatchObject({
        code: 'REPORT_NOT_A_CANDIDATE',
      });
    }
    expect(await prisma.match.count({ where: { sightingId: sighting } })).toBe(0);
    expect(await world.messages(sighting)).toEqual([]);
  });

  it('should stop at six reports for one sighting', async () => {
    const sighting = await world.sighting();
    const ids: string[] = [];
    for (let index = 0; index < 7; index += 1) ids.push((await world.report()).id);

    await endorse(sighting, ids.slice(0, 6));

    await expect(endorse(sighting, [ids[6]!])).rejects.toMatchObject({
      code: 'REPORT_NOT_A_CANDIDATE',
    });
  });

  it('should refuse a sighting that is not active', async () => {
    const report = await world.report();
    const sighting = await world.sighting({ status: 'ARCHIVED' });

    await expect(endorse(sighting, [report.id])).rejects.toMatchObject({
      code: 'SIGHTING_NOT_AVAILABLE',
    });
  });
});

describe('deleting an account', () => {
  it('should forget what was read from a sighting left without an account at its address', async () => {
    const step = test.app.get(MatchesErasureStep);
    const email = `before-signing-up-${randomUUID()}@example.test`;
    const finder = await world.user({ email, emailVerifiedAt: new Date() });
    const { mine, sighting, myMatch } = await twoOwners({ email });
    await accept(mine.ownerUserId, myMatch);
    expect(await revealsOf(sighting)).toHaveLength(1);

    await prisma.$transaction((tx) => step.erase(tx, finder));

    expect(await revealsOf(sighting)).toEqual([]);
  });

  it('should forget the contacts it read, those read from it and its name in history', async () => {
    const step = test.app.get(MatchesErasureStep);
    const finder = await world.user();
    const { mine, sighting, myMatch } = await twoOwners({ authorUserId: finder });
    await accept(mine.ownerUserId, myMatch);
    const other = await twoOwners();
    await accept(other.mine.ownerUserId, other.myMatch);

    // The finder leaves: whoever read their number leaves no trace of it.
    await prisma.$transaction((tx) => step.erase(tx, finder));
    expect(await revealsOf(sighting)).toEqual([]);
    expect(await revealsOf(other.sighting)).toHaveLength(1);

    await prisma.$transaction((tx) => step.erase(tx, other.mine.ownerUserId));
    expect(await revealsOf(other.sighting)).toEqual([]);
    expect(
      await prisma.matchDecision.findMany({ where: { matchId: other.myMatch } }),
    ).toMatchObject([{ actorUserId: null }]);
  });
});
