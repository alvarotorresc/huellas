// A request let in while its account still existed must not write once it is gone,
// or a row would stay behind in the name of somebody who asked to be forgotten.
import { setTimeout as delay } from 'node:timers/promises';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { ReportsApp } from '../common/testing/reports-app.js';
import {
  createDraft,
  publishedReport,
  seedMatch,
  seedSighting,
} from '../common/testing/reports-fixtures.js';
import { SightingTokens } from '../sightings/sighting-tokens.js';

let harness: ReportsApp;

beforeAll(async () => {
  harness = await createReportsApp();
});
afterAll(async () => {
  await harness.close();
});

/**
 * Sends `write` in the middle of a deletion: it is authenticated before the
 * deletion commits, and can only be answered after it.
 */
async function during(deletion: (tx: Tx) => Promise<unknown>, write: () => PromiseLike<Response>) {
  let answer: PromiseLike<Response> | undefined;
  await harness.prisma.$transaction(
    async (tx) => {
      await deletion(tx);
      answer = write().then((response) => response);
      // Long enough to reach the database and wait there, if it waits at all.
      await Promise.race([answer, delay(1_000)]);
    },
    { timeout: 20_000 },
  );
  return (await answer)!;
}

type Tx = Parameters<Parameters<ReportsApp['prisma']['$transaction']>[0]>[0];

const deletionOf = (userId: string) => async (tx: Tx) => {
  await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  await tx.user.update({
    where: { id: userId },
    data: { status: 'DELETED', email: null, emailVerifiedAt: null, deletedAt: new Date() },
  });
};

describe('writing while the account is being deleted', () => {
  it('should not change an animal', async () => {
    const person = await newPerson(harness);
    const { animalId } = await createDraft(person);

    const response = await during(deletionOf(person.userId), () =>
      person.as(person.client.patch(`/api/v1/animals/${animalId}`)).send({ name: 'Nala' }),
    );

    expect(response.status).toBe(401);
    const animal = await harness.prisma.animal.findUniqueOrThrow({ where: { id: animalId } });
    expect(animal.name).toBe('Toby');
  });

  it('should not prepare a lost report', async () => {
    const person = await newPerson(harness);

    const response = await during(deletionOf(person.userId), () =>
      person
        .as(person.client.post('/api/v1/lost-reports'))
        .set('Idempotency-Key', crypto.randomUUID())
        .send({ animal: { species: 'DOG', name: 'Toby' } }),
    );

    expect(response.status).toBe(401);
    expect(await harness.prisma.lostReport.count({ where: { ownerUserId: person.userId } })).toBe(
      0,
    );
  });

  it('should not edit a sighting of the account', async () => {
    const person = await newPerson(harness);
    const id = await seedSighting(harness, { authorUserId: person.userId });

    const response = await during(deletionOf(person.userId), () =>
      person.as(person.client.patch(`/api/v1/sightings/${id}`)).send({ comment: 'Cojea' }),
    );

    expect(response.status).toBe(401);
    const sighting = await harness.prisma.sighting.findUniqueOrThrow({ where: { id } });
    expect(sighting.comment).toBeNull();
  });

  it('should not write back onto a sighting erased while the edit was on its way', async () => {
    const id = await seedSighting(harness);
    const token = harness.app.get(SightingTokens).session(id);
    const erasure = async (tx: Tx) => {
      await tx.sighting.update({
        where: { id },
        data: { anonymizedAt: new Date(), exactLat: null, exactLng: null },
      });
    };

    const response = await during(erasure, () =>
      harness
        .client()
        .put(`/api/v1/sightings/${id}/photo`)
        .set('X-Sighting-Token', token)
        .attach('photo', Buffer.from('image of the patio'), 'photo.jpg'),
    );

    expect(response.status).toBe(404);
    expect(await harness.prisma.photo.count({ where: { sightingId: id } })).toBe(0);
  });

  it('should not record a decision about a match', async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    const matchId = await seedMatch(harness, report.id, await seedSighting(harness));

    const response = await during(deletionOf(owner.userId), () =>
      owner.as(owner.client.post(`/api/v1/matches/${matchId}/decision`)).send({ status: 'UNSURE' }),
    );

    expect(response.status).toBe(401);
    expect(await harness.prisma.matchDecision.count({ where: { matchId } })).toBe(0);
  });
});
