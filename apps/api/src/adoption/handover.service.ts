// The profile of an adopted animal reaches its adopter through a code or a link
// that works once. The shelter hands it over itself, and can ask for another,
// which leaves the previous one useless.
import { createHmac, randomBytes } from 'node:crypto';
import { ALPHABET, generateCode } from '@huellas/shared';
import type { AcceptAnimalTransfer, AnimalDto, TransferCode } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { takeAllowance } from '../common/allowance.js';
import { ANIMAL_WITH_HISTORY, toAnimalDto } from '../common/animal-dto.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { toPhotoDto } from '../common/photos/photo-dto.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { appKey, LIMITS, RateLimitService } from '../rate-limit/index.js';
import { ShelterAnimalsService } from './shelter-animals.service.js';

export const WEB_ORIGIN = Symbol('WebOrigin');

/** Tells the link apart from the others that share the same address. */
const LINK_PREFIX = 'a.';

const invalid = () => new AppError('TRANSFER_CODE_INVALID', 400);

const grouped = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

/** Ten characters of an alphabet of thirty-one: far past guessing. */
const CODE = new RegExp(`^[${ALPHABET}]{10}$`);

/** The characters of a typed code, whatever its grouping and case. */
function typed(input: string): string {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  if (!CODE.test(code)) throw invalid();
  return code;
}

@Injectable()
export class HandoverService {
  private readonly key = appKey('animal-transfer');

  constructor(
    private readonly prisma: PrismaService,
    private readonly shelterAnimals: ShelterAnimalsService,
    private readonly limits: RateLimitService,
    private readonly logger: PinoLogger,
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
    @Inject(WEB_ORIGIN) private readonly webUrl: string,
  ) {}

  /** A new code each time. The address of the adopter is used once and not kept. */
  async issue(
    userId: string,
    shelterId: string,
    animalId: string,
    adopterEmail?: string,
  ): Promise<TransferCode> {
    const code = [0, 1].map(() => generateCode(randomBytes)).join('');
    const token = `${LINK_PREFIX}${code}`;

    await this.prisma.$transaction(async (tx) => {
      const animal = await this.shelterAnimals.hold(tx, userId, shelterId, animalId);
      if (animal.status !== 'ADOPTED') throw new AppError('ANIMAL_NOT_ADOPTED', 409);
      // Each one is an email or two, one of them to whatever address is typed.
      await this.assertMayIssue(shelterId, animalId, adopterEmail);

      const where = { kind: 'ANIMAL', animalId, status: 'REQUESTED' } as const;
      const previous = await tx.transfer.findFirst({ where, select: { id: true } });
      const codeHash = this.hash(code);
      const transfer = previous
        ? await tx.transfer.update({
            where: { id: previous.id },
            data: {
              codeHash,
              codeGeneration: { increment: 1 },
              fromShelterId: shelterId,
              fromUserId: userId,
            },
          })
        : await tx.transfer.create({
            data: {
              ...where,
              fromShelterId: shelterId,
              fromUserId: userId,
              codeHash,
              codeGeneration: 1,
            },
          });

      const message = {
        key: 'ADOPTION_TRANSFER_CODE',
        entity: { type: 'TRANSFER', id: transfer.id },
        occurrence: String(transfer.codeGeneration),
      } as const;
      await this.notifications.notify(tx, {
        ...message,
        recipient: { userId },
        params: { variant: 'shelter', code: grouped(code), token },
      });
      if (adopterEmail) {
        await this.notifications.notify(tx, {
          ...message,
          recipient: null,
          params: { variant: 'adopter', email: adopterEmail, token },
        });
      }
    });
    return { code: grouped(code), link: `${this.webUrl}/e#${token}` };
  }

  private async assertMayIssue(shelterId: string, animalId: string, adopterEmail?: string) {
    const toAddress = adopterEmail && {
      rule: LIMITS.adoptionMailPerAddress,
      subject: `${shelterId} ${adopterEmail}`,
    };
    const spent = await this.limits.consume([
      { rule: LIMITS.adoptionCodePerShelter, subject: shelterId },
      { rule: LIMITS.adoptionCodePerAnimal, subject: animalId },
      ...(toAddress ? [toAddress] : []),
    ]);
    if (!spent.ok) {
      this.logger.warn({ bucket: spent.bucket }, 'Rate limit reached');
      throw new AppError('TOO_MANY_REQUESTS', 429);
    }
  }

  /** The profile changes hands, whole and with its history. */
  async accept(request: Request, userId: string, input: AcceptAnimalTransfer): Promise<AnimalDto> {
    await takeAllowance(this.limits, this.logger, request, [
      { rule: LIMITS.animalCodePerAccount, subject: userId },
    ]);
    const code = typed('code' in input ? input.code : input.token.replace(LINK_PREFIX, ''));

    const animalId = await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      const where = { codeHash: this.hash(code), status: 'REQUESTED' } as const;
      const found = await tx.transfer.findFirst({ where, select: { animalId: true } });
      if (!found) throw invalid();
      const id = found.animalId!;
      await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${id}::uuid FOR UPDATE`;
      // Somebody else may have used it, or the shelter replaced it, while waiting.
      const transfer = await tx.transfer.findFirst({ where });
      const animal = await tx.animal.findFirst({ where: { id, anonymizedAt: null } });
      if (!transfer || animal?.status !== 'ADOPTED') throw invalid();

      await tx.transfer.update({
        where: { id: transfer.id },
        data: { status: 'ACCEPTED', toUserId: userId, codeHash: null, resolvedAt: new Date() },
      });
      await this.animals.setStatus(tx, id, 'AT_HOME', 'ADOPTER');
      await tx.animal.update({ where: { id }, data: { shelterId: null } });
      await tx.animalOwner.deleteMany({ where: { animalId: id } });
      await tx.animalOwner.create({ data: { animalId: id, userId } });
      return id;
    });

    const animal = await this.prisma.animal.findUniqueOrThrow({
      where: { id: animalId },
      include: ANIMAL_WITH_HISTORY,
    });
    return toAnimalDto(
      animal,
      animal.photos.map((photo) => toPhotoDto(photo, this.storage, { signed: true })),
    );
  }

  private hash(code: string): string {
    return createHmac('sha256', this.key).update(code).digest('base64url');
  }
}
