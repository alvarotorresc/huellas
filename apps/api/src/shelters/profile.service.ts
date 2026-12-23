import type { Shelter, UpdateShelter } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { SHELTER_WITH_VERIFICATION, ShelterAccess } from './shelter-access.js';
import { toShelter } from './views.js';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ShelterAccess,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
  ) {}

  /** A revoked shelter still reads its own profile, and changes nothing in it. */
  async get(userId: string, shelterId: string): Promise<Shelter> {
    return toShelter(await this.access.member(this.prisma, userId, shelterId));
  }

  async update(userId: string, shelterId: string, changes: UpdateShelter): Promise<Shelter> {
    const { location, ...profile } = changes;
    if (location && !(await this.geo.countryAt(this.prisma, location))) {
      throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);
    }
    const shelter = await this.prisma.$transaction(async (tx) => {
      await this.access.lockOperating(tx, userId, shelterId);
      return tx.shelter.update({
        where: { id: shelterId },
        data: { ...profile, ...(location && { lat: location.lat, lng: location.lng }) },
        include: SHELTER_WITH_VERIFICATION,
      });
    });
    return toShelter(shelter);
  }
}
