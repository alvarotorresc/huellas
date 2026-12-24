// Renewing and bringing back: what the link of an email is good for and nothing
// else, what the account can do, and the animal that turns up on its own.
import { randomUUID } from 'node:crypto';
import type { AnimalDto, OwnerLostReport } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createWorld, dataOf, errorOf, summary } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { publish } from '../privacy/journey-kit.js';
import { days, keep, linkView, reportRow, round, setClock, tokenIn } from './kit.js';

let world: World;
let anybody: Person;

beforeAll(async () => {
  setClock('2027-01-10T10:00:00+01:00');
  world = await createWorld('clock_actions');
  anybody = world.person('anybody');
});

afterAll(async () => {
  vi.useRealTimers();
  await world.close();
});

/** A new owner whose report has just been put away, with the link of that message. */
async function archived(who: string) {
  const owner = await world.person(who).signUp();
  const report = await publish(owner, { name: who });
  // A day over: ninety of the calendar can be an hour longer than ninety times twenty-four.
  days(91);
  const mails = await round(world);
  return {
    owner,
    report,
    link: tokenIn(
      mails.filter(({ to }) => to === who),
      'r',
    ),
  };
}

const act = (owner: Person, id: string, action: 'renew' | 'reopen') =>
  owner.post(`/lost-reports/${id}/${action}`);
const refusal = async (response: PromiseLike<{ body: unknown; status: number }>) => {
  const { body, status } = await response;
  return [status, errorOf({ body }).code];
};

describe('the link of an email about a report', () => {
  let link: string;
  let other: { id: string; code: string };
  let owner: Person;

  beforeAll(async () => {
    owner = await world.person('lucas').signUp();
    await publish(owner, { name: 'Kira' });
    other = await publish(await world.person('other').signUp(), { name: 'Otro' });
    days(30);
    link = tokenIn(
      (await round(world)).filter(({ to }) => to === 'lucas'),
      'r',
    );
  });

  it('should not work once altered or pointed at another report', async () => {
    const [prefix, , mac] = link.split('.');
    for (const token of [`${prefix}.${other.id}.${mac}`, `${link}x`, `r.${randomUUID()}.${mac}`]) {
      expect(await refusal(keep(anybody, token))).toEqual([400, 'LINK_EXPIRED']);
    }
    expect(await refusal(anybody.post('/report-links/view').send({ token: `${link}x` }))).toEqual([
      400,
      'LINK_EXPIRED',
    ]);
  });

  it('should be good for nothing else', async () => {
    const elsewhere = [
      anybody.post('/auth/sighting-link/exchange').send({ token: link }),
      anybody
        .post('/auth/link/exchange')
        .send({ token: link, platform: 'WEB', timeZone: 'Europe/Madrid' }),
      anybody.post('/contact-requests/view').send({ token: link }),
      anybody.post('/contact-requests/undo').send({ token: link }),
    ];

    for (const attempt of elsewhere) {
      expect((await attempt).status).toBeGreaterThanOrEqual(400);
    }
    // Nor does it sign anybody in.
    const mine = anybody.get('/lost-reports').set('Authorization', `Bearer ${link}`);
    expect((await mine).status).toBe(401);
  });

  it('should still work weeks after it was sent', async () => {
    days(59);

    expect(await linkView(anybody, link)).toMatchObject({ status: 'OPEN', action: 'RENEW' });
  });

  it('should stop working when the account moves to another address', async () => {
    await world.prisma.user.update({
      where: { email: owner.email },
      data: { email: `moved-${owner.email}` },
    });

    expect(await refusal(keep(anybody, link))).toEqual([400, 'LINK_EXPIRED']);
  });
});

describe('renewing and bringing back from the account', () => {
  it('should renew only what is open and reopen only what was put away', async () => {
    const owner = await world.person('ana').signUp();
    const report = await publish(owner);
    expect(await refusal(act(owner, randomUUID(), 'renew'))).toEqual([404, 'NOT_FOUND']);
    days(10);

    const renewed = await act(owner, report.id, 'renew').expect(200);

    expect(dataOf<OwnerLostReport>(renewed).reminderCount).toBe(0);
    expect((await reportRow(world, report.id)).renewedAt).toEqual(new Date());
    // Already open: asking again is answered the same.
    await act(owner, report.id, 'reopen').expect(200);

    days(91);
    await round(world);
    expect(await refusal(act(owner, report.id, 'renew'))).toEqual([409, 'REPORT_NOT_OPEN']);
    expect(await refusal(act(anybody, report.id, 'reopen'))).toEqual([401, 'UNAUTHORIZED']);
    const open = await act(owner, report.id, 'reopen').expect(200);
    expect(dataOf<OwnerLostReport>(open)).toMatchObject({ status: 'OPEN', archivedAt: null });
    await act(owner, report.id, 'reopen').expect(200);
    await act(owner, report.id, 'renew').expect(200);
    await owner.post(`/lost-reports/${report.id}/close`).send({ reason: 'OTHER' }).expect(200);
    expect(await refusal(act(owner, report.id, 'reopen'))).toEqual([409, 'REPORT_NOT_ARCHIVED']);
    await world.deliver();
  });

  it('should not reopen over another open report of the same animal', async () => {
    const { owner, report, link } = await archived('bea');
    const { animalId } = await reportRow(world, report.id);
    const draft = dataOf<OwnerLostReport>(
      await owner
        .post('/lost-reports')
        .set('Idempotency-Key', randomUUID())
        .send({ animalId })
        .expect(201),
    );
    await owner
      .patch(`/lost-reports/${draft.id}`)
      .send({
        location: { lat: 38.9, lng: -6.34, source: 'DEVICE' },
        lostAt: new Date().toISOString(),
      })
      .expect(200);
    await owner
      .post(`/lost-reports/${draft.id}/publish`)
      .set('Idempotency-Key', randomUUID())
      .expect(200);

    expect(await refusal(act(owner, report.id, 'reopen'))).toEqual([409, 'ANIMAL_HAS_OPEN_REPORT']);
    expect(await linkView(anybody, link)).toMatchObject({ status: 'ARCHIVED', action: null });
  });

  it('should not reopen after a year', async () => {
    const { owner, report, link } = await archived('carla');
    // Twelve months and some days: one of them can be a leap year.
    days(368);

    expect(await linkView(anybody, link)).toMatchObject({ status: 'ARCHIVED', action: null });
    expect(await refusal(keep(anybody, link))).toEqual([409, 'REPORT_CANNOT_REOPEN']);
    // The session is long gone too: a new one, as the person would.
    const again = world.person('carla-again');
    Object.assign(again, { email: owner.email });
    await again.signUp();
    expect(await refusal(act(again, report.id, 'reopen'))).toEqual([409, 'REPORT_CANNOT_REOPEN']);
  });
});

describe('an animal that was never found', () => {
  it('should be marked as home, and its old report stay put away', async () => {
    const { owner, report, link } = await archived('dani');
    const { animalId } = await reportRow(world, report.id);

    const home = await owner.post(`/animals/${animalId}/came-back`).expect(200);

    expect(dataOf<AnimalDto>(home).status).toBe('AT_HOME');
    await owner.post(`/animals/${animalId}/came-back`).expect(200);
    expect(await linkView(anybody, link)).toMatchObject({ action: null });
    expect(await refusal(keep(anybody, link))).toEqual([409, 'REPORT_CANNOT_REOPEN']);
    expect(await refusal(anybody.post(`/animals/${animalId}/came-back`))).toEqual([
      401,
      'UNAUTHORIZED',
    ]);
  });

  it('should not be anybody else’s to mark, nor one that is still being searched', async () => {
    const owner = await world.person('eva').signUp();
    const report = await publish(owner);
    const stranger = await world.person('fran').signUp();
    const { animalId } = await reportRow(world, report.id);
    const cameBack = (who: Person) => who.post(`/animals/${animalId}/came-back`);

    expect(await refusal(cameBack(stranger))).toEqual([404, 'NOT_FOUND']);
    expect(await refusal(cameBack(owner))).toEqual([409, 'ANIMAL_NOT_UNRESOLVED']);
  });

  it('should not be told it was put away once it is home', async () => {
    const owner = await world.person('gema').signUp();
    const report = await publish(owner);
    days(91);
    await world.runClocks(new Date());
    const { animalId } = await reportRow(world, report.id);

    await owner.post(`/animals/${animalId}/came-back`).expect(200);

    expect(summary(await world.deliver()).filter((line) => line.endsWith('gema'))).toEqual([]);
  });
});
