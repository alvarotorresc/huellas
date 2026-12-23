// What the privacy tests repeat: an owner publishing a report through the API, and
// a log of answers in which only what differs from one run to another is blanked.
import { randomUUID } from 'node:crypto';
import type { LatLng, OwnerLostReport } from '@huellas/shared';
import type { Visitor } from '../../src/sightings/testing/world.js';

export const data = <T>(response: { body: unknown }) => (response.body as { data: T }).data;

/** A draft with a photo, published. */
export async function publishReport(
  owner: Visitor,
  at: LatLng,
  changes: object,
  { phone }: { phone?: string } = {},
): Promise<OwnerLostReport> {
  const { name = 'Toby', ...rest } = changes as { name?: string };
  const draft = data<OwnerLostReport>(
    await owner
      .send('post', '/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animal: { species: 'DOG', name } })
      .expect(201),
  );
  await owner
    .send('patch', `/lost-reports/${draft.id}`)
    .send({ location: { ...at, source: 'DEVICE' }, ...rest })
    .expect(200);
  await owner
    .send('post', `/lost-reports/${draft.id}/photos`)
    .set('Idempotency-Key', randomUUID())
    .attach('file', Buffer.from(`image ${randomUUID()}`), 'toby.jpg')
    .expect(201);
  if (phone) {
    await owner.send('put', `/lost-reports/${draft.id}/owner-phone`).send({ phone }).expect(204);
  }
  return data<OwnerLostReport>(
    await owner
      .send('post', `/lost-reports/${draft.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .expect(200),
  );
}

const UUID = /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/g;
const CODE = /H-[2-9A-HJKMNP-Z]{5,6}/g;
const INSTANT = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g;

/** The answers of one telling, comparable with those of another. */
export class AnswerLog {
  private answers: string[] = [];
  /** Identifiers and codes by the order in which they first appear. */
  private readonly names = new Map<string, string>();

  private named(value: string, kind: string): string {
    const known = this.names.get(value) ?? `${kind}-${this.names.size}`;
    this.names.set(value, known);
    return known;
  }

  /** `ownPlace`: the answer to the author, who may read back the place they gave. */
  add(
    label: string,
    response: { status: number; body: unknown },
    { ownPlace = false }: { ownPlace?: boolean } = {},
  ): void {
    const body = JSON.stringify(response.body, (key, value: unknown) => {
      if (key === 'sightingToken') return 'token';
      if (ownPlace && key === 'exactLocation') return 'own';
      return value;
    })
      .replace(UUID, (value) => this.named(value, 'id'))
      .replace(CODE, (value) => this.named(value, 'code'))
      .replace(INSTANT, 'instant')
      .replace(/signature=[\w-]+/g, 'signature')
      .replace(/expires=\d+/g, 'expires');
    this.answers.push(`${label} ${response.status} ${body}`);
  }

  take(): string[] {
    const taken = this.answers;
    this.answers = [];
    return taken;
  }
}
