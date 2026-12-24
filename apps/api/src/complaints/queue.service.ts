// The one queue of everything that waits for the administrator. Most cases are not
// rows of their own: they are read from the state of what they are about, so they
// leave the queue as soon as that state is resolved.
import { ACTIONS_OF_CASE, CASE_URGENCIES } from '@huellas/shared';
import type { CaseKind, CaseSummary, CaseUrgency } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { Page } from '../common/page.js';
import type { Tx } from '../common/ports/tx.js';
import { Prisma } from '../generated/prisma/client.js';

interface Row {
  kind: CaseKind;
  id: string;
  rank: number;
  turnedDown: number;
  unbacked: number;
  since: Date;
  complaints: number;
  reasons: string[];
  claimed: boolean;
}

/**
 * Cases, one row each. Ordered by what is at stake, then by how long it has been
 * waiting. The number of complaints is shown and never orders anything, so that a
 * crowd cannot push one case above the rest or bury another.
 */
const CASES = Prisma.sql`
  WITH waiting AS (
    SELECT
      CASE WHEN lost_report_id IS NOT NULL THEN 'REPORT'
           WHEN sighting_id IS NOT NULL THEN 'SIGHTING'
           WHEN shelter_id IS NOT NULL THEN 'SHELTER'
           WHEN animal_id IS NOT NULL THEN 'LISTING'
           ELSE 'ACCOUNT' END AS kind,
      coalesce(lost_report_id, sighting_id, shelter_id, animal_id, account_user_id) AS id,
      status, reason::text AS reason, reporter_user_id IS NOT NULL OR origin = 'SYSTEM' AS backed,
      created_at
    FROM complaints WHERE status IN ('PENDING', 'IN_REVIEW')
  ),
  reported AS (
    SELECT kind, id, min(created_at) AS since, count(*)::int AS complaints,
      array_agg(DISTINCT reason ORDER BY reason) AS reasons,
      bool_or(status = 'IN_REVIEW') AS claimed, bool_or(backed) AS backed
    FROM waiting GROUP BY kind, id
  ),
  cases AS (
    SELECT r.kind, r.id, r.since, r.complaints, r.reasons, r.claimed, r.backed,
      CASE
        WHEN r.kind = 'ACCOUNT' THEN 0
        WHEN r.kind = 'REPORT' AND EXISTS (
          SELECT 1 FROM contact_reveals c WHERE c.lost_report_id = r.id) THEN 0
        WHEN r.kind = 'SIGHTING' AND EXISTS (
          SELECT 1 FROM contact_reveals c WHERE c.sighting_id = r.id) THEN 0
        WHEN r.kind = 'REPORT' AND EXISTS (
          SELECT 1 FROM lost_reports l WHERE l.id = r.id AND l.status = 'OPEN') THEN 1
        WHEN r.kind = 'SIGHTING' AND EXISTS (
          SELECT 1 FROM sightings s WHERE s.id = r.id AND s.status IN ('ACTIVE', 'CONFIRMED')) THEN 1
        WHEN r.kind IN ('SHELTER', 'LISTING') THEN 1
        ELSE 2 END AS rank,
      (SELECT count(*)::int FROM complaints d
       WHERE d.status = 'RESOLVED_DISMISSED'
         AND coalesce(d.lost_report_id, d.sighting_id, d.shelter_id, d.animal_id,
                      d.account_user_id) = r.id) AS dismissed
    FROM reported r

    UNION ALL
    SELECT 'CONTACT_REQUEST', q.id, q.created_at, 0, '{}', false, true, 0, 0
    FROM contact_requests q
    JOIN matches m ON m.id = q.match_id
    JOIN lost_reports l ON l.id = m.lost_report_id
    JOIN sightings s ON s.id = m.sighting_id
    WHERE q.status = 'REVIEW' AND l.status = 'OPEN' AND s.status IN ('ACTIVE', 'CONFIRMED')

    UNION ALL
    SELECT 'HELD_SIGHTING', s.id, coalesce(v.resolved_at, v.created_at), 0, '{}', false, true, 1, 0
    FROM sightings s
    JOIN verification_requests v ON v.shelter_id = s.shelter_id
    WHERE v.status = 'REVOKED' AND s.status IN ('ACTIVE', 'CONFIRMED')

    UNION ALL
    SELECT 'HANDOVER', s.id, t.created_at, 0, '{}', false, true, 1, 0
    FROM transfers t
    JOIN sightings s ON s.id = t.sighting_id AND s.shelter_id = t.to_shelter_id
    JOIN verification_requests v ON v.shelter_id = s.shelter_id
    -- Closing it does not take it out of sight: somebody has to look. Those of a
    -- revoked shelter that are still live wait as held sightings instead.
    WHERE t.handed_over_by_note IS NOT NULL AND t.reviewed_at IS NULL
      AND s.status <> 'WITHDRAWN'
      AND NOT (v.status = 'REVOKED' AND s.status IN ('ACTIVE', 'CONFIRMED'))

    UNION ALL
    SELECT 'FROZEN_SHELTER', id, updated_at, 0, '{}', false, true, 2, 0
    FROM shelters WHERE status = 'FROZEN'

    UNION ALL
    SELECT 'VERIFICATION', id, created_at, 0, '{}', false, true, 2, 0
    FROM verification_requests WHERE status = 'REQUESTED'

    UNION ALL
    SELECT 'VERIFICATION', id, created_at, 0, '{}', false, true, 2, 0
    FROM shelter_changes WHERE status = 'REQUESTED'
  ),
  ordered AS (
    SELECT kind, id, rank, since, complaints, reasons, claimed,
      dismissed AS "turnedDown",
      CASE WHEN backed THEN 0 ELSE 1 END AS unbacked,
      CASE WHEN dismissed > 0 THEN 1 ELSE 0 END AS "seenBefore"
    FROM cases
  )`;

const cursorSchema = z.tuple([
  z.number().int(),
  z.number().int(),
  z.number().int(),
  z.iso.datetime(),
  z.string(),
  z.uuid(),
]);

function readCursor(cursor: string): z.infer<typeof cursorSchema> {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'cursor', code: 'invalid' }]);
  }
}

const seenBefore = (row: Row) => (row.turnedDown > 0 ? 1 : 0);

const writeCursor = (row: Row) =>
  Buffer.from(
    JSON.stringify([
      row.rank,
      seenBefore(row),
      row.unbacked,
      row.since.toISOString(),
      row.kind,
      row.id,
    ]),
  ).toString('base64url');

function urgencyOf(rank: number): CaseUrgency {
  return CASE_URGENCIES[rank]!;
}

export function summaryOf(row: Row): CaseSummary {
  return {
    kind: row.kind,
    id: row.id,
    urgency: urgencyOf(row.rank),
    since: row.since.toISOString(),
    complaints: row.complaints,
    reasons: row.reasons,
    claimed: row.claimed,
    dismissedBefore: row.turnedDown,
    actions: [...ACTIONS_OF_CASE[row.kind]],
  };
}

// The column has microseconds and a date of the application only milliseconds.
const SINCE = Prisma.sql`date_trunc('milliseconds', since)`;
const COLUMNS = Prisma.sql`kind, id, rank, ${SINCE} AS since, complaints, reasons, claimed,
  "turnedDown", unbacked`;

@Injectable()
export class CaseQueue {
  async list(
    tx: Tx,
    { cursor, limit, kind }: { cursor?: string; limit: number; kind?: CaseKind },
  ): Promise<Page<CaseSummary>> {
    const after = cursor === undefined ? undefined : readCursor(cursor);
    const rows = await tx.$queryRaw<Row[]>`
      ${CASES}
      SELECT ${COLUMNS} FROM ordered
      WHERE true
        ${kind ? Prisma.sql`AND kind = ${kind}` : Prisma.empty}
        ${
          after
            ? Prisma.sql`AND (rank, "seenBefore", unbacked, ${SINCE}, kind COLLATE "C", id)
              > (${after[0]}::int, ${after[1]}::int, ${after[2]}::int, ${after[3]}::timestamptz,
                 ${after[4]}::text, ${after[5]}::uuid)`
            : Prisma.empty
        }
      ORDER BY rank, "seenBefore", unbacked, ${SINCE}, kind COLLATE "C", id
      LIMIT ${limit + 1}`;
    const items = rows.slice(0, limit);
    return new Page(items.map(summaryOf), rows.length > limit ? writeCursor(items.at(-1)!) : null);
  }

  /** `null` when nothing about it waits. */
  async find(tx: Tx, kind: CaseKind, id: string): Promise<CaseSummary | null> {
    const [row] = await tx.$queryRaw<Row[]>`
      ${CASES}
      SELECT ${COLUMNS} FROM ordered WHERE kind = ${kind} AND id = ${id}::uuid`;
    return row ? summaryOf(row) : null;
  }

  /** How many cases wait, by kind. */
  async counts(tx: Tx): Promise<{ kind: CaseKind; cases: number }[]> {
    return tx.$queryRaw<{ kind: CaseKind; cases: number }[]>`
      ${CASES}
      SELECT kind, count(*)::int AS cases FROM ordered GROUP BY kind ORDER BY kind`;
  }
}
