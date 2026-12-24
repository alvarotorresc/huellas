// A shelter from end to end: it is verified, invites a colleague, publishes what it
// takes in, gives a dog back, finds a home for another, hands over its profile,
// runs out of members, comes back and finally loses its verification.
import { randomUUID } from 'node:crypto';
import type {
  AnimalDto,
  CaseSummary,
  Interest,
  MatchDecisionResult,
  OwnerMatch,
  PublicShelterPage,
  PublicSighting,
  Shelter,
  ShelterAnimal,
  ShelterCard,
  ShelterMember,
  ShelterSighting,
  TransferCode,
  Verification,
} from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectNoPersonalData } from '../../src/common/testing/public-response.js';
import {
  administrator,
  ALL_DOG,
  askToBeShelter,
  foundShelter,
  lose,
  NEARBY,
  reauthenticate,
  REFUGE,
  takenIn,
} from '../shelters/kit.js';
import { createWorld, dataOf, errorOf, summary } from './world.js';
import type { Person, World } from './world.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** The founder asks the mail of the shelter to go to her own address. */
let ADOPTIONS: string[];
const INBOXES = 'lucia';
const PUBLIC_CONTACTS = ['hola@ribera.example', '+34976000111'];

let world: World;
let admin: Person;
let lucia: Person;
let pedro: Person;
let owner: Person;
let neighbour: Person;
let ana: Person;

let shelterId: string;
let requestId: string;
let taken: ShelterSighting[];
let canela: ShelterAnimal;
let pedroMembership: string;

const publicPage = () => neighbour.get(`/public/shelters/${shelterId}`);

const members = async (person: Person) =>
  dataOf<ShelterMember[]>(await person.get(`/shelters/${shelterId}/members`).expect(200));

const interest = async (person: Person, code: string) =>
  person
    .post(`/public/animals/${code}/interests`)
    .set('Idempotency-Key', randomUUID())
    .send({
      name: 'Vecina',
      email: 'vecina@example.test',
      phone: '+34600111222',
      message: 'We have a garden',
      captcha: await person.solvedCaptcha(),
    });

const setStatus = (status: string) =>
  lucia.patch(`/shelters/${shelterId}/animals/${canela.id}`).send({ status });

const transferCode = async (body: object = {}) =>
  dataOf<TransferCode>(
    await lucia
      .post(`/shelters/${shelterId}/animals/${canela.id}/transfer-code`)
      .send(body)
      .expect(200),
  );

beforeAll(async () => {
  world = await createWorld('shelter_life');
  admin = await administrator(world);
  lucia = await world.person('lucia').signUp();
  ADOPTIONS = [lucia.email];
  pedro = await world.person('pedro').signUp();
  owner = await world.person('owner').signUp();
  ana = await world.person('ana').signUp();
  neighbour = world.person('neighbour');
});

afterAll(async () => {
  await world.close();
});

describe('a shelter from beginning to end', () => {
  it('should be asked for, turned down with a reason, corrected and approved', async () => {
    const asked = dataOf<Verification>(await askToBeShelter(lucia).expect(201));
    requestId = asked.id;
    const second = await askToBeShelter(lucia).expect(409);
    expect(errorOf(second).code).toBe('VERIFICATION_ALREADY_PENDING');

    await admin
      .post(`/admin/verification-requests/${requestId}/reject`)
      .send({ reason: 'The website does not load' })
      .expect(200);
    const [mail] = await world.deliver();
    expect(mail!.text).toContain('The website does not load');

    const { status, createdAt, resolvedAt, shelterId: none, ...application } = asked;
    void [status, createdAt, resolvedAt, none];
    const sentAgain = await lucia
      .put(`/verification-requests/${requestId}`)
      .send({
        organisationName: application.organisationName,
        organisationKind: application.organisationKind,
        address: application.address,
        location: application.location,
        contactEmail: application.contactEmail,
        contactPhone: application.contactPhone,
        website: 'https://ribera.example/about',
      })
      .expect(200);
    const approved = dataOf<Verification>(
      await admin
        .post(`/admin/verification-requests/${requestId}/approve`)
        .send({ version: dataOf<Verification>(sentAgain).version })
        .expect(200),
    );
    shelterId = approved.shelterId!;

    expect(approved.status).toBe('APPROVED');
    expect(summary(await world.deliver())).toEqual(['VERIFICATION_RESOLVED → lucia']);
    const audit = await world.prisma.adminAuditLog.findMany({
      where: { targetType: 'VERIFICATION' },
      select: { action: true },
    });
    expect(audit.map((row) => row.action).sort()).toEqual([
      'VERIFICATION_APPROVED',
      'VERIFICATION_REJECTED',
    ]);
  });

  it('should publish its profile at its exact place, without its members', async () => {
    await lucia
      .patch(`/shelters/${shelterId}`)
      .send({
        openingHours: 'Saturdays from ten to two',
        description: 'Dogs and cats of the river bank',
        interestEmails: ADOPTIONS,
      })
      .expect(200);

    const page = await publicPage().expect(200);
    expect(dataOf<PublicShelterPage>(page).shelter).toMatchObject({
      location: REFUGE,
      publicEmail: 'hola@ribera.example',
      verified: true,
    });
    expectNoPersonalData(page.body, {
      secrets: [lucia.email, ...ADOPTIONS],
      publicContacts: PUBLIC_CONTACTS,
    });
    const near = await neighbour.get(`/public/shelters?lat=${NEARBY.lat}&lng=${NEARBY.lng}`);
    expect(dataOf<ShelterCard[]>(near)).toMatchObject([{ id: shelterId, distanceBand: '5_10' }]);
  });

  it('should take in a colleague who was invited by email', async () => {
    await reauthenticate(world, lucia);
    const invited = await lucia
      .post(`/shelters/${shelterId}/members`)
      .send({ email: pedro.email })
      .expect(201);
    pedroMembership = dataOf<ShelterMember>(invited).id;
    expect(summary(await world.deliver())).toEqual(['SHELTER_MEMBER_INVITE → pedro']);

    const waiting = await pedro.get('/member-invitations').expect(200);
    expect(dataOf<{ id: string }[]>(waiting)).toMatchObject([{ id: pedroMembership }]);
    await neighbour.post(`/member-invitations/${pedroMembership}/accept`).expect(401);
    await owner.post(`/member-invitations/${pedroMembership}/accept`).expect(404);
    await pedro.post(`/member-invitations/${pedroMembership}/accept`).expect(200);

    const seen = await members(pedro);
    expect(seen.map((member) => [member.status, member.you])).toEqual([
      ['ACTIVE', false],
      ['ACTIVE', true],
    ]);
    expect(JSON.stringify(seen)).not.toContain(lucia.email);
  });

  it('should publish four animals in a row, with no captcha and no expiry', async () => {
    taken = [];
    taken.push(await takenIn(lucia, shelterId, { chipNumber: '941000012345678' }));
    taken.push(await takenIn(lucia, shelterId, { colors: ['BLACK'], size: 'LARGE' }));
    taken.push(await takenIn(lucia, shelterId, { species: 'CAT', colors: ['GREY'], size: null }));
    taken.push(await takenIn(pedro, shelterId, { colors: ['WHITE'], size: 'SMALL' }));

    await world.runClocks(new Date(Date.now() + 100 * DAY_MS));
    const panel = await pedro.get(`/shelters/${shelterId}/sightings`).expect(200);
    expect(
      dataOf<ShelterSighting[]>(panel).map((sighting) => [sighting.status, sighting.shelter?.id]),
    ).toEqual(Array(4).fill(['ACTIVE', shelterId]));
    const page = dataOf<PublicShelterPage>(await publicPage().expect(200));
    expect(page.sightings).toHaveLength(4);
    await world.deliver();
  });

  it('should hear about a report that matches, and about the owner saying yes', async () => {
    const report = await lose(owner, { ...ALL_DOG, colors: ['BLACK'], size: 'LARGE' }, NEARBY);
    expect(summary(await world.deliver(new Date(Date.now() + 3 * 60 * 1000)))).toEqual(
      expect.arrayContaining([`SHELTER_REPORT_MATCH → ${INBOXES}`, 'STRONG_MATCH → owner']),
    );
    const panel = await lucia.get(`/shelters/${shelterId}/sightings?withMatches=true`).expect(200);
    const matched = dataOf<ShelterSighting[]>(panel).find((row) => row.id === taken[1]!.id)!;
    expect(matched.matches).toMatchObject([{ report: { code: report.code }, confirmed: false }]);
    expectNoPersonalData(panel.body, { secrets: [owner.email], exactPoints: [] });

    const [match] = dataOf<OwnerMatch[]>(await owner.get(`/lost-reports/${report.id}/matches`));
    const decided = await owner
      .post(`/matches/${match!.id}/decision`)
      .send({ status: 'ACCEPTED' })
      .expect(200);
    expect(dataOf<MatchDecisionResult>(decided).contact).toMatchObject({ kind: 'SHELTER' });
    expect(summary(await world.deliver())).toEqual([`SHELTER_CLAIM_REQUESTED → ${INBOXES}`]);
    // The shelter has the dog in front of it, so it answers before handing it over.
    await lucia
      .post(`/shelters/${shelterId}/sightings/${taken[1]!.id}/claims/${match!.id}/accept`)
      .expect(200);
    expect(summary(await world.deliver())).toContain('SHELTER_CLAIM_ANSWERED → owner');

    // Giving the dog back closes the sighting; the owner then closes the report.
    const closed = await lucia
      .post(`/shelters/${shelterId}/sightings/${taken[1]!.id}/close`)
      .expect(200);
    expect(dataOf<ShelterSighting>(closed).status).toBe('CLOSED');
    await owner
      .post(`/lost-reports/${report.id}/close`)
      .send({ reason: 'FOUND', resolvingMatchId: match!.id })
      .expect(200);
    await world.deliver();
  });

  it('should offer a dog nobody claimed without typing her again', async () => {
    const offered = await lucia
      .post(`/shelters/${shelterId}/animals`)
      .set('Idempotency-Key', randomUUID())
      .send({ sightingId: taken[0]!.id })
      .expect(201);
    canela = dataOf<ShelterAnimal>(offered);
    expect(canela).toMatchObject({ status: 'ADOPTION_AVAILABLE', colors: ['BROWN'] });
    expect(canela.photos).toHaveLength(1);
    await lucia
      .patch(`/shelters/${shelterId}/animals/${canela.id}`)
      .send({ name: 'Canela', approxAgeMonths: 60, neutered: true, temperament: 'Calm' })
      .expect(200);
    const phoned = await lucia
      .patch(`/shelters/${shelterId}/animals/${canela.id}`)
      .send({ temperament: 'Call 600 111 222' })
      .expect(400);
    expect(errorOf(phoned).code).toBe('CONTACT_IN_TEXT');

    const lookup = await neighbour.get(`/public/codes/${canela.code}`).expect(200);
    const page = await publicPage().expect(200);
    expect(lookup.body).toMatchObject({ data: { kind: 'adoption', animal: { name: 'Canela' } } });
    expect(dataOf<PublicShelterPage>(page).animals).toMatchObject([
      { code: canela.code, chipLast4: '5678', status: 'ADOPTION_AVAILABLE' },
    ]);
    expect(JSON.stringify(page.body)).not.toContain('941000012345678');
    expect(dataOf<PublicShelterPage>(page).sightings).toHaveLength(2);
  });

  it('should pass on who is interested, also while she is reserved', async () => {
    expect((await interest(neighbour, canela.code)).status).toBe(202);
    const first = await world.deliver();
    expect(summary(first)).toEqual([`SHELTER_ADOPTION_INTEREST → ${INBOXES}`]);
    expect(first[0]!.text).toContain('vecina@example.test');

    await setStatus('ADOPTION_RESERVED').expect(200);
    const second = await interest(world.person('second'), canela.code);
    expect(second.status).toBe(202);
    expect((await world.deliver())[0]!.text).toContain('reserva');
    const listed = await lucia
      .get(`/shelters/${shelterId}/animals/${canela.id}/interests`)
      .expect(200);
    expect(dataOf<Interest[]>(listed)).toHaveLength(2);
  });

  it('should hand her profile to the adopter with a code that works once', async () => {
    await setStatus('ADOPTED').expect(200);
    const lost = await transferCode();
    const copy = await world.deliver();
    expect(summary(copy)).toEqual([`ADOPTION_TRANSFER_CODE → ${INBOXES}`]);
    expect(copy[0]!.text).toContain(lost.code);

    const kept = await transferCode({ adopterEmail: ana.email });
    expect(summary(await world.deliver())).toContain('ADOPTION_TRANSFER_CODE → ana');
    const old = await ana.post('/animal-transfers/accept').send({ code: lost.code }).expect(400);
    expect(errorOf(old).code).toBe('TRANSFER_CODE_INVALID');

    const accepted = await ana
      .post('/animal-transfers/accept')
      .send({ token: kept.link.split('#')[1] })
      .expect(200);
    expect(dataOf<AnimalDto>(accepted)).toMatchObject({
      name: 'Canela',
      status: 'AT_HOME',
      code: canela.code,
    });
    const again = await ana.post('/animal-transfers/accept').send({ code: kept.code }).expect(400);
    expect(errorOf(again).code).toBe('TRANSFER_CODE_INVALID');
    const refused = await interest(world.person('third'), canela.code);
    expect(errorOf(refused).code).toBe('ADOPTION_CLOSED');
    await neighbour.get(`/public/codes/${canela.code}`).expect(404);
    await lucia.patch(`/shelters/${shelterId}/animals/${canela.id}`).send({}).expect(404);
    expect(dataOf<AnimalDto[]>(await ana.get('/animals'))).toMatchObject([{ id: canela.id }]);
  });

  it('should answer a member of another shelter as if this one did not exist', async () => {
    const marta = await world.person('marta').signUp();
    await foundShelter(world, admin, marta, {
      organisationName: 'Gatos del Coso',
      contactEmail: 'gatos@coso.example',
    });
    await reauthenticate(world, marta);
    const base = `/shelters/${shelterId}`;
    const attempts = [
      marta.get(base),
      marta.patch(base).send({ name: 'Mine now' }),
      marta.get(`${base}/members`),
      marta.post(`${base}/members`).send({ email: marta.email }),
      marta.delete(`${base}/members/${pedroMembership}`),
      marta.get(`${base}/sightings`),
      marta.post(`${base}/sightings/${taken[2]!.id}/close`),
      marta.get(`${base}/transfers`),
      marta.get(`${base}/animals`),
      marta.patch(`${base}/animals/${canela.id}`).send({ name: 'Mine' }),
      marta.post(`${base}/animals/${canela.id}/transfer-code`),
      marta.get(`${base}/animals/${canela.id}/interests`),
      marta
        .post(`${base}/sightings`)
        .set('Idempotency-Key', randomUUID())
        .field('data', JSON.stringify({ species: 'DOG' })),
      marta
        .post(`${base}/animals`)
        .set('Idempotency-Key', randomUUID())
        .send({ sightingId: taken[2]!.id }),
      marta
        .post(`${base}/transfers/handover`)
        .set('Idempotency-Key', randomUUID())
        .send({ sightingId: taken[2]!.id, handedOverByNote: 'Somebody' }),
    ];
    for (const attempt of attempts) {
      const response = await attempt;
      // A body is validated before the membership, and says nothing about the shelter.
      const invalid = errorOf(response).code === 'VALIDATION_ERROR';
      expect([invalid ? 404 : response.status, attempt.url]).toEqual([404, attempt.url]);
    }
  });

  it('should let a member leave, and warn the last one before freezing', async () => {
    await reauthenticate(world, pedro);
    await pedro.delete(`/shelters/${shelterId}/members/${pedroMembership}`).expect(204);
    await pedro.get(`/shelters/${shelterId}`).expect(404);

    await reauthenticate(world, lucia);
    const warned = await lucia.delete('/me').send({}).expect(409);
    expect(errorOf(warned).code).toBe('LAST_SHELTER_MEMBER');
    await lucia.delete('/me').send({ confirmFreeze: true }).expect(204);

    expect(summary(await world.deliver())).toEqual([
      'ACCOUNT_DELETED_SUMMARY → lucia',
      'SHELTER_FROZEN → admin',
      // Her own address left the list with her.
      'SHELTER_FROZEN → hola@ribera.example',
    ]);
    expect(errorOf(await publicPage().expect(404)).code).toBe('NOT_AVAILABLE');
    await neighbour.get(`/public/sightings/${taken[2]!.id}`).expect(404);
    const stored = await world.prisma.sighting.findUniqueOrThrow({ where: { id: taken[2]!.id } });
    expect(stored).toMatchObject({ shelterId, status: 'ACTIVE', authorUserId: null });
  });

  it('should come back only when the administrator brings it back', async () => {
    const reactivated = await admin
      .post(`/admin/shelters/${shelterId}/reactivate`)
      .send({ inviteEmail: pedro.email })
      .expect(200);
    expect(dataOf<Shelter>(reactivated).status).toBe('ACTIVE');
    expect(summary(await world.deliver())).toEqual(['SHELTER_MEMBER_INVITE → pedro']);

    const [invitation] = dataOf<{ id: string }[]>(await pedro.get('/member-invitations'));
    await pedro.post(`/member-invitations/${invitation!.id}/accept`).expect(200);
    await publicPage().expect(200);
  });

  it('should take everything out of public when its verification is revoked', async () => {
    const revoked = await admin
      .post(`/admin/verification-requests/${requestId}/revoke`)
      .send({ reason: 'Money was asked for an animal' })
      .expect(200);

    expect(dataOf<Verification>(revoked).status).toBe('REVOKED');
    expect(summary(await world.deliver())).toEqual([
      'VERIFICATION_RESOLVED → hola@ribera.example',
      'VERIFICATION_RESOLVED → pedro',
    ]);
    await publicPage().expect(404);
    await neighbour.get(`/public/sightings/${taken[2]!.id}`).expect(404);
    const map = await neighbour.get(
      `/public/explore?lat=${NEARBY.lat}&lng=${NEARBY.lng}&radiusKm=50`,
    );
    expect(JSON.stringify(map.body)).not.toContain(taken[2]!.id);
    const near = await neighbour.get(`/public/shelters?lat=${NEARBY.lat}&lng=${NEARBY.lng}`);
    expect(JSON.stringify(near.body)).not.toContain(shelterId);
    const refused = await pedro.get(`/shelters/${shelterId}/sightings`).expect(403);
    expect(errorOf(refused).code).toBe('FORBIDDEN');
    // Nothing is decided on its own: its animals wait as they were.
    expect(
      await world.prisma.sighting.count({ where: { shelterId, status: 'ACTIVE' } }),
    ).toBeGreaterThan(0);
  });

  it('should let the administrator resolve each animal of a revoked shelter', async () => {
    const waiting = dataOf<CaseSummary[]>(
      await admin.get('/admin/cases?kind=HELD_SIGHTING').expect(200),
    );
    expect(waiting.map((item) => item.id).sort()).toEqual([taken[2]!.id, taken[3]!.id].sort());
    expect(waiting[0]).toMatchObject({
      urgency: 'LIVE',
      actions: ['CLOSE', 'RETURN', 'REACTIVATE'],
    });
    const decide = (id: string, action: string) =>
      admin
        .post(`/admin/cases/HELD_SIGHTING/${id}/resolve`)
        .send({ action, note: 'Spoke to the refuge by phone' });

    // The shelter published them itself: there is nobody to give them back to.
    await decide(taken[2]!.id, 'RETURN').expect(409);
    await decide(taken[2]!.id, 'CLOSE').expect(204);
    await decide(taken[3]!.id, 'REACTIVATE').expect(204);
    await decide(taken[3]!.id, 'CLOSE').expect(409);

    const closed = await world.prisma.sighting.findUniqueOrThrow({ where: { id: taken[2]!.id } });
    expect(closed).toMatchObject({ status: 'CLOSED', closeCause: 'ADMIN' });
    const loose = dataOf<PublicSighting>(
      await neighbour.get(`/public/sightings/${taken[3]!.id}`).expect(200),
    );
    expect(loose).toMatchObject({ status: 'ACTIVE', inCustody: false, shelter: null });
    expect(await admin.get('/admin/cases?kind=HELD_SIGHTING')).toMatchObject({
      body: { data: [] },
    });
    const record = await world.prisma.adminAuditLog.findMany({
      where: { targetType: 'HELD_SIGHTING' },
    });
    expect(record.map((row) => row.action).sort()).toEqual(['CASE_CLOSE', 'CASE_REACTIVATE']);
    expect(await world.deliver()).toEqual([]);
  });
});
