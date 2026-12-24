// A draft is prepared from a profile, or from scratch, which creates the profile
// too. It is nobody else's business until it is published.
import { animalDescription, canTransition, machines, UNKNOWN_ANIMAL } from '@huellas/shared';
import type { AnimalDto, CreateLostReport, OwnerLostReport } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ANIMAL_WITH_HISTORY, toAnimalDto } from '../common/animal-dto.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { descriptionOf } from '../common/description.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { copyPhotos, deleteUnusedFiles, removePhotos } from '../common/photos/photo-rows.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { StorageAllowance } from '../common/storage-allowance.js';
import { parseInput } from '../common/validation.js';
import { PrismaService } from '../database/prisma.service.js';
import { IdempotencyService } from '../idempotency/index.js';
import { discardDraft } from './discard-draft.js';
import { OwnedReports } from './owned-reports.js';
import { assertEditable, lockAnimalRow } from './report-rules.js';

@Injectable()
export class ReportDraftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly owned: OwnedReports,
    private readonly allowance: StorageAllowance,
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async create(userId: string, key: string, input: CreateLostReport): Promise<OwnerLostReport> {
    const attempt = { scope: `POST /lost-reports:${userId}`, key };
    // Only a draft from scratch creates a profile.
    const spent = input.animal ? await this.allowance.spendAnimal({ userId }, attempt) : [];
    const { resourceId } = await this.allowance.use(spent, () =>
      this.idempotency.once({ ...attempt, body: input }, (tx) => this.prepare(tx, userId, input)),
    );
    return this.owned.get(userId, resourceId);
  }

  async discard(userId: string, reportId: string): Promise<void> {
    const storageKeys = await this.prisma.$transaction(async (tx) => {
      const report = await this.owned.lock(tx, userId, reportId);
      if (report.status !== 'DRAFT') throw new AppError('NOT_A_DRAFT', 409);
      return discardDraft(tx, report);
    });
    await deleteUnusedFiles(this.prisma, this.storage, storageKeys);
  }

  /** Copies what the report says, and its photos, into the profile of the animal. */
  async copyToAnimal(userId: string, reportId: string): Promise<AnimalDto> {
    const { animalId, storageKeys } = await this.prisma.$transaction(async (tx) => {
      const report = await this.owned.lock(tx, userId, reportId);
      assertEditable(report.status);
      const animal = await this.ownedAnimal(tx, userId, report.animalId);
      await tx.animal.update({ where: { id: animal.id }, data: descriptionOf(report) });

      const photos = await tx.photo.findMany({ where: { lostReportId: reportId } });
      // A report without photos does not take away those of the profile.
      const removed = photos.length > 0 ? await removePhotos(tx, { animalId: animal.id }) : [];
      await tx.photo.createMany({
        data: copyPhotos(photos).map((photo) => ({ ...photo, animalId: animal.id })),
      });
      return { animalId: animal.id, storageKeys: removed };
    });
    await deleteUnusedFiles(this.prisma, this.storage, storageKeys);

    const animal = await this.prisma.animal.findUniqueOrThrow({
      where: { id: animalId },
      include: ANIMAL_WITH_HISTORY,
    });
    return toAnimalDto(
      animal,
      animal.photos.map((photo) => toPhotoDto(photo, this.storage, { signed: true })),
    );
  }

  private async prepare(
    tx: Tx,
    userId: string,
    { animalId, animal }: CreateLostReport,
  ): Promise<string> {
    await holdActiveAccount(tx, userId);
    if (animal) await this.allowance.assertRoomForAnimal(tx, { userId });
    const id = animalId ?? (await this.createAnimal(tx, userId, animal!));
    const source = await this.ownedAnimal(tx, userId, id);

    const open = await tx.lostReport.findFirst({
      where: { animalId: id, status: 'OPEN' },
      select: { id: true },
    });
    if (open) throw new AppError('ANIMAL_HAS_OPEN_REPORT', 409, { reportId: open.id });
    // Already lost, with nothing open: the earlier report was withdrawn.
    if (
      source.status !== 'LOST' &&
      !canTransition(machines.animal, source.status, 'LOST', 'OWNER')
    ) {
      throw new AppError('INVALID_TRANSITION', 409);
    }

    const photos = await tx.photo.findMany({ where: { animalId: id } });
    const report = await tx.lostReport.create({
      data: {
        ...descriptionOf(source),
        animalId: id,
        ownerUserId: userId,
        animalBornWithReport: animalId === undefined,
        photos: { create: copyPhotos(photos) },
      },
      select: { id: true },
    });
    return report.id;
  }

  private createAnimal(
    tx: Tx,
    userId: string,
    fields: NonNullable<CreateLostReport['animal']>,
  ): Promise<string> {
    const description = parseInput(animalDescription, { ...UNKNOWN_ANIMAL, ...fields });
    return this.animals.createFromFields(tx, description, userId);
  }

  /** Locks it for the rest of the transaction. */
  private async ownedAnimal(tx: Tx, userId: string, animalId: string) {
    await lockAnimalRow(tx, animalId);
    const animal = await tx.animal.findFirst({
      where: { id: animalId, owners: { some: { userId } } },
    });
    if (!animal) throw new AppError('NOT_FOUND', 404);
    if (animal.anonymizedAt) throw new AppError('ANIMAL_ANONYMIZED', 409);
    return animal;
  }
}
