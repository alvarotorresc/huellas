import { randomUUID } from 'node:crypto';
import { distanceMeters } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { storedFiles } from '../animals/testing/fake-photos.js';
import { expectNoPersonalData } from '../common/testing/public-response.js';
import { SuggestionsService } from '../matching/suggestions.service.js';
import {
  ago,
  createReport,
  createUser,
  createWorld,
  created,
  errorOf,
  HOUR,
  LIKE_TOBY,
  matchesOf,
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
  world = await createWorld('publish');
});
afterAll(async () => {
  await world.close();
});

const visitor = (userId?: string) => new Visitor(world, userId);
const email = () => `finder-${randomUUID()}@example.test`;
const PHONE = '+34655443322';

const rowOf = (id: string) =>
  world.prisma.sighting.findUniqueOrThrow({
    where: { id },
    include: { contact: true, photos: true, magicLinks: true },
  });

describe('publishing without an account', () => {
  it('should publish with the four obligatory answers, a photo and a comment', async () => {
    const at = somewhere();

    const response = await visitor().publish(seenDog(at, { comment: 'Cruzaba el puente' }), {
      photo: 'image of a dog',
    });

    expect(response.status).toBe(201);
    const { sighting, sightingToken, candidates, bornLinked } = created(response);
    expect(sighting).toMatchObject({
      status: 'ACTIVE',
      inCustody: false,
      comment: 'Cruzaba el puente',
      contact: null,
      exactLocation: at,
      links: [],
    });
    expect(sighting.photo).not.toBeNull();
    expect(sighting.expiresOn).not.toBeNull();
    expect(sightingToken).toBeTruthy();
    expect(candidates).toEqual([]);
    expect(bornLinked).toBe(false);

    const published = sighting.location!;
    expect(distanceMeters(at, published)).toBeGreaterThan(20);
    expect(distanceMeters(at, published)).toBeLessThanOrEqual(500);
    const row = await rowOf(sighting.id);
    expect(row).toMatchObject({ authorUserId: null, contact: null, magicLinks: [] });
    expect(await messagesAbout(world, sighting.id)).toEqual([]);
  });

  it('should keep the contact encrypted and email a link to manage the sighting', async () => {
    const address = email();

    const response = await visitor().publish(
      seenDog(somewhere(), { contact: { email: address, phone: '+34 655 44 33 22' } }),
    );

    const { sighting } = created(response);
    expect(sighting.contact).toEqual({ email: address, phone: PHONE });
    const row = await rowOf(sighting.id);
    const stored = Buffer.from(row.contact!.emailCiphertext!).toString('latin1');
    expect(stored).not.toContain(address);
    expect(row.contact!.emailDigest).not.toContain(address);
    expect(row.magicLinks).toHaveLength(1);

    const [message, ...others] = await messagesAbout(world, sighting.id);
    expect(others).toEqual([]);
    expect(message).toMatchObject({
      key: 'SIGHTING_MAGIC_LINK',
      recipientSightingId: sighting.id,
    });
    expect(JSON.stringify(message!.params)).not.toContain(address);
    expect(JSON.stringify(message!.params)).not.toContain(row.magicLinks[0]!.id);
    expect(world.logs.join('')).not.toContain(address);
    expect(world.logs.join('')).not.toContain(PHONE);
  });

  it('should ask for a captcha and refuse a wrong one', async () => {
    const data = seenDog(somewhere());

    const missing = await visitor().publish({ ...data, captcha: undefined });
    const wrong = await visitor().publish({ ...data, captcha: 'bm90IGEgc29sdXRpb24=' });

    expect([missing.status, errorOf(missing).code]).toEqual([400, 'CAPTCHA_REQUIRED']);
    expect([wrong.status, errorOf(wrong).code]).toEqual([400, 'CAPTCHA_INVALID']);
  });

  it('should require the contact of whoever has the animal', async () => {
    const response = await visitor().publish(
      seenDog(somewhere(), { inCustody: true, currentLocation: 'HOME' }),
    );

    expect([response.status, errorOf(response).code]).toEqual([400, 'CONTACT_REQUIRED']);
  });

  it.each(['comment', 'marksNote'])(
    'should refuse a phone number in %s, saying where it goes',
    async (field) => {
      const at = somewhere();

      const response = await visitor().publish(seenDog(at, { [field]: 'Llámame al 655 44 33 22' }));

      expect(response.status).toBe(400);
      expect(errorOf(response)).toMatchObject({
        code: 'CONTACT_IN_TEXT',
        message: expect.stringContaining('en su campo') as string,
        details: [{ field: `data.${field}`, code: 'CONTACT_IN_TEXT' }],
      });
      expect(JSON.stringify(response.body)).not.toContain('655');
      expect(world.logs.join('')).not.toContain('655 44');
    },
  );

  it('should refuse politely whatever happened outside Spain', async () => {
    const paris = { lat: 48.8566, lng: 2.3522 };

    const response = await visitor().publish(seenDog(paris, { contact: { email: email() } }));

    expect(response.status).toBe(400);
    expect(errorOf(response)).toMatchObject({
      code: 'OUTSIDE_ACTIVE_COUNTRY',
      message: 'De momento solo se puede publicar en España.',
    });
    expect(await world.prisma.sighting.count({ where: { exactLat: paris.lat } })).toBe(0);
  });

  it('should not take a moment that has not happened', async () => {
    const response = await visitor().publish(seenDog(somewhere(), { occurredAt: ago(-2) }));

    expect([response.status, errorOf(response).code]).toEqual([400, 'VALIDATION_ERROR']);
  });

  it('should be closed where anonymous posting is suspended, but not to accounts', async () => {
    const at = somewhere();
    const admin = await createUser(world);
    const suspension = await world.prisma.anonymousPostingSuspension.create({
      data: {
        scope: 'AREA',
        lat: at.lat,
        lng: at.lng,
        radiusMeters: 2000,
        reason: 'test',
        startsAt: new Date(Date.now() - 1000),
        createdByUserId: admin,
      },
    });

    const anonymous = await visitor().publish(seenDog(at));
    const signedIn = await visitor(await createUser(world)).publish(seenDog(at));
    await world.prisma.anonymousPostingSuspension.delete({ where: { id: suspension.id } });

    expect([anonymous.status, errorOf(anonymous).code]).toEqual([
      403,
      'ANONYMOUS_POSTING_SUSPENDED',
    ]);
    expect(signedIn.status).toBe(201);
  });

  it('should let one origin publish three times an hour', async () => {
    const somebody = visitor();
    const statuses: number[] = [];

    for (let attempt = 0; attempt < 4; attempt += 1) {
      statuses.push((await somebody.publish(seenDog(somewhere()))).status);
    }

    expect(statuses).toEqual([201, 201, 201, 429]);
  });

  it('should keep nothing of a photo that cannot be read', async () => {
    const before = storedFiles.size;
    const at = somewhere();

    const response = await visitor().publish(seenDog(at), { photo: '<html>not a photo' });

    expect([response.status, errorOf(response).code]).toEqual([415, 'UNSUPPORTED_MEDIA']);
    expect(storedFiles.size).toBe(before);
    expect(await world.prisma.sighting.count({ where: { exactLat: at.lat } })).toBe(0);
  });

  it('should mark a sensitive photo', async () => {
    const response = await visitor().publish(
      seenDog(somewhere(), { sensitive: true, focal: { x: 0.2, y: 0.9 } }),
      { photo: 'image of a hurt dog' },
    );

    expect(created(response).sighting.photo).toMatchObject({
      sensitive: true,
      focal: { x: 0.2, y: 0.9 },
    });
  });
});

describe('a bad connection', () => {
  it('should answer every retry with the same sighting and spend nothing more', async () => {
    const somebody = visitor();
    const key = randomUUID();
    const at = somewhere();
    const data = seenDog(at, {
      inCustody: true,
      currentLocation: 'VET',
      contact: { email: email() },
    });
    const first = await somebody.publish(data, { key, photo: 'image one' });
    const files = storedFiles.size;

    // Each retry solves a new captcha, or none at all: it is still the same request.
    const second = await somebody.publish(data, { key, photo: 'image one' });
    const third = await somebody.publish(
      { ...data, captcha: undefined },
      { key, photo: 'image one' },
    );

    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
    const { id } = created(first).sighting;
    expect([created(second).sighting.id, created(third).sighting.id]).toEqual([id, id]);
    expect(created(second).sightingToken).toBeTruthy();
    expect(await world.prisma.sighting.count({ where: { exactLat: at.lat } })).toBe(1);
    expect(await world.prisma.magicLink.count({ where: { sightingId: id } })).toBe(1);
    expect(await messagesAbout(world, id)).toHaveLength(1);
    expect(storedFiles.size).toBe(files);
    // Two more publications still fit in the hour.
    expect((await somebody.publish(seenDog(somewhere()))).status).toBe(201);
    expect((await somebody.publish(seenDog(somewhere()))).status).toBe(201);
  });

  it('should repeat what it said about the reports, however the sighting changed since', async () => {
    const home = somewhere();
    await createReport(world, home);
    // Outside the grid of places, so that it is nobody else's neighbour.
    const faraway = { lat: 37.45, lng: -4.55 };
    const distant = await createReport(world, faraway);
    const somebody = visitor();
    const key = randomUUID();
    const data = seenDog(north(600, home), { ...LIKE_TOBY });
    const fromPage = seenDog(somewhere(), { colors: ['BLACK'], fromReportCode: distant.code });
    const otherKey = randomUUID();
    const first = created(await somebody.publish(data, { key }));
    const loose = created(await somebody.publish(fromPage, { key: otherKey }));
    // Asking again after moving the sighting would otherwise measure the distance again.
    await somebody
      .send('patch', `/sightings/${first.sighting.id}`)
      .set('X-Sighting-Token', first.sightingToken)
      .send({ location: { ...north(3_000, home), source: 'DEVICE' } })
      .expect(200);
    await somebody
      .send('patch', `/sightings/${loose.sighting.id}`)
      .set('X-Sighting-Token', loose.sightingToken)
      .send({ location: { ...north(1_000, faraway), source: 'DEVICE' } })
      .expect(200);

    const again = created(await somebody.publish(data, { key }));
    const looseAgain = created(await somebody.publish(fromPage, { key: otherKey }));

    expect(first.candidates).toHaveLength(1);
    expect(again.candidates).toEqual(first.candidates);
    expect(loose.notLinkedReason).toBe('TOO_FAR');
    expect([looseAgain.bornLinked, looseAgain.notLinkedReason]).toEqual([false, 'TOO_FAR']);
  });

  it('should leave out of a repeated answer the reports that have closed', async () => {
    const home = somewhere();
    const report = await createReport(world, home);
    const somebody = visitor();
    const key = randomUUID();
    const data = seenDog(north(600, home), LIKE_TOBY);
    await somebody.publish(data, { key });
    await world.prisma.lostReport.update({
      where: { id: report.id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });

    const again = created(await somebody.publish(data, { key }));

    expect(again.candidates).toEqual([]);
  });

  it('should open no new session for a repeated request, nor tell more once it ends', async () => {
    const somebody = visitor();
    const key = randomUUID();
    const contact = { email: email() };
    const data = seenDog(somewhere(), { contact, chipNumber: '941000000000077' });
    const first = created(await somebody.publish(data, { key }));
    const read = (token: string) =>
      somebody.send('get', `/sightings/${first.sighting.id}`).set('X-Sighting-Token', token);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + HOUR / 2 });

    const soon = created(await somebody.publish(data, { key }));
    vi.setSystemTime(Date.now() + HOUR);
    const later = created(await somebody.publish(data, { key }));
    const refused = await read(later.sightingToken);
    vi.useRealTimers();

    expect([soon.sightingToken, later.sightingToken]).toEqual(Array(2).fill(first.sightingToken));
    expect(soon.sighting.contact).toEqual(contact);
    expect(later.sighting).toMatchObject({
      id: first.sighting.id,
      contact: null,
      exactLocation: null,
      chipNumber: null,
    });
    expect(refused.status).toBe(401);
  });

  it('should spend neither allowance nor captcha when the fault is ours', async () => {
    const somebody = visitor();
    const key = randomUUID();
    const data = { ...seenDog(somewhere()), captcha: await solvedCaptcha(world) };
    const matching = vi
      .spyOn(world.app.get(SuggestionsService), 'onSighting')
      .mockRejectedValueOnce(new Error('matching is down'));

    const failed = await somebody.publish(data, { key });
    // Its captcha is good for the same request and nothing else.
    const other = await somebody.publish(data);
    const changed = await somebody.publish({ ...data, comment: 'Cojea' }, { key });
    const retry = await somebody.publish(data, { key });
    matching.mockRestore();

    expect(failed.status).toBe(500);
    expect([errorOf(other).code, errorOf(changed).code]).toEqual([
      'CAPTCHA_INVALID',
      'CAPTCHA_INVALID',
    ]);
    expect(retry.status).toBe(201);
    // Three an hour, and only the one that was published counts.
    expect((await somebody.publish(seenDog(somewhere()))).status).toBe(201);
    expect((await somebody.publish(seenDog(somewhere()))).status).toBe(201);
    expect((await somebody.publish(seenDog(somewhere()))).status).toBe(429);
  });

  it('should publish once when the same request arrives twice at once', async () => {
    const somebody = visitor();
    const key = randomUUID();
    const at = somewhere();
    const data = seenDog(at);

    const [a, b] = await Promise.all([
      somebody.publish(data, { key }),
      somebody.publish(data, { key }),
    ]);

    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(errorOf(a.status === 409 ? a : b).code).toBe('REQUEST_IN_PROGRESS');
    expect(await world.prisma.sighting.count({ where: { exactLat: at.lat } })).toBe(1);
  });

  it('should not take the same key for a different sighting', async () => {
    const somebody = visitor();
    const key = randomUUID();
    const at = somewhere();
    await somebody.publish(seenDog(at), { key });

    const response = await somebody.publish(seenDog(north(50, at)), { key });

    expect([response.status, errorOf(response).code]).toEqual([409, 'IDEMPOTENCY_KEY_REUSED']);
  });

  it('should ask for the key', async () => {
    const response = await visitor()
      .send('post', '/sightings')
      .field('data', JSON.stringify(seenDog(somewhere())));

    expect(errorOf(response).code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });
});

describe('publishing with an account', () => {
  it('should need no captcha and send no link', async () => {
    const userId = await createUser(world);

    const response = await visitor(userId).publish(
      seenDog(somewhere(), { contact: { email: email() } }),
    );

    expect(response.status).toBe(201);
    const { sighting } = created(response);
    const row = await rowOf(sighting.id);
    expect(row).toMatchObject({ authorUserId: userId, magicLinks: [] });
    expect(await messagesAbout(world, sighting.id)).toEqual([]);
  });
});

describe('is it any of these?', () => {
  it('should offer the reports it resembles, with their score and nothing personal', async () => {
    const home = somewhere();
    const ownerPhone = '+34611222333';
    const report = await createReport(world, home, {
      marksNote: 'Muy asustadizo',
      chipNumber: '941000012345678',
    });
    await createReport(world, north(100, home), { species: 'CAT' });

    const response = await visitor().publish(seenDog(north(600, home), LIKE_TOBY));

    const { candidates } = created(response);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      report: { code: `L-${report.code}`, name: 'Toby', chipLast4: '5678' },
      score: expect.any(Number) as number,
      explanation: { distanceBand: 'LT_1', matched: expect.arrayContaining(['SIZE']) as [] },
    });
    expect(candidates[0]!.score).toBeGreaterThanOrEqual(40);
    expectNoPersonalData(candidates, {
      exactPoints: [home],
      secrets: [ownerPhone, '941000012345678'],
    });
  });

  it('should announce a strong match only two minutes later', async () => {
    const home = somewhere();
    const report = await createReport(world, home);

    const response = await visitor().publish(seenDog(north(300, home), LIKE_TOBY));

    const { sighting } = created(response);
    const [message] = await messagesAbout(world, sighting.id);
    expect(message).toMatchObject({
      key: 'STRONG_MATCH',
      status: 'PENDING',
      recipientUserId: report.ownerUserId,
    });
    expect(message!.notBefore.getTime() - Date.now()).toBeGreaterThan(100_000);
  });

  it('should say it at once, and only once, when the finder recognises it', async () => {
    const home = somewhere();
    const report = await createReport(world, home);
    const other = await createReport(world, north(200, home));
    const somebody = visitor();
    const first = await somebody.publish(seenDog(north(300, home), LIKE_TOBY));
    const { sighting, sightingToken } = created(first);

    const response = await somebody
      .send('post', `/sightings/${sighting.id}/links`)
      .set('X-Sighting-Token', sightingToken)
      .send({ reportCodes: [`L-${report.code}`] });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      data: { links: [{ reportCode: `L-${report.code}`, reportName: 'Toby' }] },
    });
    const messages = await messagesAbout(world, sighting.id);
    const about = (ownerUserId: string) =>
      messages
        .filter((message) => message.recipientUserId === ownerUserId)
        .map((message) => [message.key, message.status]);
    expect(about(report.ownerUserId)).toEqual([['SIGHTING_LINKED', 'PENDING']]);
    // The report they did not choose still hears from the match, when its time comes.
    expect(about(other.ownerUserId)).toEqual([['STRONG_MATCH', 'PENDING']]);
  });

  it('should record nothing when the answer is none of these', async () => {
    const home = somewhere();
    await createReport(world, home);
    const somebody = visitor();
    const { sighting, sightingToken } = created(
      await somebody.publish(seenDog(north(300, home), LIKE_TOBY)),
    );

    const response = await somebody
      .send('post', `/sightings/${sighting.id}/links`)
      .set('X-Sighting-Token', sightingToken)
      .send({ reportCodes: [] });

    expect(response.status).toBe(200);
    expect(await matchesOf(world, sighting.id)).toMatchObject([
      { origin: 'SUGGESTED', endorsedBySighterAt: null },
    ]);
    const [message] = await messagesAbout(world, sighting.id);
    expect(message).toMatchObject({ key: 'STRONG_MATCH', status: 'PENDING' });
  });

  it('should only link what was a candidate', async () => {
    const home = somewhere();
    const cat = await createReport(world, home, { species: 'CAT' });
    const somebody = visitor();
    const { sighting, sightingToken } = created(await somebody.publish(seenDog(home, LIKE_TOBY)));

    const answers = [];
    for (const code of [cat.code, 'ZZZZZ', 'not a code']) {
      const response = await somebody
        .send('post', `/sightings/${sighting.id}/links`)
        .set('X-Sighting-Token', sightingToken)
        .send({ reportCodes: [code] });
      answers.push(errorOf(response).code);
    }

    expect(answers).toEqual(Array(3).fill('REPORT_NOT_A_CANDIDATE'));
  });
});

describe('from the page of a report', () => {
  it('should be born linked to it, telling its owner once', async () => {
    const home = somewhere();
    const report = await createReport(world, home);
    // Another one that resembles it, which the finder is not asked about.
    await createReport(world, north(100, home));

    const response = await visitor().publish(
      seenDog(north(300, home), { ...LIKE_TOBY, fromReportCode: `l-${report.code.toLowerCase()}` }),
    );

    const { sighting, bornLinked, notLinkedReason, candidates } = created(response);
    expect({ bornLinked, notLinkedReason, candidates }).toEqual({
      bornLinked: true,
      notLinkedReason: undefined,
      candidates: [],
    });
    expect(sighting.links).toEqual([{ reportCode: `L-${report.code}`, reportName: 'Toby' }]);
    const matches = await matchesOf(world, sighting.id);
    expect(matches.find((match) => match.lostReportId === report.id)).toMatchObject({
      origin: 'LINKED_FROM_PUBLIC_PAGE',
      status: 'PENDING',
      score: expect.any(Number) as number,
    });
    expect(sighting.editableFields).not.toContain('species');
    const messages = await messagesAbout(world, sighting.id);
    expect(
      messages
        .filter((message) => message.recipientUserId === report.ownerUserId)
        .map((message) => message.key),
    ).toEqual(['SIGHTING_LINKED']);
  });

  it('should be born linked with nothing to compare, days later and far off', async () => {
    const home = somewhere();
    const report = await createReport(world, home, { lostAt: new Date(ago(120)) });

    const response = await visitor().publish(
      seenDog(north(3000, home), { fromReportCode: report.code, occurredAt: ago(48) }),
    );

    const { sighting, bornLinked, notLinkedReason } = created(response);
    expect({ bornLinked, notLinkedReason }).toEqual({ bornLinked: true });
    expect(await matchesOf(world, sighting.id)).toMatchObject([
      { origin: 'LINKED_FROM_PUBLIC_PAGE', status: 'PENDING', score: null },
    ]);
    const told = await messagesAbout(world, sighting.id);
    expect(told.map((message) => [message.recipientUserId, message.key])).toContainEqual([
      report.ownerUserId,
      'SIGHTING_LINKED',
    ]);
  });

  it.each([
    ['SPECIES', { species: 'CAT' }],
    ['BEFORE_LOSS', { occurredAt: ago(72) }],
    ['LOW_SCORE', { colors: ['BLACK'], size: 'LARGE', coatLength: 'LONG', collar: 'NO' }],
  ])('should stay loose with %s as the reason', async (reason, difference) => {
    const home = somewhere();
    const report = await createReport(world, home);

    const response = await visitor().publish(
      seenDog(north(300, home), { fromReportCode: report.code, ...difference }),
    );

    expect(response.status).toBe(201);
    const { sighting, bornLinked, notLinkedReason } = created(response);
    expect({ bornLinked, notLinkedReason }).toEqual({
      bornLinked: false,
      notLinkedReason: reason,
    });
    expect(sighting.links).toEqual([]);
  });

  it('should publish loose when the code leads to no open report', async () => {
    const response = await visitor().publish(seenDog(somewhere(), { fromReportCode: 'L-ZZZZZ' }));

    expect(response.status).toBe(201);
    expect(created(response).bornLinked).toBe(false);
    expect(created(response).notLinkedReason).toBeUndefined();
  });

  it('should not link a report of one’s own', async () => {
    const userId = await createUser(world);
    const home = somewhere();
    const report = await createReport(world, home, { ownerUserId: userId });

    const response = await visitor(userId).publish(
      seenDog(home, { ...LIKE_TOBY, fromReportCode: report.code }),
    );

    expect(response.status).toBe(201);
    expect(await matchesOf(world, created(response).sighting.id)).toEqual([]);
  });
});
