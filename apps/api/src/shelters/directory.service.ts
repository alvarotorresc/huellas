// What anybody sees of the shelters: the list by distance and the page of each.
// A shelter that is frozen or revoked answers like one that never existed.
import { distanceBand } from '@huellas/shared';
import type {
  PublicShelterPage,
  ShelterCard,
  ShelterDirectoryQuery,
  ShelterPin,
} from '@huellas/shared';
import { ADOPTION_STEPS } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { Page } from '../common/page.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { publicPhoto } from '../common/views/public-fields.js';
import { PUBLIC_SIGHTING, toPublicSighting } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { ADOPTABLE_ANIMAL, toAdoptableAnimal } from '../public/public-views.js';
import type { AnimalRow } from '../public/public-views.js';
import { cardFacts } from './card-facts.js';
import { isOperating, SHELTER_PROFILE, SHELTER_WITH_VERIFICATION } from './shelter-access.js';
import { toPublicShelter, toShelterSummary } from './views.js';

@Injectable()
export class DirectoryService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async list({ lat, lng, q, cursor }: ShelterDirectoryQuery): Promise<Page<ShelterCard>> {
    const found = await this.geo.sheltersByDistance(this.prisma, { lat, lng }, cursor, q);
    const ids = found.items.map((item) => item.id);
    const [rows, facts] = await Promise.all([
      this.prisma.shelter.findMany({
        where: { id: { in: ids } },
        include: SHELTER_WITH_VERIFICATION,
      }),
      cardFacts(this.prisma, ids),
    ]);
    const cards = found.items.flatMap(({ id, distanceMeters }) => {
      const shelter = rows.find((row) => row.id === id);
      if (!shelter || !isOperating(shelter)) return [];
      const { adoptionCount, waitingCount, photo } = facts.find((each) => each.id === id)!;
      return [
        {
          ...toShelterSummary(shelter),
          distanceBand: distanceBand(distanceMeters),
          adoptionCount,
          waitingCount,
          photo: photo && publicPhoto(photo, this.storage),
        },
      ];
    });
    return new Page(cards, found.nextCursor);
  }

  pins(q?: string): Promise<ShelterPin[]> {
    return this.geo.shelterPins(this.prisma, q);
  }

  async page(shelterId: string): Promise<PublicShelterPage> {
    const shelter = await this.prisma.shelter.findUnique({
      where: { id: shelterId },
      include: SHELTER_PROFILE,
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
