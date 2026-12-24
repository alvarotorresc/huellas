// What a shelter sees of its own animals, and closing one of them.
import { criticalDedupeKey } from '@huellas/shared';
import type { ShelterMatch, ShelterSighting } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import type { Tx } from '../common/ports/tx.js';
import { openPublicReport, PUBLIC_REPORT } from '../common/views/public-report.js';
import { PUBLIC_SIGHTING, toPublicSighting } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { sameChip } from '../matches/shelter-claims.js';
import { explanationOf } from '../matching/match-alerts.js';
import { ShelterAccess } from '../shelters/shelter-access.js';
import { HELD } from './custody.js';
import { assertNoPendingClaim } from './pending-claims.js';

const WITH_MATCHES = {
  ...PUBLIC_SIGHTING,
  matches: {
    // What an owner turned down, or was closed, is no business of the shelter.
    where: { status: { in: ['PENDING', 'UNSURE', 'ACCEPTED'] }, lostReport: { status: 'OPEN' } },
    include: { lostReport: { include: PUBLIC_REPORT }, shelterClaim: true },
    orderBy: [{ score: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
  },
} as const satisfies Prisma.SightingInclude;

type Row = Prisma.SightingGetPayload<{ include: typeof WITH_MATCHES }>;

/**
 * A claim waiting for an answer comes first, and among those the one that gave
 * the whole chip number; then everything else, in the order it came.
 */
function rank(sighting: Row, match: Row['matches'][number]): number {
  const waiting = match.status === 'ACCEPTED' && match.shelterClaim?.status === 'REQUESTED';
  if (!waiting) return 2;
  return sameChip(match.lostReport, sighting) ? 0 : 1;
}

const urgency = (sighting: Row) =>
  Math.min(2, ...sighting.matches.map((match) => rank(sighting, match)));

@Injectable()
export class ShelterPanelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ShelterAccess,
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  /**
   * Those somebody is waiting for an answer about, then the latest taken in first:
   * the day it was found, not the day somebody got round to entering it.
   */
  async list(userId: string, shelterId: string, withMatches: boolean): Promise<ShelterSighting[]> {
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const sightings = await this.prisma.sighting.findMany({
      where: { shelterId, status: { not: 'WITHDRAWN' } },
      include: WITH_MATCHES,
      orderBy: [{ occurredAt: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }],
    });
    const found = await this.closedAsFound(sightings);
    return sightings
      .sort((a, b) => urgency(a) - urgency(b))
      .map((sighting) => this.view(sighting, withMatches, found.get(sighting.id)));
  }

  async one(userId: string, shelterId: string, sightingId: string): Promise<ShelterSighting> {
    await this.access.operatingMember(this.prisma, userId, shelterId);
    const sighting = await this.prisma.sighting.findFirst({
      where: { id: sightingId, shelterId },
      include: WITH_MATCHES,
    });
    if (!sighting) throw new AppError('NOT_FOUND', 404);
    const found = await this.closedAsFound([sighting]);
    return this.view(sighting, false, found.get(sighting.id));
  }

  /**
   * The animal went back to its people, or the shelter stops showing it. A profile
   * the shelter still held goes home, and is no longer the shelter's. Closing
   * again changes nothing.
   */
  async close(userId: string, shelterId: string, sightingId: string): Promise<ShelterSighting> {
    await this.prisma.$transaction(async (tx) => {
      await this.access.lockOperating(tx, userId, shelterId);
      await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
      const sighting = await tx.sighting.findFirst({
        where: { id: sightingId, shelterId },
        include: WITH_MATCHES,
      });
      if (!sighting) throw new AppError('NOT_FOUND', 404);
      if (sighting.status === 'CLOSED') return;
      if (sighting.status === 'WITHDRAWN') throw new AppError('CONTENT_WITHDRAWN', 409);
      if (sighting.status === 'ARCHIVED') throw new AppError('SIGHTING_NOT_EDITABLE', 409);
      await assertNoPendingClaim(tx, { id: sightingId });

      await tx.sighting.update({
        where: { id: sightingId },
        data: { status: 'CLOSED', closedAt: new Date(), closeCause: 'AUTHOR' },
      });
      if (sighting.animalId) await this.sendHome(tx, shelterId, sighting.animalId);
      await this.silence(tx, sighting);
    });
    return this.one(userId, shelterId, sightingId);
  }

  /**
   * For each one that a family put away by closing their report as found, the
   * claim the shelter said yes to: rejecting it lists the animal again.
   */
  private async closedAsFound(sightings: Row[]): Promise<Map<string, string>> {
    const away = sightings.filter(({ status }) => status === 'ARCHIVED').map(({ id }) => id);
    const matches = await this.prisma.match.findMany({
      where: {
        sightingId: { in: away },
        holdsSighting: true,
        shelterClaim: { status: 'ACCEPTED' },
        lostReport: { status: 'CLOSED', closeReason: 'FOUND' },
      },
      select: { id: true, sightingId: true, lostReport: { select: { resolvingMatchId: true } } },
    });
    return new Map(
      matches
        .filter((match) => match.lostReport.resolvingMatchId === match.id)
        .map((match) => [match.sightingId, match.id]),
    );
  }

  private async sendHome(tx: Tx, shelterId: string, animalId: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM animals WHERE id = ${animalId}::uuid FOR UPDATE`;
    const animal = await tx.animal.findFirst({
      where: { id: animalId, shelterId, status: { in: [...HELD] } },
    });
    if (!animal) return;
    await this.animals.setStatus(tx, animalId, 'AT_HOME', 'MEMBER');
    await tx.animal.update({ where: { id: animalId }, data: { shelterId: null } });
  }

  /** A suggestion still waiting to be announced has nothing left to say. */
  private async silence(tx: Tx, { id, matches }: Row): Promise<void> {
    for (const { lostReportId, lostReport } of matches) {
      if (!lostReport.ownerUserId) continue;
      await this.notifications.cancel(
        tx,
        criticalDedupeKey(lostReport.ownerUserId, lostReportId, id),
      );
    }
  }

  private view(sighting: Row, withMatches: boolean, foundBy?: string): ShelterSighting {
    const { animal } = sighting;
    const held = animal && animal.shelterId === sighting.shelterId;
    return {
      ...toPublicSighting(sighting, this.storage),
      publishedAt: sighting.publishedAt.toISOString(),
      animal: held ? { id: animal.id, status: animal.status } : null,
      ...(foundBy && { closedAsFound: { matchId: foundBy } }),
      ...(withMatches && {
        matches: [...sighting.matches]
          .sort((a, b) => rank(sighting, a) - rank(sighting, b))
          .map((match) => this.match(sighting, match)),
      }),
    };
  }

  private match(sighting: Row, match: Row['matches'][number]): ShelterMatch {
    const stored = explanationOf(match);
    let explanation: ShelterMatch['explanation'] = null;
    if (stored) {
      const { minimal, matched, partial, mismatched, distanceBand, timeBand } = stored;
      explanation = { minimal, matched, partial, mismatched, distanceBand, timeBand };
    }
    return {
      report: openPublicReport(match.lostReport, this.storage),
      score: match.score,
      explanation,
      confirmed: match.status === 'ACCEPTED' && match.holdsSighting,
      ...(match.shelterClaim && {
        claim: {
          matchId: match.id,
          state: match.shelterClaim.status,
          chipMatch: sameChip(match.lostReport, sighting),
        },
      }),
    };
  }
}
