// What anybody sees of the shelters: the list by distance and the page of each.
// A shelter that is frozen or revoked answers like one that never existed.
import { distanceBand } from '@huellas/shared';
import type { PublicShelterPage, ShelterCard, ShelterDirectoryQuery } from '@huellas/shared';
import { ADOPTION_STEPS } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { Page } from '../common/page.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { PUBLIC_SIGHTING, toPublicSighting } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { ADOPTABLE_ANIMAL, toAdoptableAnimal } from '../public/public-views.js';
import type { AnimalRow } from '../public/public-views.js';
import { isOperating, SHELTER_WITH_VERIFICATION } from './shelter-access.js';
import { toPublicShelter } from './views.js';

@Injectable()
export class DirectoryService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async list({ lat, lng, cursor }: ShelterDirectoryQuery): Promise<Page<ShelterCard>> {
    const found = await this.geo.sheltersByDistance(this.prisma, { lat, lng }, cursor);
    const rows = await this.prisma.shelter.findMany({
      where: { id: { in: found.items.map((item) => item.id) } },
      include: SHELTER_WITH_VERIFICATION,
    });
    const cards = found.items.flatMap(({ id, distanceMeters }) => {
      const shelter = rows.find((row) => row.id === id);
      return shelter && isOperating(shelter)
        ? [{ ...toPublicShelter(shelter), distanceBand: distanceBand(distanceMeters) }]
        : [];
    });
    return new Page(cards, found.nextCursor);
  }

  async page(shelterId: string): Promise<PublicShelterPage> {
    const shelter = await this.prisma.shelter.findUnique({
      where: { id: shelterId },
      include: SHELTER_WITH_VERIFICATION,
    });
    if (!shelter || !isOperating(shelter)) throw new AppError('NOT_AVAILABLE', 404);

    const listed = [...ADOPTION_STEPS];
    const [sightings, animals] = await Promise.all([
      this.prisma.sighting.findMany({
        where: {
          shelterId,
          status: { in: ['ACTIVE', 'CONFIRMED'] },
          // Those offered for adoption are listed as such.
          OR: [{ animalId: null }, { animal: { status: { notIn: listed } } }],
        },
        include: PUBLIC_SIGHTING,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.animal.findMany({
        where: { shelterId, status: { in: listed }, anonymizedAt: null },
        include: ADOPTABLE_ANIMAL,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);
    return {
      shelter: toPublicShelter(shelter),
      sightings: sightings.map((sighting) => toPublicSighting(sighting, this.storage)),
      animals: animals.map((animal) => this.listed(animal)),
    };
  }

  /**
   * The photos of an adopted animal are no longer public, so they travel signed
   * while the shelter still holds its profile.
   */
  private listed(animal: AnimalRow): PublicShelterPage['animals'][number] {
    const status = animal.status as (typeof ADOPTION_STEPS)[number];
    if (status !== 'ADOPTED') return toAdoptableAnimal(animal, status, this.storage);
    return {
      ...toAdoptableAnimal(animal, 'ADOPTION_AVAILABLE', this.storage),
      status,
      photos: animal.photos.map((photo) => toPhotoDto(photo, this.storage, { signed: true })),
    };
  }
}
