// Reports and sightings as the tests need them: reports made through the API,
// sightings written as their module would leave them.
import { randomUUID } from 'node:crypto';
import type { OwnerLostReport } from '@huellas/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { publicPoint } from '../public-point.js';
import type { Person, ReportsApp } from './reports-app.js';

// Away from the places other tests use: they share the database and count what is near.
/** A street in Mérida, and a point of Paris for what is outside the country. */
export const HOME = { lat: 38.91612, lng: -6.34366 };
export const PARIS = { lat: 48.8566, lng: 2.3522 };

export const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);

export const dataOf = <T>(response: { body: unknown }) => (response.body as { data: T }).data;

export async function createDraft(person: Person, body?: object): Promise<OwnerLostReport> {
  const response = await person
    .as(person.client.post('/api/v1/lost-reports'))
    .set('Idempotency-Key', randomUUID())
    .send(body ?? { animal: { species: 'DOG', name: 'Toby' } })
    .expect(201);
  return dataOf<OwnerLostReport>(response);
}

export const completion = (at: { lat: number; lng: number } = HOME) => ({
  colors: ['BROWN', 'WHITE'],
  size: 'MEDIUM',
  location: { ...at, source: 'DEVICE' },
  areaLabel: 'Triana, Sevilla',
  lostAt: hoursAgo(5).toISOString(),
});

export function addPhoto(person: Person, reportId: string, key = randomUUID()) {
  return person
    .as(person.client.post(`/api/v1/lost-reports/${reportId}/photos`))
    .set('Idempotency-Key', key)
    .attach('file', Buffer.from(`image ${randomUUID()}`), 'toby.jpg');
}

export function publish(person: Person, reportId: string, key: string = randomUUID()) {
  return person
    .as(person.client.post(`/api/v1/lost-reports/${reportId}/publish`))
    .set('Idempotency-Key', key);
}

/** A draft with everything a publication asks for. */
export async function completeDraft(
  person: Person,
  changes: object = {},
  body?: object,
): Promise<OwnerLostReport> {
  const draft = await createDraft(person, body);
  await person
    .as(person.client.patch(`/api/v1/lost-reports/${draft.id}`))
    .send({ ...completion(), ...changes })
    .expect(200);
  await addPhoto(person, draft.id).expect(201);
  return draft;
}

export async function publishedReport(
  person: Person,
  changes: object = {},
  body?: object,
): Promise<OwnerLostReport> {
  const draft = await completeDraft(person, changes, body);
  return dataOf<OwnerLostReport>(await publish(person, draft.id).expect(200));
}

export async function seedSighting(
  harness: ReportsApp,
  data: Partial<Prisma.SightingUncheckedCreateInput> & { at?: { lat: number; lng: number } } = {},
): Promise<string> {
  const { at = HOME, ...row } = data;
  const zone = publicPoint(at);
  const { id } = await harness.prisma.sighting.create({
    data: {
      species: 'DOG',
      inCustody: false,
      occurredAt: hoursAgo(2),
      exactLat: at.lat,
      exactLng: at.lng,
      publicLat: zone.lat,
      publicLng: zone.lng,
      locationSource: 'DEVICE',
      areaLabel: 'Triana',
      ...row,
    },
  });
  return id;
}

export async function seedMatch(
  harness: ReportsApp,
  lostReportId: string,
  sightingId: string,
  data: Partial<Prisma.MatchUncheckedCreateInput> = {},
): Promise<string> {
  const { id } = await harness.prisma.match.create({
    data: { lostReportId, sightingId, origin: 'SUGGESTED', ...data },
  });
  return id;
}
