// The one way of resolving a case, whatever it is. Every resolution is made under a
// lock on the case, so of two at once only the first one changes anything, and it
// is written down in the same transaction.
import { ACTIONS_OF_CASE } from '@huellas/shared';
import type { CaseKind, ResolveCase } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { AppError } from '../common/app-error.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { SHELTER_MODERATION } from '../common/ports/shelter-moderation.port.js';
import type { ShelterModeration } from '../common/ports/shelter-moderation.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import type { ComplaintReason } from '../generated/prisma/client.js';
import { CustodyReview } from './custody-review.js';
import { Takedown } from './takedown.service.js';
import type { Removal } from './takedown.service.js';
import { isComplaintTarget, targetOf, versionOfWaiting, WAITING } from './targets.js';
import type { ComplaintTarget, ContentKind } from './targets.js';

const gone = () => new AppError('INVALID_TRANSITION', 409);
const TIMEOUT_MS = 15_000;

@Injectable()
export class CaseResolution {
  constructor(
    private readonly prisma: PrismaService,
    private readonly takedown: Takedown,
    private readonly custody: CustodyReview,
    private readonly audit: AuditService,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    @Inject(SHELTER_MODERATION) private readonly shelters: ShelterModeration,
  ) {}

  async resolve(adminUserId: string, kind: CaseKind, id: string, input: ResolveCase) {
    const { action, note } = input;
    if (!ACTIONS_OF_CASE[kind].includes(action)) throw gone();

    await this.locked(kind, id, async (tx) => {
      if (isComplaintTarget(kind)) {
        if (action === 'REMOVE') await this.remove(tx, adminUserId, kind as ContentKind, id, input);
        else await this.dismiss(tx, kind, id, input);
      } else if (kind === 'CONTACT_REQUEST') {
        await this.answerContact(tx, id, action === 'APPROVE', note);
      } else if (kind === 'HELD_SIGHTING' || kind === 'HANDOVER') {
        await this.custody.resolve(tx, kind, id, action);
      } else {
        throw gone();
      }
      await this.record(tx, adminUserId, `CASE_${action}`, kind, id, note);
    });
  }

  /** Puts back what was taken down, whether there was a report about it or not. */
  async restore(adminUserId: string, kind: CaseKind, id: string, note: string): Promise<void> {
    if (kind !== 'REPORT' && kind !== 'SIGHTING' && kind !== 'LISTING') {
      throw new AppError('NOT_FOUND', 404);
    }
    await this.locked(kind, id, async (tx) => {
      await this.takedown.restore(tx, kind, id);
      await this.record(tx, adminUserId, 'CASE_RESTORE', kind, id, note);
    });
  }

  /** Puts back what a shelter closed after accepting a claim that was false. */
  async reopenClaimed(adminUserId: string, sightingId: string, note: string): Promise<void> {
    await this.locked('SIGHTING', sightingId, async (tx) => {
      const matchId = await this.custody.reopen(tx, adminUserId, sightingId);
      await this.audit.record(tx, {
        adminUserId,
        action: 'SIGHTING_REOPENED',
        targetType: 'SIGHTING',
        targetId: sightingId,
        reason: note,
        details: { matchId },
      });
    });
  }

  /** Marks the reports about something as being looked at. */
  async claim(adminUserId: string, kind: CaseKind, id: string): Promise<void> {
    if (!isComplaintTarget(kind)) throw gone();
    await this.locked(kind, id, async (tx) => {
      const { count } = await tx.complaint.updateMany({
        where: { ...targetOf(kind, id), status: 'PENDING' },
        data: { status: 'IN_REVIEW' },
      });
      if (count === 0) throw gone();
      await this.record(tx, adminUserId, 'CASE_CLAIM', kind, id);
    });
  }

  private async locked(kind: CaseKind, id: string, work: (tx: Tx) => Promise<void>) {
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtextextended(${`case:${kind}:${id}`}, 0))`;
        await work(tx);
      },
      { timeout: TIMEOUT_MS },
    );
  }

  private waiting(tx: Tx, kind: ComplaintTarget, id: string) {
    return tx.complaint.findMany({
      where: { ...targetOf(kind, id), status: { in: [...WAITING] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, reason: true },
    });
  }

  private close(
    tx: Tx,
    ids: string[],
    status: 'RESOLVED_REMOVED' | 'RESOLVED_DISMISSED',
    note: string,
  ) {
    return tx.complaint.updateMany({
      where: { id: { in: ids } },
      data: { status, resolvedAt: new Date(), resolutionNote: note },
    });
  }

  private async dismiss(
    tx: Tx,
    kind: ComplaintTarget,
    id: string,
    { note, version }: ResolveCase,
  ): Promise<void> {
    const waiting = await this.waiting(tx, kind, id);
    if (waiting.length === 0) throw gone();
    if (versionOfWaiting(waiting) !== version) throw new AppError('CONTENT_CHANGED', 409);
    await this.close(
      tx,
      waiting.map((complaint) => complaint.id),
      'RESOLVED_DISMISSED',
      note,
    );
  }

  /**
   * Takes the content down and tells whoever published it, never who reported it.
   * The administrator may also take down something nobody reported, saying why.
   */
  private async remove(
    tx: Tx,
    adminUserId: string,
    kind: ContentKind,
    id: string,
    { note, reason }: ResolveCase,
  ): Promise<void> {
    const waiting = await this.waiting(tx, kind, id);
    const said: ComplaintReason | undefined = reason ?? waiting[0]?.reason;
    if (!said) throw new AppError('REASON_REQUIRED', 400);

    let removal: Removal | null = null;
    if (kind === 'SHELTER') {
      await this.shelters.revokeShelter(tx, adminUserId, id, note);
    } else {
      removal = await this.takedown.remove(tx, kind, id);
    }

    // The message reads its reason from a complaint about the same thing.
    let carrier = waiting.find((complaint) => complaint.reason === said)?.id;
    carrier ??= (
      await tx.complaint.create({
        data: { ...targetOf(kind, id), reporterUserId: adminUserId, reason: said },
        select: { id: true },
      })
    ).id;
    await this.close(
      tx,
      [...new Set([carrier, ...waiting.map((complaint) => complaint.id)])],
      'RESOLVED_REMOVED',
      note,
    );
    if (!removal?.author) return;
    await this.notifications.notify(tx, {
      key: 'CONTENT_REMOVED',
      recipient: removal.author,
      entity: { type: 'COMPLAINT', id: carrier },
      params: { variant: removal.variant },
    });
  }

  /**
   * A contact whose owner could not be asked. A yes lets the owner of the report
   * read it when they accept the sighting; a no is the last word on the pair.
   */
  private async answerContact(tx: Tx, id: string, grant: boolean, note: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM contact_requests WHERE id = ${id}::uuid FOR UPDATE`;
    const request = await tx.contactRequest.findUnique({
      where: { id },
      include: { match: { include: { lostReport: true, sighting: true } } },
    });
    if (request?.status !== 'REVIEW') throw gone();
    const { lostReport, sighting, sightingId, lostReportId } = request.match;
    const live = sighting.status === 'ACTIVE' || sighting.status === 'CONFIRMED';
    if (grant && (lostReport.status !== 'OPEN' || !live)) throw gone();

    await tx.contactRequest.update({
      where: { id },
      data: { status: grant ? 'GRANTED' : 'DECLINED', answeredAt: new Date() },
    });
    const requester = request.requestedByUserId;
    if (grant && requester) {
      await this.notifications.notify(tx, {
        key: 'CONTACT_PERMISSION_GRANTED',
        recipient: { userId: requester },
        entity: { type: 'SIGHTING', id: sightingId },
        occurrence: id,
        params: { lostReportId },
      });
    }
    // The account was put in the queue for this; with nothing else waiting, that
    // is answered too.
    if (!requester) return;
    const others = await tx.contactRequest.count({
      where: { requestedByUserId: requester, status: 'REVIEW' },
    });
    if (others > 0) return;
    await tx.complaint.updateMany({
      where: {
        accountUserId: requester,
        reason: 'CONTACT_LIMIT_EXCEEDED',
        status: { in: [...WAITING] },
      },
      data: { status: 'RESOLVED_DISMISSED', resolvedAt: new Date(), resolutionNote: note },
    });
  }

  private record(
    tx: Tx,
    adminUserId: string,
    action: string,
    targetType: string,
    targetId: string,
    reason?: string,
  ) {
    return this.audit.record(tx, { adminUserId, action, targetType, targetId, reason });
  }
}
