// "I am interested", from anybody, sent to the shelter by email.
import { appConfig, isShelterPublic, parseCode } from '@huellas/shared';
import type { AdoptionInterestInput } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { CaptchaService } from '../captcha/index.js';
import { takeAllowance } from '../common/allowance.js';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { shelterInput } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { IdempotencyService } from '../idempotency/index.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';

const notAvailable = () => new AppError('NOT_AVAILABLE', 404);

export interface InterestSubmission {
  request: Request;
  /** `null` without an account. */
  userId: string | null;
  code: string;
  idempotencyKey: string;
  data: AdoptionInterestInput;
}

@Injectable()
export class InterestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly captcha: CaptchaService,
    private readonly limits: RateLimitService,
    private readonly logger: PinoLogger,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async send({ request, userId, code, idempotencyKey: key, data }: InterestSubmission) {
    const { captcha, ...interest } = data;
    const animalCode = parseCode(code, appConfig.codePrefix);
    if (!animalCode) throw notAvailable();
    const scope = `POST /public/animals/${animalCode}/interests:${userId ?? 'anonymous'}`;
    const sent = await this.prisma.idempotencyKey.count({
      where: { scope, key, resourceId: { not: null }, expiresAt: { gt: new Date() } },
    });

    if (!sent) {
      // An animal that takes no more costs neither the captcha nor the allowance.
      const { animalId } = await this.open(this.prisma, animalCode);
      await this.captcha.assert(captcha);
      await takeAllowance(this.limits, this.logger, request, [
        ...this.limits.forOrigin(request, LIMITS.interestPerOrigin),
        ...this.limits
          .forOrigin(request, LIMITS.interestPerAnimal)
          .map((check) => ({ ...check, subject: `${check.subject}:${animalId}` })),
      ]);
    }
    await this.idempotency.once({ scope, key, body: interest }, async (tx) => {
      if (userId) await holdActiveAccount(tx, userId);
      const { animalId, shelterId, reserved } = await this.open(tx, animalCode, true);
      const { id } = await tx.adoptionInterest.create({
        data: { ...interest, animalId, shelterId, userId },
        select: { id: true },
      });
      await this.notifications.notify(tx, {
        key: 'SHELTER_ADOPTION_INTEREST',
        recipient: { shelterId },
        entity: { type: 'INTEREST', id },
        // On a reserved animal it is a waiting list, in case the reservation falls.
        params: { variant: reserved ? 'reserved' : 'available' },
      });
      return id;
    });
    return {};
  }

  /**
   * The animal behind a code, if it takes interest: available or reserved, at a
   * shelter that is public. `lock` holds it against being adopted meanwhile.
   */
  private async open(tx: Tx, code: string, lock = false) {
    const found = await tx.shortCode.findUnique({ where: { code }, select: { animalId: true } });
    const animalId = found?.animalId;
    if (!animalId) throw notAvailable();
    if (lock) await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${animalId}::uuid FOR SHARE`;
    const animal = await tx.animal.findUnique({
      where: { id: animalId },
      include: {
        shelter: { include: { verification: { select: { status: true } } } },
        transfers: { where: { kind: 'ANIMAL', status: 'ACCEPTED' }, select: { id: true } },
      },
    });
    if (!animal || animal.anonymizedAt) throw notAvailable();
    // Adopted, whether or not its adopter has the profile yet.
    const gone = animal.status === 'ADOPTED' || (!animal.shelter && animal.transfers.length > 0);
    if (gone) throw new AppError('ADOPTION_CLOSED', 409);
    const offered = animal.status === 'ADOPTION_AVAILABLE' || animal.status === 'ADOPTION_RESERVED';
    if (!offered || !animal.shelter || !isShelterPublic(shelterInput(animal.shelter))) {
      throw notAvailable();
    }
    return {
      animalId,
      shelterId: animal.shelter.id,
      reserved: animal.status === 'ADOPTION_RESERVED',
    };
  }
}
