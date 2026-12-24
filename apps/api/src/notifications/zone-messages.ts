// The messages about somebody's zones, written when they are sent: one that has
// nothing true left to say is not sent.
import { CATALOG_TEXTS, NOTIFICATION_TEXTS } from '@huellas/shared';
import type { PushText } from '@huellas/shared';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_SIGHTING } from '../common/views/public-sighting.js';
import type { Notification, NotificationKey } from '../generated/prisma/client.js';
import { reportState, sightingState } from './current-state.js';
import { ZONE_TEXTS } from './zone-texts.es.js';

export type ZoneKey = Extract<
  NotificationKey,
  'ZONE_NEW_REPORT' | 'ZONE_NEW_SIGHTING' | 'ZONE_QUIET_DIGEST'
>;

export const isZoneKey = (key: NotificationKey): key is ZoneKey => key.startsWith('ZONE_');

export interface ZoneMessage extends PushText {
  values: Record<string, string | number>;
  /** The button that says «I have seen it» and the report it is about. */
  seenReport?: { button: number; reportId: string };
}

/** `null` when the zones are gone or what it announced is over. */
export async function composeZoneMessage(
  tx: Tx,
  row: Notification,
  params: Record<string, string>,
): Promise<ZoneMessage | null> {
  const key = row.key as ZoneKey;
  // Only the zones of whoever reads it are ever named.
  const zones = await tx.alertZone.findMany({
    where: {
      id: { in: (params.zoneIds ?? params.zoneId!).split(',') },
      userId: row.recipientUserId!,
      status: 'ACTIVE',
    },
    orderBy: { slot: 'asc' },
  });
  if (zones.length === 0) return null;
  const names = zones
    .map((zone) => ZONE_TEXTS.quoted.replace('{zone}', () => zone.name))
    .join(', ');
  const counts = { lost: params.lost!, seen: params.seen!, zones: names };

  if (key === 'ZONE_QUIET_DIGEST') {
    const user = await tx.user.findUniqueOrThrow({ where: { id: row.recipientUserId! } });
    const texts =
      user.quietHoursStartMinute === null ? ZONE_TEXTS.overflow : NOTIFICATION_TEXTS.es[key];
    return { ...texts, values: counts };
  }
  if (params.count) return { ...ZONE_TEXTS.grouped, values: { ...counts, count: params.count } };

  if (key === 'ZONE_NEW_REPORT') {
    const report = await tx.lostReport.findUnique({ where: { id: row.entityId! } });
    if (!report || reportState(report) !== 'CURRENT') return null;
    const name = report.name ?? ZONE_TEXTS.unnamed[report.species];
    return {
      ...NOTIFICATION_TEXTS.es[key],
      // The text puts its own quotes around one zone.
      values: { name, zone: zones.map((zone) => zone.name).join('», «') },
      seenReport: { button: 1, reportId: report.id },
    };
  }
  const sighting = await tx.sighting.findUnique({
    where: { id: row.entityId! },
    include: PUBLIC_SIGHTING,
  });
  if (!sighting || sightingState(sighting) !== 'CURRENT') return null;
  const texts = NOTIFICATION_TEXTS.es[key][params.variant as 'seen' | 'inCustody'];
  const species = CATALOG_TEXTS.es.species[sighting.species].toLowerCase();
  return { ...texts, values: { species, zone: zones.map((zone) => zone.name).join('», «') } };
}
