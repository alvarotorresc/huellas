// The profiles a shelter holds: passing an animal it took in to adoption, or
// recording one it already had, and then available, reserved and adopted. An owner
// who appears before the adoption comes first.
import { animalDescription, criticalDedupeKey, UNKNOWN_ANIMAL } from '@huellas/shared';
import type {
  CreateShelterAnimal,
  Interest,
  PhotoDto,
  PhotoUpdate,
  ShelterAnimal,
  UpdateShelterAnimal,
} from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { descriptionOf, editDescription } from '../common/description.js';
import { PhotoAlbum } from '../common/photos/photo-album.js';
import type { Album, PhotoUpload } from '../common/photos/photo-album.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { deleteUnusedFiles, removePhotos } from '../common/photos/photo-rows.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { codeOf } from '../common/views/public-fields.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { parseInput } from '../common/validation.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Animal, Prisma } from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/index.js';
import { assertNoPendingClaim } from '../shelter-sightings/pending-claims.js';
import { ShelterAccess } from '../shelters/shelter-access.js';

/** As many photos as the profile of a person's animal. */
const MAX_PHOTOS = 3;

const WITH_PHOTOS = {
  shortCode: { select: { code: true } },
  photos: { orderBy: { position: 'asc' } },
} as const satisfies Prisma.AnimalInclude;

type Row = Prisma.AnimalGetPayload<{ include: typeof WITH_PHOTOS }>;

type FromScratch = Extract<CreateShelterAnimal, { animal: unknown }>['animal'];

const adoptionFields = (input: UpdateShelterAnimal | FromScratch) => ({
  approxAgeMonths: input.approxAgeMonths,
  neutered: input.neutered,
  temperament: input.temperament,
  adoptionRequirements: input.adoptionRequirements,
});

@Injectable()
export class ShelterAnimalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly access: ShelterAccess,
    private readonly album: PhotoAlbum,
    private readonly allowance: StorageAllowance,
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /** Newest first. */
  async list(userId: string, shelterId: string): Promise<ShelterAnimal[]> {
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const animals = await this.prisma.animal.findMany({
      where: { shelterId, anonymizedAt: null },
      include: WITH_PHOTOS,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return animals.map((animal) => this.view(animal));
  }

  async create(
    userId: string,
    shelterId: string,
    key: string,
    input: CreateShelterAnimal,
  ): Promise<ShelterAnimal> {
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const removed: string[] = [];
    const attempt = { scope: `POST /shelters/${shelterId}/animals:${userId}`, key };
    // Offering one already taken in adds nothing: its sighting has been counted.
    const spent = 'animal' in input ? await this.allowance.spendAnimal({ shelterId }, attempt) : [];
    const { resourceId } = await this.allowance.use(spent, () =>
      this.idempotency.once({ ...attempt, body: input }, async (tx) => {
        await this.access.lockOperating(tx, userId, shelterId);
        if ('sightingId' in input) {
          return this.offer(tx, shelterId, input.sightingId, removed);
        }
        await this.allowance.assertRoomForAnimal(tx, { shelterId });
        return this.record(tx, shelterId, input.animal);
      }),
    );
    await deleteUnusedFiles(this.prisma, this.storage, removed);
    return this.one(userId, shelterId, resourceId);
  }

  async update(
    userId: string,
    shelterId: string,
    animalId: string,
    changes: UpdateShelterAnimal,
  ): Promise<ShelterAnimal> {
    const { status, approxAgeMonths, neutered, temperament, adoptionRequirements, ...description } =
      changes;
    await this.prisma.$transaction(async (tx) => {
      const animal = await this.hold(tx, userId, shelterId, animalId);
      // Closed for good: the owner's profile is the one that counts.
      if (animal.status === 'RECLAIMED') throw new AppError('INVALID_TRANSITION', 409);

      await tx.animal.update({
        where: { id: animalId },
        data: {
          ...editDescription(descriptionOf(animal), description),
          ...adoptionFields({ approxAgeMonths, neutered, temperament, adoptionRequirements }),
        },
      });
      if (!status || status === animal.status) return;
      // Offering one taken in goes through `create`, which checks nobody claimed it.
      if (animal.status === 'AT_SHELTER') throw new AppError('INVALID_TRANSITION', 409);
      if (status === 'ADOPTED') await assertNoPendingClaim(tx, { animalId });
      await this.animals.setStatus(tx, animalId, status, 'MEMBER');
      if (status === 'ADOPTED') await this.closeSightings(tx, animalId);
    });
    return this.one(userId, shelterId, animalId);
  }

  async addPhoto(
    userId: string,
    shelterId: string,
    animalId: string,
    key: string,
    upload: PhotoUpload,
  ): Promise<PhotoDto> {
    return this.album.add(this.albumOf(userId, shelterId, animalId), key, upload);
  }

  updatePhoto(
    userId: string,
    shelterId: string,
    animalId: string,
    photoId: string,
    changes: PhotoUpdate,
  ): Promise<PhotoDto> {
    return this.album.update(this.albumOf(userId, shelterId, animalId), photoId, changes);
  }

  deletePhoto(userId: string, shelterId: string, animalId: string, photoId: string): Promise<void> {
    return this.album.delete(this.albumOf(userId, shelterId, animalId), photoId);
  }

  /** Who asked about one animal, newest first. */
  async interests(userId: string, shelterId: string, animalId: string): Promise<Interest[]> {
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, shelterId },
      select: { id: true },
    });
    if (!animal) throw new AppError('NOT_FOUND', 404);
    const interests = await this.prisma.adoptionInterest.findMany({
      where: { animalId, shelterId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return interests.map(({ id, name, email, phone, message, createdAt }) => ({
      id,
      name,
      email,
      phone,
      message,
      createdAt: createdAt.toISOString(),
    }));
  }

  /**
   * Holds the account, the shelter, the sightings of the animal and the animal, in
   * the order an owner accepting one of them takes them.
   */
  async hold(tx: Tx, userId: string, shelterId: string, animalId: string): Promise<Animal> {
    await this.access.lockOperating(tx, userId, shelterId);
    await tx.$queryRaw`
      SELECT 1 FROM sightings WHERE animal_id = ${animalId}::uuid ORDER BY id FOR UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${animalId}::uuid FOR UPDATE`;
    const animal = await tx.animal.findFirst({
      where: { id: animalId, shelterId, anonymizedAt: null },
    });
    if (!animal) throw new AppError('NOT_FOUND', 404);
    return animal;
  }

  /** An animal the shelter took in and nobody claimed. */
  private async offer(
    tx: Tx,
    shelterId: string,
    sightingId: string,
    removed: string[],
  ): Promise<string> {
    await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
    const sighting = await tx.sighting.findUnique({
      where: { id: sightingId },
      include: { photos: { select: { storageKey: true, sensitive: true } } },
    });
    if (sighting?.shelterId !== shelterId) throw new AppError('SIGHTING_NOT_OWNED', 409);
    // An owner has said it is theirs, or it is over.
    if (sighting.status !== 'ACTIVE') throw new AppError('SIGHTING_NOT_AVAILABLE', 409);

    let { animalId } = sighting;
    if (!animalId) {
      animalId = await this.animals.createFromSighting(tx, sightingId, shelterId);
      await tx.sighting.update({ where: { id: sightingId }, data: { animalId } });
    }
    const animal = await tx.animal.findFirst({ where: { id: animalId, shelterId } });
    if (!animal) throw new AppError('INVALID_TRANSITION', 409);
    if (animal.status === 'ADOPTION_AVAILABLE' || animal.status === 'ADOPTION_RESERVED') {
      return animalId;
    }
    await this.animals.setStatus(tx, animalId, 'ADOPTION_AVAILABLE', 'MEMBER');
    // A profile cannot blur a photo, so what was marked sensitive stays out of it.
    const sensitive = sighting.photos.filter((photo) => photo.sensitive);
    removed.push(
      ...(await removePhotos(tx, {
        animalId,
        storageKey: { in: sensitive.map((photo) => photo.storageKey) },
      })),
    );
    return animalId;
  }

  /** An animal the shelter already had, with no sighting behind it. */
  private async record(tx: Tx, shelterId: string, input: FromScratch): Promise<string> {
    const { approxAgeMonths, neutered, temperament, adoptionRequirements, ...given } = input;
    const description = parseInput(animalDescription, { ...UNKNOWN_ANIMAL, ...given });
    const id = await this.animals.createFromFields(tx, description);
    await tx.animal.update({
      where: { id },
      data: {
        status: 'ADOPTION_AVAILABLE',
        shelterId,
        ...adoptionFields({ approxAgeMonths, neutered, temperament, adoptionRequirements }),
      },
    });
    return id;
  }

  /** Whoever appears from now on learns it was adopted, and whom to write to. */
  private async closeSightings(tx: Tx, animalId: string): Promise<void> {
    const sightings = await tx.sighting.findMany({
      where: { animalId, status: { in: ['ACTIVE', 'CONFIRMED'] } },
      include: { matches: { include: { lostReport: { select: { ownerUserId: true } } } } },
    });
    for (const sighting of sightings) {
      // Claimed by an owner: it cannot be given away.
      if (sighting.status === 'CONFIRMED') throw new AppError('SIGHTING_NOT_AVAILABLE', 409);
      await tx.sighting.update({
        where: { id: sighting.id },
        data: { status: 'CLOSED', closedAt: new Date(), closeCause: 'ADOPTED' },
      });
      for (const { lostReportId, lostReport } of sighting.matches) {
        if (!lostReport.ownerUserId) continue;
        await this.notifications.cancel(
          tx,
          criticalDedupeKey(lostReport.ownerUserId, lostReportId, sighting.id),
        );
      }
    }
  }

  private albumOf(userId: string, shelterId: string, animalId: string): Album {
    return {
      owner: { animalId },
      lock: (tx) => this.hold(tx, userId, shelterId, animalId),
      scope: `POST /shelters/${shelterId}/animals/${animalId}/photos:${userId}`,
      max: MAX_PHOTOS,
      holder: { shelterId },
    };
  }

  private async one(userId: string, shelterId: string, animalId: string): Promise<ShelterAnimal> {
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, shelterId },
      include: WITH_PHOTOS,
    });
    if (!animal) throw new AppError('NOT_FOUND', 404);
    return this.view(animal);
  }

  private view(animal: Row): ShelterAnimal {
    return {
      id: animal.id,
      code: codeOf(animal.shortCode),
      status: animal.status,
      name: animal.name,
      species: animal.species,
      colors: animal.colors,
      breedKey: animal.breedKey,
      size: animal.size,
      sex: animal.sex,
      coatLength: animal.coatLength,
      collar: animal.collar,
      collarColor: animal.collarColor,
      marks: animal.marks,
      marksNote: animal.marksNote,
      chipNumber: animal.chipNumber,
      approxAgeMonths: animal.approxAgeMonths,
      neutered: animal.neutered,
      temperament: animal.temperament,
      adoptionRequirements: animal.adoptionRequirements,
      photos: animal.photos.map((photo) => toPhotoDto(photo, this.storage, { signed: true })),
    };
  }
}
