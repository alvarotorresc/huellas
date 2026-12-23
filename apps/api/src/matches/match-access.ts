// Who may touch a match, and in which order its rows are locked. Whatever answers
// the owner of a report starts here.
import { isSightingPublic } from '@huellas/shared';
import { AppError } from '../common/app-error.js';
import type { Tx } from '../common/ports/tx.js';
import type { Prisma } from '../generated/prisma/client.js';

export const SIGHTING_AS_SEEN = {
  photos: { orderBy: { position: 'asc' } },
  shelter: { include: { verification: { select: { status: true } } } },
} as const satisfies Prisma.SightingInclude;

export type SeenSighting = Prisma.SightingGetPayload<{ include: typeof SIGHTING_AS_SEEN }>;

export const MATCH_WITH_CONTEXT = {
  lostReport: true,
  sighting: { include: SIGHTING_AS_SEEN },
} as const satisfies Prisma.MatchInclude;

export type MatchInContext = Prisma.MatchGetPayload<{ include: typeof MATCH_WITH_CONTEXT }>;

/** Withdrawn content, and that of a shelter that is not public, is gone for everybody. */
export function isVisibleSighting({ status, shelter }: SeenSighting): boolean {
  const holder = shelter
    ? { status: shelter.status, verification: shelter.verification?.status ?? null }
    : undefined;
  return isSightingPublic({ status }, holder) !== false;
}

/**
 * The match of a report of this person. Anything else, including a match that does
 * not exist, is the same 404.
 */
export async function findOwnMatch(
  tx: Tx,
  userId: string,
  matchId: string,
): Promise<MatchInContext> {
  const match = await tx.match.findFirst({
    where: { id: matchId, lostReport: { ownerUserId: userId } },
    include: MATCH_WITH_CONTEXT,
  });
  if (!match || !isVisibleSighting(match.sighting)) throw new AppError('NOT_FOUND', 404);
  return match;
}

/**
 * The same, holding the report against being closed and the sighting against any
 * other decision until the transaction ends. Read again after locking, so that it
 * says what is true now.
 */
export async function lockOwnMatch(
  tx: Tx,
  userId: string,
  matchId: string,
): Promise<MatchInContext> {
  const found = await findOwnMatch(tx, userId, matchId);
  await tx.$queryRaw`SELECT id FROM lost_reports WHERE id = ${found.lostReportId}::uuid FOR SHARE`;
  await tx.$queryRaw`SELECT id FROM sightings WHERE id = ${found.sightingId}::uuid FOR UPDATE`;
  return findOwnMatch(tx, userId, matchId);
}
