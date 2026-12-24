// The figures the service is judged by: animals brought back and people answered.
// Everything is counted in the database and leaves it as a number.
import type { Metrics, MetricsQuery } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Tx } from '../common/ports/tx.js';
import { Prisma } from '../generated/prisma/client.js';

const DEFAULT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const share = (count: number, total: number) => ({
  count,
  total,
  // Figures counted before both ends were written together can end more than began.
  ratio: total > 0 ? Math.min(1, count / total) : null,
});

interface Range {
  from: Date;
  to: Date;
}

const within = (column: string, { from, to }: Range) =>
  Prisma.sql`${Prisma.raw(column)} >= ${from}::timestamptz AND ${Prisma.raw(column)} < ${to}::timestamptz`;

@Injectable()
export class MetricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  read(adminUserId: string, query: MetricsQuery): Promise<Metrics> {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from ? new Date(query.from) : new Date(to.getTime() - DEFAULT_DAYS * DAY_MS);
    const range = { from, to };

    return this.prisma.$transaction(async (tx) => {
      await this.audit.record(tx, {
        adminUserId,
        action: 'METRICS_VIEWED',
        targetType: 'METRICS',
      });
      return {
        from: from.toISOString(),
        to: to.toISOString(),
        reunions: await this.reunions(tx, range),
        matchPrecision: await this.matchPrecision(tx, range),
        hoursToFirstNotice: await this.firstNotice(tx, range),
        criticalNotifications: await this.critical(tx, range),
        anonymousSightings: await tx.sighting.count({
          where: {
            authorUserId: null,
            shelterId: null,
            anonymizedAt: null,
            publishedAt: { gte: from, lt: to },
          },
        }),
        signups: share(
          await this.events(tx, 'signup_completed', range),
          await this.events(tx, 'signup_started', range),
        ),
        shelters: await this.shelters(tx, range),
        adoptions: await this.events(tx, 'animal_adopted', range),
        answeredSightings: await this.answered(tx, range, query.answerHours),
        outcomeNotified: await this.outcomeNotified(tx, range),
      };
    });
  }

  private events(tx: Tx, name: string, { from, to }: Range): Promise<number> {
    return tx.productEvent.count({ where: { name, createdAt: { gte: from, lt: to } } });
  }

  /** Closed as found, having accepted a sighting by somebody who had the animal. */
  private async reunions(tx: Tx, range: Range): Promise<number> {
    const [{ count }] = await tx.$queryRaw<[{ count: number }]>`
      SELECT count(*)::int AS count FROM lost_reports r
      WHERE r.close_reason = 'FOUND' AND ${within('r.closed_at', range)}
        AND EXISTS (
          SELECT 1 FROM matches m
          JOIN sightings s ON s.id = m.sighting_id AND s.in_custody
          WHERE m.lost_report_id = r.id
            AND (SELECT d.to_status FROM match_decisions d
                 WHERE d.match_id = m.id AND d.actor_kind = 'OWNER'
                 ORDER BY d.decided_at DESC, d.id DESC LIMIT 1) = 'ACCEPTED')`;
    return count;
  }

  private async matchPrecision(tx: Tx, range: Range) {
    const [{ accepted, total }] = await tx.$queryRaw<[{ accepted: number; total: number }]>`
      SELECT count(*) FILTER (WHERE (
               SELECT d.to_status FROM match_decisions d
               WHERE d.match_id = m.id AND d.actor_kind = 'OWNER'
               ORDER BY d.decided_at DESC, d.id DESC LIMIT 1) = 'ACCEPTED')::int AS accepted,
             count(*)::int AS total
      FROM matches m
      WHERE m.origin <> 'PROPOSED_BY_OWNER' AND ${within('m.created_at', range)}`;
    return share(accepted, total);
  }

  private async firstNotice(tx: Tx, range: Range) {
    const [{ median, reports }] = await tx.$queryRaw<[{ median: number | null; reports: number }]>`
      SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY hours)::float AS median,
             count(*)::int AS reports
      FROM (
        SELECT greatest(0, extract(epoch FROM min(n.sent_at) - r.published_at) / 3600) AS hours
        FROM lost_reports r
        JOIN notifications n ON n.critical AND n.sent_at IS NOT NULL
          AND n.params ->> 'lostReportId' = r.id::text
        WHERE ${within('r.published_at', range)}
        GROUP BY r.id
      ) first`;
    return { median, reports };
  }

  /** One per message, however many channels carried it. */
  private async critical(tx: Tx, range: Range) {
    const [row] = await tx.$queryRaw<[{ sent: number; delivered: number; opened: number }]>`
      SELECT count(DISTINCT dedupe_key) FILTER (WHERE sent_at IS NOT NULL)::int AS sent,
             count(DISTINCT dedupe_key) FILTER (WHERE delivered_at IS NOT NULL)::int AS delivered,
             count(DISTINCT dedupe_key) FILTER (WHERE opened_at IS NOT NULL)::int AS opened
      FROM notifications WHERE critical AND ${within('created_at', range)}`;
    return row;
  }

  private async shelters(tx: Tx, range: Range) {
    const [row] = await tx.$queryRaw<[{ verified: number; active: number }]>`
      SELECT count(*)::int AS verified,
             count(*) FILTER (WHERE
               EXISTS (SELECT 1 FROM sightings g
                       WHERE g.shelter_id = s.id AND ${within('g.published_at', range)})
               OR EXISTS (SELECT 1 FROM animals a
                          WHERE a.shelter_id = s.id AND ${within('a.updated_at', range)})
             )::int AS active
      FROM shelters s WHERE shelter_can_operate(s.id)`;
    return row;
  }

  private async answered(tx: Tx, range: Range, hours: number) {
    const [{ answered, total }] = await tx.$queryRaw<[{ answered: number; total: number }]>`
      SELECT count(*) FILTER (WHERE first_answer <= asked + make_interval(hours => ${hours}::int))
               ::int AS answered,
             count(*)::int AS total
      FROM (
        SELECT min(m.created_at) AS asked, min(d.decided_at) AS first_answer
        FROM matches m
        JOIN sightings s ON s.id = m.sighting_id
        LEFT JOIN match_decisions d ON d.match_id = m.id AND d.actor_kind = 'OWNER'
        WHERE ${within('m.created_at', range)}
        GROUP BY m.sighting_id
      ) put`;
    return { ...share(answered, total), withinHours: hours };
  }

  /**
   * Sightings somebody linked or had accepted for a report that closed, from people
   * who can be written to, and how many of them heard about it.
   */
  private async outcomeNotified(tx: Tx, range: Range) {
    const [{ told, total }] = await tx.$queryRaw<[{ told: number; total: number }]>`
      SELECT count(*) FILTER (WHERE EXISTS (
               SELECT 1 FROM notifications n
               WHERE n.key = 'REPORT_CLOSED_THANKS' AND n.entity_id = helped.report_id
                 AND n.sent_at IS NOT NULL
                 AND (n.recipient_sighting_id = helped.sighting_id
                      OR n.recipient_user_id = helped.author_user_id
                      OR n.recipient_shelter_id = helped.shelter_id)))::int AS told,
             count(*)::int AS total
      FROM (
        SELECT DISTINCT r.id AS report_id, s.id AS sighting_id, s.author_user_id, s.shelter_id
        FROM lost_reports r
        JOIN matches m ON m.lost_report_id = r.id
        JOIN sightings s ON s.id = m.sighting_id
        WHERE ${within('r.closed_at', range)}
          AND (m.endorsed_by_sighter_at IS NOT NULL
               OR m.origin IN ('PROPOSED_BY_SIGHTER', 'LINKED_FROM_PUBLIC_PAGE')
               OR EXISTS (SELECT 1 FROM match_decisions d
                          WHERE d.match_id = m.id AND d.to_status = 'ACCEPTED'))
          AND (s.author_user_id IS NOT NULL OR s.shelter_id IS NOT NULL
               OR EXISTS (SELECT 1 FROM sighting_contacts c
                          WHERE c.sighting_id = s.id AND c.email_ciphertext IS NOT NULL))
      ) helped`;
    return share(told, total);
  }
}
