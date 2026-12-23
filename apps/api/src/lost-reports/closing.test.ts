import { randomUUID } from 'node:crypto';
import { criticalDedupeKey, NOTIFICATION_TEXTS } from '@huellas/shared';
import type { OwnerLostReport } from '@huellas/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { Person, ReportsApp } from '../common/testing/reports-app.js';
import {
  dataOf,
  publishedReport,
  completeDraft,
  createDraft,
  seedMatch,
  seedSighting,
} from '../common/testing/reports-fixtures.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { Prisma } from '../generated/prisma/client.js';

let harness: ReportsApp;

beforeAll(async () => {
  harness = await createReportsApp();
});
afterAll(async () => {
  await harness.close();
});
beforeEach(() => {
  harness.outbox.length = 0;
  harness.cancelled.length = 0;
});

const close = (person: Person, id: string, body: object = { reason: 'FOUND' }) =>
  person.as(person.client.post(`/api/v1/lost-reports/${id}/close`)).send(body);

const statusOf = async (id: string) =>
  (await harness.prisma.sighting.findUniqueOrThrow({ where: { id } })).status;
const matchStatuses = async (lostReportId: string) =>
  (await harness.prisma.match.findMany({ where: { lostReportId }, select: { status: true } })).map(
    (match) => match.status,
  );
const animalStatus = async (id: string) =>
  (await harness.prisma.animal.findUniqueOrThrow({ where: { id } })).status;
const thanks = () => harness.outbox.filter((message) => message.key === 'REPORT_CLOSED_THANKS');
const thanked = () => thanks().map((message) => message.recipient);
const errorCode = (response: { body: unknown }) =>
  (response.body as { error: { code: string } }).error.code;

/** A sighting linked to the report, as its author or the owner left the match. */
async function linked(
  report: OwnerLostReport,
  match: Partial<Prisma.MatchUncheckedCreateInput>,
  sighting: Parameters<typeof seedSighting>[1] = {},
): Promise<string> {
  const id = await seedSighting(harness, sighting);
  await seedMatch(harness, report.id, id, match);
  return id;
}

const accepted = async (report: OwnerLostReport) => {
  const id = await seedSighting(harness);
  const matchId = await seedMatch(harness, report.id, id, { status: 'ACCEPTED' });
  await harness.prisma.sighting.update({ where: { id }, data: { status: 'CONFIRMED' } });
  return { id, matchId };
};

describe('closing a report', () => {
  it('should put away what was found and what its finder linked, and leave the rest', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    const elsewhere = await publishedReport(await newPerson(harness));
    const author = await newPerson(harness);

    const confirmed = await accepted(report);
    const bySighter = await linked(report, { origin: 'PROPOSED_BY_SIGHTER' });
    const unsure = await linked(report, { status: 'UNSURE' }, { authorUserId: author.userId });
    const withdrawn = await linked(
      report,
      { origin: 'PROPOSED_BY_SIGHTER' },
      { status: 'WITHDRAWN', statusBeforeWithdrawal: 'ACTIVE' },
    );
    const endorsed = await linked(report, { endorsedBySighterAt: new Date() });
    const untouched = await linked(report, { origin: 'SUGGESTED' });
    const rejected = await linked(report, { status: 'REJECTED', origin: 'PROPOSED_BY_SIGHTER' });
    const shared = await linked(report, { origin: 'PROPOSED_BY_SIGHTER' });
    await seedMatch(harness, elsewhere.id, shared, { origin: 'PROPOSED_BY_SIGHTER' });
    const elsewhereOnlySuggested = await linked(report, { origin: 'PROPOSED_BY_SIGHTER' });
    await seedMatch(harness, elsewhere.id, elsewhereOnlySuggested, { origin: 'SUGGESTED' });

    const response = await close(owner, report.id, {
      reason: 'FOUND',
      resolvingMatchId: confirmed.matchId,
    }).expect(200);

    expect(dataOf<OwnerLostReport>(response)).toMatchObject({
      status: 'CLOSED',
      closeReason: 'FOUND',
    });
    expect(await statusOf(confirmed.id)).toBe('ARCHIVED');
    expect(await statusOf(bySighter)).toBe('ARCHIVED');
    // The doubt of the owner alone never takes a sighting away from the others.
    expect(await statusOf(unsure)).toBe('ACTIVE');
    expect(await statusOf(endorsed)).toBe('ARCHIVED');
    expect(await statusOf(untouched)).toBe('ACTIVE');
    expect(await statusOf(rejected)).toBe('ACTIVE');
    expect(await statusOf(withdrawn)).toBe('WITHDRAWN');
    expect(thanked()).not.toContainEqual({ sightingId: withdrawn });
    expect(await statusOf(shared)).toBe('ACTIVE');
    expect(await statusOf(elsewhereOnlySuggested)).toBe('ARCHIVED');
    expect(new Set(await matchStatuses(report.id))).toEqual(new Set(['CLOSED']));
    expect(await animalStatus(report.animalId)).toBe('AT_HOME');
    expect(thanked()).toEqual(
      expect.arrayContaining([
        { sightingId: confirmed.id },
        { sightingId: bySighter },
        { userId: author.userId },
        { sightingId: endorsed },
        { sightingId: shared },
        { sightingId: elsewhereOnlySuggested },
      ]),
    );
    expect(thanked()).toHaveLength(6);
    expect(thanks().every((message) => message.params?.variant === 'found')).toBe(true);
    expect(harness.cancelled).toContain(criticalDedupeKey(owner.userId, report.id, confirmed.id));
    expect(
      (await harness.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } }))
        .resolvingMatchId,
    ).toBe(confirmed.matchId);
  });

  it('should tell those who helped, without cheer, when it closes for another reason', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    await linked(report, { origin: 'PROPOSED_BY_SIGHTER' });

    await close(owner, report.id, { reason: 'OTHER' }).expect(200);

    expect(await animalStatus(report.animalId)).toBe('UNRESOLVED');
    expect(thanks().map((message) => message.params?.variant)).toEqual(['other']);
    const { title, body } = NOTIFICATION_TEXTS.es.REPORT_CLOSED_THANKS.other;
    expect(`${title} ${body}`).not.toMatch(/casa|encontrad|aparecid|suyos|!/i);
  });

  it('should thank once whoever helped with and without their account', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    const author = await newPerson(harness);
    const without = await linked(report, { origin: 'PROPOSED_BY_SIGHTER' });
    await harness.prisma.sightingContact.create({
      data: {
        sightingId: without,
        emailCiphertext: Buffer.from('never read here'),
        emailDigest: harness.app.get<ContactCrypto>(CONTACT_CRYPTO).digest(author.session.email),
        keyVersion: 1,
      },
    });
    await linked(report, { origin: 'PROPOSED_BY_SIGHTER' }, { authorUserId: author.userId });

    await close(owner, report.id).expect(200);

    expect(thanks()).toHaveLength(1);
  });

  it('should close once when asked twice at once', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    await linked(report, { origin: 'PROPOSED_BY_SIGHTER' });

    const responses = await Promise.all([close(owner, report.id), close(owner, report.id)]);
    const retry = await close(owner, report.id).expect(200);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(dataOf<OwnerLostReport>(retry).status).toBe('CLOSED');
    expect(thanks()).toHaveLength(1);
  });

  it('should keep the first of two different answers given at once', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    await linked(report, { origin: 'PROPOSED_BY_SIGHTER' });

    const responses = await Promise.all([
      close(owner, report.id, { reason: 'FOUND' }),
      close(owner, report.id, { reason: 'OTHER' }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(errorCode(responses.find((response) => response.status === 409)!)).toBe(
      'REPORT_NOT_OPEN',
    );
    const row = await harness.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(await animalStatus(report.animalId)).toBe(
      row.closeReason === 'FOUND' ? 'AT_HOME' : 'UNRESOLVED',
    );
    expect(thanks()).toHaveLength(1);
  });

  it('should refuse a resolving match that was not accepted or is of another report', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    const elsewhere = await publishedReport(await newPerson(harness));
    const foreign = await accepted(elsewhere);
    const sighting = await seedSighting(harness);
    const pending = await seedMatch(harness, report.id, sighting);

    for (const resolvingMatchId of [pending, foreign.matchId, randomUUID()]) {
      await close(owner, report.id, { reason: 'FOUND', resolvingMatchId }).expect(400);
    }

    expect(
      (await harness.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } })).status,
    ).toBe('OPEN');
  });

  it('should only close an open report', async () => {
    const owner = await newPerson(harness);
    const draft = await createDraft(owner);

    const response = await close(owner, draft.id).expect(409);

    expect(errorCode(response)).toBe('REPORT_NOT_OPEN');
  });
});

describe('deleting the account', () => {
  it('should close without cheer, then leave nothing that names the person', async () => {
    const owner = await newPerson(harness);
    // Letters only: eight digits in a row would be refused as a phone number.
    const animalName = `Toby-${randomUUID()
      .slice(0, 8)
      .replace(/\d/g, (digit) => 'ghijklmnop'[Number(digit)]!)}`;
    const report = await publishedReport(owner, {
      name: animalName,
      chipNumber: '941000000000009',
    });
    const closed = await publishedReport(owner);
    await close(owner, closed.id).expect(200);
    const draft = await completeDraft(owner);
    await owner.client.reauthenticate(owner.session);
    await owner
      .as(owner.client.put(`/api/v1/lost-reports/${report.id}/owner-phone`))
      .send({ phone: '+34612000111' })
      .expect(204);
    const helper = await linked(report, {
      status: 'UNSURE',
      origin: 'PROPOSED_BY_SIGHTER',
    });
    harness.outbox.length = 0;

    await owner.as(owner.client.delete('/api/v1/me')).send({}).expect(204);

    const rows = await harness.prisma.lostReport.findMany({ where: { animalId: report.animalId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: 'CLOSED',
      closeReason: 'OTHER',
      ownerUserId: null,
      name: null,
      chipNumber: null,
      exactLat: null,
      areaLabel: null,
      ownerPhoneCiphertext: null,
    });
    expect(rows[0]!.publicLat).not.toBeNull();
    expect(await harness.prisma.photo.count({ where: { lostReportId: report.id } })).toBe(0);
    expect(await harness.prisma.lostReport.count({ where: { id: draft.id } })).toBe(0);
    expect(await harness.prisma.animal.count({ where: { id: draft.animalId } })).toBe(0);
    expect(await statusOf(helper)).toBe('ARCHIVED');
    expect(await animalStatus(report.animalId)).toBe('UNRESOLVED');
    expect(thanks().map((message) => message.params?.variant)).toEqual(['other']);

    const [dump] = await harness.prisma.$queryRaw<{ text: string }[]>`
      SELECT coalesce(string_agg(row_to_json(r)::text, ' '), '') AS text
      FROM lost_reports r WHERE r.id = ${report.id}::uuid`;
    for (const secret of [animalName, '941000000000009', '612000111', '38.91612']) {
      expect(dump!.text).not.toContain(secret);
    }
  });
});
