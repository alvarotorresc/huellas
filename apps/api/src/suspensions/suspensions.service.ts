// Stopping whoever has no account from publishing, in an area or everywhere, while
// the moderation catches up. It remembers who, when and why. Accounts, what is
// already published and every message to an owner are untouched.
import type { CreateSuspension, Suspension } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AnonymousPostingSuspension } from '../generated/prisma/client.js';

const toSuspension = (row: AnonymousPostingSuspension): Suspension => ({
  id: row.id,
  scope: row.scope,
  status: row.status,
  location: row.lat === null || row.lng === null ? null : { lat: row.lat, lng: row.lng },
  radiusMeters: row.radiusMeters,
  areaLabel: row.areaLabel,
  reason: row.reason,
  startsAt: row.startsAt.toISOString(),
  endsAt: row.endsAt?.toISOString() ?? null,
  liftedAt: row.liftedAt?.toISOString() ?? null,
});

@Injectable()
export class SuspensionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The ones in force first, then the history. */
  list(adminUserId: string): Promise<Suspension[]> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.anonymousPostingSuspension.findMany({
        orderBy: [{ status: 'asc' }, { startsAt: 'desc' }, { id: 'desc' }],
        take: 200,
      });
      await this.audit.record(tx, {
        adminUserId,
        action: 'SUSPENSIONS_VIEWED',
        targetType: 'SUSPENSION',
      });
      return rows.map(toSuspension);
    });
  }

  create(adminUserId: string, input: CreateSuspension): Promise<Suspension> {
    const { scope, location, radiusMeters, areaLabel, reason, endsAt } = input;
    if (endsAt && Date.parse(endsAt) <= Date.now()) {
      throw new AppError('VALIDATION_ERROR', 400, [{ field: 'endsAt', code: 'in_the_past' }]);
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.anonymousPostingSuspension.create({
        data: {
          scope,
          lat: location?.lat,
          lng: location?.lng,
          radiusMeters,
          areaLabel,
          reason,
          endsAt: endsAt ? new Date(endsAt) : null,
          createdByUserId: adminUserId,
        },
      });
      await this.audit.record(tx, {
        adminUserId,
        action: 'SUSPENSION_STARTED',
        targetType: 'SUSPENSION',
        targetId: row.id,
        reason,
        details: { scope },
      });
      return toSuspension(row);
    });
  }

  lift(adminUserId: string, id: string): Promise<Suspension> {
    return this.prisma.$transaction(async (tx) => {
      // Of two at once, one finds it already lifted.
      const { count } = await tx.anonymousPostingSuspension.updateMany({
        where: { id, status: 'ACTIVE' },
        data: { status: 'LIFTED', liftedAt: new Date() },
      });
      const row = await tx.anonymousPostingSuspension.findUnique({ where: { id } });
      if (!row) throw new AppError('NOT_FOUND', 404);
      if (count === 0) throw new AppError('INVALID_TRANSITION', 409);
      await this.audit.record(tx, {
        adminUserId,
        action: 'SUSPENSION_LIFTED',
        targetType: 'SUSPENSION',
        targetId: id,
      });
      return toSuspension(row);
    });
  }
}
