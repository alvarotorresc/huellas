// What has come into somebody's zones, as it stands now. It is read from what was
// recorded when each thing was published, so drawing a zone shows nothing older.
import { appConfig, formatCode } from '@huellas/shared';
import type { ZoneAlert, ZoneDigestQuery } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { Page } from '../common/page.js';
import { PUBLIC_SIGHTING } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { reportState, sightingState } from '../notifications/current-state.js';
import { decodeCursor, encodeCursor } from '../notifications/keyset.js';

const ALERT = {
  zone: { select: { name: true } },
  lostReport: { include: { shortCode: { select: { code: true } } } },
  sighting: { include: PUBLIC_SIGHTING },
} as const satisfies Prisma.ZoneAlertInclude;

type Row = Prisma.ZoneAlertGetPayload<{ include: typeof ALERT }>;

/** `null` for what is not to be shown any more. */
function view({ zone, lostReport, sighting, createdAt }: Row): ZoneAlert | null {
  const state = lostReport ? reportState(lostReport) : sightingState(sighting!);
  if (state === 'UNAVAILABLE') return null;
  const common = { state, zoneName: zone?.name ?? null, at: createdAt.toISOString() };
  if (lostReport) {
    const { species, name, areaLabel, shortCode } = lostReport;
    const code = formatCode(shortCode!.code, appConfig.codePrefix);
    return { type: 'REPORT', code, name, species, areaLabel, ...common };
  }
  const { id, inCustody, species, areaLabel } = sighting!;
  return { type: 'SIGHTING', sightingId: id, inCustody, species, areaLabel, ...common };
}

@Injectable()
export class DigestService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, { since, cursor, limit }: ZoneDigestQuery): Promise<Page<ZoneAlert>> {
    const after = cursor === undefined ? undefined : decodeCursor(cursor);
    const rows = await this.prisma.zoneAlert.findMany({
      where: {
        userId,
        createdAt: { gte: since ? new Date(since) : undefined },
        ...(after && {
          OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }],
        }),
      },
      include: ALERT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return new Page(
      page.map(view).filter((alert) => alert !== null),
      rows.length > limit && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null,
    );
  }
}
