// What one account can put in front of the administrator, and link by hand, is
// bounded, and the bound is its own: nobody else's is touched.
import { randomUUID } from 'node:crypto';
import type { MatchDecisionResult } from '@huellas/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CAPTCHA_CONFIG } from '../../src/captcha/captcha.service.js';
import { QUOTAS } from '../../src/rate-limit/index.js';
import { createWorld, dataOf, errorOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { ALL_DOG, lose, NEARBY } from '../shelters/kit.js';

let world: World;

beforeAll(async () => {
  const cheap = { minCounter: 1, maxCounter: 20, ttlSeconds: 600 };
  world = await createWorld('limits_queue', [[CAPTCHA_CONFIG, cheap]]);
});
afterAll(async () => {
  await world.close();
});
afterEach(() => {
  vi.useRealTimers();
});

const person = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`);

/** Too far from the reports of these stories to be suggested to them. */
const FAR_AWAY = { lat: 39.4702, lng: -0.3768 };

/** Kept by somebody who left a phone: nobody can ask them by email. */
async function phoneOnly(place = NEARBY): Promise<string> {
  const response = await person('keeper').report(
    {
      species: 'DOG',
      inCustody: true,
      currentLocation: 'HOME',
      location: { ...place, source: 'DEVICE' },
      occurredAt: hoursAgo(2),
      colors: ['BROWN'],
      size: 'MEDIUM',
      contact: { phone: '+34600123987' },
    },
    await picture(),
  );
  expect(response.status).toBe(201);
  return dataOf<{ sighting: { id: string } }>(response).sighting.id;
}

async function link(owner: Person, reportId: string, sightingId: string) {
  return owner
    .post(`/lost-reports/${reportId}/matches`)
    .send({ sightingId, acknowledgeMismatch: true });
}

async function ask(owner: Person, reportId: string, sightingId: string) {
  const { id } = dataOf<{ id: string }>(await link(owner, reportId, sightingId));
  return owner.post(`/matches/${id}/decision`).send({ status: 'ACCEPTED' });
}

describe('contacts that only the administrator can decide', () => {
  it('take a few places of the queue for one account, and no more', async () => {
    const greedy = await person('greedy').signUp();
    const report = await lose(greedy, { ...ALL_DOG, name: 'Toby' });
    const free = 2;
    for (let i = 0; i < free + QUOTAS.reviewsWaitingPerAccount; i += 1) {
      const response = await ask(greedy, report.id, await phoneOnly());
      expect(response.status).toBe(200);
      if (i >= free) {
        expect(dataOf<MatchDecisionResult>(response).match.contactRequest?.state).toBe(
          'UNDER_REVIEW',
        );
      }
    }

    // The day of the account is spent by then; the next one the queue still holds them.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 26 * 60 * 60_000 });
    const refused = await ask(greedy, report.id, await phoneOnly());

    expect([refused.status, errorOf(refused).code]).toEqual([429, 'ACCEPT_LIMIT_REACHED']);
  });
});

describe('links made by hand', () => {
  it('are a few a day for an account, counting only new ones', async () => {
    const owner = await person('linker').signUp();
    const report = await lose(owner, { ...ALL_DOG, name: 'Toby' });
    const sighting = await phoneOnly(FAR_AWAY);
    for (let i = 0; i < 3; i += 1)
      expect((await link(owner, report.id, sighting)).status).toBe(200);

    const where = { bucket: 'manual-link' };
    const [hit, ...more] = await world.prisma.rateLimitHit.findMany({ where });
    expect(more).toEqual([]);
    // As if all but one of the day had been used.
    const { bucket, subjectHash } = hit!;
    await world.prisma.rateLimitHit.createMany({
      data: Array.from({ length: 18 }, () => ({ bucket, subjectHash })),
    });
    expect((await link(owner, report.id, await phoneOnly(FAR_AWAY))).status).toBe(200);
    const refused = await link(owner, report.id, await phoneOnly(FAR_AWAY));

    expect([refused.status, errorOf(refused).code]).toEqual([429, 'TOO_MANY_REQUESTS']);
    // A link already made still answers.
    expect((await link(owner, report.id, sighting)).status).toBe(200);
  });
});
