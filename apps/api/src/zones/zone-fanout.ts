// Finds who is listening where something has just been published. Only published
// points are compared, so hearing about something tells no more about where it is
// than its public page does.
import { isCriticalMatch } from '@huellas/shared';
import type { LatLng, ScoreResult } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_SIGHTING } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import { reportState, sightingState } from '../notifications/current-state.js';

const TIMEOUT_MS = 30_000;

/** What is waiting in the queue, as far as alerts care. */
interface Published {
  kind: 'REPORT' | 'SIGHTING';
  point: LatLng;
  /** Who already knows: its author, and owners who are told about it anyway. */
  excluded: (string | null)[];
}

interface Queued {
  id: bigint;
  lostReportId: string | null;
  sightingId: string | null;
}

@Injectable()
export class ZoneFanout {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    private readonly logger: PinoLogger,
  ) {}

  /** Empties the queue. Several processes can run it at once. */
  async run(): Promise<void> {
    const failed: bigint[] = [];
    let claimed: bigint | null;
    do {
      claimed = null;
      try {
        await this.prisma.$transaction(
          async (tx) => {
            const [next] = await tx.$queryRaw<Queued[]>`
              SELECT id, lost_report_id AS "lostReportId", sighting_id AS "sightingId"
              FROM zone_fanouts WHERE NOT (id = ANY(${failed}::bigint[]))
              ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`;
            if (!next) return;
            claimed = next.id;
            await this.fanOut(tx, next);
            await tx.$executeRaw`DELETE FROM zone_fanouts WHERE id = ${next.id}`;
          },
          { timeout: TIMEOUT_MS },
        );
      } catch (error) {
        if (claimed === null) throw error;
        // Left in the queue for the next round, without holding back the rest.
        this.logger.error({ err: error }, 'Zone alerts not worked out');
        failed.push(claimed);
      }
    } while (claimed !== null);
  }

  private async fanOut(tx: Tx, { lostReportId, sightingId }: Queued): Promise<void> {
    const published = lostReportId
      ? await this.report(tx, lostReportId)
      : await this.sighting(tx, sightingId!);
    if (!published) return;

    // Nearest first, so the zone kept for each person is their closest one.
    const nearest = new Map<string, { zoneId: string; distanceMeters: number }>();
    for (const zone of await this.geo.zonesContaining(tx, published.point, published.kind)) {
      if (!nearest.has(zone.userId) && !published.excluded.includes(zone.userId)) {
        nearest.set(zone.userId, zone);
      }
    }
    if (nearest.size === 0) return;

    // An account being deleted takes its zones: wait for it, and leave nothing.
    const active = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE id = ANY(${[...nearest.keys()]}::uuid[]) AND status = 'ACTIVE'
      ORDER BY id FOR SHARE`;
    await tx.zoneAlert.createMany({
      data: active.map(({ id }) => {
        const { zoneId, distanceMeters } = nearest.get(id)!;
        return {
          userId: id,
          zoneId,
          distanceMeters: Math.round(distanceMeters),
          lostReportId,
          sightingId,
        };
      }),
      // Nobody hears twice about the same report or sighting.
      skipDuplicates: true,
    });
  }

  private async report(tx: Tx, id: string): Promise<Published | null> {
    const report = await tx.lostReport.findUnique({ where: { id } });
    if (!report || reportState(report) !== 'CURRENT') return null;
    return {
      kind: 'REPORT',
      point: { lat: report.publicLat!, lng: report.publicLng! },
      excluded: [report.ownerUserId],
    };
  }

  private async sighting(tx: Tx, id: string): Promise<Published | null> {
    const sighting = await tx.sighting.findUnique({
      where: { id },
      include: {
        ...PUBLIC_SIGHTING,
        matches: {
          where: { lostReport: { status: 'OPEN' } },
          include: { lostReport: { select: { ownerUserId: true } } },
        },
      },
    });
    if (!sighting || sightingState(sighting) !== 'CURRENT') return null;

    // Owners who get the critical message about it need no alert besides.
    const told = sighting.matches.filter((match) => {
      if (match.origin !== 'SUGGESTED' || match.endorsedBySighterAt !== null) return true;
      const stored = match.explanation as unknown as ScoreResult['explanation'] &
        Pick<ScoreResult, 'chip'>;
      return isCriticalMatch({
        score: match.score,
        pointsInPlay: match.pointsInPlay ?? 0,
        chip: stored?.chip ?? null,
        explanation: stored,
      });
    });
    return {
      kind: 'SIGHTING',
      point: { lat: sighting.publicLat!, lng: sighting.publicLng! },
      excluded: [sighting.authorUserId, ...told.map((match) => match.lostReport.ownerUserId)],
    };
  }
}
