// Every key, written and sent: who receives it and what it says.
import { randomUUID } from 'node:crypto';
import { NOTIFICATION_KEYS } from '@levy/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { EntityType, NotificationKey } from '../generated/prisma/client.js';
import type { QueuedRequest } from './outbox.js';
import { variantsOf } from './requirements.js';
import { FakePush, WEB, createNotifications } from './testing/harness.js';
import {
  createChallenge,
  createShelter,
  createUser,
  createWorld,
  subscribe,
} from './testing/world.js';

let database: IsolatedDatabase;
let push: FakePush;
let notifications: ReturnType<typeof createNotifications>;

beforeAll(async () => {
  database = await createIsolatedDatabase('messages');
}, 60_000);
afterAll(() => database.drop(), 60_000);
beforeEach(async () => {
  await database.prisma.notification.deleteMany();
  push = new FakePush();
  notifications = createNotifications(database.prisma);
});

async function cast(worldName: string | null = 'Toby') {
  const { prisma } = database;
  const world = await createWorld(prisma, { name: worldName });
  const { shelter, verification } = await createShelter(prisma, { name: 'Refugio Uno' });
  const zone = await prisma.alertZone.create({
    data: { userId: world.owner.id, slot: 1, name: 'Casa', lat: 37.4, lng: -6, radiusMeters: 900 },
  });
  const member = await prisma.shelterMember.create({
    data: { shelterId: shelter.id, invitedEmail: `invited-${randomUUID()}@example.test` },
  });
  const transfer = await prisma.transfer.create({
    data: { kind: 'SIGHTING', sightingId: world.sightingId, toShelterId: shelter.id },
  });
  const cat = await prisma.animal.create({
    data: { species: 'CAT', name: 'Misi', shelterId: shelter.id, status: 'ADOPTION_AVAILABLE' },
  });
  const interest = await prisma.adoptionInterest.create({
    data: {
      animalId: cat.id,
      shelterId: shelter.id,
      name: 'Lucía <script>',
      email: `interest-${randomUUID()}@example.test`,
      phone: '600000001',
      message: 'Tengo jardín',
    },
  });
  const adoption = await prisma.transfer.create({
    data: { kind: 'ANIMAL', animalId: cat.id, fromShelterId: shelter.id, codeHash: randomUUID() },
  });
  const complaint = await prisma.complaint.create({
    data: { sightingId: world.sightingId, reason: 'SCAM' },
  });
  return {
    ...world,
    cat,
    shelter,
    verification,
    zone,
    member,
    transfer,
    interest,
    adoption,
    complaint,
  };
}

type Cast = Awaited<ReturnType<typeof cast>>;
type Recipient = QueuedRequest['recipient'];
type Params = (people: Cast) => Record<string, string>;
interface Case {
  request: (people: Cast) => QueuedRequest | Promise<QueuedRequest>;
  to?: (people: Cast) => string;
  says: (people: Cast) => string[];
}

const owner = (people: Cast) => people.owner.email!;
const sighter = (people: Cast) => people.sighterEmail;
const shelterEmail = (people: Cast) => people.shelter.publicEmail;

const ids: Partial<Record<EntityType, (people: Cast) => string>> = {
  LOST_REPORT: (people) => people.report.id,
  SIGHTING: (people) => people.sightingId,
  TRANSFER: (people) => people.transfer.id,
  SHELTER: (people) => people.shelter.id,
  VERIFICATION: (people) => people.verification.id,
  MEMBERSHIP: (people) => people.member.id,
  INTEREST: (people) => people.interest.id,
  COMPLAINT: (people) => people.complaint.id,
  ANIMAL: (people) => people.cat.id,
};

const recipients = {
  owner: (people: Cast): Recipient => ({ userId: people.owner.id }),
  sighter: (people: Cast): Recipient => ({ sightingId: people.sightingId }),
  shelter: (people: Cast): Recipient => ({ shelterId: people.shelter.id }),
  entity: (): Recipient => null,
};

/** A request about the entity of that type in the cast. */
const about =
  (
    to: keyof typeof recipients,
    key: NotificationKey,
    type: EntityType,
    params: Params = () => ({}),
  ) =>
  (people: Cast): QueuedRequest => ({
    key,
    recipient: recipients[to](people),
    entity: { type, id: ids[type]!(people) },
    params: params(people),
  });

const pair: Params = (people) => ({ lostReportId: people.report.id });
const worded =
  (variant: string, more: Params = () => ({})): Params =>
  (people) => ({ variant, ...more(people) });
const zone: Params = (people) => ({ zoneId: people.zone.id });
const screen = `${WEB}/n/`;

const signIn = async (kind: 'LOGIN_CODE' | 'LOGIN_LINK'): Promise<QueuedRequest> => {
  const challenge = await createChallenge(database.prisma, { kind });
  return { key: kind, recipient: null, entity: { type: 'AUTH_CHALLENGE', id: challenge.id } };
};

async function rejectedRequest(people: Cast): Promise<QueuedRequest> {
  const rejected = await database.prisma.verificationRequest.create({
    data: {
      requesterUserId: people.owner.id,
      organisationName: 'Los Rechazados',
      organisationKind: 'RESCUE',
      address: 'x',
      lat: 37,
      lng: -6,
      contactEmail: 'x@example.test',
    },
  });
  await database.prisma.verificationRequest.update({
    where: { id: rejected.id },
    data: { status: 'REJECTED', rejectionReason: 'Falta el registro', resolvedAt: new Date() },
  });
  return {
    key: 'VERIFICATION_RESOLVED',
    recipient: { userId: people.owner.id },
    entity: { type: 'VERIFICATION', id: rejected.id },
    params: { variant: 'rejected' },
  };
}

async function revokedShelter(people: Cast): Promise<QueuedRequest> {
  await database.prisma.verificationRequest.update({
    where: { id: people.verification.id },
    data: { status: 'REVOKED', revocationReason: 'Vende animales' },
  });
  return about('shelter', 'VERIFICATION_RESOLVED', 'VERIFICATION', worded('revoked'))(people);
}

const changedShelter =
  (variant: 'changeApproved' | 'changeRejected') =>
  async (people: Cast): Promise<QueuedRequest> => {
    const { id: shelterId, name, kind, publicEmail } = people.shelter;
    const change = await database.prisma.shelterChange.create({
      data: {
        shelterId,
        name,
        kind,
        publicEmail,
        previousName: name,
        previousKind: kind,
        previousPublicEmail: publicEmail,
        status: variant === 'changeApproved' ? 'APPROVED' : 'REJECTED',
        rejectionReason: variant === 'changeApproved' ? null : 'Es otra protectora',
        resolvedAt: new Date(),
      },
    });
    const params = worded(variant, () => ({ changeId: change.id }));
    return about('shelter', 'VERIFICATION_RESOLVED', 'VERIFICATION', params)(people);
  };

/** The question about a contact shows the photos of the report that asks. */
const withPhoto =
  (request: (people: Cast) => QueuedRequest) =>
  async (people: Cast): Promise<QueuedRequest> => {
    await database.prisma.photo.create({
      data: {
        lostReportId: people.report.id,
        storageKey: randomUUID().replaceAll('-', ''),
        position: 1,
        width: 800,
        height: 600,
        byteSize: 1,
      },
    });
    return request(people);
  };

/** A claim that still waits for the shelter, which is what it is asked about. */
const claimed =
  (request: (people: Cast) => QueuedRequest) =>
  async (people: Cast): Promise<QueuedRequest> => {
    await database.prisma.match.update({
      where: { id: people.match.id },
      data: { status: 'ACCEPTED', holdsSighting: false, shelterClaim: { create: {} } },
    });
    return request(people);
  };

const answered = (variant: string) =>
  about('owner', 'SHELTER_CLAIM_ANSWERED', 'SIGHTING', (people) => ({
    variant,
    lostReportId: people.report.id,
    shelterId: people.shelter.id,
  }));

const CASES: Record<string, Case> = {
  LOGIN_CODE: { request: () => signIn('LOGIN_CODE'), says: () => ['123456', 'Tu código'] },
  LOGIN_LINK: {
    request: () => signIn('LOGIN_LINK'),
    says: () => [`${WEB}/e#`, '.signature'],
  },
  ACCOUNT_DELETED_SUMMARY: {
    request: () => ({
      key: 'ACCOUNT_DELETED_SUMMARY',
      recipient: null,
      entity: null,
      params: { email: 'gone@example.test' },
    }),
    to: () => 'gone@example.test',
    says: () => ['se ha borrado'],
  },
  SIGHTING_LINKED: {
    request: about('owner', 'SIGHTING_LINKED', 'SIGHTING', pair),
    to: owner,
    says: () => ['Toby', screen],
  },
  STRONG_MATCH: {
    request: about('owner', 'STRONG_MATCH', 'SIGHTING', pair),
    to: owner,
    says: () => ['90 %', 'Toby'],
  },
  'REPORT_REMINDER first': {
    request: about('owner', 'REPORT_REMINDER', 'LOST_REPORT', worded('first')),
    to: owner,
    // Answered from the email, without signing in.
    says: () => ['30 días', `${WEB}/e#r.`],
  },
  'REPORT_REMINDER second': {
    request: about('owner', 'REPORT_REMINDER', 'LOST_REPORT', worded('second')),
    to: owner,
    says: () => ['60 días'],
  },
  REPORT_ARCHIVED: {
    request: about('owner', 'REPORT_ARCHIVED', 'LOST_REPORT'),
    to: owner,
    says: () => ['Toby', `${WEB}/e#r.`],
  },
  LINKED_SIGHTING_UPDATED: {
    request: about('owner', 'LINKED_SIGHTING_UPDATED', 'SIGHTING', pair),
    says: () => ['Toby', screen],
  },
  SIGHTING_MAGIC_LINK: {
    request: about('sighter', 'SIGHTING_MAGIC_LINK', 'SIGHTING', () => ({ token: 'magic-token' })),
    to: sighter,
    says: () => [`${WEB}/e#magic-token`],
  },
  SIGHTING_CONFIRMED: {
    request: about('sighter', 'SIGHTING_CONFIRMED', 'SIGHTING', pair),
    to: sighter,
    says: (people) => ['Toby', `L-${people.code}`, 'deshacerlo y denunciarlo', screen],
  },
  CONTACT_PERMISSION_REQUESTED: {
    request: withPhoto(
      about('sighter', 'CONTACT_PERMISSION_REQUESTED', 'SIGHTING', (people) => ({
        ...pair(people),
        token: 'contact-token',
      })),
    ),
    to: sighter,
    says: (people) => ['Toby', `L-${people.code}`, `${WEB}/e#contact-token`],
  },
  CONTACT_PERMISSION_GRANTED: {
    request: about('owner', 'CONTACT_PERMISSION_GRANTED', 'SIGHTING', pair),
    to: owner,
    says: () => ['Ya puedes hablar con quien vio a Toby', 'no pagues', screen],
  },
  SIGHTING_CONFIRMATION_REVERTED: {
    request: about('sighter', 'SIGHTING_CONFIRMATION_REVERTED', 'SIGHTING'),
    to: sighter,
    says: () => ['ya no está confirmado'],
  },
  'REPORT_CLOSED_THANKS found': {
    request: about('sighter', 'REPORT_CLOSED_THANKS', 'LOST_REPORT', worded('found')),
    to: sighter,
    says: () => ['Toby ya está en casa'],
  },
  'REPORT_CLOSED_THANKS other': {
    request: about('sighter', 'REPORT_CLOSED_THANKS', 'LOST_REPORT', worded('other')),
    to: sighter,
    says: () => ['ya no está activo'],
  },
  CUSTODY_CHECK: {
    request: about('sighter', 'CUSTODY_CHECK', 'SIGHTING'),
    to: sighter,
    says: () => ['¿Sigue contigo?'],
  },
  'TRANSFER_RESOLVED accepted': {
    request: about('sighter', 'TRANSFER_RESOLVED', 'TRANSFER', worded('accepted')),
    to: sighter,
    says: () => ['Refugio Uno se hace cargo'],
  },
  'TRANSFER_RESOLVED rejected': {
    request: about('sighter', 'TRANSFER_RESOLVED', 'TRANSFER', worded('rejected')),
    to: sighter,
    says: () => ['no ha aceptado'],
  },
  'TRANSFER_RESOLVED expired': {
    request: about('sighter', 'TRANSFER_RESOLVED', 'TRANSFER', worded('expired')),
    to: sighter,
    says: () => ['no ha contestado'],
  },
  'TRANSFER_RESOLVED returned': {
    request: about('sighter', 'TRANSFER_RESOLVED', 'TRANSFER', worded('returned')),
    to: sighter,
    says: () => ['vuelve a estar a tu nombre', 'Refugio Uno'],
  },
  ANIMAL_NOW_AT_SHELTER: {
    request: about('owner', 'ANIMAL_NOW_AT_SHELTER', 'SIGHTING', (people) => ({
      lostReportId: people.report.id,
      shelterId: people.shelter.id,
    })),
    to: owner,
    says: () => ['Toby está ahora en Refugio Uno'],
  },
  ZONE_NEW_REPORT: {
    request: about('owner', 'ZONE_NEW_REPORT', 'LOST_REPORT', zone),
    says: () => ['Toby', '«Casa»'],
  },
  'ZONE_NEW_SIGHTING seen': {
    request: about('owner', 'ZONE_NEW_SIGHTING', 'SIGHTING', worded('seen', zone)),
    says: () => ['visto un perro', '«Casa»'],
  },
  'ZONE_NEW_SIGHTING inCustody': {
    request: about('owner', 'ZONE_NEW_SIGHTING', 'SIGHTING', worded('inCustody', zone)),
    says: () => ['ha encontrado un perro'],
  },
  ZONE_QUIET_DIGEST: {
    request: (people) => ({
      key: 'ZONE_QUIET_DIGEST',
      recipient: { userId: people.owner.id },
      entity: { type: 'ZONE_DIGEST', id: people.owner.id },
      params: { lost: '2', seen: '3', zoneIds: people.zone.id },
    }),
    says: () => ['Perdidos: 2', 'Vistos: 3', 'Casa'],
  },
  SHELTER_MEMBER_INVITE: {
    request: about('entity', 'SHELTER_MEMBER_INVITE', 'MEMBERSHIP'),
    to: (people) => people.member.invitedEmail!,
    says: () => ['Refugio Uno'],
  },
  TRANSFER_REQUESTED: {
    request: about('shelter', 'TRANSFER_REQUESTED', 'TRANSFER'),
    to: shelterEmail,
    says: () => ['solicitud'],
  },
  'SHELTER_CLAIM_REQUESTED plain': {
    request: claimed(
      about('shelter', 'SHELTER_CLAIM_REQUESTED', 'SIGHTING', worded('plain', pair)),
    ),
    to: shelterEmail,
    says: (people) => ['Toby', `L-${people.code}`, 'Revisar la solicitud'],
  },
  'SHELTER_CLAIM_REQUESTED chip': {
    request: claimed(about('shelter', 'SHELTER_CLAIM_REQUESTED', 'SIGHTING', worded('chip', pair))),
    to: shelterEmail,
    says: () => ['Urgente', 'Toby'],
  },
  'SHELTER_CLAIM_REQUESTED withdrawn': {
    request: about('shelter', 'SHELTER_CLAIM_REQUESTED', 'SIGHTING', worded('withdrawn', pair)),
    to: shelterEmail,
    says: () => ['ha quedado sin efecto', 'Toby'],
  },
  'SHELTER_CLAIM_ANSWERED accepted': {
    request: answered('accepted'),
    to: owner,
    says: () => ['Refugio Uno confirma que es Toby'],
  },
  'SHELTER_CLAIM_ANSWERED rejected': {
    request: answered('rejected'),
    to: owner,
    says: () => ['Refugio Uno cree que no es Toby'],
  },
  'SHELTER_CLAIM_ANSWERED withdrawn': {
    request: answered('withdrawn'),
    to: owner,
    says: () => ['ha retirado su confirmación'],
  },
  SHELTER_REPORT_MATCH: {
    request: about('shelter', 'SHELTER_REPORT_MATCH', 'SIGHTING'),
    to: shelterEmail,
    says: () => ['Anuncios parecidos: 1'],
  },
  SHELTER_ANIMAL_RECLAIMED: {
    request: about('shelter', 'SHELTER_ANIMAL_RECLAIMED', 'ANIMAL'),
    to: shelterEmail,
    says: () => ['Ha aparecido la familia'],
  },
  'SHELTER_ADOPTION_INTEREST available': {
    request: about('shelter', 'SHELTER_ADOPTION_INTEREST', 'INTEREST', worded('available')),
    to: shelterEmail,
    says: (people) => ['Misi', 'Lucía <script>', people.interest.email, '600000001', 'jardín'],
  },
  'SHELTER_ADOPTION_INTEREST reserved': {
    request: about('shelter', 'SHELTER_ADOPTION_INTEREST', 'INTEREST', worded('reserved')),
    to: shelterEmail,
    says: () => ['Misi ya tiene una reserva'],
  },
  'SHELTER_FROZEN admin': {
    request: about('owner', 'SHELTER_FROZEN', 'SHELTER', worded('admin')),
    to: owner,
    says: () => ['Refugio Uno se ha quedado sin miembros'],
  },
  'SHELTER_FROZEN shelter': {
    request: about('shelter', 'SHELTER_FROZEN', 'SHELTER', worded('shelter')),
    to: shelterEmail,
    says: () => ['ha dejado de verse', 'Refugio Uno'],
  },
  'VERIFICATION_RESOLVED approved': {
    request: about('shelter', 'VERIFICATION_RESOLVED', 'VERIFICATION', worded('approved')),
    to: shelterEmail,
    says: () => ['Refugio de prueba ya está verificada'],
  },
  'VERIFICATION_RESOLVED rejected': {
    request: rejectedRequest,
    to: owner,
    says: () => ['Los Rechazados', 'Motivo: Falta el registro'],
  },
  'VERIFICATION_RESOLVED revoked': {
    request: revokedShelter,
    to: shelterEmail,
    says: () => ['Motivo: Vende animales'],
  },
  'VERIFICATION_RESOLVED changeApproved': {
    request: changedShelter('changeApproved'),
    to: shelterEmail,
    says: () => ['Cambio aprobado en Refugio Uno'],
  },
  'VERIFICATION_RESOLVED changeRejected': {
    request: changedShelter('changeRejected'),
    to: shelterEmail,
    says: () => ['No hemos aprobado el cambio', 'Motivo: Es otra protectora'],
  },
  'ADOPTION_TRANSFER_CODE shelter': {
    request: (people) => ({
      key: 'ADOPTION_TRANSFER_CODE',
      // Whichever member asked for it.
      recipient: { userId: people.owner.id },
      entity: { type: 'TRANSFER', id: people.adoption.id },
      params: { variant: 'shelter', code: 'ABC234', token: 'transfer-token' },
    }),
    to: owner,
    says: () => ['Misi', 'ABC234', `${WEB}/e#transfer-token`],
  },
  'ADOPTION_TRANSFER_CODE adopter': {
    request: (people) => ({
      key: 'ADOPTION_TRANSFER_CODE',
      recipient: null,
      entity: { type: 'TRANSFER', id: people.adoption.id },
      params: { variant: 'adopter', token: 'transfer-token', email: 'adopter@example.test' },
    }),
    to: () => 'adopter@example.test',
    says: () => ['Misi ya está contigo', `${WEB}/e#transfer-token`],
  },
  ADMIN_ACCOUNT_FLAGGED: {
    request: about('owner', 'ADMIN_ACCOUNT_FLAGGED', 'COMPLAINT'),
    to: owner,
    says: () => ['marcar como suyos más avisos'],
  },
  'CONTENT_REMOVED report': {
    request: about('owner', 'CONTENT_REMOVED', 'COMPLAINT', worded('report')),
    to: owner,
    says: () => ['tu anuncio', 'Motivo: Estafa'],
  },
  'CONTENT_REMOVED sighting': {
    request: about('sighter', 'CONTENT_REMOVED', 'COMPLAINT', worded('sighting')),
    to: sighter,
    says: () => ['tu aviso', 'Motivo: Estafa'],
  },
  'CONTENT_REMOVED listing': {
    request: about('owner', 'CONTENT_REMOVED', 'COMPLAINT', worded('listing')),
    to: owner,
    says: () => ['ficha de adopción', 'Motivo: Estafa'],
  },
};

/** Keys that only go by push. */
const PUSH_ONLY: NotificationKey[] = [
  'LINKED_SIGHTING_UPDATED',
  'ZONE_NEW_REPORT',
  'ZONE_NEW_SIGHTING',
  'ZONE_QUIET_DIGEST',
];

const queue = (request: QueuedRequest) =>
  database.prisma.$transaction((tx) => notifications.outbox.notify(tx, request));
const dispatch = () => notifications.dispatcher.dispatchDue(new Date(Date.now() + 150_000));

async function send(request: QueuedRequest) {
  await queue(request);
  await dispatch();
}

describe('messages', () => {
  it('should have a case for every key and wording', () => {
    const expected = NOTIFICATION_KEYS.flatMap((key) =>
      (variantsOf(key) ?? [undefined]).map((name) => (name ? `${key} ${name}` : key)),
    );

    expect(Object.keys(CASES).sort()).toEqual(expected.sort());
  });

  it.each(Object.keys(CASES))('should write and send %s', async (name) => {
    const { request: build, to, says } = CASES[name]!;
    const people = await cast();
    const request = await build(people);
    const byPush = PUSH_ONLY.includes(request.key);
    if (byPush) {
      await subscribe(database.prisma, people.owner.id);
      notifications = createNotifications(database.prisma, { push });
    }

    await send(request);

    const rows = await database.prisma.notification.findMany();
    expect(rows).toMatchObject([{ status: 'SENT' }]);
    expect(rows[0]!.params).not.toHaveProperty('sealed');
    let written: string;
    if (byPush) {
      const message = push.sent[0]!;
      written = `${message.title}\n${message.body}\n${message.url}`;
    } else {
      const message = notifications.mailer.sent[0]!;
      written = `${message.subject}\n${message.text}`;
      if (to) expect(message.to).toEqual([to(people)]);
      expect(message.html).not.toContain('<script>');
    }
    for (const piece of says(people)) expect(written).toContain(piece);
    expect(written).not.toMatch(/\{\w+\}|undefined|null/);
  });

  it.each(['report', 'sighting', 'listing'])(
    'should ask for an answer about a removed %s only when somebody reads them',
    async (kind) => {
      const request = async () => CASES[`CONTENT_REMOVED ${kind}`]!.request(await cast());

      await send(await request());
      expect(notifications.mailer.sent[0]!.text).not.toMatch(/respond/i);
      expect(notifications.mailer.sent[0]!.replyTo).toBeUndefined();

      await database.prisma.notification.deleteMany();
      notifications = createNotifications(database.prisma, { replyTo: 'help@example.test' });
      await send(await request());
      expect(notifications.mailer.sent[0]!.text).toMatch(/responded? a este mensaje/);
      expect(notifications.mailer.sent[0]!.replyTo).toBe('help@example.test');
    },
  );

  it('should answer the interested person, not the service', async () => {
    const people = await cast();

    await send(await CASES['SHELTER_ADOPTION_INTEREST available']!.request(people));

    expect(notifications.mailer.sent[0]!.replyTo).toBe(people.interest.email);
  });

  it.each(['available', 'reserved'])(
    'should put no full stop after what an interested person wrote: %s',
    async (kind) => {
      const people = await cast();
      await database.prisma.adoptionInterest.update({
        where: { id: people.interest.id },
        data: { message: 'Tengo jardín.' },
      });

      await send(await CASES[`SHELTER_ADOPTION_INTEREST ${kind}`]!.request(people));

      expect(notifications.mailer.sent[0]!.text).toContain('Tengo jardín.\n');
    },
  );

  it('should write to the addresses the shelter chose, leaving out any stranger', async () => {
    const people = await cast();
    await database.prisma.shelterMember.create({
      data: {
        shelterId: people.shelter.id,
        userId: people.owner.id,
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
    });
    const chosen = [people.shelter.publicEmail, people.owner.email!];
    const interestEmails = [...chosen, 'stranger@example.test'];
    await database.prisma.shelter.update({
      where: { id: people.shelter.id },
      data: { interestEmails },
    });

    await send(await CASES.TRANSFER_REQUESTED!.request(people));

    expect(notifications.mailer.sent[0]!.to).toEqual(chosen);
  });

  it('should name an animal without a name by its species, to its owner only', async () => {
    const people = await cast(null);

    await send(await CASES.SIGHTING_LINKED!.request(people));
    await send(await CASES['REPORT_CLOSED_THANKS found']!.request(people));

    const [toOwner, toSighter] = notifications.mailer.sent;
    expect(toOwner!.subject).toBe('Alguien ha visto a tu perro');
    expect(toSighter!.subject).toBe('El animal ya está en casa');
  });

  it('should send the code to the new address when the email changes', async () => {
    const user = await createUser(database.prisma);
    const challenge = await createChallenge(database.prisma, {
      kind: 'EMAIL_CHANGE_CODE',
      newEmail: 'new@example.test',
    });

    await send({
      key: 'LOGIN_CODE',
      recipient: null,
      entity: { type: 'AUTH_CHALLENGE', id: challenge.id },
    });

    expect(notifications.mailer.sent[0]!.to).toEqual(['new@example.test']);
    expect(user.email).not.toBe('new@example.test');
  });

  it.each(['SIGHTING_LINKED', 'STRONG_MATCH', 'SIGHTING_CONFIRMED', 'TRANSFER_RESOLVED accepted'])(
    'should say nothing when what %s is about is gone',
    async (name) => {
      const people = await cast();
      await queue(await CASES[name]!.request(people));
      await database.prisma.match.deleteMany();
      await database.prisma.transfer.deleteMany();
      await database.prisma.lostReport.delete({ where: { id: people.report.id } });

      await dispatch();

      expect(notifications.mailer.sent).toEqual([]);
      expect(await database.prisma.notification.findMany()).toMatchObject([
        { status: 'CANCELLED' },
      ]);
    },
  );
});
