// The things the stories about shelters do again and again: an administrator with
// its second factor, a verified shelter and what its members publish. Everything
// goes through the routes; only the role of administrator is set by hand, as the
// deployment does.
import { randomUUID } from 'node:crypto';
import type {
  OwnerLostReport,
  ShelterSighting,
  ShelterTransfer,
  Verification,
  VerificationRequestInput,
} from '@huellas/shared';
import { Secret, TOTP } from 'otpauth';
import { codeIn, dataOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';

/** A point of Zaragoza, and another one five kilometres south. */
export const REFUGE = { lat: 41.6561, lng: -0.8773 };
export const NEARBY = { lat: 41.6111, lng: -0.8773 };

export const application = (
  changes: Partial<VerificationRequestInput> = {},
): VerificationRequestInput => ({
  organisationName: 'Refugio Ribera',
  organisationKind: 'SANCTUARY',
  taxId: 'G99887766',
  address: 'Camino de la Ribera 4, Zaragoza',
  location: REFUGE,
  contactEmail: 'hola@ribera.example',
  contactPhone: '+34976000111',
  website: 'https://ribera.example',
  socialLinks: ['https://social.example/ribera'],
  ...changes,
});

/** The one administrator, signed in with the second factor passed. */
export async function administrator(world: World): Promise<Person> {
  const person = await world.person('admin').signUp();
  await world.prisma.user.update({ where: { email: person.email }, data: { isAdmin: true } });
  await reauthenticate(world, person);
  const enrolled = await person.post('/admin/second-factor/enroll').expect(200);
  const { otpauthUri } = dataOf<{ otpauthUri: string }>(enrolled);
  const secret = new URL(otpauthUri).searchParams.get('secret')!;
  const totp = new TOTP({ secret: Secret.fromBase32(secret) });
  await person.post('/admin/second-factor/confirm').send({ code: totp.generate() }).expect(204);
  return person;
}

/** Proves who they are again, as the sensitive actions ask. Nothing else may be waiting. */
export async function reauthenticate(world: World, person: Person): Promise<void> {
  await person.post('/auth/reauth/code').expect(202);
  const code = codeIn(await world.deliver());
  await person.post('/auth/reauth/verify').send({ code }).expect(204);
}

export function askToBeShelter(person: Person, changes: Partial<VerificationRequestInput> = {}) {
  return person
    .post('/verification-requests')
    .set('Idempotency-Key', randomUUID())
    .send(application(changes));
}

/** Asked by `founder` and approved by the administrator. */
export async function foundShelter(
  world: World,
  admin: Person,
  founder: Person,
  changes: Partial<VerificationRequestInput> = {},
): Promise<{ shelterId: string; requestId: string }> {
  const asked = dataOf<Verification>(await askToBeShelter(founder, changes).expect(201));
  const approved = dataOf<Verification>(
    await admin
      .post(`/admin/verification-requests/${asked.id}/approve`)
      .send({ version: asked.version })
      .expect(200),
  );
  await world.deliver();
  return { shelterId: approved.shelterId!, requestId: asked.id };
}

/** What a member is shown about a transfer, which a yes sends back. */
export async function transferVersion(
  member: Person,
  shelterId: string,
  transferId: string,
): Promise<string> {
  const listed = await member.get(`/shelters/${shelterId}/transfers`).expect(200);
  return dataOf<ShelterTransfer[]>(listed).find(({ id }) => id === transferId)!.version;
}

/** `invitee` joins, invited by a member who has just proven who they are. */
export async function join(
  world: World,
  member: Person,
  shelterId: string,
  invitee: Person,
): Promise<string> {
  await reauthenticate(world, member);
  const invited = await member
    .post(`/shelters/${shelterId}/members`)
    .send({ email: invitee.email })
    .expect(201);
  const { id } = dataOf<{ id: string }>(invited);
  await invitee.post(`/member-invitations/${id}/accept`).expect(200);
  await world.deliver();
  return id;
}

export const found = (changes: object = {}) => ({
  species: 'DOG',
  location: { ...NEARBY, source: 'DEVICE' },
  areaLabel: 'La Cartuja',
  occurredAt: hoursAgo(3),
  colors: ['BROWN'],
  size: 'MEDIUM',
  coatLength: 'SHORT',
  collar: 'NO',
  ...changes,
});

export function publishIn(
  member: Person,
  shelterId: string,
  data: object = found(),
  photo?: Buffer,
  key: string = randomUUID(),
) {
  const test = member
    .post(`/shelters/${shelterId}/sightings`)
    .set('Idempotency-Key', key)
    .field('data', JSON.stringify(data));
  return photo ? test.attach('photo', photo, 'photo.jpg') : test;
}

export async function takenIn(
  member: Person,
  shelterId: string,
  changes: object = {},
): Promise<ShelterSighting> {
  const published = await publishIn(member, shelterId, found(changes), await picture()).expect(201);
  return dataOf<ShelterSighting>(published);
}

/** A published report: from draft to publication, with a photo. */
export async function lose(
  owner: Person,
  animal: object,
  at: { lat: number; lng: number } = NEARBY,
  hours = 30,
): Promise<OwnerLostReport & { code: string }> {
  const draft = dataOf<OwnerLostReport>(
    await owner
      .post('/lost-reports')
      .set('Idempotency-Key', randomUUID())
      .send({ animal })
      .expect(201),
  );
  await owner
    .patch(`/lost-reports/${draft.id}`)
    .send({ location: { ...at, source: 'DEVICE' }, lostAt: hoursAgo(hours) })
    .expect(200);
  await owner
    .post(`/lost-reports/${draft.id}/photos`)
    .set('Idempotency-Key', randomUUID())
    .attach('file', await picture(), 'dog.jpg')
    .expect(201);
  const published = await owner
    .post(`/lost-reports/${draft.id}/publish`)
    .set('Idempotency-Key', randomUUID())
    .expect(200);
  // Publishing gives it its code.
  return dataOf<OwnerLostReport & { code: string }>(published);
}

export const ALL_DOG = {
  species: 'DOG',
  colors: ['BROWN'],
  size: 'MEDIUM',
  coatLength: 'SHORT',
  collar: 'NO',
};
