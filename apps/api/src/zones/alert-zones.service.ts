// The zones of the signed-in person. Drawing or moving one tells nothing about
// what was published before: alerts are only worked out when something is
// published, so a zone cannot be moved around to find out where things are.
import { limits } from '@huellas/shared';
import type { AlertZone, CreateAlertZone, UpdateAlertZone } from '@huellas/shared';
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AlertZone as Row } from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/index.js';

const view = (zone: Row): AlertZone => ({
  id: zone.id,
  name: zone.name,
  location: { lat: zone.lat, lng: zone.lng },
  radiusMeters: zone.radiusMeters,
  notifyReports: zone.notifyReports,
  notifySightings: zone.notifySightings,
  status: zone.status,
});

/** Somebody else's zone does not exist for whoever asks. */
const notFound = () => new AppError('NOT_FOUND', 404);

@Injectable()
export class AlertZonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(userId: string): Promise<AlertZone[]> {
    const zones = await this.prisma.alertZone.findMany({
      where: { userId },
      orderBy: { slot: 'asc' },
    });
    return zones.map(view);
  }

  async create(userId: string, key: string, input: CreateAlertZone): Promise<AlertZone> {
    const { location, ...fields } = input;
    const { resourceId } = await this.idempotency.once(
      { scope: `POST /alert-zones:${userId}`, key, body: input },
      async (tx) => {
        await holdActiveAccount(tx, userId);
        // Two requests at once must not take the same slot, or a fourth.
        await tx.$queryRaw`
          SELECT pg_advisory_xact_lock(hashtextextended(${`zones:${userId}`}, 0))::text`;
        const taken = await tx.alertZone.findMany({ where: { userId }, select: { slot: true } });
        const slot = Array.from({ length: limits.alertZonesPerUser }, (_, index) => index + 1).find(
          (candidate) => !taken.some((zone) => zone.slot === candidate),
        );
        if (!slot) throw new AppError('ZONE_LIMIT_REACHED', 409);

        const zone = await tx.alertZone.create({
          data: { userId, slot, ...fields, lat: location.lat, lng: location.lng },
        });
        return zone.id;
      },
    );
    return this.get(userId, resourceId);
  }

  async update(userId: string, id: string, changes: UpdateAlertZone): Promise<AlertZone> {
    const { location, ...fields } = changes;
    const before = await this.get(userId, id);
    const after = { ...before, ...changes };
    if (!after.notifyReports && !after.notifySightings) {
      throw new AppError('VALIDATION_ERROR', 400, [{ field: 'notifyReports', code: 'custom' }]);
    }
    await this.prisma.alertZone.updateMany({
      where: { id, userId },
      data: { ...fields, lat: location?.lat, lng: location?.lng },
    });
    return this.get(userId, id);
  }

  async delete(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.alertZone.deleteMany({ where: { id, userId } });
    if (count === 0) throw notFound();
  }

  private async get(userId: string, id: string): Promise<AlertZone> {
    const zone = await this.prisma.alertZone.findFirst({ where: { id, userId } });
    if (!zone) throw notFound();
    return view(zone);
  }
}
