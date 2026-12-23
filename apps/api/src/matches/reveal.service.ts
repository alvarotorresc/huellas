import { Inject, Injectable } from '@nestjs/common';
import { limits } from '@huellas/shared';
import type { WarningKey } from '@huellas/shared';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { RevealedContact, RevealPort } from '../common/ports/reveal.port.js';
import type { Tx } from '../common/ports/tx.js';
import { contactAad } from '../crypto/encrypted-columns.js';
import { PrismaService } from '../database/prisma.service.js';
import { madridDay } from '../common/days.js';
import { lockOwnMatch } from './match-access.js';
import type { MatchInContext } from './match-access.js';

type Disclosed = RevealedContact & { scamWarningKey: WarningKey };

const SCAM_WARNING: WarningKey = 'SCAM_WARNING';

/** The day a disclosure counts against, as the database stores a date. */
const quotaDay = (now: Date) => new Date(`${madridDay(now)}T00:00:00Z`);

/**
 * The only place where the contact of whoever saw an animal is decrypted for
 * somebody else: the owner of a report, while their match says it is theirs.
 */
@Injectable()
export class RevealService implements RevealPort {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /**
   * Records the disclosure and returns the contact in the caller's transaction, so
   * neither happens without the other.
   */
  async reveal(tx: Tx, matchId: string, viewerUserId: string): Promise<Disclosed> {
    const match = await lockOwnMatch(tx, viewerUserId, matchId);
    const { lostReport, sighting } = match;
    if (match.status !== 'ACCEPTED') throw new AppError('MATCH_NOT_ACCEPTED', 409);
    if (lostReport.status !== 'OPEN' && lostReport.status !== 'ARCHIVED') {
      throw new AppError('REPORT_NOT_OPEN', 409);
    }
    if (sighting.status === 'CLOSED') throw new AppError('SIGHTING_NOT_AVAILABLE', 409);

    // What a shelter publishes is nobody's secret: no quota and nothing to record.
    const { shelter } = sighting;
    if (shelter) {
      return {
        kind: 'SHELTER',
        name: shelter.name,
        publicPhone: shelter.publicPhone ?? undefined,
        publicEmail: shelter.publicEmail,
        scamWarningKey: SCAM_WARNING,
      };
    }

    const person = {
      kind: 'PERSON',
      currentLocation: sighting.currentLocation,
      scamWarningKey: SCAM_WARNING,
    } as const;
    const contact = await tx.sightingContact.findUnique({ where: { sightingId: sighting.id } });
    if (!contact) return person;

    await this.record(tx, match, viewerUserId);
    const read = (data: Uint8Array | null, column: string) =>
      data
        ? this.crypto.decrypt(
            data,
            contact.keyVersion,
            contactAad('sighting_contacts', sighting.id, column),
          )
        : undefined;
    return {
      ...person,
      phone: read(contact.phoneCiphertext, 'phone_ciphertext'),
      email: read(contact.emailCiphertext, 'email_ciphertext'),
    };
  }

  /**
   * Runs work that may reveal a contact. Asking for more than a day allows puts the
   * account in front of the administrator, in a transaction of its own because the
   * one that asked is undone.
   */
  async flaggingExcess<T>(userId: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AppError && error.code === 'ACCEPT_LIMIT_REACHED') {
        await this.flag(userId);
      }
      throw error;
    }
  }

  /** Every disclosure leaves a row; the first of a match takes one of the day's slots. */
  private async record(tx: Tx, match: MatchInContext, viewerUserId: string): Promise<void> {
    // One at a time per account, so that two acceptances never take the same slot.
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${`reveal:${viewerUserId}`}, 0))`;
    const counted = await tx.contactReveal.count({
      where: { matchId: match.id, countsTowardQuota: true },
    });
    const quota = counted === 0 ? await this.takeSlot(tx, viewerUserId) : {};

    await tx.contactReveal.create({
      data: {
        sightingId: match.sightingId,
        matchId: match.id,
        lostReportId: match.lostReportId,
        viewer: 'OWNER',
        revealedByUserId: viewerUserId,
        ...quota,
      },
    });
  }

  private async takeSlot(tx: Tx, viewerUserId: string) {
    const day = quotaDay(new Date());
    const taken = await tx.contactReveal.findMany({
      where: { revealedByUserId: viewerUserId, quotaDay: day, countsTowardQuota: true },
      select: { quotaSlot: true },
    });
    const used = new Set(taken.map((reveal) => reveal.quotaSlot));
    const slot = Array.from({ length: limits.acceptedMatchesPerDay }, (_, index) => index + 1).find(
      (candidate) => !used.has(candidate),
    );
    if (slot === undefined) throw new AppError('ACCEPT_LIMIT_REACHED', 429);
    return { countsTowardQuota: true, quotaDay: day, quotaSlot: slot };
  }

  private async flag(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await holdActiveAccount(tx, userId);
      // One complaint per account and day, however many times it keeps trying.
      const [complaint] = await tx.complaint.createManyAndReturn({
        data: [
          {
            accountUserId: userId,
            origin: 'SYSTEM',
            reason: 'DAILY_LIMIT_EXCEEDED',
            systemDay: quotaDay(new Date()),
          },
        ],
        skipDuplicates: true,
      });
      if (!complaint) return;

      const admin = await tx.user.findFirst({
        where: { isAdmin: true, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!admin) return;
      await this.notifications.notify(tx, {
        key: 'ADMIN_ACCOUNT_FLAGGED',
        recipient: { userId: admin.id },
        entity: { type: 'COMPLAINT', id: complaint.id },
      });
    });
  }
}
