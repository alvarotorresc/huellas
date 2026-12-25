import { Inject, Injectable } from '@nestjs/common';
import { isCriticalMatch, isSuggestion, scoreMatch } from '@levy/shared';
import type { ScoreResult } from '@levy/shared';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import type { MatchingPort } from '../common/ports/matching.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { LostReport, Match, Sighting } from '../generated/prisma/client.js';
import { alertOwner, storedScore } from './match-alerts.js';
import { reportSubject, sightingSubject } from './subjects.js';

/** What publishing or editing waits for its suggestions before leaving them for later. */
export const MATCHING_BUDGET_MS = 2000;

/** The suggestions of a report were not finished in time. */
export class MatchingOutOfTime extends Error {
  constructor() {
    super('Scoring ran out of time');
    this.name = 'MatchingOutOfTime';
  }
}

/** PostgreSQL's `query_canceled`, which is how `statement_timeout` ends a query. */
const QUERY_CANCELED = '57014';

interface DriverFailure {
  meta?: { driverAdapterError?: { cause?: { originalCode?: string } } };
  cause?: { originalCode?: string };
}

function isOutOfTime(error: unknown): boolean {
  if (error instanceof MatchingOutOfTime) return true;
  const { meta, cause } = error as DriverFailure;
  return (meta?.driverAdapterError?.cause ?? cause)?.originalCode === QUERY_CANCELED;
}

function checkTime(deadline: number): void {
  if (Date.now() > deadline) throw new MatchingOutOfTime();
}

interface Pairing {
  report: LostReport;
  sighting: Sighting;
  match: Match | undefined;
}

/**
 * Creates and updates the suggestions. The rules live in the shared package: here
 * they are only given their candidates and told what to keep.
 */
@Injectable()
export class SuggestionsService implements MatchingPort {
  constructor(
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /**
   * Publishing and editing a sighting go on when this runs out of time: the sighting
   * is marked as pending, the clock finishes it and nothing is thrown.
   */
  async onSighting(tx: Tx, sightingId: string): Promise<void> {
    const done = await this.withinBudget(tx, (deadline) =>
      this.scoreSighting(tx, sightingId, deadline),
    );
    await tx.sighting.updateMany({
      where: { id: sightingId },
      data: { matchingPendingAt: done ? null : new Date() },
    });
  }

  /**
   * Reports are scored in a transaction of their own, so running out of time throws
   * `MatchingOutOfTime`: the caller knows that the report is still to be done.
   */
  async onReport(tx: Tx, lostReportId: string): Promise<void> {
    const done = await this.withinBudget(tx, (deadline) =>
      this.scoreReport(tx, lostReportId, deadline),
    );
    await tx.lostReport.updateMany({
      where: { id: lostReportId },
      data: { matchingPendingAt: done ? null : new Date() },
    });
    if (!done) throw new MatchingOutOfTime();
  }

  /** A report, open or in draft, against the sightings around it. */
  async scoreReport(tx: Tx, lostReportId: string, deadline = Infinity): Promise<void> {
    // Report before sighting, the order every decision locks them in.
    await tx.$queryRaw`SELECT id FROM lost_reports WHERE id = ${lostReportId}::uuid
                       FOR NO KEY UPDATE`;
    const report = await tx.lostReport.findUnique({ where: { id: lostReportId } });
    if (!report || (report.status !== 'DRAFT' && report.status !== 'OPEN')) return;

    const near = await this.geo.sightingsNear(tx, lostReportId);
    const pending = await tx.match.findMany({
      where: { lostReportId, status: 'PENDING' },
      select: { sightingId: true },
    });
    const ids = [...new Set([...near.map(idOf), ...pending.map((m) => m.sightingId)])];
    checkTime(deadline);

    // Nobody can accept one of these sightings while its suggestion is written.
    await lockSightings(tx, ids);
    const sightings = await tx.sighting.findMany({ where: { id: { in: ids } } });
    const matches = await tx.match.findMany({ where: { lostReportId, sightingId: { in: ids } } });
    const known = new Map(matches.map((match) => [match.sightingId, match]));

    const scores: Score[] = [];
    for (const sighting of sightings) {
      checkTime(deadline);
      const result = await this.settle(tx, { report, sighting, match: known.get(sighting.id) });
      if (result) scores.push({ lostReportId, sightingId: sighting.id, result });
    }
    await logScores(tx, scores);
  }

  /** A sighting against the open reports around it. */
  async scoreSighting(tx: Tx, sightingId: string, deadline = Infinity): Promise<void> {
    await lockSightings(tx, [sightingId]);
    const sighting = await tx.sighting.findUnique({ where: { id: sightingId } });
    if (!sighting) return;

    const near = await this.geo.reportsNear(tx, sightingId);
    const pending = await tx.match.findMany({
      where: { sightingId, status: 'PENDING' },
      select: { lostReportId: true },
    });
    const ids = [...new Set([...near.map(idOf), ...pending.map((m) => m.lostReportId)])];
    checkTime(deadline);

    const reports = await tx.lostReport.findMany({
      where: { id: { in: ids }, status: { in: ['DRAFT', 'OPEN'] } },
      // Always in this order, as their owners are told under a lock of each report.
      orderBy: { id: 'asc' },
    });
    const matches = await tx.match.findMany({ where: { sightingId, lostReportId: { in: ids } } });
    const known = new Map(matches.map((match) => [match.lostReportId, match]));

    const scores: Score[] = [];
    for (const report of reports) {
      checkTime(deadline);
      const result = await this.settle(tx, { report, sighting, match: known.get(report.id) });
      if (result) scores.push({ lostReportId: report.id, sightingId, result });
    }
    await logScores(tx, scores);
  }

  /**
   * Runs the scoring inside a savepoint of the caller's transaction, so that running
   * out of time undoes only the suggestions. `false` when that happens.
   */
  private async withinBudget(tx: Tx, run: (deadline: number) => Promise<void>): Promise<boolean> {
    const [setting] = await tx.$queryRaw<[{ previous: string }]>`
      SELECT current_setting('statement_timeout') AS previous`;
    await tx.$executeRaw`SAVEPOINT matching`;
    try {
      await tx.$executeRaw`SELECT set_config('statement_timeout', ${`${MATCHING_BUDGET_MS}`}, true)`;
      await run(Date.now() + MATCHING_BUDGET_MS);
      await tx.$executeRaw`SELECT set_config('statement_timeout', ${setting.previous}, true)`;
      await tx.$executeRaw`RELEASE SAVEPOINT matching`;
      return true;
    } catch (error) {
      if (!isOutOfTime(error)) throw error;
      // Also puts the timeout of the transaction back.
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT matching`;
      await tx.$executeRaw`RELEASE SAVEPOINT matching`;
      return false;
    }
  }

  /**
   * One pair: a new suggestion, a fresh score for a pending one, or nothing. What a
   * person has decided keeps the score they saw. Returns the score it worked out.
   */
  private async settle(tx: Tx, { report, sighting, match }: Pairing): Promise<ScoreResult | null> {
    if (match && match.status !== 'PENDING') return null;
    const lost = reportSubject(report);
    const seen = sightingSubject(sighting);
    if (!lost || !seen) return null;

    const result = scoreMatch(lost, seen);
    if (!match && !isNewSuggestion(report, sighting, result)) return result;

    if (match) await tx.match.update({ where: { id: match.id }, data: storedData(result) });
    else {
      await tx.match.create({
        data: {
          sightingId: sighting.id,
          lostReportId: report.id,
          origin: 'SUGGESTED',
          ...storedData(result),
        },
      });
    }
    // Nobody is told about a pair they put together themselves.
    if (match?.origin !== 'PROPOSED_BY_OWNER') {
      await this.announce(tx, report, sighting, result);
    }
    return result;
  }

  /** Nothing leaves from a draft, and only for a sighting that can still be accepted. */
  private async announce(
    tx: Tx,
    report: LostReport,
    sighting: Sighting,
    result: ScoreResult,
  ): Promise<void> {
    const { ownerUserId } = report;
    if (report.status !== 'OPEN' || !ownerUserId || sighting.status !== 'ACTIVE') return;
    const pair = { ownerUserId, lostReportId: report.id, sightingId: sighting.id };

    if (isCriticalMatch(result)) {
      await alertOwner(tx, this.notifications, 'STRONG_MATCH', pair);
    }

    if (sighting.shelterId && isSuggestion(result)) {
      await this.notifications.notify(tx, {
        key: 'SHELTER_REPORT_MATCH',
        recipient: { shelterId: sighting.shelterId },
        entity: { type: 'SIGHTING', id: sighting.id },
        occurrence: report.id,
      });
    }
  }
}

const idOf = ({ id }: { id: string }) => id;

interface Score {
  lostReportId: string;
  sightingId: string;
  result: ScoreResult;
}

/**
 * Keeps the last score of every pair that passes the filters, also the ones too
 * low to suggest: without them there is no telling what a lower threshold would
 * have caught. Only identifiers, the number and what was compared.
 */
async function logScores(tx: Tx, scores: Score[]): Promise<void> {
  const rows = scores.flatMap(({ lostReportId, sightingId, result }) =>
    result.score === null
      ? []
      : [
          {
            lost_report_id: lostReportId,
            sighting_id: sightingId,
            score: result.score,
            points_in_play: result.pointsInPlay,
            details: {
              ...result.explanation,
              chip: result.chip,
              suggested: isSuggestion(result),
              critical: isCriticalMatch(result),
            },
          },
        ],
  );
  if (rows.length === 0) return;
  await tx.$executeRaw`
    INSERT INTO match_score_logs
      (lost_report_id, sighting_id, score, points_in_play, details, scored_at)
    SELECT lost_report_id, sighting_id, score, points_in_play, details,
           ${new Date().toISOString()}::timestamptz
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS scored(
      lost_report_id uuid, sighting_id uuid, score smallint, points_in_play smallint,
      details jsonb)
    ON CONFLICT (lost_report_id, sighting_id) DO UPDATE SET
      score = EXCLUDED.score, points_in_play = EXCLUDED.points_in_play,
      details = EXCLUDED.details, scored_at = EXCLUDED.scored_at`;
}

function storedData(result: ScoreResult) {
  const { explanation, ...numbers } = storedScore(result);
  return { ...numbers, explanation: { ...explanation } };
}

function isNewSuggestion(report: LostReport, sighting: Sighting, result: ScoreResult): boolean {
  return (
    sighting.status === 'ACTIVE' &&
    sighting.authorUserId !== report.ownerUserId &&
    isSuggestion(result)
  );
}

/** Locks in identifier order, so that two publications never wait for each other. */
async function lockSightings(tx: Tx, ids: string[]): Promise<void> {
  await tx.$queryRaw`SELECT id FROM sightings WHERE id = ANY(${ids}::uuid[])
                     ORDER BY id FOR UPDATE`;
}
