// What happens when an open report ends: its matches close, each sighting that a
// person linked to it follows, the animal changes state and whoever helped hears
// about it, all in the transaction of the caller.
import { canTransition, criticalDedupeKey, keepsSightingAlive, machines } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ANIMAL_PORT } from '../common/ports/animal.port.js';
import type { AnimalPort } from '../common/ports/animal.port.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { MATCH_PORT } from '../common/ports/match.port.js';
import type { MatchPort } from '../common/ports/match.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort, NotificationRecipient } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import type { CloseReason, LostReport, Sighting } from '../generated/prisma/client.js';

type Ending = 'RELEASE' | 'ARCHIVE' | 'KEEP';

const recipientOf = (sighting: Sighting): NotificationRecipient => {
  if (sighting.shelterId) return { shelterId: sighting.shelterId };
  return sighting.authorUserId ? { userId: sighting.authorUserId } : { sightingId: sighting.id };
};

/**
 * The matches with what keeps each sighting elsewhere. The sightings are locked
 * first, so a decision being made about one of them finishes before this reads it.
 */
export async function lockedMatches(tx: Tx, reportId: string) {
  await tx.$queryRaw`
    SELECT s.id FROM sightings s
    JOIN matches m ON m.sighting_id = s.id
    WHERE m.lost_report_id = ${reportId}::uuid
    ORDER BY s.id FOR UPDATE OF s`;
  return tx.match.findMany({
    where: { lostReportId: reportId },
    include: {
      sighting: {
        include: {
          matches: {
            where: { lostReportId: { not: reportId }, lostReport: { status: 'OPEN' } },
            select: { status: true, origin: true, endorsedBySighterAt: true },
          },
        },
      },
    },
    orderBy: { sightingId: 'asc' },
  });
}

@Injectable()
export class ReportEnding {
  constructor(
    @Inject(ANIMAL_PORT) private readonly animals: AnimalPort,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(MATCH_PORT) private readonly matches: MatchPort,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  /**
   * `report` is locked by the caller and is open. `resolvingMatchId` names the
   * sighting the animal was found through, the only one that is put away for
   * good, and even then its author can reopen it: a report that ends any other way
   * gives it back to everybody.
   */
  async close(
    tx: Tx,
    report: LostReport,
    reason: CloseReason,
    actor: 'OWNER' | 'SYSTEM',
    resolvingMatchId?: string,
  ): Promise<void> {
    const matches = await lockedMatches(tx, report.id);
    const resolving = reason === 'FOUND' ? resolvingMatchId : undefined;
    const thanked = new Set<string>();
    const released: string[] = [];
    // What is put away with the report carries its moment, to be told apart later.
    const now = new Date();

    for (const match of matches) {
      const { sighting } = match;
      const live = keepsSightingAlive(match);
      const ending = endingOf(match, match.id === resolving);
      if (ending === 'RELEASE') released.push(sighting.id);
      else await this.end(tx, sighting.id, ending, now);
      // Whoever only got a suggestion from the system never spoke about this animal,
      // and what moderation withdrew gets no thanks.
      if (live && sighting.status !== 'WITHDRAWN') {
        const person = await this.personBehind(tx, sighting);
        if (!thanked.has(person)) await this.thank(tx, report, sighting, reason);
        thanked.add(person);
      }
      if (report.ownerUserId) {
        // News about this report that is still waiting has nothing left to say.
        await this.notifications.cancel(
          tx,
          criticalDedupeKey(report.ownerUserId, report.id, sighting.id),
        );
      }
    }

    await tx.lostReport.update({
      where: { id: report.id },
      data: {
        status: 'CLOSED',
        closedAt: now,
        closeReason: reason,
        matchingPendingAt: null,
        // Nobody calls about a report that is over, and it cannot be reopened, so
        // nothing will search from the exact point again.
        ownerPhoneCiphertext: null,
        ownerPhoneKeyVersion: null,
        exactLat: null,
        exactLng: null,
        locationSource: null,
      },
    });
    if (matches.length > 0) await this.matches.close(tx, report.id);
    // Only once this report's matches are closed can the others take a decision.
    for (const sightingId of released) {
      await this.matches.release(tx, sightingId, report.animalId);
    }
    await this.releaseAnimal(tx, report.animalId, reason, actor);
  }

  private async end(
    tx: Tx,
    sightingId: string,
    ending: Exclude<Ending, 'RELEASE'>,
    now: Date,
  ): Promise<void> {
    if (ending === 'KEEP') return;
    await tx.sighting.update({
      where: { id: sightingId },
      data: { status: 'ARCHIVED', archivedAt: now },
    });
  }

  /**
   * Whoever would read the thanks, to send each person one however many sightings
   * helped. Without an account they are known by the address they left.
   */
  private async personBehind(tx: Tx, sighting: Sighting): Promise<string> {
    const { id, shelterId, authorUserId } = sighting;
    if (shelterId) return shelterId;
    if (authorUserId) {
      const user = await tx.user.findUnique({ where: { id: authorUserId } });
      return user?.email ? this.crypto.digest(user.email) : authorUserId;
    }
    const contact = await tx.sightingContact.findUnique({ where: { sightingId: id } });
    return contact?.emailDigest ?? id;
  }

  private async thank(
    tx: Tx,
    report: LostReport,
    sighting: Sighting,
    reason: CloseReason,
  ): Promise<void> {
    await this.notifications.notify(tx, {
      key: 'REPORT_CLOSED_THANKS',
      recipient: recipientOf(sighting),
      entity: { type: 'LOST_REPORT', id: report.id },
      params: { variant: reason === 'FOUND' ? 'found' : 'other' },
    });
  }

  private async releaseAnimal(
    tx: Tx,
    animalId: string,
    reason: CloseReason,
    actor: 'OWNER' | 'SYSTEM',
  ): Promise<void> {
    const animal = await tx.animal.findUnique({
      where: { id: animalId },
      select: { status: true, anonymizedAt: true },
    });
    const to = reason === 'FOUND' ? 'AT_HOME' : 'UNRESOLVED';
    if (
      animal &&
      !animal.anonymizedAt &&
      canTransition(machines.animal, animal.status, to, actor)
    ) {
      await this.animals.setStatus(tx, animalId, to, actor);
    }
  }
}

/**
 * The sighting the animal was found through is archived with the report; one
 * accepted otherwise goes back to everybody. A sighting its finder linked to the
 * report is archived, unless another open report or a shelter still holds it.
 * Accepting one whose author cannot be told does not count.
 */
export function endingOf(
  match: Parameters<typeof keepsSightingAlive>[0] & {
    holdsSighting: boolean;
    sighting: Sighting & { matches: Parameters<typeof keepsSightingAlive>[0][] };
  },
  resolving: boolean,
): Ending {
  const { status, origin, endorsedBySighterAt, holdsSighting, sighting } = match;
  if (sighting.status !== 'ACTIVE' && sighting.status !== 'CONFIRMED') return 'KEEP';
  if (status === 'ACCEPTED' && holdsSighting) return resolving ? 'ARCHIVE' : 'RELEASE';
  // What the owner alone thought of somebody else's sighting never removes it.
  const linkedByFinder =
    endorsedBySighterAt !== null ||
    origin === 'PROPOSED_BY_SIGHTER' ||
    origin === 'LINKED_FROM_PUBLIC_PAGE';
  if (!linkedByFinder || !keepsSightingAlive(match)) return 'KEEP';
  if (sighting.status !== 'ACTIVE' || sighting.shelterId) return 'KEEP';
  return sighting.matches.some((other) => keepsSightingAlive(other)) ? 'KEEP' : 'ARCHIVE';
}
