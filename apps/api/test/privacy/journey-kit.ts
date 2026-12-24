// Steps over the whole application that several privacy tests repeat: somebody who
// saw a dog, an owner with a report that looks like it, and the links of the emails.
import { randomUUID } from 'node:crypto';
import type { LatLng } from '@huellas/shared';
import { dataOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';

export const PLACE = { lat: 38.91612, lng: -6.34366 };

const TRAITS = {
  colors: ['BROWN', 'WHITE'],
  size: 'MEDIUM',
  sex: 'MALE',
  coatLength: 'SHORT',
  collar: 'YES',
  collarColor: 'BLACK',
};

/** The same person, writing from another network. */
export const at = <T extends Person>(person: T, address: string): T => {
  (person as unknown as { ip: string }).ip = address;
  return person;
};

const ok = <T extends { status: number; body: unknown }>(response: T, status: number): T => {
  if (response.status !== status) {
    throw new Error(`expected ${status}, got ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response;
};

export interface Seen {
  person: Person;
  id: string;
  token: string;
}

/** Somebody who saw the dog, with or without an account. */
export async function sighting(
  world: World,
  contact: { phone?: string; email?: string } | null,
  { place = PLACE, account, extra = {} }: { place?: LatLng; account?: Person; extra?: object } = {},
): Promise<Seen> {
  const person = account ?? world.person(`finder-${randomUUID().slice(0, 8)}`);
  const response = ok(
    await person.report({
      species: 'DOG',
      inCustody: false,
      location: { ...place, source: 'DEVICE' },
      occurredAt: hoursAgo(1),
      ...TRAITS,
      ...(contact && { contact }),
      ...extra,
    }),
    201,
  );
  const data = dataOf<{ sighting: { id: string }; sightingToken: string }>(response);
  return { person, id: data.sighting.id, token: data.sightingToken };
}

/** A published report of a dog that looks like the sightings above. */
export async function publish(
  owner: Person,
  {
    place = PLACE,
    name = 'Toby',
    phone,
    extra = {},
  }: { place?: LatLng; name?: string; phone?: string; extra?: object } = {},
): Promise<{ id: string; code: string }> {
  const draft = dataOf<{ id: string }>(
    ok(
      await owner
        .post('/lost-reports')
        .set('Idempotency-Key', randomUUID())
        .send({ animal: { species: 'DOG', name, ...TRAITS } }),
      201,
    ),
  );
  ok(
    await owner.patch(`/lost-reports/${draft.id}`).send({
      location: { ...place, source: 'DEVICE' },
      areaLabel: 'Centro',
      lostAt: hoursAgo(5),
      ...extra,
    }),
    200,
  );
  ok(
    await owner
      .post(`/lost-reports/${draft.id}/photos`)
      .set('Idempotency-Key', randomUUID())
      .attach('file', await picture(), 'toby.jpg'),
    201,
  );
  if (phone) ok(await owner.put(`/lost-reports/${draft.id}/owner-phone`).send({ phone }), 204);
  return dataOf<{ id: string; code: string }>(
    ok(
      await owner.post(`/lost-reports/${draft.id}/publish`).set('Idempotency-Key', randomUUID()),
      200,
    ),
  );
}

export interface Listed {
  id: string;
  status: string;
  sighting: { id: string };
}

export const matches = async (owner: Person, reportId: string) =>
  dataOf<Listed[]>(ok(await owner.get(`/lost-reports/${reportId}/matches`), 200));

export async function matchOf(owner: Person, reportId: string, sightingId: string) {
  const found = (await matches(owner, reportId)).find((m) => m.sighting.id === sightingId);
  if (!found) throw new Error('no match for that sighting');
  return found.id;
}

export const decide = (owner: Person, matchId: string, status = 'ACCEPTED') =>
  owner.post(`/matches/${matchId}/decision`).send({ status });

export interface Decision {
  contact?: { phone?: string; email?: string };
  match: { status: string; contactRequest?: { state: string } };
}

/** What "it is mine" hands over: the phone or email of whoever saw it, or nothing. */
export async function accept(owner: Person, reportId: string, sightingId: string) {
  const response = await decide(owner, await matchOf(owner, reportId, sightingId));
  const data = response.status === 200 ? dataOf<Decision>(response) : undefined;
  return { status: response.status, ...data };
}

export const close = (owner: Person, reportId: string, body: object) =>
  owner.post(`/lost-reports/${reportId}/close`).send(body);

let phones = 600_000_000;
export const nextPhone = () => `+34${++phones}`;
export const anEmail = () => `seen-${randomUUID()}@example.test`;

/** The token of the last link for a finder found in some emails. */
export const linkToken = (mails: { text: string }[]) =>
  mails
    .map((mail) => /\/e#(c\.[\w.-]+)/.exec(mail.text)?.[1])
    .filter(Boolean)
    .at(-1);

export const undo = (person: Person, token: string) =>
  person.post('/contact-requests/undo').send({ token });

export const answer = (person: Person, token: string, grant: boolean) =>
  person.post('/contact-requests/answer').send({ token, grant });
