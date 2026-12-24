// What says who a verified shelter is does not change until the administrator has
// looked at it: otherwise the badge could be carried to any other name.
import { randomUUID } from 'node:crypto';
import type { CaseSummary, PublicShelterPage, Shelter, Verification } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, dataOf, errorOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, foundShelter, join, reauthenticate } from './kit.js';

let world: World;
let admin: Person;

beforeAll(async () => {
  world = await createWorld('shelter_identity');
  admin = await administrator(world);
});
afterAll(async () => {
  await world.close();
});

const signed = (name: string) => world.person(`${name}-${randomUUID().slice(0, 6)}`).signUp();

async function founded() {
  const founder = await signed('founder');
  const { shelterId } = await foundShelter(world, admin, founder, {
    organisationName: 'Refugio Pequeño',
  });
  return { founder, shelterId, base: `/shelters/${shelterId}` };
}
type Founded = Awaited<ReturnType<typeof founded>>;

const OTHER = {
  name: 'Protectora Los Amigos',
  publicPhone: '+34600999888',
  publicEmail: 'donativos@otra.example',
};

const seen = async ({ shelterId }: Founded) =>
  dataOf<PublicShelterPage>(
    await world.person('reader').get(`/public/shelters/${shelterId}`).expect(200),
  ).shelter;

const own = async ({ founder, base }: Founded) =>
  dataOf<Shelter>(await founder.get(base).expect(200));

const ask = ({ founder, base }: Founded, changes: object = OTHER) =>
  founder.patch(base).send(changes);

async function waiting({ shelterId }: Founded) {
  const queue = dataOf<Verification[]>(await admin.get('/admin/verification-requests').expect(200));
  return queue.find((request) => request.shelterId === shelterId);
}

const resolve = (request: Pick<Verification, 'id' | 'version'>, verb: 'approve' | 'reject') =>
  admin
    .post(`/admin/verification-requests/${request.id}/${verb}`)
    .send(verb === 'reject' ? { reason: 'That is somebody else' } : { version: request.version });

describe('a verified shelter that says it is somebody else', () => {
  it('keeps being seen as it was until the administrator looks', async () => {
    const shelter = await founded();
    const answered = dataOf<Shelter>(await ask(shelter).expect(200));

    expect(answered).toMatchObject({ name: 'Refugio Pequeño', pendingChange: OTHER });
    expect(await seen(shelter)).toMatchObject({
      name: 'Refugio Pequeño',
      publicEmail: 'hola@ribera.example',
      publicPhone: '+34976000111',
      verified: true,
    });
  });

  it('is in the queue with what it is today', async () => {
    const shelter = await founded();
    await ask(shelter).expect(200);

    const request = (await waiting(shelter))!;
    expect(request).toMatchObject({
      status: 'REQUESTED',
      organisationName: OTHER.name,
      contactEmail: OTHER.publicEmail,
      current: { name: 'Refugio Pequeño', publicEmail: 'hola@ribera.example' },
    });
    const cases = dataOf<CaseSummary[]>(
      await admin.get('/admin/cases?kind=VERIFICATION&limit=100').expect(200),
    );
    expect(cases.map((item) => item.id)).toContain(request.id);
    await admin.get(`/admin/cases/VERIFICATION/${request.id}`).expect(200);
  });

  it('changes what is seen once it is approved, telling every member', async () => {
    const shelter = await founded();
    const colleague = await signed('colleague');
    await join(world, shelter.founder, shelter.shelterId, colleague);
    await ask(shelter).expect(200);
    await world.deliver();

    await resolve((await waiting(shelter))!, 'approve').expect(200);

    expect(await seen(shelter)).toMatchObject(OTHER);
    expect((await own(shelter)).pendingChange).toBeUndefined();
    const told = await world.deliver();
    expect(told.map((mail) => mail.to).sort()).toEqual([
      expect.stringMatching(/^colleague-/),
      'donativos@otra.example',
      expect.stringMatching(/^founder-/),
    ]);
  });

  it('stays as it was when it is turned down, and says why', async () => {
    const shelter = await founded();
    await ask(shelter).expect(200);
    const request = (await waiting(shelter))!;
    await world.deliver();

    await resolve(request, 'reject').expect(200);

    expect((await seen(shelter)).name).toBe('Refugio Pequeño');
    expect(await waiting(shelter)).toBeUndefined();
    const [mail] = await world.deliver();
    expect(mail!.text).toContain('That is somebody else');
    await resolve(request, 'approve').expect(409);
    const record = await world.prisma.shelterChange.findUniqueOrThrow({
      where: { id: request.id },
    });
    expect(record).toMatchObject({ status: 'REJECTED', previousName: 'Refugio Pequeño' });
    const audit = await world.prisma.adminAuditLog.findMany({
      where: { targetId: shelter.shelterId },
    });
    expect(audit.map((row) => row.action)).toContain('SHELTER_CHANGE_REJECTED');
  });

  it('changes everything else at once, without dropping what waits', async () => {
    const shelter = await founded();
    await ask(shelter, { name: OTHER.name }).expect(200);
    // As a form that sends every field with what is published.
    await ask(shelter, {
      name: 'Refugio Pequeño',
      publicEmail: 'hola@ribera.example',
      description: 'Open on Saturdays',
    }).expect(200);

    expect((await seen(shelter)).description).toBe('Open on Saturdays');
    expect((await own(shelter)).pendingChange).toMatchObject({ name: OTHER.name });
  });

  it('loses its phone at once, which the approval of the rest does not bring back', async () => {
    const shelter = await founded();
    await ask(shelter, { name: OTHER.name }).expect(200);
    await ask(shelter, { publicPhone: null }).expect(200);

    expect(await seen(shelter)).toMatchObject({ name: 'Refugio Pequeño', publicPhone: null });
    await resolve((await waiting(shelter))!, 'approve').expect(200);
    expect(await seen(shelter)).toMatchObject({ name: OTHER.name, publicPhone: null });
  });

  it('can be taken back by its members', async () => {
    const shelter = await founded();
    await ask(shelter).expect(200);
    const request = (await waiting(shelter))!;

    const kept = await shelter.founder.delete(`${shelter.base}/pending-change`).expect(200);

    expect(dataOf<Shelter>(kept).pendingChange).toBeUndefined();
    await resolve(request, 'approve').expect(404);
  });

  it('cannot be approved after whoever asked is removed', async () => {
    const shelter = await founded();
    const colleague = await signed('colleague');
    const membership = await join(world, shelter.founder, shelter.shelterId, colleague);
    await colleague.patch(shelter.base).send(OTHER).expect(200);
    const request = (await waiting(shelter))!;

    await reauthenticate(world, shelter.founder);
    await shelter.founder.delete(`${shelter.base}/members/${membership}`).send({}).expect(204);

    await resolve(request, 'approve').expect(409);
    expect((await seen(shelter)).name).toBe('Refugio Pequeño');
  });

  async function withColleague() {
    const shelter = await founded();
    const colleague = await signed('colleague');
    const membership = await join(world, shelter.founder, shelter.shelterId, colleague);
    const remove = async () => {
      await reauthenticate(world, shelter.founder);
      await shelter.founder.delete(`${shelter.base}/members/${membership}`).send({}).expect(204);
    };
    return { ...shelter, colleague, remove };
  }

  it('drops what a removed member asked, also after somebody else saves the profile', async () => {
    const shelter = await withColleague();
    const { base, founder, colleague } = shelter;
    await colleague.patch(base).send({ publicEmail: colleague.email }).expect(200);
    // A form that sends every field with what is waiting.
    await founder
      .patch(base)
      .send({ publicEmail: colleague.email, description: 'Open on Saturdays' })
      .expect(200);

    await shelter.remove();

    expect((await own(shelter)).pendingChange).toBeUndefined();
    expect(await waiting(shelter)).toBeUndefined();
  });

  it('keeps waiting for what the others asked', async () => {
    const shelter = await withColleague();
    const { base, founder, colleague } = shelter;
    await founder.patch(base).send({ name: OTHER.name }).expect(200);
    await colleague
      .patch(base)
      .send({ publicEmail: colleague.email, publicPhone: OTHER.publicPhone })
      .expect(200);

    await shelter.remove();

    expect((await own(shelter)).pendingChange).toMatchObject({
      name: OTHER.name,
      publicEmail: 'hola@ribera.example',
      publicPhone: '+34976000111',
    });
    await resolve((await waiting(shelter))!, 'approve').expect(200);
    expect(await seen(shelter)).toMatchObject({
      name: OTHER.name,
      publicEmail: 'hola@ribera.example',
    });
  });

  it('drops what a member asked once their account is erased', async () => {
    const shelter = await withColleague();
    await shelter.colleague.patch(shelter.base).send(OTHER).expect(200);

    await reauthenticate(world, shelter.colleague);
    await shelter.colleague.delete('/me').send({}).expect(204);

    expect((await own(shelter)).pendingChange).toBeUndefined();
  });

  it('takes no name that carries a link or a contact', async () => {
    const shelter = await founded();
    const refused = await ask(shelter, { name: 'Ayuda en premios-gratis.com' }).expect(400);
    expect(errorOf(refused)).toMatchObject({ code: 'CONTACT_IN_TEXT' });
  });
});
