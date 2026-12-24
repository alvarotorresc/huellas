// Deletes what no longer opens anything, so that it is not kept for no reason.
import { Injectable } from '@nestjs/common';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A code is repeated to whoever asks again for a day, so it outlives its expiry.
 * A replaced link is kept as long.
 */
const CODES_AND_LINKS_MS = DAY_MS;
/** How long the record of a session that expired or was closed is kept. */
const SESSIONS_MS = 90 * DAY_MS;

@ClockProvider()
@Injectable()
export class ExpiredRecordsClock implements Clock {
  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date): Promise<void> {
    const before = (ms: number) => ({ lt: new Date(now.getTime() - ms) });

    // Codes and sign-in links.
    await this.prisma.authChallenge.deleteMany({
      where: { createdAt: before(CODES_AND_LINKS_MS), expiresAt: before(0) },
    });
    // Numbers asked for by the app and never brought back in a token.
    await this.prisma.googleNonce.deleteMany({ where: { expiresAt: before(0) } });
    // Links of sightings. A live one lasts as long as its sighting.
    await this.prisma.magicLink.deleteMany({
      where: { revokedAt: before(CODES_AND_LINKS_MS) },
    });
    await this.prisma.deviceSession.deleteMany({
      where: { OR: [{ expiresAt: before(SESSIONS_MS) }, { revokedAt: before(SESSIONS_MS) }] },
    });
    await this.prisma.idempotencyKey.deleteMany({ where: { expiresAt: before(0) } });
  }
}
