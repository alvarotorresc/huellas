import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness } from '../auth/testing/app.js';
import type { Harness, Session } from '../auth/testing/app.js';

const bearer = { type: 'bearer' } as const;

describe('the own profile', { timeout: 30_000 }, () => {
  let harness: Harness;
  let session: Session;

  beforeAll(async () => {
    harness = await createHarness();
    session = await harness.client().signIn();
  });
  afterAll(async () => {
    await harness.close();
  });

  const get = () => harness.client().get('/api/v1/me').auth(session.token, bearer);
  const patch = (payload: object) =>
    harness.client().patch('/api/v1/me').auth(session.token, bearer).send(payload);

  it('should start with the defaults', async () => {
    const response = await get().expect(200);

    expect(response.body).toEqual({
      data: {
        id: session.userId,
        email: session.email,
        locale: 'es',
        countryCode: 'ES',
        emailOptIn: true,
        quietHours: null,
        zoneAlertDailyCap: 3,
        preferences: { reportUpdates: true, reportReminders: true, quietDigest: true },
        isAdmin: false,
        shelters: [],
      },
    });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('should change only what is sent', async () => {
    await patch({
      emailOptIn: false,
      quietHours: { startMinute: 1380, endMinute: 480 },
      zoneAlertDailyCap: 10,
      preferences: { reportReminders: false },
    }).expect(200);
    const response = await patch({ locale: 'es' }).expect(200);

    expect(response.body).toMatchObject({
      data: {
        emailOptIn: false,
        quietHours: { startMinute: 1380, endMinute: 480 },
        zoneAlertDailyCap: 10,
        preferences: { reportUpdates: true, reportReminders: false, quietDigest: true },
      },
    });
    const cleared = await patch({ quietHours: null }).expect(200);
    expect(cleared.body).toMatchObject({ data: { quietHours: null } });
  });

  it.each([
    [{ email: 'other@example.test' }],
    [{ isAdmin: true }],
    [{ countryCode: 'PT' }],
    [{ locale: 'fr' }],
    [{ zoneAlertDailyCap: 11 }],
    [{ quietHours: { startMinute: 60, endMinute: 60 } }],
    [{ preferences: { marketing: true } }],
  ])('should refuse %j', async (payload) => {
    const response = await patch(payload).expect(400);

    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('should list the shelters the account runs', async () => {
    const shelter = await harness.prisma.shelter.create({
      data: {
        name: 'Refuge',
        kind: 'RESCUE',
        address: 'Invented street 1',
        lat: 37.38,
        lng: -5.99,
        publicEmail: 'refuge@example.test',
        members: {
          create: { userId: session.userId, status: 'ACTIVE', joinedAt: new Date() },
        },
      },
    });

    const response = await get().expect(200);

    expect(response.body).toMatchObject({
      data: {
        shelters: [{ id: shelter.id, name: 'Refuge', status: 'ACTIVE', verification: null }],
      },
    });
    await harness.prisma.shelter.delete({ where: { id: shelter.id } });
  });
});
