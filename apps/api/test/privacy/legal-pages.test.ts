// What the pages about the service promise, held against what the service does.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ZoneAlertLoop } from '../../src/digest/zone-alerts.loop.js';
import { createWorld, dataOf } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { administrator, ALL_DOG, found, lose, NEARBY } from '../shelters/kit.js';

const { legal } = JSON.parse(
  readFileSync(new URL('../../../web/messages/es.reading.json', import.meta.url), 'utf8'),
) as { legal: Record<'about' | 'privacy', object> };
const about = JSON.stringify(legal.about);
const privacy = JSON.stringify(legal.privacy);

let world: World;
let admin: Person;
beforeAll(async () => {
  world = await createWorld('privacy_legal_pages');
  admin = await administrator(world);
});
afterAll(() => world.close());

const DAY_MS = 24 * 60 * 60 * 1000;

describe('who reads a contact', () => {
  it('names the administration, which can, leaving a record', async () => {
    const published = await world
      .person('passer')
      .report(found({ inCustody: false, contact: { phone: '+34600111222' } }));
    const { sighting } = dataOf<{ sighting: { id: string } }>(published);

    await admin
      .post(`/admin/sightings/${sighting.id}/contact-access`)
      .send({ reason: 'A report about it' })
      .expect(200);

    expect(about).not.toContain('solo lo verá la familia');
    for (const page of [about, privacy]) {
      expect(page).toContain('La administración del sitio también puede leerlo');
    }
  });
});

describe('what arrived through a zone', () => {
  it('is said to be kept longer while the report can still come back, as it is', async () => {
    const neighbour = await world.person('neighbour').signUp();
    await neighbour
      .post('/alert-zones')
      .set('Idempotency-Key', randomUUID())
      .send({
        name: 'Casa',
        location: NEARBY,
        radiusMeters: 2000,
        notifyReports: true,
        notifySightings: true,
      })
      .expect(201);
    const owner = await world.person('owner').signUp();
    await lose(owner, { ...ALL_DOG, name: 'Nala' });
    await world.app.get(ZoneAlertLoop).run(new Date());
    await world.deliver(new Date(Date.now() + 60_000));

    await world.runClocks(new Date(Date.now() + 100 * DAY_MS));

    expect(await world.prisma.zoneAlert.count()).toBeGreaterThan(0);
    expect(privacy).toContain('te llegó por tus zonas: 90 días. De un anuncio que sigue abierto');
  });
});

describe('the photos of what is over', () => {
  it('are said to stay in the profile of the animal, where their copies do', async () => {
    const owner = await world.person('keeper').signUp();
    const report = await lose(owner, { ...ALL_DOG, name: 'Toby' });
    const animal = await world.prisma.lostReport.findUniqueOrThrow({
      where: { id: report.id },
      select: { animalId: true },
    });
    await owner.post(`/lost-reports/${report.id}/update-animal`).expect(200);
    await owner.post(`/lost-reports/${report.id}/close`).send({ reason: 'OTHER' }).expect(200);

    await world.runClocks(new Date(Date.now() + 400 * DAY_MS));

    expect(await world.prisma.photo.count({ where: { lostReportId: report.id } })).toBe(0);
    expect(
      await world.prisma.photo.count({ where: { animalId: animal.animalId } }),
    ).toBeGreaterThan(0);
    expect(privacy).toContain('Las copias que haya en la ficha de un animal');
  });
});
