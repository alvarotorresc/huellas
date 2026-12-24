// "I took it to this shelter", and what the shelter answers. A shelter may also
// record an animal left by somebody who has no way of asking.
import { appConfig, distanceMeters, formatCode } from '@huellas/shared';
import type { ShelterTransfer, Transfer } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { versionOf } from '../common/version-of.js';
import {
  PUBLIC_SIGHTING,
  sightingFacts,
  toPublicSighting,
} from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import type {
  Photo,
  Prisma,
  Sighting,
  Transfer as TransferRow,
} from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/index.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import {
  isOperating,
  lockShelter,
  SHELTER_WITH_VERIFICATION,
  ShelterAccess,
} from '../shelters/shelter-access.js';
import { holdRecipients, lockSighting, lockTransfer } from './locks.js';
import { TakeIn } from './take-in.js';
import { tellHowItEnded } from './transfer-notices.js';

/**
 * Farther than anybody carries a found animal. Between the published zone and the
 * shelter, so that the answer says nothing about the place itself.
 */
export const REACH_METERS = 100_000;

const FOR_SHELTER = {
  sighting: {
    include: {
      ...PUBLIC_SIGHTING,
      matches: {
        // Confirmed, or asked of the shelter and not turned down.
        where: {
          status: 'ACCEPTED',
          OR: [{ shelterClaim: null }, { shelterClaim: { status: { not: 'REJECTED' } } }],
        },
        select: { lostReport: { select: { name: true, shortCode: true, anonymizedAt: true } } },
      },
    },
  },
} as const satisfies Prisma.TransferInclude;

type ShelterRow = Prisma.TransferGetPayload<{ include: typeof FOR_SHELTER }>;

/** A transfer as whoever asked for it reads it. */
const asRequested = (
  { id, status, createdAt, resolvedAt }: TransferRow,
  shelter: { id: string; name: string },
): Transfer => ({
  id,
  status,
  shelter: { id: shelter.id, name: shelter.name },
  createdAt: createdAt.toISOString(),
  resolvedAt: resolvedAt?.toISOString() ?? null,
});

/**
 * What a shelter reads about the animal before taking it in, which whoever has it
 * can still rewrite until then. Its status is not theirs to write.
 */
const versionOfSighting = (sighting: Sighting & { photos: Photo[] }): string =>
  versionOf([
    { ...sightingFacts(sighting), status: undefined },
    sighting.photos.map(({ id, sensitive }) => [id, sensitive]),
  ]);

/** A sighting that is still there to be handed over. */
function assertAvailable(sighting: Sighting): void {
  if (sighting.status === 'WITHDRAWN') throw new AppError('CONTENT_WITHDRAWN', 409);
  if (sighting.status !== 'ACTIVE' && sighting.status !== 'CONFIRMED') {
    throw new AppError('SIGHTING_NOT_AVAILABLE', 409);
  }
}

function assertWithinReach(sighting: Sighting, shelter: { lat: number; lng: number }): void {
  // Only an anonymised sighting has no published point, and it is not available.
  const zone = { lat: sighting.publicLat!, lng: sighting.publicLng! };
  if (distanceMeters(zone, shelter) > REACH_METERS) {
    throw new AppError('NOT_IN_SHELTER_REACH', 409);
  }
}

@Injectable()
export class SightingTransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly access: ShelterAccess,
    private readonly takeIn: TakeIn,
    private readonly limits: RateLimitService,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /** Call it only after checking that the request comes from the author. */
  async request(sightingId: string, shelterId: string): Promise<Transfer> {
    const transfer = await this.prisma.$transaction(async (tx) => {
      await holdRecipients(tx, sightingId);
      await lockShelter(tx, shelterId, 'SHARE');
      const shelter = await tx.shelter.findUnique({
        where: { id: shelterId },
        include: SHELTER_WITH_VERIFICATION,
      });
      if (!shelter || !isOperating(shelter)) throw new AppError('SHELTER_NOT_AVAILABLE', 409);

      await lockSighting(tx, sightingId);
      const sighting = await tx.sighting.findFirst({
        where: { id: sightingId, shelterId: null, anonymizedAt: null },
      });
      if (!sighting) throw new AppError('NOT_FOUND', 404);
      assertAvailable(sighting);
      // Only somebody who has the animal can have taken it anywhere.
      if (!sighting.inCustody) throw new AppError('INVALID_TRANSITION', 409);
      assertWithinReach(sighting, shelter);
      await this.assertNoneRequested(tx, sightingId);

      const created = await tx.transfer.create({
        data: {
          kind: 'SIGHTING',
          sightingId,
          toShelterId: shelterId,
          fromUserId: sighting.authorUserId,
        },
      });
      await this.notifications.notify(tx, {
        key: 'TRANSFER_REQUESTED',
        recipient: { shelterId },
        entity: { type: 'TRANSFER', id: created.id },
      });
      return asRequested(created, shelter);
    });
    return transfer;
  }

  /** Call it only after checking that the request comes from the author. */
  async ofSighting(sightingId: string): Promise<Transfer[]> {
    const transfers = await this.prisma.transfer.findMany({
      where: { sightingId, kind: 'SIGHTING' },
      include: { toShelter: { select: { id: true, name: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return transfers.map((transfer) => asRequested(transfer, transfer.toShelter!));
  }

  /** What waits for an answer first, and then the history. */
  async ofShelter(userId: string, shelterId: string): Promise<ShelterTransfer[]> {
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const transfers = await this.prisma.transfer.findMany({
      where: {
        toShelterId: shelterId,
        kind: 'SIGHTING',
        sighting: { anonymizedAt: null, status: { not: 'WITHDRAWN' } },
        // A request about a sighting that has since ended cannot be answered.
        NOT: { status: 'REQUESTED', sighting: { status: { in: ['CLOSED', 'ARCHIVED'] } } },
      },
      include: FOR_SHELTER,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return transfers
      .sort((a, b) => Number(b.status === 'REQUESTED') - Number(a.status === 'REQUESTED'))
      .map((transfer) => this.view(transfer));
  }

  /**
   * Answering the same way twice changes nothing. A yes names the version of the
   * sighting that was read.
   */
  async resolve(
    userId: string,
    transferId: string,
    answer: { status: 'REJECTED' } | { status: 'ACCEPTED'; version: string },
  ): Promise<ShelterTransfer> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.transfer.findFirst({
        where: { id: transferId, kind: 'SIGHTING' },
        select: { sightingId: true, toShelterId: true },
      });
      if (!found) throw new AppError('NOT_FOUND', 404);
      const [sightingId, shelterId] = [found.sightingId!, found.toShelterId!];
      await holdRecipients(tx, sightingId);
      await this.access.lockOperating(tx, userId, shelterId);
      await lockSighting(tx, sightingId);
      await lockTransfer(tx, transferId);

      const transfer = await tx.transfer.findUniqueOrThrow({ where: { id: transferId } });
      if (transfer.status === answer.status) return;
      if (transfer.status !== 'REQUESTED') throw new AppError('TRANSFER_RESOLVED', 409);

      if (answer.status === 'ACCEPTED') {
        const sighting = await tx.sighting.findUniqueOrThrow({
          where: { id: sightingId },
          include: { photos: { orderBy: { position: 'asc' } } },
        });
        if (sighting.shelterId || sighting.anonymizedAt) {
          throw new AppError('SIGHTING_NOT_AVAILABLE', 409);
        }
        assertAvailable(sighting);
        // Whoever said they brought it may have said since that they never did.
        if (!sighting.inCustody) throw new AppError('INVALID_TRANSITION', 409);
        if (versionOfSighting(sighting) !== answer.version) {
          throw new AppError('CONTENT_CHANGED', 409);
        }
        await this.takeIn.sighting(tx, sightingId, shelterId);
      }
      await tx.transfer.update({
        where: { id: transferId },
        data: { status: answer.status, resolvedAt: new Date() },
      });
      const variant = answer.status === 'ACCEPTED' ? 'accepted' : 'rejected';
      await tellHowItEnded(tx, this.notifications, transfer, variant);
    });
    return this.one(transferId);
  }

  /**
   * Born accepted, and nobody is written to: whoever brought the animal left no
   * email nor account. Only for an animal somebody said they have, and never
   * against what they have asked for. So that it does not happen in silence, each
   * one waits in the queue of the administrator until it is looked at, and a
   * shelter may only record a few a day.
   */
  async handover(
    userId: string,
    key: string,
    shelterId: string,
    input: { sightingId: string; handedOverByNote: string },
  ): Promise<ShelterTransfer> {
    const { sightingId, handedOverByNote } = input;
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const { resourceId } = await this.idempotency.once(
      { scope: `POST /shelters/${shelterId}/transfers/handover:${userId}`, key, body: input },
      async (tx) => {
        await holdRecipients(tx, sightingId);
        const shelter = await this.access.lockOperating(tx, userId, shelterId);
        await lockSighting(tx, sightingId);
        const sighting = await this.findUnreachable(tx, sightingId);
        // Only somebody who has the animal can have taken it anywhere.
        if (!sighting.inCustody) throw new AppError('INVALID_TRANSITION', 409);
        // They may name a shelter themselves, and their word goes first.
        await this.assertNoneRequested(tx, sightingId);
        assertWithinReach(sighting, shelter);
        const allowed = await this.limits.consume([
          { rule: LIMITS.handoverPerShelter, subject: shelterId },
        ]);
        if (!allowed.ok) throw new AppError('TOO_MANY_REQUESTS', 429);

        const { id } = await tx.transfer.create({
          data: {
            kind: 'SIGHTING',
            status: 'ACCEPTED',
            sightingId,
            toShelterId: shelterId,
            handedOverByNote,
            resolvedAt: new Date(),
          },
          select: { id: true },
        });
        await this.takeIn.sighting(tx, sightingId, shelterId);
        return id;
      },
    );
    return this.one(resourceId);
  }

  /** A second pending one is also refused by the database. */
  private async assertNoneRequested(tx: Tx, sightingId: string): Promise<void> {
    const pending = await tx.transfer.count({
      where: { sightingId, kind: 'SIGHTING', status: 'REQUESTED' },
    });
    if (pending > 0) throw new AppError('TRANSFER_PENDING', 409);
  }

  /** A sighting whose author cannot ask for the transfer themselves. */
  private async findUnreachable(tx: Tx, sightingId: string): Promise<Sighting> {
    const sighting = await tx.sighting.findFirst({
      where: { id: sightingId, anonymizedAt: null },
      include: { contact: { select: { emailCiphertext: true } } },
    });
    if (!sighting) throw new AppError('NOT_FOUND', 404);
    if (sighting.shelterId) throw new AppError('SIGHTING_NOT_AVAILABLE', 409);
    assertAvailable(sighting);
    // The database refuses it too.
    if (sighting.authorUserId || sighting.contact?.emailCiphertext) {
      throw new AppError('FINDER_CAN_REQUEST', 409);
    }
    return sighting;
  }

  private async one(transferId: string): Promise<ShelterTransfer> {
    const transfer = await this.prisma.transfer.findUniqueOrThrow({
      where: { id: transferId },
      include: FOR_SHELTER,
    });
    return this.view(transfer);
  }

  private view(transfer: ShelterRow): ShelterTransfer {
    const sighting = transfer.sighting!;
    return {
      id: transfer.id,
      status: transfer.status,
      createdAt: transfer.createdAt.toISOString(),
      resolvedAt: transfer.resolvedAt?.toISOString() ?? null,
      handedOverByNote: transfer.handedOverByNote,
      sighting: toPublicSighting(sighting, this.storage),
      version: versionOfSighting(sighting),
      confirmedBy: sighting.matches.flatMap(({ lostReport }) =>
        lostReport.shortCode && !lostReport.anonymizedAt
          ? [
              {
                reportCode: formatCode(lostReport.shortCode.code, appConfig.codePrefix),
                reportName: lostReport.name,
              },
            ]
          : [],
      ),
    };
  }
}
