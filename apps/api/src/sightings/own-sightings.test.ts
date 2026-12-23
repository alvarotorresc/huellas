import { randomUUID } from 'node:crypto';
import { SIGHTING_TOKEN_HEADER } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { storedKeys } from '../animals/testing/fake-photos.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { MagicLinksService } from './magic-links.service.js';
import { SightingTokens } from './sighting-tokens.js';
import {
  createReport,
  createUser,
  createWorld,
  created,
  errorOf,
  LIKE_TOBY,
  messagesAbout,
  north,
  seenDog,
  solvedCaptcha,
  somewhere,
  Visitor,
} from './testing/world.js';
import type { World } from './testing/world.js';

let world: World;

beforeAll(async () => {
  world = await createWorld('own');
});
afterAll(async () => {
  await world.close();
});

const visitor = (userId?: string) => new Visitor(world, userId);
const email = () => `finder-${randomUUID()}@example.test`;

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/** Somebody without an account and the sighting they have just published. */
async function published(data: object = {}, options: { photo?: string } = {}) {
  const somebody = visitor();
  const at = somewhere();
  const response = await somebody.publish(seenDog(at, data), options);
  expect(response.body).not.toHaveProperty('error');
  const { sighting, sightingToken } = created(response);
  const act = (method: Method, path = '', token = sightingToken) =>
    somebody.send(method, `/sightings/${sighting.id}${path}`).set(SIGHTING_TOKEN_HEADER, token);
  return { somebody, at, sighting, id: sighting.id, token: sightingToken, act };
}

const rowOf = (id: string) =>
  world.prisma.sighting.findUniqueOrThrow({
    where: { id },
    include: { contact: true, photos: true, magicLinks: { orderBy: { createdAt: 'asc' } } },
  });

const tokens = new SightingTokens();

/** The token the email of the latest link of a sighting carries. */
async function linkOf(sightingId: string): Promise<string> {
  const link = await world.prisma.magicLink.findFirstOrThrow({
    where: { sightingId, revokedAt: null },
  });
  return tokens.link(link.id);
}

const exchange = (token: string) =>
  visitor().send('post', '/auth/sighting-link/exchange').send({ token });

const sessionOf = (response: { body: unknown }) =>
  (response.body as { data: { sightingId: string; sightingToken: string } }).data;

describe('who may act on a sighting', () => {
  it('should answer that it does not exist to anybody but its author', async () => {
    const mine = await published();
    const other = await published();
    const stranger = await createUser(world);

    const attempts = await Promise.all([
      visitor().send('get', `/sightings/${mine.id}`),
      mine.act('get', '', other.token),
      mine.act('patch', '', other.token).send({ comment: 'Mío' }),
      mine.act('post', '/close', other.token),
      mine.act('post', '/links', other.token).send({ reportCodes: [] }),
      mine.act('delete', '/photo', other.token),
      mine.act('get', '', `${mine.token}x`),
      visitor(stranger).send('get', `/sightings/${mine.id}`),
      visitor().send('get', `/sightings/${randomUUID()}`),
    ]);

    expect(attempts.map((response) => response.status)).toEqual(Array(9).fill(404));
    expect((await mine.act('get')).status).toBe(200);
    expect((await rowOf(mine.id)).comment).toBeNull();
  });

  it('should let the account that published it in, and list only its own', async () => {
    const userId = await createUser(world);
    const somebody = visitor(userId);
    const { sighting } = created(await somebody.publish(seenDog(somewhere())));
    await published();

    const one = await somebody.send('get', `/sightings/${sighting.id}`);
    const all = await somebody.send('get', '/me/sightings');
    const nobody = await visitor().send('get', '/me/sightings');

    expect(one.status).toBe(200);
    expect(all.body).toMatchObject({ data: [{ id: sighting.id }] });
    expect((all.body as { data: unknown[] }).data).toHaveLength(1);
    expect(nobody.status).toBe(401);
  });

  it('should ask for a new link once the session is over', async () => {
    const { id, act } = await published();

    const response = await act('get', '', tokens.session(id, null, Date.now() - 2 * 3_600_000));

    expect(response.status).toBe(401);
  });
});

describe('the magic link', () => {
  it('should open its own sighting again and again', async () => {
    const mine = await published({ contact: { email: email() } });
    const other = await published({ contact: { email: email() } });
    const link = await linkOf(mine.id);

    const first = sessionOf(await exchange(link));
    const second = sessionOf(await exchange(link));

    expect([first.sightingId, second.sightingId]).toEqual([mine.id, mine.id]);
    expect((await mine.act('get', '', first.sightingToken)).status).toBe(200);
    expect((await other.act('get', '', first.sightingToken)).status).toBe(404);
  });

  it('should revoke the previous link and its sessions when another is asked for', async () => {
    const address = email();
    const { id, act, sighting } = await published({ contact: { email: address } });
    const old = await linkOf(id);
    const oldSession = sessionOf(await exchange(old)).sightingToken;

    const response = await visitor()
      .send('post', '/sightings/magic-link')
      .send({ email: address.toUpperCase(), captcha: await solvedCaptcha(world) });
    await magicLinksSettled();

    expect([response.status, response.body]).toEqual([202, { data: {} }]);
    const fresh = await linkOf(id);
    expect(fresh).not.toBe(old);
    expect(errorOf(await exchange(old)).code).toBe('LINK_EXPIRED');
    expect((await act('get', '', oldSession)).status).toBe(401);
    expect((await act('get', '', sessionOf(await exchange(fresh)).sightingToken)).status).toBe(200);
    const sent = await messagesAbout(world, sighting.id);
    expect(sent.map((message) => [message.key, message.recipientSightingId])).toEqual([
      ['SIGHTING_MAGIC_LINK', id],
      ['SIGHTING_MAGIC_LINK', id],
    ]);
  });

  it('should answer the same about an address nobody has used, and ask for a captcha', async () => {
    const unknown = await visitor()
      .send('post', '/sightings/magic-link')
      .send({ email: email(), captcha: await solvedCaptcha(world) });
    const robot = await visitor().send('post', '/sightings/magic-link').send({ email: email() });
    await magicLinksSettled();

    expect([unknown.status, unknown.body]).toEqual([202, { data: {} }]);
    expect(errorOf(robot).code).toBe('CAPTCHA_REQUIRED');
  });

  it('should stop sending after three a day for one sighting', async () => {
    const address = email();
    const { id } = await published({ contact: { email: address } });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await visitor()
        .send('post', '/sightings/magic-link')
        .send({ email: address, captcha: await solvedCaptcha(world) });
      expect(response.status).toBe(202);
      await magicLinksSettled();
    }

    // The one sent on publishing and three more.
    expect(await world.prisma.magicLink.count({ where: { sightingId: id } })).toBe(4);
  });

  it('should say why it stopped working once the sighting is closed', async () => {
    const { id, act } = await published({ contact: { email: email() } });
    const link = await linkOf(id);
    await act('post', '/close');

    const response = await exchange(link);

    expect(response.status).toBe(400);
    expect(errorOf(response)).toMatchObject({
      code: 'LINK_EXPIRED',
      details: { status: 'CLOSED' },
    });
    expect(errorOf(await exchange('s.not-a-real-token')).code).toBe('LINK_EXPIRED');
  });

  it('should follow the address when it changes', async () => {
    const { id, act } = await published({ contact: { email: email() } });
    const old = await linkOf(id);

    const response = await act('patch').send({ contact: { email: email() } });

    expect(response.status).toBe(200);
    expect(await linkOf(id)).not.toBe(old);
    expect(errorOf(await exchange(old)).code).toBe('LINK_EXPIRED');
  });

  it('should die when the address is taken away', async () => {
    const { id, act } = await published({ contact: { email: email() } });
    const old = await linkOf(id);

    await act('patch').send({ contact: { phone: '+34655443322' } });

    expect(errorOf(await exchange(old)).code).toBe('LINK_EXPIRED');
    expect(await world.prisma.magicLink.count({ where: { sightingId: id, revokedAt: null } })).toBe(
      0,
    );
  });
});

describe('editing', () => {
  it('should change what was said and keep the zone unless the place moves', async () => {
    const { id, at, act, sighting } = await published();

    const described = await act('patch').send({ comment: 'Sigue allí', colors: ['BLACK'] });
    const moved = await act('patch').send({ location: { ...north(3000, at), source: 'ADDRESS' } });

    expect(described.body).toMatchObject({
      data: { comment: 'Sigue allí', colors: ['BLACK'], location: sighting.location },
    });
    expect(moved.body).toMatchObject({
      data: { exactLocation: north(3000, at), locationSource: 'ADDRESS' },
    });
    expect(moved.body).not.toMatchObject({ data: { location: sighting.location } });
    expect((await rowOf(id)).comment).toBe('Sigue allí');
  });

  it('should let the author correct where and when it was', async () => {
    const { id, at, act } = await published({ areaLabel: 'Triana' });
    const occurredAt = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();

    const named = await act('patch').send({ occurredAt, location: { ...at, source: 'DEVICE' } });
    const moved = await act('patch').send({
      location: { ...north(3000, at), source: 'DEVICE' },
    });

    expect(named.body).toMatchObject({ data: { occurredAt, areaLabel: 'Triana' } });
    expect(moved.body).toMatchObject({ data: { areaLabel: null } });
    expect((await rowOf(id)).occurredAt.toISOString()).toBe(occurredAt);
  });

  it('should answer a place outside the country as publishing does', async () => {
    const { act } = await published();

    const response = await act('patch').send({
      location: { lat: 48.85, lng: 2.35, source: 'DEVICE' },
    });

    expect([response.status, errorOf(response).code]).toEqual([400, 'OUTSIDE_ACTIVE_COUNTRY']);
  });

  it('should keep the rules between fields', async () => {
    const { id, act } = await published({ collar: 'YES', collarColor: 'BLACK' });

    const held = await act('patch').send({ inCustody: true, currentLocation: 'HOME' });
    const reachable = await act('patch').send({
      inCustody: true,
      currentLocation: 'HOME',
      contact: { phone: '+34655443322' },
    });
    const gone = await act('patch').send({ inCustody: false, collar: 'NO' });

    expect(errorOf(held).code).toBe('CONTACT_REQUIRED');
    expect(reachable.status).toBe(200);
    expect(gone.body).toMatchObject({ data: { currentLocation: null, collarColor: null } });
    expect((await rowOf(id)).contact).not.toBeNull();
  });

  it.each([
    [{ comment: 'Escribe a ana@example.org' }, 'CONTACT_IN_TEXT'],
    [{ location: { lat: 48.85, lng: 2.35, source: 'DEVICE' } }, 'OUTSIDE_ACTIVE_COUNTRY'],
    [{ occurredAt: '2199-01-01T00:00:00Z' }, 'VALIDATION_ERROR'],
    [{ captcha: 'x' }, 'VALIDATION_ERROR'],
  ])('should refuse %o', async (changes, code) => {
    const { act } = await published();

    const response = await act('patch').send(changes);

    expect(errorOf(response).code).toBe(code);
    expect(JSON.stringify(response.body)).not.toContain('ana@example.org');
  });

  it('should not change the species of a sighting already compared', async () => {
    const home = somewhere();
    await createReport(world, home);
    const somebody = visitor();
    const { sighting, sightingToken } = created(await somebody.publish(seenDog(home, LIKE_TOBY)));

    const response = await somebody
      .send('patch', `/sightings/${sighting.id}`)
      .set(SIGHTING_TOKEN_HEADER, sightingToken)
      .send({ species: 'CAT' });

    expect([response.status, errorOf(response).code]).toEqual([409, 'SPECIES_LOCKED']);
  });

  it('should find new suggestions when the description changes', async () => {
    const home = somewhere();
    await createReport(world, home);
    const somebody = visitor();
    const { sighting, sightingToken } = created(
      await somebody.publish(
        seenDog(north(300, home), { colors: ['BLACK'], size: 'LARGE', coatLength: 'LONG' }),
      ),
    );
    expect(await world.prisma.match.count({ where: { sightingId: sighting.id } })).toBe(0);

    await somebody
      .send('patch', `/sightings/${sighting.id}`)
      .set(SIGHTING_TOKEN_HEADER, sightingToken)
      .send(LIKE_TOBY);

    expect(await world.prisma.match.count({ where: { sightingId: sighting.id } })).toBe(1);
  });

  it('should tell the owners it is linked to what changed, but not the contact', async () => {
    const home = somewhere();
    const report = await createReport(world, home);
    const somebody = visitor();
    const { sighting, sightingToken } = created(
      await somebody.publish(seenDog(home, { ...LIKE_TOBY, fromReportCode: report.code })),
    );
    const edit = (changes: object) =>
      somebody
        .send('patch', `/sightings/${sighting.id}`)
        .set(SIGHTING_TOKEN_HEADER, sightingToken)
        .send(changes);
    // Without push nothing carries this message yet, so the request to send it is watched.
    const notify = vi.spyOn(world.app.get<NotificationPort>(NOTIFICATION_PORT), 'notify');
    const updates = () =>
      notify.mock.calls
        .map(([, message]) => message)
        .filter((message) => message.key === 'LINKED_SIGHTING_UPDATED');

    await edit({ contact: { phone: '+34655443322' } });
    await edit({ colors: ['BROWN', 'WHITE'] });
    expect(updates()).toEqual([]);

    await edit({ comment: 'Cerca del parque' });
    await edit({ comment: 'En el parque' });

    const [first, second, ...others] = updates();
    expect(others).toEqual([]);
    expect(first).toMatchObject({
      recipient: { userId: report.ownerUserId },
      entity: { type: 'SIGHTING', id: sighting.id },
      params: { lostReportId: report.id },
    });
    // Edits close together share the occurrence, so they are one message.
    expect(second!.occurrence).toBe(first!.occurrence);
    notify.mockRestore();
  });

  it('should only let a confirmed sighting change what does not count', async () => {
    const { id, act } = await published({ inCustody: false }, { photo: 'image one' });
    await world.prisma.sighting.update({ where: { id }, data: { status: 'CONFIRMED' } });

    const allowed = await act('patch').send({
      comment: 'Ahora está en el veterinario',
      marksNote: 'Cojea un poco',
      sensitive: true,
    });
    const locked = await act('patch').send({ colors: ['BLACK'], comment: 'x' });
    const moved = await act('patch').send({
      occurredAt: new Date().toISOString(),
      location: { ...somewhere(), source: 'DEVICE' },
    });

    expect(allowed.status).toBe(200);
    expect(allowed.body).toMatchObject({
      data: {
        editableFields: ['comment', 'currentLocation', 'photo', 'marksNote'],
        photo: { sensitive: true },
        expiresOn: null,
      },
    });
    expect([locked.status, errorOf(locked).code]).toEqual([409, 'FIELD_LOCKED_WHILE_CONFIRMED']);
    expect(errorOf(locked).details).toEqual([{ field: 'colors', code: 'locked' }]);
    expect(errorOf(moved).code).toBe('FIELD_LOCKED_WHILE_CONFIRMED');
  });

  it.each([
    ['WITHDRAWN', { statusBeforeWithdrawal: 'ACTIVE' as const }, 'CONTENT_WITHDRAWN'],
    ['ARCHIVED', {}, 'SIGHTING_NOT_EDITABLE'],
  ] as const)('should change nothing of a %s sighting', async (status, extra, code) => {
    const { id, act } = await published();
    await world.prisma.sighting.update({ where: { id }, data: { status, ...extra } });

    const answers = [
      await act('patch').send({ comment: 'x' }),
      await act('post', '/close'),
      await act('put', '/photo').attach('photo', Buffer.from('image'), 'a.jpg'),
      await act('delete', '/photo'),
    ];

    expect(answers.map((response) => errorOf(response).code)).toEqual(Array(4).fill(code));
    expect((await act('get')).body).toMatchObject({ data: { editableFields: [] } });
  });
});

describe('closing', () => {
  it('should close once and stop the match that was waiting', async () => {
    const home = somewhere();
    await createReport(world, home);
    const somebody = visitor();
    const { sighting, sightingToken } = created(await somebody.publish(seenDog(home, LIKE_TOBY)));
    const close = () =>
      somebody
        .send('post', `/sightings/${sighting.id}/close`)
        .set(SIGHTING_TOKEN_HEADER, sightingToken);

    const first = await close();
    const second = await close();

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toMatchObject({ data: { status: 'CLOSED', editableFields: [] } });
    const [message] = await messagesAbout(world, sighting.id);
    expect(message).toMatchObject({ key: 'STRONG_MATCH', status: 'CANCELLED' });
  });
});

describe('the photo', () => {
  it('should be added, replaced and removed, leaving no file behind', async () => {
    const { id, act } = await published();
    const before = storedKeys().size;
    const put = (content: string) =>
      act('put', '/photo').field('focalX', '0.3').attach('photo', Buffer.from(content), 'a.jpg');

    const added = await put('image one');
    await act('patch').send({ sensitive: true });
    const replaced = await put('image two');

    expect(added.body).toMatchObject({ data: { photo: { focal: { x: 0.3, y: 0.5 } } } });
    expect(replaced.body).toMatchObject({ data: { photo: { sensitive: true } } });
    expect(storedKeys().size).toBe(before + 1);
    expect((await rowOf(id)).photos).toHaveLength(1);

    expect((await act('delete', '/photo')).status).toBe(204);
    expect(storedKeys().size).toBe(before);
    expect((await rowOf(id)).photos).toEqual([]);
  });

  it('should ask for the file and refuse what is not a photo', async () => {
    const { act } = await published();
    const before = storedKeys().size;

    const missing = await act('put', '/photo');
    const wrong = await act('put', '/photo').attach('photo', Buffer.from('<html>'), 'a.jpg');

    expect(errorOf(missing).code).toBe('VALIDATION_ERROR');
    expect(errorOf(wrong).code).toBe('UNSUPPORTED_MEDIA');
    expect(storedKeys().size).toBe(before);
  });
});

async function magicLinksSettled(): Promise<void> {
  await world.app.get(MagicLinksService).settled();
}
