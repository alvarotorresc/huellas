import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rolledBack } from '../geo/testing/database.js';
import { SightingsErasureStep } from './sightings-erasure.step.js';
import { createUser, createWorld, created, seenDog, somewhere, Visitor } from './testing/world.js';
import type { World } from './testing/world.js';

let world: World;

beforeAll(async () => {
  world = await createWorld('erasure');
});
afterAll(async () => {
  await world.close();
});

const visitor = (userId?: string) => new Visitor(world, userId);
const CONTACT = { email: 'finder@example.test', phone: '+34699887766' };

describe('deleting an account', () => {
  it('should leave its sightings behind with nothing that leads to the person', async () => {
    const userId = await createUser(world);
    const somebody = visitor(userId);
    const { sighting } = created(
      await somebody.publish(
        seenDog(somewhere(), {
          inCustody: true,
          currentLocation: 'HOME',
          contact: CONTACT,
          comment: 'Está en el patio',
          marksNote: 'Cojea',
          chipNumber: '941000000000009',
          areaLabel: 'Triana',
        }),
        { photo: 'image of the patio' },
      ),
    );
    const other = created(await visitor().publish(seenDog(somewhere(), { comment: 'Ajeno' })));
    const step = world.app.get(SightingsErasureStep);

    await rolledBack(world.prisma, async (tx) => {
      await tx.magicLink.create({ data: { sightingId: sighting.id } });

      await step.erase(tx, userId);

      const row = await tx.sighting.findUniqueOrThrow({
        where: { id: sighting.id },
        include: { contact: true, photos: true, magicLinks: true },
      });
      expect(row).toMatchObject({
        status: 'ACTIVE',
        species: 'DOG',
        authorUserId: null,
        comment: null,
        marksNote: null,
        chipNumber: null,
        areaLabel: null,
        exactLat: null,
        exactLng: null,
        publicLat: sighting.location!.lat,
        contact: null,
        photos: [],
      });
      expect(row.anonymizedAt).not.toBeNull();
      expect(row.magicLinks.every((link) => link.revokedAt !== null)).toBe(true);
      const untouched = await tx.sighting.findUniqueOrThrow({ where: { id: other.sighting.id } });
      expect(untouched).toMatchObject({ comment: 'Ajeno', anonymizedAt: null });
    });
  });
});
