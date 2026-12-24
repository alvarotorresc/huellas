// The thanks of a closed report through the real outbox, which refuses a message
// that is not complete.
import { criticalDedupeKey } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { ReportsApp } from '../common/testing/reports-app.js';
import { publishedReport, seedMatch, seedSighting } from '../common/testing/reports-fixtures.js';

let harness: ReportsApp;

beforeAll(async () => {
  harness = await createReportsApp({ realNotifications: true });
});
afterAll(async () => {
  await harness.close();
});

async function sightingWithEmail(): Promise<string> {
  const id = await seedSighting(harness);
  const crypto = harness.app.get<ContactCrypto>(CONTACT_CRYPTO);
  const email = 'javi@example.test';
  const { data, keyVersion } = crypto.encrypt(email, `sighting_contacts:${id}:email_ciphertext`);
  await harness.prisma.sightingContact.create({
    data: {
      sightingId: id,
      emailCiphertext: data,
      emailDigest: crypto.digest(email),
      keyVersion,
    },
  });
  return id;
}

describe('closing a report with the real outbox', () => {
  it.each([
    ['FOUND', 'found'],
    ['OTHER', 'other'],
  ])('should queue thanks worded for %s and cancel what was waiting', async (reason, variant) => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    const sighting = await sightingWithEmail();
    await seedMatch(harness, report.id, sighting, { origin: 'PROPOSED_BY_SIGHTER' });
    const waiting = criticalDedupeKey(owner.userId, report.id, sighting);
    await harness.prisma.notification.create({
      data: {
        key: 'STRONG_MATCH',
        critical: true,
        channel: 'EMAIL',
        recipientUserId: owner.userId,
        entityType: 'SIGHTING',
        entityId: sighting,
        params: {},
        dedupeKey: waiting,
        notBefore: new Date(Date.now() + 60_000),
      },
    });

    await owner
      .as(owner.client.post(`/api/v1/lost-reports/${report.id}/close`))
      .send({ reason })
      .expect(200);

    const queued = await harness.prisma.notification.findMany({ where: { entityId: report.id } });
    expect(queued).toMatchObject([
      {
        key: 'REPORT_CLOSED_THANKS',
        channel: 'EMAIL',
        recipientSightingId: sighting,
        params: { variant },
      },
    ]);
    expect(
      await harness.prisma.notification.findFirst({ where: { dedupeKey: waiting } }),
    ).toMatchObject({ status: 'CANCELLED' });
  });
});
