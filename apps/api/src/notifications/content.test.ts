// What the emails and the pushes may show of a sighting, and what they never do.
import { randomUUID } from 'node:crypto';
import { appConfig } from '@huellas/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { QueuedRequest } from './outbox.js';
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
  database = await createIsolatedDatabase('content');
}, 60_000);
afterAll(() => database.drop(), 60_000);
beforeEach(async () => {
  await database.prisma.notification.deleteMany();
  push = new FakePush();
  notifications = createNotifications(database.prisma);
});

const EXACT = { exactLat: 37.3802345, exactLng: -6.0004567 };
const WITHDRAWN = {
  status: 'WITHDRAWN',
  statusBeforeWithdrawal: 'ACTIVE',
  withdrawnAt: new Date(),
} as const;

const photo = (data: object) => ({
  storageKey: randomUUID().replaceAll('-', ''),
  position: 1,
  width: 800,
  height: 600,
  byteSize: 1,
  ...data,
});

/** A sighting with everything about it that must and must not travel. */
async function sighted({ inCustody = false } = {}) {
  const { prisma } = database;
  const world = await createWorld(prisma);
  await prisma.sighting.update({
    where: { id: world.sightingId },
    data: {
      ...EXACT,
      areaLabel: 'Triana <b>',
      occurredAt: new Date('2026-12-22T18:20:00Z'),
      inCustody,
      ...(inCustody && { currentLocation: 'HOME' }),
    },
  });
  await prisma.sightingContact.update({
    where: { sightingId: world.sightingId },
    data: { phoneCiphertext: new Uint8Array([1]) },
  });
  const image = await prisma.photo.create({ data: photo({ sightingId: world.sightingId }) });
  return { ...world, image };
}

type World = Awaited<ReturnType<typeof sighted>>;

const news = (world: World, key: 'SIGHTING_LINKED' | 'STRONG_MATCH'): QueuedRequest => ({
  key,
  recipient: { userId: world.owner.id },
  entity: { type: 'SIGHTING', id: world.sightingId },
  params: { lostReportId: world.report.id },
});

async function send(request: QueuedRequest) {
  await database.prisma.$transaction((tx) => notifications.outbox.notify(tx, request));
  await notifications.dispatcher.dispatchDue(new Date(Date.now() + 150_000));
}

const lastMail = () => notifications.mailer.sent.at(-1)!;

describe.each(['SIGHTING_LINKED', 'STRONG_MATCH'] as const)('the email of %s', (key) => {
  it('should show the photo, the area and the time that anybody may see', async () => {
    const world = await sighted();

    await send(news(world, key));

    const { html, text } = lastMail();
    expect(html).toContain(`/api/v1/media/${world.image.id}/medium"`);
    expect(html).toContain('Foto del perro que han visto');
    expect(html).toContain('>Visto</td>');
    expect(html).toContain('Triana &lt;b&gt;');
    expect(text).toContain('Dónde: Triana <b>');
    expect(text).toContain('Cuándo: Martes 22 de diciembre, a las 19:20');
    for (const secret of ['37.3802345', '6.0004567', world.sighterEmail, 'signature=']) {
      expect(html + text).not.toContain(secret);
    }
  });

  it.each([
    [
      'is marked as sensitive',
      (world: World) =>
        database.prisma.photo.update({ where: { id: world.image.id }, data: { sensitive: true } }),
    ],
    [
      'shares its files with something taken down',
      async (world: World) => {
        const other = await createWorld(database.prisma);
        await database.prisma.photo.create({
          data: photo({ sightingId: other.sightingId, storageKey: world.image.storageKey }),
        });
        await database.prisma.sighting.update({
          where: { id: other.sightingId },
          data: WITHDRAWN,
        });
      },
    ],
    [
      'was never there',
      (world: World) => database.prisma.photo.delete({ where: { id: world.image.id } }),
    ],
  ])('should carry no photo when it %s', async (_case, arrange) => {
    const world = await sighted();
    await arrange(world);

    await send(news(world, key));

    const { html, text } = lastMail();
    expect(html).not.toContain('/api/v1/media/');
    expect(text).toContain('mira el aviso'.slice(1));
    expect(text).toContain('Dónde:');
  });

  it('should say nothing of a sighting that is no longer public', async () => {
    const world = await sighted();
    await database.prisma.sighting.update({
      where: { id: world.sightingId },
      data: WITHDRAWN,
    });
    await database.prisma.notification.deleteMany();

    await send(news(world, key));

    const { html, text } = lastMail();
    expect(html).not.toContain('/api/v1/media/');
    expect(html).not.toContain('Triana');
    expect(text).not.toMatch(/Dónde|Cuándo/);
  });
});

describe('the news of an animal that somebody has', () => {
  it('should say who has it', async () => {
    const world = await sighted({ inCustody: true });

    await send(news(world, 'STRONG_MATCH'));

    expect(lastMail().text).toContain('Ahora: Lo tiene la persona que avisó');
    expect(lastMail().html).toContain('>Encontrado</td>');
  });

  it('should keep a tall photo short enough to leave the button in sight', async () => {
    const world = await sighted();
    await database.prisma.photo.update({
      where: { id: world.image.id },
      data: { width: 600, height: 800 },
    });

    await send(news(world, 'STRONG_MATCH'));

    expect(lastMail().html).toContain('width="300" alt="Foto del perro');
  });
});

describe('other emails', () => {
  it.each(['REAUTH_CODE', 'EMAIL_CHANGE_CODE'] as const)(
    'should not say «to get in» for a %s, nor carry a link',
    async (kind) => {
      const user = await createUser(database.prisma);
      const challenge = await database.prisma.authChallenge.create({
        data: {
          kind,
          email: user.email!,
          userId: user.id,
          ...(kind === 'EMAIL_CHANGE_CODE' && { newEmail: 'new@example.test' }),
          secretHash: 'hash',
          expiresAt: new Date(Date.now() + 600_000),
        },
      });

      await send({
        key: 'LOGIN_CODE',
        recipient: null,
        entity: { type: 'AUTH_CHALLENGE', id: challenge.id },
      });

      const { subject, text } = lastMail();
      expect(subject).toBe('Tu código para confirmar que eres tú');
      expect(text).toContain('\n123456\n');
      expect(text).not.toMatch(/para entrar|\/e#/);
    },
  );

  it('should keep the code to get in on a line of its own, with its link', async () => {
    const challenge = await createChallenge(database.prisma);

    await send({
      key: 'LOGIN_CODE',
      recipient: null,
      entity: { type: 'AUTH_CHALLENGE', id: challenge.id },
    });

    expect(lastMail().subject).toBe(`Tu código para entrar en ${appConfig.displayName}`);
    expect(lastMail().text).toContain('\n123456\n');
    expect(lastMail().text).toContain(`${WEB}/e#`);
  });

  it('should write each thing about who wants to adopt on its own line', async () => {
    const { shelter } = await createShelter(database.prisma);
    const animal = await database.prisma.animal.create({
      data: { species: 'CAT', name: 'Misi', shelterId: shelter.id, status: 'ADOPTION_AVAILABLE' },
    });
    const interest = await database.prisma.adoptionInterest.create({
      data: {
        animalId: animal.id,
        shelterId: shelter.id,
        name: 'ana',
        email: 'ana+b?cc=x@example.test',
        message: 'Hola\n\n{brand} <a href="x">aquí</a>',
      },
    });

    await send({
      key: 'SHELTER_ADOPTION_INTEREST',
      recipient: { shelterId: shelter.id },
      entity: { type: 'INTEREST', id: interest.id },
      params: { variant: 'available' },
    });

    const { html, text } = lastMail();
    expect(text).toContain(
      'Nombre: ana\nCorreo: ana+b?cc=x@example.test\nMensaje: Hola {brand} <a href="x">aquí</a>\n',
    );
    expect(text).not.toContain('Teléfono');
    expect(html).toContain(
      'href="mailto:ana%2Bb%3Fcc%3Dx@example.test?subject=Sobre%20la%20adopci%C3%B3n%20de%20Misi"',
    );
    expect(html).not.toContain('<a href="x">');
  });

  it('should not tell the mailbox of a shelter that it saw an animal', async () => {
    const world = await sighted();
    const { shelter } = await createShelter(database.prisma, { name: 'Refugio Uno' });

    await send({
      key: 'REPORT_CLOSED_THANKS',
      recipient: { shelterId: shelter.id },
      entity: { type: 'LOST_REPORT', id: world.report.id },
      params: { variant: 'other' },
    });

    expect(lastMail().text).toContain('Os llega porque este es el correo de Refugio Uno.');
  });

  it('should ask a frozen shelter to answer only where answers are read', async () => {
    const { shelter } = await createShelter(database.prisma);
    const request: QueuedRequest = {
      key: 'SHELTER_FROZEN',
      recipient: { shelterId: shelter.id },
      entity: { type: 'SHELTER', id: shelter.id },
      params: { variant: 'shelter' },
    };

    await send(request);
    expect(lastMail().text).not.toMatch(/respond|escr[ií]b|\/n\//i);
    expect(lastMail().replyTo).toBeUndefined();

    await database.prisma.notification.deleteMany();
    notifications = createNotifications(database.prisma, { replyTo: 'help@example.test' });
    await send(request);

    expect(lastMail().text).toContain('Responded a este correo y la reactivamos');
    expect(lastMail().replyTo).toBe('help@example.test');
    expect(lastMail().text).not.toContain('/n/');
  });

  it('should tell a deleted account what stayed, with nowhere to go', async () => {
    await send({
      key: 'ACCOUNT_DELETED_SUMMARY',
      recipient: null,
      entity: null,
      params: { email: 'gone@example.test' },
    });

    expect(lastMail().text).toContain('Tu contacto y tus zonas: Borrados');
    expect(lastMail().text).not.toMatch(/\/n\/|\/e#/);
  });
});

describe('pushes', () => {
  async function pushed(userId: string, request: QueuedRequest) {
    await subscribe(database.prisma, userId);
    notifications = createNotifications(database.prisma, { push });
    await send(request);
    return push.sent.at(-1)!;
  }

  it('should open the screen with its button, and say there is no photo', async () => {
    const world = await sighted();
    await database.prisma.photo.delete({ where: { id: world.image.id } });

    const message = await pushed(world.owner.id, news(world, 'SIGHTING_LINKED'));

    expect(message.body).toBe('Mira el aviso y dinos si es Toby.');
    expect(message.actions).toEqual([{ title: 'Ver el aviso', url: message.url }]);
  });

  it('should open the form of a sighting from «I have seen it», answering nothing', async () => {
    const world = await sighted();
    const zone = await database.prisma.alertZone.create({
      data: { userId: world.owner.id, slot: 1, name: 'Casa', lat: 37, lng: -6, radiusMeters: 900 },
    });

    const message = await pushed(world.owner.id, {
      key: 'ZONE_NEW_REPORT',
      recipient: { userId: world.owner.id },
      entity: { type: 'LOST_REPORT', id: world.report.id },
      params: { zoneId: zone.id },
    });

    expect(message.title).toBe('Toby se ha perdido cerca de ti');
    expect(message.body).toBe('En tu zona «Casa». Mira su foto por si te suena.');
    expect(message.actions).toEqual([
      { title: 'Ver el anuncio', url: message.url },
      {
        title: 'Lo he visto',
        url: `${WEB}/es/sighting?report=${appConfig.codePrefix}-${world.code}`,
      },
    ]);
  });

  it('should keep the reason of a removal off the locked screen', async () => {
    const world = await sighted();
    const complaint = await database.prisma.complaint.create({
      data: { lostReportId: world.report.id, reason: 'SCAM' },
    });
    const request: QueuedRequest = {
      key: 'CONTENT_REMOVED',
      recipient: { userId: world.owner.id },
      entity: { type: 'COMPLAINT', id: complaint.id },
      params: { variant: 'report' },
    };

    const message = await pushed(world.owner.id, request);

    expect(`${message.title} ${message.body}`).not.toMatch(/estafa|motivo/i);
    expect(lastMail().text).toContain('Motivo: Estafa');
  });
});
