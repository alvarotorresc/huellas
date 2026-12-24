// The queue: who may use it, what enters it, and what resolving it does. Whoever
// reports cannot take anything down, however many of them there are.
import { randomUUID } from 'node:crypto';
import type { PublicLostReport, PublicSighting, RevealEntry } from '@huellas/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf, hoursAgo, picture, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, ALL_DOG, lose, NEARBY } from '../shelters/kit.js';
import { caseOf, cases, complain, publishSeen, recorded, resolve, restore } from './kit.js';

let world: World;
let admin: Person;
let marta: Person;
let neighbour: Person;
let finder: Person;

beforeAll(async () => {
  world = await createWorld('moderation');
  admin = await administrator(world);
  marta = await world.person('marta').signUp();
  neighbour = await world.person('neighbour').signUp();
  finder = world.person('finder');
});

afterAll(async () => {
  await world.close();
});

const toby = () => ({ ...ALL_DOG, name: 'Toby' });

const cursorOf = (page: { body: unknown }) =>
  (page.body as { meta: { nextCursor: string } }).meta.nextCursor;

/** Every route of the administration, with something that would be valid. */
function adminRoutes() {
  const id = randomUUID();
  const note = { note: 'x' };
  return [
    ['get', '/admin/cases', undefined],
    ['get', `/admin/cases/REPORT/${id}`, undefined],
    ['post', `/admin/cases/REPORT/${id}/claim`, undefined],
    ['post', `/admin/cases/REPORT/${id}/resolve`, { action: 'DISMISS', ...note }],
    ['post', `/admin/cases/REPORT/${id}/restore`, note],
    ['get', `/admin/reveals?userId=${id}`, undefined],
    ['post', `/admin/sightings/${id}/contact-access`, { reason: 'x' }],
    ['get', `/admin/photos/${id}/thumb`, undefined],
    ['get', '/admin/suspensions', undefined],
    ['post', '/admin/suspensions', { scope: 'GLOBAL', reason: 'x' }],
    ['post', `/admin/suspensions/${id}/lift`, undefined],
    ['get', '/admin/system-flags', undefined],
    ['put', '/admin/system-flags/signups', { paused: true }],
    ['get', '/admin/metrics', undefined],
    ['get', '/admin/audit-log', undefined],
    ['get', '/admin/verification-requests', undefined],
  ] as const;
}

describe('somebody without permission', () => {
  it('should be told that nothing of the administration exists', async () => {
    for (const [method, path, body] of adminRoutes()) {
      for (const person of [world.person('visitor'), neighbour]) {
        const response = await person[method](path).send(body);
        expect([path, response.status]).toEqual([path, 404]);
      }
    }
  });

  it('should be stopped at the second factor with half a session', async () => {
    // The administrator signs in on another device and passes only the first step.
    const half = world.person('half');
    Object.assign(half, { email: admin.email });
    await half.signUp();
    const before = await world.prisma.adminAuditLog.count();

    for (const [method, path, body] of adminRoutes()) {
      const response = await half[method](path).send(body);
      expect([path, response.status, errorOf(response).code]).toEqual([
        path,
        401,
        'SECOND_FACTOR_REQUIRED',
      ]);
    }
    // Nothing was done, so nothing was written down.
    expect(await world.prisma.adminAuditLog.count()).toBe(before);
    expect(await world.prisma.anonymousPostingSuspension.count()).toBe(0);
    await world.deliver();
  });
});

describe('a crowd reporting the report of a real owner', () => {
  let report: { id: string; code: string };
  let sightingId: string;

  beforeAll(async () => {
    report = await lose(marta, toby());
    sightingId = (await publishSeen(finder)).sighting.id;
    await world.deliver();
  });

  it('should ask for a captcha and only take what can be seen', async () => {
    const stranger = world.person('stranger');

    const bare = await complain(stranger, { reportCode: report.code }, { captcha: false });
    const unknown = await complain(stranger, { sightingId: randomUUID() });
    const two = await complain(stranger, { reportCode: report.code, sightingId });

    expect([bare.status, errorOf(bare).code]).toEqual([400, 'CAPTCHA_REQUIRED']);
    expect([unknown.status, errorOf(unknown).code]).toEqual([404, 'NOT_AVAILABLE']);
    expect(two.status).toBe(400);
  });

  it('should change nothing, however many report it', async () => {
    const signedIn = await complain(neighbour, { reportCode: report.code }, { captcha: false });
    expect(signedIn.status).toBe(202);
    for (let i = 0; i < 25; i++) {
      const answer = await complain(world.person(`crowd-${i}`), { reportCode: report.code });
      expect(answer.status).toBe(202);
      expect(answer.body).toEqual({ data: {} });
    }

    const page = dataOf<PublicLostReport>(
      await finder.get(`/public/lost-reports/${report.code}`).expect(200),
    );
    expect(page.state).toBe('OPEN');
    const own = await marta.get(`/lost-reports/${report.id}`).expect(200);
    expect(dataOf<{ status: string }>(own).status).toBe('OPEN');
    expect(await world.deliver()).toEqual([]);
  });

  it('should count a person once and give them a ration of their own', async () => {
    const insistent = world.person('insistent');
    const key = randomUUID();
    const first = await complain(insistent, { reportCode: report.code }, { key });
    const again = await complain(insistent, { reportCode: report.code }, { key });
    const reworded = await complain(insistent, { reportCode: report.code, reason: 'SPAM' });
    expect([first.status, again.status, reworded.status]).toEqual([202, 202, 202]);
    expect(await world.prisma.complaint.count({ where: { lostReportId: report.id } })).toBe(27);

    const others = [];
    for (let i = 0; i < 5; i++) others.push((await publishSeen(world.person(`a${i}`))).sighting.id);
    const statuses = [];
    for (const id of others) statuses.push((await complain(insistent, { sightingId: id })).status);
    expect(statuses).toEqual([202, 202, 202, 202, 429]);

    // Their running out takes nothing from anybody else, on any target.
    const another = await complain(world.person('another'), { sightingId: others[4] });
    expect(another.status).toBe(202);
    await world.deliver();
  });

  it('should show one case per thing, ordered by what is at stake and not by number', async () => {
    const queue = await cases(admin, '?limit=100');

    const toReport = queue.filter((item) => item.id === report.id);
    expect(toReport).toMatchObject([{ kind: 'REPORT', urgency: 'LIVE', complaints: 27 }]);
    expect(queue.every((item) => item.urgency === 'LIVE')).toBe(true);
    // The one that waited longest is first, with one complaint or with many.
    expect(queue.map((item) => item.since)).toEqual(queue.map((item) => item.since).toSorted());

    const first = await admin.get('/admin/cases?limit=2').expect(200);
    const second = await admin.get(`/admin/cases?limit=2&cursor=${cursorOf(first)}`).expect(200);
    const paged = [first, second].flatMap((page) => dataOf<{ id: string }[]>(page));
    expect(paged.map((item) => item.id)).toEqual(queue.slice(0, 4).map((item) => item.id));
    await admin.get('/admin/cases?cursor=nonsense').expect(400);
  });

  it('should never say who reported, and write down that it was looked at', async () => {
    const detail = await caseOf(admin, 'REPORT', report.id);

    expect(detail.complaints).toHaveLength(27);
    expect(detail.complaints.filter((item) => item.signedIn)).toHaveLength(1);
    const text = JSON.stringify(detail);
    expect(text).not.toContain(neighbour.email);
    expect(detail.content).toMatchObject({ name: 'Toby', reportCode: report.code });
    expect(await recorded(world, report.id)).toContain('CASE_VIEWED');
  });

  it('should not turn down what arrived while it was being read', async () => {
    const { version } = await caseOf(admin, 'REPORT', report.id);
    await complain(world.person('late'), { reportCode: report.code });
    const waiting = () =>
      world.prisma.complaint.count({ where: { lostReportId: report.id, status: 'PENDING' } });
    const before = await waiting();

    for (const read of [version, undefined]) {
      const refused = await resolve(admin, 'REPORT', report.id, 'DISMISS', 'Looked at', read);
      expect([refused.status, errorOf(refused).code]).toEqual([409, 'CONTENT_CHANGED']);
    }

    expect(await waiting()).toBe(before);
  });

  it('should be turned down at once, leaving the report as it was', async () => {
    await admin.post(`/admin/cases/REPORT/${report.id}/claim`).expect(204);
    const { version } = await caseOf(admin, 'REPORT', report.id);
    await resolve(admin, 'REPORT', report.id, 'DISMISS', 'Checked', version).expect(204);

    expect(await cases(admin, '?kind=REPORT')).toEqual([]);
    await finder.get(`/public/lost-reports/${report.code}`).expect(200);
    // And once resolved, there is nothing left to resolve.
    const again = await resolve(admin, 'REPORT', report.id, 'DISMISS', 'Checked', version);
    expect([again.status, errorOf(again).code]).toEqual([409, 'INVALID_TRANSITION']);
    expect(await world.deliver()).toEqual([]);
  });

  it('should put something already turned down after the rest', async () => {
    await complain(world.person('again'), { reportCode: report.code });

    const queue = await cases(admin, '?limit=100');

    expect(queue.at(-1)).toMatchObject({ id: report.id, dismissedBefore: 28 });
  });
});

describe('taking something down', () => {
  let report: { id: string; code: string };
  let lucas: Person;

  beforeAll(async () => {
    lucas = await world.person('lucas').signUp();
    report = await lose(lucas, { ...ALL_DOG, name: 'Kira' });
    await complain(world.person('one'), { reportCode: report.code });
    await complain(world.person('two'), { reportCode: report.code, reason: 'ANIMAL_FOR_SALE' });
    await world.deliver();
  });

  const signedPhoto = async () => {
    const own = dataOf<{ photos: { urls: { thumb: string } }[] }>(
      await lucas.get(`/lost-reports/${report.id}`).expect(200),
    );
    return own.photos[0]!.urls.thumb;
  };
  const fetchUrl = (url: string) => request(world.app.getHttpServer()).get(url);

  it('should need a note, and an action that fits', async () => {
    const bare = await admin
      .post(`/admin/cases/REPORT/${report.id}/resolve`)
      .send({ action: 'REMOVE' });
    expect([bare.status, errorOf(bare).code]).toEqual([400, 'REASON_REQUIRED']);
    await resolve(admin, 'REPORT', report.id, 'APPROVE').expect(409);
  });

  it('should let only one of two resolutions at once take effect', async () => {
    const address = await signedPhoto();
    await fetchUrl(address).expect(200);

    const { version } = await caseOf(admin, 'REPORT', report.id);
    const answers = await Promise.all([
      admin
        .post(`/admin/cases/REPORT/${report.id}/resolve`)
        .send({ action: 'REMOVE', note: 'A dog for sale', reason: 'ANIMAL_FOR_SALE' }),
      admin
        .post(`/admin/cases/REPORT/${report.id}/resolve`)
        .send({ action: 'REMOVE', note: 'A dog for sale', reason: 'ANIMAL_FOR_SALE' }),
    ]);

    const statuses = answers.map((answer) => answer.status).sort();
    expect(statuses).toEqual([204, 409]);
    // Dismissing late changes nothing: the other way round, both would be valid.
    await resolve(admin, 'REPORT', report.id, 'DISMISS', 'Checked', version).expect(409);
    const record = (await recorded(world, report.id)).filter((action) =>
      ['CASE_REMOVE', 'CASE_DISMISS'].includes(action),
    );
    expect(record).toHaveLength(1);
    // The one that won decides the rest of this story.
    const row = await world.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    if (row.status === 'OPEN') {
      await complain(world.person('three'), { reportCode: report.code });
      await resolve(admin, 'REPORT', report.id, 'REMOVE').expect(204);
    }

    // The photo stops at once, from the address that was already open too.
    await fetchUrl(address).expect(404);
    await finder.get(`/public/lost-reports/${report.code}`).expect(404);
    const late = await complain(world.person('late'), { reportCode: report.code });
    expect(late.status).toBe(404);
  });

  it('should tell only whoever published it, with the reason', async () => {
    const mails = await world.deliver();

    expect(summary(mails)).toEqual(['CONTENT_REMOVED → lucas']);
    expect(mails[0]!.text).toContain('Motivo:');
    expect(mails[0]!.text).not.toContain('one.');
  });

  it('should keep its owner from editing or closing it', async () => {
    const edit = await lucas.patch(`/lost-reports/${report.id}`).send({ size: 'LARGE' });
    const close = await lucas.post(`/lost-reports/${report.id}/close`).send({ reason: 'OTHER' });

    expect([edit.status, errorOf(edit).code]).toEqual([409, 'CONTENT_WITHDRAWN']);
    expect(close.status).toBe(409);
  });

  it('should still let the administrator see its photos, and write that down', async () => {
    const detail = await caseOf(admin, 'REPORT', report.id);
    expect(detail.content).toMatchObject({ status: 'WITHDRAWN', withheld: true });

    const photo = await admin.get(detail.content.photos[0]!.replace('/api/v1', '')).expect(200);

    expect(photo.headers['cache-control']).toBe('no-store');
    expect(await recorded(world)).toContain('PHOTO_VIEWED');
  });

  it('should not put it back over another open report of the same animal', async () => {
    const animal = await world.prisma.lostReport.findUniqueOrThrow({ where: { id: report.id } });
    const draft = dataOf<{ id: string }>(
      await lucas
        .post('/lost-reports')
        .set('Idempotency-Key', randomUUID())
        .send({ animalId: animal.animalId })
        .expect(201),
    );
    await lucas
      .patch(`/lost-reports/${draft.id}`)
      .send({ location: { ...NEARBY, source: 'DEVICE' }, lostAt: hoursAgo(5) })
      .expect(200);
    await lucas
      .post(`/lost-reports/${draft.id}/photos`)
      .set('Idempotency-Key', randomUUID())
      .attach('file', await picture(), 'kira.jpg')
      .expect(201);
    await lucas
      .post(`/lost-reports/${draft.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .expect(200);

    const refused = await restore(admin, 'REPORT', report.id);

    expect([refused.status, errorOf(refused).code]).toEqual([409, 'ANIMAL_HAS_OPEN_REPORT']);
    await lucas.post(`/lost-reports/${draft.id}/close`).send({ reason: 'OTHER' }).expect(200);
    await restore(admin, 'REPORT', report.id).expect(204);
    await finder.get(`/public/lost-reports/${report.code}`).expect(200);
    await fetchUrl(await signedPhoto()).expect(200);
    const nothing = await restore(admin, 'REPORT', report.id);
    expect([nothing.status, errorOf(nothing).code]).toEqual([409, 'NOT_WITHDRAWN']);
    await world.deliver();
  });

  it('should also take down and put back what had already ended', async () => {
    const author = world.person('author');
    const published = await publishSeen(author);
    const id = published.sighting.id;
    await author
      .post(`/sightings/${id}/close`)
      .set('x-sighting-token', published.sightingToken)
      .expect(200);
    await finder.get(`/public/sightings/${id}`).expect(200);

    await admin
      .post(`/admin/cases/SIGHTING/${id}/resolve`)
      .send({ action: 'REMOVE', note: 'Not an animal', reason: 'INAPPROPRIATE' })
      .expect(204);

    await finder.get(`/public/sightings/${id}`).expect(404);
    await restore(admin, 'SIGHTING', id).expect(204);
    const back = dataOf<PublicSighting>(await finder.get(`/public/sightings/${id}`).expect(200));
    expect(back.status).toBe('CLOSED');
    await world.deliver();
  });
});

describe('the personal data behind a case', () => {
  let sightingId: string;
  let finderOfIt: Person;

  beforeAll(async () => {
    finderOfIt = world.person('reachable');
    sightingId = (await publishSeen(finderOfIt)).sighting.id;
    await world.deliver();
  });

  it('should be read one contact at a time, saying why, and be written down', async () => {
    const bare = await admin.post(`/admin/sightings/${sightingId}/contact-access`).send({});
    expect([bare.status, errorOf(bare).code]).toEqual([400, 'REASON_REQUIRED']);
    expect(await world.prisma.contactReveal.count({ where: { sightingId } })).toBe(0);

    const read = await admin
      .post(`/admin/sightings/${sightingId}/contact-access`)
      .send({ reason: 'Reported as a scam' })
      .expect(200);

    expect(dataOf<object>(read)).toEqual({ phone: null, email: finderOfIt.email });
    expect(read.headers['cache-control']).toBe('no-store');
    const entry = await world.prisma.adminAuditLog.findFirstOrThrow({
      where: { action: 'CONTACT_READ', targetId: sightingId },
    });
    expect(entry.reason).toBe('Reported as a scam');

    const reveals = await admin.get(`/admin/reveals?sightingId=${sightingId}`).expect(200);
    expect(dataOf<RevealEntry[]>(reveals)).toMatchObject([
      { viewer: 'ADMIN', reason: 'Reported as a scam' },
    ]);
    expect(JSON.stringify(reveals.body)).not.toContain(finderOfIt.email);
    expect(await recorded(world, sightingId)).toContain('REVEALS_VIEWED');
  });

  it('should never be part of the queue nor of a case', async () => {
    await complain(world.person('worried'), { sightingId });

    const detail = await caseOf(admin, 'SIGHTING', sightingId);
    const queue = await cases(admin);

    expect(detail.content.hasEmail).toBe(true);
    expect(JSON.stringify([detail, queue])).not.toContain(finderOfIt.email);
    await admin.get(`/admin/cases/CONTACT_REQUEST/${randomUUID()}`).expect(404);
    await world.deliver();
  });
});
