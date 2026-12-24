// The contact left with a sighting is deleted a month after the sighting stops
// being alive. One archived together with a report that may be reopened waits
// until the report no longer can be, which is also when the phone and the exact
// point of that report go; those of a closed one go as it closes.
import { Injectable } from '@nestjs/common';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { monthsBefore } from './months.js';
import { RETENTION } from './periods.js';

@ClockProvider()
@Injectable()
export class ContactPurgeClock implements Clock {
  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date): Promise<void> {
    const { contactDays, reopeningMonths } = RETENTION;
    await this.prisma.$transaction(async (tx) => {
      const gone = await tx.$queryRaw<{ id: string }[]>`
        DELETE FROM sighting_contacts c USING sightings s
        WHERE c.sighting_id = s.id
          AND s.status IN ('CLOSED', 'ARCHIVED', 'WITHDRAWN')
          AND CASE s.status WHEN 'CLOSED' THEN s.closed_at
                            WHEN 'ARCHIVED' THEN s.archived_at
                            ELSE s.withdrawn_at END
              <= ${now}::timestamptz - make_interval(days => ${contactDays}::int)
          AND NOT (s.status = 'ARCHIVED' AND EXISTS (
            SELECT 1 FROM matches m JOIN lost_reports r ON r.id = m.lost_report_id
            WHERE m.sighting_id = s.id AND r.status = 'ARCHIVED'
              -- A report that was emptied with its account can never open again.
              AND r.anonymized_at IS NULL
              AND r.archived_at > ${now}::timestamptz
                - make_interval(months => ${reopeningMonths}::int, days => ${contactDays}::int)
              AND (m.status = 'ACCEPTED' OR m.status = 'UNSURE'
                   OR (m.status = 'PENDING' AND (m.origin <> 'SUGGESTED'
                       OR m.endorsed_by_sighter_at IS NOT NULL)))))
        RETURNING c.sighting_id AS id`;
      await tx.lostReport.updateMany({
        where: {
          status: 'ARCHIVED',
          archivedAt: { lt: monthsBefore(now, reopeningMonths) },
          OR: [{ ownerPhoneCiphertext: { not: null } }, { exactLat: { not: null } }],
        },
        data: {
          ownerPhoneCiphertext: null,
          ownerPhoneKeyVersion: null,
          exactLat: null,
          exactLng: null,
          locationSource: null,
        },
      });
      // A link to edit a sighting goes with the address it was sent to.
      await tx.magicLink.updateMany({
        where: { sightingId: { in: gone.map(({ id }) => id) }, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }
}
