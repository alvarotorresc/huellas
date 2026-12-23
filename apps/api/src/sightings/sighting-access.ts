// Who may act on a sighting: the account that published it, or whoever holds a
// session for it. Anybody else is told that it does not exist.
import { SIGHTING_TOKEN_HEADER } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from '../common/app-error.js';
import { SESSION_PORT } from '../common/ports/session.port.js';
import type { SessionPort } from '../common/ports/session.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { SightingTokens } from './sighting-tokens.js';

@Injectable()
export class SightingAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: SightingTokens,
    @Inject(SESSION_PORT) private readonly sessions: SessionPort,
  ) {}

  async assert(request: Request, sightingId: string): Promise<void> {
    // One that moved to a shelter or whose author left has no author any more.
    const sighting = await this.prisma.sighting.findFirst({
      where: { id: sightingId, shelterId: null, anonymizedAt: null },
      select: { authorUserId: true },
    });
    const notFound = new AppError('NOT_FOUND', 404);
    if (!sighting) throw notFound;

    const user = await this.sessions.authenticate(request);
    if (user && sighting.authorUserId === user.userId) return;

    const token = request.get(SIGHTING_TOKEN_HEADER);
    const session = token ? this.tokens.readSession(token) : null;
    if (session?.sightingId !== sightingId) throw notFound;

    // Theirs once: saying so lets the client ask for a new link.
    if (session.expiresAt <= Date.now() || (await this.isRevoked(session.linkId))) {
      throw new AppError('UNAUTHORIZED', 401);
    }
  }

  /** A session obtained from a link ends when that link is replaced or revoked. */
  private async isRevoked(linkId: string | null): Promise<boolean> {
    if (!linkId) return false;
    const live = await this.prisma.magicLink.count({ where: { id: linkId, revokedAt: null } });
    return live === 0;
  }
}
