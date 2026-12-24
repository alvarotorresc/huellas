// The link by email with which somebody without an account edits or closes their
// sighting. It can be used again and again while the sighting lives, asking for a
// new one revokes it, and asking tells nobody whether an address has sightings.
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AppError } from '../common/app-error.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { linkWouldWait } from '../notifications/address-ration.js';
import { LIMITS, RateLimitService } from '../rate-limit/index.js';
import { LIVE_STATUSES } from './sighting-rules.js';
import { SightingTokens } from './sighting-tokens.js';

@Injectable()
export class MagicLinksService {
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: SightingTokens,
    private readonly limits: RateLimitService,
    private readonly logger: PinoLogger,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  /** Replaces the live link of a sighting and queues its email, in the same transaction. */
  async issue(tx: Tx, sightingId: string): Promise<void> {
    await tx.magicLink.updateMany({
      where: { sightingId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const { id } = await tx.magicLink.create({ data: { sightingId }, select: { id: true } });
    await this.notifications.notify(tx, {
      key: 'SIGHTING_MAGIC_LINK',
      recipient: { sightingId },
      entity: { type: 'SIGHTING', id: sightingId },
      occurrence: id,
      params: { token: this.tokens.link(id) },
    });
  }

  /**
   * Sends new links to the address the person typed, if it has live sightings.
   * The work happens after answering, so that neither the answer nor its time
   * depends on what is found.
   */
  resend(email: string): void {
    const work = this.send(email).catch((error: unknown) => {
      this.logger.error({ err: error }, 'Magic links not sent');
    });
    this.pending.add(work);
    void work.finally(() => this.pending.delete(work));
  }

  /** Resolves once everything asked for so far has been queued. */
  async settled(): Promise<void> {
    await Promise.all(this.pending);
  }

  /** The sighting and a short session for it, while the link is good. */
  async exchange(token: string): Promise<{ sightingId: string; sightingToken: string }> {
    const linkId = this.tokens.readLink(token);
    const link = linkId
      ? await this.prisma.magicLink.findUnique({
          where: { id: linkId },
          select: { revokedAt: true, sightingId: true, sighting: { select: { status: true } } },
        })
      : null;
    if (!linkId || !link || link.revokedAt) throw new AppError('LINK_EXPIRED', 400);

    const { status } = link.sighting;
    // Whoever holds the link wrote the sighting, so it may learn why it stopped working.
    if (!LIVE_STATUSES.includes(status)) throw new AppError('LINK_EXPIRED', 400, { status });

    await this.prisma.magicLink.updateMany({
      where: { id: linkId, firstUsedAt: null },
      data: { firstUsedAt: new Date() },
    });
    return {
      sightingId: link.sightingId,
      sightingToken: this.tokens.session(link.sightingId, linkId),
    };
  }

  private async send(email: string): Promise<void> {
    const sightings = await this.prisma.sighting.findMany({
      where: {
        status: { in: [...LIVE_STATUSES] },
        authorUserId: null,
        shelterId: null,
        anonymizedAt: null,
        contact: { emailDigest: this.crypto.digest(email) },
      },
      select: { id: true },
      orderBy: { publishedAt: 'desc' },
    });
    const to = this.crypto.digest(email);
    for (const { id } of sightings) {
      // A new link revokes the one they have, which must not happen while its
      // email would wait: anybody who knows the address can fill it and ask.
      if (await linkWouldWait(this.prisma, to, id)) continue;
      const allowed = await this.limits.consume([
        { rule: LIMITS.magicLinkPerSighting, subject: id },
      ]);
      if (allowed.ok) await this.prisma.$transaction((tx) => this.issue(tx, id));
    }
  }
}
